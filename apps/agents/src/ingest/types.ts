import type { Sql } from "./db";
import type { Region } from "./regions";

/** Registry metadata written to public.sources (shown on the licenses page later). */
export interface SourceMeta {
  name: string;
  homepageUrl: string;
  license: string;
  attribution: string;
  requiresKey: boolean;
}

export interface IngestContext {
  sql: Sql;
  regions: Region[];
  retrievedAt: string;
  log: (message: string) => void;
}

export interface IngestResult {
  rows: number;
  message?: string;
}

export interface IngestSource {
  id: string;
  meta: SourceMeta;
  /** Env vars that must be set; the source is skipped (not failed) if any is missing. */
  requiredEnv: readonly string[];
  run(ctx: IngestContext): Promise<IngestResult>;
}
