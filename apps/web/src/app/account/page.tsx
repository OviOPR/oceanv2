import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Account · Ocean Intelligence" };

export default async function AccountPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 px-4 py-16">
      <h1 className="text-3xl font-bold">Your account</h1>
      <dl className="bg-deep/60 border-tide/30 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-xl border p-5">
        <dt className="text-foam/70">Email</dt>
        <dd>{session.email}</dd>
        <dt className="text-foam/70">Role</dt>
        <dd className="capitalize">{session.role}</dd>
      </dl>
      <p className="text-foam/70 text-sm">
        {session.role === "analyst"
          ? "As an analyst you can see unverified agent output and approve events."
          : "Members see corroborated and confirmed data. Analyst access is granted by an administrator."}
      </p>
    </main>
  );
}
