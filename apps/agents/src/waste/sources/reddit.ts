import { z } from "zod";
import { requireEnv } from "../../env";
import { fetchJson, fetchWithRetry, sleep } from "../../ingest/http";
import type { RawItem, WasteSource } from "../types";

// Reddit official API, app-only OAuth (client credentials). Needs
// REDDIT_CLIENT_ID / REDDIT_CLIENT_SECRET from https://www.reddit.com/prefs/apps.
const QUERY =
  '"marine litter" OR "beach plastic" OR "oil spill" OR "ghost nets" OR "plastic pollution"';

const listingSchema = z.object({
  data: z.object({
    children: z.array(
      z.object({
        data: z.object({
          permalink: z.string(),
          title: z.string(),
          selftext: z.string().optional().default(""),
          created_utc: z.number(),
          author: z.string(),
          subreddit: z.string(),
          post_hint: z.string().optional(),
          is_video: z.boolean().optional(),
        }),
      }),
    ),
  }),
});

export function parseRedditListing(data: unknown): RawItem[] {
  return listingSchema.parse(data).data.children.map(({ data: p }) => ({
    sourceKey: "reddit",
    sourceName: `u/${p.author} in r/${p.subreddit} (Reddit)`,
    url: `https://www.reddit.com${p.permalink}`,
    title: p.title,
    content: `${p.title}\n\n${p.selftext}`.slice(0, 2000),
    publishedAt: new Date(p.created_utc * 1000).toISOString(),
    publisher: `reddit:u/${p.author.toLowerCase()}`,
    language: null,
    hasMedia: p.post_hint === "image" || Boolean(p.is_video),
  }));
}

export const redditSource: WasteSource = {
  key: "reddit",
  name: "Reddit search",
  requiredEnv: ["REDDIT_CLIENT_ID", "REDDIT_CLIENT_SECRET"],
  fetch: async ({ days, log }) => {
    const auth = Buffer.from(
      `${requireEnv("REDDIT_CLIENT_ID")}:${requireEnv("REDDIT_CLIENT_SECRET")}`,
    ).toString("base64");
    const tokenRes = await fetchWithRetry("https://www.reddit.com/api/v1/access_token", {
      method: "POST",
      headers: {
        authorization: `Basic ${auth}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials",
    });
    const { access_token } = z.object({ access_token: z.string() }).parse(await tokenRes.json());
    const url = new URL("https://oauth.reddit.com/search");
    url.searchParams.set("q", QUERY);
    url.searchParams.set("sort", "new");
    url.searchParams.set("t", days <= 1 ? "day" : "week");
    url.searchParams.set("limit", "100");
    const since = Date.now() - days * 864e5;
    const items = parseRedditListing(
      await fetchJson(url, { headers: { authorization: `Bearer ${access_token}` } }),
    ).filter((i) => Date.parse(i.publishedAt!) >= since);
    log(`reddit: ${items.length} posts`);
    await sleep(1000);
    return items;
  },
};
