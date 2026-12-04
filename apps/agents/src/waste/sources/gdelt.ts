import { z } from "zod";
import { fetchWithRetry, sleep } from "../../ingest/http";
import type { RawItem, WasteSource } from "../types";

// GDELT DOC 2.0 API (free, no key). Policy: at most one request every 5 s.
// Article list mode returns titles and metadata only; we do not fetch or
// scrape publishers' pages.
const API = "https://api.gdeltproject.org/api/v2/doc/doc";
const MIN_INTERVAL_MS = 6000;

// English plus the main regional languages (GDELT matches original text).
export const GDELT_QUERIES = [
  '("marine litter" OR "plastic pollution" OR "beach litter" OR "marine debris" OR "ghost nets" OR "abandoned fishing nets" OR "oil spill" OR "oil slick" OR microplastics)',
  '("deșeuri de plastic" OR "poluare cu plastic" OR "pată de petrol" OR "морски отпадъци" OR "пластмасови отпадъци" OR "deniz çöpü" OR "plastik kirliliği" OR "rifiuti marini" OR "plastica in mare" OR "θαλάσσια απορρίμματα")',
];

const articleSchema = z.object({
  url: z.string().url(),
  title: z.string(),
  seendate: z.string(),
  domain: z.string(),
  language: z.string().optional(),
  socialimage: z.string().optional(),
});
const responseSchema = z.object({ articles: z.array(articleSchema).optional() });

/** "20261128T163000Z" -> ISO string */
export function parseGdeltDate(v: string): string | null {
  const m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z` : null;
}

export function parseGdeltResponse(body: string): RawItem[] {
  // GDELT answers rate-limited or malformed queries with plain text.
  if (!body.trim().startsWith("{")) throw new Error(`GDELT: ${body.trim().slice(0, 120)}`);
  const parsed = responseSchema.parse(JSON.parse(body));
  return (parsed.articles ?? []).map((a) => ({
    sourceKey: "gdelt",
    sourceName: `${a.domain} (via GDELT)`,
    url: a.url,
    title: a.title.trim(),
    content: a.title.trim(),
    publishedAt: parseGdeltDate(a.seendate),
    publisher: a.domain.toLowerCase(),
    language: a.language ?? null,
    hasMedia: false,
  }));
}

export function makeGdeltSource(
  key: string,
  name: string,
  queries: readonly string[],
): WasteSource {
  return {
    key,
    name,
    requiredEnv: [],
    fetch: async ({ days, log }) => {
      const items: RawItem[] = [];
      for (const [i, query] of queries.entries()) {
        if (i > 0) await sleep(MIN_INTERVAL_MS);
        const url = new URL(API);
        url.searchParams.set("query", query);
        url.searchParams.set("mode", "artlist");
        url.searchParams.set("format", "json");
        url.searchParams.set("maxrecords", "250");
        url.searchParams.set("sort", "datedesc");
        url.searchParams.set("timespan", `${days}d`);
        // GDELT answers bursts with 429 for a while: back off 10 s, 20 s, 40 s.
        const res = await fetchWithRetry(url, {}, { retries: 3, backoffMs: 10_000 });
        try {
          const batch = parseGdeltResponse(await res.text()).map((it) => ({
            ...it,
            sourceKey: key,
          }));
          log(`${key} query ${i + 1}: ${batch.length} articles`);
          items.push(...batch);
        } catch (err) {
          log(`${key} query ${i + 1} skipped: ${err instanceof Error ? err.message : err}`);
        }
      }
      return items;
    },
  };
}

export const gdeltSource = makeGdeltSource("gdelt", "GDELT DOC API (news)", GDELT_QUERIES);
