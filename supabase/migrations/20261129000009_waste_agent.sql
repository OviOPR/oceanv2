-- Phase 6: Waste & plastic hotspot agent.
-- Reports (one per source item) are merged into hotspots (clusters). Hotspots
-- carry their list of independent sources; reports are analyst-only evidence.

alter table public.agent_items
  add column publisher text,
  add column language text,
  add column has_media boolean not null default false,
  add column embedding extensions.vector(384),
  add column near_duplicate_of bigint references public.agent_items (id) on delete set null;
create index agent_items_embedding_idx on public.agent_items
  using hnsw (embedding extensions.vector_cosine_ops);

alter table public.waste_hotspots
  add column source_count integer not null default 1 check (source_count >= 1),
  add column sources jsonb not null default '[]'::jsonb,
  add column first_observed date,
  add column last_observed date,
  add column languages text[] not null default '{}',
  add column satellite_link text;

create table public.waste_reports (
  id bigint generated always as identity primary key,
  hotspot_id bigint references public.waste_hotspots (id) on delete set null,
  agent_item_id bigint not null unique references public.agent_items (id) on delete cascade,
  agent_run_id uuid references public.agent_runs (id) on delete set null,
  waste_type text not null check (waste_type in ('plastic', 'pet', 'fishing_gear', 'oil', 'other')),
  size_estimate text,
  observed_date date,
  language text,
  location_text text not null,
  publisher text not null,
  has_photo boolean not null default false,
  is_official boolean not null default false,
  summary text,
  geom extensions.geometry(Point, 4326) not null,
  source_url text not null,
  source_name text not null,
  retrieved_at timestamptz not null default now(),
  confidence numeric(3, 2) not null check (confidence between 0 and 1),
  created_at timestamptz not null default now()
);
create index waste_reports_geom_idx on public.waste_reports using gist (geom);
create index waste_reports_hotspot_idx on public.waste_reports (hotspot_id);

alter table public.waste_reports enable row level security;
revoke all on public.waste_reports from anon;
revoke insert, update, delete, truncate on public.waste_reports from authenticated;
create policy "analysts read" on public.waste_reports
  for select to authenticated using ((select public.is_analyst()));

-- Hotspots near a point within a time window (merge + corroboration).
create or replace function public.nearby_waste_hotspots(
  p_lon double precision, p_lat double precision, p_date date,
  p_radius_km double precision default 10, p_days integer default 7
) returns table (id bigint, waste_type text, distance_km double precision, source_count integer)
language sql stable security invoker
set search_path = public, extensions
as $$
  select h.id, h.waste_type,
         st_distance(h.geom::geography, st_setsrid(st_makepoint(p_lon, p_lat), 4326)::geography) / 1000,
         h.source_count
  from public.waste_hotspots h
  where h.agent_run_id is not null
    and coalesce(h.review_status, 'pending') <> 'rejected'
    and st_dwithin(h.geom::geography, st_setsrid(st_makepoint(p_lon, p_lat), 4326)::geography, p_radius_km * 1000)
    and (p_date is null or h.last_observed is null
         or p_date between h.first_observed - p_days and h.last_observed + p_days)
  order by 3
  limit 5;
$$;
