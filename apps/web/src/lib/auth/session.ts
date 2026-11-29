import type { Role } from "@ocean/shared";
import { createClient } from "@/lib/supabase/server";

export interface SessionInfo {
  email: string;
  role: Role;
}

/** The signed-in user and their role, or null for anonymous visitors. */
export async function getSession(): Promise<SessionInfo | null> {
  const supabase = await createClient();
  if (!supabase) return null;

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  // RLS lets a user read only their own profile row.
  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  return { email: user.email ?? "", role: profile?.role === "analyst" ? "analyst" : "member" };
}
