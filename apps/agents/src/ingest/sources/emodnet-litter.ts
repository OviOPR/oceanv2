import { z } from "zod";
import { fetchJson, sleep } from "../http";
import type { BBox } from "../regions";
import { upsertDataset, upsertGeoRows } from "../store";
import type { IngestSource } from "../types";

// EMODnet Chemistry beach-litter product (EU-MSFD official monitoring): the
// median number of litter items per 100 m of beach, per beach and year. Public
// WFS, no key. CC BY 4.0 with a mandatory citation (see meta.attribution).
const WFS = "https://sextant.ifremer.fr/services/wfs/emodnet_chemistry2";
const LAYER = "ms:bl_totalabundance_monitoring";
const RECORD_URL =
  "https://emodnet.ec.europa.eu/geonetwork/srv/eng/catalog.search#/metadata/0bb821cc-2b7d-4765-b059-592a16692ea5";
const SOURCE_NAME = "EMODnet Chemistry (beach litter)";
const PAGE_SIZE = 1000;

const featureSchema = z.object({
  properties: z.object({
    beachcode: z.string(),
    beachname: z.string().nullable().optional(),
    country_name: z.string().nullable().optional(),
    year: z.coerce.number().int(),
    nbsurvey: z.coerce.number().nullable().optional(),
    litterabundance: z.coerce.number().nullable().optional(),
  }),
  geometry: z.object({
    type: z.literal("Point"),
    coordinates: z.tuple([z.number(), z.number()]),
  }),
});
const pageSchema = z.object({ features: z.array(featureSchema) });
export type LitterFeature = z.infer<typeof featureSchema>;

/** WFS 2.0 with EPSG:4326 takes the bbox in latitude, longitude order. */
export function litterPageUrl([minLon, minLat, maxLon, maxLat]: BBox, start: number): URL {
  const url = new URL(WFS);
  const p = url.searchParams;
  p.set("service", "WFS");
  p.set("version", "2.0.0");
  p.set("request", "GetFeature");
  p.set("typeNames", LAYER);
  p.set("outputFormat", "application/json");
  p.set("srsName", "EPSG:4326");
  p.set("bbox", `${minLat},${minLon},${maxLat},${maxLon},urn:ogc:def:crs:EPSG::4326`);
  p.set("count", String(PAGE_SIZE));
  p.set("startIndex", String(start));
  return url;
}

/** One hotspot per beach: its most recent surveyed year, plus the years covered. */
export function toBeachRows(features: LitterFeature[], retrievedAt: string) {
  const byBeach = new Map<string, LitterFeature[]>();
  for (const f of features) {
    if (f.properties.litterabundance == null) continue;
    const list = byBeach.get(f.properties.beachcode) ?? [];
    list.push(f);
    byBeach.set(f.properties.beachcode, list);
  }
  return [...byBeach.entries()].map(([code, list]) => {
    list.sort((a, b) => a.properties.year - b.properties.year);
    const first = list[0]!.properties;
    const last = list.at(-1)!;
    const p = last.properties;
    const name = [p.beachname, p.country_name].filter(Boolean).join(", ") || code;
    const items = Math.round(p.litterabundance!);
    const surveys = p.nbsurvey ? `, ${p.nbsurvey} survey${p.nbsurvey === 1 ? "" : "s"}` : "";
    return {
      external_id: code,
      waste_type: "beach_litter",
      estimated_size: `${items} items per 100 m (median, ${p.year}${surveys})`,
      description: `Official beach-litter monitoring at ${name}: median ${items} items per 100 m of beach in ${p.year}. Surveyed ${list.length} year${list.length === 1 ? "" : "s"} between ${first.year} and ${p.year}.`,
      location_text: name,
      observed_at: `${p.year}-12-31T00:00:00Z`,
      first_observed: `${first.year}-01-01`,
      last_observed: `${p.year}-12-31`,
      geom: { type: "Point", coordinates: last.geometry.coordinates },
      source_url: RECORD_URL,
      source_name: SOURCE_NAME,
      retrieved_at: retrievedAt,
      confidence: 0.95,
      status: "confirmed" as const,
    };
  });
}

export const emodnetLitter: IngestSource = {
  id: "emodnet-litter",
  requiredEnv: [],
  meta: {
    name: SOURCE_NAME,
    homepageUrl: RECORD_URL,
    license: "CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), citation mandatory.",
    attribution:
      "This resource was generated in the framework of EMODnet Chemistry, under the support of DG MARE Call for Tender EASME/EMFF/2020/3.1.11/European Marine Observation and Data Network (EMODnet) - Lot 5 - Chemistry.",
    requiresKey: false,
  },

  async run({ sql, regions, retrievedAt, log }) {
    await upsertDataset(sql, {
      slug: "emodnet-beach-litter",
      name: "EMODnet Chemistry beach litter: median total abundance per 100 m (EU-MSFD monitoring)",
      license: this.meta.license,
      attribution: this.meta.attribution,
      source_url: RECORD_URL,
      source_name: SOURCE_NAME,
      retrieved_at: retrievedAt,
      confidence: 0.95,
      status: "confirmed",
    });

    let total = 0;
    for (const region of regions) {
      const features: LitterFeature[] = [];
      for (let start = 0; ; start += PAGE_SIZE) {
        const page = pageSchema.parse(await fetchJson(litterPageUrl(region.bbox, start)));
        features.push(...page.features);
        if (page.features.length < PAGE_SIZE) break;
        await sleep(500);
      }
      const rows = toBeachRows(features, retrievedAt);
      const n = await upsertGeoRows(sql, {
        table: "waste_hotspots",
        geom: "point",
        rows,
        columns: {
          external_id: "text",
          waste_type: "text",
          estimated_size: "text",
          description: "text",
          location_text: "text",
          observed_at: "timestamptz",
          first_observed: "date",
          last_observed: "date",
          source_url: "text",
          source_name: "text",
          retrieved_at: "timestamptz",
          confidence: "numeric",
          status: "data_status",
        },
      });
      log(`${region.name}: ${n} beaches (${features.length} beach-years)`);
      total += n;
    }
    return { rows: total };
  },
};
