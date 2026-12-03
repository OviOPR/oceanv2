-- Fast pressure x protection overlap.
--
-- Under row-level security Postgres may not use the spatial index for
-- PostGIS predicates (they are not LEAKPROOF), so the overlap's per-area sum
-- over 33k GFW fishing cells took 5-13 s for a sea-wide view; anon's limit is
-- 3 s and the map showed "could not load". Fishing hours per protected area
-- are now computed once at ingest (by the ingest role, ~0.1 s) into
-- mpa_fishing, a derived cache of verified fishing_activity rows. The analyst
-- check is also done once per call instead of once per row.

create table public.mpa_fishing (
  mpa_id bigint primary key references public.marine_protected_areas (id) on delete cascade,
  fishing_hours numeric not null,
  computed_at timestamptz not null default now()
);
comment on table public.mpa_fishing is
  'Derived cache: sum of verified fishing_activity.intensity inside each protected area. Rebuilt by refresh_mpa_fishing() after GFW/WDPA ingest. Provenance lives on the source rows.';

alter table public.mpa_fishing enable row level security;
revoke insert, update, delete, truncate on public.mpa_fishing from anon, authenticated;
create policy "anyone reads derived fishing totals" on public.mpa_fishing
  for select to anon, authenticated using (true);

-- Called by the ingest service (service role / postgres) after GFW or WDPA.
create or replace function public.refresh_mpa_fishing()
returns integer
language plpgsql security invoker
set search_path = public, extensions
as $$
declare v_rows integer;
begin
  delete from public.mpa_fishing;
  insert into public.mpa_fishing (mpa_id, fishing_hours)
  select m.id, sum(f.intensity)
  from public.marine_protected_areas m
  join public.fishing_activity f
    on st_intersects(m.geom, f.geom) and f.status <> 'unverified'
  group by m.id;
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;
revoke execute on function public.refresh_mpa_fishing() from public, anon, authenticated;

select public.refresh_mpa_fishing();

create or replace function public.overlap_pressure_protection(
  p_min_lon double precision,
  p_min_lat double precision,
  p_max_lon double precision,
  p_max_lat double precision
) returns jsonb
language plpgsql stable security invoker
set search_path = public, extensions
as $$
declare
  v_env geometry;
  v_tol double precision;
  v_result jsonb;
  -- Checked once: counts_in_totals() per row re-checks the role every time (~0.5 s).
  v_analyst boolean := public.is_analyst();
begin
  if p_min_lon >= p_max_lon or p_min_lat >= p_max_lat
     or p_min_lon < -180 or p_max_lon > 180 or p_min_lat < -90 or p_max_lat > 90 then
    raise exception 'invalid bbox' using errcode = '22023';
  end if;
  v_env := st_makeenvelope(p_min_lon, p_min_lat, p_max_lon, p_max_lat, 4326);
  v_tol := greatest((p_max_lon - p_min_lon) / 3000.0, 0.00005);

  with mpa as (
    select m.* from public.marine_protected_areas m where m.geom && v_env
  ),
  stats as (
    select
      mpa.id,
      (select count(*) from public.pressure_events p
        where st_intersects(mpa.geom, p.geom) and (p.status <> 'unverified' or v_analyst)) as pressure_events,
      (select count(*) from public.waste_hotspots w
        where st_intersects(mpa.geom, w.geom) and (w.status <> 'unverified' or v_analyst)) as waste_hotspots,
      (select count(*) from public.conflict_incidents c
        where st_intersects(mpa.geom, c.geom) and (c.status <> 'unverified' or v_analyst)) as conflict_incidents,
      coalesce((select mf.fishing_hours from public.mpa_fishing mf where mf.mpa_id = mpa.id), 0) as fishing_hours
    from mpa
  )
  select jsonb_build_object(
    'type', 'FeatureCollection',
    'method', 'Protected areas (WDPA) intersecting verified pressure points: pressure events, waste hotspots, conflict incidents, and apparent fishing effort (GFW cell centres, totals computed at ingest). Unverified agent reports are not counted. Counts are point-in-polygon; fishing is summed hours.',
    'features', coalesce(jsonb_agg(jsonb_build_object(
      'type', 'Feature',
      'id', mpa.id,
      'geometry', st_asgeojson(st_simplifypreservetopology(mpa.geom, v_tol), 5)::jsonb,
      'properties', (to_jsonb(mpa) - 'geom' - 'created_at' - 'updated_at') || jsonb_build_object(
        'pressure_events', s.pressure_events,
        'waste_hotspots', s.waste_hotspots,
        'conflict_incidents', s.conflict_incidents,
        'fishing_hours', round(s.fishing_hours, 1),
        'pressure_count', s.pressure_events + s.waste_hotspots + s.conflict_incidents
      )
    )), '[]'::jsonb)
  )
  into v_result
  from mpa
  join stats s on s.id = mpa.id
  where s.pressure_events + s.waste_hotspots + s.conflict_incidents > 0 or s.fishing_hours > 0;

  return v_result;
end;
$$;
