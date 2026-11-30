import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("embedQuery (remote, production path)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("calls the agents service with the bearer token and validates the vector", async () => {
    vi.stubEnv("EMBEDDINGS_URL", "https://agents.example");
    vi.stubEnv("INTERNAL_API_TOKEN", "t".repeat(40));
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ vector: Array(384).fill(0.1) })),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { embedQuery } = await import("./embed");

    expect(await embedQuery("plastic on the beach")).toHaveLength(384);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toBe("https://agents.example/internal/embed");
    expect((init.headers as Record<string, string>).authorization).toBe(`Bearer ${"t".repeat(40)}`);
  });

  it("rejects malformed vectors and errors from the service", async () => {
    vi.stubEnv("EMBEDDINGS_URL", "https://agents.example");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ vector: [1, 2, 3] }))),
    );
    const { embedQuery } = await import("./embed");
    await expect(embedQuery("x")).rejects.toThrow();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("no", { status: 401 })),
    );
    await expect(embedQuery("x")).rejects.toThrow(/401/);
  });
});
