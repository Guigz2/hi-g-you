import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

export async function middleware(req: NextRequest) {
  const res = NextResponse.next();

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return req.cookies.getAll();
        },
        setAll(cookies) {
          cookies.forEach(({ name, value, options }) =>
            res.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const { data } = await supabase.auth.getUser();
  const isAuthed = !!data.user;

  const path = req.nextUrl.pathname;
  const isAuthRoute = path === "/login" || path === "/register";
  const protectedPrefixes = [
    "/budget",
    "/courses",
    "/tasking",
    "/profile",
    "/cloud",
    "/appart",
    "/brief_dj"
  ];
  const isProtected = protectedPrefixes.some((p) => path.startsWith(p));

  // If not authenticated and hitting a protected route, go to login
  if (!isAuthed && isProtected && !isAuthRoute) {
    const redirectUrl = req.nextUrl.clone();
    redirectUrl.pathname = "/login";
    redirectUrl.searchParams.set(
      "redirectTo",
      req.nextUrl.pathname + req.nextUrl.search
    );
    return NextResponse.redirect(redirectUrl);
  }

  // If authenticated and trying to access auth routes, send to destination or home
  if (isAuthed && isAuthRoute) {
    // La destination peut contenir des paramètres (ex. /appart?ajouter=…) ; on ne garde que les chemins du site.
    const raw = req.nextUrl.searchParams.get("redirectTo") || "/";
    const target = raw.startsWith("/") && !raw.startsWith("//") ? new URL(raw, req.nextUrl.origin) : new URL("/", req.nextUrl.origin);
    return NextResponse.redirect(target);
  }

  return res;
}

export const config = {
  matcher: [
    // Run on all routes except static assets
    "/((?!_next/static|_next/image|favicon.ico|icons|.*\\.png$|.*\\.svg$).*)",
  ],
};
