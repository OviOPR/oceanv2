import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
import { REPO_ROOT, requireEnv } from "../../env";
import { upsertDataset, upsertGeoRows } from "../store";
import type { IngestSource } from "../types";

// Copernicus Marine only ships a Python toolbox, so a small Python helper does
// the subsetting + coarse averaging and streams JSON lines back to us.
const AGENTS_DIR = resolve(REPO_ROOT, "apps/agents");
const PYTHON = resolve(AGENTS_DIR, ".venv/bin/python");
const HELPER = resolve(AGENTS_DIR, "scripts/copernicus_fetch.py");
const SOURCE_NAME = "Copernicus Marine Service";

const DATASET_TITLES: Record<string, string> = {
  "METOFFICE-GLO-SST-L4-REP-OBS-SST": "Global Ocean OSTIA Sea Surface Temperature (reprocessed)",
  "cmems_obs-oc_glo_bgc-plankton_my_l4-multi-4km_P1M":
    "Global Ocean Colour (GlobColour) surface chlorophyll-a, monthly",
};

const cellSchema = z.object({
  variable: z.enum(["sst", "chlorophyll"]),
  unit: z.string(),
  value: z.number(),
  lat: z.number(),
  lon: z.number(),
  period_start: z.string(),
  period_end: z.string(),
  cell_size_deg: z.number(),
  dataset_id: z.string(),
  doi: z.string().url(),
});
export type CopernicusCell = z.infer<typeof cellSchema>;

export function parseHelperOutput(stdout: string): CopernicusCell[] {
  return stdout
    .split("\n")
    .filter((line) => line.trim().startsWith("{"))
    .map((line) => cellSchema.parse(JSON.parse(line)));
}

export function toConditionRow(c: CopernicusCell, datasetId: number, retrievedAt: string) {
  return {
    dataset_id: datasetId,
    external_id: `${c.variable}:${c.period_start}:${c.lat}:${c.lon}`,
    variable: c.variable,
    unit: c.unit,
    value: c.value,
    period_start: c.period_start,
    period_end: c.period_end,
    cell_size_deg: c.cell_size_deg,
    geom: { type: "Point", coordinates: [c.lon, c.lat] },
    source_url: c.doi,
    source_name: SOURCE_NAME,
    retrieved_at: retrievedAt,
    confidence: 0.9,
    status: "confirmed" as const,
  };
}

function runHelper(bbox: readonly number[], log: (m: string) => void): Promise<string> {
  if (!existsSync(PYTHON)) {
    throw new Error(
      "Python toolbox not installed. Run: pnpm --filter @ocean/agents setup:copernicus",
    );
  }
  return new Promise((resolvePromise, reject) => {
    // "--bbox=" form: a value starting with "-" (west of Greenwich) would otherwise read as a flag.
    const child = spawn(PYTHON, [HELPER, `--bbox=${bbox.join(",")}`], {
      env: {
        ...process.env,
        COPERNICUSMARINE_SERVICE_USERNAME: requireEnv("COPERNICUS_USER"),
        COPERNICUSMARINE_SERVICE_PASSWORD: requireEnv("COPERNICUS_PASSWORD"),
      },
    });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => {
      err += d;
      // Surface the helper's own progress lines only (never the environment).
      for (const line of String(d).split("\n")) {
        if (/^(sst|chlorophyll) \d{4}-\d{2}: \d+ cells$/.test(line.trim())) log(line.trim());
      }
    });
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? resolvePromise(out)
        : reject(
            new Error(
              `copernicus helper exited ${code}: ${err.trim().split("\n").slice(-3).join(" | ")}`,
            ),
          ),
    );
  });
}

export const copernicus: IngestSource = {
  id: "copernicus",
  requiredEnv: ["COPERNICUS_USER", "COPERNICUS_PASSWORD"],
  meta: {
    name: SOURCE_NAME,
    homepageUrl: "https://marine.copernicus.eu/",
    license:
      "Copernicus Marine Service licence: free of charge, use and redistribution for any purpose incl. derived products; attribution required.",
    attribution:
      "Generated using E.U. Copernicus Marine Service Information; https://doi.org/10.48670/moi-00168 (SST), https://doi.org/10.48670/moi-00281 (chlorophyll).",
    requiresKey: true,
  },

  async run({ sql, regions, retrievedAt, log }) {
    let total = 0;
    const datasetIds = new Map<string, number>();
    for (const region of regions) {
      const cells = parseHelperOutput(await runHelper(region.bbox, log));
      for (const id of new Set(cells.map((c) => c.dataset_id))) {
        if (datasetIds.has(id)) continue;
        const doi = cells.find((c) => c.dataset_id === id)!.doi;
        datasetIds.set(
          id,
          await upsertDataset(sql, {
            slug: `cmems-${id}`.toLowerCase(),
            name: DATASET_TITLES[id] ?? id,
            license: this.meta.license,
            attribution: `Generated using E.U. Copernicus Marine Service Information; ${doi}`,
            source_url: doi,
            source_name: SOURCE_NAME,
            retrieved_at: retrievedAt,
            confidence: 0.9,
            status: "confirmed",
          }),
        );
      }
      const written = await upsertGeoRows(sql, {
        table: "ocean_conditions",
        geom: "point",
        rows: cells.map((c) => toConditionRow(c, datasetIds.get(c.dataset_id)!, retrievedAt)),
        columns: {
          dataset_id: "bigint",
          external_id: "text",
          variable: "text",
          unit: "text",
          value: "numeric",
          period_start: "date",
          period_end: "date",
          cell_size_deg: "numeric",
          source_url: "text",
          source_name: "text",
          retrieved_at: "timestamptz",
          confidence: "numeric",
          status: "data_status",
        },
      });
      log(`${region.name}: ${written} grid cells`);
      total += written;
    }
    return { rows: total };
  },
};
