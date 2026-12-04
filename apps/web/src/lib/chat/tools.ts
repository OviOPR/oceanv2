import type Anthropic from "@anthropic-ai/sdk";
import { MAP_LAYER_IDS, dataStatusSchema, redact } from "@ocean/shared";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Source } from "./types";

type Tool = Anthropic.Beta.BetaTool;

const REGIONS = {
  black_sea: [27.0, 40.5, 42.0, 47.0],
  mediterranean: [-6.0, 30.0, 36.5, 46.0],
} as const satisfies Record<string, readonly [number, number, number, number]>;

const bboxSchema = z
  .tuple([
    z.number().min(-180).max(180),
    z.number().min(-90).max(90),
    z.number().min(-180).max(180),
    z.number().min(-90).max(90),
  ])
  .refine(([a, b, c, d]) => a < c && b < d, "bbox min must be below max");

// ---------------------------------------------------------------------------
// Input schemas (validated before running: streamed tool input is untrusted)
// ---------------------------------------------------------------------------
export const queryMapDataInput = z
  .object({
    layer: z.enum(MAP_LAYER_IDS),
    region: z.enum(["black_sea", "mediterranean"]).optional(),
    bbox: bboxSchema.optional(),
    filters: z
      .object({
        status: dataStatusSchema.optional(),
        min_confidence: z.number().min(0).max(1).optional(),
        text: z.string().max(100).optional(),
        date_from: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
        date_to: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
      })
      .optional(),
    max_features: z.number().int().min(1).max(50).optional(),
  })
  .refine((v) => v.region || v.bbox, "Provide either region or bbox");

export const searchDocumentsInput = z.object({
  query: z.string().min(2).max(500),
  max_results: z.number().int().min(1).max(10).optional(),
});
export const findProtectedAreasInput = z.object({ name: z.string().min(2).max(100) });
export const areaSummaryInput = z.object({ area_id: z.number().int().positive() });
export const findHotspotsInput = z
  .object({
    region: z.enum(["black_sea", "mediterranean"]).optional(),
    bbox: bboxSchema.optional(),
    max_results: z.number().int().min(1).max(20).optional(),
  })
  .refine((v) => v.region || v.bbox, "Provide either region or bbox");
export const getEventInput = z.object({
  layer: z.enum(MAP_LAYER_IDS),
  id: z.number().int().positive(),
});

// ---------------------------------------------------------------------------
// Tool definitions sent to Claude (stable order for prompt caching)
// ---------------------------------------------------------------------------
const bboxJson = {
  type: "array",
  items: { type: "number" },
  minItems: 4,
  maxItems: 4,
  description: "[minLon, minLat, maxLon, maxLat] in WGS84 degrees",
};

export const TOOLS: Tool[] = [
  {
    name: "query_map_data",
    description:
      "Query one map layer inside a region or bounding box. Returns the number of matching features, a breakdown by category, and up to max_features example features with their source_name, source_url, retrieved_at, confidence and status. Layers: protected_areas (WDPA), species (OBIS observations, a sample since 2015), fishing (Global Fishing Watch effort in hours), pressure, waste, conflict.",
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: {
        layer: { type: "string", enum: [...MAP_LAYER_IDS] },
        region: {
          type: "string",
          enum: ["black_sea", "mediterranean"],
          description: "Shortcut instead of bbox",
        },
        bbox: bboxJson,
        filters: {
          type: "object",
          properties: {
            status: { type: "string", enum: ["unverified", "corroborated", "confirmed"] },
            min_confidence: { type: "number", minimum: 0, maximum: 1 },
            text: {
              type: "string",
              description: "Case-insensitive match on names/types (e.g. a species or designation)",
            },
            date_from: {
              type: "string",
              description: "YYYY-MM-DD, on the feature's observation/event date",
            },
            date_to: { type: "string", description: "YYYY-MM-DD" },
          },
        },
        max_features: {
          type: "integer",
          minimum: 1,
          maximum: 50,
          description: "Examples to return (default 15)",
        },
      },
      required: ["layer"],
    },
  },
  {
    name: "search_documents",
    description:
      "Semantic search over the report library. Returns the most relevant passages with document_title, similarity, source_name, source_url, confidence and status. Returns no results when nothing is relevant.",
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string" },
        max_results: { type: "integer", minimum: 1, maximum: 10 },
      },
      required: ["query"],
    },
  },
  {
    name: "find_protected_areas",
    description:
      "Find protected areas by (part of) their name. Returns ids to use with get_area_summary.",
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: { name: { type: "string" } },
      required: ["name"],
    },
  },
  {
    name: "get_area_summary",
    description:
      "Summarise one protected area by id: size, designation, species observed inside (counts, top species), fishing effort and pressures inside, with sources.",
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: { area_id: { type: "integer" } },
      required: ["area_id"],
    },
  },
  {
    name: "get_event",
    description:
      "Get one feature (event, observation or area) by layer and id, with all its details and provenance.",
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: { layer: { type: "string", enum: [...MAP_LAYER_IDS] }, id: { type: "integer" } },
      required: ["layer", "id"],
    },
  },
  {
    name: "find_hotspots",
    description:
      "Find critical points: protected areas (WDPA) inside a region or bounding box where pressures meet protection. Returns the areas ranked by verified pressure points inside them (pressure events, waste hotspots, conflict incidents), then by apparent fishing effort (hours), with area_id (usable with get_area_summary) and provenance. Unverified agent reports are not counted.",
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: {
        region: {
          type: "string",
          enum: ["black_sea", "mediterranean"],
          description: "Shortcut instead of bbox",
        },
        bbox: bboxJson,
        max_results: {
          type: "integer",
          minimum: 1,
          maximum: 20,
          description: "Areas to return (default 10)",
        },
      },
    },
  },
];

export const TOOL_LABELS: Record<string, string> = {
  query_map_data: "Querying map data",
  search_documents: "Searching reports",
  find_protected_areas: "Looking up protected areas",
  get_area_summary: "Summarising area",
  get_event: "Fetching details",
  find_hotspots: "Finding hotspots",
};

// ---------------------------------------------------------------------------
// Execution
// ---------------------------------------------------------------------------
export interface ToolOutput {
  content: unknown;
  sources: Source[];
  isError?: boolean;
}

export interface ToolContext {
  supabase: SupabaseClient;
  embedQuery: (text: string) => Promise<number[]>;
}

type Props = Record<string, unknown>;

const CATEGORY_KEY: Record<(typeof MAP_LAYER_IDS)[number], string> = {
  protected_areas: "designation",
  species: "scientific_name",
  fishing: "gear_type",
  pressure: "type",
  waste: "waste_type",
  conflict: "incident_type",
};
const DATE_KEY: Partial<Record<(typeof MAP_LAYER_IDS)[number], string>> = {
  species: "observed_at",
  fishing: "period_start",
  pressure: "occurred_at",
  waste: "observed_at",
  conflict: "occurred_at",
};

export function sourcesFrom(items: Props[]): Source[] {
  const seen = new Map<string, Source>();
  for (const p of items) {
    if (typeof p.source_url !== "string" || typeof p.source_name !== "string") continue;
    const key = `${p.source_name}|${p.source_url}`;
    if (!seen.has(key)) {
      seen.set(key, {
        source_name: p.source_name,
        source_url: p.source_url,
        status: typeof p.status === "string" ? p.status : undefined,
        confidence: p.confidence === undefined ? undefined : Number(p.confidence),
      });
    }
  }
  return [...seen.values()];
}

/** Filters + summarises map features (pure, unit-tested). */
export function summariseFeatures(
  layer: (typeof MAP_LAYER_IDS)[number],
  features: { id: number; geometry: { type: string; coordinates: unknown }; properties: Props }[],
  filters: z.infer<typeof queryMapDataInput>["filters"] = {},
  maxFeatures = 15,
) {
  const dateKey = DATE_KEY[layer];
  const text = filters.text?.toLowerCase();
  const matching = features.filter(({ properties: p }) => {
    if (filters.status && p.status !== filters.status) return false;
    if (filters.min_confidence !== undefined && Number(p.confidence) < filters.min_confidence)
      return false;
    if (
      text &&
      !Object.values(p).some((v) => typeof v === "string" && v.toLowerCase().includes(text))
    )
      return false;
    const d =
      dateKey && typeof p[dateKey] === "string" ? (p[dateKey] as string).slice(0, 10) : null;
    if (filters.date_from && (!d || d < filters.date_from)) return false;
    if (filters.date_to && (!d || d > filters.date_to)) return false;
    return true;
  });

  const categoryKey = CATEGORY_KEY[layer];
  const counts = new Map<string, number>();
  for (const f of matching) {
    const c = String(f.properties[categoryKey] ?? "unknown");
    counts.set(
      c,
      (counts.get(c) ?? 0) + (layer === "fishing" ? Number(f.properties.intensity) || 0 : 1),
    );
  }
  const breakdown = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([category, value]) => ({
      [categoryKey]: category,
      [layer === "fishing" ? "fishing_hours" : "count"]: Math.round(value * 10) / 10,
    }));

  const examples = matching.slice(0, maxFeatures).map((f) => {
    const { dataset_id: _d, external_id: _e, ...props } = f.properties;
    const point = f.geometry.type === "Point" ? (f.geometry.coordinates as number[]) : null;
    return { ...props, ...(point ? { lon: point[0], lat: point[1] } : {}) };
  });

  return {
    matching: matching.length,
    breakdown,
    examples,
    sources: sourcesFrom(matching.map((f) => f.properties)),
  };
}

async function queryMapData(
  input: z.infer<typeof queryMapDataInput>,
  ctx: ToolContext,
): Promise<ToolOutput> {
  const [minLon, minLat, maxLon, maxLat] = input.bbox ?? REGIONS[input.region!];
  const { data, error } = await ctx.supabase.rpc("map_features", {
    p_layer: input.layer,
    p_min_lon: minLon,
    p_min_lat: minLat,
    p_max_lon: maxLon,
    p_max_lat: maxLat,
    p_limit: 5000,
  });
  if (error) throw new Error("map query failed");
  const fc = data as { features: Parameters<typeof summariseFeatures>[1]; truncated: boolean };
  const s = summariseFeatures(input.layer, fc.features, input.filters, input.max_features ?? 15);
  return {
    content: {
      layer: input.layer,
      bbox: [minLon, minLat, maxLon, maxLat],
      matching_features: s.matching,
      note: fc.truncated
        ? "More than 5000 features in this area; counts cover the first 5000 only."
        : undefined,
      breakdown: s.breakdown,
      examples: s.examples,
    },
    // Cite only sources of the examples shown, to keep the list readable.
    sources: sourcesFrom(s.examples as Props[]),
  };
}

async function searchDocuments(
  input: z.infer<typeof searchDocumentsInput>,
  ctx: ToolContext,
): Promise<ToolOutput> {
  const vector = await ctx.embedQuery(input.query);
  const { data, error } = await ctx.supabase.rpc("search_document_chunks", {
    p_query_embedding: `[${vector.join(",")}]`,
    p_match_count: input.max_results ?? 5,
  });
  if (error) throw new Error("document search failed");
  const rows = (data ?? []) as Props[];
  return {
    content: rows.length
      ? rows.map((r) => ({ ...r, similarity: Math.round(Number(r.similarity) * 1000) / 1000 }))
      : { results: [], note: "No documents in the library matched this query." },
    sources: sourcesFrom(rows),
  };
}

async function findProtectedAreas(
  input: z.infer<typeof findProtectedAreasInput>,
  ctx: ToolContext,
): Promise<ToolOutput> {
  const { data, error } = await ctx.supabase.rpc("find_protected_areas", {
    p_query: input.name,
    p_limit: 10,
  });
  if (error) throw new Error("protected area lookup failed");
  const rows = (data ?? []) as Props[];
  return {
    content: rows.length ? rows : { results: [], note: "No protected area with that name." },
    sources: sourcesFrom(rows),
  };
}

async function getAreaSummary(
  input: z.infer<typeof areaSummaryInput>,
  ctx: ToolContext,
): Promise<ToolOutput> {
  const { data, error } = await ctx.supabase.rpc("area_summary", { p_area_id: input.area_id });
  if (error) throw new Error("area summary failed");
  if (!data)
    return { content: { error: "No protected area with that id is visible." }, sources: [] };
  const summary = data as { area: Props; species?: { sources?: Props[] } };
  return {
    content: summary,
    sources: sourcesFrom([summary.area, ...(summary.species?.sources ?? [])]),
  };
}

async function getEvent(
  input: z.infer<typeof getEventInput>,
  ctx: ToolContext,
): Promise<ToolOutput> {
  const { data, error } = await ctx.supabase.rpc("get_map_feature", {
    p_layer: input.layer,
    p_id: input.id,
  });
  if (error) throw new Error("feature lookup failed");
  if (!data)
    return { content: { error: "No such feature, or it is not visible to you." }, sources: [] };
  const feature = data as { properties: Props };
  return { content: feature, sources: sourcesFrom([feature.properties]) };
}

/** Ranks overlap areas: most verified pressure points first, then fishing hours (pure). */
export function rankHotspots(features: { id: number; properties: Props }[], max = 10) {
  const n = (v: unknown) => Number(v) || 0;
  const rows = features.map(({ id, properties: p }) => ({
    area_id: id,
    name: p.name,
    designation: p.designation,
    iucn_category: p.iucn_category,
    pressure_count: n(p.pressure_count),
    pressure_events: n(p.pressure_events),
    waste_hotspots: n(p.waste_hotspots),
    conflict_incidents: n(p.conflict_incidents),
    fishing_hours: n(p.fishing_hours),
    source_name: p.source_name,
    source_url: p.source_url,
    status: p.status,
    confidence: p.confidence,
  }));
  rows.sort((a, b) => b.pressure_count - a.pressure_count || b.fishing_hours - a.fishing_hours);
  return {
    total: rows.length,
    with_pressure_points: rows.filter((r) => r.pressure_count > 0).length,
    top: rows.slice(0, max),
  };
}

async function findHotspots(
  input: z.infer<typeof findHotspotsInput>,
  ctx: ToolContext,
): Promise<ToolOutput> {
  const [minLon, minLat, maxLon, maxLat] = input.bbox ?? REGIONS[input.region!];
  const { data, error } = await ctx.supabase.rpc("overlap_pressure_protection", {
    p_min_lon: minLon,
    p_min_lat: minLat,
    p_max_lon: maxLon,
    p_max_lat: maxLat,
  });
  if (error) throw new Error("hotspot query failed");
  const fc = data as { features: { id: number; properties: Props }[]; method?: string };
  const ranked = rankHotspots(fc.features ?? [], input.max_results ?? 10);
  return {
    content: {
      bbox: [minLon, minLat, maxLon, maxLat],
      method: fc.method,
      protected_areas_with_pressure_or_fishing: ranked.total,
      with_verified_pressure_points: ranked.with_pressure_points,
      top: ranked.top,
      note: ranked.total
        ? undefined
        : "No protected area in this view contains verified pressure points or fishing effort.",
    },
    sources: sourcesFrom(ranked.top as Props[]),
  };
}

const RUNNERS = {
  query_map_data: [queryMapDataInput, queryMapData],
  search_documents: [searchDocumentsInput, searchDocuments],
  find_protected_areas: [findProtectedAreasInput, findProtectedAreas],
  get_area_summary: [areaSummaryInput, getAreaSummary],
  get_event: [getEventInput, getEvent],
  find_hotspots: [findHotspotsInput, findHotspots],
} as const;

export async function runTool(name: string, input: unknown, ctx: ToolContext): Promise<ToolOutput> {
  const entry = RUNNERS[name as keyof typeof RUNNERS];
  if (!entry) return { content: { error: `Unknown tool ${name}` }, sources: [], isError: true };
  const [schema, run] = entry;
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return {
      content: { error: "Invalid input", issues: parsed.error.issues.map((i) => i.message) },
      sources: [],
      isError: true,
    };
  }
  try {
    return await (run as (i: unknown, c: ToolContext) => Promise<ToolOutput>)(parsed.data, ctx);
  } catch (err) {
    console.error(
      `[chat] tool ${name} failed:`,
      redact(err instanceof Error ? err.message : String(err)),
    );
    return {
      content: { error: "The data service failed; try again." },
      sources: [],
      isError: true,
    };
  }
}
