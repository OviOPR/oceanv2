import Anthropic from "@anthropic-ai/sdk";
import { costUsd, type MapContext } from "@ocean/shared";
import { SYSTEM_PROMPT } from "./system-prompt";
import { runTool, TOOL_LABELS, TOOLS, type ToolContext } from "./tools";
import type { ChatEvent, ChatTurn, Source } from "./types";

export const CHAT_MODEL = "claude-opus-5-5";
const MAX_TOOL_ROUNDS = 6;

/** Running totals for one question; filled in as the turn progresses, so they survive an error. */
export interface ChatMeter {
  modelCalls: number;
  toolCalls: number;
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens: number;
  cache_creation_input_tokens: number;
  costUsd: number;
  stopReason: string | null;
}

export const newChatMeter = (): ChatMeter => ({
  modelCalls: 0,
  toolCalls: 0,
  input_tokens: 0,
  output_tokens: 0,
  cache_read_input_tokens: 0,
  cache_creation_input_tokens: 0,
  costUsd: 0,
  stopReason: null,
});

export interface RunChatOptions extends ToolContext {
  client: Anthropic;
  history: ChatTurn[];
  emit: (event: ChatEvent) => void;
  signal?: AbortSignal;
  /** Optional usage meter; the caller logs it after the turn. */
  meter?: ChatMeter;
  /** What the user sees on the map (map page only); prefixed to the latest question. */
  mapContext?: MapContext;
}

const round4 = (n: number) => Math.round(n * 1e4) / 1e4;

/**
 * The <map_view> block put before the latest question. Built only from
 * validated fields; the system prompt stays byte-stable for prompt caching.
 */
export function mapViewNote(c: MapContext): string {
  const lines = [
    "<map_view>",
    `bbox: [${c.bbox.map(round4).join(", ")}]`,
    `layers switched on: ${c.layers.length ? c.layers.join(", ") : "none"}`,
  ];
  if (c.selected) {
    const title = c.selected.title.replace(/[<>\n\r]/g, " ").trim();
    lines.push(
      `selected feature: layer ${c.selected.layer}, id ${c.selected.id}, title "${title}"`,
    );
  }
  lines.push("</map_view>");
  return lines.join("\n");
}

export interface RunChatResult {
  text: string;
  toolCalls: { name: string; input: unknown }[];
  sources: Source[];
  stopReason: string | null;
  usage: {
    input_tokens: number;
    output_tokens: number;
    cache_read_input_tokens: number;
    cache_creation_input_tokens: number;
  };
}

/**
 * One assistant turn: streams Claude's answer, running our data tools (with
 * the caller's RLS-scoped Supabase client) until Claude stops asking for them.
 */
export async function runChat(opts: RunChatOptions): Promise<RunChatResult> {
  const { client, history, emit, signal } = opts;
  // Earlier turns are replayed as plain text; within this turn the model's
  // content (thinking + tool_use blocks) is passed back unchanged.
  const messages: Anthropic.Beta.BetaMessageParam[] = history.map((t, i) => ({
    role: t.role,
    content:
      opts.mapContext && i === history.length - 1
        ? `${mapViewNote(opts.mapContext)}\n\n${t.content}`
        : t.content,
  }));
  const sources = new Map<string, Source>();
  const toolCalls: RunChatResult["toolCalls"] = [];
  let text = "";
  let stopReason: string | null = null;
  let retries = 0;
  const meter = opts.meter ?? newChatMeter();

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const stream = client.beta.messages.stream(
      {
        model: CHAT_MODEL,
        max_tokens: 16000,
        output_config: { effort: "medium" },
        system: SYSTEM_PROMPT,
        tools: TOOLS,
        // On a safety decline, the API re-runs the request on a fallback model.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        cache_control: { type: "ephemeral" },
        messages,
      },
      { signal },
    );
    stream.on("text", (delta) => {
      text += delta;
      emit({ type: "text", delta });
    });

    let message: Anthropic.Beta.BetaMessage;
    try {
      message = await stream.finalMessage();
      retries = 0;
    } catch (err) {
      // Unparseable streamed tool input or a dropped connection: re-issue once or twice.
      if (err instanceof Anthropic.APIError || signal?.aborted || retries++ >= 2) throw err;
      round--;
      continue;
    }
    stopReason = message.stop_reason;
    meter.stopReason = stopReason;
    meter.modelCalls++;
    meter.input_tokens += message.usage.input_tokens;
    meter.output_tokens += message.usage.output_tokens;
    meter.cache_read_input_tokens += message.usage.cache_read_input_tokens ?? 0;
    meter.cache_creation_input_tokens += message.usage.cache_creation_input_tokens ?? 0;
    meter.costUsd += costUsd(CHAT_MODEL, message.usage);

    if (message.stop_reason === "refusal") {
      const note = "\n\nI can't help with that request.";
      text += note;
      emit({ type: "text", delta: note });
      break;
    }
    if (message.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: message.content });
      continue;
    }
    const toolUses = message.content.filter(
      (b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use",
    );
    if (toolUses.length === 0) break;
    if (message.stop_reason === "max_tokens") throw new Error("Tool input was truncated.");
    if (round === MAX_TOOL_ROUNDS) {
      const note =
        "\n\n(Stopped: too many data lookups for one question. Try a narrower question.)";
      text += note;
      emit({ type: "text", delta: note });
      break;
    }

    messages.push({ role: "assistant", content: message.content });
    // Run this round's tools in parallel; return all results in one user message.
    const results = await Promise.all(
      toolUses.map(async (block) => {
        emit({ type: "tool", name: block.name, label: TOOL_LABELS[block.name] ?? block.name });
        toolCalls.push({ name: block.name, input: block.input });
        meter.toolCalls++;
        const out = await runTool(block.name, block.input, opts);
        for (const s of out.sources) sources.set(`${s.source_name}|${s.source_url}`, s);
        return {
          type: "tool_result" as const,
          tool_use_id: block.id,
          is_error: out.isError,
          content: JSON.stringify(out.content),
        };
      }),
    );
    messages.push({ role: "user", content: results });
    if (sources.size) emit({ type: "sources", sources: [...sources.values()] });
  }

  emit({ type: "done" });
  const usage = {
    input_tokens: meter.input_tokens,
    output_tokens: meter.output_tokens,
    cache_read_input_tokens: meter.cache_read_input_tokens,
    cache_creation_input_tokens: meter.cache_creation_input_tokens,
  };
  return { text, toolCalls, sources: [...sources.values()], stopReason, usage };
}
