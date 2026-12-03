-- Usage logging for energy and cost reporting (GreenLight Dimmer).
-- 1. Agent logs also keep cached input tokens; until now only uncached input was stored.
-- 2. Each assistant question logs its model usage in public.chat_usage.
--    No message text, user id or IP is stored: only counts, cost and outcome.
-- Written to be safe to run twice.

alter table public.agent_runs
  add column if not exists cache_read_input_tokens integer not null default 0,
  add column if not exists cache_creation_input_tokens integer not null default 0;

alter table public.agent_steps
  add column if not exists cache_read_input_tokens integer not null default 0,
  add column if not exists cache_creation_input_tokens integer not null default 0;

create table if not exists public.chat_usage (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  model text not null,
  audience text not null check (audience in ('guest', 'member')),
  status text not null check (status in ('ok', 'error', 'aborted')),
  stop_reason text,
  model_calls integer not null default 0 check (model_calls >= 0),
  tool_calls integer not null default 0 check (tool_calls >= 0),
  input_tokens integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  cache_read_input_tokens integer not null default 0 check (cache_read_input_tokens >= 0),
  cache_creation_input_tokens integer not null default 0 check (cache_creation_input_tokens >= 0),
  cost_usd numeric(10, 4) not null default 0 check (cost_usd >= 0),
  duration_ms integer check (duration_ms >= 0)
);
create index if not exists chat_usage_created_idx on public.chat_usage (created_at desc);

-- Only the service role writes (from the chat route); analysts can read.
alter table public.chat_usage enable row level security;
revoke all on public.chat_usage from anon;
revoke insert, update, delete, truncate on public.chat_usage from authenticated;
drop policy if exists "analysts read" on public.chat_usage;
create policy "analysts read" on public.chat_usage
  for select to authenticated using ((select public.is_analyst()));
