import { z } from "zod";

/**
 * The home page "Latest reports" feed: the newest agent-written rows from the
 * waste, conflict and pressure tables, as story cards. Rows are read with the
 * visitor's RLS-scoped client, so the public sees verified rows plus labelled
 * unverified ones (never rejected ones). Unverified items are shown faded and
 * are never counted.
 */

export const FEED_KINDS = ["waste", "conflict", "pressure"] as const;
export type FeedKind = (typeof FEED_KINDS)[number];

export const FEED_KIND_LABEL: Record<FeedKind, string> = {
  waste: "Waste hotspot",
  conflict: "Conflict incident",
  pressure: "Pressure event",
};

export const isFeedKind = (v: unknown): v is FeedKind =>
  typeof v === "string" && (FEED_KINDS as readonly string[]).includes(v);

const provenance = {
  id: z.number(),
  status: z.enum(["unverified", "corroborated", "confirmed"]),
  review_status: z.enum(["pending", "approved", "rejected"]).nullable(),
  confidence: z.coerce.number(),
  source_name: z.string(),
  source_url: z.string(),
  retrieved_at: z.string(),
  location_text: z.string().nullable(),
  explanation: z.string().nullable(),
  description: z.string().nullable(),
};

export const wasteRowSchema = z.object({
  ...provenance,
  waste_type: z.string(),
  observed_at: z.string().nullable(),
  last_observed: z.string().nullable(),
  source_count: z.number(),
});
export const conflictRowSchema = z.object({
  ...provenance,
  incident_type: z.string(),
  vessel_name: z.string().nullable(),
  occurred_at: z.string().nullable(),
  source_count: z.number(),
});
export const pressureRowSchema = z.object({
  ...provenance,
  type: z.string(),
  severity: z.string(),
  occurred_at: z.string().nullable(),
});

/** Columns each table query selects (kept next to the schemas so they match). */
export const FEED_COLUMNS: Record<FeedKind, string> = {
  waste:
    "id,status,review_status,confidence,source_name,source_url,retrieved_at,location_text,explanation,description,waste_type,observed_at,last_observed,source_count",
  conflict:
    "id,status,review_status,confidence,source_name,source_url,retrieved_at,location_text,explanation,description,incident_type,vessel_name,occurred_at,source_count",
  pressure:
    "id,status,review_status,confidence,source_name,source_url,retrieved_at,location_text,explanation,description,type,severity,occurred_at",
};

export interface FeedItem {
  key: string;
  kind: FeedKind;
  /** Incident, waste or pressure type as stored (snake_case), for the card icon. */
  type: string;
  title: string;
  summary: string | null;
  location: string | null;
  /** When it happened (or was last observed), else when it was retrieved. ISO string. */
  date: string;
  status: "unverified" | "corroborated" | "confirmed";
  unverified: boolean;
  confidence: number;
  sourceName: string;
  sourceUrl: string;
  sourceCount: number;
}

const words = (v: string) => {
  const s = v.replaceAll("_", " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** First sentence-ish chunk, so cards stay short. */
export function clip(text: string | null, max = 180): string | null {
  if (!text) return null;
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 20)).replace(/[,;:.\s]+$/, "")}…`;
}

/**
 * Geocoder addresses are long ("Approach to the Port of Odesa, Слобідка-Балтівка,
 * Peresypskyi Raion, …, 65042, Ukraine"): keep the place and the country.
 */
export function shortPlace(text: string | null): string | null {
  if (!text) return null;
  const parts = text
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p && !/^\d[\d\s-]*$/.test(p));
  if (parts.length <= 2) return parts.join(", ") || null;
  return `${parts[0]}, ${parts[parts.length - 1]}`;
}

/** Fixture rows used to test the agents are labelled TEST DATA; the public feed skips them. */
export const isTestData = (sourceName: string) => /test data|fixture/i.test(sourceName);

type Base = z.infer<z.ZodObject<typeof provenance>>;

function base(
  kind: FeedKind,
  type: string,
  r: Base,
  title: string,
  date: string | null,
  sourceCount = 1,
) {
  return {
    key: `${kind}-${r.id}`,
    kind,
    type,
    title,
    summary: clip(r.explanation ?? r.description),
    location: shortPlace(r.location_text),
    date: date ?? r.retrieved_at,
    status: r.status,
    unverified: r.status === "unverified",
    confidence: r.confidence,
    sourceName: r.source_name,
    sourceUrl: r.source_url,
    sourceCount,
  } satisfies FeedItem;
}

/** Parse raw rows per table into feed items; drops rows that fail validation or were rejected. */
export function toFeedItems(rows: Partial<Record<FeedKind, unknown[]>>): FeedItem[] {
  const items: FeedItem[] = [];
  const keep = (r: Base) => r.review_status !== "rejected" && !isTestData(r.source_name);

  for (const raw of rows.waste ?? []) {
    const p = wasteRowSchema.safeParse(raw);
    if (!p.success || !keep(p.data)) continue;
    const r = p.data;
    items.push(
      base(
        "waste",
        r.waste_type,
        r,
        `${words(r.waste_type)} waste`,
        r.last_observed ?? r.observed_at,
        r.source_count,
      ),
    );
  }
  for (const raw of rows.conflict ?? []) {
    const p = conflictRowSchema.safeParse(raw);
    if (!p.success || !keep(p.data)) continue;
    const r = p.data;
    const what = r.incident_type === "other" ? "Maritime incident" : words(r.incident_type);
    items.push(
      base(
        "conflict",
        r.incident_type,
        r,
        r.vessel_name ? `${what}: ${r.vessel_name}` : what,
        r.occurred_at,
        r.source_count,
      ),
    );
  }
  for (const raw of rows.pressure ?? []) {
    const p = pressureRowSchema.safeParse(raw);
    if (!p.success || !keep(p.data)) continue;
    const r = p.data;
    items.push(
      base("pressure", r.type, r, `${words(r.type)} (${r.severity} severity)`, r.occurred_at),
    );
  }

  return items.sort((a, b) => b.date.localeCompare(a.date) || a.key.localeCompare(b.key));
}

/** Only verified items count; unverified ones are shown but never counted. */
export const countVerified = (items: FeedItem[]) => items.filter((i) => !i.unverified).length;

export const formatFeedDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

/**
 * The lead story and the rest: the newest verified report leads when there is
 * one, otherwise the newest report. Order of the rest is kept.
 */
export function splitFeatured(items: FeedItem[]): { featured: FeedItem | null; rest: FeedItem[] } {
  const i = Math.max(
    0,
    items.findIndex((x) => !x.unverified),
  );
  const featured = items[i] ?? null;
  return { featured, rest: items.filter((_, j) => j !== i) };
}
