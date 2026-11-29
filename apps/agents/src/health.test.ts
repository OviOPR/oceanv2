import { describe, expect, it } from "vitest";
import { health } from "./health";

describe("health", () => {
  it("reports ok with a timestamp", () => {
    const now = new Date("2026-11-29T00:00:00Z");
    expect(health(now)).toMatchObject({ service: "agents", ok: true, time: now.toISOString() });
  });
});
