-- Gridded ocean conditions (Copernicus Marine: SST, chlorophyll), aggregated to
-- coarse cells so the map stays light. One row per variable/period/cell.
create table public.ocean_conditions (
  id bigint generated always as identity primary key,
  dataset_id bigint references public.datasets (id) on delete set null,
  external_id text,
  variable text not null check (variable in ('sst', 'chlorophyll')),
  unit text not null,
  value numeric not null,
  period_start date not null,
  period_end date not null,
  cell_size_deg numeric not null check (cell_size_deg > 0),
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

create trigger ocean_conditions_updated_at before update on public.ocean_conditions
  for each row execute function public.set_updated_at();
create index ocean_conditions_status_idx on public.ocean_conditions (status);
create index ocean_conditions_geom_idx on public.ocean_conditions using gist (geom);
create index ocean_conditions_var_period_idx on public.ocean_conditions (variable, period_start);

alter table public.ocean_conditions enable row level security;
revoke insert, delete, truncate on public.ocean_conditions from anon, authenticated;
revoke update on public.ocean_conditions from anon;

create policy "public reads verified rows" on public.ocean_conditions
  for select to anon, authenticated
  using (status in ('corroborated', 'confirmed'));
create policy "analysts read all rows" on public.ocean_conditions
  for select to authenticated
  using ((select public.is_analyst()));
create policy "analysts update rows" on public.ocean_conditions
  for update to authenticated
  using ((select public.is_analyst()))
  with check ((select public.is_analyst()));

-- Ingestion runs can be skipped (e.g. missing API key).
alter table public.sources drop constraint sources_last_run_status_check;
alter table public.sources add constraint sources_last_run_status_check
  check (last_run_status in ('success', 'partial', 'failed', 'skipped'));
