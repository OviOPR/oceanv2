import { describe, expect, it } from "vitest";
import { buildCsp, createNonce, isCrossSiteWrite, securityHeaders, sentryOrigin } from "./headers";

describe("Content-Security-Policy", () => {
  const prod = buildCsp("abc123", { dev: false });

  it("allows only nonce'd scripts in production (no unsafe-inline/eval)", () => {
    expect(prod).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(prod).not.toMatch(/script-src[^;]*unsafe-(inline|eval)/);
  });

  it("blocks framing, plugins and foreign form targets", () => {
    expect(prod).toContain("frame-ancestors 'none'");
    expect(prod).toContain("object-src 'none'");
    expect(prod).toContain("form-action 'self'");
    expect(prod).toContain("upgrade-insecure-requests");
  });

  it("allows only the basemap tile host as an external origin", () => {
    const external = prod.match(/https:\/\/[^\s;]+/g) ?? [];
    expect(new Set(external)).toEqual(new Set(["https://tiles.openfreemap.org"]));
  });

  it("relaxes only what the dev server needs", () => {
    const dev = buildCsp("n", { dev: true });
    expect(dev).toContain("'unsafe-eval'");
    expect(dev).not.toContain("upgrade-insecure-requests");
  });
});

describe("security headers", () => {
  it("sets the standard headers and HSTS in production", () => {
    const h = securityHeaders({ dev: false });
    expect(h).toMatchObject({
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "strict-origin-when-cross-origin",
    });
    expect(h["Strict-Transport-Security"]).toMatch(/max-age=\d+/);
    expect(securityHeaders({ dev: true })["Strict-Transport-Security"]).toBeUndefined();
  });

  it("creates unpredictable nonces", () => {
    expect(createNonce()).not.toBe(createNonce());
    expect(createNonce()).toMatch(/^[A-Za-z0-9+/]{22}==$/);
  });
});

describe("cross-site write protection", () => {
  const h = (o: Record<string, string>) => new Headers(o);
  it("refuses cross-site POSTs", () => {
    expect(isCrossSiteWrite("POST", h({ "sec-fetch-site": "cross-site" }), "ocean.example")).toBe(
      true,
    );
    expect(isCrossSiteWrite("POST", h({ origin: "https://evil.example" }), "ocean.example")).toBe(
      true,
    );
  });
  it("allows same-origin POSTs, GETs and non-browser clients", () => {
    expect(isCrossSiteWrite("POST", h({ "sec-fetch-site": "same-origin" }), "ocean.example")).toBe(
      false,
    );
    expect(isCrossSiteWrite("POST", h({ origin: "https://ocean.example" }), "ocean.example")).toBe(
      false,
    );
    expect(isCrossSiteWrite("GET", h({ "sec-fetch-site": "cross-site" }), "ocean.example")).toBe(
      false,
    );
    expect(isCrossSiteWrite("POST", h({}), "ocean.example")).toBe(false);
  });
});

describe("Sentry in CSP", () => {
  it("allows only the Sentry ingest host from a valid DSN", () => {
    expect(sentryOrigin("https://abc@o1.ingest.de.sentry.io/123")).toBe(
      "https://o1.ingest.de.sentry.io",
    );
    expect(sentryOrigin("https://abc@evil.example/1")).toBeNull();
    expect(sentryOrigin(undefined)).toBeNull();
    const csp = buildCsp("n", { dev: false, sentryDsn: "https://abc@o1.ingest.de.sentry.io/123" });
    expect(csp).toContain(
      "connect-src 'self' data: https://tiles.openfreemap.org https://o1.ingest.de.sentry.io",
    );
  });
});
