// Black-box security smoke test against a running app + local Supabase.
//   pnpm security:smoke            (default http://localhost:3000)
//   APP_URL=https://staging.example pnpm security:smoke
// Uses only the PUBLIC anon key; prints no secrets. Exit code 1 on any failure.
import { readFileSync, existsSync } from "node:fs";

const APP = process.env.APP_URL ?? "http://localhost:3000";
const env = existsSync(".env.local")
  ? Object.fromEntries(
      readFileSync(".env.local", "utf8")
        .split("\n")
        .filter((l) => /^[A-Z_]+=/.test(l))
        .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
    )
  : {};
const SUPABASE_URL = process.env.SUPABASE_URL ?? env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.SUPABASE_ANON_KEY ?? env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

const results = [];
async function check(name, fn) {
  try {
    const detail = await fn();
    results.push({ ok: true, name, detail });
  } catch (err) {
    results.push({ ok: false, name, detail: err instanceof Error ? err.message : String(err) });
  }
}
const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

await check("web health endpoint", async () => {
  const r = await fetch(`${APP}/api/health`);
  const body = await r.json();
  expect(r.ok && body.ok === true, `got ${r.status} ${JSON.stringify(body.checks)}`);
  expect(!/sk-ant|eyJ|postgres:\/\//.test(JSON.stringify(body)), "health leaks secrets");
  return `database ${body.checks.database}, embeddings ${body.checks.embeddings}`;
});

await check("security headers on pages", async () => {
  const r = await fetch(`${APP}/`);
  const h = (k) => r.headers.get(k) ?? "";
  expect(h("x-content-type-options") === "nosniff", "nosniff missing");
  expect(h("x-frame-options") === "DENY", "X-Frame-Options missing");
  expect(h("referrer-policy").includes("strict-origin"), "Referrer-Policy missing");
  expect(h("permissions-policy").includes("camera=()"), "Permissions-Policy missing");
  const csp = h("content-security-policy");
  expect(
    csp.includes("frame-ancestors 'none'") && /'nonce-[^']+'/.test(csp),
    "CSP missing nonce/frame-ancestors",
  );
  expect(!/script-src[^;]*'unsafe-inline'/.test(csp), "CSP allows unsafe-inline scripts");
  return "ok";
});

await check("CSP nonce is fresh per request", async () => {
  const n = async () =>
    (await fetch(`${APP}/`)).headers.get("content-security-policy")?.match(/'nonce-([^']+)'/)?.[1];
  const [a, b] = [await n(), await n()];
  expect(a && b && a !== b, "nonce reused");
  return "ok";
});

await check("cross-site POST refused (CSRF)", async () => {
  const r = await fetch(`${APP}/api/chat`, {
    method: "POST",
    headers: { origin: "https://evil.example", "content-type": "application/json" },
    body: "{}",
  });
  expect(r.status === 403, `got ${r.status}`);
  return "403";
});

await check("/admin requires sign-in (server-side)", async () => {
  const r = await fetch(`${APP}/admin/agents`, { redirect: "manual" });
  expect(
    r.status >= 300 && r.status < 400 && (r.headers.get("location") ?? "").includes("/login"),
    `got ${r.status}`,
  );
  return "redirect to /login";
});

await check("input validation: map API", async () => {
  const bad = await fetch(`${APP}/api/map/profiles?bbox=1,2,3,4`);
  const bbox = await fetch(`${APP}/api/map/species?bbox=evil`);
  expect(bad.status === 400 && bbox.status === 400, `got ${bad.status}/${bbox.status}`);
  return "400 / 400";
});

await check("input validation: chat API", async () => {
  const bad = await fetch(`${APP}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: '{"messages":[]}',
  });
  const big = await fetch(`${APP}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ messages: [{ role: "user", content: "x".repeat(200_000) }] }),
  });
  expect(bad.status === 400 && big.status === 413, `got ${bad.status}/${big.status}`);
  return "400 / 413";
});

await check("public map data is verified only", async () => {
  const r = await fetch(`${APP}/api/map/conflict?bbox=-6,30,42,47`);
  const d = await r.json();
  const statuses = new Set(d.features.map((f) => f.properties.status));
  expect(!statuses.has("unverified"), "anonymous map shows unverified rows");
  return `${d.features.length} features, statuses: ${[...statuses].join(",") || "none"}`;
});

if (SUPABASE_URL && ANON) {
  for (const table of [
    "agent_runs",
    "agent_steps",
    "agent_items",
    "waste_reports",
    "incident_reports",
    "rate_limits",
    "profiles",
  ]) {
    await check(`anon key cannot read ${table}`, async () => {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/${table}?select=*&limit=1`, {
        headers: { apikey: ANON, authorization: `Bearer ${ANON}` },
      });
      const body = r.ok ? await r.json() : null;
      expect(!r.ok || (Array.isArray(body) && body.length === 0), `readable (${r.status})`);
      return `${r.status}`;
    });
  }
  await check("anon key cannot write data", async () => {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/waste_hotspots`, {
      method: "POST",
      headers: {
        apikey: ANON,
        authorization: `Bearer ${ANON}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ waste_type: "other" }),
    });
    expect(!r.ok, `insert allowed (${r.status})`);
    return `${r.status}`;
  });
  await check("anon key cannot call the rate limiter", async () => {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/check_rate_limit`, {
      method: "POST",
      headers: {
        apikey: ANON,
        authorization: `Bearer ${ANON}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ p_key: "x", p_limit: 1, p_window_seconds: 60 }),
    });
    expect(!r.ok, `allowed (${r.status})`);
    return `${r.status}`;
  });
} else {
  results.push({ ok: false, name: "Supabase checks", detail: "SUPABASE_URL / anon key not found" });
}

for (const r of results)
  console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.detail ? ` — ${r.detail}` : ""}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
