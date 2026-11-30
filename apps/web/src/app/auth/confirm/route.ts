import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const confirmSchema = z.object({
  token_hash: z.string().min(8).max(512),
  type: z.enum(["signup", "invite", "magiclink", "recovery", "email_change", "email"]),
});

// Target of the email-confirmation link (used when confirmations are enabled).
// Always redirects to a fixed local path: never to a URL taken from the query.
export async function GET(request: NextRequest) {
  const parsed = confirmSchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  const supabase = await createClient();
  if (supabase && parsed.success) {
    const { error } = await supabase.auth.verifyOtp(parsed.data);
    if (!error) return NextResponse.redirect(new URL("/account", request.url));
  }
  return NextResponse.redirect(new URL("/login?error=confirmation", request.url));
}
