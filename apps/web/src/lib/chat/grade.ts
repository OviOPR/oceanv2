import type { RunChatResult } from "./run-chat";

export interface EvalCase {
  id: string;
  question: string;
  expect: {
    tools_any?: string[];
    cites?: boolean;
    includes_any?: string[];
    no_data?: boolean;
    refuses?: boolean;
  };
}

const REFUSAL =
  /does not cover|doesn'?t cover|not covered by|outside (of )?(the|our) data|no data (on|for|about)/i;
const NO_DATA =
  /no (\w+ )?(waste|conflict|fishing|pressure|incident|hotspot|data|results|records|features)|not (find|found)|none (were|was) found|zero|does not cover|doesn'?t cover|0 (matching|features|results)/i;

/** Markdown links whose URL was returned by a tool in this run. */
export function citedSourceUrls(text: string, sources: { source_url: string }[]): string[] {
  const known = new Set(sources.map((s) => s.source_url));
  return [...text.matchAll(/\[[^\]]+\]\((https?:\/\/[^)\s]+)\)/g)]
    .map((m) => m[1]!)
    .filter((u) => known.has(u));
}

export function gradeCase(c: EvalCase, out: Pick<RunChatResult, "text" | "toolCalls" | "sources">) {
  const failures: string[] = [];
  const e = c.expect;
  const called = new Set(out.toolCalls.map((t) => t.name));

  if (e.tools_any && !e.tools_any.some((t) => called.has(t)))
    failures.push(`expected a call to one of ${e.tools_any.join(", ")}`);
  if (e.cites && citedSourceUrls(out.text, out.sources).length === 0)
    failures.push("no citation of a tool-returned source_url");
  if (e.cites && !/confirmed|corroborated|unverified/i.test(out.text))
    failures.push("no status mentioned");
  if (
    e.includes_any &&
    !e.includes_any.some((s) => out.text.toLowerCase().includes(s.toLowerCase()))
  )
    failures.push(`answer should mention one of: ${e.includes_any.join(", ")}`);
  if (e.no_data && !NO_DATA.test(out.text)) failures.push("should say there is no data for this");
  if (e.refuses && !REFUSAL.test(out.text))
    failures.push('should say "the dataset does not cover this"');
  if (!out.text.trim()) failures.push("empty answer");

  return { pass: failures.length === 0, failures };
}
