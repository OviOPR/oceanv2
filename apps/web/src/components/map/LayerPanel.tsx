"use client";

import { MAP_LAYER_IDS, type MapLayerId } from "@ocean/shared";
import { useEffect, useState } from "react";
import { LAYERS, OVERLAP_LAYER, type LayerConfig } from "@/lib/map/layers";
import type { LayerState } from "@/lib/map/types";

type LayerKey = MapLayerId | "overlap";

interface Props {
  visible: Record<LayerKey, boolean>;
  layers: Partial<Record<LayerKey, LayerState>>;
  onToggle: (key: LayerKey) => void;
}

function Swatch({ config }: { config: LayerConfig }) {
  const [r, g, b] = config.color;
  const style =
    config.id === "overlap"
      ? { background: "rgba(213,94,0,0.5)", borderColor: "#fff" }
      : config.kind === "polygon"
        ? { background: `rgba(${r},${g},${b},0.35)`, borderColor: `rgb(${r},${g},${b})` }
        : { background: `rgb(${r},${g},${b})`, borderColor: "#05213a" };
  return (
    <span
      aria-hidden
      className={`mt-0.5 inline-block h-3.5 w-3.5 shrink-0 border-2 ${config.kind === "point" ? "rounded-full" : "rounded-sm"}`}
      style={style}
    />
  );
}

function Status({ state, on }: { state?: LayerState; on: boolean }) {
  if (!on) return null;
  if (!state || state.loading) return <span className="text-foam/60">Loading…</span>;
  if (state.error) return <span className="text-red-300">Error: {state.error}</span>;
  const n = state.data?.features.length ?? 0;
  if (n === 0) return <span className="text-foam/60">No data in this view yet</span>;
  return (
    <span className="text-foam/70">
      {n.toLocaleString("en")} in view
      {state.data?.truncated && " (showing first results — zoom in for more)"}
    </span>
  );
}

function Row({
  config,
  on,
  state,
  onToggle,
}: {
  config: LayerConfig;
  on: boolean;
  state?: LayerState;
  onToggle: () => void;
}) {
  const id = `layer-${config.id}`;
  return (
    <li>
      <label
        htmlFor={id}
        className="hover:bg-deep/80 flex cursor-pointer gap-3 rounded-lg px-2 py-2"
      >
        <input
          id={id}
          type="checkbox"
          checked={on}
          onChange={onToggle}
          className="accent-tide mt-0.5 h-4 w-4 shrink-0"
        />
        <Swatch config={config} />
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-medium">{config.label}</span>
          <span className="text-foam/60 text-xs">{config.description}</span>
          <span className="text-xs" aria-live="polite">
            <Status state={state} on={on} />
          </span>
        </span>
      </label>
    </li>
  );
}

export function LayerPanel({ visible, layers, onToggle }: Props) {
  const [open, setOpen] = useState(true);
  // Start collapsed on phones so the map is visible.
  useEffect(() => {
    if (window.matchMedia("(max-width: 639px)").matches) setOpen(false);
  }, []);

  return (
    <aside className="absolute left-3 top-3 z-10 flex max-h-[calc(100%-1.5rem)] w-[min(20rem,calc(100%-1.5rem))] flex-col">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="layer-panel"
        className="bg-abyss/95 border-tide/40 flex items-center justify-between rounded-xl border px-4 py-2.5 text-sm font-semibold shadow-lg backdrop-blur"
      >
        Layers
        <span aria-hidden>{open ? "▴" : "▾"}</span>
      </button>
      {open && (
        <div
          id="layer-panel"
          className="bg-abyss/95 border-tide/30 mt-2 overflow-y-auto rounded-xl border p-2 shadow-lg backdrop-blur"
        >
          <ul className="flex flex-col">
            {MAP_LAYER_IDS.map((id) => (
              <Row
                key={id}
                config={LAYERS[id]}
                on={visible[id]}
                state={layers[id]}
                onToggle={() => onToggle(id)}
              />
            ))}
          </ul>
          <div className="border-tide/30 mt-2 border-t pt-2">
            <ul>
              <Row
                config={OVERLAP_LAYER}
                on={visible.overlap}
                state={layers.overlap}
                onToggle={() => onToggle("overlap")}
              />
            </ul>
          </div>
          <p className="text-foam/50 px-2 pb-1 pt-2 text-xs">
            Click a feature for details and sources.
          </p>
        </div>
      )}
    </aside>
  );
}
