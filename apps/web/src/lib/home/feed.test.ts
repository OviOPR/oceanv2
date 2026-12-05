import { describe, expect, it } from "vitest";
import { clip, countVerified, isFeedKind, toFeedItems } from "./feed";

const prov = (id: number, status: string, review_status: string | null = "pending") => ({
  id,
  status,
  review_status,
  confidence: "0.30",
  source_name: "Example source",
  source_url: "https://example.org/a",
  retrieved_at: "2026-12-03T10:00:00Z",
  location_text: "Somewhere",
  explanation: null,
  description: "A short description.",
});

describe("home feed", () => {
  it("merges tables, newest first, and builds titles", () => {
    const items = toFeedItems({
      waste: [
        {
          ...prov(1, "unverified"),
          waste_type: "fishing_gear",
          observed_at: null,
          last_observed: "2026-12-01",
          source_count: 1,
        },
      ],
      conflict: [
        {
          ...prov(2, "corroborated"),
          incident_type: "mine",
          vessel_name: "Test Vessel",
          occurred_at: "2023-10-15T00:00:00Z",
          source_count: 2,
        },
        {
          ...prov(3, "unverified"),
          incident_type: "other",
          vessel_name: null,
          occurred_at: "2026-12-03T00:00:00Z",
          source_count: 1,
        },
      ],
      pressure: [
        { ...prov(4, "unverified"), type: "oil_pollution", severity: "low", occurred_at: null },
      ],
    });
    expect(items.map((i) => i.key)).toEqual(["pressure-4", "conflict-3", "waste-1", "conflict-2"]);
    expect(items.map((i) => i.title)).toEqual([
      "Oil pollution (low severity)",
      "Maritime incident",
      "Fishing gear waste",
      "Mine: Test Vessel",
    ]);
    expect(items[3]!.sourceCount).toBe(2);
    expect(items[0]!.confidence).toBe(0.3);
  });

  it("drops rejected and malformed rows", () => {
    const items = toFeedItems({
      pressure: [
        { ...prov(5, "unverified", "rejected"), type: "x", severity: "low", occurred_at: null },
        { id: 6 },
      ],
    });
    expect(items).toEqual([]);
  });

  it("never counts unverified items", () => {
    const items = toFeedItems({
      pressure: [
        { ...prov(7, "unverified"), type: "x", severity: "low", occurred_at: null },
        { ...prov(8, "confirmed", null), type: "x", severity: "low", occurred_at: null },
      ],
    });
    expect(items.find((i) => i.key === "pressure-7")!.unverified).toBe(true);
    expect(countVerified(items)).toBe(1);
  });

  it("clips long text at a word boundary", () => {
    expect(clip(null)).toBeNull();
    expect(clip("short")).toBe("short");
    const out = clip("word ".repeat(100), 40)!;
    expect(out.length).toBeLessThanOrEqual(41);
    expect(out.endsWith("…")).toBe(true);
  });

  it("recognises feed kinds", () => {
    expect(isFeedKind("waste")).toBe(true);
    expect(isFeedKind("species")).toBe(false);
    expect(isFeedKind(undefined)).toBe(false);
  });
});

describe("shortPlace and isTestData", () => {
  it("keeps the place and the country, dropping postcodes and districts", async () => {
    const { shortPlace } = await import("./feed");
    expect(
      shortPlace(
        "Approach to the Port of Odesa, Слобідка-Балтівка, Peresypskyi Raion, Odesa, 65042, Ukraine",
      ),
    ).toBe("Approach to the Port of Odesa, Ukraine");
    expect(shortPlace("Black Sea")).toBe("Black Sea");
    expect(shortPlace(null)).toBeNull();
  });

  it("recognises agent test fixtures", async () => {
    const { isTestData } = await import("./feed");
    expect(isTestData("Fixture feed (TEST DATA - not a real report)")).toBe(true);
    expect(isTestData("reuters.com via Wikipedia (CC BY-SA 4.0)")).toBe(false);
  });
});

describe("splitFeatured", () => {
  const item = (key: string, unverified: boolean) =>
    ({ key, unverified }) as unknown as import("./feed").FeedItem;

  it("leads with the newest verified report and keeps the rest in order", async () => {
    const { splitFeatured } = await import("./feed");
    const { featured, rest } = splitFeatured([item("a", true), item("b", false), item("c", true)]);
    expect(featured?.key).toBe("b");
    expect(rest.map((x) => x.key)).toEqual(["a", "c"]);
  });

  it("falls back to the newest report, and to nothing when empty", async () => {
    const { splitFeatured } = await import("./feed");
    expect(splitFeatured([item("a", true), item("b", true)]).featured?.key).toBe("a");
    expect(splitFeatured([])).toEqual({ featured: null, rest: [] });
  });
});
