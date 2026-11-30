import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { STATUS_STYLE, usd, when } from "../../format";

export const metadata: Metadata = { title: "Agent run" };
export const dynamic = "force-dynamic";

interface Run {
  id: string;
  parent_run_id: string | null;
  agent_name: string;
  trigger: string;
  status: string;
  model: string;
  input: { text?: string };
  output: string | null;
  error: string | null;
  steps: number;
  max_steps: number;
  budget_usd: number;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
  started_at: string;
  finished_at: string | null;
}

interface Step {
  run_id: string;
  step_index: number;
  kind: string;
  tool_name: string | null;
  input: unknown;
  output: unknown;
  is_error: boolean;
  stop_reason: string | null;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
  duration_ms: number | null;
}

const json = (v: unknown) => {
  const s = JSON.stringify(v, null, 2);
  return s && s.length > 3000 ? `${s.slice(0, 3000)}\n…` : s;
};

export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const id = z
    .string()
    .uuid()
    .safeParse((await params).id);
  if (!id.success) notFound();
  const supabase = (await createClient())!;

  const { data: run } = await supabase
    .from("agent_runs")
    .select("*")
    .eq("id", id.data)
    .maybeSingle<Run>();
  if (!run) notFound();
  const { data: children } = await supabase
    .from("agent_runs")
    .select("*")
    .eq("parent_run_id", run.id)
    .order("started_at");
  const runIds = [run.id, ...((children ?? []) as Run[]).map((c) => c.id)];
  const { data: steps } = await supabase
    .from("agent_steps")
    .select(
      "run_id, step_index, kind, tool_name, input, output, is_error, stop_reason, input_tokens, output_tokens, cost_usd, duration_ms",
    )
    .in("run_id", runIds)
    .order("step_index");

  const byRun = new Map<string, Step[]>();
  for (const s of (steps ?? []) as Step[]) byRun.set(s.run_id, [...(byRun.get(s.run_id) ?? []), s]);
  const all = [run, ...((children ?? []) as Run[])];

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-8 px-4 py-10 sm:px-6">
      <div>
        <Link href="/admin/agents" className="text-accent text-sm underline">
          ← All runs
        </Link>
        <h1 className="mt-2 text-3xl font-bold">
          {run.agent_name} run <span className="text-ink/50 text-base font-normal">{run.id}</span>
        </h1>
        <p className="text-ink/70 mt-1 text-sm">
          {when(run.started_at)} · {run.trigger} · {run.model} · {run.steps}/{run.max_steps} model
          calls · {usd(run.cost_usd)} of {usd(run.budget_usd)} budget
        </p>
      </div>

      {all.map((r) => (
        <section
          key={r.id}
          className="bg-surface/40 border-accent/30 flex flex-col gap-3 rounded-xl border p-5"
        >
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-lg font-semibold">{r.agent_name}</h2>
            <span
              className={`rounded-full border px-2 py-0.5 text-xs ${STATUS_STYLE[r.status] ?? ""}`}
            >
              {r.status.replaceAll("_", " ")}
            </span>
            <span className="text-ink/60 text-xs">
              {r.steps} model calls · {r.input_tokens.toLocaleString("en")} in /{" "}
              {r.output_tokens.toLocaleString("en")} out tokens · {usd(r.cost_usd)}
            </span>
          </div>
          <p className="text-sm">
            <span className="text-ink/60">Input:</span> {r.input?.text}
          </p>
          {r.error && (
            <p className="rounded-xl bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
              {r.error}
            </p>
          )}
          {r.output && <p className="whitespace-pre-wrap text-sm">{r.output}</p>}
          <details>
            <summary className="text-ink/80 cursor-pointer text-sm">
              Steps ({byRun.get(r.id)?.length ?? 0})
            </summary>
            <ol className="mt-3 flex flex-col gap-2">
              {(byRun.get(r.id) ?? []).map((s) => (
                <li key={s.step_index} className="border-accent/20 rounded-lg border p-3 text-xs">
                  <p className="font-semibold">
                    #{s.step_index}{" "}
                    {s.kind === "model" ? `model call (${s.stop_reason})` : `tool: ${s.tool_name}`}
                    {s.is_error && <span className="ml-2 text-red-300">error</span>}
                    <span className="text-ink/50 ml-2 font-normal">
                      {s.kind === "model"
                        ? `${s.input_tokens}/${s.output_tokens} tokens · ${usd(s.cost_usd)} · `
                        : ""}
                      {s.duration_ms ?? "—"} ms
                    </span>
                  </p>
                  {s.input !== null && s.input !== undefined && (
                    <pre className="bg-canvas mt-2 overflow-x-auto whitespace-pre-wrap rounded p-2">
                      {json(s.input)}
                    </pre>
                  )}
                  <pre className="bg-canvas mt-2 overflow-x-auto whitespace-pre-wrap rounded p-2">
                    {json(s.output)}
                  </pre>
                </li>
              ))}
            </ol>
          </details>
        </section>
      ))}
    </main>
  );
}
