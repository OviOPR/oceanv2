import { describe, expect, it } from "vitest";
import { health } from "./health";

describe("health", () => {
  it("reports ok with a timestamp and checks, and no secrets", () => {
    const now = new Date("2026-11-29T00:00:00Z");
    const h = health(now, "ok");
    expect(h).toMatchObject({
      service: "agents",
      ok: true,
      time: now.toISOString(),
      checks: { database: "ok" },
    });
    expect(JSON.stringify(h)).not.toMatch(/sk-ant|eyJ|postgres:\/\//);
  });
  it("is not ok when the database check fails", () => {
    expect(health(new Date(), "error").ok).toBe(false);
  });
});
