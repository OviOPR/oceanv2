import { makeGdeltSource } from "../waste/sources/gdelt";
import type { NewsSource } from "../news/collect";

// News about vessels attacked, seized, mined or spilling in the Black Sea and
// Mediterranean. ACLED is not used: its licence forbids redistribution through
// our own dashboard and use in AI pipelines without written consent. UKMTO and
// NAVAREA III feeds could not be verified (automated access refused/unavailable).
export const CONFLICT_GDELT_QUERIES = [
  '(ship OR vessel OR tanker OR "bulk carrier" OR "cargo ship") (missile OR drone OR mine OR attack OR seized OR explosion) ("Black Sea" OR Odesa OR Odessa OR Izmail OR Novorossiysk OR Crimea OR Kerch OR Constanta OR Bosphorus OR Mediterranean)',
];

export const CONFLICT_SOURCES: readonly NewsSource[] = [
  makeGdeltSource("gdelt-conflict", "GDELT DOC API (maritime incidents)", CONFLICT_GDELT_QUERIES),
];
