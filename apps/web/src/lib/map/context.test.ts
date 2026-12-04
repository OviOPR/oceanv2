import { describe, expect, it } from "vitest";
import { askAboutQuestion, toMapContext } from "./context";
import type { Selection } from "./types";

const incident: Selection = {
  layerId: "conflict",
  feature: {
    type: "Feature",
    id: 12,
    geometry: { type: "Point", coordinates: [30, 44] },
    properties: { incident_type: "mine" },
  },
};

describe("toMapContext", () => {
  it("sends the view, the layers switched on and the selected feature", () => {
    expect(
      toMapContext(
        "27.00,40.50,42.00,47.00",
        { conflict: true, species: false, overlap: true },
        incident,
      ),
    ).toEqual({
      bbox: [27, 40.5, 42, 47],
      layers: ["conflict", "overlap"],
      selected: { layer: "conflict", id: 12, title: "mine" },
    });
  });

  it("is undefined before the map has a view, and keeps the view if the selection is bad", () => {
    expect(toMapContext(null, { conflict: true }, null)).toBeUndefined();
    const bad = { ...incident, feature: { ...incident.feature, id: Number.NaN } };
    expect(toMapContext("27,40,42,47", {}, bad)).toEqual({ bbox: [27, 40, 42, 47], layers: [] });
  });
});

describe("askAboutQuestion", () => {
  it("asks about protected areas and other features differently", () => {
    expect(askAboutQuestion(incident)).toContain("selected conflict incident (mine)");
    expect(
      askAboutQuestion({
        layerId: "overlap",
        feature: { ...incident.feature, properties: { name: "Danube Delta" } },
      }),
    ).toContain("selected protected area, Danube Delta");
  });
});
