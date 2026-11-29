import { z } from "zod";
import { fetchJson, sleep } from "../http";
import { bboxToWkt, type BBox } from "../regions";
import { upsertDataset, upsertGeoRows } from "../store";
import type { IngestSource } from "../types";

const API = "https://api.obis.org/v3";
const SOURCE_NAME = "OBIS";
const PAGE_SIZE = 1000;
/** Sample cap per region so the first ingest stays fast. */
const MAX_PER_REGION = 5000;
const START_DATE = "2015-01-01";

const occurrenceSchema = z.object({
  id: z.string(),
  dataset_id: z.string(),
  scientificName: z.string().optional(),
  vernacularName: z.string().optional(),
  decimalLatitude: z.number(),
  decimalLongitude: z.number(),
  eventDate: z.string().optional(),
  individualCount: z.union([z.number(), z.string()]).optional(),
});
const pageSchema = z.object({ total: z.number(), results: z.array(occurrenceSchema) });
export type ObisOccurrence = z.infer<typeof occurrenceSchema>;

const datasetSchema = z.object({
  results: z.array(
    z.object({
      id: z.string(),
      title: z.string().nullable().optional(),
      citation: z.string().nullable().optional(),
      intellectualrights: z.string().nullable().optional(),
      abstract: z.string().nullable().optional(),
    }),
  ),
});

export function occurrenceUrl(bbox: BBox, after?: string): URL {
  const url = new URL(`${API}/occurrence`);
  const p = url.searchParams;
  p.set("geometry", bboxToWkt(bbox));
  p.set("startdate", START_DATE);
  p.set("size", String(PAGE_SIZE));
  p.set(
    "fields",
    "id,dataset_id,scientificName,vernacularName,decimalLatitude,decimalLongitude,eventDate,individualCount",
  );
  if (after) p.set("after", after);
  return url;
}

/** Full calendar date only (OBIS dates can be ranges or partial like "2016-05"). */
export function parseEventDate(value: string | undefined): string | null {
  const m = value?.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1]! : null;
}

export function parseCount(value: number | string | undefined): number | null {
  if (value === undefined) return null;
  const n = typeof value === "number" ? value : Number.parseFloat(value);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

export function toObservationRow(o: ObisOccurrence, datasetId: number | null, retrievedAt: string) {
  return {
    dataset_id: datasetId,
    external_id: o.id,
    scientific_name: o.scientificName ?? "Unknown",
    common_name: o.vernacularName ?? null,
    observed_at: parseEventDate(o.eventDate),
    individual_count: parseCount(o.individualCount),
    geom: { type: "Point", coordinates: [o.decimalLongitude, o.decimalLatitude] },
    source_url: `https://obis.org/dataset/${o.dataset_id}`,
    source_name: SOURCE_NAME,
    retrieved_at: retrievedAt,
    confidence: 0.8,
    status: "confirmed" as const,
  };
}

export const obis: IngestSource = {
  id: "obis",
  requiredEnv: [],
  meta: {
    name: SOURCE_NAME,
    homepageUrl: "https://obis.org/",
    license:
      "Per dataset (CC0, CC BY or CC BY-NC); each dataset's licence is stored in public.datasets. Cite the original datasets.",
    attribution:
      "OBIS (2026) Ocean Biodiversity Information System. Intergovernmental Oceanographic Commission of UNESCO. www.obis.org.",
    requiresKey: false,
  },

  async run({ sql, regions, retrievedAt, log }) {
    const occurrences: ObisOccurrence[] = [];
    for (const region of regions) {
      let after: string | undefined;
      let fetched = 0;
      while (fetched < MAX_PER_REGION) {
        const page = pageSchema.parse(await fetchJson(occurrenceUrl(region.bbox, after)));
        occurrences.push(...page.results);
        fetched += page.results.length;
        if (page.results.length < PAGE_SIZE) break;
        after = page.results.at(-1)!.id;
        await sleep(200);
      }
      log(`${region.name}: fetched ${fetched} occurrences since ${START_DATE}`);
    }

    // One datasets row per OBIS dataset, carrying its own licence and citation.
    const datasetIds = new Map<string, number>();
    for (const id of new Set(occurrences.map((o) => o.dataset_id))) {
      const meta = datasetSchema.parse(await fetchJson(`${API}/dataset/${id}`)).results[0];
      datasetIds.set(
        id,
        await upsertDataset(sql, {
          slug: `obis-${id}`,
          name: meta?.title ?? `OBIS dataset ${id}`,
          description: meta?.abstract?.slice(0, 2000) ?? null,
          license: meta?.intellectualrights ?? null,
          attribution: meta?.citation ?? null,
          source_url: `https://obis.org/dataset/${id}`,
          source_name: SOURCE_NAME,
          retrieved_at: retrievedAt,
          confidence: 0.8,
          status: "confirmed",
        }),
      );
      await sleep(100);
    }
    log(`${datasetIds.size} source datasets registered`);

    const rows = occurrences.map((o) =>
      toObservationRow(o, datasetIds.get(o.dataset_id) ?? null, retrievedAt),
    );
    const written = await upsertGeoRows(sql, {
      table: "species_observations",
      geom: "point",
      rows,
      columns: {
        dataset_id: "bigint",
        external_id: "text",
        scientific_name: "text",
        common_name: "text",
        observed_at: "timestamptz",
        individual_count: "integer",
        source_url: "text",
        source_name: "text",
        retrieved_at: "timestamptz",
        confidence: "numeric",
        status: "data_status",
      },
    });
    return { rows: written, message: `${datasetIds.size} datasets` };
  },
};
