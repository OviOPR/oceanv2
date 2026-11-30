// Conflict-incident icons and timeline helpers (pure; unit-tested).

export const INCIDENT_ICONS: Record<string, { label: string; glyph: string }> = {
  missile_strike: {
    label: "Missile strike",
    glyph: '<path d="M24 9l5 14h-10z M21 23h6v10h-6z M18 33h12l-2 4h-8z" fill="#fff"/>',
  },
  drone_strike: {
    label: "Drone strike",
    glyph: '<path d="M12 22h24v4H12z M22 14h4v20h-4z M14 18h6v2h-6z M28 18h6v2h-6z" fill="#fff"/>',
  },
  naval_drone_attack: {
    label: "Naval drone",
    glyph: '<path d="M11 27h26l-4 6H15z M20 19h8l2 8H18z" fill="#fff"/>',
  },
  mine: {
    label: "Sea mine",
    glyph:
      '<circle cx="24" cy="24" r="7" fill="#fff"/><path d="M24 11v6M24 31v6M11 24h6M31 24h6M15 15l4 4M29 29l4 4M33 15l-4 4M19 29l-4 4" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/>',
  },
  seizure: {
    label: "Seizure",
    glyph:
      '<rect x="16" y="22" width="16" height="12" rx="2" fill="#fff"/><path d="M19 22v-4a5 5 0 0 1 10 0v4" stroke="#fff" stroke-width="3" fill="none"/>',
  },
  gunfire: {
    label: "Gunfire",
    glyph: '<path d="M24 12l3 8 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1z" fill="#fff"/>',
  },
  explosion_unknown_cause: {
    label: "Explosion",
    glyph: '<path d="M24 10l3 9 9-4-5 8 8 4-9 2 3 9-9-5-9 5 3-9-9-2 8-4-5-8 9 4z" fill="#fff"/>',
  },
  spill: {
    label: "Spill",
    glyph: '<path d="M24 11c5 8 9 13 9 18a9 9 0 0 1-18 0c0-5 4-10 9-18z" fill="#fff"/>',
  },
  other: { label: "Other incident", glyph: '<circle cx="24" cy="24" r="6" fill="#fff"/>' },
};

/** SVG data URL: vermillion disc with a white glyph (Okabe–Ito vermillion). */
export function incidentIconUrl(type: string): string {
  const { glyph } = INCIDENT_ICONS[type] ?? INCIDENT_ICONS.other!;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48"><circle cx="24" cy="24" r="21" fill="#D55E00" stroke="#05213a" stroke-width="3"/>${glyph}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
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
