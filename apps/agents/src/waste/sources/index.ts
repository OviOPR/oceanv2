import type { WasteSource } from "../types";
import { gdeltSource } from "./gdelt";
import { mastodonSource } from "./mastodon";
import { redditSource } from "./reddit";
import { youtubeSource } from "./youtube";

// Official APIs only. No X/Twitter in the MVP. Bluesky search now requires an
// authenticated account and is not included yet.
export const WASTE_SOURCES: readonly WasteSource[] = [
  gdeltSource,
  mastodonSource,
  redditSource,
  youtubeSource,
];
