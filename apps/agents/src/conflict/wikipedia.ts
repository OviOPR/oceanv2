import { z } from "zod";
import { fetchWithRetry } from "../ingest/http";
import type { NewsSource } from "../news/collect";
import type { RawItem } from "../waste/types";

// Wikipedia's curated "List of ship losses during the Russo-Ukrainian war",
// read through the MediaWiki API (allowed for bots that identify themselves).
// Each civilian-vessel entry becomes one item whose link is the entry's first
// cited report, so provenance points at the original publisher. Text is
// CC BY-SA 4.0; it goes through the same extraction and stays unverified.
export const WIKI_PAGE = "List_of_ship_losses_during_the_Russo-Ukrainian_war";
const API = "https://en.wikipedia.org/w/api.php";
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** First "24 February 2022" or "February 24, 2022" in the text, as YYYY-MM-DD. */
export function firstDate(text: string): string | null {
  const m = MONTHS.join("|");
  const dmy = text.match(new RegExp(`\\b(\\d{1,2})\\s+(${m})\\s+(20\\d\\d)\\b`));
  const mdy = text.match(new RegExp(`\\b(${m})\\s+(\\d{1,2}),\\s+(20\\d\\d)\\b`));
  const pick =
    dmy && (!mdy || dmy.index! <= mdy.index!)
      ? { d: dmy[1]!, mo: dmy[2]!, y: dmy[3]! }
      : mdy
        ? { d: mdy[2]!, mo: mdy[1]!, y: mdy[3]! }
        : null;
  if (!pick) return null;
  const mm = String(MONTHS.indexOf(pick.mo) + 1).padStart(2, "0");
  return `${pick.y}-${mm}-${pick.d.padStart(2, "0")}`;
}

/** Wikitext to plain text (enough for one list entry). */
export function plainText(wikitext: string): string {
  let t = wikitext
    .replace(/<ref[^>]*\/>/g, "")
    .replace(/<ref[\s\S]*?<\/ref>/g, "")
    .replace(/\{\{(?:flagicon|flag)\|[^}]*\}\}/gi, "")
    // {{ship|prefix|Name|...}} -> "prefix Name"
    .replace(/\{\{ship\|([^|}]*)\|([^|}]*)[^}]*\}\}/gi, "$1 $2");
  for (let i = 0; i < 3; i++) t = t.replace(/\{\{[^{}]*\}\}/g, "");
  return t
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, "$1")
    .replace(/\[https?:\/\/\S+\s([^\]]*)\]/g, "$1")
    .replace(/'{2,}/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .replace(/^\*\s*/, "")
    .replace(/^—\s*/, "")
    .trim();
}

/** Civilian-vessel entries from the page's wikitext. */
export function parseShipLosses(wikitext: string): RawItem[] {
  const start = wikitext.search(/^==\s*Civilian vessels\s*==\s*$/m);
  if (start < 0) return [];
  const rest = wikitext.slice(start + 5);
  const end = rest.search(/^==[^=]/m);
  const section = end < 0 ? rest : rest.slice(0, end);
  const items: RawItem[] = [];
  for (const line of section.split("\n")) {
    if (!line.startsWith("*")) continue;
    const ref = line.match(/\|\s*url\s*=\s*(https?:\/\/[^\s|}]+)/i)?.[1];
    if (!ref) continue;
    let host: string;
    try {
      host = new URL(ref).hostname.replace(/^www\./, "").toLowerCase();
    } catch {
      continue;
    }
    const text = plainText(line);
    if (text.length < 40) continue;
    const date = firstDate(text);
    items.push({
      sourceKey: "wikipedia-ship-losses",
      sourceName: `${host} via Wikipedia (CC BY-SA 4.0)`,
      url: ref,
      title: text.slice(0, 140),
      content: text.slice(0, 2000),
      publishedAt: date ? `${date}T00:00:00Z` : null,
      publisher: host,
      language: "en",
      hasMedia: false,
    });
  }
  return items;
}

const parseSchema = z.object({ parse: z.object({ wikitext: z.string() }) });

export const wikipediaShipLossesSource: NewsSource = {
  key: "wikipedia-ship-losses",
  name: "Wikipedia: List of ship losses during the Russo-Ukrainian war",
  requiredEnv: [],
  fetch: async ({ days, log }) => {
    const url = new URL(API);
    url.search = new URLSearchParams({
      action: "parse",
      page: WIKI_PAGE,
      prop: "wikitext",
      format: "json",
      formatversion: "2",
    }).toString();
    const res = await fetchWithRetry(url, {}, { retries: 2 });
    if (!res.ok) throw new Error(`Wikipedia HTTP ${res.status}`);
    const all = parseShipLosses(parseSchema.parse(await res.json()).parse.wikitext);
    const since = Date.now() - days * 86_400_000;
    const items = all.filter((it) => it.publishedAt && Date.parse(it.publishedAt) >= since);
    log(`wikipedia-ship-losses: ${items.length} of ${all.length} entries in the last ${days} days`);
    return items;
  },
};
