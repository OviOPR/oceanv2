import { describe, expect, it } from "vitest";
import { regionAt, REGIONS } from "./regions";

describe("regionAt", () => {
  it("finds the sea each region's own view is centred on", () => {
    expect(regionAt(...REGIONS.black_sea.view.center)).toBe("black_sea");
    expect(regionAt(...REGIONS.mediterranean.view.center)).toBe("mediterranean");
  });

  it("prefers the Black Sea where the boxes overlap, and is null elsewhere", () => {
    expect(regionAt(29, 41)).toBe("black_sea");
    expect(regionAt(-40, 40)).toBeNull();
  });
});
