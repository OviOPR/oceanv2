// Creates (or resets) a LOCAL-ONLY analyst account for testing /admin.
// Email: analyst@test.local. Password: LOCAL_ANALYST_PASSWORD in .env.local
// (generated on first run, never printed). Refuses to run against a non-local URL.
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const ENV = ".env.local";
let text = readFileSync(ENV, "utf8");
const get = (k) => text.match(new RegExp(`^${k}=(.*)$`, "m"))?.[1]?.trim();

const url = get("SUPABASE_URL");
const serviceKey = get("SUPABASE_SERVICE_ROLE_KEY");
if (!url || !serviceKey) throw new Error("Run pnpm db:start && pnpm db:env first.");
const host = new URL(url).hostname;
if (!["127.0.0.1", "localhost", "::1"].includes(host))
  throw new Error("Refusing: SUPABASE_URL is not local.");

let password = get("LOCAL_ANALYST_PASSWORD");
if (!password) {
  password = randomBytes(18).toString("base64url");
  text = `${text.trimEnd()}\n\n# Local-only test analyst (pnpm db:test-analyst): analyst@test.local\nLOCAL_ANALYST_PASSWORD=${password}\n`;
  writeFileSync(ENV, text);
}

const email = "analyst@test.local";
const headers = {
  apikey: serviceKey,
  authorization: `Bearer ${serviceKey}`,
  "content-type": "application/json",
};

// Create the user (or find the existing one) via the Auth admin API.
let res = await fetch(`${url}/auth/v1/admin/users`, {
  method: "POST",
  headers,
  body: JSON.stringify({ email, password, email_confirm: true }),
});
let user = await res.json();
if (!res.ok) {
  const list = await (await fetch(`${url}/auth/v1/admin/users?per_page=1000`, { headers })).json();
  user = list.users?.find((u) => u.email === email);
  if (!user) throw new Error(`Could not create ${email}: ${JSON.stringify(user)}`);
  await fetch(`${url}/auth/v1/admin/users/${user.id}`, {
    method: "PUT",
    headers,
    body: JSON.stringify({ password }),
  });
}

// Promote to analyst (service role bypasses RLS).
res = await fetch(`${url}/rest/v1/profiles?id=eq.${user.id}`, {
  method: "PATCH",
  headers: { ...headers, prefer: "return=minimal" },
  body: JSON.stringify({ role: "analyst" }),
});
if (!res.ok) throw new Error(`Could not promote: ${await res.text()}`);
console.log(`Local analyst ready: ${email} (password: LOCAL_ANALYST_PASSWORD in .env.local)`);
