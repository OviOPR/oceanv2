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

/** Slider over the incident date range: shows incidents up to the chosen day. */
export function Timeline({ min, max, value, shown, total, onChange }: Props) {
  const span = Math.max(0, daysBetween(min, max));
  return (
    <div className="bg-abyss/95 border-tide/30 absolute bottom-10 left-1/2 z-10 w-[min(32rem,calc(100%-1.5rem))] -translate-x-1/2 rounded-xl border px-4 py-3 shadow-lg backdrop-blur">
      <label
        htmlFor="incident-timeline"
        className="flex items-center justify-between gap-3 text-xs"
      >
        <span className="font-semibold">Incident timeline</span>
        <span className="text-foam/70">
          Up to <strong className="text-foam">{value}</strong> · {shown} of {total} incidents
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
        className="accent-tide mt-2 w-full"
        aria-valuetext={`Up to ${value}`}
      />
      <div className="text-foam/50 flex justify-between text-[11px]">
        <span>{min}</span>
        <span>{max}</span>
      </div>
    </div>
  );
}
