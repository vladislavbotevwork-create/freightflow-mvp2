import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";

const TYPES: EmailOtpType[] = ["signup", "invite", "recovery", "email_change", "email", "magiclink"];

/** Handles links from auth emails: ?token_hash=...&type=...&next=/path */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const tokenHash = q.get("token_hash");
  const type = q.get("type") as EmailOtpType | null;
  const fallback = type === "recovery" || type === "invite" ? "/account/password" : "/dashboard";
  const next = safeNext(q.get("next"), fallback);

  if (tokenHash && type && TYPES.includes(type)) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) {
      await supabase.rpc("accept_invitations");
      return NextResponse.redirect(new URL(next, request.url));
    }
  }
  const url = new URL("/login", request.url);
  url.searchParams.set("error", "link");
  return NextResponse.redirect(url);
}
