import { NextResponse } from "next/server";
import { readProfile } from "../../../lib/account";
import { safeNextPath } from "../../../lib/roles";
import { createServerSupabase } from "../../../lib/server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = safeNextPath(url.searchParams.get("next"));

  if (!code) {
    return NextResponse.redirect(new URL("/login?error=link", url.origin));
  }

  const supabase = await createServerSupabase();
  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    return NextResponse.redirect(new URL("/login?error=link", url.origin));
  }

  if (next) {
    return NextResponse.redirect(new URL(next, url.origin));
  }

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.redirect(new URL("/login?error=link", url.origin));
  }

  try {
    const account = await readProfile(supabase, user);
    const home = account.role === "owner" ? "/owner" : account.home;
    if (account.unresolved || !home) {
      return NextResponse.redirect(new URL("/login?error=role", url.origin));
    }
    return NextResponse.redirect(new URL(home, url.origin));
  } catch {
    return NextResponse.redirect(new URL("/login?error=role", url.origin));
  }
}
