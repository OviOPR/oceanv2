-- Headline numbers and the most-recorded species for the home page.
-- SECURITY INVOKER: row-level security applies, so anonymous visitors only
-- count corroborated/confirmed rows, exactly what the map shows them.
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
    'waste_hotspots', (select count(*) from public.waste_hotspots),
    'conflict_incidents', (select count(*) from public.conflict_incidents),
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

revoke execute on function public.home_stats() from public;
grant execute on function public.home_stats() to anon, authenticated;
