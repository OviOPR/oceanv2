import "server-only";
import { createServiceClient } from "@/lib/supabase/service";
import { CHAT_MODEL, type ChatMeter } from "./run-chat";

export type ChatOutcome = "ok" | "error" | "aborted";

/** The chat_usage row for one question: counts and cost only, no text, user id or IP. */
export function usageRow(
  meter: ChatMeter,
  outcome: ChatOutcome,
  audience: "guest" | "member",
  durationMs: number,
) {
  return {
    model: CHAT_MODEL,
    audience,
    status: outcome,
    stop_reason: meter.stopReason,
    model_calls: meter.modelCalls,
    tool_calls: meter.toolCalls,
    input_tokens: meter.input_tokens,
    output_tokens: meter.output_tokens,
    cache_read_input_tokens: meter.cache_read_input_tokens,
    cache_creation_input_tokens: meter.cache_creation_input_tokens,
    cost_usd: Math.round(meter.costUsd * 10000) / 10000,
    duration_ms: Math.max(0, Math.round(durationMs)),
  };
}

/**
 * Logs one assistant question to public.chat_usage with the service role (an
 * operational write, like rate limiting). Never throws: a logging failure must
 * not break the answer. Questions that never reached the model are skipped.
 */
export async function logChatUsage(
  meter: ChatMeter,
  outcome: ChatOutcome,
  audience: "guest" | "member",
  durationMs: number,
): Promise<void> {
  if (meter.modelCalls === 0) return;
  const service = createServiceClient();
  if (!service) return;
  try {
    const { error } = await service
      .from("chat_usage")
      .insert(usageRow(meter, outcome, audience, durationMs));
    if (error) console.error("[chat] usage log failed");
  } catch {
    console.error("[chat] usage log failed");
  }
}
