-- Phase 4: conversational assistant support.

-- ---------------------------------------------------------------------------
-- Document chunks: local multilingual-e5-small embeddings (384 dims).
-- ---------------------------------------------------------------------------
drop index if exists public.document_chunks_embedding_idx;
alter table public.document_chunks
  alter column embedding type extensions.vector(384) using null;
alter table public.document_chunks add column if not exists document_path text;
create index document_chunks_embedding_idx on public.document_chunks
  using hnsw (embedding extensions.vector_cosine_ops);

-- Semantic search over chunks the caller may read (SECURITY INVOKER → RLS).
create or replace function public.search_document_chunks(
  p_query_embedding extensions.vector(384),
  p_match_count integer default 6,
  p_min_similarity double precision default 0.75
) returns table (
  id bigint,
  document_title text,
  chunk_index integer,
  content text,
  similarity double precision,
  source_url text,
  source_name text,
  retrieved_at timestamptz,
  confidence numeric,
  status public.data_status
)
language sql stable security invoker
set search_path = public, extensions
as $$
  select c.id, c.document_title, c.chunk_index, c.content,
         1 - (c.embedding <=> p_query_embedding) as similarity,
         c.source_url, c.source_name, c.retrieved_at, c.confidence, c.status
  from public.document_chunks c
  where c.embedding is not null
    and 1 - (c.embedding <=> p_query_embedding) >= p_min_similarity
  order by c.embedding <=> p_query_embedding
  limit least(greatest(p_match_count, 1), 20);
$$;

-- ---------------------------------------------------------------------------
-- Single feature by layer + id (for the assistant's get_event tool).
-- ---------------------------------------------------------------------------
create or replace function public.get_map_feature(p_layer text, p_id bigint)
returns jsonb
language plpgsql stable security invoker
set search_path = public, extensions
as $$
declare
  v_table text := public.map_layer_table(p_layer);
  v_result jsonb;
begin
  if v_table is null then
    raise exception 'unknown map layer: %', p_layer using errcode = '22023';
  end if;
  execute format($q$
    select jsonb_build_object(
      'type', 'Feature',
      'id', t.id,
      'layer', $2,
      'geometry', st_asgeojson(
        case when geometrytype(t.geom) in ('POLYGON', 'MULTIPOLYGON')
             then st_pointonsurface(t.geom) else t.geom end, 5)::jsonb,
      'properties', to_jsonb(t) - 'geom' - 'created_at' - 'updated_at'
    )
    from public.%I t where t.id = $1
  $q$, v_table)
  into v_result
  using p_id, p_layer;
  return v_result; -- null when missing or not visible to the caller
end;
$$;

-- ---------------------------------------------------------------------------
-- Area summary for one protected area: what the caller may see inside it.
-- ---------------------------------------------------------------------------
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
          select jsonb_agg(distinct jsonb_build_object('source_name', s3.source_name, 'source_url', s3.source_url))
          from (select * from public.species_observations s4 where st_intersects(m.geom, s4.geom) limit 200) s3), '[]'::jsonb))
      from public.species_observations s where st_intersects(m.geom, s.geom)),
    'fishing_hours', (select round(coalesce(sum(f.intensity), 0), 1)
                      from public.fishing_activity f where st_intersects(m.geom, f.geom)),
    'pressure_events', (select count(*) from public.pressure_events p where st_intersects(m.geom, p.geom)),
    'waste_hotspots', (select count(*) from public.waste_hotspots w where st_intersects(m.geom, w.geom)),
    'conflict_incidents', (select count(*) from public.conflict_incidents c where st_intersects(m.geom, c.geom)),
    'method', 'Point-in-polygon counts of rows visible to the caller inside the protected area boundary.'
  )
  from public.marine_protected_areas m
  where m.id = p_area_id;
$$;

-- Find protected areas by name (assistant needs ids for area_summary).
create or replace function public.find_protected_areas(p_query text, p_limit integer default 10)
returns table (id bigint, name text, designation text, source_url text, source_name text,
               lon double precision, lat double precision)
language sql stable security invoker
set search_path = public, extensions
as $$
  select m.id, m.name, m.designation, m.source_url, m.source_name,
         st_x(st_pointonsurface(m.geom)), st_y(st_pointonsurface(m.geom))
  from public.marine_protected_areas m,
       lateral (select btrim(replace(replace(replace(coalesce(p_query, ''), '\', ''), '%', ''), '_', '')) as q) clean
  where length(clean.q) >= 2
    and m.name ilike '%' || clean.q || '%'
  order by length(m.name), m.id
  limit least(greatest(p_limit, 1), 25);
$$;

grant execute on function public.search_document_chunks(extensions.vector, integer, double precision) to anon, authenticated;
grant execute on function public.get_map_feature(text, bigint) to anon, authenticated;
grant execute on function public.area_summary(bigint) to anon, authenticated;
grant execute on function public.find_protected_areas(text, integer) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Rate limiting (fixed window). Only the service role may call it, so clients
-- cannot exhaust or reset other people's limits.
-- ---------------------------------------------------------------------------
create table public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  count integer not null default 0,
  primary key (key, window_start)
);
alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from anon, authenticated;

create or replace function public.check_rate_limit(
  p_key text, p_limit integer, p_window_seconds integer
) returns table (allowed boolean, remaining integer, reset_at timestamptz)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_window timestamptz := to_timestamp(
    floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_count integer;
begin
  insert into public.rate_limits as r (key, window_start, count)
  values (p_key, v_window, 1)
  on conflict (key, window_start) do update set count = r.count + 1
  returning r.count into v_count;

  -- Opportunistic cleanup of old windows.
  delete from public.rate_limits where window_start < now() - interval '1 day';

  return query select v_count <= p_limit, greatest(p_limit - v_count, 0),
                      v_window + make_interval(secs => p_window_seconds);
end;
$$;
revoke execute on function public.check_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.check_rate_limit(text, integer, integer) to service_role;
