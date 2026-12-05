"use client";

import { MAP_LAYER_IDS, type MapLayerId } from "@ocean/shared";
import type { PickingInfo } from "@deck.gl/core";
import { GeoJsonLayer, IconLayer } from "@deck.gl/layers";
import { MapboxOverlay } from "@deck.gl/mapbox";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "./map-controls.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  isUnverified,
  LAYERS,
  OVERLAP_LAYER,
  UNVERIFIED_ALPHA,
  type LayerConfig,
} from "@/lib/map/layers";
import { timelineBounds, upTo } from "@/lib/map/incidents";
import { markerIconUrl, reportIcon } from "@/lib/icons";
import type { LayerState, MapFeature, MapFeatureCollection, Selection } from "@/lib/map/types";
import { Timeline } from "./Timeline";
import { FeatureDrawer } from "./FeatureDrawer";
import { LayerPanel } from "./LayerPanel";
import { isRegionId, regionAt, REGIONS, type RegionId } from "@/lib/map/regions";
import { askAboutQuestion, toMapContext } from "@/lib/map/context";
import { MAP_EXAMPLE_QUESTIONS } from "@/lib/chat/examples";
import { Chat } from "@/components/chat/Chat";

// Free OpenStreetMap-based vector tiles, no API key (https://openfreemap.org).
// Light and dark basemaps follow the visitor's system appearance.
const BASEMAP = {
  light: "https://tiles.openfreemap.org/styles/positron",
  dark: "https://tiles.openfreemap.org/styles/dark",
};
// Nereus is always light (owner's decision, 2026-12-05); the dark basemap is unused.
const prefersDark = () => false;
// MapLibre 6 worker, served from /public (copied by scripts/copy-maplibre-worker.mjs).
maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
const INITIAL_VIEW = { center: [24, 39] as [number, number], zoom: 4 };
/** /map?view=black_sea|mediterranean opens on one sea; anything else shows both. */
const initialView = () => {
  const v =
    typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("view");
  return isRegionId(v) ? REGIONS[v].view : INITIAL_VIEW;
};
const DATA_ATTRIBUTION =
  "Protected areas: UNEP-WCMC & IUCN (WDPA) · Species: OBIS · Fishing: Global Fishing Watch";

type LayerKey = MapLayerId | "overlap";
const EMPTY: LayerState = { data: null, loading: false, error: null };

function boundsToBbox(map: maplibregl.Map): string {
  const b = map.getBounds();
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  return [
    clamp(b.getWest(), -180, 180),
    clamp(b.getSouth(), -90, 90),
    clamp(b.getEast(), -180, 180),
    clamp(b.getNorth(), -90, 90),
  ]
    .map((n) => n.toFixed(2))
    .join(",");
}

function endpoint(key: LayerKey, bbox: string) {
  return key === "overlap" ? `/api/map/overlap?bbox=${bbox}` : `/api/map/${key}?bbox=${bbox}`;
}

function toDeckLayer(
  config: LayerConfig,
  data: MapFeatureCollection,
  onClick: (info: PickingInfo<MapFeature>) => void,
  dark: boolean,
) {
  const [r, g, b] = config.color;
  const overlap = config.id === "overlap";
  // Outlines contrast with the basemap: white rims on light, dark rims on dark.
  const rim: [number, number, number, number] = dark ? [0, 0, 0, 200] : [255, 255, 255, 235];
  const overlapRim: [number, number, number, number] = dark
    ? [255, 255, 255, 255]
    : [0, 64, 168, 255];
  return new GeoJsonLayer<MapFeature["properties"]>({
    id: config.id,
    // deck.gl accepts GeoJSON FeatureCollections directly.
    data: data as never,
    pickable: true,
    autoHighlight: true,
    highlightColor: dark ? [255, 255, 255, 90] : [0, 113, 227, 70],
    stroked: true,
    filled: true,
    pointType: "circle",
    pointRadiusUnits: "pixels",
    getPointRadius: (f) => config.radius?.(f.properties ?? {}) ?? 4,
    // Unverified agent reports are drawn faded: visible, but clearly weaker.
    getFillColor: (f) =>
      overlap
        ? [213, 94, 0, 90]
        : config.kind === "polygon"
          ? [r, g, b, 45]
          : [r, g, b, isUnverified(f) ? UNVERIFIED_ALPHA : 220],
    getLineColor: overlap ? overlapRim : config.kind === "polygon" ? [r, g, b, 200] : rim,
    lineWidthUnits: "pixels",
    getLineWidth: overlap ? 2.5 : config.kind === "polygon" ? 1 : 1.5,
    onClick: onClick as never,
  });
}

/** Agent report layers drawn as icon markers: the same icons as the home page cards. */
type MarkerLayerId = "conflict" | "waste" | "pressure";
const MARKERS: Record<MarkerLayerId, { typeKey: string; size: number }> = {
  conflict: { typeKey: "incident_type", size: 30 },
  pressure: { typeKey: "type", size: 26 },
  waste: { typeKey: "waste_type", size: 22 },
};
const isMarkerLayer = (k: LayerKey): k is MarkerLayerId => k in MARKERS;

function markerLayer(
  id: MarkerLayerId,
  data: MapFeatureCollection,
  onClick: (info: PickingInfo<MapFeature>) => void,
) {
  const { typeKey, size } = MARKERS[id];
  return new IconLayer<MapFeature>({
    id,
    data: data.features.filter((f) => f.geometry.type === "Point"),
    pickable: true,
    autoHighlight: true,
    highlightColor: [255, 255, 255, 90],
    sizeUnits: "pixels",
    getSize: (f) => (isUnverified(f) ? Math.round(size * 0.8) : size),
    // Non-mask icons use only the alpha channel: unverified reports are faded.
    getColor: (f) => [255, 255, 255, isUnverified(f) ? UNVERIFIED_ALPHA : 255],
    getPosition: (f) => f.geometry.coordinates as [number, number],
    getIcon: (f) => {
      const type = String(f.properties[typeKey] ?? "other");
      return {
        id: `${id}-${reportIcon(id, type)}`,
        url: markerIconUrl(id, type, LAYERS[id].color),
        width: 48,
        height: 48,
        anchorY: 24,
      };
    },
    onClick: onClick as never,
  });
}

/** Basemap labels: English names, fewer of them, in quiet greys so the data stands out. */
const HIDDEN_LABELS = /highway|road|path|shield|airport|label_other|label_village|waterway/;
const LABEL_MIN_ZOOM: Record<string, number> = { label_city: 5, label_town: 7, label_state: 6 };

export default function MapExplorer({ updated }: { updated?: string | null }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const overlayRef = useRef<MapboxOverlay | null>(null);
  const aborts = useRef(new Map<LayerKey, AbortController>());

  const [visible, setVisible] = useState<Record<LayerKey, boolean>>(() => ({
    ...(Object.fromEntries(MAP_LAYER_IDS.map((id) => [id, LAYERS[id].defaultVisible])) as Record<
      MapLayerId,
      boolean
    >),
    overlap: false,
  }));
  const [layers, setLayers] = useState<Partial<Record<LayerKey, LayerState>>>({});
  const [bbox, setBbox] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  // Timeline: show conflict incidents on or before this day (null = all).
  const [timelineDay, setTimelineDay] = useState<string | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const [dark] = useState(prefersDark);
  // Assistant side panel: kept mounted while closed so the conversation survives.
  const [chatOpen, setChatOpen] = useState(false);
  const [chatDraft, setChatDraft] = useState<{ text: string; key: number }>();
  const getMapContext = useCallback(
    () => toMapContext(bbox, visible, selection),
    [bbox, visible, selection],
  );
  const closeChat = useCallback(() => setChatOpen(false), []);

  // The map area changes width when the panel opens or closes.
  useEffect(() => {
    const id = requestAnimationFrame(() => mapRef.current?.resize());
    return () => cancelAnimationFrame(id);
  }, [chatOpen]);

  // Create the map once.
  useEffect(() => {
    if (!containerRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: prefersDark() ? BASEMAP.dark : BASEMAP.light,
      ...initialView(),
      attributionControl: { compact: true, customAttribution: DATA_ATTRIBUTION },
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
    const overlay = new MapboxOverlay({
      interleaved: false,
      layers: [],
      getCursor: ({ isHovering, isDragging }) =>
        isDragging ? "grabbing" : isHovering ? "pointer" : "grab",
    });
    map.addControl(overlay);
    mapRef.current = map;
    overlayRef.current = overlay;

    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setBbox(boundsToBbox(map)), 250);
    };
    map.on("load", () => {
      // Keep the (long) data attribution collapsed behind its (i); it opens on click.
      containerRef.current
        ?.querySelector(".maplibregl-ctrl-attrib")
        ?.classList.remove("maplibregl-compact-show");
      update();
    });
    map.on("moveend", update);
    // Ocean-first look: tint the basemap's water (light blue by day, navy at night).
    map.on("style.load", () => {
      const water = prefersDark() ? "#0b1d33" : "#d6eefe";
      for (const layer of map.getStyle().layers ?? []) {
        if (layer.type === "fill" && /water|ocean|sea/i.test(layer.id)) {
          map.setPaintProperty(layer.id, "fill-color", water);
        }
        if (layer.type !== "symbol") continue;
        if (HIDDEN_LABELS.test(layer.id)) {
          map.setLayoutProperty(layer.id, "visibility", "none");
          continue;
        }
        if (layer.layout?.["text-field"]) {
          map.setLayoutProperty(layer.id, "text-field", [
            "coalesce",
            ["get", "name:en"],
            ["get", "name:latin"],
            ["get", "name"],
          ]);
        }
        map.setPaintProperty(
          layer.id,
          "text-color",
          layer.id.startsWith("water")
            ? "#5b8fc7"
            : /country/.test(layer.id)
              ? "#5b6b82"
              : "#8593a6",
        );
        const minZoom = LABEL_MIN_ZOOM[layer.id];
        if (minZoom) map.setLayerZoomRange(layer.id, minZoom, 24);
      }
    });
    map.on("error", (e) => {
      if (!map.loaded()) setMapError(e.error?.message ?? "The base map failed to load.");
    });

    return () => {
      clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      overlayRef.current = null;
    };
  }, []);

  // Fetch every visible layer for the current view.
  useEffect(() => {
    if (!bbox) return;
    const keys = (Object.keys(visible) as LayerKey[]).filter((k) => visible[k]);
    for (const key of keys) {
      aborts.current.get(key)?.abort();
      const controller = new AbortController();
      aborts.current.set(key, controller);
      setLayers((s) => ({ ...s, [key]: { ...(s[key] ?? EMPTY), loading: true, error: null } }));
      fetch(endpoint(key, bbox), { signal: controller.signal })
        .then(async (res) => {
          if (!res.ok)
            throw new Error((await res.json().catch(() => null))?.error ?? `HTTP ${res.status}`);
          return (await res.json()) as MapFeatureCollection;
        })
        .then((data) => setLayers((s) => ({ ...s, [key]: { data, loading: false, error: null } })))
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          const message = err instanceof Error ? err.message : "Failed to load";
          setLayers((s) => ({
            ...s,
            [key]: { ...(s[key] ?? EMPTY), loading: false, error: message },
          }));
        });
    }
  }, [bbox, visible]);

  const onPick = useCallback((info: PickingInfo<MapFeature>) => {
    if (info.object && info.layer) setSelection({ layerId: info.layer.id, feature: info.object });
  }, []);

  // Render order: polygons first, overlap above them, points on top.
  const deckLayers = useMemo(() => {
    const order: LayerKey[] = [
      "protected_areas",
      "overlap",
      "fishing",
      "species",
      "pressure",
      "waste",
      "conflict",
    ];
    return order
      .filter((k) => visible[k] && layers[k]?.data)
      .map((k) => {
        const data = layers[k]!.data!;
        if (k === "conflict") {
          return markerLayer(k, { ...data, features: upTo(data.features, timelineDay) }, onPick);
        }
        if (isMarkerLayer(k)) return markerLayer(k, data, onPick);
        return toDeckLayer(k === "overlap" ? OVERLAP_LAYER : LAYERS[k], data, onPick, dark);
      });
  }, [visible, layers, onPick, timelineDay, dark]);

  const conflictFeatures = layers.conflict?.data?.features ?? [];
  const bounds = useMemo(() => timelineBounds(conflictFeatures), [conflictFeatures]);

  useEffect(() => {
    overlayRef.current?.setProps({ layers: deckLayers });
  }, [deckLayers]);

  // Which sea the view is centred on, for the sea switcher.
  const region = useMemo(() => {
    if (!bbox) return null;
    const [w, south, e, n] = bbox.split(",").map(Number) as [number, number, number, number];
    return regionAt((w + e) / 2, (south + n) / 2);
  }, [bbox]);
  const goTo = (id: RegionId) => {
    mapRef.current?.flyTo({ ...REGIONS[id].view, duration: 1200 });
    const url = new URL(window.location.href);
    url.searchParams.set("view", id);
    window.history.replaceState(null, "", url);
  };

  const toggle = (key: LayerKey) => setVisible((v) => ({ ...v, [key]: !v[key] }));

  return (
    <div className="relative flex h-full w-full overflow-hidden">
      <div className="relative min-w-0 flex-1 overflow-hidden">
        {/* MapLibre forces position:relative on its container, so size it via a wrapper. */}
        <div className="absolute inset-0">
          <div ref={containerRef} className="h-full w-full" aria-label="Ocean map" role="region" />
        </div>
        {mapError && (
          <p
            role="alert"
            className="material border-line absolute left-1/2 top-3 z-20 -translate-x-1/2 rounded-full border px-4 py-2 text-sm text-red-600 dark:text-red-400"
          >
            {mapError}
          </p>
        )}
        <LayerPanel visible={visible} layers={layers} onToggle={toggle} />
        <SeaSwitcher region={region} onGo={goTo} updated={updated} />
        {visible.conflict && bounds && (
          <Timeline
            min={bounds.min}
            max={bounds.max}
            value={timelineDay ?? bounds.max}
            shown={upTo(conflictFeatures, timelineDay ?? bounds.max).length}
            total={conflictFeatures.length}
            onChange={(d) => setTimelineDay(d === bounds.max ? null : d)}
          />
        )}
        {selection && (
          <FeatureDrawer
            selection={selection}
            config={
              selection.layerId === "overlap"
                ? OVERLAP_LAYER
                : LAYERS[selection.layerId as MapLayerId]
            }
            onClose={() => setSelection(null)}
            onAsk={() => {
              setChatDraft({ text: askAboutQuestion(selection), key: Date.now() });
              setChatOpen(true);
            }}
          />
        )}
        {!chatOpen && (
          <button
            type="button"
            onClick={() => setChatOpen(true)}
            aria-expanded={false}
            aria-controls="map-assistant"
            className="material border-line text-ink absolute right-3 top-[4.25rem] z-[5] flex items-center gap-2 rounded-full border px-4 py-2 text-[14px] font-medium shadow-sm sm:top-3"
          >
            <svg
              viewBox="0 0 24 24"
              className="text-accent h-4 w-4"
              fill="currentColor"
              aria-hidden
            >
              <path d="M12 2l1.9 5.6L19.5 9.5l-5.6 1.9L12 17l-1.9-5.6L4.5 9.5l5.6-1.9z" />
              <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />
            </svg>
            Ask Nereus
          </button>
        )}
      </div>
      <aside
        id="map-assistant"
        aria-label="Nereus assistant"
        hidden={!chatOpen}
        className="bg-canvas border-line absolute inset-x-0 bottom-0 z-30 h-[78%] overflow-hidden rounded-t-[1.5rem] border-t shadow-[0_-8px_32px_rgb(0_0_0/0.18)] sm:static sm:z-auto sm:h-full sm:w-[24rem] sm:shrink-0 sm:rounded-none sm:border-l sm:border-t-0 sm:shadow-none lg:w-[26rem]"
      >
        <Chat
          variant="panel"
          examples={MAP_EXAMPLE_QUESTIONS}
          getMapContext={getMapContext}
          draft={chatDraft}
          onClose={closeChat}
        />
      </aside>
    </div>
  );
}

/** Where am I: the two seas as a segmented control, and how fresh the agents' reports are. */
function SeaSwitcher({
  region,
  onGo,
  updated,
}: {
  region: RegionId | null;
  onGo: (id: RegionId) => void;
  updated?: string | null;
}) {
  return (
    <nav
      aria-label="Go to a sea"
      className="material border-line absolute left-[4.25rem] top-3 z-[5] flex items-center gap-1 rounded-full border p-1 shadow-[var(--shadow-float)] sm:left-auto sm:right-3 sm:top-[3.75rem] lg:left-1/2 lg:right-auto lg:top-3 lg:-translate-x-1/2"
    >
      {(Object.keys(REGIONS) as RegionId[]).map((id) => (
        <button
          key={id}
          type="button"
          onClick={() => onGo(id)}
          aria-current={region === id ? "location" : undefined}
          className={`rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
            region === id ? "bg-accent text-white" : "text-ink hover:bg-fill"
          }`}
        >
          {REGIONS[id].name.replace("Mediterranean Sea", "Mediterranean")}
        </button>
      ))}
      {updated && (
        <span className="text-muted hidden whitespace-nowrap px-3 text-[12px] lg:inline">
          Reports updated {updated}
        </span>
      )}
    </nav>
  );
}
