// One set of line icons (24×24, stroked) for the whole site: the React <Icon>
// draws them in pages and cards, and markerIconUrl() turns them into map
// markers, so a mine on the home page looks like a mine on the map.

export const ICON_PATHS = {
  shield: '<path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3z"/>',
  fish:
    '<path d="M3 12c3-4.5 8-6 12-4.5 2 .8 3.5 2.4 4.5 4.5-1 2.1-2.5 3.7-4.5 4.5C11 18 6 16.5 3 12z"/>' +
    '<path d="M3 12l-1-3m1 3l-1 3"/><circle cx="15.5" cy="11" r=".6" fill="currentColor"/>',
  database:
    '<ellipse cx="12" cy="5.5" rx="7" ry="2.5"/>' +
    '<path d="M5 5.5v13c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-13"/>' +
    '<path d="M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5"/>',
  ship: '<path d="M3 15l2 5h14l2-5H3z"/><path d="M6 15V9h12v6"/><path d="M12 9V4m-3 2h6"/>',
  missile:
    '<path d="M14.5 4.5l5 5-8 8-5-5 8-8z"/><path d="M6.5 12.5l-3 1 1.5 2m3.5 2l-1 3-2-1.5"/>' +
    '<path d="M17 2l5 5"/>',
  drone:
    '<circle cx="12" cy="12" r="2"/><path d="M10.5 10.5L7 7m6.5 3.5L17 7m-6.5 6.5L7 17m6.5-3.5L17 17"/>' +
    '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="6" r="2.5"/>' +
    '<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="18" r="2.5"/>',
  mine:
    '<circle cx="12" cy="12" r="5"/>' +
    '<path d="M12 3v4m0 10v4M3 12h4m10 0h4M5.6 5.6l2.9 2.9m7 7l2.9 2.9m0-12.8l-2.9 2.9m-7 7l-2.9 2.9"/>',
  anchor: '<circle cx="12" cy="5" r="2"/><path d="M12 7v14M8 11h8M4 14c0 4 4 7 8 7s8-3 8-7"/>',
  flame:
    '<path d="M12 21c-3.9 0-7-2.8-7-6.5 0-3.3 2.4-5.4 4-7.5.4 2 1.6 3 2.5 3.4C11.5 7 13 4.5 15 3c-.3 3 1.3 4.9 2.6 6.5 1 1.3 1.4 2.8 1.4 4.5 0 4-3.1 7-7 7z"/>',
  drop: '<path d="M12 3c3 4 6 7.2 6 11a6 6 0 01-12 0c0-3.8 3-7 6-11z"/>',
  bottle: '<path d="M10 2h4v3l2 3v12a2 2 0 01-2 2h-4a2 2 0 01-2-2V8l2-3V2z"/><path d="M8 12h8"/>',
  alert: '<path d="M12 3l10 18H2L12 3z"/><path d="M12 10v5m0 3v.01"/>',
  map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14m6-12v14"/>',
  chat: '<path d="M4 5h16v11H9l-5 4V5z"/>',
} as const;

export type IconName = keyof typeof ICON_PATHS;

/** Icon for a report, from its kind and its type (incident type, waste type, pressure type). */
export function reportIcon(kind: string, type: string): IconName {
  if (kind === "conflict") {
    if (type === "missile_strike") return "missile";
    if (type.includes("drone")) return "drone";
    if (type === "mine") return "mine";
    if (type === "seizure") return "anchor";
    if (type === "explosion_unknown_cause" || type === "gunfire") return "flame";
    if (type === "spill") return "drop";
    return "ship";
  }
  if (kind === "waste") return /oil|fuel|chemical/.test(type) ? "drop" : "bottle";
  return /spill|oil/.test(type) ? "drop" : "alert";
}

/**
 * Map marker as an SVG data URL: a disc in the layer colour with a white rim
 * and the report's icon in white (48×48, for deck.gl's IconLayer).
 */
export function markerIconUrl(kind: string, type: string, rgb: readonly number[]): string {
  const glyph = ICON_PATHS[reportIcon(kind, type)].replaceAll("currentColor", "#fff");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">` +
    `<circle cx="24" cy="24" r="21" fill="rgb(${rgb.join(",")})" stroke="#fff" stroke-width="3"/>` +
    `<g transform="translate(11 11) scale(1.08)" fill="none" stroke="#fff" stroke-width="2" ` +
    `stroke-linecap="round" stroke-linejoin="round">${glyph}</g></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
