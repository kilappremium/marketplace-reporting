import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";
import { isGaransiPublicPath } from "./lib/garansi/constants";
import { isShopeeAuthPublicPath, isShopifyAuthPublicPath, isTiktokShopAuthPublicPath } from "./lib/shopeeAuthPaths.js";

export async function middleware(request) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });

          response = NextResponse.next({ request });

          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
        },
      },
    },
  );

  const pathname = request.nextUrl.pathname;
  const isMarketplaceSyncApi = pathname === "/api/marketplace/sync";
  const isCronSyncApi = pathname.startsWith("/api/cron/");
  const isLivestreamFormWebhook = pathname === "/api/livestream/google-form";

  if (isMarketplaceSyncApi || isCronSyncApi || isLivestreamFormWebhook) {
    return response;
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();
  const sessionValid = Boolean(session?.user)
    && Number(session?.expires_at || 0) * 1000 > Date.now() + 20_000;
  const hasAuthCookie = request.cookies.getAll().some((cookie) => (
    cookie.name.includes('-auth-token')
  ));

  let user = sessionValid ? session.user : null;
  if (!sessionValid && (hasAuthCookie || pathname === '/login')) {
    const result = await supabase.auth.getUser();
    user = result.data?.user ?? null;
  }

  const isLoginPage = pathname === "/login";
  const isGaransiPublic = isGaransiPublicPath(pathname);
  const isShopeeAuthPublic = isShopeeAuthPublicPath(pathname);
  const isShopifyAuthPublic = isShopifyAuthPublicPath(pathname);
  const isTiktokShopAuthPublic = isTiktokShopAuthPublicPath(pathname);

  // Login, Tracker Garansi, and marketplace OAuth callbacks stay reachable
  // without a dashboard session so the platform can redirect back with code.
  if (!user && !isLoginPage && !isGaransiPublic && !isShopeeAuthPublic && !isShopifyAuthPublic && !isTiktokShopAuthPublic) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    return NextResponse.redirect(loginUrl);
  }

  // User sudah login tidak perlu buka halaman login lagi
  if (user && isLoginPage) {
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = "/";
    return NextResponse.redirect(homeUrl);
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
