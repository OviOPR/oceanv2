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
