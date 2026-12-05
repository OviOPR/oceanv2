import Anthropic from "@anthropic-ai/sdk";
import { redact } from "@ocean/shared";
import type { IncomingMessage, ServerResponse } from "node:http";
import { optionalEnv } from "../env";
import { runConflictPipeline } from "../conflict/pipeline";
import { connect } from "../ingest/db";
import { runWastePipeline } from "../waste/pipeline";
import { isAuthorized, send } from "./internal";

// Manual "Sync" for the paid news agents (waste + conflict). The web app calls
// this for analysts only; it is never scheduled unless AGENT_SCHEDULES_ENABLED.
export const SYNC_AGENTS = ["waste-hotspot", "maritime-conflict"] as const;
const DAY = 86_400_000;

/** How many days of news to read: since the last successful sync, 1–7 days. */
export function syncDays(last: Date | null, now = new Date()): number {
  if (!last) return 3;
  return Math.min(7, Math.max(1, Math.ceil((now.getTime() - last.getTime()) / DAY)));
}

let running: Promise<void> | null = null;
export const syncRunning = () => running !== null;

async function runSync(log: (m: string) => void) {
  const sql = connect();
  try {
    const [row] = await sql<{ last: Date | null }[]>`
      select max(started_at) as last from public.agent_runs
      where agent_name in ${sql([...SYNC_AGENTS])} and status = 'succeeded'`;
    const days = syncDays(row?.last ?? null);
    log(`sync: reading the last ${days} day(s)`);
    const client = new Anthropic();
    await runWastePipeline({ sql, client, days, trigger: "manual" });
    await runConflictPipeline({ sql, client, days, trigger: "manual" });
    log("sync: done");
  } finally {
    await sql.end();
  }
}

/** POST /internal/sync -> 202 started | 409 already running. */
export async function handleSync(req: IncomingMessage, res: ServerResponse) {
  const token = optionalEnv("INTERNAL_API_TOKEN");
  if (!token) return send(res, 404, { error: "Not found" });
  if (req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
  if (!isAuthorized(req.headers.authorization, token))
    return send(res, 401, { error: "Unauthorized" });
  if (!optionalEnv("ANTHROPIC_API_KEY"))
    return send(res, 503, { error: "ANTHROPIC_API_KEY is not set" });
  if (running) return send(res, 409, { status: "running" });
  const log = (m: string) => console.log(`[agents] ${m}`);
  running = runSync(log)
    .catch((err) =>
      console.error(
        "[agents] sync failed:",
        redact(err instanceof Error ? err.message : String(err)),
      ),
    )
    .finally(() => {
      running = null;
    });
  return send(res, 202, { status: "started" });
}
