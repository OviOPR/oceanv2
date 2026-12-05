/** The two seas Nereus covers, with the map view each one opens at (/map?view=…). */
export const REGIONS = {
  black_sea: {
    name: "Black Sea",
    view: { center: [34.5, 43.3] as [number, number], zoom: 5.4 },
    /** Rough extent [west, south, east, north], to tell which sea a view is centred on. */
    bounds: [27, 40.3, 42, 47.5] as const,
    tint: ["#0b3d91", "#2f9be0"] as const,
  },
  mediterranean: {
    name: "Mediterranean Sea",
    view: { center: [17.5, 37.5] as [number, number], zoom: 4.6 },
    bounds: [-6, 30, 36.5, 46] as const,
    tint: ["#3ba7f2", "#4cc9b7"] as const,
  },
} as const;

export type RegionId = keyof typeof REGIONS;

export const isRegionId = (v: string | null): v is RegionId =>
  v !== null && Object.prototype.hasOwnProperty.call(REGIONS, v);

/** The sea a point lies in (the Black Sea wins where the boxes overlap), or null. */
export function regionAt(lon: number, lat: number): RegionId | null {
  for (const id of ["black_sea", "mediterranean"] as const) {
    const [w, s, e, n] = REGIONS[id].bounds;
    if (lon >= w && lon <= e && lat >= s && lat <= n) return id;
  }
  return null;
}
