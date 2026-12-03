-- Official beach-litter surveys (EMODnet Chemistry, EU-MSFD monitoring) are
-- stored as confirmed waste hotspots with their own type. Agent reports keep
-- the original types (waste_reports is unchanged) and are never merged into
-- these rows: nearby_waste_hotspots() only matches agent-made hotspots.
alter table public.waste_hotspots
  drop constraint waste_hotspots_waste_type_check,
  add constraint waste_hotspots_waste_type_check
    check (waste_type in ('plastic', 'pet', 'fishing_gear', 'oil', 'other', 'beach_litter'));
