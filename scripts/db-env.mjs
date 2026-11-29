// Copies the local Supabase URL and keys (from `supabase status`) into .env.local.
// Only touches the Supabase variables; everything else in .env.local is kept.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const raw = execFileSync("supabase", ["status", "-o", "env"], { encoding: "utf8" });
const status = Object.fromEntries(
  raw
    .split("\n")
    .map((line) => line.match(/^([A-Z_]+)="?(.*?)"?$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
);

const url = status.API_URL;
const anon = status.ANON_KEY ?? status.PUBLISHABLE_KEY;
const service = status.SERVICE_ROLE_KEY ?? status.SECRET_KEY;
if (!url || !anon || !service) {
  console.error("Could not read URL/keys from `supabase status`. Is it running? (pnpm db:start)");
  process.exit(1);
}

const values = {
  NEXT_PUBLIC_SUPABASE_URL: url,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: anon,
  SUPABASE_URL: url,
  SUPABASE_ANON_KEY: anon,
  SUPABASE_SERVICE_ROLE_KEY: service,
  ...(status.DB_URL ? { DATABASE_URL: status.DB_URL } : {}),
};

const path = ".env.local";
let text = existsSync(path) ? readFileSync(path, "utf8") : readFileSync(".env.example", "utf8");
for (const [key, value] of Object.entries(values)) {
  const line = `${key}=${value}`;
  const re = new RegExp(`^${key}=.*$`, "m");
  text = re.test(text) ? text.replace(re, line) : `${text.trimEnd()}\n${line}\n`;
}
writeFileSync(path, text);
console.log(`Wrote local Supabase URL and keys to ${path} (values not printed).`);
