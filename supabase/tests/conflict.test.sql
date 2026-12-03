-- Conflict monitor database functions. Fixtures roll back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into public.agent_runs (id, agent_name, trigger, model, max_steps, budget_usd)
values ('00000000-0000-0000-0000-00000000bbbb', 'maritime-conflict', 'test', 'claude-opus-5-5', 3, 0.1);

insert into public.conflict_incidents
  (external_id, incident_type, vessel_name, occurred_at, geom, source_url, source_name, retrieved_at, confidence, status, agent_run_id)
values ('conflict-test-1', 'mine', 'Fixture Star', '2023-10-16',
  extensions.st_setsrid(extensions.st_makepoint(-20, -40), 4326),
  'https://example.org/conflict-test', 'Conflict test fixture', now(), 0.3, 'unverified',
  '00000000-0000-0000-0000-00000000bbbb');

select is((select count(*)::int from public.nearby_conflict_incidents(-20.05, -40.05, '2023-10-17', null, 30, 3)), 1,
  'merges an incident within 30 km and 3 days');
select is((select count(*)::int from public.nearby_conflict_incidents(-20.05, -40.05, '2023-11-30', null, 30, 3)), 0,
  'does not merge outside the time window');
select is((select count(*)::int from public.nearby_conflict_incidents(10, 10, '2023-10-16', 'fixture star', 30, 3)), 1,
  'merges by vessel name regardless of distance');

select ok(public.incident_impact_inputs(-20, -40, 25) ?& array[
  'nearest_protected_area', 'protected_areas_within_radius', 'species_observations_within_radius',
  'distinct_species_within_radius', 'fishing_hours_within_radius', 'fishing_data_loaded'],
  'impact inputs return every field the estimate needs');

set local role anon;
select throws_ok($$select * from public.incident_reports$$, '42501', null, 'anon cannot read raw incident reports');
select is((select count(*)::int from public.conflict_incidents where external_id = 'conflict-test-1'), 1,
  'anon sees unverified agent incidents (labelled on the map)');

select * from finish();
rollback;
