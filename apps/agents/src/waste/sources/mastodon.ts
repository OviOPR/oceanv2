import { z } from "zod";
import { fetchJson, sleep } from "../../ingest/http";
import type { RawItem, WasteSource } from "../types";

// Public hashtag timelines (no key). Mastodon allows unauthenticated reads of
// public posts; we stay well under its rate limits.
const INSTANCE = "https://mastodon.social";
export const MASTODON_TAGS = [
  "marinelitter",
  "plasticpollution",
  "beachclean",
  "beachcleanup",
  "oilspill",
  "ghostnets",
  "marinedebris",
];
const PAGE = 40;
const MAX_PAGES_PER_TAG = 5;

const statusSchema = z.object({
  id: z.string(),
  url: z.string().url().nullable(),
  uri: z.string(),
  created_at: z.string(),
  language: z.string().nullable(),
  content: z.string(),
  account: z.object({ acct: z.string(), url: z.string() }),
  media_attachments: z.array(z.object({ type: z.string() })),
  reblog: z.unknown().nullable().optional(),
});

/** Very small HTML-to-text for Mastodon post bodies. */
export function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>\s*<p>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .trim();
}

export function parseMastodonStatuses(data: unknown, sourceKey = "mastodon"): RawItem[] {
  return z
    .array(statusSchema)
    .parse(data)
    .filter((s) => !s.reblog)
    .map((s) => {
      const text = stripHtml(s.content);
      const acct = s.account.acct.includes("@")
        ? s.account.acct
        : `${s.account.acct}@mastodon.social`;
      return {
        sourceKey,
        sourceName: `@${acct} (Mastodon)`,
        url: s.url ?? s.uri,
        title: text.split("\n")[0]!.slice(0, 140),
        content: text.slice(0, 2000),
        publishedAt: s.created_at,
        publisher: acct.toLowerCase(),
        language: s.language,
        hasMedia: s.media_attachments.some((m) => m.type === "image" || m.type === "video"),
      };
    });
}

export function makeMastodonSource(
  key: string,
  name: string,
  tags: readonly string[],
): WasteSource {
  return {
    key,
    name,
    requiredEnv: [],
    fetch: async ({ days, log }) => {
      const since = Date.now() - days * 864e5;
      const items: RawItem[] = [];
      for (const tag of tags) {
        let maxId: string | undefined;
        let count = 0;
        for (let page = 0; page < MAX_PAGES_PER_TAG; page++) {
          const url = new URL(`${INSTANCE}/api/v1/timelines/tag/${tag}`);
          url.searchParams.set("limit", String(PAGE));
          if (maxId) url.searchParams.set("max_id", maxId);
          const raw = (await fetchJson<{ id: string; created_at: string }[]>(url)) ?? [];
          const batch = parseMastodonStatuses(raw, key).filter(
            (i) => Date.parse(i.publishedAt!) >= since,
          );
          items.push(...batch);
          count += batch.length;
          const oldest = raw.at(-1);
          if (raw.length < PAGE || !oldest || Date.parse(oldest.created_at) < since) break;
          maxId = oldest.id;
          await sleep(1000);
        }
        log(`${key} #${tag}: ${count} posts`);
        await sleep(1000);
      }
      return items;
    },
  };
}

export const mastodonSource = makeMastodonSource("mastodon", "Mastodon hashtags", MASTODON_TAGS);
