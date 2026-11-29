import { PUBLIC_STATUSES } from "@ocean/shared";
import Link from "next/link";
import { SECTIONS } from "@/lib/sections";

export default function Home() {
  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-10 px-4 py-16 sm:px-6">
      <header className="flex flex-col gap-3">
        <p className="text-tide text-sm font-semibold uppercase tracking-widest">Placeholder</p>
        <h1 className="text-4xl font-bold sm:text-5xl">Ocean Intelligence Platform</h1>
        <p className="text-foam/80 max-w-2xl text-lg">
          A map, an assistant and a team of AI agents for ocean data. Every claim carries its
          source, confidence and verification status.
        </p>
      </header>

      <ul className="grid gap-4 sm:grid-cols-3">
        {SECTIONS.map((s) => (
          <li key={s.title} className="bg-deep/60 border-tide/30 rounded-xl border p-5">
            <h2 className="font-semibold">{s.title}</h2>
            <p className="text-foam/70 mt-2 text-sm">{s.description}</p>
            {s.href ? (
              <Link
                href={s.href}
                className="text-tide mt-4 inline-block text-sm font-semibold underline"
              >
                {s.href === "/map" ? "Open the map →" : "Ask a question →"}
              </Link>
            ) : (
              <p className="text-tide mt-4 text-xs">Coming in phase {s.phase}</p>
            )}
          </li>
        ))}
      </ul>

      <footer className="text-foam/60 text-sm">
        Public view shows only {PUBLIC_STATUSES.join(" and ")} data.
      </footer>
    </main>
  );
}
