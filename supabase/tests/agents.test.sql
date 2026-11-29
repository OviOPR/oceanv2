-- Agent logs and the analyst review workflow. Fixtures roll back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000d1', 'agents-member@test.local'),
  ('00000000-0000-0000-0000-0000000000d2', 'agents-analyst@test.local');
update public.profiles set role = 'analyst' where id = '00000000-0000-0000-0000-0000000000d2';

insert into public.agent_runs (id, agent_name, trigger, model, max_steps, budget_usd)
values ('00000000-0000-0000-0000-00000000aaaa', 'test-agent', 'test', 'claude-opus-5-5', 3, 0.1);

insert into public.pressure_events
  (external_id, type, severity, geom, source_url, source_name, retrieved_at, confidence, status, review_status, agent_run_id)
values
  ('agents-test-1', 'test', 'low', extensions.st_setsrid(extensions.st_makepoint(-20, -40), 4326),
   'https://example.org/agents-test/1', 'Agents test fixture', now(), 0.3, 'unverified', 'pending', '00000000-0000-0000-0000-00000000aaaa'),
  ('agents-test-2', 'test', 'low', extensions.st_setsrid(extensions.st_makepoint(-20, -40), 4326),
   'https://example.org/agents-test/2', 'Agents test fixture', now(), 0.3, 'unverified', 'pending', '00000000-0000-0000-0000-00000000aaaa'),
  ('agents-test-human', 'test', 'low', extensions.st_setsrid(extensions.st_makepoint(-20, -40), 4326),
   'https://example.org/agents-test/3', 'Agents test fixture', now(), 0.3, 'unverified', null, null);

-- anon
set local role anon;
select throws_ok($$select * from public.agent_runs$$, '42501', null, 'anon cannot read agent runs');
select throws_ok($$select public.review_agent_event('pressure', 1, 'approved')$$, '42501', null, 'anon cannot review');

-- member
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
select is((select count(*)::int from public.agent_runs), 0, 'members see no agent runs');
select throws_ok($$select public.review_agent_event('pressure', 1, 'approved')$$, '42501', null, 'members cannot review');

-- analyst
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d2","role":"authenticated"}', true);
select ok((select count(*) from public.agent_runs where agent_name = 'test-agent') = 1, 'analysts see agent runs');

select is(public.review_agent_event('pressure', (select id from public.pressure_events where external_id = 'agents-test-1'), 'approved')->>'updated',
  '1', 'analyst approves an agent event');
select is(public.review_agent_event('pressure', (select id from public.pressure_events where external_id = 'agents-test-2'), 'rejected')->>'updated',
  '1', 'analyst rejects an agent event');
select is(public.review_agent_event('pressure', (select id from public.pressure_events where external_id = 'agents-test-human'), 'approved')->>'updated',
  '0', 'review only touches agent-created rows');
select throws_ok($$select public.review_agent_event('pressure', 1, 'pending')$$, '22023', null, 'pending is not a review decision');

reset role;
select results_eq(
  $$select status::text, review_status::text, reviewed_by::text from public.pressure_events
    where external_id in ('agents-test-1', 'agents-test-2') order by external_id$$,
  $$values ('confirmed', 'approved', '00000000-0000-0000-0000-0000000000d2'),
           ('unverified', 'rejected', '00000000-0000-0000-0000-0000000000d2')$$,
  'approve publishes (confirmed); reject stays unverified; reviewer recorded');

set local role anon;
select is((select count(*)::int from public.pressure_events where source_name = 'Agents test fixture'), 1,
  'after review, the public sees only the approved event');

select * from finish();
rollback;
