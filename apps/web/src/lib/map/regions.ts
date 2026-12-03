/** The two seas Nereus covers, with the map view each one opens at (/map?view=…). */
export const REGIONS = {
  black_sea: {
    name: "Black Sea",
    view: { center: [34.5, 43.3] as [number, number], zoom: 5.4 },
    tint: ["#0b4f6c", "#1b9aaa"] as const,
  },
  mediterranean: {
    name: "Mediterranean Sea",
    view: { center: [17.5, 37.5] as [number, number], zoom: 4.6 },
    tint: ["#0a84ff", "#30b0c7"] as const,
  },
} as const;

export type RegionId = keyof typeof REGIONS;

export const isRegionId = (v: string | null): v is RegionId =>
  v !== null && Object.prototype.hasOwnProperty.call(REGIONS, v);
