-- Phase 5: agent framework — run/step logs, discovered items, review workflow.

create type public.agent_run_status as enum
  ('running', 'succeeded', 'failed', 'budget_exceeded', 'step_limit');
create type public.review_status as enum ('pending', 'approved', 'rejected');

-- ---------------------------------------------------------------------------
-- Runs and steps (every model call and tool call is logged)
-- ---------------------------------------------------------------------------
create table public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  parent_run_id uuid references public.agent_runs (id) on delete cascade,
  agent_name text not null,
  trigger text not null check (trigger in ('manual', 'schedule', 'orchestrator', 'test')),
  status public.agent_run_status not null default 'running',
  model text not null,
  input jsonb not null default '{}'::jsonb,
  output text,
  error text,
  steps integer not null default 0,
  max_steps integer not null,
  budget_usd numeric(10, 4) not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cost_usd numeric(10, 4) not null default 0,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index agent_runs_started_idx on public.agent_runs (started_at desc);
create index agent_runs_parent_idx on public.agent_runs (parent_run_id);

create table public.agent_steps (
  id bigint generated always as identity primary key,
  run_id uuid not null references public.agent_runs (id) on delete cascade,
  step_index integer not null,
  kind text not null check (kind in ('model', 'tool')),
  tool_name text,
  input jsonb,
  output jsonb,
  is_error boolean not null default false,
  stop_reason text,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cost_usd numeric(10, 4) not null default 0,
  duration_ms integer,
  created_at timestamptz not null default now()
);
create index agent_steps_run_idx on public.agent_steps (run_id, step_index);

-- ---------------------------------------------------------------------------
-- Discovered items: raw, untrusted text found by Discovery, awaiting Analysis.
-- ---------------------------------------------------------------------------
create table public.agent_items (
  id bigint generated always as identity primary key,
  source_key text not null,
  source_name text not null,
  source_url text not null unique,
  title text not null,
  content text,
  published_at timestamptz,
  retrieved_at timestamptz not null default now(),
  relevance_note text,
  processing_status text not null default 'new'
    check (processing_status in ('new', 'analyzed', 'discarded')),
  discovered_by_run uuid references public.agent_runs (id) on delete set null,
  created_at timestamptz not null default now()
);
create index agent_items_status_idx on public.agent_items (processing_status);

-- ---------------------------------------------------------------------------
-- Agent-written event tables: link to the run/item, explanation, connections,
-- and the analyst review workflow. Agent rows are always inserted unverified.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['pressure_events', 'waste_hotspots', 'conflict_incidents'] loop
    execute format($q$
      alter table public.%I
        add column agent_run_id uuid references public.agent_runs (id) on delete set null,
        add column agent_item_id bigint references public.agent_items (id) on delete set null,
        add column location_text text,
        add column explanation text,
        add column connections jsonb,
        add column review_status public.review_status,
        add column reviewed_by uuid references auth.users (id) on delete set null,
        add column reviewed_at timestamptz
    $q$, t);
    execute format('create index %1$I_review_idx on public.%1$I (review_status)', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS: analysts read logs and items; only the service role writes.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['agent_runs', 'agent_steps', 'agent_items'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
    execute format($p$
      create policy "analysts read" on public.%I
        for select to authenticated using ((select public.is_analyst()))
    $p$, t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Review action for analysts: approve (-> confirmed, public) or reject (stays
-- unverified, never public). SECURITY INVOKER: RLS still requires analyst.
-- ---------------------------------------------------------------------------
create or replace function public.review_agent_event(
  p_layer text, p_id bigint, p_decision public.review_status
) returns jsonb
language plpgsql security invoker
set search_path = public, extensions
as $$
declare
  v_table text;
  v_count integer;
begin
  if not (select public.is_analyst()) then
    raise exception 'only analysts can review events' using errcode = '42501';
  end if;
  v_table := case p_layer
    when 'pressure' then 'pressure_events'
    when 'waste' then 'waste_hotspots'
    when 'conflict' then 'conflict_incidents' end;
  if v_table is null or p_decision = 'pending' then
    raise exception 'invalid review request' using errcode = '22023';
  end if;
  execute format($q$
    update public.%I set
      review_status = $1,
      status = case when $1 = 'approved' then 'confirmed'::public.data_status else 'unverified'::public.data_status end,
      reviewed_by = auth.uid(),
      reviewed_at = now()
    where id = $2 and agent_run_id is not null
  $q$, v_table) using p_decision, p_id;
  get diagnostics v_count = row_count;
  return jsonb_build_object('updated', v_count);
end;
$$;
grant execute on function public.review_agent_event(text, bigint, public.review_status) to authenticated;
revoke execute on function public.review_agent_event(text, bigint, public.review_status) from anon;

-- Nearby protected areas for a point (Connection agent).
create or replace function public.nearby_protected_areas(
  p_lon double precision, p_lat double precision, p_radius_km double precision default 25
) returns table (id bigint, name text, designation text, distance_km double precision,
                 inside boolean, source_url text, source_name text)
language sql stable security invoker
set search_path = public, extensions
as $$
  with pt as (select st_setsrid(st_makepoint(p_lon, p_lat), 4326) as g)
  select m.id, m.name, m.designation,
         round((st_distance(m.geom::geography, pt.g::geography) / 1000)::numeric, 2)::double precision,
         st_intersects(m.geom, pt.g), m.source_url, m.source_name
  from public.marine_protected_areas m, pt
  where st_dwithin(m.geom::geography, pt.g::geography, least(greatest(p_radius_km, 0), 200) * 1000)
  order by 4
  limit 15;
$$;
