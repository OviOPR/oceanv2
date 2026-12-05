# Deployment

| Part                   | Where          | Staging                     | Production               |
| ---------------------- | -------------- | --------------------------- | ------------------------ |
| Web (`apps/web`)       | Vercel         | project `ocean-web-staging` | project `ocean-web`      |
| Agents (`apps/agents`) | Fly.io         | app `ocean-agents-staging`  | app `ocean-agents-prod`  |
| Database + auth        | Supabase cloud | project `ocean-staging`     | project `ocean-prod`     |
| Schedules              | Inngest        | environment "staging"       | environment "production" |
| Errors                 | Sentry         | `environment=staging`       | `environment=production` |

Git flow: pushing to **`main`** deploys **staging**; pushing to **`production`** deploys **production** (`.github/workflows/deploy.yml`). Each deploy runs migrations → agents → web → smoke test.

Use Node 26 LTS everywhere (Vercel project setting, Docker image, CI). It is Vercel's default.

## Costs (approximate; check current pricing before signing up)

| Service   | Plan                                                                  | Expected cost                                                          |
| --------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Supabase  | Free (2 projects). Free projects pause after a week without activity. | $0; Pro $25/month for no pausing, backups and custom SMTP              |
| Vercel    | Hobby (non-commercial use only, which matches our licences)           | $0                                                                     |
| Fly.io    | Pay as you go; needs a card                                           | About $2–6/month per app for a 1 GB machine that stops when idle       |
| Inngest   | Free tier                                                             | $0 at this volume                                                      |
| Sentry    | Developer (free)                                                      | $0                                                                     |
| Anthropic | Pay per use                                                           | About $0.02 per chat question, $0.03 per pipeline replay; caps in code |

## 0. One-time tools

```bash
npm i -g vercel
curl -L https://fly.io/install.sh | sh
```

The Supabase CLI is already in the repo (`pnpm exec supabase`).

## 1. Supabase (repeat for staging and production)

1. Create a project at https://supabase.com/dashboard in the **Frankfurt (eu-central-1)** region. Note the **project ref** and the **database password**.
2. Apply the migrations from your machine:

   ```bash
   pnpm exec supabase login
   pnpm exec supabase link --project-ref <STAGING_REF>
   pnpm exec supabase db push
   ```

3. In the dashboard, go to **Authentication**:
   - **URL Configuration:** set Site URL to `https://<staging-domain>` and add `https://<staging-domain>/auth/confirm` as a redirect URL.
   - **Providers → Email:** turn on **Confirm email**, and set the minimum password length to 8.
   - For production, set up custom SMTP (the built-in sender is heavily rate-limited).
4. Load the reference data (WDPA, OBIS; GFW and Copernicus once their keys exist). Use the **direct** connection string from **Project Settings → Database**. Variables given on the command line take precedence over `.env.local`:

   ```bash
   DATABASE_URL='postgresql://postgres:<DB_PASSWORD>@db.<STAGING_REF>.supabase.co:5432/postgres' pnpm ingest:all
   ```

5. Create your analyst account: sign up on the deployed site, then run this in the **SQL Editor**:

   ```sql
   update public.profiles set role = 'analyst'
   where id = (select id from auth.users where email = 'you@example.org');
   ```

## 2. Inngest

1. Create an account at https://app.inngest.com and open the environment (production; use a branch environment or separate app for staging).
2. Copy the **Event key** and **Signing key**. They are needed in step 3.
3. After the agents app is deployed, click **Sync new app** and enter `https://ocean-agents-staging.fly.dev/api/inngest`.

## 3. Agents on Fly.io (staging shown)

```bash
fly auth login
fly apps create ocean-agents-staging
```

Put the secrets in a local file that is never committed, for example `/tmp/agents-staging.env`:

```
APP_ENV=staging
DATABASE_URL=postgresql://postgres:<DB_PASSWORD>@db.<STAGING_REF>.supabase.co:5432/postgres
ANTHROPIC_API_KEY=sk-ant-...
INTERNAL_API_TOKEN=<openssl rand -hex 32>
INNGEST_SIGNING_KEY=signkey-...
INNGEST_EVENT_KEY=...
# Paid news agents run only from the analysts' Sync button:
AGENT_SCHEDULES_ENABLED=false
SENTRY_DSN=https://...ingest.de.sentry.io/...
# optional: GFW_API_TOKEN, REDDIT_CLIENT_ID, REDDIT_CLIENT_SECRET, YOUTUBE_API_KEY
```

Import them, delete the file, and deploy:

```bash
fly secrets import -a ocean-agents-staging < /tmp/agents-staging.env && rm /tmp/agents-staging.env
fly deploy -c fly.toml -a ocean-agents-staging
curl https://ocean-agents-staging.fly.dev/health
```

Do **not** set `INNGEST_DEV` in the cloud. Copernicus ingestion needs the Python toolbox and is run from a developer machine (`pnpm --filter @ocean/agents setup:copernicus`), not from the container.

## 4. Web on Vercel (staging shown)

```bash
cd apps/web
vercel login
vercel link            # create project "ocean-web-staging"; root directory: apps/web
```

In the Vercel project settings:

- **General → Node.js Version:** set to **26.x**.
- **Git:** automatic deployments are off (`vercel.json`), because the GitHub workflow deploys in order.

Add the environment variables. `vercel env add` prompts for each value without echoing it:

```bash
for v in NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_ANON_KEY SUPABASE_URL SUPABASE_ANON_KEY \
         SUPABASE_SERVICE_ROLE_KEY ANTHROPIC_API_KEY EMBEDDINGS_URL INTERNAL_API_TOKEN \
         RATE_LIMIT_SALT APP_ENV NEXT_PUBLIC_APP_ENV SENTRY_DSN NEXT_PUBLIC_SENTRY_DSN; do
  vercel env add "$v" production
done
```

Notes on the values:

- `EMBEDDINGS_URL=https://ocean-agents-staging.fly.dev`
- `INTERNAL_API_TOKEN` must be the same value as on Fly.
- `RATE_LIMIT_SALT=$(openssl rand -hex 32)`
- `APP_ENV=staging`

Deploy and check:

```bash
vercel deploy --prod
curl https://<staging-domain>/api/health
```

## 5. Sentry

Create one organisation with two projects, **Next.js** (web) and **Node** (agents), in the EU region. Put their DSNs in `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` (web) and `SENTRY_DSN` (agents). Events are redacted before sending, PII is off, and tracing is off (`tracesSampleRate: 0`).

## 6. GitHub (automatic deploys)

Create two **Environments**, `staging` and `production` (require a reviewer for production):

| Type      | Name                                                                                                                                                                               |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Secrets   | `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `FLY_API_TOKEN` (`fly tokens create deploy -a <app>`), `VERCEL_TOKEN`                                                             |
| Variables | `SUPABASE_PROJECT_REF`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `FLY_APP`, `APP_URL`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` (from `apps/web/.vercel/project.json` after `vercel link`) |

Add the **repository** variable `DEPLOY_ENABLED=true` (Settings → Secrets and variables → Actions → Variables). Until it is set, pushes skip the Deploy workflow, so the repository can live on GitHub before the cloud accounts exist.

Then deploy by pushing:

```bash
git push origin main                 # staging
git push origin main:production      # promote to production
```

## 7. Verify an environment ("Done when")

```bash
curl https://<domain>/api/health
curl https://<fly-app>.fly.dev/health
APP_URL=https://<domain> SUPABASE_URL=https://<ref>.supabase.co SUPABASE_ANON_KEY=<anon key> pnpm security:smoke
```

Then check by hand:

1. **Login:** sign up, confirm the email, log in, and see `/account`.
2. **Map:** layers load, and clicking a feature shows its source.
3. **Chat:** ask "Which marine protected areas are in the Black Sea?" and check the answer has citations.
4. **Scheduled agent run:** in Inngest, open `agents-daily-summaries` (or `agents-news-pipelines`) and click **Invoke**, or send the event `agents/run.requested` with `{"agent":"orchestrator","input":"summaries"}`. The run appears in `/admin/agents`.

## Rollback

- **Web:** in Vercel, go to **Deployments**, pick the previous deployment and choose **Promote to Production**.
- **Agents:** run `fly releases -a <app>`, then `fly deploy -a <app> --image <previous image ref>`.
- **Database:** migrations are forward-only. Fix problems with a new migration; take a backup before risky changes (Supabase Pro includes daily backups).
