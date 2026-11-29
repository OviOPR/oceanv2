-- Tests for the assistant's database functions. Labeled fixtures in an empty
-- test area (South Atlantic); everything rolls back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

insert into public.marine_protected_areas
  (external_id, name, geom, source_url, source_name, retrieved_at, confidence, status)
values ('asst-test-mpa', 'Assistant Test Reserve',
  extensions.st_multi(extensions.st_makeenvelope(-21, -41, -19, -39, 4326)),
  'https://example.org/asst-test', 'Assistant test fixture', now(), 0.9, 'confirmed');

insert into public.species_observations
  (external_id, scientific_name, geom, source_url, source_name, retrieved_at, confidence, status)
values
  ('asst-sp-1', 'Testus fixturus', extensions.st_setsrid(extensions.st_makepoint(-20, -40), 4326),
   'https://example.org/asst-sp', 'Assistant test fixture', now(), 0.8, 'confirmed'),
  ('asst-sp-2', 'Hiddenus unverifiedus', extensions.st_setsrid(extensions.st_makepoint(-20.2, -40.2), 4326),
   'https://example.org/asst-sp', 'Assistant test fixture', now(), 0.3, 'unverified');

-- Two chunks with the same (artificial) embedding; one unverified.
insert into public.document_chunks
  (document_title, chunk_index, content, embedding, source_url, source_name, retrieved_at, confidence, status)
select title, 0, 'fixture text', ('[' || array_to_string(array_fill(0.05::float8, array[384]), ',') || ']')::extensions.vector,
       url, 'Assistant test fixture', now(), 0.7, st::public.data_status
from (values ('Public doc', 'https://example.org/doc-public', 'confirmed'),
             ('Hidden doc', 'https://example.org/doc-hidden', 'unverified')) v(title, url, st);

set local role anon;

select is((select count(*)::int from public.find_protected_areas('Assistant Test')), 1,
  'find_protected_areas finds by partial name');
select is((select count(*)::int from public.find_protected_areas('%')), 0,
  'wildcards in the query are not treated as patterns');

select is(
  (public.area_summary((select id from public.find_protected_areas('Assistant Test')))->'species'->>'observations')::int,
  1, 'area_summary counts only species rows visible to anon');
select ok(
  (public.area_summary((select id from public.find_protected_areas('Assistant Test')))->'area') ?& array['source_url', 'source_name', 'confidence', 'status'],
  'area_summary carries the area provenance');

select ok(
  (public.area_summary((select id from public.find_protected_areas('Assistant Test')))->'species'->'sources'->0) ?& array['source_url', 'status', 'confidence'],
  'area_summary species sources carry status and confidence');

select is(
  public.get_map_feature('species', (select id from public.species_observations where external_id = 'asst-sp-1'))->'properties'->>'scientific_name',
  'Testus fixturus', 'get_map_feature returns a visible feature');
select ok(
  public.get_map_feature('species', (select id from public.species_observations where external_id = 'asst-sp-2')) is null,
  'get_map_feature hides unverified features from anon');
select throws_ok($$select public.get_map_feature('profiles', 1)$$, '22023', null, 'get_map_feature rejects unknown layers');

select is(
  (select count(*)::int from public.search_document_chunks(
     ('[' || array_to_string(array_fill(0.05::float8, array[384]), ',') || ']')::extensions.vector, 10, 0.5)
   where source_name = 'Assistant test fixture'),
  1, 'search_document_chunks returns only verified chunks to anon');

select throws_ok($$select * from public.check_rate_limit('k', 1, 60)$$, '42501', null,
  'anon cannot call the rate limiter');

reset role;
set local role service_role;
select is((select allowed from public.check_rate_limit('test:rl', 1, 3600)), true, 'first request is allowed');
select is((select allowed from public.check_rate_limit('test:rl', 1, 3600)), false, 'request over the limit is refused');

select * from finish();
rollback;
