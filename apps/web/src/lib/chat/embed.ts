import "server-only";
import { z } from "zod";

const EMBEDDING_DIMENSIONS = 384;
const responseSchema = z.object({ vector: z.array(z.number()).length(EMBEDDING_DIMENSIONS) });

/**
 * Query embeddings. In production (Vercel) the model runs in the agents
 * service, reached via EMBEDDINGS_URL + INTERNAL_API_TOKEN. Locally, without
 * EMBEDDINGS_URL, the model runs in-process.
 */
export async function embedQuery(text: string): Promise<number[]> {
  const url = process.env.EMBEDDINGS_URL;
  if (url) {
    const res = await fetch(new URL("/internal/embed", url), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${process.env.INTERNAL_API_TOKEN ?? ""}`,
      },
      body: JSON.stringify({ text: text.slice(0, 2000) }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`embedding service returned ${res.status}`);
    return responseSchema.parse(await res.json()).vector;
  }
  const local = await import("@ocean/embeddings");
  return local.embedQuery(text);
}
