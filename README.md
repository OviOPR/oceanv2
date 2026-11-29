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

Requirements: Node ≥ 20.8 and pnpm 9 (pinned in `package.json`; `corepack enable` installs it, or prefix commands with `corepack`).

```bash
pnpm install
cp .env.example .env.local   # fill in as phases require
pnpm dev
```

- Web: http://localhost:3000
- Agents health: http://localhost:8787/health

## Scripts

| Command          | Does                       |
| ---------------- | -------------------------- |
| `pnpm dev`       | Web + agents in watch mode |
| `pnpm lint`      | ESLint across the repo     |
| `pnpm typecheck` | `tsc` in every package     |
| `pnpm test`      | Vitest across all packages |
| `pnpm format`    | Prettier write             |

CI (`.github/workflows/ci.yml`) runs lint, format check, typecheck and tests on every push and PR.

## Secrets

Put secrets in `.env.local` only — it is gitignored. `.env.example` lists every variable.
