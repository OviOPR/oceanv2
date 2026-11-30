# Security checklist

Every item is enforced in code **and** covered by an automated test. Run all checks with:

```bash
pnpm test              # unit tests (incl. headers, redaction, agent invariants, secret scan)
pnpm db:test           # pgTAP: RLS and database functions (local Supabase)
pnpm security:smoke    # black-box checks against the running app (pnpm dev) and local Supabase
```

## Access control

- [x] **Row Level Security on every table.** Anonymous visitors and members read only `corroborated` / `confirmed` rows. Analysts read and update everything. Only the service role inserts or deletes. Users cannot change their own role.
      _Tests:_ `supabase/tests/rls.test.sql` (29 checks, including "every public table has RLS enabled"), `map.test.sql`, `assistant.test.sql`, `agents.test.sql`, `conflict.test.sql`.
- [x] **Internal tables are invisible to the public API key:** `agent_runs`, `agent_steps`, `agent_items`, `waste_reports`, `incident_reports`, `rate_limits`, `profiles`.
      _Tests:_ `pnpm security:smoke` ("anon key cannot read …"), `agents.test.sql`, `assistant.test.sql`.
- [x] **`/admin/*` is protected server-side, not only in the UI.** Middleware redirects anonymous visitors, the `/admin` layout returns 404 to non-analysts, and RLS restricts the data. The review action re-checks the role in the server action and in `review_agent_event()`.
      _Tests:_ `pnpm security:smoke` ("/admin requires sign-in"), `agents.test.sql` (members cannot review; review touches only agent rows).
- [x] **No endpoint exposes unverified data publicly.** The map and chat APIs call `SECURITY INVOKER` functions with the visitor's own session, so RLS applies to every query.
      _Tests:_ `map.test.sql`, `assistant.test.sql`, `pnpm security:smoke` ("public map data is verified only").

## Browser and HTTP

- [x] **Content-Security-Policy with a per-request nonce:** no `unsafe-inline` scripts in production, `frame-ancestors 'none'`, `object-src 'none'`, `form-action 'self'`, and the basemap tile host as the only external origin.
      _Tests:_ `apps/web/src/lib/security/headers.test.ts`, `pnpm security:smoke` (headers present, nonce fresh per request).
- [x] **Security headers:** `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and HSTS in production.
      _Tests:_ `headers.test.ts`, `pnpm security:smoke`.
- [x] **CSRF:** cross-site POST/PUT/PATCH/DELETE requests are refused in middleware (`Sec-Fetch-Site` / `Origin`). Server actions also use Next.js's built-in origin check.
      _Tests:_ `headers.test.ts`, `pnpm security:smoke` ("cross-site POST refused").
- [x] **Safe rendering of AI and source text:** the chat uses a Markdown subset rendered as React elements (no raw HTML), and only `http(s)` links are allowed.
      _Tests:_ `apps/web/src/lib/chat/markdown.test.ts` (rejects `javascript:` URLs).

## Input validation and abuse

- [x] **All inputs validated with zod:** map API (layer, bbox, limit), chat body (≤ 20 messages, ≤ 4,000 characters each, body ≤ 100 KB), login/signup, the email-confirmation route, the admin review action, the run detail id, agent tool inputs, Inngest events, and the ingest manifests. The database functions validate again (`22023` on a bad layer, bbox or limit).
      _Tests:_ `packages/shared/src/map.test.ts`, `apps/web/src/lib/chat/tools.test.ts`, `lib/auth/schema.test.ts`, `apps/agents/src/agents/framework/run-agent.test.ts`, `map.test.sql`, `pnpm security:smoke` (400 / 413).
- [x] **Rate limiting** (database-backed, works across serverless instances, callable only by the service role, IPs stored as salted hashes, deleted within a day):

  | Area          | Limit                    |
  | ------------- | ------------------------ |
  | Chat, guests  | 10 per hour per IP       |
  | Chat, members | 60 per hour per user     |
  | Map API       | 300 per minute per IP    |
  | Login         | 10 per 15 minutes per IP |
  | Signup        | 5 per hour per IP        |

  Chat and authentication **fail closed** when the limiter is unavailable.
  _Tests:_ `assistant.test.sql` (limiter enforces the limit; anon cannot call it), `pnpm security:smoke` ("anon key cannot call the rate limiter").

- [x] **Cost caps on AI:** per-run step and USD budgets for agents and pipelines, including sub-agents.
      _Tests:_ `run-agent.test.ts` (step limit, budget limit, sub-agent budget).

## Secrets

- [x] **Secrets only in `.env.local`** (gitignored); `.env.example` lists every variable. The service-role client is in a `server-only` module, and no secret is sent to the browser.
      _Tests:_ `packages/shared/src/repo-secrets.test.ts` (no keys, JWTs or private keys in tracked files; `.env.local` not tracked).
- [x] **Secrets redacted in logs:** server error logs, `agent_steps` inputs and outputs, `agent_runs.error`, ingest run messages and CLI errors all pass through `redact()` (API keys, JWTs, bearer tokens, credentials in URLs, secret query parameters, secret-looking fields).
      _Tests:_ `packages/shared/src/redact.test.ts`.

## AI and agents (prompt injection)

- [x] **Scraped and fetched text is untrusted.** Every agent, extraction and assistant prompt tells the model to ignore instructions inside source content. Source text is passed as data fields (`untrusted_content`, `untrusted_text`).
      _Tests:_ `apps/agents/src/agents/security.test.ts`. The Phase 5 end-to-end run included an injected instruction, and it was ignored.
- [x] **Agents have no write tools beyond their own table inserts.** The LLM-callable tools are a fixed, reviewed list (no SQL, shell or HTTP tool). Agent and pipeline code writes only to agent-owned tables, and SQL is never built from strings.
      _Tests:_ `security.test.ts` ("only writes to agent-owned tables", "fixed, reviewed list", "never builds SQL from strings").
- [x] **Agent output is never public until corroborated or confirmed.** Agents insert `unverified` / `pending`. Corroboration is a fixed rule (2+ independent, and for incidents credible, sources). Only analysts can confirm.
      _Tests:_ `security.test.ts`, `agents.test.sql`, `conflict.test.sql`, `apps/agents/src/waste/waste.test.ts`, `apps/agents/src/conflict/conflict.test.ts`.
- [x] **No AI-invented numbers in impact estimates:** the numbers come from a deterministic function, and the explanation text is checked so that any number not in the facts is rejected (with a template fallback).
      _Tests:_ `apps/agents/src/conflict/impact.test.ts`.
- [x] **The assistant only sees what the visitor may see:** its tools use the caller's RLS-scoped session, never the service role.
      _Tests:_ `assistant.test.sql`, `apps/web/src/lib/chat/tools.test.ts`.

## Transparency and data protection

- [x] **Privacy page** (`/privacy`), **data sources and licences page** (`/sources`, generated from the `sources` and `datasets` tables), and **methodology page** (`/methodology`, explaining confidence and status), all linked from the footer.
      _Tests:_ `pnpm security:smoke` covers headers on all pages. The pages were checked in the browser.
- [x] **Licences respected:** non-commercial sources (WDPA, GFW, some OBIS datasets) are documented, and every feature links to its source. ACLED is excluded (its licence forbids dashboard redistribution and AI use). Official APIs only, no X/Twitter, no scraping.

## Dependencies

- [x] **`pnpm audit --prod` reviewed.** The critical MapLibre advisory was fixed by upgrading to v6. PostCSS was fixed with a pnpm override. The remaining advisories are accepted with these mitigations:

  | Package                                             | Why it's present                           | Why it's not exploitable here                                         | Fix path                                        |
  | --------------------------------------------------- | ------------------------------------------ | --------------------------------------------------------------------- | ----------------------------------------------- |
  | `sharp` < 0.35 (libvips, libheif, librsvg)          | Dependency of the local embeddings library | We never decode images; only text is embedded                         | Upgrade transformers.js after moving to Node 22 |
  | `zod` < 4.6.6 (memory use on oversized collections) | Validation everywhere                      | Request bodies are capped (≤ 100 KB, ≤ 20 messages) before validation | Migrate to Zod 4                                |
  | `glob` / `minimatch`                                | Inngest's OpenTelemetry instrumentation    | Never given untrusted patterns or paths                               | Upgrade when Inngest updates                    |

## Before public launch (deployment, Phase 9)

These depend on the hosting set-up rather than code:

- Enable email confirmation and leaked-password protection in the Supabase cloud project.
- Set `RATE_LIMIT_SALT` (a random value) in production.
- Add the site operator's contact details to `/privacy`.
- Serve only over HTTPS. HSTS is already sent in production; submit the domain for HSTS preload only once HTTPS is permanent.
- Upgrade to Node 22 LTS, then lift the pins listed in `CLAUDE.md` (this also resolves the `sharp` advisory).
