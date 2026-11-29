import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";

/** Repo root (…/apps/agents/src → repo). */
export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

// Single .env.local at the monorepo root, shared with the web app.
const envFile = resolve(REPO_ROOT, ".env.local");
if (existsSync(envFile)) config({ path: envFile, quiet: true });

export function optionalEnv(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

export function requireEnv(name: string): string {
  const value = optionalEnv(name);
  if (!value) throw new Error(`Missing environment variable ${name} (set it in .env.local).`);
  return value;
}
