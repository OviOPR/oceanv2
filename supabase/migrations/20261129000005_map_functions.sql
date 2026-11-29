-- Map read functions. Both are SECURITY INVOKER, so the caller's RLS applies:
-- anonymous users only ever get corroborated/confirmed rows; analysts get all.

-- Map layer id -> table. Only these tables can be read through map_features.
create or replace function public.map_layer_table(p_layer text) returns text
language sql immutable as $$
  select case p_layer
    when 'protected_areas' then 'marine_protected_areas'
    when 'species' then 'species_observations'
    when 'fishing' then 'fishing_activity'
    when 'pressure' then 'pressure_events'
    when 'waste' then 'waste_hotspots'
    when 'conflict' then 'conflict_incidents'
    when 'ocean_conditions' then 'ocean_conditions'
  end;
$$;

-- GeoJSON FeatureCollection of one layer inside a bounding box.
-- Properties = every column except geometry/timestamps (provenance included).
-- Polygons are simplified relative to the bbox width to keep payloads small.
create or replace function public.map_features(
  p_layer text,
  p_min_lon double precision,
  p_min_lat double precision,
  p_max_lon double precision,
  p_max_lat double precision,
  p_limit integer default 5000
) returns jsonb
language plpgsql stable security invoker
set search_path = public, extensions
as $$
declare
  v_table text := public.map_layer_table(p_layer);
  v_env geometry;
  v_tol double precision;
  v_result jsonb;
begin
  if v_table is null then
    raise exception 'unknown map layer: %', p_layer using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 20000 then
    raise exception 'limit must be between 1 and 20000' using errcode = '22023';
  end if;
  if p_min_lon >= p_max_lon or p_min_lat >= p_max_lat
     or p_min_lon < -180 or p_max_lon > 180 or p_min_lat < -90 or p_max_lat > 90 then
    raise exception 'invalid bbox' using errcode = '22023';
  end if;

  v_env := st_makeenvelope(p_min_lon, p_min_lat, p_max_lon, p_max_lat, 4326);
  v_tol := greatest((p_max_lon - p_min_lon) / 3000.0, 0.00005);

  execute format($q$
    with rows as (
      select t.*
      from public.%I t
      where t.geom && $1
      order by t.confidence desc, t.id
      limit $2 + 1
    )
    select jsonb_build_object(
      'type', 'FeatureCollection',
      'truncated', count(*) > $2,
      'features', coalesce(jsonb_agg(jsonb_build_object(
        'type', 'Feature',
        'id', r.id,
        'geometry', st_asgeojson(
          case when geometrytype(r.geom) in ('POLYGON', 'MULTIPOLYGON')
               then st_simplifypreservetopology(r.geom, $3) else r.geom end, 5)::jsonb,
        'properties', to_jsonb(r) - 'geom' - 'created_at' - 'updated_at' - 'rn'
      )) filter (where r.rn <= $2), '[]'::jsonb)
    )
    from (select rows.*, row_number() over () as rn from rows) r
  $q$, v_table)
  into v_result
  using v_env, p_limit, v_tol;

  return v_result;
end;
$$;

-- Protected areas inside the bbox that overlap at least one pressure:
-- pressure events, waste hotspots, conflict incidents, or fishing effort.
-- Counts only rows the caller may see (RLS), so the public view is built from
-- verified data only.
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
      (select count(*) from public.pressure_events p where st_intersects(mpa.geom, p.geom)) as pressure_events,
      (select count(*) from public.waste_hotspots w where st_intersects(mpa.geom, w.geom)) as waste_hotspots,
      (select count(*) from public.conflict_incidents c where st_intersects(mpa.geom, c.geom)) as conflict_incidents,
      (select coalesce(sum(f.intensity), 0) from public.fishing_activity f where st_intersects(mpa.geom, f.geom)) as fishing_hours
    from mpa
  )
  select jsonb_build_object(
    'type', 'FeatureCollection',
    'method', 'Protected areas (WDPA) intersecting pressure points visible to you: pressure events, waste hotspots, conflict incidents, and apparent fishing effort (GFW cell centres). Counts are point-in-polygon; fishing is summed hours.',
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

grant execute on function public.map_features(text, double precision, double precision, double precision, double precision, integer) to anon, authenticated;
grant execute on function public.overlap_pressure_protection(double precision, double precision, double precision, double precision) to anon, authenticated;
