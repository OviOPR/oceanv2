import { z } from "zod";
import { requireEnv } from "../../env";
import { fetchJson } from "../../ingest/http";
import type { RawItem, WasteSource } from "../types";

// YouTube Data API v3 search (needs YOUTUBE_API_KEY). Titles and descriptions
// only; videos count as visual evidence. Terms are joined with OR (the API
// returns nothing for a pipe-separated query, checked 2026-12-04) and the
// search must also name one of our seas, so we don't pay to analyse videos
// from elsewhere.
const anyOf = (terms: string[]) => `(${terms.map((t) => `"${t}"`).join(" OR ")})`;
export const YOUTUBE_QUERY = `${anyOf([
  "marine litter",
  "beach plastic",
  "oil spill",
  "ghost nets",
  "plastic pollution",
])} ${anyOf(["Black Sea", "Mediterranean", "Bosphorus", "Aegean", "Adriatic"])}`;

const searchSchema = z.object({
  items: z.array(
    z.object({
      id: z.object({ videoId: z.string() }),
      snippet: z.object({
        publishedAt: z.string(),
        title: z.string(),
        description: z.string(),
        channelTitle: z.string(),
        channelId: z.string(),
        defaultAudioLanguage: z.string().optional(),
      }),
    }),
  ),
});

export function parseYouTubeSearch(data: unknown, sourceKey = "youtube"): RawItem[] {
  return searchSchema.parse(data).items.map(({ id, snippet: s }) => ({
    sourceKey,
    sourceName: `${s.channelTitle} (YouTube)`,
    url: `https://www.youtube.com/watch?v=${id.videoId}`,
    title: s.title,
    content: `${s.title}\n\n${s.description}`.slice(0, 2000),
    publishedAt: s.publishedAt,
    publisher: `youtube:${s.channelId}`,
    language: s.defaultAudioLanguage ?? null,
    hasMedia: true,
  }));
}

export function makeYouTubeSource(key: string, name: string, query: string): WasteSource {
  return {
    key,
    name,
    requiredEnv: ["YOUTUBE_API_KEY"],
    fetch: async ({ days, log }) => {
      const url = new URL("https://www.googleapis.com/youtube/v3/search");
      url.searchParams.set("part", "snippet");
      url.searchParams.set("type", "video");
      url.searchParams.set("order", "date");
      url.searchParams.set("maxResults", "50");
      url.searchParams.set("q", query);
      url.searchParams.set("publishedAfter", new Date(Date.now() - days * 864e5).toISOString());
      url.searchParams.set("key", requireEnv("YOUTUBE_API_KEY"));
      const items = parseYouTubeSearch(await fetchJson(url), key);
      log(`${key}: ${items.length} videos`);
      return items;
    },
  };
}

export const youtubeSource = makeYouTubeSource("youtube", "YouTube search", YOUTUBE_QUERY);
