import { SINGLE_SOURCE_CAP } from "../waste/score";

export interface IncidentReportRow {
  agent_item_id: number;
  near_duplicate_of: number | null;
  incident_type: string;
  vessel_name: string | null;
  vessel_type: string | null;
  flag: string | null;
  cargo: string | null;
  cargo_amount_text: string | null;
  spill_reported: boolean | null;
  spill_tonnes_min: number | null;
  spill_tonnes_max: number | null;
  weapon_type: string | null;
  occurred_date: string | null;
  publisher: string;
  is_credible: boolean;
  is_official: boolean;
  lon: number;
  lat: number;
  source_url: string;
  source_name: string;
}

const mode = <T>(values: (T | null)[]): T | null => {
  const counts = new Map<T, number>();
  for (const v of values) if (v != null) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
};

/** Merges all reports of one incident. Corroborated = 2+ independent credible publishers. */
export function aggregateIncident(reports: IncidentReportRow[]) {
  if (reports.length === 0) throw new Error("incident without reports");
  const ids = new Set(reports.map((r) => r.agent_item_id));
  const isCopy = (r: IncidentReportRow) =>
    Boolean(r.near_duplicate_of && ids.has(r.near_duplicate_of));
  const originals = reports.filter((r) => !isCopy(r));
  const independent = new Set(originals.map((r) => r.publisher)).size;
  const credibleIndependent = new Set(
    originals.filter((r) => r.is_credible).map((r) => r.publisher),
  ).size;
  const anyOfficial = reports.some((r) => r.is_official);

  let confidence = 0.3 + Math.min(credibleIndependent - 1, 3) * 0.15 + (anyOfficial ? 0.15 : 0);
  if (credibleIndependent <= 1) confidence = Math.min(confidence, SINGLE_SOURCE_CAP);
  if (credibleIndependent === 0) confidence = Math.min(confidence, 0.2);
  confidence = Math.round(Math.max(0.1, Math.min(confidence, 0.95)) * 100) / 100;

  const dates = reports.map((r) => r.occurred_date).filter((d): d is string => Boolean(d));
  const dateMode = mode(dates);
  const specificCargo = mode(
    reports.map((r) => (r.cargo && r.cargo !== "unknown" ? r.cargo : null)),
  );
  const spillMins = reports.map((r) => r.spill_tonnes_min).filter((v): v is number => v != null);
  const spillMaxs = reports
    .map((r) => r.spill_tonnes_max ?? r.spill_tonnes_min)
    .filter((v): v is number => v != null);
  const primary = [...reports].sort(
    (a, b) =>
      Number(b.is_official) - Number(a.is_official) ||
      Number(b.is_credible) - Number(a.is_credible) ||
      Number(isCopy(a)) - Number(isCopy(b)) ||
      a.agent_item_id - b.agent_item_id,
  )[0]!;

  return {
    incident_type: mode(reports.map((r) => r.incident_type))!,
    vessel_name: mode(reports.map((r) => r.vessel_name)),
    vessel_type: mode(reports.map((r) => r.vessel_type)),
    flag: mode(reports.map((r) => r.flag)),
    cargo: specificCargo ?? (reports.some((r) => r.cargo) ? "unknown" : null),
    cargo_amount_text: mode(reports.map((r) => r.cargo_amount_text)),
    weapon_type: mode(reports.map((r) => r.weapon_type)),
    spill_reported: reports.some((r) => r.spill_reported === true)
      ? true
      : reports.some((r) => r.spill_reported === false)
        ? false
        : null,
    spill_tonnes_min: spillMins.length ? Math.min(...spillMins) : null,
    spill_tonnes_max: spillMaxs.length ? Math.max(...spillMaxs) : null,
    // Most-reported date wins; ties go to the earliest. Differing dates stay visible in `sources`.
    occurred_date: dateMode ?? [...dates].sort()[0] ?? null,
    first_reported: [...dates].sort()[0] ?? null,
    dates_disagree: new Set(dates).size > 1,
    lon: reports.reduce((s, r) => s + r.lon, 0) / reports.length,
    lat: reports.reduce((s, r) => s + r.lat, 0) / reports.length,
    source_count: Math.max(1, independent),
    credible_sources: credibleIndependent,
    confidence,
    status: credibleIndependent >= 2 ? ("corroborated" as const) : ("unverified" as const),
    source_url: primary.source_url,
    source_name: primary.source_name,
    sources: reports.map((r) => ({
      source_name: r.source_name,
      source_url: r.source_url,
      publisher: r.publisher,
      observed_date: r.occurred_date,
      credible: r.is_credible,
      independent: !isCopy(r),
    })),
  };
}
