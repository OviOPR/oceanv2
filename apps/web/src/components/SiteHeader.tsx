import Link from "next/link";
import { getSession } from "@/lib/auth/session";

export async function SiteHeader() {
  const session = await getSession();

  return (
    <header className="border-tide/20 border-b">
      <nav className="h-13 mx-auto flex max-w-6xl items-center justify-between gap-3 whitespace-nowrap px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3 sm:gap-5">
          <Link href="/" className="text-sm font-semibold sm:text-base">
            Ocean Intelligence
          </Link>
          <Link href="/map" className="text-foam/80 text-sm hover:underline">
            Map
          </Link>
          <Link href="/chat" className="text-foam/80 text-sm hover:underline">
            Assistant
          </Link>
        </div>
        {session ? (
          <div className="flex items-center gap-3 text-sm sm:gap-4">
            {session.role === "analyst" && (
              <Link href="/admin/agents" className="text-tide hover:underline">
                Admin
              </Link>
            )}
            <Link href="/account" className="hover:underline">
              <span className="hidden md:inline">{session.email}</span>
              <span className="md:hidden">Account</span>
              <span className="text-tide ml-2 hidden capitalize sm:inline">({session.role})</span>
            </Link>
            <form action="/auth/signout" method="post">
              <button type="submit" className="text-foam/80 hover:underline">
                Log out
              </button>
            </form>
          </div>
        ) : (
          <div className="flex items-center gap-3 text-sm sm:gap-4">
            <Link href="/login" className="hover:underline">
              Log in
            </Link>
            <Link
              href="/signup"
              className="bg-tide text-abyss hidden rounded-lg px-3 py-1.5 font-semibold sm:inline-block"
            >
              Sign up
            </Link>
          </div>
        )}
      </nav>
    </header>
  );
}
