import { describe, expect, it } from "vitest";
import {
  addDays,
  daysBetween,
  incidentIconUrl,
  INCIDENT_ICONS,
  timelineBounds,
  upTo,
} from "./incidents";

const f = (occurred_at: string | null) => ({ properties: { occurred_at } });

describe("incident icons", () => {
  it("has an icon for every extracted incident type and falls back to 'other'", () => {
    for (const t of [
      "missile_strike",
      "drone_strike",
      "naval_drone_attack",
      "mine",
      "seizure",
      "gunfire",
      "explosion_unknown_cause",
      "spill",
      "other",
    ]) {
      expect(INCIDENT_ICONS[t]).toBeDefined();
    }
    expect(incidentIconUrl("unknown_type")).toBe(incidentIconUrl("other"));
    expect(incidentIconUrl("mine")).toMatch(/^data:image\/svg\+xml/);
  });
});

describe("timeline", () => {
  const features = [f("2023-10-16T00:00:00+00:00"), f("2024-02-01"), f(null)];

  it("finds the date range", () => {
    expect(timelineBounds(features)).toEqual({ min: "2023-10-16", max: "2024-02-01" });
    expect(timelineBounds([f(null)])).toBeNull();
  });

  it("shows incidents up to the selected day, keeping undated ones", () => {
    expect(upTo(features, "2023-12-31")).toHaveLength(2);
    expect(upTo(features, "2024-02-01")).toHaveLength(3);
    expect(upTo(features, null)).toHaveLength(3);
  });

  it("does day arithmetic in UTC", () => {
    expect(addDays("2023-10-16", 20)).toBe("2023-11-05");
    expect(daysBetween("2023-10-16", "2024-02-01")).toBe(108);
  });
});
