import { describe, expect, it } from "vitest";
import { bboxToWkt, parseRegions } from "./regions";

describe("regions", () => {
  it("defaults to Black Sea + Mediterranean", () => {
    expect(parseRegions(undefined).map((r) => r.id)).toEqual(["black_sea", "mediterranean"]);
  });
  it("rejects unknown regions", () => {
    expect(() => parseRegions("atlantis")).toThrow(/Unknown region/);
  });
  it("builds a closed WKT polygon", () => {
    expect(bboxToWkt([1, 2, 3, 4])).toBe("POLYGON((1 2,3 2,3 4,1 4,1 2))");
  });
});
