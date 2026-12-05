import { describe, expect, it } from "vitest";
import { syncDays } from "./sync";

describe("syncDays", () => {
  const now = new Date("2026-12-05T12:00:00Z");
  it("reads 3 days the first time", () => expect(syncDays(null, now)).toBe(3));
  it("reads since the last sync, at least 1 and at most 7 days", () => {
    expect(syncDays(new Date("2026-12-05T09:00:00Z"), now)).toBe(1);
    expect(syncDays(new Date("2026-12-02T13:00:00Z"), now)).toBe(3);
    expect(syncDays(new Date("2026-10-01T00:00:00Z"), now)).toBe(7);
  });
});
