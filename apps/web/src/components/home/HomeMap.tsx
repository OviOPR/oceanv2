"use client";

import type { MapLayerId } from "@ocean/shared";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import { LAYERS } from "@/lib/map/layers";

// A still, live preview of the map for the home page: real data from the same
// /api/map endpoints (RLS applies), drawn with MapLibre's own layers. It does
// not pan or zoom; the whole card links to /map.
maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

const BASEMAP = "https://tiles.openfreemap.org/styles/positron";
/** Both seas: Gibraltar to the Caucasus. */
const BOUNDS: [number, number, number, number] = [-6, 30, 42, 47.5];
const ATTRIBUTION = "Data: WDPA (UNEP-WCMC & IUCN), OBIS, Nereus agents";

/** What the preview draws, bottom to top, and how many features it asks for. */
const PREVIEW: { id: MapLayerId; limit: number; radius: number }[] = [
  { id: "protected_areas", limit: 600, radius: 0 },
  { id: "species", limit: 1500, radius: 1.6 },
  { id: "waste", limit: 500, radius: 3.5 },
  { id: "pressure", limit: 200, radius: 4 },
  { id: "conflict", limit: 200, radius: 5 },
];

const rgb = (id: MapLayerId) => `rgb(${LAYERS[id].color.join(" ")})`;
/** Unverified agent output is drawn faded, as on the full map. */
const fade = (verified: number, unverified: number) =>
  [
    "case",
    ["==", ["get", "status"], "unverified"],
    unverified,
    verified,
  ] as maplibregl.ExpressionSpecification;

export default function HomeMap() {
  const ref = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!ref.current) return;
    const controller = new AbortController();
    const map = new maplibregl.Map({
      container: ref.current,
      style: BASEMAP,
      bounds: BOUNDS,
      fitBoundsOptions: { padding: 12 },
      interactive: false,
      attributionControl: false,
    });
    // Top right, collapsed: the bottom edge sits under the numbers bar.
    const attribution = new maplibregl.AttributionControl({
      compact: true,
      customAttribution: ATTRIBUTION,
    });
    map.addControl(attribution, "top-right");

    map.on("style.load", () => {
      // Ocean-first look, as on /map, and only country names: a quiet picture.
      for (const layer of map.getStyle().layers ?? []) {
        if (layer.type === "fill" && /water|ocean|sea/i.test(layer.id))
          map.setPaintProperty(layer.id, "fill-color", "#d6eefe");
        if (layer.type === "symbol" && !/country/i.test(layer.id))
          map.setLayoutProperty(layer.id, "visibility", "none");
      }
    });

    map.on("load", () => {
      setReady(true);
      ref.current
        ?.querySelector(".maplibregl-ctrl-attrib")
        ?.classList.remove("maplibregl-compact-show");
      const bbox = BOUNDS.join(",");
      for (const { id, limit, radius } of PREVIEW) {
        fetch(`/api/map/${id}?bbox=${bbox}&limit=${limit}`, { signal: controller.signal })
          .then((r) => (r.ok ? r.json() : null))
          .then((data: GeoJSON.FeatureCollection | null) => {
            if (!data || controller.signal.aborted) return;
            map.addSource(id, { type: "geojson", data });
            // Keep the stacking order of PREVIEW whatever order the fetches finish in.
            const before = PREVIEW.slice(PREVIEW.findIndex((p) => p.id === id) + 1)
              .map((p) => p.id)
              .find((later) => map.getLayer(later));
            if (LAYERS[id].kind === "polygon") {
              map.addLayer(
                {
                  id,
                  type: "fill",
                  source: id,
                  paint: { "fill-color": rgb(id), "fill-opacity": 0.35 },
                },
                before,
              );
            } else {
              map.addLayer(
                {
                  id,
                  type: "circle",
                  source: id,
                  paint: {
                    "circle-radius": radius,
                    "circle-color": rgb(id),
                    "circle-opacity": fade(0.85, 0.35),
                    "circle-stroke-color": "#ffffff",
                    "circle-stroke-width": radius >= 3 ? 1.2 : 0,
                    "circle-stroke-opacity": fade(1, 0.4),
                  },
                },
                before,
              );
            }
          })
          .catch(() => {
            // A missing layer only leaves the preview a little emptier.
          });
      }
    });

    const resize = new ResizeObserver(() => map.resize());
    resize.observe(ref.current);
    return () => {
      controller.abort();
      resize.disconnect();
      map.remove();
    };
  }, []);

  return (
    <div
      ref={ref}
      className={`absolute inset-0 transition-opacity duration-700 ${ready ? "opacity-100" : "opacity-0"}`}
    />
  );
}
