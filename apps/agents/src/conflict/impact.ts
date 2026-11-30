// Deterministic ecological impact estimate for a maritime incident (PLAN.md
// Phase 7). Every number here comes from the database or from the incident's
// own sources; the LLM never produces numbers. All outputs are estimates.

export const IMPACT_METHOD_VERSION = "impact-v1";

export type Cargo = "oil" | "fuel" | "grain" | "chemicals" | "unknown" | "other";

export interface ImpactInputs {
  radius_km: number;
  nearest_protected_area: {
    name: string;
    designation: string | null;
    distance_km: number;
    inside: boolean;
    source_url: string;
  } | null;
  protected_areas_within_radius: number;
  species_observations_within_radius: number;
  distinct_species_within_radius: number;
  fishing_cells_within_radius: number;
  fishing_hours_within_radius: number;
  fishing_data_loaded: boolean;
}

export interface IncidentFacts {
  cargo: Cargo | null;
  vessel_type: string | null;
  spill_reported: boolean | null;
  spill_tonnes_min: number | null;
  spill_tonnes_max: number | null;
}

/** Hazard of the cargo if released, by broad class (qualitative, documented). */
export const CARGO_HAZARD: Record<
  Cargo,
  { level: "very high" | "high" | "low" | "unknown"; basis: string }
> = {
  chemicals: {
    level: "very high",
    basis: "Hazardous chemicals can be toxic at low concentrations and hard to recover.",
  },
  oil: {
    level: "high",
    basis: "Crude and heavy oils persist, smother shorelines and harm birds, mammals and benthos.",
  },
  fuel: {
    level: "high",
    basis: "Fuel oils and diesel are toxic; lighter fuels evaporate faster but are acutely toxic.",
  },
  grain: {
    level: "low",
    basis: "Grain is non-toxic but can cause local oxygen depletion as it decays.",
  },
  other: { level: "unknown", basis: "Cargo type not classified." },
  unknown: { level: "unknown", basis: "Cargo not stated by the sources." },
};

const isTanker = (vesselType: string | null) => /tanker/i.test(vesselType ?? "");

export type ConcernLevel = "low" | "moderate" | "high" | "unknown";

/**
 * Rule-based concern level (not a model output):
 * - high: a spill was reported AND (inside a protected area OR within 10 km of one)
 * - moderate: a spill was reported, OR hazardous cargo (high/very high) within 25 km of a protected area
 * - low: no spill reported and cargo hazard low, or no protected area within 25 km
 * - unknown: cargo unknown and no spill information
 */
export function concernLevel(
  facts: IncidentFacts,
  inputs: ImpactInputs,
  hazard: string,
): ConcernLevel {
  const nearestKm = inputs.nearest_protected_area?.distance_km ?? Infinity;
  const inside = inputs.nearest_protected_area?.inside ?? false;
  if (facts.spill_reported && (inside || nearestKm <= 10)) return "high";
  if (facts.spill_reported) return "moderate";
  if ((hazard === "high" || hazard === "very high") && nearestKm <= 25) return "moderate";
  if (hazard === "unknown" && facts.spill_reported == null) return "unknown";
  return "low";
}

export function estimateImpact(facts: IncidentFacts, inputs: ImpactInputs) {
  const cargo = facts.cargo ?? "unknown";
  const hazard = CARGO_HAZARD[cargo];
  const tankerNote =
    cargo === "unknown" && isTanker(facts.vessel_type)
      ? "The vessel is a tanker, so oil or oil products are possible, but the sources do not state the cargo."
      : null;

  const spill =
    facts.spill_tonnes_min != null || facts.spill_tonnes_max != null
      ? {
          min_tonnes: facts.spill_tonnes_min ?? facts.spill_tonnes_max,
          max_tonnes: facts.spill_tonnes_max ?? facts.spill_tonnes_min,
          basis: "As stated by the incident's sources; not independently measured.",
        }
      : null;

  return {
    is_estimate: true as const,
    method_version: IMPACT_METHOD_VERSION,
    method:
      `Rule-based estimate. Distances and counts are PostGIS queries within ${inputs.radius_km} km of the reported position ` +
      "over the data in this system (WDPA protected areas, an OBIS species sample, Global Fishing Watch effort). " +
      "Cargo hazard is a qualitative class by cargo type. Spill volume is only shown when a source states it. " +
      "Positions are geocoded from place names and may be several kilometres off.",
    nearest_protected_area: inputs.nearest_protected_area,
    protected_areas_within_radius: inputs.protected_areas_within_radius,
    species: {
      observations_within_radius: inputs.species_observations_within_radius,
      distinct_species_within_radius: inputs.distinct_species_within_radius,
      note: "Counts from a sample of OBIS records since 2015; an indicator of documented biodiversity, not a census.",
    },
    fishing: inputs.fishing_data_loaded
      ? {
          cells_within_radius: inputs.fishing_cells_within_radius,
          hours_within_radius: inputs.fishing_hours_within_radius,
        }
      : {
          cells_within_radius: null,
          hours_within_radius: null,
          note: "Fishing effort data not loaded yet.",
        },
    cargo: { type: cargo, hazard: hazard.level, basis: hazard.basis, note: tankerNote },
    spill_volume: spill,
    spill_reported: facts.spill_reported,
    current_direction: {
      value: null,
      note: "Not available: ocean current data is not ingested yet.",
    },
    concern_level: concernLevel(facts, inputs, hazard.level),
    concern_rule:
      "high = spill reported within 10 km of / inside a protected area; moderate = spill reported, or hazardous cargo within 25 km of a protected area; low = otherwise; unknown = cargo and spill unknown.",
  };
}

export type ImpactEstimate = ReturnType<typeof estimateImpact>;

/**
 * Guard for LLM-written explanations: every number in the text must already
 * appear in the facts given to it. Returns the numbers that do not.
 */
export function unsupportedNumbers(text: string, facts: unknown): string[] {
  const allowed = new Set(
    (JSON.stringify(facts).match(/\d+(?:\.\d+)?/g) ?? []).flatMap((n) => [n, String(Number(n))]),
  );
  const found = text.match(/\d+(?:[.,]\d+)?/g) ?? [];
  return found
    .map((n) => n.replace(",", "."))
    .filter((n) => !allowed.has(n) && !allowed.has(String(Number(n))));
}
