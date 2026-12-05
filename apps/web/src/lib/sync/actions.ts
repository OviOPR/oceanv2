"use server";

import { redact } from "@ocean/shared";
import { getSession } from "@/lib/auth/session";

export type SyncResult = { ok: true; message: string } | { ok: false; message: string };

/**
 * Starts one run of the paid news agents (waste + conflict) on the agents
 * service. Analysts only: every run spends Anthropic credit.
 */
export async function startSync(): Promise<SyncResult> {
  const session = await getSession();
  if (session?.role !== "analyst") return { ok: false, message: "Only analysts can sync." };
  const token = process.env.INTERNAL_API_TOKEN;
  const base = process.env.AGENTS_URL || process.env.EMBEDDINGS_URL;
  if (!token || !base)
    return { ok: false, message: "Sync is not connected to the agents service." };
  try {
    const res = await fetch(new URL("/internal/sync", base), {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 202)
      return { ok: true, message: "Sync started. New reports appear in a few minutes." };
    if (res.status === 409) return { ok: true, message: "A sync is already running." };
    return { ok: false, message: `The agents service answered ${res.status}.` };
  } catch (err) {
    console.error("[sync] failed:", redact(err instanceof Error ? err.message : String(err)));
    return { ok: false, message: "The agents service is not reachable." };
  }
}
