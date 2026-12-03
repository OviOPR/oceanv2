import { z } from "zod";
import { fetchJson, sleep } from "../http";
import type { BBox } from "../regions";
import { refreshMpaFishing, upsertDataset, upsertGeoRows } from "../store";
import type { IngestSource } from "../types";

// UNEP-WCMC's public ArcGIS service for the WDPA (polygon layer). No key needed.
const SERVICE =
  "https://data-gis.unep-wcmc.org/server/rest/services/ProtectedSites/The_World_Database_of_Protected_Areas/MapServer/1/query";
const PAGE_SIZE = 100;
const SOURCE_NAME = "WDPA (UNEP-WCMC & IUCN)";

const featureSchema = z.object({
  properties: z.object({
    site_id: z.union([z.number(), z.string()]),
    site_pid: z.union([z.number(), z.string()]),
    name_eng: z.string().nullable().optional(),
    name: z.string().nullable().optional(),
    desig_eng: z.string().nullable().optional(),
    iucn_cat: z.string().nullable().optional(),
  }),
  geometry: z
    .object({ type: z.enum(["Polygon", "MultiPolygon"]) })
    .passthrough()
    .nullable(),
});
const pageSchema = z.object({
  features: z.array(featureSchema),
  exceededTransferLimit: z.boolean().optional(),
  properties: z.object({ exceededTransferLimit: z.boolean().optional() }).optional(),
});
export type WdpaFeature = z.infer<typeof featureSchema>;

export function wdpaPageUrl(bbox: BBox, offset: number): URL {
  const url = new URL(SERVICE);
  const p = url.searchParams;
  p.set("where", "realm IN ('Marine','Coastal')");
  p.set("geometry", bbox.join(","));
  p.set("geometryType", "esriGeometryEnvelope");
  p.set("inSR", "4326");
  p.set("outSR", "4326");
  p.set("spatialRel", "esriSpatialRelIntersects");
  p.set("outFields", "site_id,site_pid,name_eng,name,desig_eng,iucn_cat");
  // ~100 m simplification keeps the map light while preserving shape.
  p.set("maxAllowableOffset", "0.001");
  p.set("geometryPrecision", "5");
  p.set("orderByFields", "objectid");
  p.set("resultOffset", String(offset));
  p.set("resultRecordCount", String(PAGE_SIZE));
  p.set("f", "geojson");
  return url;
}

export function toMpaRow(f: WdpaFeature, datasetId: number, retrievedAt: string) {
  const p = f.properties;
  return {
    dataset_id: datasetId,
    external_id: String(p.site_pid),
    name: p.name_eng || p.name || `WDPA ${p.site_id}`,
    designation: p.desig_eng ?? null,
    iucn_category: p.iucn_cat ?? null,
    geom: f.geometry,
    source_url: `https://www.protectedplanet.net/${p.site_id}`,
    source_name: SOURCE_NAME,
    retrieved_at: retrievedAt,
    confidence: 0.95,
    status: "confirmed" as const,
  };
}

export const wdpa: IngestSource = {
  id: "wdpa",
  requiredEnv: [],
  meta: {
    name: SOURCE_NAME,
    homepageUrl: "https://www.protectedplanet.net/",
    license:
      "WDPA Terms of Use: non-commercial use only without permission; no redistribution of the raw data; attribution required.",
    attribution:
      "UNEP-WCMC and IUCN (2026), Protected Planet: The World Database on Protected and Conserved Areas (WDPCA), Cambridge, UK: UNEP-WCMC and IUCN. Available at: www.protectedplanet.net.",
    requiresKey: false,
  },

  async run({ sql, regions, retrievedAt, log }) {
    const datasetId = await upsertDataset(sql, {
      slug: "wdpa",
      name: "World Database on Protected Areas (marine and coastal)",
      license: this.meta.license,
      attribution: this.meta.attribution,
      source_url: this.meta.homepageUrl,
      source_name: SOURCE_NAME,
      retrieved_at: retrievedAt,
      confidence: 0.95,
      status: "confirmed",
    });

    let total = 0;
    for (const region of regions) {
      let offset = 0;
      let regionRows = 0;
      for (;;) {
        const page = pageSchema.parse(await fetchJson(wdpaPageUrl(region.bbox, offset)));
        const rows = page.features
          .filter((f) => f.geometry)
          .map((f) => toMpaRow(f, datasetId, retrievedAt));
        regionRows += await upsertGeoRows(sql, {
          table: "marine_protected_areas",
          geom: "multipolygon",
          rows,
          columns: {
            dataset_id: "bigint",
            external_id: "text",
            name: "text",
            designation: "text",
            iucn_category: "text",
            source_url: "text",
            source_name: "text",
            retrieved_at: "timestamptz",
            confidence: "numeric",
            status: "data_status",
          },
        });
        const more = page.exceededTransferLimit ?? page.properties?.exceededTransferLimit ?? false;
        if (!more || page.features.length === 0) break;
        offset += page.features.length;
        await sleep(300);
      }
      log(`${region.name}: ${regionRows} protected areas`);
      total += regionRows;
    }
    log(`fishing totals refreshed for ${await refreshMpaFishing(sql)} protected areas`);
    return { rows: total };
  },
};
