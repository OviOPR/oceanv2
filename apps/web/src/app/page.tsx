import Link from "next/link";
import { z } from "zod";
import { NereusMark } from "@/components/brand/NereusMark";
import { ArtAgents, ArtChat, ArtMap } from "@/components/home/CapabilityArt";
import { HeroOcean } from "@/components/home/HeroOcean";
import { askHref, EXAMPLE_QUESTIONS } from "@/lib/chat/examples";
import { REGIONS, type RegionId } from "@/lib/map/regions";
import { createClient } from "@/lib/supabase/server";

const statsSchema = z.object({
  protected_areas: z.number(),
  species_observations: z.number(),
  distinct_species: z.number(),
  conflict_incidents: z.number(),
  datasets: z.number(),
  top_species: z.array(
    z.object({
      scientific_name: z.string(),
      common_name: z.string().nullable(),
      observations: z.number(),
      source_name: z.string(),
    }),
  ),
});
type Stats = z.infer<typeof statsSchema>;

/** Live counts of what a visitor can see (RLS applies). Null if the database is unavailable. */
async function loadStats(): Promise<Stats | null> {
  const supabase = await createClient();
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("home_stats");
  if (error) return null;
  const parsed = statsSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

const STATUSES = [
  {
    label: "Confirmed",
    tone: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    text: "Official datasets, or approved by an analyst.",
  },
  {
    label: "Corroborated",
    tone: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
    text: "Two or more independent sources agree.",
  },
  {
    label: "Unverified",
    tone: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
    text: "Shown faded and labelled as possible noise. Not counted.",
  },
];

const fmt = (n: number) => n.toLocaleString("en");

export default async function Home() {
  const stats = await loadStats();
  const numbers = stats
    ? [
        { n: stats.protected_areas, l: "marine protected areas" },
        { n: stats.species_observations, l: "species observations" },
        { n: stats.distinct_species, l: "species recorded" },
        { n: stats.datasets, l: "source datasets" },
        { n: Object.keys(REGIONS).length, l: "seas covered" },
        { n: stats.conflict_incidents, l: "verified maritime incidents" },
      ]
    : null;

  return (
    <main className="overflow-hidden">
      {/* Hero */}
      <section className="mx-auto flex max-w-4xl flex-col items-center px-4 pt-20 text-center sm:px-6 sm:pt-28">
        <NereusMark size={72} className="animate-rise drop-shadow-sm" />
        <h1
          className="headline animate-rise mt-8 text-5xl sm:text-7xl"
          style={{ animationDelay: "60ms" }}
        >
          The ocean,
          <br />
          <span className="bg-gradient-to-r from-[#0a84ff] via-[#32ade6] to-[#30b0c7] bg-clip-text text-transparent">
            with sources.
          </span>
        </h1>
        <p
          className="text-muted animate-rise mt-6 max-w-2xl text-lg sm:text-xl"
          style={{ animationDelay: "120ms" }}
        >
          Nereus brings together maps, data and AI for the Black Sea and the Mediterranean — and
          shows you where every fact comes from.
        </p>
        <div
          className="animate-rise mt-10 flex flex-wrap justify-center gap-3"
          style={{ animationDelay: "180ms" }}
        >
          <Link
            href="/map"
            className="bg-accent text-accent-ink rounded-full px-6 py-3 text-[15px] font-medium transition-opacity hover:opacity-90"
          >
            Open the map
          </Link>
          <Link
            href="/chat"
            className="bg-fill text-ink hover:bg-fill/70 rounded-full px-6 py-3 text-[15px] font-medium transition-colors"
          >
            Ask Nereus
          </Link>
        </div>
      </section>

      <section
        className="animate-rise mx-auto mt-16 max-w-6xl px-4 sm:mt-20 sm:px-6"
        style={{ animationDelay: "260ms" }}
      >
        <HeroOcean />
      </section>

      {/* By the numbers — live from the database */}
      {numbers && (
        <section className="mx-auto mt-24 max-w-6xl px-4 sm:px-6">
          <p className="text-muted text-center text-[13px] font-semibold uppercase tracking-[0.08em]">
            By the numbers
          </p>
          <div className="mt-8 grid grid-cols-2 gap-x-6 gap-y-12 text-center sm:grid-cols-3 lg:grid-cols-6">
            {numbers.map((s) => (
              <div key={s.l}>
                <div className="headline text-[40px] tabular-nums sm:text-[48px]">{fmt(s.n)}</div>
                <div className="text-muted mx-auto mt-3 max-w-[14ch] text-[14px] leading-snug">
                  {s.l}
                </div>
              </div>
            ))}
          </div>
          <p className="text-muted mt-10 text-center text-[12px]">
            Live counts of verified records only. Sources: WDPA, OBIS and the other datasets listed
            on{" "}
            <Link href="/sources" className="text-accent">
              Sources
            </Link>
            .
          </p>
        </section>
      )}

      {/* Try asking + most recorded species */}
      <section className="mx-auto mt-24 grid max-w-6xl gap-4 px-4 sm:px-6 lg:grid-cols-[1.1fr_1fr]">
        <div className="bg-surface rounded-[var(--radius-card)] p-7 shadow-[var(--shadow-float)] sm:p-9">
          <p className="text-accent text-[13px] font-semibold">Ask Nereus</p>
          <h2 className="headline mt-2 text-[30px]">Try a question.</h2>
          <ol className="divide-line mt-4 divide-y">
            {EXAMPLE_QUESTIONS.map((q, i) => (
              <li key={q}>
                <Link href={askHref(q)} className="group flex items-center gap-5 py-4">
                  <span className="text-muted/60 group-hover:text-accent w-8 shrink-0 text-[32px] font-semibold leading-none tracking-[-0.04em] transition-colors">
                    {i + 1}
                  </span>
                  <span className="group-hover:text-accent flex-1 text-[15px] font-medium leading-snug">
                    {q}
                  </span>
                  <span aria-hidden className="text-accent">
                    ›
                  </span>
                </Link>
              </li>
            ))}
          </ol>
          <p className="text-muted mt-3 text-[12px]">
            Answers come only from our datasets, with a source for every claim.
          </p>
        </div>

        {stats && stats.top_species.length > 0 && (
          <div className="bg-surface flex flex-col rounded-[var(--radius-card)] p-7 shadow-[var(--shadow-float)] sm:p-9">
            <p className="text-accent text-[13px] font-semibold">Species</p>
            <h2 className="headline mt-2 text-[30px]">Most recorded.</h2>
            <ul className="divide-line mt-5 flex-1 divide-y">
              {stats.top_species.map((s) => (
                <li key={s.scientific_name} className="flex items-center gap-4 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium">
                      {s.common_name ?? s.scientific_name}
                    </span>
                    <span className="text-muted block truncate text-[12px] italic">
                      {s.scientific_name}
                    </span>
                  </span>
                  <span className="bg-fill text-muted shrink-0 rounded-full px-2.5 py-0.5 text-[12px] tabular-nums">
                    {fmt(s.observations)} records
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-muted mt-4 text-[12px]">
              Occurrence records from {stats.top_species[0]!.source_name} (sample since 2015). More
              records can mean more survey effort, not more animals.
            </p>
          </div>
        )}
      </section>

      {/* Regions */}
      <section className="mx-auto mt-4 max-w-6xl px-4 sm:px-6">
        <div className="bg-surface rounded-[var(--radius-card)] p-7 shadow-[var(--shadow-float)] sm:p-9">
          <p className="text-accent text-[13px] font-semibold">Regions</p>
          <h2 className="headline mt-2 text-[30px]">One sea at a time.</h2>
          <div className="mt-6 flex gap-3 overflow-x-auto pb-1">
            {(Object.keys(REGIONS) as RegionId[]).map((id) => (
              <Link
                key={id}
                href={`/map?view=${id}`}
                className="relative h-28 w-48 shrink-0 overflow-hidden rounded-2xl p-4 text-white transition-transform duration-500 hover:scale-[1.03]"
                style={{
                  background: `linear-gradient(135deg, ${REGIONS[id].tint[0]}, ${REGIONS[id].tint[1]})`,
                }}
              >
                <span className="absolute bottom-3 left-4 right-4 text-[15px] font-semibold leading-tight">
                  {REGIONS[id].name}
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Capabilities */}
      <section className="mx-auto mt-24 max-w-6xl px-4 sm:px-6">
        <h2 className="headline mx-auto max-w-[20ch] text-center text-4xl sm:text-5xl">
          Three ways to understand the sea.
        </h2>
        <div className="mt-14 grid gap-4 md:grid-cols-3">
          <Tile
            href="/map"
            eyebrow="Ocean map"
            title="See where it all overlaps."
            body="Protected areas, species, fishing, waste and maritime incidents on one map, with the hotspots where pressure meets protection."
            cta="Open the map"
            art={<ArtMap />}
          />
          <Tile
            href="/chat"
            eyebrow="Ask Nereus"
            title="Ask. Then check the evidence."
            body="Plain-language answers grounded in the data, with a source, a status and a confidence for every claim."
            cta="Ask a question"
            art={<ArtChat />}
          />
          <Tile
            href="/methodology"
            eyebrow="Agents, reviewed"
            title="A research team on call."
            body="Four agents discover, analyse, connect and explain new reports. Nothing is published until it is corroborated or approved."
            cta="How it works"
            art={<ArtAgents />}
          />
        </div>
      </section>

      {/* Provenance */}
      <section className="bg-surface border-line mt-24 border-y">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:grid-cols-[1fr_1.2fr] sm:px-6">
          <div>
            <h2 className="headline text-4xl">Every claim, sourced.</h2>
            <p className="text-muted mt-4 text-[17px] leading-relaxed">
              Each point on the map and each sentence from the assistant links to its original
              source, with the date it was retrieved and a confidence score computed by fixed rules
              — never guessed by AI.
            </p>
            <Link
              href="/methodology"
              className="text-accent mt-6 inline-block text-[15px] font-medium"
            >
              Read the methodology ›
            </Link>
          </div>
          <ul className="flex flex-col gap-3">
            {STATUSES.map((s) => (
              <li key={s.label} className="bg-canvas flex items-center gap-4 rounded-2xl p-4">
                <span className={`rounded-full px-3 py-1 text-xs font-semibold ${s.tone}`}>
                  {s.label}
                </span>
                <span className="text-[15px]">{s.text}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </main>
  );
}

function Tile(props: {
  href: string;
  eyebrow: string;
  title: string;
  body: string;
  cta: string;
  art: React.ReactNode;
}) {
  return (
    <Link
      href={props.href}
      className="bg-surface group flex flex-col overflow-hidden rounded-[var(--radius-card)] shadow-[var(--shadow-float)] transition-transform duration-500 ease-[cubic-bezier(.28,.11,.32,1)] hover:scale-[1.015]"
    >
      <div className="p-8 pb-0">
        <p className="text-accent text-[13px] font-semibold">{props.eyebrow}</p>
        <h3 className="headline mt-2 text-[26px]">{props.title}</h3>
        <p className="text-muted mt-3 text-[15px] leading-relaxed">{props.body}</p>
        <span className="text-accent mt-4 inline-block text-[15px] font-medium">
          {props.cta}{" "}
          <span className="inline-block transition-transform group-hover:translate-x-0.5">›</span>
        </span>
      </div>
      <div className="mt-6 flex flex-1 items-end justify-center px-6">{props.art}</div>
    </Link>
  );
}
