import { z } from "zod";
import { fetchJson, sleep } from "../ingest/http";

// Nominatim (OpenStreetMap) usage policy: max 1 request/second, identify the
// application, cache results. https://operations.osmfoundation.org/policies/nominatim/
const cache = new Map<string, GeocodeResult | null>();
let lastCall = 0;

export interface GeocodeResult {
  lon: number;
  lat: number;
  display_name: string;
}

const resultSchema = z.array(
  z.object({ lat: z.string(), lon: z.string(), display_name: z.string() }),
);

export async function geocode(query: string): Promise<GeocodeResult | null> {
  const key = query.trim().toLowerCase();
  if (cache.has(key)) return cache.get(key)!;
  const wait = lastCall + 1100 - Date.now();
  if (wait > 0) await sleep(wait);
  lastCall = Date.now();

  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", query);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "1");
  const [hit] = resultSchema.parse(await fetchJson(url, { headers: { "accept-language": "en" } }));
  const result = hit
    ? { lon: Number(hit.lon), lat: Number(hit.lat), display_name: hit.display_name }
    : null;
  cache.set(key, result);
  return result;
}
