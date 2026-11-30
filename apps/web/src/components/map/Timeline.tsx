"use client";

import { addDays, daysBetween } from "@/lib/map/incidents";

interface Props {
  min: string;
  max: string;
  value: string;
  shown: number;
  total: number;
  onChange: (day: string) => void;
}

const fmt = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

/** Slider over the incident date range: shows incidents up to the chosen day. */
export function Timeline({ min, max, value, shown, total, onChange }: Props) {
  const span = Math.max(0, daysBetween(min, max));
  return (
    <div className="material border-line absolute bottom-10 left-1/2 z-10 w-[min(30rem,calc(100%-1.5rem))] -translate-x-1/2 rounded-2xl border px-5 py-3.5 shadow-[var(--shadow-float)]">
      <label htmlFor="incident-timeline" className="flex items-baseline justify-between gap-3">
        <span className="text-[13px] font-semibold">Incidents up to {fmt(value)}</span>
        <span className="text-muted text-[12px] tabular-nums">
          {shown} of {total}
        </span>
      </label>
      <input
        id="incident-timeline"
        type="range"
        min={0}
        max={span}
        step={1}
        value={daysBetween(min, value)}
        disabled={span === 0}
        onChange={(e) => onChange(addDays(min, Number(e.target.value)))}
        className="accent-accent mt-2 w-full"
        aria-valuetext={`Up to ${value}`}
      />
      <div className="text-muted flex justify-between text-[11px]">
        <span>{fmt(min)}</span>
        <span>{fmt(max)}</span>
      </div>
    </div>
  );
}
