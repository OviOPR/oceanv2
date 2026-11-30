import "server-only";
import { createHash } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/service";

export interface RateLimitPolicy {
  /** Logical bucket, e.g. "chat", "map", "login". */
  bucket: string;
  limit: number;
  windowSeconds: number;
  /** When the limiter itself fails: true = allow (cheap public reads), false = refuse (costly or sensitive). */
  failOpen: boolean;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/** First hop of X-Forwarded-For (set by Vercel / the proxy), else "unknown". */
export function clientIp(headers: Headers): string {
  return (
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip") || "unknown"
  );
}

/** IPs are hashed with a server-side salt so raw addresses are never stored. */
export function subjectKey(
  bucket: string,
  userId: string | null,
  ip: string,
  salt: string,
): string {
  if (userId) return `${bucket}:user:${userId}`;
  return `${bucket}:ip:${createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32)}`;
}

const salt = () =>
  process.env.RATE_LIMIT_SALT ?? process.env.SUPABASE_SERVICE_ROLE_KEY?.slice(-16) ?? "dev-salt";

/** Fixed-window limiter backed by public.check_rate_limit (service role only). */
export async function checkRateLimit(
  policy: RateLimitPolicy,
  subject: { userId: string | null; headers: Headers },
): Promise<RateLimitResult> {
  const service = createServiceClient();
  const fail = (): RateLimitResult => ({
    allowed: policy.failOpen,
    remaining: 0,
    retryAfterSeconds: 60,
  });
  if (!service) return fail();
  const { data, error } = await service
    .rpc("check_rate_limit", {
      p_key: subjectKey(policy.bucket, subject.userId, clientIp(subject.headers), salt()),
      p_limit: policy.limit,
      p_window_seconds: policy.windowSeconds,
    })
    .single<{ allowed: boolean; remaining: number; reset_at: string }>();
  if (error || !data) {
    console.error(`[rate-limit] ${policy.bucket} check failed`);
    return fail();
  }
  return {
    allowed: data.allowed,
    remaining: data.remaining,
    retryAfterSeconds: Math.max(1, Math.ceil((Date.parse(data.reset_at) - Date.now()) / 1000)),
  };
}

const int = (v: string | undefined, fallback: number) => {
  const n = Number.parseInt(v ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

export const POLICIES = {
  chatGuest: (): RateLimitPolicy => ({
    bucket: "chat",
    limit: int(process.env.CHAT_RATE_LIMIT_ANON, 10),
    windowSeconds: 3600,
    failOpen: false,
  }),
  chatMember: (): RateLimitPolicy => ({
    bucket: "chat",
    limit: int(process.env.CHAT_RATE_LIMIT_MEMBER, 60),
    windowSeconds: 3600,
    failOpen: false,
  }),
  map: (): RateLimitPolicy => ({ bucket: "map", limit: 300, windowSeconds: 60, failOpen: true }),
  login: (): RateLimitPolicy => ({
    bucket: "login",
    limit: 10,
    windowSeconds: 900,
    failOpen: false,
  }),
  signup: (): RateLimitPolicy => ({
    bucket: "signup",
    limit: 5,
    windowSeconds: 3600,
    failOpen: false,
  }),
};
