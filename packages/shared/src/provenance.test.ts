import { describe, expect, it } from "vitest";
import { isPubliclyVisible, provenanceSchema } from "./provenance";

const valid = {
  source_url: "https://example.org/report",
  source_name: "Example fixture",
  retrieved_at: "2026-11-29T12:00:00Z",
  confidence: 0.8,
  status: "corroborated",
} as const;

describe("provenanceSchema", () => {
  it("accepts a complete provenance object", () => {
    expect(provenanceSchema.parse(valid)).toEqual(valid);
  });

  it("rejects confidence outside 0–1", () => {
    expect(provenanceSchema.safeParse({ ...valid, confidence: 1.2 }).success).toBe(false);
  });

  it("rejects unknown status", () => {
    expect(provenanceSchema.safeParse({ ...valid, status: "rumor" }).success).toBe(false);
  });
});

describe("isPubliclyVisible", () => {
  it("hides unverified data from the public", () => {
    expect(isPubliclyVisible("unverified")).toBe(false);
    expect(isPubliclyVisible("corroborated")).toBe(true);
    expect(isPubliclyVisible("confirmed")).toBe(true);
  });
});
