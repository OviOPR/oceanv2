import { describe, expect, it } from "vitest";
import { bboxSchema, mapContextSchema, mapLayerIdSchema } from "./map";

describe("bboxSchema", () => {
  it("parses and clamps", () => {
    expect(bboxSchema.parse("-200,-95,30.5,47")).toEqual([-180, -90, 30.5, 47]);
  });
  it("rejects malformed or inverted boxes", () => {
    expect(bboxSchema.safeParse("1,2,3").success).toBe(false);
    expect(bboxSchema.safeParse("a,b,c,d").success).toBe(false);
    expect(bboxSchema.safeParse("10,0,5,1").success).toBe(false);
  });
});

describe("mapLayerIdSchema", () => {
  it("only allows known layers", () => {
    expect(mapLayerIdSchema.safeParse("species").success).toBe(true);
    expect(mapLayerIdSchema.safeParse("profiles").success).toBe(false);
  });
});

describe("mapContextSchema", () => {
  const ok = { bbox: [27, 40, 42, 47], layers: ["conflict", "overlap"] };
  it("accepts a view with an optional selected feature", () => {
    expect(mapContextSchema.safeParse(ok).success).toBe(true);
    expect(
      mapContextSchema.safeParse({ ...ok, selected: { layer: "overlap", id: 3, title: "Area" } })
        .success,
    ).toBe(true);
  });
  it("rejects unknown layers, inverted boxes and long titles", () => {
    expect(mapContextSchema.safeParse({ ...ok, layers: ["profiles"] }).success).toBe(false);
    expect(mapContextSchema.safeParse({ ...ok, bbox: [42, 40, 27, 47] }).success).toBe(false);
    expect(
      mapContextSchema.safeParse({
        ...ok,
        selected: { layer: "waste", id: 1, title: "x".repeat(201) },
      }).success,
    ).toBe(false);
  });
});
