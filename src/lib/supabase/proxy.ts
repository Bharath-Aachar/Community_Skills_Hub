import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  AUTH_COOKIE_NAME,
  clearAuthJwtCookie,
  setAuthJwtCookie,
  signAppJwt,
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
 * Protects participant (/explore, /participant/dashboard, /participant/my-registrations,
 * /participant/profile, /participant/submit-event, /participant/tracked) and organizer (/admin/*) routes.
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
  const userId =
    typeof claimsData?.claims?.sub === "string" ? claimsData.claims.sub : null;
  const hasSupabaseSession = Boolean(userId);

  // Verify application-signed HS256 JWT cookie (optional secondary cookie)
  const rawJwt = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  const jwtPayload = await verifyAppJwt(rawJwt);

  if ((rawJwt && !jwtPayload) || (rawJwt && !hasSupabaseSession)) {
    clearAuthJwtCookie(supabaseResponse);
  }

  // Supabase SSR session is authoritative for all protected routes & RLS queries
  const isAuthenticated = hasSupabaseSession;
  const { pathname } = request.nextUrl;

  const isParticipantProtectedRoute =
    pathname === "/explore" ||
    pathname.startsWith("/explore/") ||
    pathname === "/participant/dashboard" ||
    pathname.startsWith("/participant/dashboard/") ||
    pathname === "/participant/my-registrations" ||
    pathname.startsWith("/participant/my-registrations/") ||
    pathname === "/participant/profile" ||
    pathname.startsWith("/participant/profile/") ||
    pathname === "/participant/submit-event" ||
    pathname.startsWith("/participant/submit-event/") ||
    pathname === "/participant/tracked" ||
    pathname.startsWith("/participant/tracked/");

  if (isParticipantProtectedRoute && !isAuthenticated) {
    return redirectWithCookies(request, supabaseResponse, "/participant");
  }

  const isAdminProtectedRoute =
    pathname.startsWith("/admin") && pathname !== "/admin/login";

  if (isAdminProtectedRoute) {
    if (!isAuthenticated || !userId) {
      return redirectWithCookies(
        request,
        supabaseResponse,
        "/admin/login?error=unauthorized"
      );
    }

    // Always read authoritative roles from Supabase profiles instead of trusting cached JWT claims
    const { data: profile } = await supabase
      .from("profiles")
      .select("full_name, roles")
      .eq("id", userId)
      .maybeSingle();

    const dbRoles: string[] = Array.isArray(profile?.roles)
      ? profile.roles
      : [];
    const hasOrganizerAccess =
      dbRoles.includes("organizer") || dbRoles.includes("admin");

    if (!profile || !hasOrganizerAccess) {
      return redirectWithCookies(
        request,
        supabaseResponse,
        "/admin/login?error=unauthorized"
      );
    }

    // Keep cached csh_auth_token roles synchronized when an admin changes a user's roles
    const jwtRoles = jwtPayload?.roles || [];
    const rolesOutOfSync =
      Boolean(jwtPayload) &&
      (jwtRoles.length !== dbRoles.length ||
        jwtRoles.some((role, idx) => role !== dbRoles[idx]));

    if (rolesOutOfSync && jwtPayload) {
      try {
        const refreshedToken = await signAppJwt({
          sub: userId,
          email: jwtPayload.email,
          full_name: profile.full_name?.trim() || jwtPayload.full_name,
          roles: dbRoles,
        });
        setAuthJwtCookie(supabaseResponse, refreshedToken);
      } catch {
        // Ignore if JWT_SECRET is not configured; Supabase session + DB profiles remain authoritative
      }
    }
  }

  return supabaseResponse;
}
