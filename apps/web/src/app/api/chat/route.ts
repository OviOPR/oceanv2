import Anthropic from "@anthropic-ai/sdk";
import { embedQuery } from "@/lib/chat/embed";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { logChatUsage, type ChatOutcome } from "@/lib/chat/log-usage";
import { newChatMeter, runChat } from "@/lib/chat/run-chat";
import type { ChatEvent } from "@/lib/chat/types";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit, POLICIES } from "@/lib/security/rate-limit";
import { mapContextSchema, redact } from "@ocean/shared";

export const runtime = "nodejs";
export const maxDuration = 120;

const bodySchema = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(4000) }))
    .min(1)
    .max(20)
    .refine((m) => m.at(-1)?.role === "user", "The last message must be from the user."),
  /** Sent by the map page: the view the question is about. */
  map_context: mapContextSchema.optional(),
});

const json = (status: number, error: string, headers?: HeadersInit) =>
  NextResponse.json({ error }, { status, headers });

/** POST /api/chat → NDJSON stream of ChatEvent */
const MAX_BODY_BYTES = 100_000;

export async function POST(request: NextRequest) {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    return json(413, "Request too large.");
  }
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    const issue = body.error.issues[0];
    return json(
      400,
      issue ? `${issue.path.join(".") || "body"}: ${issue.message}` : "Invalid request.",
    );
  }

  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
    return json(503, "The assistant is not configured yet (missing ANTHROPIC_API_KEY).");
  }
  const supabase = await createClient();
  if (!supabase) return json(503, "The assistant is not configured yet.");

  // Rate limit before spending any tokens (fails closed).
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const rl = await checkRateLimit(user ? POLICIES.chatMember() : POLICIES.chatGuest(), {
    userId: user?.id ?? null,
    headers: request.headers,
  });
  if (!rl.allowed) {
    return json(
      429,
      user
        ? "You have reached the hourly question limit. Please try again later."
        : "You have reached the hourly limit for guests. Log in for a higher limit, or try again later.",
      { "retry-after": String(rl.retryAfterSeconds) },
    );
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: ChatEvent) =>
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      const meter = newChatMeter();
      const started = Date.now();
      let outcome: ChatOutcome = "ok";
      try {
        await runChat({
          client: new Anthropic(),
          history: body.data.messages,
          emit,
          supabase,
          embedQuery,
          signal: request.signal,
          meter,
          mapContext: body.data.map_context,
        });
      } catch (err) {
        outcome = request.signal.aborted ? "aborted" : "error";
        if (!request.signal.aborted) {
          console.error("[chat] failed:", redact(err instanceof Error ? err.message : String(err)));
          const message =
            err instanceof Anthropic.RateLimitError
              ? "The assistant is busy right now. Please try again in a minute."
              : "Something went wrong while answering. Please try again.";
          emit({ type: "error", message });
          emit({ type: "done" });
        }
      } finally {
        controller.close();
        await logChatUsage(meter, outcome, user ? "member" : "guest", Date.now() - started);
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store",
      "x-ratelimit-remaining": String(rl.remaining),
    },
  });
}
