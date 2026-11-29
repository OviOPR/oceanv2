import Link from "next/link";
import { getSession } from "@/lib/auth/session";

export async function SiteHeader() {
  const session = await getSession();

  return (
    <header className="border-tide/20 border-b">
      <nav className="h-13 mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-5">
          <Link href="/" className="font-semibold">
            Ocean Intelligence
          </Link>
          <Link href="/map" className="text-foam/80 text-sm hover:underline">
            Map
          </Link>
        </div>
        {session ? (
          <div className="flex items-center gap-4 text-sm">
            <Link href="/account" className="hover:underline">
              {session.email}
              <span className="text-tide ml-2 capitalize">({session.role})</span>
            </Link>
            <form action="/auth/signout" method="post">
              <button type="submit" className="text-foam/80 hover:underline">
                Log out
              </button>
            </form>
          </div>
        ) : (
          <div className="flex items-center gap-4 text-sm">
            <Link href="/login" className="hover:underline">
              Log in
            </Link>
            <Link
              href="/signup"
              className="bg-tide text-abyss rounded-lg px-3 py-1.5 font-semibold"
            >
              Sign up
            </Link>
          </div>
        )}
      </nav>
    </header>
  );
}
