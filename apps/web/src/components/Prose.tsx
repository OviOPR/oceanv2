/** Shared layout for text pages (privacy, sources, methodology). */
export function Prose({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: string;
  children: React.ReactNode;
}) {
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-12 leading-relaxed sm:px-6">
      <header>
        <h1 className="text-3xl font-bold">{title}</h1>
        {intro && <p className="text-foam/75 mt-3">{intro}</p>}
      </header>
      <div className="[&_a]:text-tide flex flex-col gap-6 [&_a]:underline [&_h2]:text-xl [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_table]:w-full [&_td]:border-t [&_td]:border-white/10 [&_td]:py-2 [&_td]:pr-3 [&_td]:align-top [&_th]:pb-2 [&_th]:pr-3 [&_th]:text-left [&_th]:font-medium [&_th]:text-white/60">
        {children}
      </div>
    </main>
  );
}
