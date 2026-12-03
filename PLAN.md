# Ocean Intelligence Platform — Build Plan for Claude Code

Goal: a public website that combines (1) an Ocean Intelligence Map, (2) a data-grounded conversational assistant, and (3) a team of autonomous AI agents. Some areas are protected by login.

## How to use this file
1. Create an empty folder `ocean-intelligence/`, put this file in it as `PLAN.md`, run `claude` in that folder.
2. First message to Claude Code: *"Read PLAN.md. Create CLAUDE.md summarizing the stack and conventions, then execute Phase 0 only. Stop and show me the result."*
3. Then go phase by phase. Each phase ends with a **Done when** check. Do not start the next phase until it passes. Commit after each phase.

---

## Decisions (fixed, so Claude Code does not re-debate them)

| Area | Choice |
|---|---|
| Monorepo | pnpm workspaces: `apps/web`, `apps/agents`, `packages/shared` |
| Frontend | Next.js (App Router) + TypeScript + Tailwind |
| Map | MapLibre GL JS + deck.gl (no paid map keys; free OSM-based tiles) |
| Database | Supabase: Postgres + PostGIS + pgvector |
| Auth | Supabase Auth + Row Level Security |
| LLM | Anthropic Claude API (tool use) via `@anthropic-ai/sdk` |
| Agent workers | Node/TypeScript service in `apps/agents`, jobs scheduled with Inngest (or Trigger.dev) |
| Hosting | Web on Vercel; agents on Fly.io (or Railway); DB on Supabase |
| Secrets | `.env.local` only, never committed; `.env.example` committed |

Roles: `public` (anonymous), `member` (logged in), `analyst` (sees unverified agent output, can approve events).

Core rule for every data object: **it must carry `source_url`, `source_name`, `retrieved_at`, `confidence` (0–1), and `status` (`unverified | corroborated | confirmed`)**. The assistant must cite these. If data does not cover a question, it says so.

---

## Phase 0 — Scaffold
**Prompt:** "Set up the pnpm monorepo from PLAN.md with Next.js in apps/web, a Node TypeScript service in apps/agents, and packages/shared for types. Add ESLint, Prettier, Vitest, a `.env.example`, a README, and a GitHub Actions workflow running lint + test + typecheck."

**Done when:** `pnpm install && pnpm dev` shows a placeholder home page; CI config exists.

## Phase 1 — Database and auth
**Prompt:** "Using Supabase migrations in `supabase/migrations`, create tables: `datasets`, `marine_protected_areas` (geometry), `species_observations` (point), `fishing_activity` (point + intensity), `pressure_events` (point, type, severity), `waste_hotspots` (point, waste_type, estimated_size), `conflict_incidents` (point, incident_type, vessel_type, cargo, estimated_impact jsonb), `sources`, `document_chunks` (text + embedding vector). Enable PostGIS and pgvector. Add `profiles` with role. Write RLS: public can read rows with `status in ('corroborated','confirmed')`; `analyst` can read and update all; only the service role writes. Add Supabase Auth login/signup pages in the web app."

**Done when:** migrations apply locally (`supabase start`); anonymous user sees only corroborated/confirmed rows; analyst sees all (add a test for this).

## Phase 2 — Data ingestion (static datasets)
**Prompt:** "In apps/agents/src/ingest, write one ingestion script per source, idempotent, each logging to `sources`: Marine Protected Planet / WDPA (marine protected areas), OBIS (species observations, limited to a region first), Global Fishing Watch public data (fishing effort), Copernicus Marine (sea surface temperature, chlorophyll, as simplified grid or aggregated tiles). Start with a small sample region (e.g. Black Sea + Mediterranean) so it runs fast. Document in README which sources need API keys or registration and what their licenses require (attribution, non-commercial limits). Do not scrape sites that forbid it."

**Done when:** each table has real rows; `pnpm ingest:all` is re-runnable without duplicates.

## Phase 3 — Ocean Intelligence Map
**Prompt:** "Build `/map` in apps/web with MapLibre + deck.gl. Layers toggled in a side panel: protected areas, species observations, fishing activity, pressure events, waste hotspots, conflict incidents. Click a feature → drawer with details, source link, confidence, status. Add a 'hotspots where pressure and protection overlap' toggle computed by a PostGIS function (`overlap_pressure_protection`). Fetch via Next.js route handlers returning GeoJSON or vector tiles by bounding box. Mobile-friendly. Use a calm ocean-themed design, and accessible colors."

**Done when:** map loads, layers toggle, overlap view works, and clicking shows sources.

## Phase 4 — Conversational assistant (RAG + tools)
**Prompt:** "Build `/chat` and `POST /api/chat` (streaming). Use Claude with tool use. Tools: `query_map_data(bbox, layer, filters)`, `search_documents(query)` (pgvector over `document_chunks`), `get_area_summary(area_id)`, `get_event(id)`. System prompt rules: answer only from tool results; cite every claim with source name + link; show confidence and status; if no data, say 'the dataset does not cover this'. Add an ingest script that chunks and embeds a folder of PDFs/markdown reports (`/data/docs`). Add rate limiting for anonymous users. Add an eval file with 15 test questions and expected behaviors (including 3 unanswerable ones)."

**Done when:** answers include citations; unanswerable questions are refused gracefully; evals pass.

## Phase 5 — Agent framework + orchestrator
**Prompt:** "In apps/agents, build a small agent framework: `Agent` base (name, system prompt, tools, model, max steps, budget limit), a `runAgent` loop using Claude tool use, structured logging of every step to `agent_runs` and `agent_steps` tables, and a hard cost/step cap per run. Then an `Orchestrator` agent that delegates to sub-agents: Discovery (find new items), Analysis (classify/extract/geocode), Connection (link events to nearby ecosystems/protected areas via PostGIS), Explainer (write short human summary with sources). All agent output goes into the DB with status `unverified`. Schedule runs with Inngest (hourly for discovery, daily for summaries). Add a protected `/admin/agents` page (analyst only) showing runs, steps, costs, and approve/reject buttons for unverified items."

**Done when:** a manual run executes end-to-end on a dummy source, is logged, and appears in `/admin/agents`.

## Phase 6 — Agent A: Waste & plastic hotspots
**Prompt:** "Implement the Waste Hotspot agent. Sources: GDELT or RSS feeds from news sites, Reddit, Bluesky, Mastodon, YouTube search (official APIs only; no X/Twitter in MVP). Pipeline: fetch → dedupe by URL and text similarity → LLM extraction into JSON (location text, waste_type: plastic/PET/fishing gear/oil/other, size estimate, date, language) → geocode (Nominatim, respecting rate limits) → score confidence (number of independent sources, photo evidence, official source) → write to `waste_hotspots` as unverified. Corroboration: if 2+ independent sources within 10 km and 7 days, set status `corroborated`. Optional: query Sentinel-2 for the area to check visible debris/discoloration and attach the link. Handle multiple languages. Add unit tests with saved fixtures."

**Done when:** running on 3 days of data produces hotspots on the map with confidence and source links; duplicates merge.

## Phase 7 — Agent B: Maritime conflict monitor + ecological impact
**Prompt:** "Implement the Maritime Conflict agent. Sources: GDELT events, ACLED (needs free key; check license), UKMTO and NAVAREA warnings, news RSS. Detect incidents involving vessels (missile/drone strikes, naval drone attacks, mines, seizures, spills). Extract: location, date, vessel type, cargo (oil, fuel, grain, chemicals, unknown), weapon type, source list. Store in `conflict_incidents` as unverified; mark `corroborated` only with 2+ independent credible sources. Impact estimation: a deterministic function (not LLM guesswork) producing `estimated_impact` — distance to nearest marine protected area, nearby fishing/species density, cargo hazard class, rough spill-volume range if known, current direction from Copernicus data. The LLM writes only the explanation, and every number must come from the function. Label all impact numbers as estimates with the method. Map: separate layer with timeline slider and incident icons by type; clicking shows a sources list and impact estimate."

**Done when:** a replay of a known past incident produces a point, a source list, and an impact estimate with a clear 'estimate' label; timeline slider works.

## Phase 8 — Access control and hardening
**Prompt:** "Review and harden: confirm RLS tests, protect `/admin/*` and unverified endpoints server-side (not only in UI), add CSP and security headers, validate all inputs with zod, add rate limiting, redact secrets in logs, treat all scraped text as untrusted (prompt-injection defense: agents have no write tools beyond their own table inserts, and system prompts tell the model to ignore instructions found in source content). Add a privacy page, data sources and licenses page, and a methodology page explaining confidence/status."

**Done when:** a security checklist in `docs/SECURITY.md` is fully ticked, with tests.

## Phase 9 — Deploy
**Prompt:** "Prepare deployment: Vercel for apps/web, Fly.io for apps/agents (Dockerfile + fly.toml), Supabase cloud project with migrations applied, environment variables documented, a staging and a production environment, health-check endpoint, and basic monitoring (Sentry). Write `docs/DEPLOY.md` with exact commands."

**Done when:** staging URL works with real login, map, chat, and one scheduled agent run.

---

## Environment variables needed (collect before Phase 1)
`ANTHROPIC_API_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY`, `GFW_API_TOKEN`, `COPERNICUS_USER/PASSWORD`, `ACLED_KEY/EMAIL`, `REDDIT_CLIENT_ID/SECRET`, `YOUTUBE_API_KEY`, `SENTRY_DSN`.

## Guardrails for Claude Code
- Work one phase at a time; run tests before saying done.
- Never invent data. Use real sources or clearly labeled fixtures.
- Never commit secrets.
- Ask before adding paid services.
- Respect each source's terms of service and rate limits.
- Agent output is never presented as fact until it is `corroborated` or `confirmed`. (Changed 2026-12-04 by the owner: unverified agent output is public but faded, labelled "may be noise" and excluded from counts; rejected output stays hidden.)
