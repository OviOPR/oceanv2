-- Core schema for the Ocean Intelligence Platform.
-- Every data table carries the provenance columns required by PLAN.md:
--   source_url, source_name, retrieved_at, confidence (0–1), status.

create type public.data_status as enum ('unverified', 'corroborated', 'confirmed');
create type public.app_role as enum ('member', 'analyst');
-- Note: the `public` role in PLAN.md is the anonymous Postgres role `anon`; it has no profile row.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Profiles (one per auth user)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.app_role not null default 'member',
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- Auto-create a `member` profile for every new auth user.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- True when the calling user is an analyst. SECURITY DEFINER so RLS on
-- profiles does not recurse.
create function public.is_analyst() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'analyst'
  );
$$;

-- ---------------------------------------------------------------------------
-- Source registry + ingestion log (Phase 2 scripts write here)
-- ---------------------------------------------------------------------------
create table public.sources (
  id bigint generated always as identity primary key,
  name text not null unique,
  homepage_url text not null,
  license text,
  attribution text,
  requires_key boolean not null default false,
  last_run_at timestamptz,
  last_run_status text check (last_run_status in ('success', 'partial', 'failed')),
  last_run_rows integer,
  last_run_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger sources_updated_at before update on public.sources
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Data tables. The provenance block is repeated verbatim in each table.
-- ---------------------------------------------------------------------------
create table public.datasets (
  id bigint generated always as identity primary key,
  slug text not null unique,
  name text not null,
  description text,
  license text,
  attribution text,
  source_url text not null,
  source_name text not null,
  retrieved_at timestamptz not null,
  confidence numeric(3, 2) not null check (confidence between 0 and 1),
  status public.data_status not null default 'unverified',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.marine_protected_areas (
  id bigint generated always as identity primary key,
  dataset_id bigint references public.datasets (id) on delete set null,
  external_id text,
  name text not null,
  designation text,
  iucn_category text,
  geom extensions.geometry(MultiPolygon, 4326) not null,
  source_url text not null,
  source_name text not null,
  retrieved_at timestamptz not null,
  confidence numeric(3, 2) not null check (confidence between 0 and 1),
  status public.data_status not null default 'unverified',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_name, external_id)
);

create table public.species_observations (
  id bigint generated always as identity primary key,
  dataset_id bigint references public.datasets (id) on delete set null,
  external_id text,
  scientific_name text not null,
  common_name text,
  observed_at timestamptz,
  individual_count integer check (individual_count >= 0),
  geom extensions.geometry(Point, 4326) not null,
  source_url text not null,
  source_name text not null,
  retrieved_at timestamptz not null,
  confidence numeric(3, 2) not null check (confidence between 0 and 1),
  status public.data_status not null default 'unverified',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_name, external_id)
);

create table public.fishing_activity (
  id bigint generated always as identity primary key,
  dataset_id bigint references public.datasets (id) on delete set null,
  external_id text,
  period_start date,
  period_end date,
  gear_type text,
  flag text,
  -- Fishing effort, e.g. apparent fishing hours for the cell/period.
  intensity numeric not null check (intensity >= 0),
  geom extensions.geometry(Point, 4326) not null,
  source_url text not null,
  source_name text not null,
  retrieved_at timestamptz not null,
  confidence numeric(3, 2) not null check (confidence between 0 and 1),
  status public.data_status not null default 'unverified',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_name, external_id)
);

create table public.pressure_events (
  id bigint generated always as identity primary key,
  dataset_id bigint references public.datasets (id) on delete set null,
  external_id text,
  type text not null,
  severity text not null check (severity in ('low', 'medium', 'high', 'critical')),
  occurred_at timestamptz,
  description text,
  geom extensions.geometry(Point, 4326) not null,
  source_url text not null,
  source_name text not null,
  retrieved_at timestamptz not null,
  confidence numeric(3, 2) not null check (confidence between 0 and 1),
  status public.data_status not null default 'unverified',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_name, external_id)
);

create table public.waste_hotspots (
  id bigint generated always as identity primary key,
  external_id text,
  waste_type text not null check (waste_type in ('plastic', 'pet', 'fishing_gear', 'oil', 'other')),
  estimated_size text,
  observed_at timestamptz,
  description text,
  geom extensions.geometry(Point, 4326) not null,
  source_url text not null,
  source_name text not null,
  retrieved_at timestamptz not null,
  confidence numeric(3, 2) not null check (confidence between 0 and 1),
  status public.data_status not null default 'unverified',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_name, external_id)
);

create table public.conflict_incidents (
  id bigint generated always as identity primary key,
  external_id text,
  incident_type text not null,
  vessel_type text,
  cargo text check (cargo in ('oil', 'fuel', 'grain', 'chemicals', 'unknown', 'other')),
  weapon_type text,
  occurred_at timestamptz,
  description text,
  -- Produced by a deterministic function (Phase 7), never by the LLM.
  estimated_impact jsonb,
  geom extensions.geometry(Point, 4326) not null,
  source_url text not null,
  source_name text not null,
  retrieved_at timestamptz not null,
  confidence numeric(3, 2) not null check (confidence between 0 and 1),
  status public.data_status not null default 'unverified',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_name, external_id)
);

create table public.document_chunks (
  id bigint generated always as identity primary key,
  document_title text not null,
  chunk_index integer not null check (chunk_index >= 0),
  content text not null,
  -- Dimension is provisional; the embedding model is chosen in Phase 4.
  embedding extensions.vector(1024),
  metadata jsonb not null default '{}'::jsonb,
  source_url text not null,
  source_name text not null,
  retrieved_at timestamptz not null,
  confidence numeric(3, 2) not null check (confidence between 0 and 1),
  status public.data_status not null default 'unverified',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_url, chunk_index)
);

-- updated_at triggers + indexes for every data table
do $$
declare t text;
begin
  foreach t in array array[
    'datasets', 'marine_protected_areas', 'species_observations', 'fishing_activity',
    'pressure_events', 'waste_hotspots', 'conflict_incidents', 'document_chunks'
  ] loop
    execute format(
      'create trigger %1$I_updated_at before update on public.%1$I
         for each row execute function public.set_updated_at()', t);
    execute format('create index %1$I_status_idx on public.%1$I (status)', t);
  end loop;

  foreach t in array array[
    'marine_protected_areas', 'species_observations', 'fishing_activity',
    'pressure_events', 'waste_hotspots', 'conflict_incidents'
  ] loop
    execute format('create index %1$I_geom_idx on public.%1$I using gist (geom)', t);
  end loop;
end;
$$;

create index document_chunks_embedding_idx on public.document_chunks
  using hnsw (embedding extensions.vector_cosine_ops);
