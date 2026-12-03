"use client";

import { MAP_LAYER_IDS, type MapLayerId } from "@ocean/shared";
import { useEffect, useState } from "react";
import { isUnverified, LAYERS, OVERLAP_LAYER, type LayerConfig } from "@/lib/map/layers";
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
      ? { background: "rgba(213,94,0,0.55)", boxShadow: "inset 0 0 0 2px #fff" }
      : config.kind === "polygon"
        ? {
            background: `rgba(${r},${g},${b},0.35)`,
            boxShadow: `inset 0 0 0 2px rgb(${r},${g},${b})`,
          }
        : { background: `rgb(${r},${g},${b})` };
  return (
    <span
      aria-hidden
      className={`inline-block h-3 w-3 shrink-0 ${config.kind === "point" ? "rounded-full" : "rounded-[4px]"}`}
      style={style}
    />
  );
}

function Status({ state, on }: { state?: LayerState; on: boolean }) {
  if (!on) return null;
  if (!state || state.loading) return <span className="text-muted">Loading…</span>;
  if (state.error) return <span className="text-red-600 dark:text-red-400">{state.error}</span>;
  const n = state.data?.features.length ?? 0;
  if (n === 0) return <span className="text-muted">Nothing in this view yet</span>;
  const unverified = state.data?.features.filter(isUnverified).length ?? 0;
  return (
    <span className="text-muted">
      {n.toLocaleString("en")} in view
      {unverified > 0 && (
        <span className="text-amber-700 dark:text-amber-300">
          {" "}
          · {unverified.toLocaleString("en")} unverified (faded)
        </span>
      )}
      {state.data?.truncated && " · zoom in for all"}
    </span>
  );
}

/** iOS-style switch, a real checkbox underneath (keyboard and screen-reader friendly). */
function Switch({
  id,
  on,
  onChange,
  label,
}: {
  id: string;
  on: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <span className="relative inline-flex shrink-0">
      <input
        id={id}
        type="checkbox"
        role="switch"
        checked={on}
        onChange={onChange}
        aria-label={label}
        className="peer absolute inset-0 z-10 cursor-pointer opacity-0"
      />
      <span
        aria-hidden
        className={`h-[26px] w-[44px] rounded-full transition-colors duration-200 peer-focus-visible:ring-2 peer-focus-visible:ring-[color-mix(in_srgb,var(--nereus-accent)_55%,transparent)] ${on ? "bg-[#34c759]" : "bg-fill"}`}
      />
      <span
        aria-hidden
        className={`absolute top-[2px] h-[22px] w-[22px] rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.25)] transition-transform duration-200 ${on ? "translate-x-[20px]" : "translate-x-[2px]"}`}
      />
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
    <li className="flex items-center gap-3 px-3 py-2.5">
      <Swatch config={config} />
      <label htmlFor={id} className="flex min-w-0 flex-1 cursor-pointer flex-col">
        <span className="text-[14px] font-medium leading-tight">{config.label}</span>
        <span className="text-[12px] leading-snug" aria-live="polite">
          {on ? (
            <Status state={state} on={on} />
          ) : (
            <span className="text-muted">{config.description}</span>
          )}
        </span>
      </label>
      <Switch id={id} on={on} onChange={onToggle} label={config.label} />
    </li>
  );
}

export function LayerPanel({ visible, layers, onToggle }: Props) {
  const [open, setOpen] = useState(true);
  // Start collapsed on phones so the map is visible.
  useEffect(() => {
    if (window.matchMedia("(max-width: 639px)").matches) setOpen(false);
  }, []);

  const active = (Object.keys(visible) as LayerKey[]).filter((k) => visible[k]).length;

  return (
    <aside className="absolute left-3 top-3 z-10 flex max-h-[calc(100%-1.5rem)] w-[min(21rem,calc(100%-1.5rem))] flex-col">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="layer-panel"
        className="material border-line flex items-center justify-between rounded-2xl border px-4 py-2.5 text-[14px] font-semibold shadow-[var(--shadow-float)]"
      >
        <span className="flex items-center gap-2">
          <svg
            viewBox="0 0 24 24"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            aria-hidden
          >
            <path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5" strokeLinejoin="round" />
          </svg>
          Layers
          <span className="bg-fill text-muted rounded-full px-2 text-[12px] font-medium">
            {active}
          </span>
        </span>
        <svg
          viewBox="0 0 24 24"
          className={`text-muted h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden
        >
          <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div id="layer-panel" className="mt-2 flex min-h-0 flex-col gap-2 overflow-y-auto">
          <ul className="material border-line divide-line divide-y rounded-2xl border shadow-[var(--shadow-float)]">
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
          <ul className="material border-line rounded-2xl border shadow-[var(--shadow-float)]">
            <Row
              config={OVERLAP_LAYER}
              on={visible.overlap}
              state={layers.overlap}
              onToggle={() => onToggle("overlap")}
            />
          </ul>
          <p className="text-muted px-2 text-[12px]">
            Tap any feature for details and sources. Faded points are unverified agent reports and
            may be noise.
          </p>
        </div>
      )}
    </aside>
  );
}
