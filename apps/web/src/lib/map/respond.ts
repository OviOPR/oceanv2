import { redact } from "@ocean/shared";
import { NextResponse } from "next/server";

export function badRequest(message: string) {
  return NextResponse.json({ error: message }, { status: 400 });
}

export function geoJson(body: unknown) {
  return NextResponse.json(body, {
    headers: {
      "content-type": "application/geo+json",
      // Private: analysts see more rows than the public, so never share caches.
      "cache-control": "private, max-age=60",
    },
  });
}

export function serverError(context: string, error: unknown) {
  // Log details server-side only; never echo database errors to clients.
  console.error(`[api/map] ${context}:`, redact(JSON.stringify(error)));
  return NextResponse.json({ error: "Could not load map data." }, { status: 500 });
}

export const notConfigured = () =>
  NextResponse.json({ error: "Map data is not configured." }, { status: 503 });

export const tooMany = (retryAfterSeconds: number) =>
  NextResponse.json(
    { error: "Too many map requests. Please slow down." },
    { status: 429, headers: { "retry-after": String(retryAfterSeconds) } },
  );
