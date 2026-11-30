// Fails if a real-looking secret is committed to the repository.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../..");

const SECRET_PATTERNS: [string, RegExp][] = [
  ["Anthropic API key", /sk-ant-(api|admin)\d{2}-[A-Za-z0-9_-]{20,}/],
  ["JWT (e.g. Supabase key)", /eyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{20,}/],
  ["Google API key", /AIza[0-9A-Za-z_-]{35}/],
  ["Private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
];

function trackedFiles(): string[] {
  try {
    return execFileSync("git", ["ls-files", "-co", "--exclude-standard"], {
      cwd: ROOT,
      encoding: "utf8",
    })
      .split("\n")
      .filter((f) => f && !f.endsWith(".pdf") && !f.endsWith("pnpm-lock.yaml"));
  } catch {
    return [];
  }
}

describe("repository secrets", () => {
  it("contains no committed secrets", () => {
    const files = trackedFiles();
    expect(files.length).toBeGreaterThan(10);
    const hits: string[] = [];
    for (const file of files) {
      let text: string;
      try {
        text = readFileSync(resolve(ROOT, file), "utf8");
      } catch {
        continue;
      }
      for (const [name, re] of SECRET_PATTERNS) if (re.test(text)) hits.push(`${file}: ${name}`);
    }
    expect(hits).toEqual([]);
  });

  it("keeps .env.local out of git", () => {
    expect(trackedFiles()).not.toContain(".env.local");
    expect(readFileSync(resolve(ROOT, ".gitignore"), "utf8")).toMatch(/^\.env\.local$/m);
  });
});
