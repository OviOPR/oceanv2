-- "Last updated" for the manual Sync button. agent_runs is analyst-only, so
-- visitors get just two facts: when the news agents last finished a run, and
-- whether one is running now. No costs, inputs or errors are exposed.
create or replace function public.agent_sync_status()
returns jsonb
language sql stable security definer
set search_path = public
as $$
  select jsonb_build_object(
    'last_sync', (select max(coalesce(finished_at, started_at)) from public.agent_runs
                   where agent_name in ('waste-hotspot', 'maritime-conflict')
                     and status = 'succeeded'),
    'running', exists (select 1 from public.agent_runs
                        where agent_name in ('waste-hotspot', 'maritime-conflict')
                          and status = 'running'
                          and started_at > now() - interval '2 hours')
  );
$$;
revoke execute on function public.agent_sync_status() from public;
grant execute on function public.agent_sync_status() to anon, authenticated;
