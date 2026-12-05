-- agent_sync_status(): visitors see only when the news agents last synced.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into public.agent_runs (agent_name, trigger, status, model, max_steps, budget_usd, started_at, finished_at)
values ('maritime-conflict', 'test', 'succeeded', 'test', 1, 0, '2099-01-01 10:00Z', '2099-01-01 10:05Z'),
       ('waste-hotspot', 'test', 'failed', 'test', 1, 0, '2099-02-01 10:00Z', '2099-02-01 10:01Z');

set local role anon;
select ok(public.agent_sync_status() ?& array['last_sync', 'running'], 'anon gets last_sync and running');
select is((public.agent_sync_status()->>'last_sync')::timestamptz, '2099-01-01 10:05Z'::timestamptz,
  'last_sync is the latest successful news-agent run (failed runs ignored)');
select throws_ok($$select * from public.agent_runs$$, '42501', null, 'anon still cannot read agent_runs');
select ok(not (public.agent_sync_status() ? 'cost_usd'), 'no costs or run details are exposed');

select * from finish();
rollback;
