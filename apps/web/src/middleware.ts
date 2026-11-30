import { NextResponse, type NextRequest } from "next/server";
import { buildCsp, createNonce, isCrossSiteWrite, securityHeaders } from "@/lib/security/headers";
import { updateSession } from "@/lib/supabase/middleware";

const dev = process.env.NODE_ENV !== "production";

export async function middleware(request: NextRequest) {
  // 1. CSRF: no cross-site state-changing requests to our routes.
  if (isCrossSiteWrite(request.method, request.headers, request.headers.get("host"))) {
    return NextResponse.json({ error: "Cross-site request refused." }, { status: 403 });
  }

  // 2. Per-request nonce CSP (Next.js adds the nonce to its own scripts).
  const nonce = createNonce();
  const csp = buildCsp(nonce, { dev, sentryDsn: process.env.NEXT_PUBLIC_SENTRY_DSN });
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  // 3. Session refresh.
  const { response, user } = await updateSession(request, requestHeaders);

  // 4. Admin area: signed-in users only here; the /admin layout and RLS
  //    additionally require the analyst role.
  if (request.nextUrl.pathname.startsWith("/admin") && !user) {
    const login = new URL("/login", request.url);
    return NextResponse.redirect(login);
  }

  response.headers.set("Content-Security-Policy", csp);
  for (const [k, v] of Object.entries(securityHeaders({ dev }))) response.headers.set(k, v);
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
      // Prefetches don't need a fresh nonce/session round-trip.
      missing: [{ type: "header", key: "next-router-prefetch" }],
    },
  ],
};
