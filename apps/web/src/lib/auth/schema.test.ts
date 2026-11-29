import { describe, expect, it } from "vitest";
import { parseCredentials } from "./schema";

function form(email: string, password: string) {
  const fd = new FormData();
  fd.set("email", email);
  fd.set("password", password);
  return fd;
}

describe("parseCredentials", () => {
  it("normalises a valid email", () => {
    expect(parseCredentials(form("  Ana@Example.ORG ", "longenough"))).toEqual({
      ok: true,
      data: { email: "ana@example.org", password: "longenough" },
    });
  });

  it("rejects an invalid email", () => {
    expect(parseCredentials(form("not-an-email", "longenough"))).toMatchObject({ ok: false });
  });

  it("rejects a short password", () => {
    expect(parseCredentials(form("a@b.org", "short"))).toEqual({
      ok: false,
      error: "Password must be at least 8 characters.",
    });
  });
});
