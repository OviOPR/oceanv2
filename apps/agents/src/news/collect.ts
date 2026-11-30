// Shared by the waste and conflict pipelines: fetch from sources, keyword
// filter, URL dedupe (in batch and against everything stored), and text
// near-duplicate detection with local embeddings.
import { embedPassages, toPgVector } from "@ocean/embeddings";
import { optionalEnv } from "../env";
import type { startRun } from "../agents/framework/recorder";
import type { Sql } from "../ingest/db";
import type { RawItem, WasteSource as NewsSource } from "../waste/types";

export type { NewsSource, RawItem };
export const NEAR_DUPLICATE_SIMILARITY = 0.92;
/** Jaccard overlap of 3-word shingles needed to call a candidate a copy. */
export const COPY_OVERLAP = 0.5;

function shingles(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  const out = new Set<string>();
  for (let i = 0; i + 2 < words.length; i++) out.add(`${words[i]} ${words[i + 1]} ${words[i + 2]}`);
  if (out.size === 0 && words.length) out.add(words.join(" "));
  return out;
}

/** Jaccard similarity of word 3-grams: high for copies, low for independent write-ups. */
export function wordOverlap(a: string, b: string): number {
  const sa = shingles(a);
  const sb = shingles(b);
  if (sa.size === 0 || sb.size === 0) return 0;
  let inter = 0;
  for (const s of sa) if (sb.has(s)) inter++;
  return inter / (sa.size + sb.size - inter);
}

type Recorder = Awaited<ReturnType<typeof startRun>>;

export async function fetchSources(
  sources: readonly NewsSource[],
  opts: { days: number; rec: Recorder; log: (m: string) => void },
): Promise<RawItem[]> {
  const { days, rec, log } = opts;
  const raw: RawItem[] = [];
  for (const source of sources) {
    const missing = source.requiredEnv.filter((k) => !optionalEnv(k));
    const t0 = Date.now();
    if (missing.length) {
      await rec.tool(
        `fetch:${source.key}`,
        { days },
        { skipped: `missing ${missing.join(", ")}` },
        0,
      );
      log(`${source.key}: skipped (missing ${missing.join(", ")})`);
      continue;
    }
    try {
      const items = await source.fetch({ days, log });
      raw.push(...items);
      await rec.tool(`fetch:${source.key}`, { days }, { items: items.length }, Date.now() - t0);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await rec.tool(`fetch:${source.key}`, { days }, { error: message }, Date.now() - t0, true);
      log(`${source.key}: failed (${message})`);
    }
  }
  return raw;
}

export interface CollectStats {
  fetched: number;
  relevant: number;
  newItems: number;
  urlDuplicates: number;
  nearDuplicates: number;
}

/**
 * Stores relevant items once (by URL) and marks near-duplicates.
 * Returns only items not seen before, with their agent_items ids.
 */
export async function storeAndDedupe(
  sql: Sql,
  rec: Recorder,
  raw: RawItem[],
  opts: { sourcePrefix: string; isRelevant: (text: string) => boolean },
): Promise<{ fresh: { id: number; item: RawItem }[]; stats: CollectStats }> {
  const stats: CollectStats = {
    fetched: raw.length,
    relevant: 0,
    newItems: 0,
    urlDuplicates: 0,
    nearDuplicates: 0,
  };

  const byUrl = new Map<string, RawItem>();
  for (const item of raw) {
    // First occurrence wins: a later repeat of the same URL must not replace it.
    if (!byUrl.has(item.url) && opts.isRelevant(`${item.title} ${item.content}`))
      byUrl.set(item.url, item);
  }
  stats.relevant = byUrl.size;

  const fresh: { id: number; item: RawItem }[] = [];
  for (const item of byUrl.values()) {
    const rows = await sql<{ id: number }[]>`
      insert into public.agent_items (source_key, source_name, source_url, title, content, published_at,
                                      publisher, language, has_media, discovered_by_run)
      values (${`${opts.sourcePrefix}:${item.sourceKey}`}, ${item.sourceName}, ${item.url}, ${item.title}, ${item.content},
              ${item.publishedAt}, ${item.publisher}, ${item.language}, ${item.hasMedia}, ${rec.runId})
      on conflict (source_url) do nothing
      returning id`;
    if (rows[0]) fresh.push({ id: Number(rows[0].id), item });
    else stats.urlDuplicates++;
  }
  stats.newItems = fresh.length;

  const t0 = Date.now();
  const vectors = await embedPassages(
    fresh.map((f) => `${f.item.title}\n${f.item.content}`.slice(0, 1500)),
  );
  for (const [i, f] of fresh.entries()) {
    const v = toPgVector(vectors[i]!);
    await sql`update public.agent_items set embedding = ${v}::extensions.vector where id = ${f.id}`;
    const [dup] = await sql<
      { id: number; similarity: number; title: string; content: string | null }[]
    >`
      select id, 1 - (embedding <=> ${v}::extensions.vector) as similarity, title, content
      from public.agent_items
      where id < ${f.id} and embedding is not null and created_at > now() - interval '14 days'
      order by embedding <=> ${v}::extensions.vector
      limit 1`;
    // Embeddings rate any two stories about the same event as similar, so a
    // candidate only counts as a copy if its wording also largely matches.
    if (
      dup &&
      dup.similarity >= NEAR_DUPLICATE_SIMILARITY &&
      wordOverlap(`${f.item.title} ${f.item.content}`, `${dup.title} ${dup.content ?? ""}`) >=
        COPY_OVERLAP
    ) {
      await sql`update public.agent_items set near_duplicate_of = ${dup.id} where id = ${f.id}`;
      stats.nearDuplicates++;
    }
  }
  await rec.tool(
    "dedupe",
    { fetched: stats.fetched },
    {
      relevant: stats.relevant,
      new: stats.newItems,
      url_duplicates: stats.urlDuplicates,
      near_duplicates: stats.nearDuplicates,
    },
    Date.now() - t0,
  );
  return { fresh, stats };
}
