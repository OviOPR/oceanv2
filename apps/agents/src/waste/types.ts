/** One raw item from any source, before analysis. Text is untrusted. */
export interface RawItem {
  sourceKey: string;
  sourceName: string;
  url: string;
  title: string;
  content: string;
  publishedAt: string | null;
  /** Domain for news, account for social posts: the unit of source independence. */
  publisher: string;
  language: string | null;
  hasMedia: boolean;
}

export interface WasteSource {
  key: string;
  name: string;
  /** Env vars needed; the source is skipped when any is missing. */
  requiredEnv: readonly string[];
  fetch: (opts: { days: number; log: (m: string) => void }) => Promise<RawItem[]>;
}
