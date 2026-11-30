/** [minLon, minLat, maxLon, maxLat] in WGS84. */
export type BBox = readonly [number, number, number, number];

export interface Region {
  id: string;
  name: string;
  bbox: BBox;
}

// Sample regions kept small so ingestion runs fast (PLAN.md Phase 2).
export const REGIONS = {
  black_sea: { id: "black_sea", name: "Black Sea", bbox: [27.0, 40.5, 42.0, 47.0] },
  mediterranean: { id: "mediterranean", name: "Mediterranean Sea", bbox: [-6.0, 30.0, 36.5, 46.0] },
} as const satisfies Record<string, Region>;

export type RegionId = keyof typeof REGIONS;

export function parseRegions(value: string | undefined): Region[] {
  const ids = (value ?? "black_sea,mediterranean")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return ids.map((id) => {
    if (!(id in REGIONS)) {
      throw new Error(`Unknown region "${id}". Known: ${Object.keys(REGIONS).join(", ")}`);
    }
    return REGIONS[id as RegionId];
  });
}

export function bboxToWkt([minLon, minLat, maxLon, maxLat]: BBox): string {
  return `POLYGON((${minLon} ${minLat},${maxLon} ${minLat},${maxLon} ${maxLat},${minLon} ${maxLat},${minLon} ${minLat}))`;
}

export function bboxToGeoJsonPolygon([minLon, minLat, maxLon, maxLat]: BBox) {
  return {
    type: "Polygon" as const,
    coordinates: [
      [
        [minLon, minLat],
        [maxLon, minLat],
        [maxLon, maxLat],
        [minLon, maxLat],
        [minLon, minLat],
      ],
    ],
  };
}

/** True when the point lies in any of the configured sample regions. */
export function inRegions(lon: number, lat: number): boolean {
  return Object.values(REGIONS).some(
    ({ bbox: [a, b, c, d] }) => lon >= a && lon <= c && lat >= b && lat <= d,
  );
}
