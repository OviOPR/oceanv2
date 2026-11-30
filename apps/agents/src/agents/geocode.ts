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

/**
 * Simpler variants of a place description, most specific first:
 * "Seabed off Varna, Bulgaria" -> ["Seabed off Varna, Bulgaria", "Varna, Bulgaria"].
 * Only ever shortens the text the source gave; never adds places.
 */
export function placeVariants(text: string): string[] {
  const variants = [text.trim()];
  const relative = text.replace(
    /^.*?\b(?:off|near|outside|north of|south of|east of|west of|close to|by)\s+/i,
    "",
  );
  if (relative !== text) variants.push(relative.trim());
  const parts = text
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  for (let i = 1; i < parts.length - 1; i++) variants.push(parts.slice(i).join(", "));
  return [...new Set(variants)].filter((v) => v.length >= 2);
}

/** Tries placeVariants in order; returns the first hit (still 1 request/second). */
export async function geocodeWithFallback(text: string): Promise<GeocodeResult | null> {
  for (const variant of placeVariants(text).slice(0, 3)) {
    const hit = await geocode(variant);
    if (hit) return hit;
  }
  return null;
}
