import Anthropic from "@anthropic-ai/sdk";
import { redact } from "@ocean/shared";
import { z } from "zod";
import type { Sql } from "../../ingest/db";
import { reportError } from "../../monitoring";
import { costUsd } from "./pricing";
import type {
  AgentContext,
  AgentDefinition,
  AgentRunResult,
  AgentRunStatus,
  RunTrigger,
} from "./types";

const MAX_LOGGED_CHARS = 8000;

/** Truncates large values before they go into agent_steps. */
export function forLog(value: unknown): unknown {
  // Secrets never reach agent_steps (visible to analysts in /admin).
  value = redact(value ?? null);
  const json = JSON.stringify(value);
  return json.length <= MAX_LOGGED_CHARS
    ? value
    : { truncated: true, preview: json.slice(0, MAX_LOGGED_CHARS) };
}

export function toolDefinitions(agent: AgentDefinition): Anthropic.Beta.BetaTool[] {
  return agent.tools.map((t) => {
    const schema = z.toJSONSchema(t.input, { target: "draft-7", io: "input" }) as Record<
      string,
      unknown
    >;
    delete schema.$schema;
    return {
      name: t.name,
      description: t.description,
      input_schema: schema as Anthropic.Beta.BetaTool.InputSchema,
    };
  });
}

export interface RunAgentOptions {
  sql: Sql;
  client: Anthropic;
  trigger: RunTrigger;
  parentRunId?: string;
  /** Overrides agent.budgetUsd downward (a child never gets more than its parent has left). */
  budgetUsd?: number;
  log?: (message: string) => void;
}

/**
 * Runs one agent: a Claude tool-use loop with every model call and tool call
 * logged to agent_runs / agent_steps, and hard caps on steps and spend.
 */
export async function runAgent(
  agent: AgentDefinition,
  input: string,
  opts: RunAgentOptions,
): Promise<AgentRunResult> {
  const { sql, client } = opts;
  const budget = Math.min(agent.budgetUsd, opts.budgetUsd ?? Infinity);
  const log = opts.log ?? ((m: string) => console.log(m));
  const tag = `[${agent.name}]`;

  const [run] = await sql<{ id: string }[]>`
    insert into public.agent_runs (parent_run_id, agent_name, trigger, model, input, max_steps, budget_usd)
    values (${opts.parentRunId ?? null}, ${agent.name}, ${opts.trigger}, ${agent.model},
            ${sql.json({ text: input })}, ${agent.maxSteps}, ${budget})
    returning id`;
  const runId = run!.id;

  let spent = 0; // this run's own model cost + all sub-agent costs
  let stepIndex = 0;
  let modelCalls = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let cacheReadTokens = 0;
  let cacheWriteTokens = 0;

  const ctx: AgentContext = {
    sql,
    client,
    runId,
    remainingBudget: () => budget - spent,
    log: (m) => log(`${tag} ${m}`),
    runSubAgent: async (child, childInput) => {
      const result = await runAgent(child, childInput, {
        sql,
        client,
        trigger: "orchestrator",
        parentRunId: runId,
        budgetUsd: Math.max(0, budget - spent),
        log,
      });
      spent += result.costUsd;
      return result;
    },
  };

  const logStep = (step: Record<string, unknown>) =>
    sql`insert into public.agent_steps ${sql({ run_id: runId, step_index: stepIndex++, ...step } as never)}`;

  const tools = toolDefinitions(agent);
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: input }];
  let status: AgentRunStatus = "succeeded";
  let output = "";
  let error: string | null = null;

  try {
    for (;;) {
      if (modelCalls >= agent.maxSteps) {
        status = "step_limit";
        break;
      }
      if (spent >= budget) {
        status = "budget_exceeded";
        break;
      }
      const started = Date.now();
      const message = await client.beta.messages.create({
        model: agent.model,
        max_tokens: agent.maxTokens ?? 8000,
        output_config: { effort: agent.effort },
        system: agent.systemPrompt,
        tools,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        cache_control: { type: "ephemeral" },
        messages,
      });
      modelCalls++;
      const stepCost = costUsd(agent.model, message.usage);
      spent += stepCost;
      inputTokens += message.usage.input_tokens;
      outputTokens += message.usage.output_tokens;
      cacheReadTokens += message.usage.cache_read_input_tokens ?? 0;
      cacheWriteTokens += message.usage.cache_creation_input_tokens ?? 0;
      const text = message.content
        .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n");
      await logStep({
        kind: "model",
        output: forLog({
          text,
          tool_calls: message.content
            .filter((b) => b.type === "tool_use")
            .map((b) => (b as Anthropic.Beta.BetaToolUseBlock).name),
        }),
        stop_reason: message.stop_reason,
        input_tokens: message.usage.input_tokens,
        output_tokens: message.usage.output_tokens,
        cache_read_input_tokens: message.usage.cache_read_input_tokens ?? 0,
        cache_creation_input_tokens: message.usage.cache_creation_input_tokens ?? 0,
        cost_usd: stepCost,
        duration_ms: Date.now() - started,
      });
      if (text) output = text;

      if (message.stop_reason === "refusal") {
        status = "failed";
        error = "Model declined the request (refusal).";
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
      if (message.stop_reason === "max_tokens") {
        status = "failed";
        error = "Tool input truncated at max_tokens.";
        break;
      }

      messages.push({ role: "assistant", content: message.content });
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      // Sequential on purpose: tools write to the database and may start sub-agents.
      for (const block of toolUses) {
        const tool = agent.tools.find((t) => t.name === block.name);
        const t0 = Date.now();
        let result: unknown;
        let isError = false;
        if (!tool) {
          result = { error: `Unknown tool ${block.name}` };
          isError = true;
        } else {
          const parsed = tool.input.safeParse(block.input);
          if (!parsed.success) {
            result = {
              error: "Invalid input",
              issues: parsed.error.issues.map(
                (i: { path: (string | number)[]; message: string }) =>
                  `${i.path.join(".")}: ${i.message}`,
              ),
            };
            isError = true;
          } else {
            try {
              result = (await tool.run(parsed.data, ctx)) ?? { ok: true };
            } catch (err) {
              result = { error: err instanceof Error ? err.message : String(err) };
              isError = true;
            }
          }
        }
        await logStep({
          kind: "tool",
          tool_name: block.name,
          input: forLog(block.input),
          output: forLog(result),
          is_error: isError,
          duration_ms: Date.now() - t0,
        });
        results.push({
          type: "tool_result",
          tool_use_id: block.id,
          is_error: isError,
          content: JSON.stringify(result),
        });
      }
      messages.push({ role: "user", content: results });
    }
  } catch (err) {
    status = "failed";
    reportError(err, { agent: agent.name, runId });
    error = redact(
      err instanceof Anthropic.APIError
        ? `Anthropic API ${err.status}: ${err.message}`
        : err instanceof Error
          ? err.message
          : String(err),
    );
  }

  await sql`
    update public.agent_runs set
      status = ${status}, output = ${output || null}, error = ${error},
      steps = ${modelCalls}, input_tokens = ${inputTokens}, output_tokens = ${outputTokens},
      cache_read_input_tokens = ${cacheReadTokens}, cache_creation_input_tokens = ${cacheWriteTokens},
      cost_usd = ${Math.round(spent * 10000) / 10000}, finished_at = now()
    where id = ${runId}`;
  log(
    `${tag} ${status} · ${modelCalls} model calls · $${spent.toFixed(4)}${error ? ` · ${error}` : ""}`,
  );
  return { runId, agent: agent.name, status, output, costUsd: spent, steps: modelCalls };
}
