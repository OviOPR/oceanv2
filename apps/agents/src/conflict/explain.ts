import type Anthropic from "@anthropic-ai/sdk";
import { costUsd } from "../agents/framework/pricing";
// Public-facing text stays on Opus; only extraction moved to Sonnet (compared 2026-12-05).
export const EXPLAIN_MODEL = "claude-opus-5-5";
import { unsupportedNumbers, type ImpactEstimate } from "./impact";

const SYSTEM = `You write short, neutral explanations of maritime incidents for a public map.

Write 3–5 sentences in plain English using ONLY the JSON facts you are given:
1. What happened, where and when, and to which vessel, attributed to the sources ("According to …").
2. The verification status in plain words (corroborated by N independent credible sources, or unverified).
3. The ecological impact ESTIMATE: say clearly it is an estimate, give the nearest protected area and distance, the cargo hazard class, and whether a spill was reported. If the cargo or spill volume is unknown, say so.

Hard rules: every number you write must appear in the facts. Do not estimate, round into new figures, convert units or add context from outside knowledge. Do not speculate about who is responsible. Output only the explanation text.`;

/** Plain template used when the model's text fails the number check. */
export function templateExplanation(facts: {
  incident: Record<string, unknown>;
  impact: ImpactEstimate;
}): string {
  const i = facts.incident;
  const n = facts.impact.nearest_protected_area;
  const vessel = i.vessel_name
    ? `the ${i.vessel_type ?? "vessel"} ${i.vessel_name}`
    : `a ${i.vessel_type ?? "vessel"}`;
  const status =
    i.status === "corroborated"
      ? `Corroborated by ${i.credible_sources} independent credible sources.`
      : "Unverified: not yet confirmed by two independent credible sources.";
  const where = n
    ? n.inside
      ? `inside ${n.name}`
      : `${n.distance_km} km from ${n.name}`
    : "with no protected area found nearby";
  const spill =
    i.spill_reported === true
      ? "A spill was reported."
      : i.spill_reported === false
        ? "No spill was reported."
        : "No spill information was reported.";
  return `A ${String(i.incident_type).replaceAll("_", " ")} incident involving ${vessel} was reported${i.occurred_date ? ` on ${i.occurred_date}` : ""}${i.location_text ? ` near ${i.location_text}` : ""}. ${status} Impact estimate: the reported position is ${where}; cargo hazard is ${facts.impact.cargo.hazard}. ${spill}`;
}

export async function explainIncident(
  client: Anthropic,
  facts: { incident: Record<string, unknown>; impact: ImpactEstimate },
): Promise<{
  text: string;
  usedTemplate: boolean;
  cost: number;
  usage: { input_tokens: number; output_tokens: number };
}> {
  let cost = 0;
  const usage = { input_tokens: 0, output_tokens: 0 };
  let feedback = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await client.beta.messages.create({
      model: EXPLAIN_MODEL,
      max_tokens: 1500,
      output_config: { effort: "low" },
      system: SYSTEM,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      messages: [{ role: "user", content: `Facts (JSON):\n${JSON.stringify(facts)}${feedback}` }],
    });
    cost += costUsd(EXPLAIN_MODEL, res.usage);
    usage.input_tokens += res.usage.input_tokens;
    usage.output_tokens += res.usage.output_tokens;
    const text = res.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join(" ")
      .trim();
    const bad = unsupportedNumbers(text, facts);
    if (text && res.stop_reason !== "refusal" && bad.length === 0)
      return { text, usedTemplate: false, cost, usage };
    feedback = `\n\nYour previous draft contained numbers that are not in the facts (${bad.join(", ")}). Rewrite it using only numbers from the facts.`;
  }
  return { text: templateExplanation(facts), usedTemplate: true, cost, usage };
}
