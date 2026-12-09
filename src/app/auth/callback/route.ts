import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";

/** OAuth / PKCE code exchange. Email links use /auth/confirm instead. */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const next = safeNext(request.nextUrl.searchParams.get("next"));
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      await supabase.rpc("accept_invitations");
      return NextResponse.redirect(new URL(next, request.url));
    }
  }
  const url = new URL("/login", request.url);
  url.searchParams.set("error", "link");
  return NextResponse.redirect(url);
}
