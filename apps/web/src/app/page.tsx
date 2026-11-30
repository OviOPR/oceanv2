import Link from "next/link";
import { NereusMark } from "@/components/brand/NereusMark";

const FEATURES = [
  {
    title: "The map",
    text: "Protected areas, species, fishing, waste and maritime incidents across the Black Sea and the Mediterranean.",
    href: "/map",
    cta: "Open the map",
    icon: <path d="M9 4 3 6.5v13L9 17l6 2.5 6-2.5v-13L15 6.5 9 4Zm0 0v13m6-10.5v13" />,
  },
  {
    title: "Ask Nereus",
    text: "Questions answered only from our data — with a source, a status and a confidence for every claim.",
    href: "/chat",
    cta: "Ask a question",
    icon: (
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4h-1A.5.5 0 0 1 4 15.5v-10Z" />
    ),
  },
  {
    title: "Agents, reviewed",
    text: "AI agents find new reports of waste and incidents. Nothing is published until it is corroborated or approved.",
    href: "/methodology",
    cta: "How it works",
    icon: (
      <path d="M12 3 4.5 6v5.5c0 4.4 3.1 8.4 7.5 9.5 4.4-1.1 7.5-5.1 7.5-9.5V6L12 3Zm-3 9 2 2 4-4" />
    ),
  },
];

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
    text: "Waiting for review. Never shown publicly.",
  },
];

export default function Home() {
  return (
    <main>
      <section className="mx-auto flex max-w-4xl flex-col items-center px-4 pb-16 pt-20 text-center sm:px-6 sm:pt-28">
        <NereusMark size={72} className="drop-shadow-sm" />
        <h1 className="headline mt-8 text-5xl sm:text-7xl">
          The ocean,
          <br />
          <span className="bg-gradient-to-r from-[#0a84ff] via-[#32ade6] to-[#30b0c7] bg-clip-text text-transparent">
            with sources.
          </span>
        </h1>
        <p className="text-muted mt-6 max-w-2xl text-lg sm:text-xl">
          Nereus brings together maps, data and AI for the Black Sea and the Mediterranean — and
          shows you where every fact comes from.
        </p>
        <div className="mt-10 flex flex-wrap justify-center gap-3">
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

      <section className="mx-auto grid max-w-6xl gap-4 px-4 pb-20 sm:grid-cols-3 sm:px-6">
        {FEATURES.map((f) => (
          <Link
            key={f.title}
            href={f.href}
            className="bg-surface group flex flex-col rounded-[var(--radius-card)] p-7 shadow-[var(--shadow-float)] transition-transform hover:-translate-y-0.5"
          >
            <svg
              viewBox="0 0 24 24"
              className="text-accent h-7 w-7"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              {f.icon}
            </svg>
            <h2 className="headline mt-5 text-2xl">{f.title}</h2>
            <p className="text-muted mt-2 flex-1 text-[15px] leading-relaxed">{f.text}</p>
            <span className="text-accent mt-6 text-[15px] font-medium">
              {f.cta}{" "}
              <span className="inline-block transition-transform group-hover:translate-x-0.5">
                ›
              </span>
            </span>
          </Link>
        ))}
      </section>

      <section className="bg-surface border-line border-y">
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
