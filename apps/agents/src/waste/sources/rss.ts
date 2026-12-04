import { fetchWithRetry, sleep } from "../../ingest/http";
import type { RawItem, WasteSource } from "../types";
import { stripHtml } from "./mastodon";

// Publishers' own RSS/Atom feeds: made for automated reading. We keep the
// headline and the feed's summary only and link back; articles are not fetched.

const decode = (s: string) =>
  stripHtml(s.replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1")).replace(/&#(\d+);/g, (_, n) =>
    String.fromCodePoint(Number(n)),
  );

function tag(block: string, name: string): string | null {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
  return m ? decode(m[1]!) : null;
}

/** Parses RSS 2.0 <item>s and Atom <entry>s into raw items. Text is untrusted. */
export function parseFeed(xml: string, sourceKey: string, sourceName: string): RawItem[] {
  const blocks = xml.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi) ?? [];
  const items: RawItem[] = [];
  for (const b of blocks) {
    const title = tag(b, "title")?.trim();
    const link =
      tag(b, "link")?.trim() || b.match(/<link[^>]*href="([^"]+)"/i)?.[1]?.trim() || null;
    if (!title || !link || !/^https?:\/\//.test(link)) continue;
    const summary = tag(b, "description") ?? tag(b, "summary") ?? tag(b, "content") ?? "";
    const date = tag(b, "pubDate") ?? tag(b, "published") ?? tag(b, "updated");
    const t = date ? Date.parse(date) : NaN;
    const host = new URL(link).hostname.replace(/^www\./, "").toLowerCase();
    items.push({
      sourceKey,
      sourceName: `${sourceName} (RSS)`,
      url: link,
      title: title.slice(0, 300),
      content: `${title}\n\n${summary}`.slice(0, 2000),
      publishedAt: Number.isFinite(t) ? new Date(t).toISOString() : null,
      publisher: host,
      language: null,
      hasMedia: false,
    });
  }
  return items;
}

export interface Feed {
  name: string;
  url: string;
}

export function makeRssSource(key: string, name: string, feeds: readonly Feed[]): WasteSource {
  return {
    key,
    name,
    requiredEnv: [],
    fetch: async ({ days, log }) => {
      const since = Date.now() - days * 86_400_000;
      const items: RawItem[] = [];
      for (const [i, feed] of feeds.entries()) {
        if (i > 0) await sleep(1000);
        try {
          const res = await fetchWithRetry(feed.url, {}, { retries: 1, timeoutMs: 30_000 });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const batch = parseFeed(await res.text(), key, feed.name).filter(
            (it) => !it.publishedAt || Date.parse(it.publishedAt) >= since,
          );
          log(`${key} ${feed.name}: ${batch.length} items`);
          items.push(...batch);
        } catch (err) {
          log(`${key} ${feed.name} skipped: ${err instanceof Error ? err.message : err}`);
        }
      }
      return items;
    },
  };
}
