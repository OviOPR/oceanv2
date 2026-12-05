"use client";

import dynamic from "next/dynamic";

// MapLibre/deck.gl need the browser (WebGL), so skip server rendering.
const MapExplorer = dynamic(() => import("./MapExplorer"), {
  ssr: false,
  loading: () => (
    <div className="text-ink/70 grid h-full place-items-center text-sm">Loading map…</div>
  ),
});

/** `updated`: when the news agents last synced, e.g. "12 h ago" (null if unknown). */
export function MapLoader({ updated }: { updated?: string | null }) {
  return <MapExplorer updated={updated} />;
}
