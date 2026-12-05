import "server-only";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const statusSchema = z.object({
  last_sync: z.string().nullable(),
  running: z.boolean(),
});
export type SyncStatus = z.infer<typeof statusSchema>;

/** When the news agents last finished a sync, and whether one is running. */
export async function getSyncStatus(): Promise<SyncStatus | null> {
  const supabase = await createClient();
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("agent_sync_status");
  if (error) return null;
  const parsed = statusSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

/** "just now", "5 min ago", "3 h ago", "2 days ago", or a date for older syncs. */
export function updatedAgo(iso: string, now = new Date()): string {
  const mins = Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days < 14) return `${days} day${days === 1 ? "" : "s"} ago`;
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
