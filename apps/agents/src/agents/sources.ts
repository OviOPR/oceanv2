import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";

export interface SourceItem {
  url: string;
  title: string;
  content: string;
  published_at: string | null;
}

export interface AgentSource {
  key: string;
  name: string;
  description: string;
  /** Included in the hourly scheduled discovery (the fixture never is). */
  scheduled: boolean;
  fetch: () => Promise<SourceItem[]>;
}

const feedSchema = z.object({
  items: z.array(
    z.object({
      url: z.string().url(),
      title: z.string(),
      content: z.string(),
      published_at: z.string().nullable(),
    }),
  ),
});

/** Phase 5 dummy source. Real sources (GDELT, RSS, …) are added in Phases 6–7. */
const fixture: AgentSource = {
  key: "fixture",
  name: "Fixture feed (TEST DATA - not real)",
  description: "Three invented items for testing the agent pipeline end to end.",
  scheduled: false,
  fetch: async () => {
    const path = fileURLToPath(new URL("./fixtures/dummy-feed.json", import.meta.url));
    return feedSchema.parse(JSON.parse(await readFile(path, "utf8"))).items;
  },
};

export const AGENT_SOURCES: Record<string, AgentSource> = { [fixture.key]: fixture };
