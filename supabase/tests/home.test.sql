-- Tests for home_stats(): anonymous visitors only count public rows.
-- Fixtures are labeled; everything rolls back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

create temp table before_stats as
select (public.home_stats() ->> 'species_observations')::int as anon_species
from (select set_config('role', 'anon', true)) r;
reset role;

insert into public.species_observations
  (external_id, scientific_name, geom, source_url, source_name, retrieved_at, confidence, status)
values
  ('home-test-public', 'Testus publicus', extensions.st_setsrid(extensions.st_makepoint(-20, -40), 4326),
   'https://example.org/home-test/1', 'Home test fixture', now(), 0.9, 'confirmed'),
  ('home-test-hidden', 'Testus hiddenus', extensions.st_setsrid(extensions.st_makepoint(-20, -40), 4326),
   'https://example.org/home-test/2', 'Home test fixture', now(), 0.3, 'unverified');

grant select on before_stats to anon;
set local role anon;

select is(
  (public.home_stats() ->> 'species_observations')::int,
  (select anon_species + 1 from before_stats),
  'anon counts the confirmed fixture but not the unverified one'
);

select ok(
  not exists (
    select 1 from jsonb_array_elements(public.home_stats() -> 'top_species') e
    where e ->> 'scientific_name' = 'Testus hiddenus'
  ),
  'unverified species never appear in top_species'
);

select ok(
  jsonb_array_length(public.home_stats() -> 'top_species') <= 5,
  'top_species is capped at 5'
);

select * from finish();
rollback;
