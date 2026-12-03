import { LAYERS } from "@/lib/map/layers";

// Small illustrations for the home page tiles. Artwork, not data.
const rgb = ([r, g, b]: [number, number, number]) => `rgb(${r} ${g} ${b})`;

export function ArtMap() {
  const dots: [keyof typeof LAYERS, string, string][] = [
    ["species", "28%", "40%"],
    ["fishing", "44%", "52%"],
    ["species", "60%", "30%"],
    ["pressure", "53%", "62%"],
  ];
  return (
    <div className="relative h-40 w-full overflow-hidden rounded-t-2xl bg-gradient-to-b from-[#bfe3fb] to-[#9fd1f3] dark:from-[#0e2a44] dark:to-[#0a1f33]">
      <svg viewBox="0 0 300 160" className="absolute inset-0 h-full w-full" aria-hidden>
        <path
          d="M0 110 C60 90 90 130 150 112 S240 80 300 98 V160 H0Z"
          className="fill-white/50 dark:fill-white/5"
        />
        <path
          d="M190 20 c30 -8 60 6 70 26 s-18 32 -44 26 -44 -38 -26 -52z"
          className="fill-[#f2efe9] dark:fill-[#2a2c30]"
        />
        <circle
          cx="96"
          cy="70"
          r="34"
          fill={rgb(LAYERS.protected_areas.color)}
          fillOpacity=".16"
          stroke={rgb(LAYERS.protected_areas.color)}
          strokeWidth="1.2"
        />
        <circle cx="160" cy="92" r="22" fill={rgb(LAYERS.pressure.color)} fillOpacity=".18" />
      </svg>
      {dots.map(([layer, left, top], i) => (
        <span
          key={i}
          aria-hidden
          className="absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full shadow-md ring-2 ring-white transition-transform duration-500 group-hover:scale-125 dark:ring-[#1c1c1e]"
          style={{ background: rgb(LAYERS[layer].color), left, top }}
        />
      ))}
    </div>
  );
}

export function ArtChat() {
  return (
    <div aria-hidden className="bg-fill w-full space-y-2.5 rounded-t-2xl p-4 pb-6">
      <div className="bg-accent text-accent-ink ml-auto w-fit max-w-[80%] rounded-2xl rounded-br-md px-3.5 py-2 text-[13px]">
        Which protected areas are in the Black Sea?
      </div>
      <div className="bg-surface w-fit max-w-[90%] rounded-2xl rounded-bl-md px-3.5 py-2 text-[13px] leading-snug shadow-sm">
        Here is what the dataset shows, with a source for each
        <span className="bg-accent/10 text-accent ml-1 whitespace-nowrap rounded-md px-1.5 py-0.5 font-mono text-[10px]">
          WDPA
        </span>
      </div>
    </div>
  );
}

export function ArtAgents() {
  const agents: [string, string][] = [
    ["Discovery", "#56b4e9"],
    ["Analysis", "#cc79a7"],
    ["Connection", "#e69f00"],
    ["Explainer", "#009e73"],
  ];
  return (
    <div
      aria-hidden
      className="bg-fill flex h-40 w-full items-center justify-center gap-3 rounded-t-2xl"
    >
      {agents.map(([name, colour], i) => (
        <div key={name} className="flex flex-col items-center gap-2">
          <span
            className="grid h-11 w-11 place-items-center rounded-full text-[15px] font-semibold text-white shadow-md transition-transform duration-500 group-hover:-translate-y-1"
            style={{ background: colour, transitionDelay: `${i * 60}ms` }}
          >
            {name[0]}
          </span>
          <span className="text-muted text-[11px]">{name}</span>
        </div>
      ))}
    </div>
  );
}
