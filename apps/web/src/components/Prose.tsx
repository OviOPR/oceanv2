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
    <main className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-16 leading-relaxed sm:px-6">
      <header>
        <h1 className="headline text-4xl sm:text-5xl">{title}</h1>
        {intro && <p className="text-muted mt-4 text-[19px] leading-relaxed">{intro}</p>}
      </header>
      <div className="[&_a]:text-accent [&_h2]:headline [&_td]:border-line [&_th]:text-muted flex flex-col gap-6 text-[17px] [&_h2]:text-2xl [&_li]:ml-5 [&_li]:list-disc [&_table]:w-full [&_td]:border-t [&_td]:py-2 [&_td]:pr-3 [&_td]:align-top [&_th]:pb-2 [&_th]:pr-3 [&_th]:text-left [&_th]:font-medium">
        {children}
      </div>
    </main>
  );
}
