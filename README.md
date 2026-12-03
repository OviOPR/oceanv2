# Nereus — Ocean Intelligence Platform

_Nereus, the “old man of the sea” in Greek myth, was known for always telling the truth: here, every claim carries its source._

A public website combining an **Ocean Intelligence Map**, a **data-grounded assistant**, and a team of **autonomous AI agents**. Every data object carries `source_url`, `source_name`, `retrieved_at`, `confidence` and `status`; only `corroborated`/`confirmed` data is public.

See [`PLAN.md`](PLAN.md) for the phased build plan and [`CLAUDE.md`](CLAUDE.md) for stack and conventions.

## Structure

| Path              | Package         | What                                    |
| ----------------- | --------------- | --------------------------------------- |
| `apps/web`        | `@ocean/web`    | Next.js (App Router) + Tailwind website |
| `apps/agents`     | `@ocean/agents` | Node/TypeScript ingest + agent service  |
| `packages/shared` | `@ocean/shared` | Shared types and zod schemas            |

## Getting started

Requirements: Node 26 LTS, pnpm 9 (pinned in `package.json`; install corepack once with `npm install -g corepack`, then `corepack enable`, or prefix commands with `corepack`), and Docker (OrbStack or Docker Desktop) for the local database.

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

## Agents

`apps/agents/src/agents` contains a small agent framework and a team of agents built on Claude tool use (Messages API):

- **Framework** (`framework/run-agent.ts`): each agent has a name, system prompt, tools (zod-validated), model, effort, **max steps** and **budget (USD)**. Every model call and tool call is logged to `agent_runs` / `agent_steps` with tokens and cost. A run stops at its step or budget cap. Sub-agents run as child runs, and their cost counts against the parent's budget.
- **Orchestrator** delegates to **Discovery** (finds relevant items in a source), **Analysis** (classifies and extracts an event; coordinates come from Nominatim geocoding, never from the model), **Connection** (nearby protected areas via PostGIS) and **Explainer** (short summary with sources).
- **Safety:** all agent output is stored as `unverified` / `review_status = pending`. Single-source confidence is capped at 0.5. Agents can only write through their own narrow tools, and text from sources is treated as untrusted.
- **Review:** analysts see runs, steps, costs and the review queue at `/admin/agents`. Approve publishes an event (`confirmed`); reject hides it. Until then, unverified agent output is shown faded and labelled as possible noise, and is not counted in totals.

```bash
pnpm agents:run orchestrator "discover fixture"   # manual run on the test fixture feed
pnpm agents:run orchestrator "summaries"          # explain events that lack summaries
pnpm db:test-analyst                              # local analyst login for /admin (password in .env.local)
pnpm inngest:dev                                  # local Inngest dev server (http://localhost:8288)
```

**Schedules (Inngest):** hourly discovery over scheduled sources and daily summaries (06:00 UTC), plus an `agents/run.requested` event for on-demand runs. Because they spend API credit, cron runs do nothing unless `AGENT_SCHEDULES_ENABLED=true`. The fixture source is never scheduled. A full fixture run costs about $0.20 on Claude Opus 5.5.

### Waste & plastic hotspot agent

`pnpm waste:run --days 3` runs the pipeline in `apps/agents/src/waste`:

1. **Fetch** (official APIs only, no X/Twitter): GDELT news (no key; titles only, one request per 5 s), Mastodon hashtags (no key), Reddit (`REDDIT_CLIENT_ID/SECRET`) and YouTube (`YOUTUBE_API_KEY`). Sources without keys are skipped. Bluesky search needs a logged-in account and is not included yet.
2. **Filter and dedupe:** a multilingual keyword filter, then dedupe by URL and by text similarity (local embeddings, cosine ≥ 0.92), so syndicated copies are not counted as independent sources.
3. **Extract:** Claude (structured output, batches of 10) extracts waste type, size, place, date and language. It works in any language and treats the text as untrusted.
4. **Geocode:** Nominatim, at most 1 request per second, with fallbacks that only shorten the stated place. Reports outside the Black Sea and Mediterranean are dropped.
5. **Merge and score:** reports of the same waste type within **10 km and 7 days** merge into one hotspot. Confidence is computed by a fixed formula from independent sources, photo/video evidence and official publishers; a single source is capped at 0.5. **2+ independent sources → `corroborated`** (shown publicly). Otherwise the hotspot stays `unverified` until an analyst approves it. Each hotspot links to Sentinel-2 imagery in the Copernicus Browser (not analysed).

Runs are logged in `/admin/agents` (budget cap $1.50 per run). `pnpm waste:replay` replays the labelled fixture in `src/waste/__fixtures__/replay-3-days.json` through the real pipeline, and `pnpm waste:replay --cleanup` removes those rows.

### Maritime conflict monitor

`pnpm conflict:run --days 3` runs the pipeline in `apps/agents/src/conflict`. It covers vessel incidents (missile, drone, naval drone, mine, seizure, gunfire, explosion, spill):

1. **Fetch:** GDELT news (titles only). Shared with the waste agent: multilingual filter (vessel term **and** incident term), URL dedupe, and copy detection (embedding similarity confirmed by word overlap).
2. **Extract:** Claude (structured output) extracts incident type, vessel name/type/flag, cargo class and amount, spill (only if stated), weapon, date and place.
3. **Locate and merge:** places are geocoded with shortening-only fallbacks. Reports merge into one incident if they name the **same vessel**, or fall **within 30 km and 3 days**. A report naming a vessel without a usable place joins that vessel's incident.
4. **Verify:** **2+ independent credible publishers** (official bodies, news agencies, maritime press) are needed for `corroborated`. Social posts and unknown sites can add sources but never corroborate.
5. **Impact estimate (deterministic, `impact.ts`):** distance to the nearest protected area, protected areas, species and fishing effort within 25 km (PostGIS), a cargo hazard class, the spill volume **only if a source states it**, and a rule-based concern level. Current direction is reported as unavailable (no current data yet). It is always labelled **estimate**, with its method.
6. **Explain:** Claude writes the summary from those facts only. A guard rejects any number that isn't in the facts; after a retry it falls back to a fixed template.

**Map:** the conflict layer shows incident icons by type and a **timeline slider** ("up to date"). The details panel lists all sources and the impact estimate with an **Estimate** badge.

**Replay of a known past incident:**

```bash
pnpm conflict:run --replay apps/agents/src/conflict/__fixtures__/replay-ali-najafov-2023.json
pnpm conflict:run --remove-replay
```

This replays the tanker _Ali Najafov_ mine strike (Black Sea, October 2023). The real URLs come from Splash247 and Defense Express, and the text is a paraphrase of each article. Result: one corroborated incident at the Bystre mouth, with both sources, the 15 vs 16 October date discrepancy kept, and an impact estimate inside the Dunaiskyi Biosphere Reserve.

**Sources not used, and why:**

- **ACLED:** its licence forbids redistributing data through our own dashboard and any use in AI/LLM pipelines (including embeddings) without written consent. A commercial use needs a corporate licence.
- **UKMTO and NAVAREA III:** automated access was refused or unavailable, so their formats could not be verified.

**Scheduling:** `agents-news-pipelines` runs the waste and conflict pipelines every 6 hours when `AGENT_SCHEDULES_ENABLED=true`.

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

## Deployment

Staging and production on Vercel (web), Fly.io (agents) and Supabase cloud. See [`docs/DEPLOY.md`](docs/DEPLOY.md) for exact commands. Health checks: `/api/health` (web) and `/health` (agents).

## Security

See [`docs/SECURITY.md`](docs/SECURITY.md) for the checklist and its tests. `pnpm security:smoke` checks a running instance.

## Secrets

Put secrets in `.env.local` only — it is gitignored. `.env.example` lists every variable.
