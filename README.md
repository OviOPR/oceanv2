# Ocean Intelligence Platform

A public website combining an **Ocean Intelligence Map**, a **data-grounded assistant**, and a team of **autonomous AI agents**. Every data object carries `source_url`, `source_name`, `retrieved_at`, `confidence` and `status`; only `corroborated`/`confirmed` data is public.

See [`PLAN.md`](PLAN.md) for the phased build plan and [`CLAUDE.md`](CLAUDE.md) for stack and conventions.

## Structure

| Path              | Package         | What                                    |
| ----------------- | --------------- | --------------------------------------- |
| `apps/web`        | `@ocean/web`    | Next.js (App Router) + Tailwind website |
| `apps/agents`     | `@ocean/agents` | Node/TypeScript ingest + agent service  |
| `packages/shared` | `@ocean/shared` | Shared types and zod schemas            |

## Getting started

Requirements: Node ≥ 20.8, pnpm 9 (pinned in `package.json`; `corepack enable` installs it, or prefix commands with `corepack`), and Docker (OrbStack or Docker Desktop) for the local database.

```bash
pnpm install
pnpm db:start     # local Supabase in Docker: Postgres + PostGIS + pgvector + Auth
pnpm db:env       # writes the local Supabase URL/keys into .env.local
pnpm dev
```

- Web: http://localhost:3000 (log in / sign up in the header)
- Agents health: http://localhost:8787/health
- Supabase Studio (local DB admin): http://localhost:54323

## Local database

| Command                          | Does                                          |
| -------------------------------- | --------------------------------------------- |
| `pnpm db:start` / `pnpm db:stop` | Start / stop local Supabase                   |
| `pnpm db:reset`                  | Recreate the DB from `supabase/migrations`    |
| `pnpm db:test`                   | Run the RLS tests in `supabase/tests` (pgTAP) |
| `pnpm db:env`                    | Copy local URL/keys into `.env.local`         |

Realtime, Storage, Edge Functions and Analytics are disabled in `supabase/config.jsonc` to save RAM.

**Roles.** Anonymous visitors and `member`s see only `corroborated`/`confirmed` rows. `analyst`s see and can update everything. Only the service role inserts or deletes. New accounts are `member`; to make someone an analyst, run this in Studio's SQL editor:

```sql
update public.profiles set role = 'analyst'
where id = (select id from auth.users where email = 'you@example.org');
```

## Map

`/map` shows MapLibre + deck.gl layers over free OpenFreeMap (OpenStreetMap) tiles: protected areas, species observations, fishing activity, pressure events, waste hotspots and conflict incidents, plus a **pressure × protection hotspots** view. Click any feature for its details, source link, confidence and status.

Data comes from `GET /api/map/:layer?bbox=minLon,minLat,maxLon,maxLat` and `GET /api/map/overlap?bbox=…` (GeoJSON). Both call SECURITY INVOKER Postgres functions (`map_features`, `overlap_pressure_protection`), so row-level security decides what each visitor sees. Anonymous visitors get only verified data; analysts also get unverified rows.

## Assistant

`/chat` streams answers from `POST /api/chat`. Claude (Opus 5.5) uses tools that read only our data, with the visitor's own row-level security:

| Tool                                        | Reads                                                                                       |
| ------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `query_map_data`                            | One map layer in a region/bbox, with optional filters → counts, breakdown, example features |
| `search_documents`                          | Semantic search over `document_chunks` (report library)                                     |
| `find_protected_areas` → `get_area_summary` | A protected area and what is observed inside it                                             |
| `get_event`                                 | One feature by layer and id                                                                 |

The system prompt requires a citation (source name + link), status and confidence for every claim, and the reply "The dataset does not cover this." when the data has no answer. Text inside tool results is treated as untrusted data. Server-side model fallbacks are enabled for safety declines.

- **Key:** set `ANTHROPIC_API_KEY` in `.env.local` (paid per use).
- **Rate limits:** guests get 10 questions per hour per IP (IPs are stored only as salted hashes), signed-in users 60. Tune with `CHAT_RATE_LIMIT_ANON` and `CHAT_RATE_LIMIT_MEMBER`.
- **Reports:** add PDFs/Markdown to `data/docs` with provenance in `data/docs/sources.json`, then `pnpm ingest:docs`. Embeddings are computed locally (`multilingual-e5-small`, free, no key; first run downloads ~120 MB).
- **Evals:** `pnpm --filter @ocean/web evals` runs the 15 cases in `apps/web/evals/chat.evals.json` (3 unanswerable) and grades citations, refusals and tool use. Each full run costs real API tokens; it prints the approximate cost.

## Data ingestion

Scripts live in `apps/agents/src/ingest`. Each source is idempotent (upsert on `source_name` + `external_id`) and logs its last run to `public.sources`.

```bash
pnpm ingest:all          # all sources; ones missing keys are skipped, not failed
pnpm ingest wdpa obis    # selected sources
INGEST_REGIONS=black_sea pnpm ingest:all   # limit regions (black_sea, mediterranean)
```

| Source                                                                                                                                                                         | Table                                                                | Key / registration                                                                                                           | Licence (summary — check before public launch)                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| [WDPA / Protected Planet](https://www.protectedplanet.net/) via UNEP-WCMC's public map service                                                                                 | `marine_protected_areas`                                             | None                                                                                                                         | WDPA Terms of Use: **non-commercial** use without permission; no redistribution of raw data; attribution required. |
| [OBIS](https://obis.org/)                                                                                                                                                      | `species_observations` (sample: 5,000 records per region since 2015) | None                                                                                                                         | Per dataset (CC0 / CC BY / **CC BY-NC**); each dataset's licence and citation is stored in `datasets`.             |
| [Global Fishing Watch](https://globalfishingwatch.org/our-apis/) 4Wings API                                                                                                    | `fishing_activity` (0.1° cells, last full year, per gear type)       | Free token → `GFW_API_TOKEN`                                                                                                 | **CC BY-NC 4.0** (non-commercial). Show "Powered by Global Fishing Watch".                                         |
| [Copernicus Marine](https://marine.copernicus.eu/) — OSTIA SST ([doi](https://doi.org/10.48670/moi-00168)), GlobColour chlorophyll ([doi](https://doi.org/10.48670/moi-00281)) | `ocean_conditions` (0.25° monthly means)                             | Free account → `COPERNICUS_USER`, `COPERNICUS_PASSWORD`; plus `pnpm --filter @ocean/agents setup:copernicus` (Python ≥ 3.10) | Free, any use incl. commercial; credit "Generated using E.U. Copernicus Marine Service Information" + DOIs.        |

Because WDPA, GFW and some OBIS datasets are non-commercial, **the public site must stay non-commercial** unless permissions are obtained. Attribution for every source is stored in `sources.attribution` and `datasets.attribution` for the Phase 8 licences page.

Reference datasets from these publishers are stored with `status = 'confirmed'` (confidence 0.8–0.95 by source). Agent output (Phase 5+) is always `unverified` until reviewed.

## Scripts

| Command          | Does                       |
| ---------------- | -------------------------- |
| `pnpm dev`       | Web + agents in watch mode |
| `pnpm lint`      | ESLint across the repo     |
| `pnpm typecheck` | `tsc` in every package     |
| `pnpm test`      | Vitest across all packages |
| `pnpm format`    | Prettier write             |

CI (`.github/workflows/ci.yml`) runs lint, format check, typecheck and tests on every push and PR, plus a job that starts local Supabase, applies the migrations and runs the RLS tests.

## Secrets

Put secrets in `.env.local` only — it is gitignored. `.env.example` lists every variable.
