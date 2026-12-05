// One-command local demo: database + production build of the web app, and
// optionally a temporary public link through a Cloudflare quick tunnel.
//
//   pnpm demo                 local only, http://localhost:3000
//   pnpm demo --share         also prints a public https://….trycloudflare.com link
//   pnpm demo --skip-build    reuse the last build (faster restarts)
//
// Ctrl+C stops the web app and the tunnel; the database keeps running
// (`pnpm db:stop` to stop it).
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { Resolver } from "node:dns/promises";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const args = new Set(process.argv.slice(2));
const share = args.has("--share");
const skipBuild = args.has("--skip-build");
const port = Number(process.env.PORT ?? 3000);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const webDir = resolve(root, "apps/web");

// pnpm sets npm_execpath to itself; fall back to corepack when run with plain node.
const pnpm = process.env.npm_execpath?.includes("pnpm")
  ? [process.execPath, process.env.npm_execpath]
  : ["corepack", "pnpm"];

const say = (msg) => console.log(`\n▸ ${msg}`);
const fail = (msg) => {
  console.error(`\n✗ ${msg}`);
  process.exit(1);
};

function run(cmd, cmdArgs, opts = {}) {
  execFileSync(cmd, cmdArgs, { cwd: root, stdio: "inherit", ...opts });
}

function ok(cmd, cmdArgs) {
  try {
    execFileSync(cmd, cmdArgs, { cwd: root, stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function portFree(p) {
  return new Promise((done) => {
    const srv = createServer()
      .once("error", () => done(false))
      .once("listening", () => srv.close(() => done(true)))
      .listen(p);
  });
}

async function waitForHealth(url, ms = 60_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const res = await fetch(url);
      if (res.ok) return res.json();
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return null;
}

async function waitForDns(host, ms = 90_000) {
  const resolver = new Resolver();
  resolver.setServers(["1.1.1.1", "8.8.8.8"]);
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      if ((await resolver.resolve4(host)).length) return true;
    } catch {
      // not published yet
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  return false;
}

function findCloudflared() {
  const local = resolve(root, ".tools/cloudflared");
  if (existsSync(local)) return local;
  if (ok("cloudflared", ["--version"])) return "cloudflared";
  return null;
}

// 1. Docker (OrbStack) and the local database.
if (!ok("docker", ["info"])) fail("Docker is not running. Open OrbStack, then run this again.");
const supabase = resolve(root, "node_modules/.bin/supabase");
if (ok(supabase, ["status"])) {
  say("Database already running.");
} else {
  say("Starting the local database…");
  run(supabase, ["start"]);
}

// 2. Production build (faster and closer to the real site than `next dev`).
if (skipBuild && existsSync(resolve(webDir, ".next/BUILD_ID"))) {
  say("Reusing the last build.");
} else {
  say("Building the web app (about a minute)…");
  run(pnpm[0], [...pnpm.slice(1), "--filter", "@ocean/web", "build"]);
}

// 3. Web server.
if (!(await portFree(port))) {
  fail(`Port ${port} is in use (an old dev server?). Stop it, or run with PORT=3002 pnpm demo.`);
}
// The agents service backs the analysts' Sync button. A fresh random token per
// demo links the two processes; it is never written to disk.
const agentsPort = Number(process.env.AGENTS_PORT ?? 8787);
const internalToken = randomBytes(32).toString("hex");
const children = [];
if (await portFree(agentsPort)) {
  say(`Starting the agents service on port ${agentsPort} (Sync button)…`);
  children.push(
    spawn(pnpm[0], [...pnpm.slice(1), "--filter", "@ocean/agents", "start"], {
      cwd: root,
      stdio: "inherit",
      env: { ...process.env, AGENTS_PORT: String(agentsPort), INTERNAL_API_TOKEN: internalToken },
    }),
  );
} else {
  console.warn(`⚠ Port ${agentsPort} is in use: the Sync button will not work in this demo.`);
}
say(`Starting the web app on port ${port}…`);
const web = spawn(pnpm[0], [...pnpm.slice(1), "exec", "next", "start", "-p", String(port)], {
  cwd: webDir,
  stdio: "inherit",
  env: {
    ...process.env,
    NODE_ENV: "production",
    AGENTS_URL: `http://localhost:${agentsPort}`,
    INTERNAL_API_TOKEN: internalToken,
  },
});
children.push(web);
web.on("exit", (code) => {
  if (code) fail(`The web app stopped (exit code ${code}).`);
});

const stop = () => {
  for (const c of children) c.kill("SIGTERM");
  console.log(
    "\nStopped the web app, agents service and tunnel. The database is still running (pnpm db:stop).",
  );
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

const health = await waitForHealth(`http://localhost:${port}/api/health`);
if (!health) fail("The web app did not become healthy within a minute.");
if (health.checks?.database !== "ok")
  console.warn("⚠ Health check: the database is not reachable.");
console.log(`\n✓ Nereus is running at http://localhost:${port}`);

// 4. Optional public link.
if (share) {
  const bin = findCloudflared();
  if (!bin)
    fail("cloudflared not found (expected .tools/cloudflared). The local site is still running.");
  say("Opening a temporary public link…");
  const tunnel = spawn(bin, ["tunnel", "--no-autoupdate", "--url", `http://localhost:${port}`], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  children.push(tunnel);
  let printed = false;
  let seen = false;
  const watch = async (chunk) => {
    const m = String(chunk).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
    if (!m || seen) return;
    seen = true;
    // Opening the link before its DNS record exists makes many routers cache
    // "not found" for a while, so only print it once it resolves publicly.
    console.log("  Waiting for the link to become reachable…");
    const ready = await waitForDns(new URL(m[0]).hostname);
    printed = true;
    console.log(`\n✓ Public link (works while this window stays open): ${m[0]}`);
    if (!ready) console.log("  (DNS was slow to update; if it doesn't open yet, wait a minute.)");
    console.log(
      "  Anyone with the link can use the site, including the paid chat. Ctrl+C to stop.",
    );
  };
  tunnel.stdout.on("data", watch);
  tunnel.stderr.on("data", watch);
  tunnel.on("exit", (code) => {
    if (!printed) console.error(`\n✗ The tunnel could not start (exit code ${code}).`);
  });
}

console.log("\nPress Ctrl+C to stop.");
