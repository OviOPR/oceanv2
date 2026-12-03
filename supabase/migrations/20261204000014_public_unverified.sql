-- Decision (2026-12-04, project owner): unverified agent output is shown to
-- everyone, clearly labelled as unverified / possibly noise, instead of only
-- to analysts. Rejected items stay hidden. Counts (home page, overlap,
-- area summaries) keep using verified rows only, so noise never inflates them.

-- 1. Everyone may read unverified rows written by an agent, unless rejected.
--    Policies are OR'd with "public reads verified rows".
do $$
declare t text;
begin
  foreach t in array array['pressure_events', 'waste_hotspots', 'conflict_incidents'] loop
    execute format($p$
      create policy "public reads labelled unverified agent rows" on public.%I
        for select to anon, authenticated
        using (
          status = 'unverified'
          and agent_run_id is not null
          and coalesce(review_status, 'pending') <> 'rejected'
        )
    $p$, t);
  end loop;
end;
$$;

-- 2. Rows that count towards totals: verified for everyone; analysts also
--    count unverified ones (as before), since they review them.
create or replace function public.counts_in_totals(p_status public.data_status)
returns boolean
language sql stable security invoker
set search_path = ''
as $$
  select p_status <> 'unverified' or public.is_analyst();
$$;
grant execute on function public.counts_in_totals(public.data_status) to anon, authenticated;

-- 3. Overlap: pressure points inside protected areas, verified only.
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
        where st_intersects(mpa.geom, p.geom) and public.counts_in_totals(p.status)) as pressure_events,
      (select count(*) from public.waste_hotspots w
        where st_intersects(mpa.geom, w.geom) and public.counts_in_totals(w.status)) as waste_hotspots,
      (select count(*) from public.conflict_incidents c
        where st_intersects(mpa.geom, c.geom) and public.counts_in_totals(c.status)) as conflict_incidents,
      (select coalesce(sum(f.intensity), 0) from public.fishing_activity f where st_intersects(mpa.geom, f.geom)) as fishing_hours
    from mpa
  )
  select jsonb_build_object(
    'type', 'FeatureCollection',
    'method', 'Protected areas (WDPA) intersecting verified pressure points: pressure events, waste hotspots, conflict incidents, and apparent fishing effort (GFW cell centres). Unverified agent reports are not counted. Counts are point-in-polygon; fishing is summed hours.',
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

-- 4. Area summary (used by the assistant): verified counts only.
create or replace function public.area_summary(p_area_id bigint)
returns jsonb
language sql stable security invoker
set search_path = public, extensions
as $$
  select jsonb_build_object(
    'area', to_jsonb(m) - 'geom' - 'created_at' - 'updated_at',
    'area_km2', round((st_area(m.geom::geography) / 1e6)::numeric, 1),
    'centroid', st_asgeojson(st_pointonsurface(m.geom), 4)::jsonb,
    'species', (
      select jsonb_build_object(
        'observations', count(*),
        'distinct_species', count(distinct s.scientific_name),
        'top_species', coalesce((
          select jsonb_agg(x) from (
            select s2.scientific_name, count(*) as observations
            from public.species_observations s2
            where st_intersects(m.geom, s2.geom)
            group by s2.scientific_name order by count(*) desc limit 5) x), '[]'::jsonb),
        'sources', coalesce((
          select jsonb_agg(src order by src->>'observations' desc) from (
            select jsonb_build_object(
              'source_name', s3.source_name,
              'source_url', s3.source_url,
              'status', s3.status,
              'confidence', min(s3.confidence),
              'observations', count(*)) as src
            from public.species_observations s3
            where st_intersects(m.geom, s3.geom)
            group by s3.source_name, s3.source_url, s3.status
            limit 20) y), '[]'::jsonb))
      from public.species_observations s where st_intersects(m.geom, s.geom)),
    'fishing_hours', (select round(coalesce(sum(f.intensity), 0), 1)
                      from public.fishing_activity f where st_intersects(m.geom, f.geom)),
    'pressure_events', (select count(*) from public.pressure_events p
                        where st_intersects(m.geom, p.geom) and public.counts_in_totals(p.status)),
    'waste_hotspots', (select count(*) from public.waste_hotspots w
                       where st_intersects(m.geom, w.geom) and public.counts_in_totals(w.status)),
    'conflict_incidents', (select count(*) from public.conflict_incidents c
                           where st_intersects(m.geom, c.geom) and public.counts_in_totals(c.status)),
    'method', 'Point-in-polygon counts inside the protected area boundary. Pressure, waste and conflict counts include verified records only (not unverified agent reports). Zero means no records in the dataset, not that the activity is absent.'
  )
  from public.marine_protected_areas m
  where m.id = p_area_id;
$$;

-- 5. Home page numbers: verified records only, for every visitor.
create or replace function public.home_stats()
returns jsonb
language sql stable security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'protected_areas', (select count(*) from public.marine_protected_areas),
    'species_observations', (select count(*) from public.species_observations),
    'distinct_species', (select count(distinct scientific_name) from public.species_observations),
    'fishing_cells', (select count(*) from public.fishing_activity),
    'waste_hotspots', (select count(*) from public.waste_hotspots where status <> 'unverified'),
    'conflict_incidents', (select count(*) from public.conflict_incidents where status <> 'unverified'),
    'datasets', (select count(*) from public.datasets),
    'top_species', coalesce((
      select jsonb_agg(x order by x.observations desc, x.scientific_name)
      from (
        select s.scientific_name,
               max(s.common_name) as common_name,
               count(*) as observations,
               min(s.source_name) as source_name
        from public.species_observations s
        group by s.scientific_name
        order by count(*) desc, s.scientific_name
        limit 5
      ) x
    ), '[]'::jsonb)
  );
$$;
