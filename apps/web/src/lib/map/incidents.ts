// Conflict-incident icons and timeline helpers (pure; unit-tested).

import { markerIconUrl } from "../icons";

/** Every incident type the agents extract, with its label; icons come from lib/icons. */
export const INCIDENT_ICONS: Record<string, { label: string }> = {
  missile_strike: { label: "Missile strike" },
  drone_strike: { label: "Drone strike" },
  naval_drone_attack: { label: "Naval drone" },
  mine: { label: "Sea mine" },
  seizure: { label: "Seizure" },
  gunfire: { label: "Gunfire" },
  explosion_unknown_cause: { label: "Explosion" },
  spill: { label: "Spill" },
  other: { label: "Other incident" },
};

/** Map marker for an incident: vermillion disc (Okabe–Ito) with the shared icon. */
export function incidentIconUrl(type: string): string {
  return markerIconUrl("conflict", type in INCIDENT_ICONS ? type : "other", [213, 94, 0]);
}

const day = (v: unknown) =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null;

/** Earliest and latest incident dates, or null when no feature has a date. */
export function timelineBounds(
  features: { properties: Record<string, unknown> }[],
): { min: string; max: string } | null {
  const dates = features
    .map((f) => day(f.properties.occurred_at))
    .filter((d): d is string => Boolean(d))
    .sort();
  return dates.length ? { min: dates[0]!, max: dates.at(-1)! } : null;
}

/** Incidents on or before `until` (undated incidents are always shown). */
export function upTo<T extends { properties: Record<string, unknown> }>(
  features: T[],
  until: string | null,
): T[] {
  if (!until) return features;
  return features.filter((f) => {
    const d = day(f.properties.occurred_at);
    return !d || d <= until;
  });
}

export const addDays = (iso: string, n: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);
