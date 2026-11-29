import { describe, expect, it } from "vitest";
import { bboxSchema, mapLayerIdSchema } from "./map";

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
