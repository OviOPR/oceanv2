// Removes secrets from text and objects before they are logged or stored
// (server logs, agent_steps, sources.last_run_message, agent_runs.error).

const PATTERNS: [RegExp, string][] = [
  [/sk-ant-[A-Za-z0-9_-]{8,}/g, "sk-ant-[REDACTED]"], // Anthropic keys
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, "[REDACTED_JWT]"], // Supabase keys, sessions
  [/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, "$1 [REDACTED]"],
  [
    /\b(postgres(?:ql)?|mysql|redis|amqp|https?):\/\/([^:/\s@]+):([^@\s]+)@/gi,
    "$1://$2:[REDACTED]@",
  ], // credentials in URLs
  [
    /([?&](?:key|api_key|apikey|token|access_token|password|secret|signature)=)[^&\s"']+/gi,
    "$1[REDACTED]",
  ],
  [/\b(sb_secret_|sb_publishable_)[A-Za-z0-9_-]{8,}/g, "$1[REDACTED]"],
];

const SECRET_KEY = /pass(word)?|secret|token|api[-_]?key|authorization|cookie|service[-_]?role/i;

export function redactText(text: string): string {
  return PATTERNS.reduce((t, [re, sub]) => t.replace(re, sub), text);
}

/** Deep-redacts strings and any field whose name looks secret. */
export function redact<T>(value: T, depth = 0): T {
  if (depth > 8) return value;
  if (typeof value === "string") return redactText(value) as T;
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1)) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SECRET_KEY.test(k) && v != null && v !== "" ? "[REDACTED]" : redact(v, depth + 1);
    }
    return out as T;
  }
  return value;
}

/**
 * Sentry `dataCollection` (SDK 11+): collect no user info, cookies, headers,
 * bodies, query strings, GenAI prompts/outputs or local variables. Replaces
 * the old `sendDefaultPii: false`, whose v11 defaults would collect most of these.
 */
export const SENTRY_DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [] as never[],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
};
