-- area_summary: include status and confidence for each species source, so the
-- assistant can report reliability for observations inside an area.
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
    'pressure_events', (select count(*) from public.pressure_events p where st_intersects(m.geom, p.geom)),
    'waste_hotspots', (select count(*) from public.waste_hotspots w where st_intersects(m.geom, w.geom)),
    'conflict_incidents', (select count(*) from public.conflict_incidents c where st_intersects(m.geom, c.geom)),
    'method', 'Point-in-polygon counts of rows visible to the caller inside the protected area boundary. Zero means no records in the dataset, not that the activity is absent.'
  )
  from public.marine_protected_areas m
  where m.id = p_area_id;
$$;
