import { describe, expect, it } from "vitest";
import { citedSourceUrls, gradeCase } from "./grade";

const sources = [{ source_name: "OBIS", source_url: "https://obis.org/dataset/x" }];

describe("eval grading", () => {
  it("counts only citations of tool-returned URLs", () => {
    expect(
      citedSourceUrls("[OBIS](https://obis.org/dataset/x) [made up](https://example.com)", sources),
    ).toEqual(["https://obis.org/dataset/x"]);
  });

  it("passes a cited, status-labelled answer", () => {
    const g = gradeCase(
      { id: "a", question: "q", expect: { tools_any: ["query_map_data"], cites: true } },
      {
        text: "Seen 3 times ([OBIS](https://obis.org/dataset/x), confirmed, 80%).",
        toolCalls: [{ name: "query_map_data", input: {} }],
        sources,
      },
    );
    expect(g).toEqual({ pass: true, failures: [] });
  });

  it("fails an uncited answer and a missing refusal", () => {
    expect(
      gradeCase(
        { id: "a", question: "q", expect: { cites: true } },
        { text: "Lots of fish.", toolCalls: [], sources },
      ).pass,
    ).toBe(false);
    expect(
      gradeCase(
        { id: "b", question: "q", expect: { refuses: true } },
        { text: "About 400,000 tonnes.", toolCalls: [], sources: [] },
      ).pass,
    ).toBe(false);
    expect(
      gradeCase(
        { id: "c", question: "q", expect: { refuses: true } },
        { text: "The dataset does not cover this.", toolCalls: [], sources: [] },
      ).pass,
    ).toBe(true);
  });
});
