interface Impact {
  is_estimate?: boolean;
  method?: string;
  concern_level?: string;
  concern_rule?: string;
  nearest_protected_area?: {
    name: string;
    distance_km: number;
    inside: boolean;
    source_url?: string;
  } | null;
  protected_areas_within_radius?: number;
  species?: {
    observations_within_radius?: number;
    distinct_species_within_radius?: number;
    note?: string;
  };
  fishing?: { hours_within_radius?: number | null; note?: string };
  cargo?: { type?: string; hazard?: string; basis?: string; note?: string | null };
  spill_reported?: boolean | null;
  spill_volume?: { min_tonnes: number; max_tonnes: number; basis?: string } | null;
  current_direction?: { value: unknown; note?: string };
}

const CONCERN_STYLE: Record<string, string> = {
  high: "border-red-500/70 text-red-200",
  moderate: "border-amber-500/70 text-amber-200",
  low: "border-emerald-500/70 text-emerald-200",
  unknown: "border-foam/40 text-foam/80",
};

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="contents">
      <dt className="text-foam/60">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** Renders the deterministic impact estimate; every value comes from the database rules. */
export function ImpactEstimate({ impact }: { impact: Impact }) {
  const n = impact.nearest_protected_area;
  const spill =
    impact.spill_volume != null
      ? `${impact.spill_volume.min_tonnes}–${impact.spill_volume.max_tonnes} t (as reported)`
      : impact.spill_reported === true
        ? "Spill reported, volume not stated"
        : impact.spill_reported === false
          ? "No spill reported"
          : "Not reported";

  return (
    <section
      aria-label="Ecological impact estimate"
      className="border-tide/30 mt-5 border-t pt-4 text-sm"
    >
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h3 className="text-foam/60 text-xs font-semibold uppercase tracking-wider">
          Ecological impact
        </h3>
        <span className="rounded border border-amber-400/70 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-200">
          Estimate
        </span>
        {impact.concern_level && (
          <span
            className={`rounded-full border px-2 py-0.5 text-xs ${CONCERN_STYLE[impact.concern_level] ?? ""}`}
          >
            Concern: {impact.concern_level}
          </span>
        )}
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
        <Row label="Nearest protected area">
          {n ? (n.inside ? `Inside ${n.name}` : `${n.name}, ${n.distance_km} km`) : "None found"}
        </Row>
        <Row label="Protected areas within 25 km">
          {impact.protected_areas_within_radius ?? "—"}
        </Row>
        <Row label="Species recorded within 25 km">
          {impact.species?.distinct_species_within_radius ?? "—"} species (
          {impact.species?.observations_within_radius ?? "—"} records)
        </Row>
        <Row label="Fishing effort within 25 km">
          {impact.fishing?.hours_within_radius != null
            ? `${impact.fishing.hours_within_radius} hours`
            : (impact.fishing?.note ?? "—")}
        </Row>
        <Row label="Cargo hazard">
          {impact.cargo?.hazard ?? "—"}
          {impact.cargo?.note && (
            <span className="text-foam/60 block text-xs">{impact.cargo.note}</span>
          )}
        </Row>
        <Row label="Spill">{spill}</Row>
        <Row label="Current direction">{impact.current_direction?.note ?? "—"}</Row>
      </dl>
      <details className="mt-3 text-xs">
        <summary className="text-foam/70 cursor-pointer">How this estimate is made</summary>
        <p className="text-foam/70 mt-2">{impact.method}</p>
        {impact.concern_rule && (
          <p className="text-foam/70 mt-1">Concern levels: {impact.concern_rule}</p>
        )}
        {impact.species?.note && <p className="text-foam/70 mt-1">{impact.species.note}</p>}
      </details>
    </section>
  );
}
