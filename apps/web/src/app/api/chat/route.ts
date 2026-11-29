import Anthropic from "@anthropic-ai/sdk";
import { embedQuery } from "@ocean/embeddings";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { chatPolicy, clientIp, rateLimitKey } from "@/lib/chat/rate-limit";
import { runChat } from "@/lib/chat/run-chat";
import type { ChatEvent } from "@/lib/chat/types";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

export const runtime = "nodejs";
export const maxDuration = 120;

const bodySchema = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(4000) }))
    .min(1)
    .max(20)
    .refine((m) => m.at(-1)?.role === "user", "The last message must be from the user."),
});

const json = (status: number, error: string, headers?: HeadersInit) =>
  NextResponse.json({ error }, { status, headers });

/** POST /api/chat → NDJSON stream of ChatEvent */
export async function POST(request: NextRequest) {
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
  const service = createServiceClient();
  if (!supabase || !service) return json(503, "The assistant is not configured yet.");

  // Rate limit before spending any tokens.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const policy = chatPolicy(Boolean(user));
  const salt = process.env.SUPABASE_SERVICE_ROLE_KEY!.slice(-16);
  const { data: rl, error: rlError } = await service
    .rpc("check_rate_limit", {
      p_key: rateLimitKey(user?.id ?? null, clientIp(request.headers), salt),
      p_limit: policy.limit,
      p_window_seconds: policy.windowSeconds,
    })
    .single<{ allowed: boolean; remaining: number; reset_at: string }>();
  if (rlError || !rl) {
    console.error("[chat] rate limit check failed:", rlError);
    return json(503, "The assistant is temporarily unavailable.");
  }
  if (!rl.allowed) {
    const retryAfter = Math.max(1, Math.ceil((Date.parse(rl.reset_at) - Date.now()) / 1000));
    return json(
      429,
      user
        ? "You have reached the hourly question limit. Please try again later."
        : "You have reached the hourly limit for guests. Log in for a higher limit, or try again later.",
      { "retry-after": String(retryAfter) },
    );
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: ChatEvent) =>
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      try {
        await runChat({
          client: new Anthropic(),
          history: body.data.messages,
          emit,
          supabase,
          embedQuery,
          signal: request.signal,
        });
      } catch (err) {
        if (!request.signal.aborted) {
          console.error("[chat] failed:", err);
          const message =
            err instanceof Anthropic.RateLimitError
              ? "The assistant is busy right now. Please try again in a minute."
              : "Something went wrong while answering. Please try again.";
          emit({ type: "error", message });
          emit({ type: "done" });
        }
      } finally {
        controller.close();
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
