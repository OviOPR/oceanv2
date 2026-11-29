import { describe, expect, it } from "vitest";
import { SECTIONS } from "./sections";

describe("SECTIONS", () => {
  it("lists the three pillars of the platform", () => {
    expect(SECTIONS.map((s) => s.title)).toEqual(["Ocean Intelligence Map", "Assistant", "Agents"]);
  });
});
