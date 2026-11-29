import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";

// Server-side guard for every /admin page: analysts only. RLS enforces the
// same rule on the data, so this is defence in depth, not the only check.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "analyst") notFound();
  return <>{children}</>;
}
