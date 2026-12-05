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

function Status({ state }: { state?: LayerState }) {
  if (!state || state.loading) return <span className="text-muted">Loading…</span>;
  if (state.error) return <span className="text-red-600">{state.error}</span>;
  const n = state.data?.features.length ?? 0;
  if (n === 0) return <span className="text-muted">None in view</span>;
  const unverified = state.data?.features.filter(isUnverified).length ?? 0;
  return (
    <span className="text-muted tabular-nums">
      {n.toLocaleString("en")} in view
      {unverified > 0 && <span className="text-amber-700"> · {unverified} faded</span>}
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
  const [info, setInfo] = useState(false);
  return (
    <li className="px-3 py-2.5">
      <div className="flex items-center gap-3">
        <Swatch config={config} />
        <label htmlFor={id} className="flex min-w-0 flex-1 cursor-pointer flex-col">
          <span className="text-[14px] font-medium leading-tight">{config.label}</span>
          {on && (
            <span className="mt-0.5 text-[12px] leading-snug" aria-live="polite">
              <Status state={state} />
            </span>
          )}
        </label>
        <button
          type="button"
          onClick={() => setInfo((v) => !v)}
          aria-expanded={info}
          aria-controls={`${id}-info`}
          aria-label={`About ${config.label}`}
          className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[12px] font-semibold italic transition-colors ${
            info ? "bg-accent text-white" : "bg-fill text-muted hover:text-ink"
          }`}
        >
          i
        </button>
        <Switch id={id} on={on} onChange={onToggle} label={config.label} />
      </div>
      {info && (
        <p id={`${id}-info`} className="text-muted mt-2 pl-6 text-[12px] leading-snug">
          {config.description}
        </p>
      )}
    </li>
  );
}

/** Line icons for the rail (24×24, stroked). */
const ICONS: Record<LayerKey, React.ReactNode> = {
  protected_areas: <path d="M12 3 19 6v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3Z" />,
  species: (
    <>
      <path d="M5 19C5 11 11 5 19 5c0 8-6 14-14 14Z" />
      <path d="m5 19 7-7" />
    </>
  ),
  fishing: (
    <>
      <path d="M3 12c3-4 7-5 11-3l4-3v12l-4-3c-4 2-8 1-11-3Z" />
      <path d="M8 11.5h.01" />
    </>
  ),
  pressure: (
    <>
      <path d="M4 17a8 8 0 1 1 16 0" />
      <path d="m12 17 4-5" />
    </>
  ),
  waste: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
  conflict: <path d="M12 3 22 20H2L12 3Zm0 7v4m0 3h.01" />,
  overlap: (
    <>
      <circle cx="9" cy="12" r="5" />
      <circle cx="15" cy="12" r="5" />
    </>
  ),
};

const RAIL: LayerKey[] = [...MAP_LAYER_IDS, "overlap"];
const configOf = (k: LayerKey) => (k === "overlap" ? OVERLAP_LAYER : LAYERS[k]);

function RailButton({
  layer,
  on,
  state,
  onToggle,
}: {
  layer: LayerKey;
  on: boolean;
  state?: LayerState;
  onToggle: () => void;
}) {
  const config = configOf(layer);
  const [r, g, b] = config.color;
  const busy = on && (!state || state.loading);
  const failed = on && !!state?.error;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={on}
      aria-label={config.label}
      title={config.label}
      className={`group relative grid h-10 w-10 place-items-center rounded-full transition-colors ${on ? "text-ink" : "text-ink/70 hover:bg-fill hover:text-ink"}`}
      style={
        on
          ? {
              background: `rgba(${r},${g},${b},0.22)`,
              boxShadow: `inset 0 0 0 2px rgb(${r},${g},${b})`,
            }
          : undefined
      }
    >
      <svg
        viewBox="0 0 24 24"
        className="h-[18px] w-[18px]"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        {ICONS[layer]}
      </svg>
      {(busy || failed) && (
        <span
          aria-hidden
          className={`absolute right-0.5 top-0.5 h-2 w-2 rounded-full ${failed ? "bg-red-500" : "bg-accent animate-pulse"}`}
        />
      )}
      {/* Hover label (desktop); touch users get the details panel. */}
      <span
        aria-hidden
        className="material border-line pointer-events-none absolute left-full top-1/2 ml-3 hidden -translate-y-1/2 whitespace-nowrap rounded-full border px-3 py-1 text-[12px] font-medium opacity-0 shadow-[var(--shadow-float)] transition-opacity group-hover:opacity-100 sm:block"
      >
        {config.label}
      </span>
    </button>
  );
}

export function LayerPanel({ visible, layers, onToggle }: Props) {
  const [open, setOpen] = useState(true);
  // Start with only the rail on phones so the map is visible.
  useEffect(() => {
    if (window.matchMedia("(max-width: 639px)").matches) setOpen(false);
  }, []);

  return (
    <aside
      aria-label="Map layers"
      className="pointer-events-none absolute left-3 top-3 z-10 flex max-h-[calc(100%-1.5rem)] items-start gap-2"
    >
      <nav className="bg-surface/95 border-line pointer-events-auto flex flex-col items-center gap-1 rounded-full border p-1.5 shadow-[var(--shadow-float)] backdrop-blur-xl">
        {RAIL.map((k, i) => (
          <div key={k} className="contents">
            {k === "overlap" && <span aria-hidden className="bg-line my-1 h-px w-6" />}
            <RailButton layer={k} on={visible[k]} state={layers[k]} onToggle={() => onToggle(k)} />
            {i === RAIL.length - 1 && <span aria-hidden className="bg-line my-1 h-px w-6" />}
          </div>
        ))}
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls="layer-panel"
          aria-label={open ? "Hide layer details" : "Show layer details"}
          title="Layer details"
          className={`grid h-10 w-10 place-items-center rounded-full transition-colors ${open ? "bg-ink text-canvas" : "text-muted hover:bg-fill hover:text-ink"}`}
        >
          <svg
            viewBox="0 0 24 24"
            className="h-[18px] w-[18px]"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            aria-hidden
          >
            <path d="M4 6h16M4 12h16M4 18h10" />
          </svg>
        </button>
      </nav>
      {open && (
        <div
          id="layer-panel"
          className="pointer-events-auto flex max-h-[calc(100dvh-8rem)] w-[min(20rem,calc(100vw-6rem))] flex-col gap-2 overflow-y-auto"
        >
          <ul className="bg-surface/95 border-line divide-line divide-y rounded-2xl border shadow-[var(--shadow-float)] backdrop-blur-xl">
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
          <ul className="bg-surface/95 border-line rounded-2xl border shadow-[var(--shadow-float)] backdrop-blur-xl">
            <Row
              config={OVERLAP_LAYER}
              on={visible.overlap}
              state={layers.overlap}
              onToggle={() => onToggle("overlap")}
            />
          </ul>
          <p className="bg-surface/90 text-muted rounded-xl px-3 py-2 text-[12px] backdrop-blur-xl">
            Tap a point for details and sources. Faded = unverified, may be noise.
          </p>
        </div>
      )}
    </aside>
  );
}
