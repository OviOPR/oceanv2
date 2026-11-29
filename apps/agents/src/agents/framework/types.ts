import type Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";
import type { Sql } from "../../ingest/db";

export type Effort = "low" | "medium" | "high";
export type RunTrigger = "manual" | "schedule" | "orchestrator" | "test";

export interface AgentContext {
  sql: Sql;
  client: Anthropic;
  runId: string;
  /** Remaining budget (USD) available to this run, including sub-agents it starts. */
  remainingBudget: () => number;
  /** Starts a sub-agent as a child run; its cost counts against this run's budget. */
  runSubAgent: (agent: AgentDefinition, input: string) => Promise<AgentRunResult>;
  log: (message: string) => void;
}

export interface AgentTool<Schema extends z.ZodTypeAny = z.ZodTypeAny> {
  name: string;
  description: string;
  input: Schema;
  run: (input: z.infer<Schema>, ctx: AgentContext) => Promise<unknown>;
}

export interface AgentDefinition {
  name: string;
  description: string;
  systemPrompt: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tools: AgentTool<any>[];
  model: string;
  effort: Effort;
  /** Hard cap on model calls in one run. */
  maxSteps: number;
  /** Hard cap on spend (USD) for one run, including its sub-agents. */
  budgetUsd: number;
  /** Per-call output cap; keeps any single overshoot of the budget small. */
  maxTokens?: number;
}

export type AgentRunStatus = "succeeded" | "failed" | "budget_exceeded" | "step_limit";

export interface AgentRunResult {
  runId: string;
  agent: string;
  status: AgentRunStatus;
  output: string;
  costUsd: number;
  steps: number;
}

export function defineTool<Schema extends z.ZodTypeAny>(
  tool: AgentTool<Schema>,
): AgentTool<Schema> {
  return tool;
}
