import { redact } from "@ocean/shared";
import { reportError } from "../../monitoring";
import type { Sql } from "../../ingest/db";
import { forLog } from "./run-agent";
import type { AgentRunStatus, RunTrigger } from "./types";

/** Logs a code-driven pipeline (not a model loop) as an agent run with steps. */
export async function startRun(
  sql: Sql,
  opts: {
    agent: string;
    trigger: RunTrigger;
    model: string;
    input: unknown;
    maxSteps: number;
    budgetUsd: number;
  },
) {
  const [row] = await sql<{ id: string }[]>`
    insert into public.agent_runs (agent_name, trigger, model, input, max_steps, budget_usd)
    values (${opts.agent}, ${opts.trigger}, ${opts.model}, ${sql.json(opts.input as never)}, ${opts.maxSteps}, ${opts.budgetUsd})
    returning id`;
  const runId = row!.id;
  let stepIndex = 0;
  let cost = 0;
  let modelCalls = 0;
  let inTokens = 0;
  let outTokens = 0;
  let cacheRead = 0;
  let cacheWrite = 0;

  return {
    runId,
    spent: () => cost,
    async tool(name: string, input: unknown, output: unknown, durationMs: number, isError = false) {
      await sql`insert into public.agent_steps (run_id, step_index, kind, tool_name, input, output, is_error, duration_ms)
                values (${runId}, ${stepIndex++}, 'tool', ${name}, ${sql.json(forLog(input) as never)},
                        ${sql.json(forLog(output) as never)}, ${isError}, ${durationMs})`;
    },
    async model(
      usage: {
        input_tokens: number;
        output_tokens: number;
        cache_read_input_tokens?: number | null;
        cache_creation_input_tokens?: number | null;
      },
      stepCost: number,
      output: unknown,
      stopReason: string | null,
      durationMs: number,
    ) {
      cost += stepCost;
      modelCalls++;
      inTokens += usage.input_tokens;
      outTokens += usage.output_tokens;
      const read = usage.cache_read_input_tokens ?? 0;
      const write = usage.cache_creation_input_tokens ?? 0;
      cacheRead += read;
      cacheWrite += write;
      await sql`insert into public.agent_steps (run_id, step_index, kind, output, stop_reason, input_tokens, output_tokens,
                                                cache_read_input_tokens, cache_creation_input_tokens, cost_usd, duration_ms)
                values (${runId}, ${stepIndex++}, 'model', ${sql.json(forLog(output) as never)}, ${stopReason},
                        ${usage.input_tokens}, ${usage.output_tokens}, ${read}, ${write}, ${stepCost}, ${durationMs})`;
    },
    async finish(status: AgentRunStatus, output: string, rawError: string | null = null) {
      const error = rawError == null ? null : redact(rawError);
      if (error) reportError(new Error(error), { agent: opts.agent, runId });
      await sql`update public.agent_runs set status = ${status}, output = ${output}, error = ${error},
                  steps = ${modelCalls}, input_tokens = ${inTokens}, output_tokens = ${outTokens},
                  cache_read_input_tokens = ${cacheRead}, cache_creation_input_tokens = ${cacheWrite},
                  cost_usd = ${Math.round(cost * 10000) / 10000}, finished_at = now()
                where id = ${runId}`;
    },
  };
}
