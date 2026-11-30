import { bboxSchema } from "@ocean/shared";
import type { NextRequest } from "next/server";
import { badRequest, geoJson, notConfigured, serverError, tooMany } from "@/lib/map/respond";
import { checkRateLimit, POLICIES } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";

/** GET /api/map/overlap?bbox=… → protected areas overlapping pressures (GeoJSON). */
export async function GET(request: NextRequest) {
  const bbox = bboxSchema.safeParse(request.nextUrl.searchParams.get("bbox") ?? "");
  if (!bbox.success) return badRequest(bbox.error.issues[0]?.message ?? "Invalid bbox.");

  const supabase = await createClient();
  if (!supabase) return notConfigured();

  const rl = await checkRateLimit(POLICIES.map(), { userId: null, headers: request.headers });
  if (!rl.allowed) return tooMany(rl.retryAfterSeconds);

  const [minLon, minLat, maxLon, maxLat] = bbox.data;
  const { data, error } = await supabase.rpc("overlap_pressure_protection", {
    p_min_lon: minLon,
    p_min_lat: minLat,
    p_max_lon: maxLon,
    p_max_lat: maxLat,
  });
  if (error) return serverError("overlap_pressure_protection", error);
  return geoJson(data);
}
