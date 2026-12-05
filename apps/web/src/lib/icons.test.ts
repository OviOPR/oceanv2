import { describe, expect, it } from "vitest";
import { ICON_PATHS, markerIconUrl, reportIcon } from "./icons";

describe("shared icons", () => {
  it("picks an icon by report kind and type", () => {
    expect(reportIcon("conflict", "mine")).toBe("mine");
    expect(reportIcon("conflict", "naval_drone_attack")).toBe("drone");
    expect(reportIcon("conflict", "something_new")).toBe("ship");
    expect(reportIcon("waste", "oil")).toBe("drop");
    expect(reportIcon("waste", "plastic")).toBe("bottle");
    expect(reportIcon("pressure", "heatwave")).toBe("alert");
  });

  it("builds a map marker from the same glyph, in the layer colour", () => {
    const svg = decodeURIComponent(markerIconUrl("conflict", "mine", [213, 94, 0]).split(",")[1]!);
    expect(svg).toContain("rgb(213,94,0)");
    expect(svg).toContain(ICON_PATHS.mine);
  });
});
