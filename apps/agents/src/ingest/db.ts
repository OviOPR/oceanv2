import postgres from "postgres";
import { requireEnv } from "../env";

export type Sql = postgres.Sql;

/**
 * Direct Postgres connection for ingestion. This is a server-side writer
 * (bypasses RLS like the service role) and must never run in the browser.
 */
export function connect(): Sql {
  return postgres(requireEnv("DATABASE_URL"), { max: 4, onnotice: () => {} });
}
