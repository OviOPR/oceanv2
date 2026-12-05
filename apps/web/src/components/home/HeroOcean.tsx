import type { ReactNode } from "react";
import { MAP_LAYER_IDS } from "@ocean/shared";
import { LAYERS } from "@/lib/map/layers";

// Decorative hero: a stylised sea with drifting contour lines and pulsing
// markers in the map's layer colours. Pure SVG + CSS; the marker positions are
// artwork, not data.
const MARKERS: [x: number, y: number, layer: (typeof MAP_LAYER_IDS)[number], delay: number][] = [
  [22, 46, "protected_areas", 0],
  [31, 60, "species", 0.6],
  [47, 38, "fishing", 1.2],
  [58, 62, "pressure", 0.3],
  [69, 44, "waste", 0.9],
  [78, 57, "conflict", 1.5],
  [40, 70, "species", 1.8],
];

const rgb = ([r, g, b]: [number, number, number]) => `rgb(${r} ${g} ${b})`;

export function HeroOcean({
  className = "aspect-[16/9] sm:aspect-[16/7]",
  legend = true,
  mobileMarkers = true,
  children,
}: {
  /** Sizing classes (aspect ratio or height). */
  className?: string;
  /** Show the layer legend in the corner. */
  legend?: boolean;
  /** Show the pulsing markers on small screens (hide them when text sits on top). */
  mobileMarkers?: boolean;
  /** Overlay content, e.g. a page title. */
  children?: ReactNode;
}) {
  return (
    <div
      className={`relative w-full overflow-hidden rounded-[28px] shadow-[var(--shadow-float)] ${className}`}
    >
      <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_50%_0%,#7fe7d6_0%,#3ba7f2_40%,#1f6fd1_75%,#0b3d91_100%)]" />
      <svg
        viewBox="0 0 1600 700"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 h-full w-full"
        aria-hidden
      >
        <defs>
          <linearGradient id="hero-fade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset="1" stopColor="#fff" stopOpacity="0.22" />
          </linearGradient>
        </defs>
        {Array.from({ length: 9 }).map((_, i) => (
          <path
            key={i}
            d={`M-100 ${260 + i * 52} C 250 ${200 + i * 50}, 520 ${330 + i * 46}, 800 ${270 + i * 50} S 1350 ${200 + i * 54}, 1700 ${280 + i * 48}`}
            fill="none"
            stroke="url(#hero-fade)"
            strokeWidth={1.2}
            className="animate-drift"
            style={{ animationDelay: `${i * -1.3}s` }}
          />
        ))}
        {/* abstract landmasses */}
        <path
          d="M1180 90c90-30 210 10 250 80s-40 120-130 110-190-60-200-110 20-60 80-80z"
          fill="#fff"
          fillOpacity=".1"
        />
        <path
          d="M120 520c60-40 170-30 220 20s10 110-70 120-170-20-190-60 0-50 40-80z"
          fill="#fff"
          fillOpacity=".08"
        />
      </svg>
      {MARKERS.map(([x, y, layer, delay], i) => (
        <span
          key={i}
          aria-hidden
          className={`absolute ${mobileMarkers ? "" : "hidden sm:block"}`}
          style={{ left: `${x}%`, top: `${y}%` }}
        >
          <span
            className="animate-marker-pulse absolute -left-6 -top-6 h-12 w-12 rounded-full"
            style={{ background: rgb(LAYERS[layer].color), animationDelay: `${delay}s` }}
          />
          <span
            className="absolute -left-[7px] -top-[7px] h-3.5 w-3.5 rounded-full shadow-lg ring-[2.5px] ring-white"
            style={{ background: rgb(LAYERS[layer].color) }}
          />
        </span>
      ))}
      {legend && (
        <div className="material absolute bottom-5 left-5 hidden rounded-2xl px-4 py-3 text-[12px] sm:block">
          <ul className="flex max-w-[34rem] flex-wrap gap-x-4 gap-y-1.5" aria-label="Map layers">
            {MAP_LAYER_IDS.map((id) => (
              <li key={id} className="text-ink flex items-center gap-1.5">
                <span
                  aria-hidden
                  className="h-2 w-2 rounded-full"
                  style={{ background: rgb(LAYERS[id].color) }}
                />
                {LAYERS[id].label}
              </li>
            ))}
          </ul>
        </div>
      )}
      {children}
    </div>
  );
}
