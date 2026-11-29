import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { chunkText, normaliseText } from "./chunk";
import { extractText } from "./extract";
import { manifestSchema } from "./manifest";

describe("chunkText", () => {
  it("keeps short text in one chunk", () => {
    expect(chunkText("One paragraph.\n\nAnother one.")).toEqual(["One paragraph.\nAnother one."]);
  });

  it("splits long text with overlap and no oversized chunks", () => {
    const text = Array.from({ length: 60 }, (_, i) => `Sentence number ${i} about the sea.`).join(
      " ",
    );
    const chunks = chunkText(text, 300, 60);
    expect(chunks.length).toBeGreaterThan(3);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(300 + 60);
    // Overlap: the end of one chunk reappears at the start of the next.
    const tail = chunks[0]!.slice(-30).split(" ").slice(-2).join(" ");
    expect(chunks[1]).toContain(tail);
  });

  it("normalises whitespace", () => {
    expect(normaliseText("a  b\r\n\n\n\nc\t d")).toBe("a b\n\nc d");
  });
});

describe("manifest", () => {
  it("requires provenance for every document", () => {
    expect(manifestSchema.safeParse([{ file: "a.pdf", title: "A" }]).success).toBe(false);
    expect(
      manifestSchema.safeParse([
        {
          file: "a.pdf",
          title: "A",
          source_url: "https://example.org/a",
          source_name: "Example",
          confidence: 0.9,
          status: "confirmed",
        },
      ]).success,
    ).toBe(true);
  });
});

describe("extractText", () => {
  it("reads text from a PDF (synthetic fixture)", async () => {
    const path = fileURLToPath(new URL("./__fixtures__/fixture.pdf", import.meta.url));
    expect(await extractText(path)).toContain("Seagrass meadows in the test lagoon");
  });
});
