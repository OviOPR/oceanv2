import { describe, expect, it } from "vitest";
import { costUsd } from "./pricing";

describe("costUsd", () => {
  it("prices input, output and cache tokens", () => {
    const usage = {
      input_tokens: 1_000_000,
      output_tokens: 1_000_000,
      cache_read_input_tokens: 1_000_000,
      cache_creation_input_tokens: 1_000_000,
    };
    expect(costUsd("claude-opus-5-5", usage)).toBeCloseTo(4 + 20 + 0.2 + 5);
  });

  it("treats missing cache counts as zero", () => {
    expect(costUsd("claude-haiku-5-5", { input_tokens: 2_000_000, output_tokens: 0 })).toBeCloseTo(
      0.2,
    );
  });

  it("refuses unknown models", () => {
    expect(() => costUsd("unknown-model", { input_tokens: 1, output_tokens: 1 })).toThrow(
      /No price/,
    );
  });
});
