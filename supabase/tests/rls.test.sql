-- RLS tests. Run with: pnpm db:test  (requires `pnpm db:start`).
-- All rows below are labeled test fixtures and are rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

-- ---------------------------------------------------------------------------
-- Structure: every data table has RLS on and exactly the expected policies.
-- ---------------------------------------------------------------------------
select policies_are('public', t,
  array['public reads verified rows', 'analysts read all rows', 'analysts update rows'],
  t || ' has the standard data policies')
from unnest(array[
  'datasets', 'marine_protected_areas', 'species_observations', 'fishing_activity',
  'document_chunks', 'ocean_conditions'
]) as t;

-- Agent-written tables also show labelled unverified agent rows to everyone.
select policies_are('public', t,
  array['public reads verified rows', 'analysts read all rows', 'analysts update rows',
        'public reads labelled unverified agent rows'],
  t || ' has the standard data policies plus labelled unverified agent rows')
from unnest(array['pressure_events', 'waste_hotspots', 'conflict_incidents']) as t;

select is(
  (select count(*)::int from pg_tables where schemaname = 'public' and not rowsecurity),
  0, 'every public table has RLS enabled');

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'rls-member@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'rls-analyst@test.local');

select is((select count(*)::int from public.profiles
           where id in ('00000000-0000-0000-0000-00000000000a',
                        '00000000-0000-0000-0000-00000000000b')),
  2, 'signup trigger creates a profile per user');

update public.profiles set role = 'analyst' where id = '00000000-0000-0000-0000-00000000000b';

insert into public.waste_hotspots
  (external_id, waste_type, geom, source_url, source_name, retrieved_at, confidence, status)
values
  ('t-unverified', 'plastic', extensions.st_setsrid(extensions.st_makepoint(30.0, 44.0), 4326),
   'https://example.org/fixture/1', 'RLS test fixture', now(), 0.3, 'unverified'),
  ('t-corroborated', 'oil', extensions.st_setsrid(extensions.st_makepoint(30.1, 44.1), 4326),
   'https://example.org/fixture/2', 'RLS test fixture', now(), 0.7, 'corroborated'),
  ('t-confirmed', 'fishing_gear', extensions.st_setsrid(extensions.st_makepoint(30.2, 44.2), 4326),
   'https://example.org/fixture/3', 'RLS test fixture', now(), 0.9, 'confirmed');

insert into public.agent_runs (id, agent_name, trigger, model, max_steps, budget_usd)
values ('00000000-0000-0000-0000-00000000cccc', 'waste-hotspots', 'test', 'claude-opus-5-5', 3, 0.1);
insert into public.waste_hotspots
  (external_id, waste_type, geom, source_url, source_name, retrieved_at, confidence, status,
   agent_run_id, review_status)
values
  ('t-agent-pending', 'plastic', extensions.st_setsrid(extensions.st_makepoint(30.3, 44.3), 4326),
   'https://example.org/fixture/4', 'RLS agent fixture', now(), 0.3, 'unverified',
   '00000000-0000-0000-0000-00000000cccc', 'pending'),
  ('t-agent-rejected', 'plastic', extensions.st_setsrid(extensions.st_makepoint(30.4, 44.4), 4326),
   'https://example.org/fixture/5', 'RLS agent fixture', now(), 0.3, 'unverified',
   '00000000-0000-0000-0000-00000000cccc', 'rejected');

-- ---------------------------------------------------------------------------
-- Anonymous (public)
-- ---------------------------------------------------------------------------
set local role anon;

select is((select count(*)::int from public.waste_hotspots where source_name = 'RLS test fixture'),
  2, 'anon sees only corroborated/confirmed rows');
select is_empty($$select 1 from public.waste_hotspots where status = 'unverified' and agent_run_id is null$$,
  'anon sees no unverified rows that an agent did not write');
select is((select array_agg(external_id)::text from public.waste_hotspots where source_name = 'RLS agent fixture'),
  '{t-agent-pending}', 'anon sees unverified agent rows (labelled on the map) but never rejected ones');
select is((public.home_stats() ->> 'waste_hotspots')::int,
  (select count(*)::int from public.waste_hotspots where status <> 'unverified'),
  'home page counts verified rows only');
select throws_ok($$insert into public.waste_hotspots
    (waste_type, geom, source_url, source_name, retrieved_at, confidence)
  values ('other', extensions.st_setsrid(extensions.st_makepoint(0, 0), 4326),
          'https://example.org/x', 'x', now(), 0.5)$$,
  '42501', null, 'anon cannot insert');
select throws_ok($$update public.waste_hotspots set confidence = 1$$,
  '42501', null, 'anon cannot update');
select throws_ok($$select * from public.profiles$$, '42501', null, 'anon cannot read profiles');
select lives_ok($$select * from public.sources$$, 'anon can read the sources registry');

-- ---------------------------------------------------------------------------
-- Member
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

select is((select count(*)::int from public.waste_hotspots where source_name = 'RLS test fixture'),
  2, 'member sees only corroborated/confirmed rows');
select lives_ok($$update public.waste_hotspots set status = 'confirmed'
  where external_id = 't-unverified'$$, 'member update runs but matches no rows');
select is((select count(*)::int from public.profiles), 1, 'member sees only own profile');
select throws_ok($$update public.profiles set role = 'analyst'$$,
  '42501', null, 'member cannot promote themselves');
select throws_ok($$delete from public.waste_hotspots$$, '42501', null, 'member cannot delete');

reset role;
select is((select status::text from public.waste_hotspots where external_id = 't-unverified'),
  'unverified', 'member update had no effect');

-- ---------------------------------------------------------------------------
-- Analyst
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);

select ok(public.is_analyst(), 'is_analyst() is true for the analyst');
select is((select count(*)::int from public.waste_hotspots where source_name = 'RLS test fixture'),
  3, 'analyst sees all rows, including unverified');
select is((select count(*)::int from public.profiles
           where id in ('00000000-0000-0000-0000-00000000000a',
                        '00000000-0000-0000-0000-00000000000b')),
  2, 'analyst sees all profiles');
select lives_ok($$update public.waste_hotspots set status = 'corroborated'
  where external_id = 't-unverified'$$, 'analyst can approve an unverified row');
select throws_ok($$insert into public.waste_hotspots
    (waste_type, geom, source_url, source_name, retrieved_at, confidence)
  values ('other', extensions.st_setsrid(extensions.st_makepoint(0, 0), 4326),
          'https://example.org/x', 'x', now(), 0.5)$$,
  '42501', null, 'analyst cannot insert (service role only)');

-- ---------------------------------------------------------------------------
-- Effects, checked as postgres
-- ---------------------------------------------------------------------------
reset role;
select is((select status::text from public.waste_hotspots where external_id = 't-unverified'),
  'corroborated', 'analyst approval took effect');

select * from finish();
rollback;
