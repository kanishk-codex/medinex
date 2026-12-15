import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { readProfile } from "./lib/account";
import { isAuthScreen, roleCanAccess } from "./lib/roles";

function supabaseConfigured() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ?? "";
  if (!url || !key) return false;
  if (url.includes("your-project.supabase.co") || key === "your-supabase-publishable-key") return false;

  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  if (!supabaseConfigured()) {
    if (isAuthScreen(pathname)) return NextResponse.next();
    return NextResponse.redirect(new URL("/login", request.url));
  }

  let response = NextResponse.next({ request });

  function redirectTo(path: string) {
    const url = request.nextUrl.clone();
    url.pathname = path;
    url.search = path === "/login" && pathname === "/auth/reset" ? "?mode=forgot" : "";
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((cookie) => {
      redirect.cookies.set(cookie);
    });
    return redirect;
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },

        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );

          response = NextResponse.next({ request });

          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if ((!user || error) && pathname !== "/login") {
    return redirectTo("/login");
  }

  if (!user || error) {
    return response;
  }

  let account;
  try {
    account = await readProfile(supabase, user);
  } catch {
    account = null;
  }

  if (!account || account.unresolved || !account.role || !account.home) {
    if (pathname === "/login") return response;
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "?error=role";
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((cookie) => {
      redirect.cookies.set(cookie);
    });
    return redirect;
  }

  const home = account.role === "owner" ? "/owner" : account.home;

  if (pathname === "/login") {
    return redirectTo(home);
  }

  if (pathname === "/auth/reset") {
    return response;
  }

  if (!roleCanAccess(account.role, pathname)) {
    return redirectTo(home);
  }

  return response;
}

export const config = {
  matcher: [
    "/",
    "/patients/:path*",
    "/appointments/:path*",
    "/scribe/:path*",
    "/records/:path*",
    "/settings/:path*",
    "/owner",
    "/owner/:path*",
    "/hospital",
    "/hospital/:path*",
    "/portal",
    "/portal/:path*",
    "/auth/reset",
    "/login",
  ],
};
