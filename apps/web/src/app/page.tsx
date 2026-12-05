import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { z } from "zod";
import type { MapLayerId } from "@ocean/shared";
import { AssistantLauncher } from "@/components/home/AssistantLauncher";
import { HomeMapLoader } from "@/components/home/HomeMapLoader";
import { ReportCard } from "@/components/home/ReportCard";
import { askHref, EXAMPLE_QUESTIONS } from "@/lib/chat/examples";
import {
  FEED_COLUMNS,
  FEED_KINDS,
  splitFeatured,
  toFeedItems,
  type FeedItem,
  type FeedKind,
} from "@/lib/home/feed";
import { HOME_IMAGES, type HomeImage } from "@/lib/home/images";
import { LAYERS } from "@/lib/map/layers";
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

const fmt = (n: number) => n.toLocaleString("en");
const rgb = (id: MapLayerId) => `rgb(${LAYERS[id].color.join(" ")})`;

const FEED_TABLE: Record<FeedKind, string> = {
  waste: "waste_hotspots",
  conflict: "conflict_incidents",
  pressure: "pressure_events",
};
/** One lead story and three cards. */
const FEED_SIZE = 4;

/** Newest agent-written reports the visitor may see (RLS applies). Null if the database is unavailable. */
async function loadFeed(): Promise<FeedItem[] | null> {
  const supabase = await createClient();
  if (!supabase) return null;
  const query = (k: FeedKind, verifiedOnly: boolean, limit: number) => {
    const q = supabase.from(FEED_TABLE[k]).select(FEED_COLUMNS[k]).not("agent_run_id", "is", null);
    return (verifiedOnly ? q.neq("status", "unverified") : q)
      .order("created_at", { ascending: false })
      .limit(limit);
  };
  const [results, verified] = await Promise.all([
    Promise.all(FEED_KINDS.map((k) => query(k, false, FEED_SIZE))),
    // The newest verified report per table too, so the lead story can be a verified one.
    Promise.all(FEED_KINDS.map((k) => query(k, true, 1))),
  ]);
  if (results.every((r) => r.error)) return null;
  const rowsOf = (rs: typeof results) =>
    Object.fromEntries(FEED_KINDS.map((k, i) => [k, rs[i]!.data ?? []]));
  const items = toFeedItems(rowsOf(results)).slice(0, FEED_SIZE);
  const lead = toFeedItems(rowsOf(verified))[0];
  if (!lead || items.some((x) => x.key === lead.key)) return items;
  return [lead, ...items.slice(0, FEED_SIZE - 1)];
}

/** Layers drawn in the home map preview, for its legend. */
const PREVIEW_LEGEND: MapLayerId[] = ["protected_areas", "species", "waste", "conflict"];

/** Footnotes, Apple-style: each claim on the page points to where it comes from. */
const NOTES = [
  "Protected areas: World Database on Protected Areas (WDPA), UNEP-WCMC and IUCN.",
  "Species: occurrence records from OBIS, the Ocean Biodiversity Information System, since 2015. More records can mean more survey effort, not more animals.",
  "Incidents: reports found by our agents in news and public posts. Counted only when confirmed, or backed by two independent sources.",
];

/** A footnote mark that jumps to the note. */
function Note({ n }: { n: number }) {
  return (
    <sup className="ml-0.5 text-[0.6em] font-normal">
      <a href={`#note-${n}`} aria-label={`Note ${n}`} className="hover:underline">
        {n}
      </a>
    </sup>
  );
}

/** A two-tone headline: the statement in ink, the follow-up in grey. */
function Headline({
  lead,
  rest,
  className = "",
}: {
  lead: ReactNode;
  rest: ReactNode;
  className?: string;
}) {
  return (
    <h2 className={`headline text-[40px] leading-[1.08] sm:text-[56px] ${className}`}>
      {lead}
      <br />
      <span className="text-muted">{rest}</span>
    </h2>
  );
}

/** "Text ›" link in the accent colour, as Apple uses instead of buttons. */
function More({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="text-accent group inline-flex items-center gap-1 text-[17px] hover:underline"
    >
      {children}
      <span aria-hidden className="transition-transform group-hover:translate-x-0.5">
        ›
      </span>
    </Link>
  );
}

/** A photo with its small caption and credit in the corner. */
function Photo({
  image,
  className = "",
  position = "center",
  priority = false,
  zoom = 1,
  sizes,
}: {
  image: HomeImage;
  /** Size and position classes; "absolute inset-0" to fill a parent. */
  className?: string;
  position?: string;
  priority?: boolean;
  /** Scale up to crop a logo or caption baked into the original's edges. */
  zoom?: number;
  sizes: string;
}) {
  const positioned = /\babsolute\b/.test(className) ? "" : "relative";
  return (
    <figure className={`${positioned} overflow-hidden ${className}`}>
      <Image
        src={image.src}
        alt={image.alt}
        fill
        priority={priority}
        sizes={sizes}
        className="object-cover"
        style={{
          objectPosition: position,
          ...(zoom !== 1 && { transform: `scale(${zoom})`, transformOrigin: position }),
        }}
      />
      <figcaption className="absolute bottom-3 right-4 max-w-[80%] text-right text-[11px] leading-snug text-white/85 [text-shadow:0_1px_3px_rgb(0_0_0/0.5)]">
        {image.caption} · {image.credit}
      </figcaption>
    </figure>
  );
}

export default async function Home() {
  const [stats, feed, sync] = await Promise.all([loadStats(), loadFeed(), getSyncStatus()]);
  const { featured, rest } = splitFeatured(feed ?? []);
  const images = HOME_IMAGES;

  return (
    <main className="overflow-hidden">
      {/* Hero: the sea itself, and one plain sentence about why Nereus exists. */}
      <section className="relative">
        <Photo
          image={images.hero}
          priority
          sizes="100vw"
          position="50% 30%"
          zoom={1.1}
          className="h-[78vh] min-h-[520px] w-full"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0b3d91]/75 via-[#0b3d91]/15 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 mx-auto max-w-6xl px-5 pb-14 sm:px-6 sm:pb-20">
          <h1 className="headline animate-rise max-w-[14ch] text-[48px] leading-[1.02] text-white sm:text-[84px]">
            Two seas under pressure.
            <br />
            <span className="text-white/70">We keep the record.</span>
          </h1>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-5 pt-16 sm:px-6 sm:pt-24">
        <p className="text-[21px] leading-relaxed sm:text-[24px]">
          Ships struck by missiles and drifting mines. Litter washing up on beaches. Pelicans
          returning to the Danube Delta every spring. Nereus brings what is known about the Black
          Sea and the Mediterranean into one map you can question,{" "}
          <span className="text-muted">and shows where every piece of it comes from.</span>
        </p>
        <div className="mt-8 flex flex-wrap gap-x-8 gap-y-3">
          <More href="/map">Open the map</More>
          <More href="/chat">Ask a question</More>
        </div>
      </section>

      {/* The two seas, each with its own picture and story. */}
      <section className="mx-auto mt-28 max-w-6xl px-5 sm:mt-36 sm:px-6">
        <Headline lead="Two seas." rest="Two different stories." />
        <div className="mt-12 grid gap-5 md:grid-cols-2">
          <article className="bg-surface overflow-hidden rounded-[28px] shadow-[var(--shadow-float)]">
            <Photo
              image={images.blackSea}
              sizes="(min-width: 768px) 50vw, 100vw"
              className="aspect-[4/3]"
            />
            <div className="p-7 sm:p-9">
              <h3 className="headline text-[28px]">The Black Sea.</h3>
              <p className="text-muted mt-3 text-[17px] leading-relaxed">
                Since 2022, merchant ships have been hit by missiles, drones and drifting mines off
                the Ukrainian coast. We follow each report and say how sure we are about it.
              </p>
              <div className="mt-6">
                <More href="/map?view=black_sea">Explore the Black Sea</More>
              </div>
            </div>
          </article>
          <article className="bg-surface overflow-hidden rounded-[28px] shadow-[var(--shadow-float)]">
            <Photo
              image={images.mediterranean}
              sizes="(min-width: 768px) 50vw, 100vw"
              position="62% 48%"
              zoom={1.3}
              className="aspect-[4/3]"
            />
            <div className="p-7 sm:p-9">
              <h3 className="headline text-[28px]">The Mediterranean.</h3>
              <p className="text-muted mt-3 text-[17px] leading-relaxed">
                Busy shipping lanes, crowded coasts and hundreds of marine protected areas, from the
                Alborán Sea to the Levant.
              </p>
              <div className="mt-6">
                <More href="/map?view=mediterranean">Explore the Mediterranean</More>
              </div>
            </div>
          </article>
        </div>
      </section>

      {/* The live map. */}
      <section className="mx-auto mt-28 max-w-6xl px-5 sm:mt-36 sm:px-6">
        <Headline lead="One map." rest="Everything we know, in one place." />
        <div className="relative mt-12">
          <div className="relative h-[340px] overflow-hidden rounded-[28px] bg-[#d6eefe] shadow-[var(--shadow-float)] sm:h-[500px]">
            <HomeMapLoader />
            <Link href="/map" aria-label="Open the full map" className="absolute inset-0 z-[1]" />
            <ul
              aria-label="Shown on the map"
              className="material pointer-events-none absolute bottom-5 left-5 z-[3] hidden flex-col gap-1.5 rounded-2xl px-4 py-3 text-[12px] sm:flex"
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
          <p className="text-muted mt-4 text-[14px]">
            Protected areas, wildlife records, fishing, pollution and incidents at sea.
            {sync?.last_sync && <> Agent reports last updated {updatedAgo(sync.last_sync)}.</>}
          </p>
        </div>
      </section>

      {/* How a report becomes a point: the method, in four plain steps. */}
      <section className="bg-mist mt-28 sm:mt-36">
        <div className="mx-auto max-w-6xl px-5 py-24 sm:px-6">
          <Headline lead="From a headline to the map." rest="Slowly, on purpose." />
          <div className="mt-14 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {[
              [
                "Found.",
                "Our agents read maritime news, RSS feeds and public posts in several languages whenever an analyst asks them to.",
              ],
              [
                "Read.",
                "A language model picks out the ship, the place and the date, and leaves blank whatever the text does not say.",
              ],
              [
                "Checked.",
                "One source is unverified. Two independent sources make it corroborated. An analyst’s review makes it confirmed.",
              ],
              [
                "Mapped.",
                "Unverified reports are drawn faded and never counted. Nothing is thrown away: the history stays.",
              ],
            ].map(([lead, text]) => (
              <p key={lead} className="text-[17px] leading-relaxed">
                <strong className="font-semibold">{lead}</strong>{" "}
                <span className="text-muted">{text}</span>
              </p>
            ))}
          </div>
          <div className="mt-12">
            <More href="/methodology">Read the methodology</More>
          </div>
        </div>
      </section>

      {/* Latest reports: a lead story and three more. */}
      <section id="latest" className="mx-auto mt-28 max-w-6xl scroll-mt-16 px-5 sm:mt-36 sm:px-6">
        <Headline lead="Latest from the water." rest="Faded means we are not sure yet." />
        {feed === null ? (
          <p className="text-muted mt-10 text-[17px]">Reports are unavailable right now.</p>
        ) : !featured ? (
          <p className="text-muted mt-10 text-[17px]">
            No reports yet. When our agents find one, it appears here first as unverified.
          </p>
        ) : (
          <>
            <div className="mt-12">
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
        <div className="mt-10">
          <More href="/map">See every report on the map</More>
        </div>
      </section>

      {/* Wildlife: one photograph, one number. */}
      {stats && (
        <section className="mx-auto mt-28 grid max-w-6xl gap-5 px-5 sm:mt-36 sm:px-6 lg:grid-cols-[1.5fr_1fr]">
          <div className="relative min-h-[420px] overflow-hidden rounded-[28px] shadow-[var(--shadow-float)]">
            <Photo
              image={images.pelican}
              sizes="(min-width: 1024px) 60vw, 100vw"
              position="40% 40%"
              className="absolute inset-0"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0b3d91]/70 via-transparent to-transparent" />
            <p className="absolute bottom-10 left-7 text-white sm:left-9">
              <span className="headline block text-[72px] tabular-nums leading-none sm:text-[96px]">
                {fmt(stats.distinct_species)}
              </span>
              <span className="mt-2 block text-[19px]">
                species recorded since 2015.
                <Note n={2} />
              </span>
            </p>
          </div>
          {stats.top_species.length > 0 && (
            <div className="bg-surface flex flex-col rounded-[28px] p-7 shadow-[var(--shadow-float)] sm:p-9">
              <h3 className="headline text-[24px]">Seen most often.</h3>
              <ul className="divide-line mt-4 flex-1 divide-y">
                {stats.top_species.map((s) => (
                  <li key={s.scientific_name} className="flex items-baseline gap-4 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[16px] font-medium">
                        {s.common_name ?? s.scientific_name}
                      </span>
                      <span className="text-muted block truncate text-[13px] italic">
                        {s.scientific_name}
                      </span>
                    </span>
                    <span className="text-muted shrink-0 text-[13px] tabular-nums">
                      {fmt(s.observations)} records
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* The numbers, on the sea. */}
      {stats && (
        <section className="relative mt-28 sm:mt-36">
          <Photo image={images.swirls} sizes="100vw" className="absolute inset-0" />
          <div className="pointer-events-none absolute inset-0 bg-[#0b3d91]/70" />
          <div className="relative mx-auto max-w-6xl px-5 py-24 text-white sm:px-6 sm:py-32">
            <h2 className="headline text-[40px] leading-[1.08] sm:text-[56px]">
              The seas, in numbers.
              <br />
              <span className="text-white/65">Counted only when verified.</span>
            </h2>
            <dl className="mt-14 grid gap-12 sm:grid-cols-3">
              {[
                { n: stats.protected_areas, l: "marine protected areas.", note: 1 },
                { n: stats.species_observations, l: "wildlife observations.", note: 2 },
                {
                  n: stats.conflict_incidents,
                  l:
                    stats.conflict_incidents === 1
                      ? "verified incident at sea."
                      : "verified incidents at sea.",
                  note: 3,
                },
              ].map((s) => (
                <div key={s.l} className="flex flex-col-reverse">
                  <dt className="mt-2 text-[19px] text-white/85">
                    {s.l}
                    <Note n={s.note} />
                  </dt>
                  <dd className="headline text-[64px] tabular-nums leading-none sm:text-[80px]">
                    {fmt(s.n)}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      )}

      {/* Ask. */}
      <section className="mx-auto mt-28 max-w-6xl px-5 sm:mt-36 sm:px-6">
        <Headline lead="Ask in your own words." rest="Answers come only from the data." />
        <ul className="divide-line border-line mt-12 divide-y border-y">
          {EXAMPLE_QUESTIONS.map((q) => (
            <li key={q}>
              <Link
                href={askHref(q)}
                className="group flex items-center justify-between gap-6 py-5 text-[19px] sm:text-[21px]"
              >
                <span className="group-hover:text-accent transition-colors">{q}</span>
                <span
                  aria-hidden
                  className="text-accent transition-transform group-hover:translate-x-0.5"
                >
                  ›
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {/* Footnotes and picture credits. */}
      <section className="mx-auto mt-28 max-w-6xl px-5 pb-16 sm:mt-36 sm:px-6">
        <ol className="text-muted border-line space-y-2 border-t pt-8 text-[12px] leading-relaxed">
          {NOTES.map((text, i) => (
            <li key={i} id={`note-${i + 1}`} className="scroll-mt-20">
              {i + 1}. {text}
            </li>
          ))}
          <li>
            Images:{" "}
            {Object.values(images).map((img, i, all) => (
              <span key={img.src}>
                <a
                  href={img.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  {img.caption}
                </a>
                , {img.credit}
                {img.licenseUrl && (
                  <>
                    {" "}
                    (
                    <a
                      href={img.licenseUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline"
                    >
                      {img.license.startsWith("CC") ? img.license : "licence"}
                    </a>
                    )
                  </>
                )}
                {i < all.length - 1 ? "; " : "."}
              </span>
            ))}{" "}
            All live counts and sources are listed on{" "}
            <Link href="/sources" className="underline">
              Sources
            </Link>
            .
          </li>
        </ol>
      </section>
      <AssistantLauncher />
    </main>
  );
}
