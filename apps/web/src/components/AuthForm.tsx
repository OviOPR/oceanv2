"use client";

import Link from "next/link";
import { useActionState } from "react";
import { NereusMark } from "@/components/brand/NereusMark";
import type { AuthFormState } from "@/lib/auth/schema";

interface Props {
  mode: "login" | "signup";
  action: (prev: AuthFormState, formData: FormData) => Promise<AuthFormState>;
}

const COPY = {
  login: {
    title: "Sign in to Nereus",
    subtitle: "Members can ask more questions. Analysts review agent findings.",
    submit: "Continue",
    alt: "New to Nereus?",
    altHref: "/signup",
    altLabel: "Create an account",
  },
  signup: {
    title: "Create your account",
    subtitle: "Free. We only store your email and a hashed password.",
    submit: "Create account",
    alt: "Already have an account?",
    altHref: "/login",
    altLabel: "Sign in",
  },
} as const;

// Grouped fields like iOS: one rounded block, hairline between rows.
const fieldClass =
  "placeholder:text-muted w-full bg-transparent px-4 py-3.5 text-[16px] outline-none";

export function AuthForm({ mode, action }: Props) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const copy = COPY[mode];

  return (
    <main className="mx-auto flex w-full max-w-sm flex-col items-center px-4 py-16 text-center sm:py-24">
      <NereusMark size={56} />
      <h1 className="headline mt-6 text-3xl">{copy.title}</h1>
      <p className="text-muted mt-2 text-[15px]">{copy.subtitle}</p>

      <form action={formAction} className="mt-8 flex w-full flex-col gap-4 text-left">
        <div className="bg-surface border-line divide-line divide-y overflow-hidden rounded-2xl border shadow-[var(--shadow-float)] focus-within:ring-2 focus-within:ring-[color-mix(in_srgb,var(--nereus-accent)_45%,transparent)]">
          <label className="block">
            <span className="sr-only">Email</span>
            <input
              name="email"
              type="email"
              required
              autoComplete="email"
              placeholder="Email"
              defaultValue={state?.email}
              key={state?.email}
              className={fieldClass}
            />
          </label>
          <label className="block">
            <span className="sr-only">Password</span>
            <input
              name="password"
              type="password"
              required
              minLength={8}
              placeholder={mode === "signup" ? "Password (at least 8 characters)" : "Password"}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              className={fieldClass}
            />
          </label>
        </div>
        {state?.error && (
          <p
            role="alert"
            className="rounded-xl bg-red-500/10 px-4 py-2.5 text-[14px] text-red-700 dark:text-red-300"
          >
            {state.error}
          </p>
        )}
        {state?.message && (
          <p role="status" className="bg-accent/10 text-accent rounded-xl px-4 py-2.5 text-[14px]">
            {state.message}
          </p>
        )}
        <button
          type="submit"
          disabled={pending}
          className="bg-accent text-accent-ink rounded-full px-4 py-3 text-[16px] font-medium transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {pending ? "Please wait…" : copy.submit}
        </button>
      </form>
      <p className="text-muted mt-6 text-[14px]">
        {copy.alt}{" "}
        <Link href={copy.altHref} className="text-accent font-medium">
          {copy.altLabel}
        </Link>
      </p>
    </main>
  );
}
