import "./env";
import { createServer } from "node:http";
import { serve } from "inngest/node";
import { health } from "./health";
import { connect } from "./ingest/db";
import { functions, inngest } from "./inngest/functions";
import { initMonitoring } from "./monitoring";
import { handleEmbed } from "./server/internal";
import { handleSync } from "./server/sync";

initMonitoring();
const port = Number(process.env.PORT ?? process.env.AGENTS_PORT ?? 8787);

// Inngest calls this endpoint to discover and run functions (schedules, events).
const inngestHandler = serve({ client: inngest, functions });
const sql = process.env.DATABASE_URL ? connect() : null;

async function databaseCheck() {
  if (!sql) return "not_configured" as const;
  try {
    await sql`select 1`;
    return "ok" as const;
  } catch {
    return "error" as const;
  }
}

const server = createServer((req, res) => {
  const path = req.url?.split("?")[0];
  if (path === "/health") {
    void databaseCheck().then((db) => {
      const h = health(new Date(), db);
      res.writeHead(h.ok ? 200 : 503, {
        "content-type": "application/json",
        "cache-control": "no-store",
      });
      res.end(JSON.stringify(h));
    });
    return;
  }
  if (path === "/internal/embed") {
    void handleEmbed(req, res);
    return;
  }
  if (path === "/internal/sync") {
    void handleSync(req, res);
    return;
  }
  if (path?.startsWith("/api/inngest")) {
    void inngestHandler(req, res);
    return;
  }
  res.writeHead(404).end();
});

server.listen(port, () => {
  console.log(
    `[agents] listening on :${port} (health: /health, inngest: /api/inngest, internal: /internal/embed, /internal/sync)`,
  );
});
