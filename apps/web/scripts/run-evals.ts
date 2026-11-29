/**
 * Runs the assistant evals against the local database as an anonymous visitor.
 * Costs real API tokens (Claude Opus 5.5): run deliberately.
 *
 *   pnpm --filter @ocean/web evals            # all cases
 *   pnpm --filter @ocean/web evals gull tuna  # cases whose id contains a term
 */
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import nextEnv from "@next/env"; // CommonJS package: no named ESM exports
import { embedQuery } from "@ocean/embeddings";
import { createClient } from "@supabase/supabase-js";
import WebSocket from "ws";
import { gradeCase, type EvalCase } from "../src/lib/chat/grade";
import { runChat } from "../src/lib/chat/run-chat";

const here = dirname(fileURLToPath(import.meta.url));
nextEnv.loadEnvConfig(resolve(here, "../../.."));

if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
  console.error("ANTHROPIC_API_KEY is not set in .env.local at the repository root.");
  process.exit(1);
}

// Claude Opus 5.5 list prices, USD per million tokens (cache reads $0.20).
const PRICE = { input: 4, output: 20, cacheRead: 0.2 };

async function main() {
  const filters = process.argv.slice(2);
  const { cases } = JSON.parse(readFileSync(resolve(here, "../evals/chat.evals.json"), "utf8")) as {
    cases: EvalCase[];
  };
  const selected = filters.length
    ? cases.filter((c) => filters.some((f) => c.id.includes(f)))
    : cases;

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: { persistSession: false },
      // Node < 22 has no global WebSocket; supabase-js needs one for realtime.
      realtime: { transport: WebSocket as never },
    },
  );
  const client = new Anthropic();
  const results = [];
  let cost = 0;

  for (const c of selected) {
    const started = Date.now();
    const out = await runChat({
      client,
      supabase,
      embedQuery,
      history: [{ role: "user", content: c.question }],
      emit: () => {},
    });
    const grade = gradeCase(c, out);
    const caseCost =
      (out.usage.input_tokens * PRICE.input +
        out.usage.output_tokens * PRICE.output +
        out.usage.cache_read_input_tokens * PRICE.cacheRead) /
      1e6;
    cost += caseCost;
    results.push({
      id: c.id,
      question: c.question,
      ...grade,
      tools: out.toolCalls.map((t) => t.name),
      answer: out.text,
      usage: out.usage,
    });
    console.log(
      `${grade.pass ? "PASS" : "FAIL"}  ${c.id.padEnd(28)} ${((Date.now() - started) / 1000).toFixed(1)}s  $${caseCost.toFixed(3)}${grade.pass ? "" : `  — ${grade.failures.join("; ")}`}`,
    );
  }

  const passed = results.filter((r) => r.pass).length;
  console.log(`\n${passed}/${results.length} passed · approx. cost $${cost.toFixed(2)}`);
  const outDir = resolve(here, "../evals/results");
  mkdirSync(outDir, { recursive: true });
  const file = resolve(outDir, `${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  writeFileSync(file, JSON.stringify(results, null, 2));
  console.log(`Details: ${file}`);
  if (passed < results.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
