import "../env";
import { redact } from "@ocean/shared";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { optionalEnv, REPO_ROOT } from "../env";
import { connect } from "../ingest/db";
import { runConflictPipeline } from "./pipeline";

/**
 * pnpm conflict:run [--days 3] [--max 60]  live sources
 * pnpm conflict:run --only wikipedia-ship-losses --days 1500 --max 200   one-off backfill
 * pnpm conflict:run --replay <file.json>      replay saved items (e.g. a known past incident)
 * pnpm conflict:run --remove-replay           delete incidents/items created from replay files
 */
const itemSchema = z.object({
  sourceKey: z.literal("replay"),
  sourceName: z.string(),
  url: z.string().url(),
  title: z.string(),
  content: z.string(),
  publishedAt: z.string().nullable(),
  publisher: z.string(),
  language: z.string().nullable(),
  hasMedia: z.boolean(),
});

async function main() {
  const args = process.argv.slice(2);
  const flag = (name: string) => {
    const i = args.indexOf(`--${name}`);
    return i > -1 ? (args[i + 1] ?? "") : undefined;
  };
  const sql = connect();
  try {
    if (args.includes("--remove-replay")) {
      const incidents = await sql`
        delete from public.conflict_incidents where id in (
          select r.incident_id from public.incident_reports r
          join public.agent_items i on i.id = r.agent_item_id where i.source_key = 'conflict:replay')
        returning id`;
      const items =
        await sql`delete from public.agent_items where source_key = 'conflict:replay' returning id`;
      console.log(
        `Removed ${incidents.length} replayed incidents and ${items.length} replay items.`,
      );
      return;
    }
    if (!optionalEnv("ANTHROPIC_API_KEY"))
      throw new Error("ANTHROPIC_API_KEY is not set in .env.local");
    const replay = flag("replay");
    const items = replay
      ? z
          .object({ items: z.array(itemSchema) })
          .parse(JSON.parse(readFileSync(resolve(REPO_ROOT, replay), "utf8"))).items
      : undefined;
    const r = await runConflictPipeline({
      sql,
      client: new Anthropic(),
      days: Number(flag("days") ?? 3),
      items,
      trigger: replay ? "test" : "manual",
      ...(flag("only") ? { only: flag("only")!.split(",") } : {}),
      ...(flag("max") ? { maxItems: Number(flag("max")) } : {}),
      budgetUsd: Number(flag("budget") ?? 1.5),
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
