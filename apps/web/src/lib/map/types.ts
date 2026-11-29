export interface MapFeature {
  type: "Feature";
  id: number;
  geometry: { type: string; coordinates: unknown };
  properties: Record<string, unknown>;
}

export interface MapFeatureCollection {
  type: "FeatureCollection";
  features: MapFeature[];
  truncated?: boolean;
  method?: string;
}

export interface LayerState {
  data: MapFeatureCollection | null;
  loading: boolean;
  error: string | null;
}

export interface Selection {
  layerId: string;
  feature: MapFeature;
}
