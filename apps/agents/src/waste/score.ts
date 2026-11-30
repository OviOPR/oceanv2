// Deterministic confidence scoring (PLAN.md Phase 6): number of independent
// sources, photo/video evidence, and official sources. The LLM never sets it.

const OFFICIAL_SUFFIXES = [
  ".gov",
  ".gouv.fr",
  ".gov.ro",
  ".gov.bg",
  ".gov.tr",
  ".gov.gr",
  ".gov.it",
  ".gob.es",
  ".gov.ua",
  ".gov.ge",
  ".gov.cy",
  ".gov.mt",
  "europa.eu",
  "un.org",
  "unep.org",
  "imo.org",
];
const OFFICIAL_HOSTS = [
  "mmediu.ro",
  "anpm.ro",
  "moew.government.bg",
  "csb.gov.tr",
  "ispraambiente.gov.it",
  "ypen.gov.gr",
  "emsa.europa.eu",
];

export function isOfficialPublisher(publisher: string): boolean {
  const p = publisher.toLowerCase().replace(/^www\./, "");
  if (p.includes("@") || p.includes(":")) return false; // social accounts
  return (
    OFFICIAL_HOSTS.includes(p) ||
    OFFICIAL_SUFFIXES.some((s) => p === s.replace(/^\./, "") || p.endsWith(s))
  );
}

export interface EvidenceSummary {
  independentSources: number;
  anyPhoto: boolean;
  anyOfficial: boolean;
}

export const SINGLE_SOURCE_CAP = 0.5;

export function hotspotConfidence({
  independentSources,
  anyPhoto,
  anyOfficial,
}: EvidenceSummary): number {
  const n = Math.max(1, independentSources);
  let c = 0.3 + Math.min(n - 1, 3) * 0.15;
  if (anyPhoto) c += 0.1;
  if (anyOfficial) c += 0.15;
  if (n === 1) c = Math.min(c, SINGLE_SOURCE_CAP);
  return Math.round(Math.min(c, 0.95) * 100) / 100;
}

/** Corroborated = 2+ independent sources (within 10 km and 7 days, enforced by the merge). */
export const isCorroborated = (independentSources: number) => independentSources >= 2;
