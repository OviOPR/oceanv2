import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** GET /api/health → 200 when the app can reach its database (no secrets in the body). */
export async function GET() {
  let database: "ok" | "error" | "not_configured" = "not_configured";
  const supabase = await createClient();
  if (supabase) {
    const { error } = await supabase.from("sources").select("name", { head: true, count: "exact" });
    database = error ? "error" : "ok";
  }
  const body = {
    service: "web",
    ok: database === "ok",
    version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "dev",
    environment: process.env.APP_ENV ?? process.env.VERCEL_ENV ?? "development",
    checks: {
      database,
      assistant: Boolean(process.env.ANTHROPIC_API_KEY),
      embeddings: process.env.EMBEDDINGS_URL ? "remote" : "local",
      monitoring: Boolean(process.env.SENTRY_DSN),
    },
  };
  return NextResponse.json(body, {
    status: body.ok ? 200 : 503,
    headers: { "cache-control": "no-store" },
  });
}
