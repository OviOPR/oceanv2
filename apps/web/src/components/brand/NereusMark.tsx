import { useId } from "react";

/**
 * Nereus logo: a wave inside a circle with an ocean-blue gradient.
 * Nereus, the "old man of the sea" in Greek myth, was known for always telling
 * the truth — like this site, where every claim carries its source.
 */
export function NereusMark({ size = 28, className }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={className}
      role="img"
      aria-label="Nereus"
    >
      <defs>
        <linearGradient
          id={`${id}-sea`}
          x1="10"
          y1="4"
          x2="54"
          y2="60"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#5AC8FA" />
          <stop offset="0.55" stopColor="#0A84FF" />
          <stop offset="1" stopColor="#0040A8" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="30" fill={`url(#${id}-sea)`} />
      {/* main wave */}
      <path
        d="M11 33.5c5.2-6.6 10.4-6.6 15.6 0s10.4 6.6 15.6 0 7.8-5 10.8-1.8"
        fill="none"
        stroke="#fff"
        strokeWidth="4.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* lower swell */}
      <path
        d="M15 44.5c4.3-4.4 8.6-4.4 12.9 0s8.6 4.4 12.9 0 6.5-3.3 9-1.2"
        fill="none"
        stroke="#fff"
        strokeOpacity="0.55"
        strokeWidth="3.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* highlight */}
      <circle cx="44" cy="20" r="3.2" fill="#fff" fillOpacity="0.9" />
    </svg>
  );
}

export function NereusLogo({ size = 28 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2">
      <NereusMark size={size} />
      <span className="headline text-[1.15rem] tracking-tight">Nereus</span>
    </span>
  );
}
