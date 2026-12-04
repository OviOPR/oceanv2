import { makeGdeltSource } from "../waste/sources/gdelt";
import { makeMastodonSource } from "../waste/sources/mastodon";
import { makeRssSource } from "../waste/sources/rss";
import { makeYouTubeSource } from "../waste/sources/youtube";
import { wikipediaShipLossesSource } from "./wikipedia";
import type { NewsSource } from "../news/collect";

// News about vessels attacked, seized, mined or spilling in the Black Sea and
// Mediterranean. ACLED is not used: its licence forbids redistribution through
// our own dashboard and use in AI pipelines without written consent. UKMTO and
// NAVAREA III feeds could not be verified (automated access refused/unavailable).
// Publisher RSS feeds and Wikipedia's sourced list of ship losses add
// well-sourced reports. YouTube and Mastodon add independent (often unreliable) voices; everything
// stays unverified until corroborated or approved.
export const CONFLICT_GDELT_QUERIES = [
  '(ship OR vessel OR tanker OR "bulk carrier" OR "cargo ship") (missile OR drone OR mine OR attack OR seized OR explosion) ("Black Sea" OR Odesa OR Odessa OR Izmail OR Novorossiysk OR Crimea OR Kerch OR Constanta OR Bosphorus OR Mediterranean)',
];

const anyOf = (terms: string[]) => `(${terms.map((t) => `"${t}"`).join(" OR ")})`;
/** YouTube OR syntax (pipes return nothing). Checked 2026-12-04: ~50 videos a week. */
export const CONFLICT_YOUTUBE_QUERY = [
  anyOf(["drone", "missile", "naval mine", "sea mine", "attack", "seized"]),
  anyOf(["ship", "vessel", "tanker", "cargo ship"]),
  anyOf(["Black Sea", "Odesa", "Novorossiysk", "Crimea", "Bosphorus", "Mediterranean"]),
].join(" ");

/** Hashtags with recent maritime posts (checked 2026-12-04). Broad tags are cut by the prefilter. */
export const CONFLICT_MASTODON_TAGS = ["blacksea", "shadowfleet", "navaldrones", "tanker", "odesa"];

/** Maritime-trade and regional news feeds (checked 2026-12-04; each returns 10-30 recent items). */
export const CONFLICT_FEEDS = [
  { name: "gCaptain", url: "https://gcaptain.com/feed/" },
  { name: "Splash247", url: "https://splash247.com/feed/" },
  { name: "The Maritime Executive", url: "https://maritime-executive.com/articles.rss" },
  { name: "Ukrinform", url: "https://www.ukrinform.net/rss/block-lastnews" },
];

export const CONFLICT_SOURCES: readonly NewsSource[] = [
  makeGdeltSource("gdelt-conflict", "GDELT DOC API (maritime incidents)", CONFLICT_GDELT_QUERIES),
  makeYouTubeSource(
    "youtube-conflict",
    "YouTube search (maritime incidents)",
    CONFLICT_YOUTUBE_QUERY,
  ),
  makeMastodonSource(
    "mastodon-conflict",
    "Mastodon hashtags (maritime incidents)",
    CONFLICT_MASTODON_TAGS,
  ),
  makeRssSource("rss-conflict", "Maritime news feeds", CONFLICT_FEEDS),
  wikipediaShipLossesSource,
];
