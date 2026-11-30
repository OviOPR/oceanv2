-- Phase 7: maritime conflict monitor + deterministic ecological impact estimate.

alter table public.conflict_incidents
  add column vessel_name text,
  add column flag text,
  add column cargo_amount_text text,
  add column spill_reported boolean,
  add column spill_tonnes_min numeric,
  add column spill_tonnes_max numeric,
  add column source_count integer not null default 1 check (source_count >= 1),
  add column sources jsonb not null default '[]'::jsonb,
  add column first_reported date;

-- One row per source report; merged into conflict_incidents.
create table public.incident_reports (
  id bigint generated always as identity primary key,
  incident_id bigint references public.conflict_incidents (id) on delete set null,
  agent_item_id bigint not null unique references public.agent_items (id) on delete cascade,
  agent_run_id uuid references public.agent_runs (id) on delete set null,
  incident_type text not null,
  vessel_name text,
  vessel_type text,
  flag text,
  cargo text check (cargo in ('oil', 'fuel', 'grain', 'chemicals', 'unknown', 'other')),
  cargo_amount_text text,
  spill_reported boolean,
  spill_tonnes_min numeric,
  spill_tonnes_max numeric,
  weapon_type text,
  occurred_date date,
  location_text text not null,
  publisher text not null,
  is_credible boolean not null default false,
  summary text,
  geom extensions.geometry(Point, 4326) not null,
  source_url text not null,
  source_name text not null,
  retrieved_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index incident_reports_geom_idx on public.incident_reports using gist (geom);
create index incident_reports_incident_idx on public.incident_reports (incident_id);

alter table public.incident_reports enable row level security;
revoke all on public.incident_reports from anon;
revoke insert, update, delete, truncate on public.incident_reports from authenticated;
create policy "analysts read" on public.incident_reports
  for select to authenticated using ((select public.is_analyst()));

-- Candidate incidents for merging: same vessel, or close in space and time.
create or replace function public.nearby_conflict_incidents(
  p_lon double precision, p_lat double precision, p_date date, p_vessel text,
  p_radius_km double precision default 30, p_days integer default 3
) returns table (id bigint, vessel_name text, distance_km double precision, occurred_at timestamptz)
language sql stable security invoker
set search_path = public, extensions
as $$
  select c.id, c.vessel_name,
         st_distance(c.geom::geography, st_setsrid(st_makepoint(p_lon, p_lat), 4326)::geography) / 1000,
         c.occurred_at
  from public.conflict_incidents c
  where c.agent_run_id is not null
    and coalesce(c.review_status, 'pending') <> 'rejected'
    and (p_date is null or c.occurred_at is null
         or p_date between (c.occurred_at::date - p_days) and (c.occurred_at::date + p_days))
    and (
      (p_vessel is not null and c.vessel_name is not null and lower(c.vessel_name) = lower(p_vessel))
      or st_dwithin(c.geom::geography, st_setsrid(st_makepoint(p_lon, p_lat), 4326)::geography, p_radius_km * 1000)
    )
  order by (p_vessel is not null and lower(coalesce(c.vessel_name, '')) = lower(p_vessel)) desc, 3
  limit 5;
$$;

-- Inputs for the deterministic impact estimate (counts of data visible to the caller).
create or replace function public.incident_impact_inputs(
  p_lon double precision, p_lat double precision, p_radius_km double precision default 25
) returns jsonb
language sql stable security invoker
set search_path = public, extensions
as $$
  with pt as (select st_setsrid(st_makepoint(p_lon, p_lat), 4326) as g),
  nearest as (
    select m.name, m.designation, m.source_url,
           round((st_distance(m.geom::geography, pt.g::geography) / 1000)::numeric, 1) as distance_km,
           st_intersects(m.geom, pt.g) as inside
    from public.marine_protected_areas m, pt
    order by m.geom <-> pt.g
    limit 1
  )
  select jsonb_build_object(
    'radius_km', p_radius_km,
    'nearest_protected_area', (select to_jsonb(nearest) from nearest),
    'protected_areas_within_radius', (
      select count(*) from public.marine_protected_areas m, pt
      where st_dwithin(m.geom::geography, pt.g::geography, p_radius_km * 1000)),
    'species_observations_within_radius', (
      select count(*) from public.species_observations s, pt
      where st_dwithin(s.geom::geography, pt.g::geography, p_radius_km * 1000)),
    'distinct_species_within_radius', (
      select count(distinct s.scientific_name) from public.species_observations s, pt
      where st_dwithin(s.geom::geography, pt.g::geography, p_radius_km * 1000)),
    'fishing_cells_within_radius', (
      select count(*) from public.fishing_activity f, pt
      where st_dwithin(f.geom::geography, pt.g::geography, p_radius_km * 1000)),
    'fishing_hours_within_radius', (
      select round(coalesce(sum(f.intensity), 0), 1) from public.fishing_activity f, pt
      where st_dwithin(f.geom::geography, pt.g::geography, p_radius_km * 1000)),
    'fishing_data_loaded', exists (select 1 from public.fishing_activity limit 1)
  );
$$;
