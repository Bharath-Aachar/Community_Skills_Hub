import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  AUTH_COOKIE_NAME,
  clearAuthJwtCookie,
  verifyAppJwt,
} from "@/lib/auth/jwt";

function redirectWithCookies(
  request: NextRequest,
  sourceResponse: NextResponse,
  targetPath: string
): NextResponse {
  const redirectResponse = NextResponse.redirect(
    new URL(targetPath, request.url)
  );
  sourceResponse.cookies.getAll().forEach((cookie) => {
    redirectResponse.cookies.set(cookie);
  });
  return redirectResponse;
}

/**
 * Updates the Supabase session and verifies the application JWT cookie.
 * Protects participant (/explore, /participant/dashboard) and organizer (/admin/*) routes.
 */
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabasePublishableKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // If environment variables are not yet configured in .env,
  // pass the request through safely to avoid build or boot interruptions.
  if (!supabaseUrl || !supabasePublishableKey) {
    return supabaseResponse;
  }

  const supabase = createServerClient(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  // Refresh and verify Supabase session claims against JWKS
  const { data: claimsData } = await supabase.auth.getClaims();
  const hasSupabaseSession = Boolean(claimsData?.claims?.sub);

  // Verify application-signed HS256 JWT cookie
  const rawJwt = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  const jwtPayload = await verifyAppJwt(rawJwt);

  if (rawJwt && !jwtPayload) {
    clearAuthJwtCookie(supabaseResponse);
  }

  const isAuthenticated = Boolean(jwtPayload) || hasSupabaseSession;
  const { pathname } = request.nextUrl;

  const isParticipantProtectedRoute =
    pathname === "/explore" ||
    pathname.startsWith("/explore/") ||
    pathname === "/participant/dashboard" ||
    pathname.startsWith("/participant/dashboard/");

  if (isParticipantProtectedRoute && !isAuthenticated) {
    return redirectWithCookies(request, supabaseResponse, "/participant");
  }

  const isAdminProtectedRoute =
    pathname.startsWith("/admin") && pathname !== "/admin/login";

  if (isAdminProtectedRoute) {
    if (!isAuthenticated) {
      return redirectWithCookies(
        request,
        supabaseResponse,
        "/admin/login?error=unauthorized"
      );
    }

    if (
      jwtPayload &&
      !jwtPayload.roles.includes("organizer") &&
      !jwtPayload.roles.includes("admin")
    ) {
      return redirectWithCookies(
        request,
        supabaseResponse,
        "/admin/login?error=unauthorized"
      );
    }
  }

  return supabaseResponse;
}
