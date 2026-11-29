export interface SupabasePublicEnv {
  url: string;
  anonKey: string;
}

/** Public Supabase settings, or null when auth is not configured yet. */
export function getSupabaseEnv(): SupabasePublicEnv | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return url && anonKey ? { url, anonKey } : null;
}

export const NOT_CONFIGURED_MESSAGE =
  "Login is not configured yet. Run pnpm db:start and pnpm db:env, then restart pnpm dev.";
