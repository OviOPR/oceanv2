import { strFromU8, unzipSync } from "fflate";
import { z } from "zod";
import { requireEnv } from "../../env";
import { fetchWithRetry } from "../http";
import { bboxToGeoJsonPolygon, type BBox } from "../regions";
import { refreshMpaFishing, upsertDataset, upsertGeoRows } from "../store";
import type { IngestSource } from "../types";

// Global Fishing Watch 4Wings report API (v3). Needs a free API token.
const REPORT_URL = "https://gateway.api.globalfishingwatch.org/v3/4wings/report";
const DATASET = "public-global-fishing-effort:latest";
const SOURCE_NAME = "Global Fishing Watch";
/** LOW spatial resolution = 0.1° cells. */
const CELL_DEG = 0.1;

const entrySchema = z
  .object({
    lat: z.number(),
    lon: z.number(),
    hours: z.number(),
    geartype: z.string().nullable().optional(),
  })
  .passthrough();
export type GfwEntry = z.infer<typeof entrySchema>;

/** Last complete calendar year, e.g. 2025 when run in 2026. */
export function reportYear(now: Date = new Date()): number {
  return now.getUTCFullYear() - 1;
}

export function reportUrl(year: number): URL {
  const url = new URL(REPORT_URL);
  const p = url.searchParams;
  p.set("spatial-resolution", "LOW");
  p.set("temporal-resolution", "ENTIRE");
  p.set("group-by", "GEARTYPE");
  p.set("datasets[0]", DATASET);
  p.set("date-range", `${year}-01-01,${year}-12-31`);
  p.set("format", "JSON");
  return url;
}

/**
 * The report comes back as a zip (data file + caveats). Its JSON has the shape
 * { entries: [ { "<dataset id>": [ {lat, lon, hours, geartype, …}, … ] } ] }.
 */
export function parseReportZip(zip: Uint8Array): GfwEntry[] {
  const files = unzipSync(zip);
  const jsonName = Object.keys(files).find((n) => n.toLowerCase().endsWith(".json"));
  if (!jsonName)
    throw new Error(`GFW report zip has no JSON file (got: ${Object.keys(files).join(", ")})`);
  return parseReportJson(JSON.parse(strFromU8(files[jsonName]!)));
}

export function parseReportJson(data: unknown): GfwEntry[] {
  const parsed = z
    .object({ entries: z.array(z.record(z.string(), z.array(z.unknown()))) })
    .parse(data);
  return parsed.entries.flatMap((group) =>
    Object.values(group).flatMap((rows) => rows.map((r) => entrySchema.parse(r))),
  );
}

export function toFishingRow(e: GfwEntry, year: number, datasetId: number, retrievedAt: string) {
  const gear = e.geartype ?? "unknown";
  return {
    dataset_id: datasetId,
    external_id: `${year}:${gear}:${e.lat.toFixed(2)}:${e.lon.toFixed(2)}`,
    period_start: `${year}-01-01`,
    period_end: `${year}-12-31`,
    gear_type: gear,
    flag: null,
    intensity: e.hours,
    geom: { type: "Point", coordinates: [e.lon, e.lat] },
    source_url: "https://globalfishingwatch.org/our-apis/",
    source_name: SOURCE_NAME,
    retrieved_at: retrievedAt,
    confidence: 0.8,
    status: "confirmed" as const,
  };
}

async function fetchReport(token: string, bbox: BBox, year: number): Promise<GfwEntry[]> {
  const geojson = {
    type: "FeatureCollection",
    features: [{ type: "Feature", properties: {}, geometry: bboxToGeoJsonPolygon(bbox) }],
  };
  const post = (body: unknown) =>
    fetchWithRetry(
      reportUrl(year),
      {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify(body),
      },
      { timeoutMs: 300_000 },
    );
  // GFW docs show `geojson` both as an object and as a JSON string; try both.
  let res = await post({ geojson });
  if (res.status === 400 || res.status === 422)
    res = await post({ geojson: JSON.stringify(geojson) });
  if (!res.ok) {
    throw new Error(`GFW report HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  // Zip files start with "PK"; fall back to plain JSON just in case.
  return bytes[0] === 0x50 && bytes[1] === 0x4b
    ? parseReportZip(bytes)
    : parseReportJson(JSON.parse(strFromU8(bytes)));
}

export const gfw: IngestSource = {
  id: "gfw",
  requiredEnv: ["GFW_API_TOKEN"],
  meta: {
    name: SOURCE_NAME,
    homepageUrl: "https://globalfishingwatch.org/our-apis/",
    license: "CC BY-NC 4.0 — non-commercial use only; attribution required.",
    attribution: "Powered by Global Fishing Watch (https://globalfishingwatch.org).",
    requiresKey: true,
  },

  async run({ sql, regions, retrievedAt, log }) {
    const token = requireEnv("GFW_API_TOKEN");
    const year = reportYear();
    const datasetId = await upsertDataset(sql, {
      slug: "gfw-fishing-effort",
      name: `Global Fishing Watch apparent fishing effort (${CELL_DEG}° cells, ${year})`,
      description: "Apparent fishing hours from AIS, aggregated per grid cell and gear type.",
      license: this.meta.license,
      attribution: `Global Fishing Watch. ${DATASET}, ${year}-01-01 to ${year}-12-31. Accessed ${retrievedAt.slice(0, 10)} at https://globalfishingwatch.org/our-apis/.`,
      source_url: this.meta.homepageUrl,
      source_name: SOURCE_NAME,
      retrieved_at: retrievedAt,
      confidence: 0.8,
      status: "confirmed",
    });

    let total = 0;
    for (const region of regions) {
      // Reports run one at a time per token, so regions are fetched sequentially.
      const entries = await fetchReport(token, region.bbox, year);
      const written = await upsertGeoRows(sql, {
        table: "fishing_activity",
        geom: "point",
        rows: entries.map((e) => toFishingRow(e, year, datasetId, retrievedAt)),
        columns: {
          dataset_id: "bigint",
          external_id: "text",
          period_start: "date",
          period_end: "date",
          gear_type: "text",
          flag: "text",
          intensity: "numeric",
          source_url: "text",
          source_name: "text",
          retrieved_at: "timestamptz",
          confidence: "numeric",
          status: "data_status",
        },
      });
      log(`${region.name}: ${written} cells (${year})`);
      total += written;
    }
    log(`fishing totals refreshed for ${await refreshMpaFishing(sql)} protected areas`);
    return { rows: total, message: `year ${year}` };
  },
};
