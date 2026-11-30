import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="border-tide/20 text-foam/60 border-t text-xs">
      <nav
        aria-label="Site information"
        className="mx-auto flex max-w-6xl flex-wrap gap-x-5 gap-y-2 px-4 py-4 sm:px-6"
      >
        <Link href="/methodology" className="hover:underline">
          Methodology
        </Link>
        <Link href="/sources" className="hover:underline">
          Data sources &amp; licences
        </Link>
        <Link href="/privacy" className="hover:underline">
          Privacy
        </Link>
        <span className="ml-auto">Non-commercial · every claim links to its source</span>
      </nav>
    </footer>
  );
}
