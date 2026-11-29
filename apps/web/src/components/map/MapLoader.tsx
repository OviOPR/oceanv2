"use client";

import dynamic from "next/dynamic";

// MapLibre/deck.gl need the browser (WebGL), so skip server rendering.
const MapExplorer = dynamic(() => import("./MapExplorer"), {
  ssr: false,
  loading: () => (
    <div className="text-foam/70 grid h-full place-items-center text-sm">Loading map…</div>
  ),
});

export function MapLoader() {
  return <MapExplorer />;
}
