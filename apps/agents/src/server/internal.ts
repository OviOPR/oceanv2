import { timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { EMBEDDING_DIMENSIONS, embedQuery } from "@ocean/embeddings";
import { redact } from "@ocean/shared";
import { z } from "zod";
import { optionalEnv } from "../env";

// Private endpoints used by the web app in production (Vercel can't run the
// local embedding model). Protected by a shared bearer token.
const MAX_BODY = 8_000;
const embedSchema = z.object({ text: z.string().min(1).max(2000) });

export function isAuthorized(header: string | undefined, token: string | undefined): boolean {
  if (!token || token.length < 32 || !header?.startsWith("Bearer ")) return false;
  const given = Buffer.from(header.slice(7));
  const expected = Buffer.from(token);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<string | null> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) return null;
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** POST /internal/embed {text} -> {vector: number[384]} */
export async function handleEmbed(req: IncomingMessage, res: ServerResponse) {
  const token = optionalEnv("INTERNAL_API_TOKEN");
  if (!token) return send(res, 404, { error: "Not found" }); // disabled unless configured
  if (req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
  if (!isAuthorized(req.headers.authorization, token))
    return send(res, 401, { error: "Unauthorized" });
  const raw = await readBody(req);
  if (raw === null) return send(res, 413, { error: "Too large" });
  let parsed;
  try {
    parsed = embedSchema.safeParse(JSON.parse(raw));
  } catch {
    return send(res, 400, { error: "Invalid JSON" });
  }
  if (!parsed.success) return send(res, 400, { error: "Invalid input" });
  try {
    const vector = await embedQuery(parsed.data.text);
    return send(res, 200, { vector, dimensions: EMBEDDING_DIMENSIONS });
  } catch (err) {
    console.error("[embed] failed:", redact(err instanceof Error ? err.message : String(err)));
    return send(res, 500, { error: "Embedding failed" });
  }
}
