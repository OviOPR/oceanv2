import { describe, expect, it } from "vitest";
import { parseInline, parseMarkdown } from "./markdown";

describe("parseInline", () => {
  it("parses links, bold and code", () => {
    expect(parseInline("See [WDPA](https://www.protectedplanet.net/1), **95%** and `id`.")).toEqual(
      [
        { type: "text", text: "See " },
        { type: "link", text: "WDPA", href: "https://www.protectedplanet.net/1" },
        { type: "text", text: ", " },
        { type: "bold", text: "95%" },
        { type: "text", text: " and " },
        { type: "code", text: "id" },
        { type: "text", text: "." },
      ],
    );
  });

  it("parses italics (species names) but not mid-word underscores", () => {
    expect(parseInline("*Larus michahellis*: 79")).toEqual([
      { type: "italic", text: "Larus michahellis" },
      { type: "text", text: ": 79" },
    ]);
    expect(parseInline("snake_case_name")).toEqual([{ type: "text", text: "snake_case_name" }]);
    expect(parseInline("**bold** and *it*").map((i) => i.type)).toEqual(["bold", "text", "italic"]);
  });

  it("refuses non-http links (no javascript: URLs)", () => {
    expect(parseInline("[click](javascript:alert(1))")[0]).toMatchObject({ type: "text" });
  });
});

describe("parseMarkdown", () => {
  it("groups lists and paragraphs", () => {
    const blocks = parseMarkdown("Intro line\ncontinued.\n\n- one\n- two\n\n1. first\n2. second");
    expect(blocks.map((b) => b.type)).toEqual(["paragraph", "list", "list"]);
    expect(blocks[1]).toMatchObject({ ordered: false });
    expect(blocks[2]).toMatchObject({ ordered: true });
  });
});
