import { describe, expect, it } from "vitest";
import { isAuthorized } from "./internal";

const token = "x".repeat(40);

describe("internal API auth", () => {
  it("accepts only the exact bearer token", () => {
    expect(isAuthorized(`Bearer ${token}`, token)).toBe(true);
    expect(isAuthorized(`Bearer ${token}y`, token)).toBe(false);
    expect(isAuthorized(token, token)).toBe(false);
    expect(isAuthorized(undefined, token)).toBe(false);
  });
  it("is disabled when no strong token is configured", () => {
    expect(isAuthorized("Bearer short", "short")).toBe(false);
    expect(isAuthorized("Bearer ", undefined)).toBe(false);
  });
});
