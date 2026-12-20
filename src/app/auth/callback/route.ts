import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { attachJwtCookieForUser, resolveUserProfile } from "@/lib/auth/session";
import { CHARACTER_COOKIE_NAME } from "@/lib/characters";

/**
 * Validates that a redirect path is a safe internal relative path.
 * Prevents open-redirect attacks (e.g. //evil.com or https://evil.com).
 */
function getSafeRedirectUrl(next: string | null, origin: string): string {
  if (!next) {
    return `${origin}/explore`;
  }

  // Must be a relative path starting with '/', not '//' or '/\', and without protocols
  const isSafeRelative =
    next.startsWith("/") &&
    !next.startsWith("//") &&
    !next.startsWith("/\\") &&
    !next.includes(":") &&
    !next.includes("\\");

  if (!isSafeRelative) {
    return `${origin}/explore`;
  }

  return `${origin}${next}`;
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next");
  const error = searchParams.get("error");
  const errorDescription = searchParams.get("error_description");

  const destination = getSafeRedirectUrl(next, origin);

  if (error) {
    const message = errorDescription || error;
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent(message)}`
    );
  }

  if (code) {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabasePublishableKey =
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabasePublishableKey) {
      return NextResponse.redirect(
        `${origin}/login?error=${encodeURIComponent(
          "Authentication configuration is unavailable."
        )}`
      );
    }

    try {
      const response = NextResponse.redirect(destination);

      const supabase = createServerClient(supabaseUrl, supabasePublishableKey, {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) =>
              response.cookies.set(name, value, options)
            );
          },
        },
      });

      const { error: exchangeError } =
        await supabase.auth.exchangeCodeForSession(code);

      if (exchangeError) {
        return NextResponse.redirect(
          `${origin}/login?error=${encodeURIComponent(
            "The verification link is invalid or has expired. Please request a new one."
          )}`
        );
      }

      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        const { profile } = await resolveUserProfile(supabase, user);
        if (profile) {
          await attachJwtCookieForUser(response, profile, true);
          if (profile.character_variant) {
            response.cookies.set(
              CHARACTER_COOKIE_NAME,
              profile.character_variant,
              {
                path: "/",
                maxAge: 60 * 60 * 24 * 365,
                sameSite: "lax",
              }
            );
          } else {
            response.cookies.delete(CHARACTER_COOKIE_NAME);
          }
        }
      }

      return response;
    } catch {
      return NextResponse.redirect(
        `${origin}/login?error=${encodeURIComponent(
          "Unable to verify your session. Please try signing in directly."
        )}`
      );
    }
  }

  return NextResponse.redirect(`${origin}/login`);
}
