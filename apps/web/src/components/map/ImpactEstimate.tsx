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
  high: "bg-red-500/15 text-red-700 dark:text-red-300",
  moderate: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  low: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  unknown: "bg-fill text-muted",
};

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 px-4 py-2.5 text-[14px]">
      <dt className="text-muted shrink-0">{label}</dt>
      <dd className="text-right">{children}</dd>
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
        ? "Reported, volume not stated"
        : impact.spill_reported === false
          ? "None reported"
          : "Not reported";

  return (
    <section aria-label="Ecological impact estimate" className="mt-5">
      <div className="mb-1.5 flex flex-wrap items-center gap-2 px-1">
        <h3 className="text-muted text-[12px] font-medium uppercase tracking-wide">
          Ecological impact
        </h3>
        <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
          Estimate
        </span>
        {impact.concern_level && (
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${CONCERN_STYLE[impact.concern_level] ?? ""}`}
          >
            Concern: {impact.concern_level}
          </span>
        )}
      </div>
      <dl className="bg-surface divide-line divide-y rounded-xl">
        <Row label="Nearest protected area">
          {n ? (n.inside ? `Inside ${n.name}` : `${n.name}, ${n.distance_km} km`) : "None found"}
        </Row>
        <Row label="Protected areas (25 km)">{impact.protected_areas_within_radius ?? "—"}</Row>
        <Row label="Species recorded (25 km)">
          {impact.species?.distinct_species_within_radius ?? "—"} (
          {impact.species?.observations_within_radius ?? "—"} records)
        </Row>
        <Row label="Fishing effort (25 km)">
          {impact.fishing?.hours_within_radius != null
            ? `${impact.fishing.hours_within_radius} h`
            : "Not loaded yet"}
        </Row>
        <Row label="Cargo hazard">
          <span className="capitalize">{impact.cargo?.hazard ?? "—"}</span>
          {impact.cargo?.note && (
            <span className="text-muted block text-[12px]">{impact.cargo.note}</span>
          )}
        </Row>
        <Row label="Spill">{spill}</Row>
        <Row label="Currents">Not available yet</Row>
      </dl>
      <details className="mt-2 px-1 text-[12px]">
        <summary className="text-accent cursor-pointer">How this estimate is made</summary>
        <p className="text-muted mt-2">{impact.method}</p>
        {impact.concern_rule && (
          <p className="text-muted mt-1">Concern levels: {impact.concern_rule}</p>
        )}
        {impact.species?.note && <p className="text-muted mt-1">{impact.species.note}</p>}
      </details>
    </section>
  );
}
