import { describe, expect, it } from "vitest";
import { redact, redactText } from "./redact";

// All "secrets" below are fake values made up for this test.
describe("redactText", () => {
  it.each([
    ["key sk-ant-api03-FAKEFAKEFAKEFAKE123", "sk-ant-api03"],
    ["Bearer abcdefghijklmnop.qrstuv", "abcdefghijklmnop"],
    ["postgresql://postgres:hunter2pass@127.0.0.1:54322/postgres", "hunter2pass"],
    ["https://x.example/v3/search?key=AIzaFAKEFAKE123&q=a", "AIzaFAKEFAKE123"],
    [
      "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZSJ9.c2lnbmF0dXJlZmFrZQ",
      "eyJyb2xlIjoic2VydmljZSJ9",
    ],
  ])("removes the secret from %s", (input, secret) => {
    expect(redactText(input)).not.toContain(secret);
    expect(redactText(input)).toContain("REDACTED");
  });

  it("leaves ordinary text alone", () => {
    expect(redactText("Tanker hits mine near the Bystroe Canal")).toBe(
      "Tanker hits mine near the Bystroe Canal",
    );
  });
});

describe("redact (objects)", () => {
  it("redacts secret-looking fields and nested strings", () => {
    const out = redact({
      email: "a@b.org",
      password: "x",
      headers: { authorization: "Bearer zzz", "x-trace": "ok" },
      nested: [{ message: "failed with sk-ant-api03-FAKEFAKEFAKEFAKE" }],
      count: 3,
    });
    expect(out).toEqual({
      email: "a@b.org",
      password: "[REDACTED]",
      headers: { authorization: "[REDACTED]", "x-trace": "ok" },
      nested: [{ message: "failed with sk-ant-[REDACTED]" }],
      count: 3,
    });
  });
});
