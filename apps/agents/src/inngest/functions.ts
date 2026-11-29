import Anthropic from "@anthropic-ai/sdk";
import { Inngest } from "inngest";
import { z } from "zod";
import { optionalEnv } from "../env";
import { AGENTS, orchestratorAgent } from "../agents/definitions";
import { runAgent } from "../agents/framework/run-agent";
import { AGENT_SOURCES } from "../agents/sources";
import { connect } from "../ingest/db";

export const inngest = new Inngest({ id: "ocean-intelligence-agents" });

/** Cron schedules spend API credit, so they are opt-in. */
export const schedulesEnabled = () => optionalEnv("AGENT_SCHEDULES_ENABLED") === "true";

async function withDb<T>(fn: (sql: ReturnType<typeof connect>) => Promise<T>): Promise<T> {
  const sql = connect();
  try {
    return await fn(sql);
  } finally {
    await sql.end();
  }
}

export const hourlyDiscovery = inngest.createFunction(
  { id: "agents-hourly-discovery", triggers: [{ cron: "0 * * * *" }], concurrency: { limit: 1 } },
  async ({ step }) => {
    if (!schedulesEnabled()) return { skipped: "AGENT_SCHEDULES_ENABLED is not true" };
    const sources = Object.values(AGENT_SOURCES).filter((s) => s.scheduled);
    if (sources.length === 0) return { skipped: "no scheduled sources yet" };
    const results = [];
    for (const source of sources) {
      results.push(
        await step.run(`discover-${source.key}`, () =>
          withDb((sql) =>
            runAgent(orchestratorAgent, `discover ${source.key}`, {
              sql,
              client: new Anthropic(),
              trigger: "schedule",
            }),
          ),
        ),
      );
    }
    return results;
  },
);

export const dailySummaries = inngest.createFunction(
  { id: "agents-daily-summaries", triggers: [{ cron: "0 6 * * *" }], concurrency: { limit: 1 } },
  async ({ step }) => {
    if (!schedulesEnabled()) return { skipped: "AGENT_SCHEDULES_ENABLED is not true" };
    // Cheap database check first: only call Claude when there is work to do.
    const pending = await step.run("count-pending", () =>
      withDb(async (sql) => {
        const [row] = await sql<{ n: number }[]>`
          select count(*)::int as n from public.pressure_events
          where agent_run_id is not null and (connections is null or explanation is null)`;
        return row!.n;
      }),
    );
    if (pending === 0) return { skipped: "no events need summaries" };
    return step.run("summaries", () =>
      withDb((sql) =>
        runAgent(orchestratorAgent, "summaries", {
          sql,
          client: new Anthropic(),
          trigger: "schedule",
        }),
      ),
    );
  },
);

const runRequestSchema = z.object({ agent: z.string(), input: z.string().max(2000) });

export const runRequested = inngest.createFunction(
  {
    id: "agents-run-requested",
    triggers: [{ event: "agents/run.requested" }],
    concurrency: { limit: 1 },
  },
  async ({ event, step }) => {
    const { agent, input } = runRequestSchema.parse(event.data);
    const def = AGENTS[agent];
    if (!def) throw new Error(`Unknown agent ${agent}`);
    return step.run("run", () =>
      withDb((sql) => runAgent(def, input, { sql, client: new Anthropic(), trigger: "manual" })),
    );
  },
);

export const functions = [hourlyDiscovery, dailySummaries, runRequested];
