import Link from "next/link";
import { z } from "zod";
import { HeroOcean } from "@/components/home/HeroOcean";
import { ReportCard } from "@/components/home/ReportCard";
import { askHref, EXAMPLE_QUESTIONS } from "@/lib/chat/examples";
import {
  FEED_COLUMNS,
  FEED_KIND_LABEL,
  FEED_KINDS,
  isFeedKind,
  toFeedItems,
  type FeedItem,
  type FeedKind,
} from "@/lib/home/feed";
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

const FEED_TABLE: Record<FeedKind, string> = {
  waste: "waste_hotspots",
  conflict: "conflict_incidents",
  pressure: "pressure_events",
};
const FEED_SIZE = 9;

/** Newest agent-written reports the visitor may see (RLS applies). Null if the database is unavailable. */
async function loadFeed(kinds: readonly FeedKind[]): Promise<FeedItem[] | null> {
  const supabase = await createClient();
  if (!supabase) return null;
  const results = await Promise.all(
    kinds.map((k) =>
      supabase
        .from(FEED_TABLE[k])
        .select(FEED_COLUMNS[k])
        .not("agent_run_id", "is", null)
        .order("created_at", { ascending: false })
        .limit(FEED_SIZE),
    ),
  );
  if (results.every((r) => r.error)) return null;
  const rows: Partial<Record<FeedKind, unknown[]>> = {};
  kinds.forEach((k, i) => {
    rows[k] = results[i]!.data ?? [];
  });
  return toFeedItems(rows).slice(0, FEED_SIZE);
}

const SEA_COPY: Record<RegionId, string> = {
  black_sea: "Protected areas, species, fishing effort and incidents around a semi-enclosed sea.",
  mediterranean: "From the Alborán Sea to the Levant: pressures, protection and reported waste.",
};

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string | string[] }>;
}) {
  const { kind } = await searchParams;
  const active = isFeedKind(kind) ? kind : null;
  const [stats, feed] = await Promise.all([loadStats(), loadFeed(active ? [active] : FEED_KINDS)]);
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
      {/* Banner: title set on the sea, like a front page masthead. */}
      <section className="animate-rise mx-auto max-w-6xl px-4 pt-6 sm:px-6 sm:pt-8">
        <HeroOcean className="h-[260px] sm:h-[360px]" legend={false} mobileMarkers={false}>
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0b3d91]/60 to-transparent p-6 pt-24 text-white sm:p-10 sm:pt-32">
            <p className="text-[13px] font-semibold uppercase tracking-[0.1em] text-white/80">
              Nereus · Black Sea &amp; Mediterranean
            </p>
            <h1 className="headline mt-2 text-5xl sm:text-7xl">Latest</h1>
            <p className="mt-3 max-w-xl text-[15px] text-white/85 sm:text-[17px]">
              Reports from our agents, the seas we map, and the numbers behind them — every item
              with its source.
            </p>
          </div>
        </HeroOcean>
      </section>

      {/* Entry points */}
      <section className="mx-auto mt-20 max-w-6xl px-4 sm:px-6">
        <p className="text-accent text-center text-[13px] font-semibold uppercase tracking-[0.1em]">
          Start here
        </p>
        <h2 className="headline mx-auto mt-3 max-w-[22ch] text-center text-4xl sm:text-5xl">
          What&rsquo;s happening at sea.
        </h2>
        <div className="mt-12 grid gap-4 md:grid-cols-3">
          <EntryTile
            href="/chat"
            eyebrow="Ask Nereus"
            title="Ask the data."
            body="Plain-language answers with a source, a status and a confidence for every claim."
            cta="Ask a question"
            background="linear-gradient(135deg, #0b3d91, #3ba7f2)"
          />
          {(Object.keys(REGIONS) as RegionId[]).map((id) => (
            <EntryTile
              key={id}
              href={`/map?view=${id}`}
              eyebrow="Ocean map"
              title={REGIONS[id].name}
              body={SEA_COPY[id]}
              cta="Open the map"
              background={`linear-gradient(135deg, ${REGIONS[id].tint[0]}, ${REGIONS[id].tint[1]})`}
            />
          ))}
        </div>
      </section>

      {/* Latest reports: story cards */}
      <section id="latest" className="bg-surface/60 border-line mt-24 scroll-mt-16 border-y">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <p className="text-accent text-center text-[13px] font-semibold uppercase tracking-[0.1em]">
            From the agents
          </p>
          <h2 className="headline mt-3 text-center text-4xl sm:text-5xl">Latest reports.</h2>
          <p className="text-muted mx-auto mt-4 max-w-2xl text-center text-[15px]">
            Waste hotspots, maritime incidents and pressure events found by our agents in news and
            public posts. Unverified reports are faded and may be noise; they are never counted.
          </p>

          <nav aria-label="Filter reports" className="mt-8 flex flex-wrap justify-center gap-2">
            <FilterChip href="/#latest" label="All reports" active={active === null} />
            {FEED_KINDS.map((k) => (
              <FilterChip
                key={k}
                href={`/?kind=${k}#latest`}
                label={`${FEED_KIND_LABEL[k]}s`}
                active={active === k}
              />
            ))}
          </nav>

          {feed === null ? (
            <p className="text-muted mt-12 text-center text-[15px]">
              Reports are unavailable right now.
            </p>
          ) : feed.length === 0 ? (
            <p className="text-muted mt-12 text-center text-[15px]">
              No agent reports here yet. When there are, they appear first as unverified.
            </p>
          ) : (
            <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {feed.map((item) => (
                <ReportCard key={item.key} item={item} />
              ))}
            </div>
          )}

          <div className="mt-10 flex flex-wrap justify-center gap-3">
            <Link
              href="/map"
              className="bg-accent text-accent-ink rounded-full px-6 py-3 text-[15px] font-medium transition-opacity hover:opacity-90"
            >
              See them on the map
            </Link>
            <Link
              href="/methodology"
              className="bg-fill text-ink hover:bg-fill/70 rounded-full px-6 py-3 text-[15px] font-medium transition-colors"
            >
              How agents work
            </Link>
          </div>
        </div>
      </section>

      {/* By the numbers — live from the database */}
      {numbers && (
        <section className="mx-auto mt-24 max-w-6xl px-4 sm:px-6">
          <p className="text-accent text-center text-[13px] font-semibold uppercase tracking-[0.1em]">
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

function EntryTile(props: {
  href: string;
  eyebrow: string;
  title: string;
  body: string;
  cta: string;
  background: string;
}) {
  return (
    <Link
      href={props.href}
      className="group flex min-h-[260px] flex-col rounded-[var(--radius-card)] p-8 text-white shadow-[var(--shadow-float)] transition-transform duration-500 ease-[cubic-bezier(.28,.11,.32,1)] hover:scale-[1.015]"
      style={{ background: props.background }}
    >
      <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-white/75">
        {props.eyebrow}
      </p>
      <h3 className="headline mt-3 text-[28px]">{props.title}</h3>
      <p className="mt-3 text-[15px] leading-relaxed text-white/85">{props.body}</p>
      <span className="mt-auto inline-flex w-fit items-center gap-1 rounded-full bg-white/20 px-5 py-2.5 pt-2.5 text-[15px] font-medium backdrop-blur transition-colors group-hover:bg-white/30">
        {props.cta}
        <span aria-hidden className="transition-transform group-hover:translate-x-0.5">
          ›
        </span>
      </span>
    </Link>
  );
}

function FilterChip({ href, label, active }: { href: string; label: string; active: boolean }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? "page" : undefined}
      className={`rounded-full px-4 py-2 text-[14px] font-medium transition-colors ${
        active ? "bg-ink text-canvas" : "bg-fill text-ink hover:bg-fill/70"
      }`}
    >
      {label}
    </Link>
  );
}
