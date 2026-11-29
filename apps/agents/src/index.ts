import { createServer } from "node:http";
import { health } from "./health";

const port = Number(process.env.AGENTS_PORT ?? 8787);

// Placeholder service. Agent framework + Inngest arrive in Phase 5.
const server = createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(health()));
    return;
  }
  res.writeHead(404).end();
});

server.listen(port, () => {
  console.log(`[agents] placeholder service listening on http://localhost:${port}/health`);
});
