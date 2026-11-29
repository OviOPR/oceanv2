-- Spatial + vector extensions. Installed into the `extensions` schema (Supabase convention).
create extension if not exists postgis with schema extensions;
create extension if not exists vector with schema extensions;
