import { createHash } from "node:crypto";

export interface RateLimitPolicy {
  limit: number;
  windowSeconds: number;
}

const int = (v: string | undefined, fallback: number) => {
  const n = Number.parseInt(v ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

export function chatPolicy(signedIn: boolean): RateLimitPolicy {
  return signedIn
    ? { limit: int(process.env.CHAT_RATE_LIMIT_MEMBER, 60), windowSeconds: 3600 }
    : { limit: int(process.env.CHAT_RATE_LIMIT_ANON, 10), windowSeconds: 3600 };
}

/** First hop of X-Forwarded-For (set by Vercel / the proxy), else "unknown". */
export function clientIp(headers: Headers): string {
  return (
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip") || "unknown"
  );
}

/** Rate-limit key. IPs are hashed so raw addresses are never stored. */
export function rateLimitKey(userId: string | null, ip: string, salt: string): string {
  if (userId) return `chat:user:${userId}`;
  return `chat:ip:${createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32)}`;
}
