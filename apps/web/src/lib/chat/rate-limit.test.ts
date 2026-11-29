import { describe, expect, it } from "vitest";
import { chatPolicy, clientIp, rateLimitKey } from "./rate-limit";

describe("rate limiting", () => {
  it("is stricter for anonymous users", () => {
    expect(chatPolicy(false).limit).toBeLessThan(chatPolicy(true).limit);
  });

  it("uses the first forwarded IP", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "203.0.113.5, 10.0.0.1" }))).toBe(
      "203.0.113.5",
    );
    expect(clientIp(new Headers())).toBe("unknown");
  });

  it("never stores raw IP addresses", () => {
    const key = rateLimitKey(null, "203.0.113.5", "salt");
    expect(key).not.toContain("203.0.113.5");
    expect(key).toBe(rateLimitKey(null, "203.0.113.5", "salt"));
    expect(rateLimitKey("u1", "203.0.113.5", "salt")).toBe("chat:user:u1");
  });
});
