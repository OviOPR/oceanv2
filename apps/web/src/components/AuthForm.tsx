"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { AuthFormState } from "@/lib/auth/schema";

interface Props {
  mode: "login" | "signup";
  action: (prev: AuthFormState, formData: FormData) => Promise<AuthFormState>;
}

const COPY = {
  login: {
    title: "Log in",
    submit: "Log in",
    alt: "No account yet?",
    altHref: "/signup",
    altLabel: "Sign up",
  },
  signup: {
    title: "Create an account",
    submit: "Sign up",
    alt: "Already have an account?",
    altHref: "/login",
    altLabel: "Log in",
  },
} as const;

const inputClass =
  "bg-abyss border-tide/40 focus:border-tide focus:ring-tide rounded-lg border px-3 py-2 outline-none focus:ring-1";

export function AuthForm({ mode, action }: Props) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const copy = COPY[mode];

  return (
    <main className="mx-auto flex w-full max-w-sm flex-col gap-6 px-4 py-16">
      <h1 className="text-3xl font-bold">{copy.title}</h1>
      <form action={formAction} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm">
          Email
          <input
            name="email"
            type="email"
            required
            autoComplete="email"
            defaultValue={state?.email}
            key={state?.email}
            className={inputClass}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Password
          <input
            name="password"
            type="password"
            required
            minLength={8}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            className={inputClass}
          />
        </label>
        {state?.error && (
          <p role="alert" className="rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-200">
            {state.error}
          </p>
        )}
        {state?.message && (
          <p role="status" className="bg-tide/20 rounded-lg px-3 py-2 text-sm">
            {state.message}
          </p>
        )}
        <button
          type="submit"
          disabled={pending}
          className="bg-tide text-abyss rounded-lg px-4 py-2 font-semibold disabled:opacity-60"
        >
          {pending ? "Please wait…" : copy.submit}
        </button>
      </form>
      <p className="text-foam/70 text-sm">
        {copy.alt}{" "}
        <Link href={copy.altHref} className="text-tide underline">
          {copy.altLabel}
        </Link>
      </p>
    </main>
  );
}
