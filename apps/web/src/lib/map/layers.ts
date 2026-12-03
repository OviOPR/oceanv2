import type { MapLayerId } from "@ocean/shared";

export type RGB = [number, number, number];
export type Props = Record<string, unknown>;

export interface DetailField {
  key: string;
  label: string;
  format?: (value: unknown, props: Props) => string;
}

export interface LayerConfig {
  id: MapLayerId | "overlap";
  label: string;
  description: string;
  /** Okabe–Ito palette: distinguishable with common colour-vision deficiencies. */
  color: RGB;
  kind: "polygon" | "point";
  defaultVisible: boolean;
  /** Point radius in pixels (may depend on the feature). */
  radius?: (props: Props) => number;
  title: (props: Props) => string;
  fields: DetailField[];
}

const date = (v: unknown) => (typeof v === "string" && v ? v.slice(0, 10) : "—");
const num = (unit: string) => (v: unknown) =>
  v === null || v === undefined || v === ""
    ? "—"
    : `${Number(v).toLocaleString("en")} ${unit}`.trim();
const label = (v: unknown) => (typeof v === "string" && v ? v.replaceAll("_", " ") : "—");

export const LAYERS: Record<MapLayerId, LayerConfig> = {
  protected_areas: {
    id: "protected_areas",
    label: "Protected areas",
    description: "Marine and coastal protected areas (WDPA).",
    color: [0, 158, 115],
    kind: "polygon",
    defaultVisible: true,
    title: (p) => String(p.name ?? "Protected area"),
    fields: [
      { key: "designation", label: "Designation" },
      { key: "iucn_category", label: "IUCN category" },
      { key: "external_id", label: "WDPA ID" },
    ],
  },
  species: {
    id: "species",
    label: "Species observations",
    description: "Occurrence records from OBIS (sample since 2015).",
    color: [86, 180, 233],
    kind: "point",
    defaultVisible: true,
    radius: () => 3,
    title: (p) => String(p.scientific_name ?? "Species observation"),
    fields: [
      { key: "scientific_name", label: "Scientific name" },
      { key: "common_name", label: "Common name" },
      { key: "observed_at", label: "Observed", format: date },
      { key: "individual_count", label: "Individuals", format: num("") },
    ],
  },
  fishing: {
    id: "fishing",
    label: "Fishing activity",
    description: "Apparent fishing effort per 0.1° cell (Global Fishing Watch).",
    color: [240, 228, 66],
    kind: "point",
    defaultVisible: false,
    radius: (p) => Math.min(12, 2 + Math.sqrt(Number(p.intensity) || 0) / 3),
    title: (p) => `${label(p.gear_type)} fishing`,
    fields: [
      { key: "gear_type", label: "Gear", format: label },
      { key: "intensity", label: "Fishing effort", format: num("hours") },
      { key: "period_start", label: "From", format: date },
      { key: "period_end", label: "To", format: date },
    ],
  },
  pressure: {
    id: "pressure",
    label: "Pressure events",
    description: "Pollution, heatwaves and other pressures on the sea.",
    color: [230, 159, 0],
    kind: "point",
    defaultVisible: false,
    radius: () => 6,
    title: (p) => label(p.type),
    fields: [
      { key: "type", label: "Type", format: label },
      { key: "severity", label: "Severity", format: label },
      { key: "occurred_at", label: "Date", format: date },
      { key: "description", label: "Description" },
    ],
  },
  waste: {
    id: "waste",
    label: "Waste hotspots",
    description:
      "Official beach-litter surveys (EMODnet), plus plastic, fishing gear and oil reported in the news and on social media.",
    color: [204, 121, 167],
    kind: "point",
    defaultVisible: false,
    radius: () => 6,
    title: (p) => `${label(p.waste_type)} waste`,
    fields: [
      { key: "waste_type", label: "Waste type", format: label },
      { key: "estimated_size", label: "Estimated size" },
      { key: "first_observed", label: "First reported", format: date },
      { key: "last_observed", label: "Last reported", format: date },
      { key: "source_count", label: "Independent sources", format: num("") },
      {
        key: "languages",
        label: "Languages",
        format: (v) => (Array.isArray(v) && v.length ? v.join(", ") : "—"),
      },
      { key: "location_text", label: "Location" },
      { key: "description", label: "Summary" },
    ],
  },
  conflict: {
    id: "conflict",
    label: "Conflict incidents",
    description: "Attacks, mines and seizures involving ships, with impact estimates.",
    color: [213, 94, 0],
    kind: "point",
    defaultVisible: false,
    radius: () => 7,
    title: (p) =>
      p.vessel_name
        ? `${label(p.incident_type)}: ${String(p.vessel_name)}`
        : label(p.incident_type),
    fields: [
      { key: "incident_type", label: "Incident", format: label },
      { key: "vessel_name", label: "Vessel name" },
      { key: "vessel_type", label: "Vessel type" },
      { key: "flag", label: "Flag" },
      { key: "cargo", label: "Cargo", format: label },
      { key: "cargo_amount_text", label: "Cargo amount" },
      { key: "weapon_type", label: "Weapon", format: label },
      { key: "occurred_at", label: "Date", format: date },
      { key: "source_count", label: "Independent sources", format: num("") },
      { key: "location_text", label: "Location" },
      { key: "explanation", label: "Summary" },
    ],
  },
};

export const OVERLAP_LAYER: LayerConfig = {
  id: "overlap",
  label: "Pressure × protection hotspots",
  description:
    "Protected areas that contain pressure events, waste, conflict incidents or fishing effort.",
  color: [255, 255, 255],
  kind: "polygon",
  defaultVisible: false,
  title: (p) => String(p.name ?? "Protected area"),
  fields: [
    { key: "designation", label: "Designation" },
    { key: "pressure_events", label: "Pressure events inside", format: num("") },
    { key: "waste_hotspots", label: "Waste hotspots inside", format: num("") },
    { key: "conflict_incidents", label: "Conflict incidents inside", format: num("") },
    { key: "fishing_hours", label: "Fishing effort inside", format: num("hours") },
  ],
};

/** Unverified agent reports are public but drawn faded and labelled as possible noise. */
export const UNVERIFIED_ALPHA = 95;
export const isUnverified = (f: { properties?: Record<string, unknown> | null }) =>
  f.properties?.status === "unverified";

export const STATUS_LABEL: Record<string, string> = {
  unverified: "Unverified",
  corroborated: "Corroborated",
  confirmed: "Confirmed",
};
