import { describe, expect, it } from "vitest";
import { wordOverlap } from "../news/collect";
import { aggregateIncident, type IncidentReportRow } from "./aggregate";
import { isCredible } from "./credibility";
import { templateExplanation } from "./explain";
import { estimateImpact } from "./impact";
import { looksLikeVesselIncident } from "./prefilter";
import { CONFLICT_SOURCES, CONFLICT_YOUTUBE_QUERY } from "./sources";
import { parseMastodonStatuses } from "../waste/sources/mastodon";
import { parseYouTubeSearch } from "../waste/sources/youtube";

const row = (over: Partial<IncidentReportRow>): IncidentReportRow => ({
  agent_item_id: 1,
  near_duplicate_of: null,
  incident_type: "mine",
  vessel_name: "Test Vessel",
  vessel_type: "products tanker",
  flag: "Liberia",
  cargo: "unknown",
  cargo_amount_text: null,
  spill_reported: null,
  spill_tonnes_min: null,
  spill_tonnes_max: null,
  weapon_type: "mine",
  occurred_date: "2023-10-16",
  publisher: "splash247.com",
  is_credible: true,
  is_official: false,
  lon: 29.7,
  lat: 45.35,
  source_url: "https://a.example/1",
  source_name: "A",
  ...over,
});

describe("aggregateIncident", () => {
  it("one credible source stays unverified", () => {
    expect(aggregateIncident([row({})])).toMatchObject({
      status: "unverified",
      credible_sources: 1,
      confidence: 0.3,
    });
  });

  it("two independent credible sources corroborate; date disagreement is kept", () => {
    const a = aggregateIncident([
      row({}),
      row({
        agent_item_id: 2,
        publisher: "en.defence-ua.com",
        source_url: "https://b.example/2",
        occurred_date: "2023-10-15",
      }),
    ]);
    expect(a).toMatchObject({
      status: "corroborated",
      credible_sources: 2,
      confidence: 0.45,
      dates_disagree: true,
      first_reported: "2023-10-15",
    });
  });

  it("non-credible sources never corroborate", () => {
    const a = aggregateIncident([
      row({ publisher: "someone@social.example", is_credible: false }),
      row({
        agent_item_id: 2,
        publisher: "blog.example",
        is_credible: false,
        source_url: "https://b.example",
      }),
    ]);
    expect(a.status).toBe("unverified");
    expect(a.confidence).toBeLessThanOrEqual(0.2);
  });

  it("a syndicated copy does not count as a second source", () => {
    const a = aggregateIncident([
      row({}),
      row({
        agent_item_id: 2,
        near_duplicate_of: 1,
        publisher: "reuters.com",
        source_url: "https://copy",
      }),
    ]);
    expect(a.status).toBe("unverified");
  });

  it("keeps a stated cargo over 'unknown' and the widest stated spill range", () => {
    const a = aggregateIncident([
      row({ cargo: "fuel", spill_reported: true, spill_tonnes_min: 10, spill_tonnes_max: 20 }),
      row({
        agent_item_id: 2,
        publisher: "reuters.com",
        cargo: "unknown",
        spill_tonnes_min: 5,
        source_url: "https://b",
      }),
    ]);
    expect(a).toMatchObject({
      cargo: "fuel",
      spill_reported: true,
      spill_tonnes_min: 5,
      spill_tonnes_max: 20,
    });
  });
});

describe("filters and credibility", () => {
  it("needs both a vessel and an incident term", () => {
    expect(looksLikeVesselIncident("Tanker hits mine in Black Sea")).toBe(true);
    expect(looksLikeVesselIncident("Танкер підірвався на міні")).toBe(true);
    expect(looksLikeVesselIncident("New ferry route opens")).toBe(false);
    expect(looksLikeVesselIncident("Missile strike on a power plant")).toBe(false);
  });

  it("treats agencies and maritime press as credible, not social accounts", () => {
    expect(isCredible("www.reuters.com")).toBe(true);
    expect(isCredible("splash247.com")).toBe(true);
    expect(isCredible("someone@mastodon.social")).toBe(false);
    expect(isCredible("random-blog.example")).toBe(false);
  });

  it("word overlap separates copies from independent write-ups", () => {
    const a = "A Liberian-flagged products tanker struck a mine near the Bystroe Canal on Sunday";
    expect(wordOverlap(a, a)).toBe(1);
    expect(
      wordOverlap(a, "The oil tanker Ali Najafov was hit by a sea mine near the coast of Romania"),
    ).toBeLessThan(0.2);
  });
});

describe("template explanation", () => {
  it("states status and that impact is an estimate, using only given facts", () => {
    const impact = estimateImpact(
      {
        cargo: "unknown",
        vessel_type: "products tanker",
        spill_reported: null,
        spill_tonnes_min: null,
        spill_tonnes_max: null,
      },
      {
        radius_km: 25,
        nearest_protected_area: {
          name: "Dunaiskyi",
          designation: null,
          distance_km: 0,
          inside: true,
          source_url: "https://x",
        },
        protected_areas_within_radius: 7,
        species_observations_within_radius: 65,
        distinct_species_within_radius: 37,
        fishing_cells_within_radius: 0,
        fishing_hours_within_radius: 0,
        fishing_data_loaded: false,
      },
    );
    const text = templateExplanation({
      incident: {
        incident_type: "mine",
        vessel_name: "Ali Najafov",
        vessel_type: "products tanker",
        status: "corroborated",
        credible_sources: 2,
        occurred_date: "2023-10-15",
        spill_reported: null,
      },
      impact,
    });
    expect(text).toMatch(/Corroborated by 2/);
    expect(text).toMatch(/Impact estimate/);
    expect(text).toMatch(/inside Dunaiskyi/);
  });
});

describe("conflict sources", () => {
  it("reads every source under its own key", () => {
    expect(CONFLICT_SOURCES.map((s) => s.key)).toEqual([
      "gdelt-conflict",
      "youtube-conflict",
      "mastodon-conflict",
      "rss-conflict",
      "wikipedia-ship-losses",
    ]);
  });

  it("builds the YouTube query with OR, not pipes, and names our seas", () => {
    expect(CONFLICT_YOUTUBE_QUERY).not.toContain("|");
    expect(CONFLICT_YOUTUBE_QUERY).toContain('"drone" OR');
    expect(CONFLICT_YOUTUBE_QUERY).toContain('"Black Sea"');
  });

  it("tags parsed items with the source key it is given", () => {
    // SYNTHETIC FIXTURES shaped like each API's response.
    const yt = parseYouTubeSearch(
      {
        items: [
          {
            id: { videoId: "abc" },
            snippet: {
              publishedAt: "2026-12-01T00:00:00Z",
              title: "Drone hits tanker",
              description: "Test",
              channelTitle: "Test channel",
              channelId: "c1",
            },
          },
        ],
      },
      "youtube-conflict",
    );
    expect(yt[0]!.sourceKey).toBe("youtube-conflict");
    const md = parseMastodonStatuses(
      [
        {
          id: "1",
          url: "https://mastodon.social/@t/1",
          uri: "https://mastodon.social/users/t/statuses/1",
          created_at: "2026-12-01T00:00:00Z",
          language: "en",
          content: "<p>Test post</p>",
          account: { acct: "t", url: "https://mastodon.social/@t" },
          media_attachments: [],
        },
      ],
      "mastodon-conflict",
    );
    expect(md[0]!.sourceKey).toBe("mastodon-conflict");
  });
});
