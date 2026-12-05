import Link from "next/link";
import { z } from "zod";
import type { MapLayerId } from "@ocean/shared";
import { HomeMapLoader } from "@/components/home/HomeMapLoader";
import { Icon } from "@/components/ui/Icon";
import type { IconName } from "@/lib/icons";
import { ReportCard } from "@/components/home/ReportCard";
import { askHref, EXAMPLE_QUESTIONS } from "@/lib/chat/examples";
import {
  FEED_COLUMNS,
  FEED_KIND_LABEL,
  FEED_KINDS,
  isFeedKind,
  splitFeatured,
  toFeedItems,
  type FeedItem,
  type FeedKind,
} from "@/lib/home/feed";
import { LAYERS } from "@/lib/map/layers";
import { REGIONS, type RegionId } from "@/lib/map/regions";
import { getSyncStatus, updatedAgo } from "@/lib/sync/status";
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
    tone: "bg-emerald-500/15 text-emerald-700",
    text: "Official datasets, or approved by an analyst.",
  },
  {
    label: "Corroborated",
    tone: "bg-sky-500/15 text-sky-700",
    text: "Two or more independent sources agree.",
  },
  {
    label: "Unverified",
    tone: "bg-amber-500/15 text-amber-700",
    text: "Shown faded and labelled as possible noise. Not counted.",
  },
];

const fmt = (n: number) => n.toLocaleString("en");
const rgb = (id: MapLayerId, a = 1) => `rgb(${LAYERS[id].color.join(" ")} / ${a})`;

const FEED_TABLE: Record<FeedKind, string> = {
  waste: "waste_hotspots",
  conflict: "conflict_incidents",
  pressure: "pressure_events",
};
/** One lead story and six cards. */
const FEED_SIZE = 7;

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
  // The newest verified report per table too, so the lead story can be a verified one.
  const verified = await Promise.all(
    kinds.map((k) =>
      supabase
        .from(FEED_TABLE[k])
        .select(FEED_COLUMNS[k])
        .not("agent_run_id", "is", null)
        .neq("status", "unverified")
        .order("created_at", { ascending: false })
        .limit(1),
    ),
  );
  if (results.every((r) => r.error)) return null;
  const rows: Partial<Record<FeedKind, unknown[]>> = {};
  kinds.forEach((k, i) => {
    rows[k] = results[i]!.data ?? [];
  });
  const items = toFeedItems(rows).slice(0, FEED_SIZE);
  const lead = toFeedItems(
    Object.fromEntries(kinds.map((k, i) => [k, verified[i]!.data ?? []])),
  )[0];
  if (!lead || items.some((x) => x.key === lead.key)) return items;
  return [lead, ...items.slice(0, FEED_SIZE - 1)];
}

/** Layers drawn in the home map preview, for its legend. */
const PREVIEW_LEGEND: MapLayerId[] = ["protected_areas", "species", "waste", "conflict"];

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string | string[] }>;
}) {
  const { kind } = await searchParams;
  const active = isFeedKind(kind) ? kind : null;
  const [stats, feed, sync] = await Promise.all([
    loadStats(),
    loadFeed(active ? [active] : FEED_KINDS),
    getSyncStatus(),
  ]);
  const { featured, rest } = splitFeatured(feed ?? []);

  const glance = [
    { n: fmt(Object.keys(REGIONS).length), l: "seas covered" },
    ...(stats ? [{ n: fmt(stats.distinct_species), l: "species recorded" }] : []),
    {
      n: sync?.last_sync ? updatedAgo(sync.last_sync) : "—",
      l: "news agents last updated",
    },
  ];

  const facts: {
    icon: IconName;
    layer: MapLayerId | null;
    n: number;
    label: string;
    context: string;
    href: string;
    cta: string;
  }[] = stats
    ? [
        {
          icon: "shield",
          layer: "protected_areas",
          n: stats.protected_areas,
          label: "marine protected areas",
          context: "Designated by the countries around both seas, from the WDPA.",
          href: "/map",
          cta: "See them on the map",
        },
        {
          icon: "fish",
          layer: "species",
          n: stats.species_observations,
          label: "species observations",
          context: `${fmt(stats.distinct_species)} species recorded by surveys since 2015 (OBIS).`,
          href: "/map",
          cta: "Explore wildlife",
        },
        {
          icon: "ship",
          layer: "conflict",
          n: stats.conflict_incidents,
          label:
            stats.conflict_incidents === 1
              ? "verified maritime incident"
              : "verified maritime incidents",
          context: "Strikes, mines and seizures confirmed or backed by two independent sources.",
          href: "/map?view=black_sea",
          cta: "Open the Black Sea",
        },
        {
          icon: "database",
          layer: null,
          n: stats.datasets,
          label: "source datasets",
          context: "Every number on this page links back to the publisher it came from.",
          href: "/sources",
          cta: "See the sources",
        },
      ]
    : [];

  return (
    <main className="overflow-hidden">
      {/* Hero: what Nereus is, in one line, and where to go next. */}
      <section className="relative">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-[640px] bg-[radial-gradient(60%_60%_at_50%_0%,#e8f6ff_0%,rgba(232,246,255,0)_100%)]"
        />
        <div className="animate-rise relative mx-auto max-w-4xl px-4 pt-16 text-center sm:px-6 sm:pt-24">
          <p className="text-accent text-[13px] font-semibold uppercase tracking-[0.1em]">
            Nereus · Black Sea &amp; Mediterranean
          </p>
          <h1 className="headline mx-auto mt-4 max-w-[14ch] text-5xl sm:text-7xl">
            Know what&rsquo;s happening{" "}
            <span className="bg-gradient-to-r from-[#0b3d91] to-[#3ba7f2] bg-clip-text text-transparent">
              at sea.
            </span>
          </h1>
          <p className="text-muted mx-auto mt-6 max-w-2xl text-[17px] leading-relaxed sm:text-[19px]">
            Protected areas, wildlife, fishing and incidents at sea on one live map — and an
            assistant that answers from the data, with a source for every claim.
          </p>
          <div className="mt-9 flex flex-wrap justify-center gap-3">
            <Link
              href="/map"
              className="bg-accent text-accent-ink inline-flex items-center gap-2 rounded-full px-7 py-3.5 text-[16px] font-medium shadow-[0_8px_24px_rgb(11_61_145/0.25)] transition-opacity hover:opacity-90"
            >
              <Icon name="map" className="h-[18px] w-[18px]" />
              Open the map
            </Link>
            <Link
              href="/chat"
              className="bg-fill text-ink hover:bg-fill/70 inline-flex items-center gap-2 rounded-full px-7 py-3.5 text-[16px] font-medium transition-colors"
            >
              <Icon name="chat" className="h-[18px] w-[18px]" />
              Ask Nereus
            </Link>
          </div>
        </div>

        {/* The live map: real data, still, opens /map. */}
        <div className="animate-rise relative mx-auto mt-14 max-w-6xl px-4 [animation-delay:150ms] sm:mt-16 sm:px-6">
          <div className="relative h-[340px] overflow-hidden rounded-[32px] bg-[#d6eefe] shadow-[var(--shadow-float)] sm:h-[520px]">
            <HomeMapLoader />
            <Link href="/map" aria-label="Open the full map" className="absolute inset-0 z-[1]" />
            <nav
              aria-label="Open a sea"
              className="absolute left-4 top-4 z-[3] flex flex-wrap gap-2 sm:left-5 sm:top-5"
            >
              {(Object.keys(REGIONS) as RegionId[]).map((id) => (
                <Link
                  key={id}
                  href={`/map?view=${id}`}
                  className="material text-ink hover:text-accent rounded-full px-4 py-2 text-[13px] font-medium transition-colors"
                >
                  {REGIONS[id].name} ›
                </Link>
              ))}
            </nav>
            <ul
              aria-label="Shown on the map"
              className="material pointer-events-none absolute bottom-16 left-5 z-[3] hidden flex-col gap-1.5 rounded-2xl px-4 py-3 text-[12px] sm:flex"
            >
              {PREVIEW_LEGEND.map((id) => (
                <li key={id} className="text-ink flex items-center gap-2">
                  <span
                    aria-hidden
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ background: rgb(id) }}
                  />
                  {LAYERS[id].label}
                </li>
              ))}
            </ul>
          </div>

          {/* At a glance, floating over the map's lower edge. */}
          <dl className="material divide-line relative z-10 mx-auto -mt-10 grid max-w-3xl grid-cols-3 divide-x rounded-3xl py-5 shadow-[var(--shadow-float)] sm:-mt-12">
            {glance.map((g) => (
              <div key={g.l} className="flex flex-col-reverse px-3 text-center">
                <dt className="text-muted mt-1 text-[12px] sm:text-[13px]">{g.l}</dt>
                <dd className="headline whitespace-nowrap text-[20px] tabular-nums sm:text-[34px]">
                  {g.n}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* Latest reports: a lead story, then the rest. */}
      <section id="latest" className="mx-auto mt-24 max-w-6xl scroll-mt-16 px-4 sm:mt-32 sm:px-6">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-accent text-[13px] font-semibold uppercase tracking-[0.1em]">
              From the agents
            </p>
            <h2 className="headline mt-3 text-4xl sm:text-5xl">Latest reports.</h2>
            <p className="text-muted mt-3 max-w-xl text-[15px]">
              Found by our agents in news and public posts. Unverified reports are faded, may be
              noise, and are never counted.
            </p>
          </div>
          <nav aria-label="Filter reports" className="flex flex-wrap gap-2">
            <FilterChip href="/#latest" label="All" active={active === null} />
            {FEED_KINDS.map((k) => (
              <FilterChip
                key={k}
                href={`/?kind=${k}#latest`}
                label={`${FEED_KIND_LABEL[k]}s`}
                active={active === k}
              />
            ))}
          </nav>
        </div>

        {feed === null ? (
          <p className="text-muted mt-12 text-center text-[15px]">
            Reports are unavailable right now.
          </p>
        ) : !featured ? (
          <p className="text-muted mt-12 text-center text-[15px]">
            No agent reports here yet. When there are, they appear first as unverified.
          </p>
        ) : (
          <>
            <div className="mt-10">
              <ReportCard item={featured} featured />
            </div>
            {rest.length > 0 && (
              <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {rest.map((item) => (
                  <ReportCard key={item.key} item={item} />
                ))}
              </div>
            )}
          </>
        )}

        <div className="mt-10 flex flex-wrap justify-center gap-3">
          <Link
            href="/map"
            className="bg-accent text-accent-ink rounded-full px-6 py-3 text-[15px] font-medium transition-opacity hover:opacity-90"
          >
            See all on the map
          </Link>
          <Link
            href="/methodology"
            className="bg-fill text-ink hover:bg-fill/70 rounded-full px-6 py-3 text-[15px] font-medium transition-colors"
          >
            How agents work
          </Link>
        </div>
      </section>

      {/* The seas, in numbers: each count with what it means and where to see it. */}
      {facts.length > 0 && (
        <section className="bg-mist mt-24 sm:mt-32">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
            <p className="text-accent text-center text-[13px] font-semibold uppercase tracking-[0.1em]">
              By the numbers
            </p>
            <h2 className="headline mt-3 text-center text-4xl sm:text-5xl">
              The seas, in numbers.
            </h2>
            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {facts.map((f) => (
                <Link
                  key={f.label}
                  href={f.href}
                  className="bg-surface group flex flex-col rounded-[var(--radius-card)] p-7 shadow-[var(--shadow-float)] transition-transform duration-500 ease-[cubic-bezier(.28,.11,.32,1)] hover:-translate-y-1"
                >
                  <span
                    aria-hidden
                    className="grid h-12 w-12 place-items-center rounded-2xl"
                    style={
                      f.layer
                        ? { background: rgb(f.layer, 0.16), color: rgb(f.layer) }
                        : { background: "rgb(11 61 145 / 0.08)", color: "#0b3d91" }
                    }
                  >
                    <Icon name={f.icon} className="h-6 w-6" />
                  </span>
                  <span className="headline mt-6 text-[44px] tabular-nums leading-none">
                    {fmt(f.n)}
                  </span>
                  <span className="mt-2 text-[15px] font-semibold">{f.label}</span>
                  <span className="text-muted mt-2 text-[14px] leading-relaxed">{f.context}</span>
                  <span className="text-accent mt-auto pt-5 text-[14px] font-medium">
                    {f.cta}{" "}
                    <span
                      aria-hidden
                      className="inline-block transition-transform group-hover:translate-x-0.5"
                    >
                      ›
                    </span>
                  </span>
                </Link>
              ))}
            </div>
            <p className="text-muted mt-8 text-center text-[12px]">
              Live counts of verified records only. Unverified agent reports are never counted.
            </p>
          </div>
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
