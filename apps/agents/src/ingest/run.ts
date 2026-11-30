import "../env";
import { redact } from "@ocean/shared";
import { optionalEnv } from "../env";
import { connect } from "./db";
import { parseRegions } from "./regions";
import { SOURCES } from "./sources";
import { recordRun, registerSource } from "./store";

/**
 * Usage: tsx src/ingest/run.ts [all | <source id> ...]
 * Each source is idempotent and logs its run to public.sources.
 */
async function main() {
  const args = process.argv.slice(2);
  const wanted = args.length === 0 || args.includes("all") ? SOURCES.map((s) => s.id) : args;
  const unknown = wanted.filter((id) => !SOURCES.some((s) => s.id === id));
  if (unknown.length) {
    throw new Error(
      `Unknown source(s): ${unknown.join(", ")}. Known: ${SOURCES.map((s) => s.id).join(", ")}`,
    );
  }

  const regions = parseRegions(optionalEnv("INGEST_REGIONS"));
  const sql = connect();
  let failures = 0;

  try {
    for (const source of SOURCES.filter((s) => wanted.includes(s.id))) {
      const log = (m: string) => console.log(`[${source.id}] ${m}`);
      await registerSource(sql, source.meta);

      const missing = source.requiredEnv.filter((k) => !optionalEnv(k));
      if (missing.length) {
        const msg = `skipped: missing ${missing.join(", ")} in .env.local`;
        log(msg);
        await recordRun(sql, source.meta.name, "skipped", null, msg);
        continue;
      }

      const started = Date.now();
      try {
        log(`starting (regions: ${regions.map((r) => r.id).join(", ")})`);
        const result = await source.run({
          sql,
          regions,
          retrievedAt: new Date().toISOString(),
          log,
        });
        const secs = ((Date.now() - started) / 1000).toFixed(1);
        log(
          `done: ${result.rows} rows upserted in ${secs}s${result.message ? ` — ${result.message}` : ""}`,
        );
        await recordRun(sql, source.meta.name, "success", result.rows, result.message ?? null);
      } catch (err) {
        failures++;
        const msg = redact(err instanceof Error ? err.message : String(err));
        log(`FAILED: ${msg}`);
        await recordRun(sql, source.meta.name, "failed", null, msg.slice(0, 1000));
      }
    }
  } finally {
    await sql.end();
  }
  if (failures) process.exitCode = 1;
}

main().catch((err) => {
  console.error(redact(err instanceof Error ? err.message : String(err)));
  process.exit(1);
});
