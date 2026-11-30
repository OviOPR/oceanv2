"use server";

import { revalidatePath } from "next/cache";
import { redact } from "@ocean/shared";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

const reviewSchema = z.object({
  layer: z.enum(["pressure", "waste", "conflict"]),
  id: z.coerce.number().int().positive(),
  decision: z.enum(["approved", "rejected"]),
});

export async function reviewEvent(formData: FormData): Promise<void> {
  const session = await getSession();
  if (session?.role !== "analyst") throw new Error("Only analysts can review events.");
  const input = reviewSchema.parse(Object.fromEntries(formData));
  const supabase = await createClient();
  if (!supabase) throw new Error("Not configured.");
  // The database function re-checks is_analyst() and only touches agent-created rows.
  const { error } = await supabase.rpc("review_agent_event", {
    p_layer: input.layer,
    p_id: input.id,
    p_decision: input.decision,
  });
  if (error) {
    console.error("[admin] review failed:", redact(JSON.stringify(error)));
    throw new Error("Review failed.");
  }
  revalidatePath("/admin/agents");
}
