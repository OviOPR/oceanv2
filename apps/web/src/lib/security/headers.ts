// Security headers and Content-Security-Policy (pure; unit-tested).

/** External origins the browser legitimately talks to (free basemap tiles, styles, fonts, sprites). */
export const MAP_TILE_ORIGINS = ["https://tiles.openfreemap.org"];

/** Sentry ingest origin from a DSN like https://key@o1.ingest.de.sentry.io/123 (null if unset/invalid). */
export function sentryOrigin(dsn: string | undefined): string | null {
  if (!dsn) return null;
  try {
    const u = new URL(dsn);
    return u.hostname.endsWith("sentry.io") ? `${u.protocol}//${u.host}` : null;
  } catch {
    return null;
  }
}

export function buildCsp(
  nonce: string,
  { dev, sentryDsn }: { dev: boolean; sentryDsn?: string },
): string {
  const sentry = sentryOrigin(sentryDsn);
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // Nonce + strict-dynamic: only scripts Next.js emits with this request's nonce run.
    "script-src": [
      "'self'",
      `'nonce-${nonce}'`,
      "'strict-dynamic'",
      ...(dev ? ["'unsafe-eval'"] : []),
    ],
    // React/MapLibre set inline style attributes; no inline <style> injection from user content exists.
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:", ...MAP_TILE_ORIGINS],
    "font-src": ["'self'"],
    "connect-src": [
      "'self'",
      // deck.gl's IconLayer fetch()es the incident icons, which are inline SVG
      // data: URLs (no network involved). Without this they never render.
      "data:",
      ...MAP_TILE_ORIGINS,
      ...(sentry ? [sentry] : []),
      ...(dev ? ["ws:"] : []),
    ],
    // MapLibre runs its tile workers from blob: URLs.
    "worker-src": ["'self'", "blob:"],
    "child-src": ["blob:"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  const csp = Object.entries(directives).map(([k, v]) => `${k} ${v.join(" ")}`);
  if (!dev) csp.push("upgrade-insecure-requests");
  return csp.join("; ");
}

export function securityHeaders({ dev }: { dev: boolean }): Record<string, string> {
  return {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "Cross-Origin-Opener-Policy": "same-origin",
    ...(dev ? {} : { "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload" }),
  };
}

const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * CSRF defence for our own POST endpoints: browsers send Origin (and
 * Sec-Fetch-Site) on cross-site requests. Reject state-changing requests that
 * come from another site. Requests without either header (e.g. curl) carry no
 * victim's cookies and are allowed.
 */
export function isCrossSiteWrite(method: string, headers: Headers, host: string | null): boolean {
  if (!UNSAFE_METHODS.has(method.toUpperCase())) return false;
  const site = headers.get("sec-fetch-site");
  if (site) return site === "cross-site" || site === "same-site";
  const origin = headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host !== host;
  } catch {
    return true;
  }
}

/** 16 random bytes, base64 — fresh per request. */
export function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}
