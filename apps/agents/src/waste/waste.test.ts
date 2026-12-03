// Unit tests with saved fixtures (SYNTHETIC responses in each API's shape).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { aggregateHotspot, sentinelLink, type ReportForAggregate } from "./merge";
import { inRegions } from "../ingest/regions";
import { looksRelevant } from "./prefilter";
import { hotspotConfidence, isOfficialPublisher } from "./score";
import { parseGdeltDate, parseGdeltResponse } from "./sources/gdelt";
import { parseMastodonStatuses, stripHtml } from "./sources/mastodon";
import { parseRedditListing } from "./sources/reddit";
import { parseYouTubeSearch, YOUTUBE_QUERY } from "./sources/youtube";

const fixture = (name: string) =>
  readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), "utf8");

describe("source parsers", () => {
  it("GDELT: maps articles, publisher = domain", () => {
    const items = parseGdeltResponse(fixture("gdelt-artlist.json"));
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      publisher: "news.example.ro",
      publishedAt: "2026-11-28T08:15:00Z",
      hasMedia: false,
    });
    expect(parseGdeltDate("bad")).toBeNull();
  });

  it("GDELT: rate-limit text is an error, not an empty result", () => {
    expect(() => parseGdeltResponse("Please limit requests to one every 5 seconds")).toThrow(
      /GDELT/,
    );
  });

  it("Mastodon: strips HTML, skips boosts, flags photos", () => {
    const items = parseMastodonStatuses(JSON.parse(fixture("mastodon-tag.json")));
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ publisher: "cleanup@mastodon.example", hasMedia: true });
    expect(items[0]!.content).toContain('"ghost nets"');
    expect(stripHtml("<p>a &amp; b</p>")).toBe("a & b");
  });

  it("Reddit and YouTube: official API shapes", () => {
    expect(parseRedditListing(JSON.parse(fixture("reddit-search.json")))[0]).toMatchObject({
      url: "https://www.reddit.com/r/Fixture/comments/abc/oil_on_beach/",
      publisher: "reddit:u/fixture_user",
      hasMedia: true,
    });
    expect(parseYouTubeSearch(JSON.parse(fixture("youtube-search.json")))[0]).toMatchObject({
      url: "https://www.youtube.com/watch?v=FIXTURE01",
      hasMedia: true,
    });
  });
});

describe("prefilter (multilingual)", () => {
  it.each([
    "Tonnes of plastic on the beach",
    "Deșeuri pe plaja din Constanța",
    "Пластмасови отпадъци край Варна",
    "Plajda plastik kirliliği",
    "Πλαστικά στην παραλία",
    "Rifiuti sulla spiaggia",
  ])("keeps %s", (t) => expect(looksRelevant(t)).toBe(true));
  it("drops unrelated text", () =>
    expect(looksRelevant("Football match tonight in Varna")).toBe(false));
});

describe("confidence scoring", () => {
  it("caps single-source reports at 0.5", () => {
    expect(hotspotConfidence({ independentSources: 1, anyPhoto: true, anyOfficial: true })).toBe(
      0.5,
    );
    expect(hotspotConfidence({ independentSources: 1, anyPhoto: false, anyOfficial: false })).toBe(
      0.3,
    );
  });
  it("rises with independent sources, photos and official sources", () => {
    expect(hotspotConfidence({ independentSources: 2, anyPhoto: false, anyOfficial: false })).toBe(
      0.45,
    );
    expect(hotspotConfidence({ independentSources: 3, anyPhoto: true, anyOfficial: true })).toBe(
      0.85,
    );
    expect(hotspotConfidence({ independentSources: 9, anyPhoto: true, anyOfficial: true })).toBe(
      0.95,
    );
  });
  it("recognises official publishers but not social accounts", () => {
    expect(isOfficialPublisher("www.mmediu.ro")).toBe(true);
    expect(isOfficialPublisher("emsa.europa.eu")).toBe(true);
    expect(isOfficialPublisher("news.example.ro")).toBe(false);
    expect(isOfficialPublisher("someone@mastodon.gov")).toBe(false);
  });
});

const report = (over: Partial<ReportForAggregate>): ReportForAggregate => ({
  waste_type: "plastic",
  size_estimate: null,
  observed_date: "2026-11-28",
  language: "en",
  publisher: "a.example",
  has_photo: false,
  is_official: false,
  lon: 28.6,
  lat: 44.2,
  source_url: "https://a.example/1",
  source_name: "a.example",
  near_duplicate_of: null,
  agent_item_id: 1,
  ...over,
});

describe("hotspot aggregation and corroboration", () => {
  it("one source stays unverified", () => {
    const a = aggregateHotspot([report({})]);
    expect(a).toMatchObject({ status: "unverified", source_count: 1, confidence: 0.3 });
  });

  it("two independent publishers corroborate", () => {
    const a = aggregateHotspot([
      report({}),
      report({
        publisher: "b.example",
        source_url: "https://b.example/2",
        agent_item_id: 2,
        language: "ro",
        observed_date: "2026-11-27",
      }),
    ]);
    expect(a).toMatchObject({
      status: "corroborated",
      source_count: 2,
      first_observed: "2026-11-27",
      last_observed: "2026-11-28",
    });
    expect(a.languages).toEqual(["en", "ro"]);
    expect(a.sources).toHaveLength(2);
  });

  it("a near-duplicate copy is listed but not counted as independent", () => {
    const a = aggregateHotspot([
      report({}),
      report({
        publisher: "copy.example",
        source_url: "https://copy.example/1",
        agent_item_id: 2,
        near_duplicate_of: 1,
      }),
    ]);
    expect(a).toMatchObject({ status: "unverified", source_count: 1 });
    expect(a.sources.map((s) => s.independent)).toEqual([true, false]);
  });

  it("never picks a copy as the primary source", () => {
    const a = aggregateHotspot([
      report({
        publisher: "copy.example",
        source_url: "https://copy.example/1",
        agent_item_id: 2,
        near_duplicate_of: 1,
      }),
      report({}),
    ]);
    expect(a.source_url).toBe("https://a.example/1");
  });

  it("the same publisher twice is one source", () => {
    expect(
      aggregateHotspot([
        report({}),
        report({ agent_item_id: 2, source_url: "https://a.example/2" }),
      ]).source_count,
    ).toBe(1);
  });

  it("prefers an official source as the primary link", () => {
    const a = aggregateHotspot([
      report({}),
      report({
        publisher: "mmediu.ro",
        is_official: true,
        source_url: "https://mmediu.ro/x",
        agent_item_id: 2,
      }),
    ]);
    expect(a.source_url).toBe("https://mmediu.ro/x");
  });
});

describe("helpers", () => {
  it("region filter", () => {
    expect(inRegions(28.6, 44.2)).toBe(true); // Constanța
    expect(inRegions(-0.1, 51.5)).toBe(false); // London
  });
  it("Sentinel-2 link points at the location", () => {
    const u = new URL(sentinelLink(28.6, 44.2, "2026-11-28"));
    expect(u.hostname).toBe("browser.dataspace.copernicus.eu");
    expect(u.searchParams.get("lat")).toBe("44.2000");
  });
});

describe("geocoding fallbacks", () => {
  it("only shortens the stated place", async () => {
    const { placeVariants } = await import("../agents/geocode");
    expect(placeVariants("Seabed off Varna, Bulgaria")).toEqual([
      "Seabed off Varna, Bulgaria",
      "Varna, Bulgaria",
    ]);
    expect(placeVariants("Mamaia beach, Constanța, Romania")).toEqual([
      "Mamaia beach, Constanța, Romania",
      "Constanța, Romania",
    ]);
    expect(placeVariants("Varna")).toEqual(["Varna"]);
  });
});

describe("YouTube query", () => {
  it("uses OR (not pipes) and names our seas", () => {
    expect(YOUTUBE_QUERY).not.toContain("|");
    expect(YOUTUBE_QUERY).toContain('"oil spill" OR');
    expect(YOUTUBE_QUERY).toContain('"Black Sea"');
    expect(YOUTUBE_QUERY).toContain('"Mediterranean"');
  });
});
