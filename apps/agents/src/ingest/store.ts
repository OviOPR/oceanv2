import type postgres from "postgres";
import type { Sql } from "./db";
import type { SourceMeta } from "./types";

export type RunStatus = "success" | "partial" | "failed" | "skipped";

export async function registerSource(sql: Sql, meta: SourceMeta): Promise<void> {
  await sql`
    insert into public.sources (name, homepage_url, license, attribution, requires_key)
    values (${meta.name}, ${meta.homepageUrl}, ${meta.license}, ${meta.attribution}, ${meta.requiresKey})
    on conflict (name) do update set
      homepage_url = excluded.homepage_url,
      license = excluded.license,
      attribution = excluded.attribution,
      requires_key = excluded.requires_key`;
}

export async function recordRun(
  sql: Sql,
  name: string,
  status: RunStatus,
  rows: number | null,
  message: string | null,
): Promise<void> {
  await sql`
    update public.sources set
      last_run_at = now(),
      last_run_status = ${status},
      last_run_rows = ${rows},
      last_run_message = ${message}
    where name = ${name}`;
}

export interface DatasetRow {
  slug: string;
  name: string;
  description?: string | null;
  license?: string | null;
  attribution?: string | null;
  source_url: string;
  source_name: string;
  retrieved_at: string;
  confidence: number;
  status: "unverified" | "corroborated" | "confirmed";
}

/** Upserts a dataset by slug and returns its id. */
export async function upsertDataset(sql: Sql, d: DatasetRow): Promise<number> {
  const [row] = await sql<{ id: number }[]>`
    insert into public.datasets (slug, name, description, license, attribution,
      source_url, source_name, retrieved_at, confidence, status)
    values (${d.slug}, ${d.name}, ${d.description ?? null}, ${d.license ?? null},
      ${d.attribution ?? null}, ${d.source_url}, ${d.source_name}, ${d.retrieved_at},
      ${d.confidence}, ${d.status})
    on conflict (slug) do update set
      name = excluded.name, description = excluded.description, license = excluded.license,
      attribution = excluded.attribution, source_url = excluded.source_url,
      source_name = excluded.source_name, retrieved_at = excluded.retrieved_at,
      confidence = excluded.confidence, status = excluded.status
    returning id`;
  return Number(row!.id);
}

type GeomKind = "point" | "multipolygon";

export interface GeoUpsert<Row> {
  table: string;
  /** Non-geometry columns and their Postgres types. Must include provenance + external_id. */
  columns: Record<string, string>;
  geom: GeomKind;
  rows: Row[];
  batchSize?: number;
}

const IDENT = /^[a-z_][a-z0-9_]*$/;

/**
 * Idempotent bulk upsert keyed on (source_name, external_id). Rows are sent as
 * one JSON parameter; `geom` must be a GeoJSON geometry object.
 */
export async function upsertGeoRows<Row extends { geom: unknown }>(
  sql: Sql,
  { table, columns, geom, rows, batchSize = 500 }: GeoUpsert<Row>,
): Promise<number> {
  const names = Object.keys(columns);
  for (const n of [table, ...names]) {
    if (!IDENT.test(n)) throw new Error(`Invalid identifier: ${n}`);
  }
  const recordDef = [...names.map((n) => `${n} ${columns[n]}`), "geom jsonb"].join(", ");
  const geomExpr =
    geom === "point"
      ? "extensions.st_setsrid(extensions.st_geomfromgeojson(r.geom::text), 4326)"
      : `extensions.st_multi(extensions.st_collectionextract(extensions.st_makevalid(
           extensions.st_setsrid(extensions.st_geomfromgeojson(r.geom::text), 4326)), 3))`;
  const updates = [...names, "geom"]
    .filter((n) => n !== "external_id" && n !== "source_name")
    .map((n) => `${n} = excluded.${n}`)
    .join(", ");
  const query = `
    insert into public.${table} (${names.join(", ")}, geom)
    select ${names.map((n) => `r.${n}`).join(", ")}, ${geomExpr}
    from jsonb_to_recordset($1::jsonb) as r(${recordDef})
    on conflict (source_name, external_id) do update set ${updates}`;

  // A single INSERT … ON CONFLICT cannot touch the same key twice: keep the last.
  const unique = [
    ...new Map(rows.map((r) => [(r as { external_id?: unknown }).external_id, r])).values(),
  ];

  let written = 0;
  for (let i = 0; i < unique.length; i += batchSize) {
    const batch = unique.slice(i, i + batchSize);
    const result = await sql.unsafe(query, [sql.json(batch as postgres.JSONValue)]);
    written += result.count;
  }
  return written;
}

/**
 * Rebuild the per-protected-area fishing totals the overlap layer reads
 * (mpa_fishing). Call after fishing or protected-area rows change.
 */
export async function refreshMpaFishing(sql: Sql): Promise<number> {
  const [row] = await sql<{ n: number }[]>`select public.refresh_mpa_fishing() as n`;
  return Number(row?.n ?? 0);
}
