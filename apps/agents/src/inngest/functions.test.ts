import { describe, expect, it } from "vitest";
import { AGENT_SOURCES } from "../agents/sources";
import { functions, schedulesEnabled } from "./functions";

describe("inngest functions", () => {
  it("registers hourly discovery, daily summaries and on-demand runs", () => {
    expect(functions.map((f) => f.id())).toEqual([
      "agents-hourly-discovery",
      "agents-daily-summaries",
      "agents-run-requested",
      "agents-news-pipelines",
    ]);
  });

  it("keeps schedules off unless explicitly enabled", () => {
    expect(schedulesEnabled()).toBe(process.env.AGENT_SCHEDULES_ENABLED === "true");
  });

  it("never schedules the fixture source", () => {
    expect(AGENT_SOURCES.fixture!.scheduled).toBe(false);
  });
});
