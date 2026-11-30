import "../env";
import { redact } from "@ocean/shared";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { REPO_ROOT } from "../env";
import { connect } from "../ingest/db";
import { runWastePipeline } from "./pipeline";

/**
 * Replays a saved set of items through the real pipeline (extraction, geocoding,
 * merge), skipping the fetch step. For testing only; fixture rows are labelled
 * "TEST FIXTURE" in their source name.
 *   pnpm waste:replay [file]     default: apps/agents/src/waste/__fixtures__/replay-3-days.json
 *   pnpm waste:replay --cleanup  removes only rows from "TEST FIXTURE" sources
 */
const itemSchema = z.object({
  sourceKey: z.string(),
  sourceName: z.string().startsWith("TEST FIXTURE"),
  url: z.string().url(),
  title: z.string(),
  content: z.string(),
  publishedAt: z.string().nullable(),
  publisher: z.string(),
  language: z.string().nullable(),
  hasMedia: z.boolean(),
});

async function cleanup(sql: ReturnType<typeof connect>) {
  const hotspots = await sql`
    delete from public.waste_hotspots
    where source_name like 'TEST FIXTURE%'
       or id in (select hotspot_id from public.waste_reports where source_name like 'TEST FIXTURE%')
    returning id`;
  const items =
    await sql`delete from public.agent_items where source_name like 'TEST FIXTURE%' returning id`;
  console.log(
    `Removed ${hotspots.length} fixture hotspots and ${items.length} fixture items (their reports cascade).`,
  );
}

async function main() {
  const sql = connect();
  try {
    if (process.argv.includes("--cleanup")) return await cleanup(sql);
    const file = resolve(
      REPO_ROOT,
      process.argv[2] ?? "apps/agents/src/waste/__fixtures__/replay-3-days.json",
    );
    const items = z
      .object({ items: z.array(itemSchema) })
      .parse(JSON.parse(readFileSync(file, "utf8"))).items;
    const r = await runWastePipeline({
      sql,
      client: new Anthropic(),
      days: 3,
      items,
      trigger: "test",
      budgetUsd: 0.5,
    });
    console.log(`Run ${r.runId} · $${r.costUsd.toFixed(4)}`);
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(redact(err instanceof Error ? err.message : String(err)));
  process.exit(1);
});
