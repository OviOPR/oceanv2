import { describe, expect, it } from "vitest";
import { queryMapDataInput, runTool, sourcesFrom, summariseFeatures } from "./tools";

const P = (props: Record<string, unknown>, lon = 30, lat = 44) => ({
  id: Math.floor(Math.random() * 1e6),
  geometry: { type: "Point", coordinates: [lon, lat] },
  properties: {
    source_name: "OBIS",
    source_url: "https://obis.org/dataset/a",
    status: "confirmed",
    confidence: 0.8,
    ...props,
  },
});

describe("summariseFeatures", () => {
  const features = [
    P({ scientific_name: "Larus michahellis", observed_at: "2018-05-01" }),
    P({ scientific_name: "Larus michahellis", observed_at: "2016-01-01" }),
    P({
      scientific_name: "Delphinus delphis",
      observed_at: "2020-07-01",
      status: "unverified",
      confidence: 0.3,
    }),
  ];

  it("counts by category and includes coordinates and provenance", () => {
    const s = summariseFeatures("species", features);
    expect(s.matching).toBe(3);
    expect(s.breakdown[0]).toEqual({ scientific_name: "Larus michahellis", count: 2 });
    expect(s.examples[0]).toMatchObject({
      lon: 30,
      lat: 44,
      source_url: "https://obis.org/dataset/a",
    });
    expect(s.examples[0]).not.toHaveProperty("dataset_id");
  });

  it("applies status, confidence, text and date filters", () => {
    expect(summariseFeatures("species", features, { status: "unverified" }).matching).toBe(1);
    expect(summariseFeatures("species", features, { min_confidence: 0.5 }).matching).toBe(2);
    expect(summariseFeatures("species", features, { text: "delphinus" }).matching).toBe(1);
    expect(summariseFeatures("species", features, { date_from: "2017-01-01" }).matching).toBe(2);
  });

  it("sums fishing hours instead of counting", () => {
    const fishing = [
      P({ gear_type: "trawlers", intensity: 10.5 }),
      P({ gear_type: "trawlers", intensity: 2 }),
    ];
    expect(summariseFeatures("fishing", fishing).breakdown[0]).toEqual({
      gear_type: "trawlers",
      fishing_hours: 12.5,
    });
  });
});

describe("tool inputs", () => {
  it("requires a region or bbox, and a valid bbox", () => {
    expect(queryMapDataInput.safeParse({ layer: "species" }).success).toBe(false);
    expect(queryMapDataInput.safeParse({ layer: "species", region: "black_sea" }).success).toBe(
      true,
    );
    expect(queryMapDataInput.safeParse({ layer: "species", bbox: [10, 0, 5, 1] }).success).toBe(
      false,
    );
    expect(queryMapDataInput.safeParse({ layer: "profiles", region: "black_sea" }).success).toBe(
      false,
    );
  });

  it("returns an error result (not an exception) for bad input or unknown tools", async () => {
    const ctx = { supabase: {} as never, embedQuery: async () => [] };
    expect(await runTool("query_map_data", { layer: "species" }, ctx)).toMatchObject({
      isError: true,
    });
    expect(await runTool("drop_tables", {}, ctx)).toMatchObject({ isError: true });
  });
});

describe("sourcesFrom", () => {
  it("dedupes and skips rows without provenance", () => {
    expect(
      sourcesFrom([
        { source_name: "A", source_url: "https://a" },
        { source_name: "A", source_url: "https://a" },
        { name: "x" },
      ]),
    ).toEqual([
      { source_name: "A", source_url: "https://a", status: undefined, confidence: undefined },
    ]);
  });
});
