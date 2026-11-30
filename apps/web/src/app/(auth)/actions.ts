"use server";

import { headers } from "next/headers";
import { checkRateLimit, POLICIES } from "@/lib/security/rate-limit";
import { redirect } from "next/navigation";
import { parseCredentials, type AuthFormState } from "@/lib/auth/schema";
import { NOT_CONFIGURED_MESSAGE } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

const TOO_MANY = "Too many attempts. Please wait a few minutes and try again.";

export async function login(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const email = String(formData.get("email") ?? "").slice(0, 320);
  if (
    !(await checkRateLimit(POLICIES.login(), { userId: null, headers: await headers() })).allowed
  ) {
    return { error: TOO_MANY, email };
  }
  const parsed = parseCredentials(formData);
  if (!parsed.ok) return { error: parsed.error, email };

  const supabase = await createClient();
  if (!supabase) return { error: NOT_CONFIGURED_MESSAGE, email };

  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: error.message, email };
  redirect("/account");
}

export async function signup(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const email = String(formData.get("email") ?? "").slice(0, 320);
  if (
    !(await checkRateLimit(POLICIES.signup(), { userId: null, headers: await headers() })).allowed
  ) {
    return { error: TOO_MANY, email };
  }
  const parsed = parseCredentials(formData);
  if (!parsed.ok) return { error: parsed.error, email };

  const supabase = await createClient();
  if (!supabase) return { error: NOT_CONFIGURED_MESSAGE, email };

  const origin = (await headers()).get("origin") ?? "http://localhost:3000";
  const { data, error } = await supabase.auth.signUp({
    ...parsed.data,
    options: { emailRedirectTo: `${origin}/auth/confirm` },
  });
  if (error) return { error: error.message, email };

  // With email confirmation on (production), there is no session yet.
  if (!data.session) return { message: "Check your email to confirm your account." };
  redirect("/account");
}
