import "../env";
import { redact } from "@ocean/shared";
import Anthropic from "@anthropic-ai/sdk";
import { optionalEnv } from "../env";
import { connect } from "../ingest/db";
import { AGENTS } from "./definitions";
import { runAgent } from "./framework/run-agent";

/**
 * Manual run: pnpm agents:run <agent> "<input>"
 *   pnpm agents:run orchestrator "discover fixture"
 *   pnpm agents:run orchestrator "summaries"
 */
async function main() {
  const [name = "orchestrator", ...rest] = process.argv.slice(2);
  const input = rest.join(" ") || "discover fixture";
  const agent = AGENTS[name];
  if (!agent) throw new Error(`Unknown agent "${name}". Known: ${Object.keys(AGENTS).join(", ")}`);
  if (!optionalEnv("ANTHROPIC_API_KEY"))
    throw new Error("ANTHROPIC_API_KEY is not set in .env.local");

  const sql = connect();
  try {
    const result = await runAgent(agent, input, {
      sql,
      client: new Anthropic(),
      trigger: "manual",
    });
    console.log(
      `\nRun ${result.runId}: ${result.status}, ${result.steps} model calls, $${result.costUsd.toFixed(4)} (incl. sub-agents)\n`,
    );
    console.log(result.output);
    if (result.status !== "succeeded") process.exitCode = 1;
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(redact(err instanceof Error ? err.message : String(err)));
  process.exit(1);
});
