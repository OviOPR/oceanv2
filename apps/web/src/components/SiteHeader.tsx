import Link from "next/link";
import { NereusLogo } from "@/components/brand/NereusMark";
import { SyncStatus } from "@/components/sync/SyncStatus";
import { getSession } from "@/lib/auth/session";
import { getSyncStatus, updatedAgo } from "@/lib/sync/status";

const NAV = [
  { href: "/map", label: "Map" },
  { href: "/chat", label: "Ask Nereus" },
  { href: "/methodology", label: "How it works" },
];

export async function SiteHeader() {
  const [session, sync] = await Promise.all([getSession(), getSyncStatus()]);

  return (
    <header className="material border-line sticky top-0 z-40 border-b">
      <nav className="mx-auto flex h-12 max-w-6xl items-center justify-between gap-4 whitespace-nowrap px-4 text-[13px] sm:px-6">
        <div className="flex items-center gap-6">
          <Link href="/" aria-label="Nereus home" className="flex items-center">
            <NereusLogo size={26} />
          </Link>
          <div className="hidden items-center gap-6 sm:flex">
            {NAV.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className="text-ink/80 hover:text-ink transition-colors"
              >
                {n.label}
              </Link>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-4">
          {sync && (
            <SyncStatus
              updated={sync.last_sync ? updatedAgo(sync.last_sync) : null}
              running={sync.running}
              canSync={session?.role === "analyst"}
            />
          )}
          <div className="flex items-center gap-4 sm:hidden">
            <Link href="/map" className="text-ink/80">
              Map
            </Link>
            <Link href="/chat" className="text-ink/80">
              Ask
            </Link>
          </div>
          {session ? (
            <>
              <Link
                href="/account"
                className="bg-fill text-ink rounded-full px-3 py-1 transition-opacity hover:opacity-80"
                title={session.email}
              >
                <span className="hidden md:inline">{session.email}</span>
                <span className="md:hidden">Account</span>
              </Link>
              <form action="/auth/signout" method="post" className="hidden sm:block">
                <button type="submit" className="text-muted hover:text-ink transition-colors">
                  Log out
                </button>
              </form>
            </>
          ) : (
            <>
              <Link href="/login" className="text-ink/80 hover:text-ink transition-colors">
                Log in
              </Link>
              <Link
                href="/signup"
                className="bg-accent text-accent-ink hidden rounded-full px-3.5 py-1 font-medium transition-opacity hover:opacity-90 sm:inline-block"
              >
                Sign up
              </Link>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}
