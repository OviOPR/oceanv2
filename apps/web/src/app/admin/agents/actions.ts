"use server";

import { revalidatePath } from "next/cache";
import { redact } from "@ocean/shared";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

const reviewSchema = z.object({
  layer: z.enum(["pressure", "waste", "conflict"]),
  id: z.coerce.number().int().positive(),
});
type Decision = "approved" | "rejected";

/**
 * Each button has its own action, so the decision never depends on the
 * browser sending the clicked button's name/value with the form.
 */
export async function approveEvent(formData: FormData): Promise<void> {
  await reviewEvent(formData, "approved");
}

export async function rejectEvent(formData: FormData): Promise<void> {
  await reviewEvent(formData, "rejected");
}

async function reviewEvent(formData: FormData, decision: Decision): Promise<void> {
  const session = await getSession();
  if (session?.role !== "analyst") throw new Error("Only analysts can review events.");
  const parsed = reviewSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) throw new Error("Invalid review request.");
  const input = parsed.data;
  const supabase = await createClient();
  if (!supabase) throw new Error("Not configured.");
  // The database function re-checks is_analyst() and only touches agent-created rows.
  const { error } = await supabase.rpc("review_agent_event", {
    p_layer: input.layer,
    p_id: input.id,
    p_decision: decision,
  });
  if (error) {
    console.error("[admin] review failed:", redact(JSON.stringify(error)));
    throw new Error("Review failed.");
  }
  revalidatePath("/admin/agents");
}
