import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";
import { accessFromUser } from "./lib/access/admin";
import { canAccessPath, homePath } from "./lib/access/roles";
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
  const isMaintenanceFlag = pathname === "/maintenance-status.json";

  if (isMarketplaceSyncApi || isCronSyncApi || isLivestreamFormWebhook || isMaintenanceFlag) {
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
  if (hasAuthCookie || pathname === '/login') {
    const result = await supabase.auth.getUser();
    if (result.data?.user) user = result.data.user;
    else if (!sessionValid) user = null;
  }

  const isLoginPage = pathname === "/login";
  const isRobotsTxt = pathname === "/robots.txt";
  const isGaransiPublic = isGaransiPublicPath(pathname);
  const isShopeeAuthPublic = isShopeeAuthPublicPath(pathname);
  const isShopifyAuthPublic = isShopifyAuthPublicPath(pathname);
  const isTiktokShopAuthPublic = isTiktokShopAuthPublicPath(pathname);
  const isMaintenancePage = pathname === "/maintenance";
  const isReleaseApi = pathname === "/api/release"
    || pathname === "/api/branding"
    || pathname.startsWith("/api/branding/");

  let maintenanceOn = false;
  try {
    const flagRes = await fetch(new URL("/maintenance-status.json", request.nextUrl.origin), {
      cache: "no-store",
    });
    if (flagRes.ok) {
      const flag = await flagRes.json();
      maintenanceOn = Boolean(flag?.on);
    }
  } catch {}

  // Login, Tracker Garansi, and marketplace OAuth callbacks stay reachable
  // without a dashboard session so the platform can redirect back with code.
  if (!user && !isLoginPage && !isRobotsTxt && !isGaransiPublic && !isShopeeAuthPublic && !isShopifyAuthPublic && !isTiktokShopAuthPublic && !isMaintenancePage) {
    const dest = request.nextUrl.clone();
    dest.pathname = maintenanceOn ? "/maintenance" : "/login";
    return NextResponse.redirect(dest);
  }

  // User sudah login tidak perlu buka halaman login lagi.
  // `/` masih halaman tabel Data Penjualan lama; Dashboard Utama ada di /penjualan.
  const access = user ? accessFromUser(user) : null;
  if (user && (isLoginPage || pathname === "/")) {
    const homeUrl = request.nextUrl.clone();
    homeUrl.pathname = (maintenanceOn && !access.isAdmin) ? "/maintenance" : homePath(access);
    return NextResponse.redirect(homeUrl);
  }

  const isApi = pathname.startsWith("/api/");
  if (maintenanceOn && !access?.isAdmin && !isLoginPage && !isMaintenancePage && !isRobotsTxt && !isGaransiPublic && !isShopeeAuthPublic && !isShopifyAuthPublic && !isTiktokShopAuthPublic) {
    if (isApi) {
      if (isReleaseApi || pathname === "/api/me") return response;
      return NextResponse.json(
        { error: "Situs sedang maintenance.", maintenance: true },
        { status: 503 },
      );
    }
    const dest = request.nextUrl.clone();
    dest.pathname = "/maintenance";
    return NextResponse.redirect(dest);
  }

  if (user && pathname.startsWith("/api/admin") && !access.isAdmin) {
    return NextResponse.json(
      { error: "Hanya admin yang boleh mengelola akses user." },
      { status: 403 },
    );
  }

  if (user && !isApi && !isGaransiPublic && !isShopeeAuthPublic && !isShopifyAuthPublic && !isTiktokShopAuthPublic && !canAccessPath(access, pathname)) {
    const dest = request.nextUrl.clone();
    dest.pathname = homePath(access);
    return NextResponse.redirect(dest);
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|robots.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
