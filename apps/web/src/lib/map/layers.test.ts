import { MAP_LAYER_IDS } from "@ocean/shared";
import { describe, expect, it } from "vitest";
import { LAYERS, OVERLAP_LAYER } from "./layers";

describe("map layer config", () => {
  it("covers every API layer", () => {
    expect(Object.keys(LAYERS).sort()).toEqual([...MAP_LAYER_IDS].sort());
  });

  it("uses distinct colours", () => {
    const colours = [...Object.values(LAYERS), OVERLAP_LAYER].map((l) => l.color.join(","));
    expect(new Set(colours).size).toBe(colours.length);
  });

  it("formats feature titles and fields", () => {
    expect(LAYERS.fishing.title({ gear_type: "drifting_longlines" })).toBe(
      "drifting longlines fishing",
    );
    const hours = LAYERS.fishing.fields.find((f) => f.key === "intensity")!;
    expect(hours.format!(1234.5, {})).toBe("1,234.5 hours");
  });
});
