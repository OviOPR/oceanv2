import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => null }));

const { usageRow } = await import("./log-usage");
const { newChatMeter } = await import("./run-chat");

describe("usageRow", () => {
  it("keeps only counts, cost and outcome", () => {
    const meter = {
      ...newChatMeter(),
      modelCalls: 2,
      toolCalls: 3,
      input_tokens: 120,
      output_tokens: 900,
      cache_read_input_tokens: 15000,
      cache_creation_input_tokens: 4000,
      costUsd: 0.0412345,
      stopReason: "end_turn",
    };
    const row = usageRow(meter, "ok", "guest", 4321.6);
    expect(row).toEqual({
      model: "claude-opus-5-5",
      audience: "guest",
      status: "ok",
      stop_reason: "end_turn",
      model_calls: 2,
      tool_calls: 3,
      input_tokens: 120,
      output_tokens: 900,
      cache_read_input_tokens: 15000,
      cache_creation_input_tokens: 4000,
      cost_usd: 0.0412,
      duration_ms: 4322,
    });
  });
});
