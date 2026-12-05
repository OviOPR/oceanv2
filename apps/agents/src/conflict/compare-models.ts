import "../env";
import Anthropic from "@anthropic-ai/sdk";
import { writeFileSync } from "node:fs";
import { connect } from "../ingest/db";
import { extractConflictBatch, type ConflictExtraction } from "./extract";

/**
 * pnpm conflict:compare [--limit 80] [--out file.json]
 * Re-runs the conflict extraction on items already in agent_items with Opus,
 * Sonnet and Haiku, and reports agreement with Opus and cost. Read-only on the
 * database; spends API credit (about $1 for 80 items across the three models).
 */
const MODELS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"] as const;
const BATCH = 8;
const BUDGET_USD = 1.5;

const norm = (s: string | null | undefined) =>
  (s ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const firstPlace = (s: string | null) => norm(s?.split(",")[0]);

interface Item {
  item_id: number;
  published_at: string | null;
  text: string;
}

async function loadItems(limit: number): Promise<Item[]> {
  const sql = connect();
  try {
    const rows = await sql<
      { id: number; title: string; content: string | null; published_at: Date | null }[]
    >`
      select id, title, content, published_at from public.agent_items
      where source_key like 'conflict:%' and source_key <> 'conflict:replay'
        and processing_status in ('analyzed', 'discarded')
      order by id limit ${limit}`;
    return rows.map((r) => ({
      item_id: Number(r.id),
      published_at: r.published_at?.toISOString() ?? null,
      text: `${r.title}\n\n${r.content ?? ""}`,
    }));
  } finally {
    await sql.end();
  }
}

function compare(
  items: Item[],
  ref: Map<number, ConflictExtraction>,
  res: Map<number, ConflictExtraction>,
) {
  let agree = 0;
  let refKept = 0;
  let bothKept = 0;
  const same = { type: 0, vessel: 0, place: 0, date: 0 };
  const disagreements: { item: number; title: string; opus_kept: boolean; model_kept: boolean }[] =
    [];
  for (const it of items) {
    const a = ref.get(it.item_id);
    const b = res.get(it.item_id);
    const keptA = Boolean(a?.is_vessel_incident && a.location_text);
    const keptB = Boolean(b?.is_vessel_incident && b.location_text);
    if (keptA) refKept++;
    if (keptA === keptB) agree++;
    else
      disagreements.push({
        item: it.item_id,
        title: it.text.split("\n")[0]!.slice(0, 90),
        opus_kept: keptA,
        model_kept: keptB,
      });
    if (a && b && keptA && keptB) {
      bothKept++;
      if (a.incident_type === b.incident_type) same.type++;
      if (norm(a.vessel_name) === norm(b.vessel_name)) same.vessel++;
      if (firstPlace(a.location_text) === firstPlace(b.location_text)) same.place++;
      if (a.occurred_date === b.occurred_date) same.date++;
    }
  }
  return {
    keep_or_discard_agrees_with_opus: `${agree}/${items.length}`,
    opus_kept: refKept,
    both_kept: bothKept,
    same_type: `${same.type}/${bothKept}`,
    same_vessel: `${same.vessel}/${bothKept}`,
    same_place: `${same.place}/${bothKept}`,
    same_date: `${same.date}/${bothKept}`,
    disagreements,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const flag = (n: string) => {
    const i = args.indexOf(`--${n}`);
    return i > -1 ? args[i + 1] : undefined;
  };
  const items = await loadItems(Number(flag("limit") ?? 80));
  console.log(`${items.length} items`);

  const client = new Anthropic();
  const runs = new Map<
    string,
    { cost: number; seconds: number; results: Map<number, ConflictExtraction> }
  >();
  let spent = 0;
  for (const model of MODELS) {
    const results = new Map<number, ConflictExtraction>();
    let cost = 0;
    const t0 = Date.now();
    for (let i = 0; i < items.length; i += BATCH) {
      if (spent + cost > BUDGET_USD) throw new Error(`Budget $${BUDGET_USD} reached`);
      const r = await extractConflictBatch(client, items.slice(i, i + BATCH), model);
      cost += r.cost;
      for (const x of r.results) results.set(x.item_id, x);
    }
    spent += cost;
    const seconds = Math.round((Date.now() - t0) / 1000);
    runs.set(model, { cost, seconds, results });
    console.log(`${model}: $${cost.toFixed(4)} in ${seconds} s`);
  }

  const ref = runs.get(MODELS[0])!.results;
  const report = Object.fromEntries(
    MODELS.map((m) => {
      const run = runs.get(m)!;
      return [
        m,
        {
          cost_usd: Number(run.cost.toFixed(4)),
          seconds: run.seconds,
          returned: run.results.size,
          ...compare(items, ref, run.results),
        },
      ];
    }),
  );
  const file = flag("out");
  if (file) {
    const detail = Object.fromEntries(
      MODELS.map((m) => [m, Object.fromEntries(runs.get(m)!.results)]),
    );
    writeFileSync(file, JSON.stringify({ report, detail }, null, 2));
  }
  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
