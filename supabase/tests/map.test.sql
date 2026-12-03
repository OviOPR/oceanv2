-- Tests for map_features() and overlap_pressure_protection().
-- Fixtures are labeled and placed in an empty test area (South Atlantic, near
-- 20°W 40°S) so real ingested data never interferes. Everything rolls back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000c1', 'map-analyst@test.local');
update public.profiles set role = 'analyst' where id = '00000000-0000-0000-0000-0000000000c1';

insert into public.marine_protected_areas
  (external_id, name, geom, source_url, source_name, retrieved_at, confidence, status)
values ('map-test-mpa', 'Map test MPA',
  extensions.st_multi(extensions.st_makeenvelope(-21, -41, -19, -39, 4326)),
  'https://example.org/map-test', 'Map test fixture', now(), 0.9, 'confirmed');

insert into public.pressure_events
  (external_id, type, severity, geom, source_url, source_name, retrieved_at, confidence, status)
values
  ('map-test-verified', 'test', 'low', extensions.st_setsrid(extensions.st_makepoint(-20, -40), 4326),
   'https://example.org/map-test/1', 'Map test fixture', now(), 0.8, 'corroborated'),
  ('map-test-unverified', 'test', 'low', extensions.st_setsrid(extensions.st_makepoint(-20.5, -40.5), 4326),
   'https://example.org/map-test/2', 'Map test fixture', now(), 0.3, 'unverified'),
  ('map-test-outside', 'test', 'low', extensions.st_setsrid(extensions.st_makepoint(-25, -40), 4326),
   'https://example.org/map-test/3', 'Map test fixture', now(), 0.8, 'confirmed');

insert into public.fishing_activity
  (external_id, intensity, geom, source_url, source_name, retrieved_at, confidence, status)
values
  ('map-test-fish-in', 12.5, extensions.st_setsrid(extensions.st_makepoint(-20.2, -40.2), 4326),
   'https://example.org/map-test/4', 'Map test fixture', now(), 0.8, 'confirmed'),
  ('map-test-fish-out', 99, extensions.st_setsrid(extensions.st_makepoint(-25, -40), 4326),
   'https://example.org/map-test/5', 'Map test fixture', now(), 0.8, 'confirmed');
select public.refresh_mpa_fishing();

-- ---------------------------------------------------------------- anon
set local role anon;

select is(
  jsonb_array_length(public.map_features('pressure', -30, -45, -10, -35)->'features'),
  2, 'anon map_features returns only corroborated/confirmed rows');

select ok(
  (public.map_features('pressure', -30, -45, -10, -35)->'features'->0->'properties') ?& array[
    'source_url', 'source_name', 'retrieved_at', 'confidence', 'status'],
  'features carry provenance properties');

select ok(
  not ((public.map_features('pressure', -30, -45, -10, -35)->'features'->0->'properties') ? 'geom'),
  'geometry is not duplicated into properties');

select is(
  (public.map_features('pressure', -30, -45, -10, -35, 1)->>'truncated')::boolean,
  true, 'truncated is true when the limit cuts results');

select ok(
  public.map_features('protected_areas', -30, -45, -10, -35)->'features'->0->'geometry'->>'type'
    in ('Polygon', 'MultiPolygon'),
  'polygons are returned as GeoJSON polygon geometry');

select throws_ok($$select public.map_features('profiles', -30, -45, -10, -35)$$,
  '22023', null, 'unknown layer is rejected (no arbitrary table access)');
select throws_ok($$select public.map_features('pressure', 10, 0, 5, 1)$$,
  '22023', null, 'inverted bbox is rejected');
select throws_ok($$select public.map_features('pressure', -30, -45, -10, -35, 50000)$$,
  '22023', null, 'oversized limit is rejected');

select is(
  jsonb_array_length(public.overlap_pressure_protection(-30, -45, -10, -35)->'features'),
  1, 'anon sees the overlapping protected area');
select is(
  (public.overlap_pressure_protection(-30, -45, -10, -35)->'features'->0->'properties'->>'pressure_events')::int,
  1, 'anon overlap counts only verified pressure inside the polygon');
select is(
  (public.overlap_pressure_protection(-30, -45, -10, -35)->'features'->0->'properties'->>'fishing_hours')::numeric,
  12.5, 'overlap fishing hours come from the ingest-time totals, inside the polygon only');
select throws_ok($$select public.refresh_mpa_fishing()$$, '42501', null,
  'anon cannot rebuild the fishing totals');

-- ---------------------------------------------------------------- analyst
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);

select is(
  jsonb_array_length(public.map_features('pressure', -30, -45, -10, -35)->'features'),
  3, 'analyst map_features includes unverified rows');
select is(
  (public.overlap_pressure_protection(-30, -45, -10, -35)->'features'->0->'properties'->>'pressure_events')::int,
  2, 'analyst overlap counts unverified pressure too');

select * from finish();
rollback;
