import { hotspotConfidence, isCorroborated } from "./score";

export const MERGE_RADIUS_KM = 10;
export const MERGE_WINDOW_DAYS = 7;

export interface ReportForAggregate {
  waste_type: string;
  size_estimate: string | null;
  observed_date: string | null;
  language: string | null;
  publisher: string;
  has_photo: boolean;
  is_official: boolean;
  lon: number;
  lat: number;
  source_url: string;
  source_name: string;
  /** Item this report's text near-duplicates (syndicated copy); not independent. */
  near_duplicate_of: number | null;
  agent_item_id: number;
}

/** Recomputes a hotspot from all its reports. Pure; unit-tested. */
export function aggregateHotspot(reports: ReportForAggregate[]) {
  if (reports.length === 0) throw new Error("hotspot without reports");
  const itemIds = new Set(reports.map((r) => r.agent_item_id));
  // A near-duplicate of another report in this hotspot is the same story copied:
  // it adds a source link but not an independent source.
  const independentPublishers = new Set(
    reports
      .filter((r) => !(r.near_duplicate_of && itemIds.has(r.near_duplicate_of)))
      .map((r) => r.publisher),
  );
  const independentSources = independentPublishers.size;
  const anyPhoto = reports.some((r) => r.has_photo);
  const anyOfficial = reports.some((r) => r.is_official);

  const typeCounts = new Map<string, number>();
  for (const r of reports) typeCounts.set(r.waste_type, (typeCounts.get(r.waste_type) ?? 0) + 1);
  const wasteType = [...typeCounts.entries()].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  )[0]![0];

  const dates = reports
    .map((r) => r.observed_date)
    .filter((d): d is string => Boolean(d))
    .sort();
  // Primary source: official first, then original (not a copy), then earliest.
  const isCopy = (r: ReportForAggregate) =>
    Boolean(r.near_duplicate_of && itemIds.has(r.near_duplicate_of));
  const primary = [...reports].sort(
    (a, b) =>
      Number(b.is_official) - Number(a.is_official) ||
      Number(isCopy(a)) - Number(isCopy(b)) ||
      (a.observed_date ?? "9").localeCompare(b.observed_date ?? "9") ||
      a.agent_item_id - b.agent_item_id,
  )[0]!;
  const sized = [...reports].reverse().find((r) => r.size_estimate);

  return {
    waste_type: wasteType,
    estimated_size: sized?.size_estimate ?? null,
    lon: reports.reduce((s, r) => s + r.lon, 0) / reports.length,
    lat: reports.reduce((s, r) => s + r.lat, 0) / reports.length,
    first_observed: dates[0] ?? null,
    last_observed: dates.at(-1) ?? null,
    languages: [
      ...new Set(reports.map((r) => r.language).filter((l): l is string => Boolean(l))),
    ].sort(),
    source_count: independentSources,
    confidence: hotspotConfidence({ independentSources, anyPhoto, anyOfficial }),
    status: isCorroborated(independentSources)
      ? ("corroborated" as const)
      : ("unverified" as const),
    source_url: primary.source_url,
    source_name: primary.source_name,
    sources: reports.map((r) => ({
      source_name: r.source_name,
      source_url: r.source_url,
      publisher: r.publisher,
      observed_date: r.observed_date,
      has_photo: r.has_photo,
      is_official: r.is_official,
      independent: !(r.near_duplicate_of && itemIds.has(r.near_duplicate_of)),
    })),
  };
}

/** Copernicus Browser link to Sentinel-2 imagery around a point (not analysed). */
export function sentinelLink(lon: number, lat: number, date: string | null): string {
  const to = date ? new Date(`${date}T23:59:59Z`) : new Date();
  const from = new Date(to.getTime() - 10 * 864e5);
  const url = new URL("https://browser.dataspace.copernicus.eu/");
  url.searchParams.set("zoom", "13");
  url.searchParams.set("lat", lat.toFixed(4));
  url.searchParams.set("lng", lon.toFixed(4));
  url.searchParams.set("fromTime", from.toISOString());
  url.searchParams.set("toTime", to.toISOString());
  url.searchParams.set("datasetId", "S2_L2A_CDAS");
  return url.toString();
}
