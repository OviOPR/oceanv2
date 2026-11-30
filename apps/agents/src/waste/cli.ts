import "../env";
import { redact } from "@ocean/shared";
import Anthropic from "@anthropic-ai/sdk";
import { optionalEnv } from "../env";
import { connect } from "../ingest/db";
import { runWastePipeline } from "./pipeline";

/** pnpm waste:run [--days 3] [--max 80] [--budget 1.5] */
async function main() {
  const arg = (name: string, fallback: number) => {
    const i = process.argv.indexOf(`--${name}`);
    return i > -1 ? Number(process.argv[i + 1]) : fallback;
  };
  if (!optionalEnv("ANTHROPIC_API_KEY"))
    throw new Error("ANTHROPIC_API_KEY is not set in .env.local");
  const sql = connect();
  try {
    const r = await runWastePipeline({
      sql,
      client: new Anthropic(),
      days: arg("days", 3),
      maxItems: arg("max", 80),
      budgetUsd: arg("budget", 1.5),
      trigger: "manual",
    });
    console.log(`Run ${r.runId} · $${r.costUsd.toFixed(4)}`);
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(redact(err instanceof Error ? err.message : String(err)));
  process.exit(1);
});
