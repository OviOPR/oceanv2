// Polite HTTP helpers: identifying User-Agent, timeouts, retry with backoff.
const USER_AGENT = "ocean-intelligence-ingest/0.1 (non-commercial research prototype)";

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function fetchWithRetry(
  url: string | URL,
  init: RequestInit = {},
  {
    retries = 3,
    timeoutMs = 120_000,
    backoffMs = 1000,
  }: { retries?: number; timeoutMs?: number; backoffMs?: number } = {},
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        ...init,
        headers: { "user-agent": USER_AGENT, ...init.headers },
        signal: AbortSignal.timeout(timeoutMs),
      });
      // Retry only on rate limiting and server errors.
      if (res.status !== 429 && res.status < 500) return res;
      lastError = new Error(`HTTP ${res.status} from ${new URL(url).host}`);
    } catch (err) {
      lastError = err;
    }
    if (attempt < retries) await sleep(backoffMs * 2 ** attempt);
  }
  throw lastError;
}

export async function fetchJson<T = unknown>(url: string | URL, init?: RequestInit): Promise<T> {
  const res = await fetchWithRetry(url, init);
  if (!res.ok) {
    const body = (await res.text()).slice(0, 300);
    throw new Error(`HTTP ${res.status} from ${new URL(url).host}: ${body}`);
  }
  return (await res.json()) as T;
}
