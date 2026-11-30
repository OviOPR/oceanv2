import { bboxSchema, mapLayerIdSchema } from "@ocean/shared";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { badRequest, geoJson, notConfigured, serverError, tooMany } from "@/lib/map/respond";
import { checkRateLimit, POLICIES } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";

const querySchema = z.object({
  bbox: bboxSchema,
  limit: z.coerce.number().int().min(1).max(20000).default(10000),
});

/** GET /api/map/:layer?bbox=minLon,minLat,maxLon,maxLat[&limit=n] → GeoJSON */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ layer: string }> },
) {
  const layer = mapLayerIdSchema.safeParse((await params).layer);
  if (!layer.success) return badRequest("Unknown layer.");

  const query = querySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!query.success) return badRequest(query.error.issues[0]?.message ?? "Invalid query.");

  // Uses the caller's session, so RLS decides which rows are visible.
  const supabase = await createClient();
  if (!supabase) return notConfigured();

  const rl = await checkRateLimit(POLICIES.map(), { userId: null, headers: request.headers });
  if (!rl.allowed) return tooMany(rl.retryAfterSeconds);

  const [minLon, minLat, maxLon, maxLat] = query.data.bbox;
  const { data, error } = await supabase.rpc("map_features", {
    p_layer: layer.data,
    p_min_lon: minLon,
    p_min_lat: minLat,
    p_max_lon: maxLon,
    p_max_lat: maxLat,
    p_limit: query.data.limit,
  });
  if (error) return serverError(`map_features(${layer.data})`, error);
  return geoJson(data);
}
