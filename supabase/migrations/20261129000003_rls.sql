-- Row Level Security.
--   anon / member : read rows with status corroborated or confirmed
--   analyst       : read all rows, update all rows
--   service_role  : the only writer (bypasses RLS)

-- ---------------------------------------------------------------------------
-- Data tables
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'datasets', 'marine_protected_areas', 'species_observations', 'fishing_activity',
    'pressure_events', 'waste_hotspots', 'conflict_incidents', 'document_chunks'
  ] loop
    execute format('alter table public.%I enable row level security', t);

    -- Defence in depth: clients may never insert/delete, anon may never update.
    execute format('revoke insert, delete, truncate on public.%I from anon, authenticated', t);
    execute format('revoke update on public.%I from anon', t);

    execute format($p$
      create policy "public reads verified rows" on public.%I
        for select to anon, authenticated
        using (status in ('corroborated', 'confirmed'))
    $p$, t);

    execute format($p$
      create policy "analysts read all rows" on public.%I
        for select to authenticated
        using ((select public.is_analyst()))
    $p$, t);

    execute format($p$
      create policy "analysts update rows" on public.%I
        for update to authenticated
        using ((select public.is_analyst()))
        with check ((select public.is_analyst()))
    $p$, t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Profiles: users read their own; analysts read all. Nobody but the service
-- role writes, so a user can never promote themselves to analyst.
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
revoke insert, update, delete, truncate on public.profiles from anon, authenticated;
revoke select on public.profiles from anon;

create policy "users read own profile" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

create policy "analysts read all profiles" on public.profiles
  for select to authenticated
  using ((select public.is_analyst()));

-- ---------------------------------------------------------------------------
-- Sources: public registry (names, licenses, attribution); read-only.
-- ---------------------------------------------------------------------------
alter table public.sources enable row level security;
revoke insert, update, delete, truncate on public.sources from anon, authenticated;

create policy "anyone reads sources" on public.sources
  for select to anon, authenticated
  using (true);
