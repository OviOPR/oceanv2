import "./env";
import { createServer } from "node:http";
import { serve } from "inngest/node";
import { health } from "./health";
import { functions, inngest } from "./inngest/functions";

const port = Number(process.env.AGENTS_PORT ?? 8787);

// Inngest calls this endpoint to discover and run functions (schedules, events).
const inngestHandler = serve({ client: inngest, functions });

const server = createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(health()));
    return;
  }
  if (req.url?.startsWith("/api/inngest")) {
    void inngestHandler(req, res);
    return;
  }
  res.writeHead(404).end();
});

server.listen(port, () => {
  console.log(
    `[agents] listening on http://localhost:${port} (health: /health, inngest: /api/inngest)`,
  );
});
