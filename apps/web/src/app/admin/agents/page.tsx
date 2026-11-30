import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { reviewEvent } from "./actions";
import { STATUS_STYLE, usd, when } from "./format";

export const metadata: Metadata = { title: "Agents" };
export const dynamic = "force-dynamic";

interface Run {
  id: string;
  agent_name: string;
  trigger: string;
  status: string;
  steps: number;
  cost_usd: number;
  started_at: string;
  output: string | null;
  error: string | null;
}

interface PendingEvent {
  id: number;
  type: string;
  severity: string;
  occurred_at: string | null;
  location_text: string | null;
  description: string | null;
  explanation: string | null;
  confidence: number;
  status: string;
  source_name: string;
  source_url: string;
  connections: {
    protected_areas?: { id: number; name: string; distance_km: number; inside: boolean }[];
  } | null;
}

const LAYERS = [
  { layer: "pressure", table: "pressure_events", label: "Pressure event" },
  { layer: "waste", table: "waste_hotspots", label: "Waste hotspot" },
  { layer: "conflict", table: "conflict_incidents", label: "Conflict incident" },
] as const;

export default async function AgentsAdminPage() {
  const supabase = (await createClient())!;
  const since = new Date(Date.now() - 7 * 864e5).toISOString();

  const [runsRes, weekRes, ...pendingRes] = await Promise.all([
    supabase
      .from("agent_runs")
      .select("id, agent_name, trigger, status, steps, cost_usd, started_at, output, error")
      .is("parent_run_id", null)
      .order("started_at", { ascending: false })
      .limit(25),
    supabase
      .from("agent_runs")
      .select("cost_usd")
      .is("parent_run_id", null)
      .gte("started_at", since),
    ...LAYERS.map((l) =>
      supabase
        .from(l.table)
        .select(
          "id, type:" +
            (l.layer === "pressure"
              ? "type"
              : l.layer === "waste"
                ? "waste_type"
                : "incident_type") +
            ", severity:" +
            (l.layer === "pressure"
              ? "severity"
              : l.layer === "waste"
                ? "estimated_size"
                : "vessel_type") +
            ", occurred_at:" +
            (l.layer === "waste" ? "observed_at" : "occurred_at") +
            ", location_text, description, explanation, confidence, status, source_name, source_url, connections",
        )
        .eq("review_status", "pending")
        .order("id", { ascending: false })
        .limit(50),
    ),
  ]);

  const runs = (runsRes.data ?? []) as unknown as Run[];
  const weekCost = (weekRes.data ?? []).reduce(
    (s, r) => s + Number((r as { cost_usd: number }).cost_usd),
    0,
  );
  const pending = LAYERS.flatMap((l, i) =>
    ((pendingRes[i]?.data ?? []) as unknown as PendingEvent[]).map((e) => ({
      ...e,
      layer: l.layer,
      label: l.label,
    })),
  );

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-10 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Agents</h1>
          <p className="text-ink/70 mt-1 text-sm">
            Runs, costs and the review queue. Visible to analysts only.
          </p>
        </div>
        <dl className="flex gap-6 text-sm">
          <div>
            <dt className="text-ink/60">Pending review</dt>
            <dd className="text-xl font-semibold">{pending.length}</dd>
          </div>
          <div>
            <dt className="text-ink/60">Spend, last 7 days</dt>
            <dd className="text-xl font-semibold">{usd(weekCost)}</dd>
          </div>
        </dl>
      </header>

      <section aria-labelledby="review-heading" className="flex flex-col gap-4">
        <h2 id="review-heading" className="text-xl font-semibold">
          Review queue
        </h2>
        {pending.length === 0 ? (
          <p className="text-ink/60 text-sm">Nothing waiting for review.</p>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">
            {pending.map((e) => (
              <li
                key={`${e.layer}-${e.id}`}
                className="bg-surface/60 border-accent/30 flex flex-col gap-3 rounded-xl border p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-accent text-xs font-semibold uppercase tracking-wider">
                      {e.label} #{e.id}
                    </p>
                    <h3 className="mt-1 font-semibold capitalize">
                      {String(e.type).replaceAll("_", " ")} · {e.severity}
                    </h3>
                    <p className="text-ink/70 text-sm">
                      {e.location_text ?? "—"}
                      {e.occurred_at ? ` · ${String(e.occurred_at).slice(0, 10)}` : ""}
                    </p>
                  </div>
                  <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                    {e.status} · {Math.round(Number(e.confidence) * 100)}%
                  </span>
                </div>
                {e.explanation && <p className="text-sm">{e.explanation}</p>}
                {e.connections?.protected_areas && e.connections.protected_areas.length > 0 && (
                  <p className="text-ink/70 text-xs">
                    Near:{" "}
                    {e.connections.protected_areas
                      .slice(0, 4)
                      .map((a) => `${a.name} (${a.inside ? "inside" : `${a.distance_km} km`})`)
                      .join(", ")}
                  </p>
                )}
                <p className="text-xs">
                  Source:{" "}
                  <a
                    href={e.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-accent underline"
                  >
                    {e.source_name}
                  </a>
                </p>
                <form action={reviewEvent} className="mt-1 flex gap-2">
                  <input type="hidden" name="layer" value={e.layer} />
                  <input type="hidden" name="id" value={e.id} />
                  <button
                    name="decision"
                    value="approved"
                    className="rounded-full bg-[#34c759] px-4 py-1.5 text-sm font-semibold text-white hover:opacity-90"
                  >
                    Approve (publish)
                  </button>
                  <button
                    name="decision"
                    value="rejected"
                    className="rounded-full bg-red-500/10 px-4 py-1.5 text-sm font-semibold text-red-700 hover:bg-red-500/20 dark:text-red-300"
                  >
                    Reject
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="runs-heading" className="flex flex-col gap-4">
        <h2 id="runs-heading" className="text-xl font-semibold">
          Recent runs
        </h2>
        {runs.length === 0 ? (
          <p className="text-ink/60 text-sm">No runs yet. Start one with pnpm agents:run.</p>
        ) : (
          <div className="border-accent/30 overflow-x-auto rounded-xl border">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface/60 text-ink/70">
                <tr>
                  <th className="px-4 py-2 font-medium">Started</th>
                  <th className="px-4 py-2 font-medium">Agent</th>
                  <th className="px-4 py-2 font-medium">Trigger</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2 text-right font-medium">Model calls</th>
                  <th className="px-4 py-2 text-right font-medium">Cost (incl. sub-agents)</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => (
                  <tr key={r.id} className="border-accent/20 border-t">
                    <td className="whitespace-nowrap px-4 py-2">
                      <Link href={`/admin/agents/runs/${r.id}`} className="text-accent underline">
                        {when(r.started_at)}
                      </Link>
                    </td>
                    <td className="px-4 py-2">{r.agent_name}</td>
                    <td className="px-4 py-2">{r.trigger}</td>
                    <td className="px-4 py-2">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-xs ${STATUS_STYLE[r.status] ?? ""}`}
                      >
                        {r.status.replaceAll("_", " ")}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-right">{r.steps}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{usd(r.cost_usd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
