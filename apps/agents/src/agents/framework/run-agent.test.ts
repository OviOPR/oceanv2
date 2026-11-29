import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { Sql } from "../../ingest/db";
import { costUsd } from "./pricing";
import { runAgent, toolDefinitions } from "./run-agent";
import { defineTool, type AgentDefinition } from "./types";

// --- Fakes -----------------------------------------------------------------
interface Recorded {
  query: string;
  values: unknown[];
}

function fakeSql() {
  const calls: Recorded[] = [];
  let runCounter = 0;
  const sql = ((strings: TemplateStringsArray | Record<string, unknown>, ...values: unknown[]) => {
    if (!Array.isArray(strings)) return { __object: strings }; // sql({...}) helper
    const query = (strings as TemplateStringsArray).join("?");
    calls.push({ query, values });
    if (query.includes("insert into public.agent_runs"))
      return Promise.resolve([{ id: `run-${++runCounter}` }]);
    return Promise.resolve([]);
  }) as unknown as Sql;
  (sql as unknown as { json: (v: unknown) => unknown }).json = (v) => v;
  return { sql, calls };
}

type Reply = {
  tool?: { name: string; input: unknown };
  text?: string;
  usage?: Partial<Anthropic.Beta.BetaUsage>;
};

function fakeClient(replies: Reply[]) {
  let i = 0;
  const requests: unknown[] = [];
  const client = {
    beta: {
      messages: {
        create: async (params: unknown) => {
          requests.push(params);
          const r = replies[Math.min(i++, replies.length - 1)]!;
          const content = [
            ...(r.text ? [{ type: "text", text: r.text }] : []),
            ...(r.tool
              ? [{ type: "tool_use", id: `tu-${i}`, name: r.tool.name, input: r.tool.input }]
              : []),
          ];
          return {
            content,
            stop_reason: r.tool ? "tool_use" : "end_turn",
            usage: {
              input_tokens: 1000,
              output_tokens: 100,
              cache_read_input_tokens: 0,
              cache_creation_input_tokens: 0,
              ...r.usage,
            },
          };
        },
      },
    },
  };
  return { client: client as unknown as Anthropic, requests };
}

const echo = defineTool({
  name: "echo",
  description: "Echo a word",
  input: z.object({ word: z.string() }),
  run: async ({ word }) => ({ echoed: word }),
});

const agent = (over: Partial<AgentDefinition> = {}): AgentDefinition => ({
  name: "test",
  description: "test agent",
  systemPrompt: "test",
  tools: [echo],
  model: "claude-opus-5-5",
  effort: "low",
  maxSteps: 5,
  budgetUsd: 1,
  ...over,
});

const quiet = () => {};

// --- Tests -----------------------------------------------------------------
describe("runAgent", () => {
  it("runs tools until the model stops, logging every step", async () => {
    const { sql, calls } = fakeSql();
    const { client } = fakeClient([
      { tool: { name: "echo", input: { word: "hi" } } },
      { text: "done" },
    ]);
    const r = await runAgent(agent(), "go", { sql, client, trigger: "test", log: quiet });
    expect(r).toMatchObject({ status: "succeeded", output: "done", steps: 2 });
    const stepInserts = calls.filter((c) => c.query.includes("insert into public.agent_steps"));
    expect(stepInserts).toHaveLength(3); // model, tool, model
    expect(calls.at(-1)!.query).toContain("update public.agent_runs");
  });

  it("stops at the step limit", async () => {
    const { sql } = fakeSql();
    const { client, requests } = fakeClient([{ tool: { name: "echo", input: { word: "again" } } }]);
    const r = await runAgent(agent({ maxSteps: 3 }), "loop", {
      sql,
      client,
      trigger: "test",
      log: quiet,
    });
    expect(r.status).toBe("step_limit");
    expect(requests).toHaveLength(3);
  });

  it("stops when the budget is spent", async () => {
    const { sql } = fakeSql();
    // Each call: 1000 in + 100 out = $0.006 on Opus 5.5.
    const { client, requests } = fakeClient([{ tool: { name: "echo", input: { word: "x" } } }]);
    const r = await runAgent(agent({ budgetUsd: 0.01, maxSteps: 50 }), "loop", {
      sql,
      client,
      trigger: "test",
      log: quiet,
    });
    expect(r.status).toBe("budget_exceeded");
    expect(requests).toHaveLength(2);
    expect(r.costUsd).toBeCloseTo(0.012, 5);
  });

  it("returns invalid tool input to the model as an error instead of running the tool", async () => {
    const { sql, calls } = fakeSql();
    const { client, requests } = fakeClient([
      { tool: { name: "echo", input: { nope: 1 } } },
      { text: "ok" },
    ]);
    await runAgent(agent(), "go", { sql, client, trigger: "test", log: quiet });
    const toolStep = calls.find(
      (c) =>
        c.query.includes("agent_steps") && JSON.stringify(c.values).includes('"is_error":true'),
    );
    expect(toolStep).toBeDefined();
    const second = requests[1] as { messages: { content: { is_error?: boolean }[] }[] };
    expect(second.messages.at(-1)!.content[0]!.is_error).toBe(true);
  });

  it("caps a sub-agent at the parent's remaining budget and charges it to the parent", async () => {
    const { sql } = fakeSql();
    const child = agent({ name: "child", budgetUsd: 10 });
    const spawn = defineTool({
      name: "spawn",
      description: "run child",
      input: z.object({}),
      run: async (_i, ctx) => ctx.runSubAgent(child, "child task"),
    });
    const { client } = fakeClient([
      { tool: { name: "spawn", input: {} } },
      { text: "child done" },
      { text: "parent done" },
    ]);
    const r = await runAgent(agent({ tools: [spawn], budgetUsd: 0.05 }), "go", {
      sql,
      client,
      trigger: "test",
      log: quiet,
    });
    // parent call + child call + parent call = 3 x $0.006
    expect(r.costUsd).toBeCloseTo(0.018, 5);
    expect(r.status).toBe("succeeded");
  });

  it("sends tools as JSON Schema without $schema", () => {
    const [def] = toolDefinitions(agent());
    expect(def).toMatchObject({
      name: "echo",
      input_schema: { type: "object", required: ["word"] },
    });
    expect(def!.input_schema).not.toHaveProperty("$schema");
  });
});

describe("costUsd", () => {
  it("prices Opus 5.5 tokens including cache reads", () => {
    expect(costUsd("claude-opus-5-5", { input_tokens: 1_000_000, output_tokens: 0 })).toBe(4);
    expect(
      costUsd("claude-opus-5-5", {
        input_tokens: 0,
        output_tokens: 1_000_000,
        cache_read_input_tokens: 1_000_000,
      }),
    ).toBeCloseTo(20.2);
  });
  it("refuses unknown models rather than guessing", () => {
    expect(() => costUsd("unknown-model", { input_tokens: 1, output_tokens: 1 })).toThrow();
  });
});
