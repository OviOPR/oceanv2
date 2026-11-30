import Link from "next/link";
import { NereusMark } from "@/components/brand/NereusMark";

export function SiteFooter() {
  return (
    <footer className="border-line text-muted border-t text-xs">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-center gap-2">
          <NereusMark size={16} />
          <span>Nereus · Non-commercial · Every claim links to its source.</span>
        </div>
        <nav aria-label="Site information" className="flex flex-wrap gap-x-5 gap-y-2">
          <Link href="/methodology" className="hover:text-ink transition-colors">
            Methodology
          </Link>
          <Link href="/sources" className="hover:text-ink transition-colors">
            Data sources &amp; licences
          </Link>
          <Link href="/privacy" className="hover:text-ink transition-colors">
            Privacy
          </Link>
        </nav>
      </div>
    </footer>
  );
}
