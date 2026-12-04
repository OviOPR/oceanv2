import { z } from "zod";

/** Map layers served by GET /api/map/[layer]. Order = order in the layer panel. */
export const MAP_LAYER_IDS = [
  "protected_areas",
  "species",
  "fishing",
  "pressure",
  "waste",
  "conflict",
] as const;
export const mapLayerIdSchema = z.enum(MAP_LAYER_IDS);
export type MapLayerId = z.infer<typeof mapLayerIdSchema>;

/** [minLon, minLat, maxLon, maxLat] */
export type BBox = [number, number, number, number];

/** Parses "minLon,minLat,maxLon,maxLat", clamping to valid WGS84 ranges. */
export const bboxSchema = z.string().transform((s, ctx) => {
  const parts = s.split(",").map((p) => Number(p.trim()));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "bbox must be 4 numbers" });
    return z.NEVER;
  }
  const [minLon, minLat, maxLon, maxLat] = parts as BBox;
  const clamped: BBox = [
    Math.max(-180, minLon),
    Math.max(-90, minLat),
    Math.min(180, maxLon),
    Math.min(90, maxLat),
  ];
  if (clamped[0] >= clamped[2] || clamped[1] >= clamped[3]) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "bbox min must be below max" });
    return z.NEVER;
  }
  return clamped;
});

/** Layers a map view can show: the data layers plus the pressure × protection overlap. */
export const MAP_VIEW_LAYER_IDS = [...MAP_LAYER_IDS, "overlap"] as const;
export type MapViewLayerId = (typeof MAP_VIEW_LAYER_IDS)[number];

/**
 * What the user sees on the map, sent with a chat question from the map page
 * so the assistant can answer "what's here?". Validated at the API boundary.
 */
export const mapContextSchema = z.object({
  bbox: z
    .tuple([
      z.number().min(-180).max(180),
      z.number().min(-90).max(90),
      z.number().min(-180).max(180),
      z.number().min(-90).max(90),
    ])
    .refine(([a, b, c, d]) => a < c && b < d, "bbox min must be below max"),
  layers: z.array(z.enum(MAP_VIEW_LAYER_IDS)).max(MAP_VIEW_LAYER_IDS.length),
  selected: z
    .object({
      layer: z.enum(MAP_VIEW_LAYER_IDS),
      id: z.number().int().positive(),
      title: z.string().max(200),
    })
    .optional(),
});
export type MapContext = z.infer<typeof mapContextSchema>;
