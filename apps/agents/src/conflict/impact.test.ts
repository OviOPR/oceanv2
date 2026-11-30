import { describe, expect, it } from "vitest";
import {
  concernLevel,
  estimateImpact,
  unsupportedNumbers,
  type ImpactInputs,
  type IncidentFacts,
} from "./impact";

const inputs = (over: Partial<ImpactInputs> = {}): ImpactInputs => ({
  radius_km: 25,
  nearest_protected_area: {
    name: "Test Reserve",
    designation: "Biosphere reserve",
    distance_km: 5,
    inside: false,
    source_url: "https://example.org/mpa",
  },
  protected_areas_within_radius: 3,
  species_observations_within_radius: 50,
  distinct_species_within_radius: 30,
  fishing_cells_within_radius: 0,
  fishing_hours_within_radius: 0,
  fishing_data_loaded: false,
  ...over,
});

const facts = (over: Partial<IncidentFacts> = {}): IncidentFacts => ({
  cargo: "unknown",
  vessel_type: "products tanker",
  spill_reported: false,
  spill_tonnes_min: null,
  spill_tonnes_max: null,
  ...over,
});

describe("estimateImpact", () => {
  it("is always labelled as an estimate with a method", () => {
    const e = estimateImpact(facts(), inputs());
    expect(e.is_estimate).toBe(true);
    expect(e.method).toMatch(/Rule-based estimate/);
  });

  it("never invents a spill volume", () => {
    expect(estimateImpact(facts({ cargo: "oil" }), inputs()).spill_volume).toBeNull();
    expect(
      estimateImpact(facts({ spill_tonnes_min: 100, spill_tonnes_max: 200 }), inputs())
        .spill_volume,
    ).toMatchObject({
      min_tonnes: 100,
      max_tonnes: 200,
    });
  });

  it("notes that a tanker with unstated cargo may carry oil products, without assuming it", () => {
    const e = estimateImpact(facts(), inputs());
    expect(e.cargo).toMatchObject({ type: "unknown", hazard: "unknown" });
    expect(e.cargo.note).toMatch(/tanker/);
  });

  it("reports missing fishing data as missing, not zero", () => {
    expect(estimateImpact(facts(), inputs()).fishing).toMatchObject({ hours_within_radius: null });
    expect(
      estimateImpact(
        facts(),
        inputs({ fishing_data_loaded: true, fishing_hours_within_radius: 12.5 }),
      ).fishing,
    ).toMatchObject({
      hours_within_radius: 12.5,
    });
  });

  it("says ocean currents are not available", () => {
    expect(estimateImpact(facts(), inputs()).current_direction.value).toBeNull();
  });
});

describe("concernLevel", () => {
  it("follows the documented rules", () => {
    expect(concernLevel(facts({ spill_reported: true }), inputs(), "high")).toBe("high");
    expect(
      concernLevel(
        facts({ spill_reported: true }),
        inputs({ nearest_protected_area: null }),
        "high",
      ),
    ).toBe("moderate");
    expect(concernLevel(facts({ cargo: "oil" }), inputs(), "high")).toBe("moderate");
    expect(concernLevel(facts({ cargo: "grain" }), inputs(), "low")).toBe("low");
    expect(concernLevel(facts({ spill_reported: null }), inputs(), "unknown")).toBe("unknown");
  });
});

describe("unsupportedNumbers", () => {
  const known = { distance_km: 0, species: 32, areas: 7, date: "2023-10-16" };
  it("accepts numbers that come from the facts", () => {
    expect(
      unsupportedNumbers(
        "Inside a reserve, 7 protected areas and 32 species nearby (2023-10-16).",
        known,
      ),
    ).toEqual([]);
  });
  it("flags invented numbers", () => {
    expect(unsupportedNumbers("About 500 tonnes may have leaked.", known)).toEqual(["500"]);
  });
});
