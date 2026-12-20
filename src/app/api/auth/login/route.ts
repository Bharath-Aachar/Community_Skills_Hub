import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { clearAuthJwtCookie } from "@/lib/auth/jwt";
import { attachJwtCookieForUser, resolveUserProfile } from "@/lib/auth/session";
import { CHARACTER_COOKIE_NAME } from "@/lib/characters";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload." },
        { status: 400 }
      );
    }

    const email = typeof body.email === "string" ? body.email.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const portal = body.portal === "organizer" ? "organizer" : "participant";
    const rememberMe = body.rememberMe !== false;

    if (!EMAIL_REGEX.test(email)) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    if (!password) {
      return NextResponse.json(
        { error: "Please enter your password." },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    const { data: authData, error: authError } =
      await supabase.auth.signInWithPassword({
        email,
        password,
      });

    if (authError) {
      const lower = authError.message.toLowerCase();
      if (lower.includes("invalid login credentials")) {
        return NextResponse.json(
          {
            error:
              portal === "organizer"
                ? "Invalid organizer credentials. Please check your email and password."
                : "Invalid email or password. Please check your credentials and try again.",
          },
          { status: 401 }
        );
      }
      if (lower.includes("email not confirmed")) {
        return NextResponse.json(
          {
            error:
              "Your email address has not been confirmed yet. Please verify your email inbox.",
          },
          { status: 403 }
        );
      }
      return NextResponse.json({ error: authError.message }, { status: 401 });
    }

    if (!authData.user) {
      return NextResponse.json(
        { error: "Authentication failed. No user record returned." },
        { status: 401 }
      );
    }

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      await supabase.auth.signOut();
      const response = NextResponse.json(
        { error: "Unable to verify account credentials." },
        { status: 401 }
      );
      clearAuthJwtCookie(response);
      return response;
    }

    const { profile, error: profileError } = await resolveUserProfile(
      supabase,
      user
    );

    if (profileError || !profile) {
      await supabase.auth.signOut();
      const response = NextResponse.json(
        {
          error:
            portal === "organizer"
              ? "Access Denied: Organizer profile not found or permissions unassigned."
              : "Unable to load your user profile.",
          code: portal === "organizer" ? "FORBIDDEN_PORTAL" : "PROFILE_ERROR",
        },
        { status: portal === "organizer" ? 403 : 500 }
      );
      clearAuthJwtCookie(response);
      return response;
    }

    if (portal === "organizer") {
      const hasOrganizerAccess =
        profile.roles.includes("organizer") || profile.roles.includes("admin");

      if (!hasOrganizerAccess) {
        await supabase.auth.signOut();
        const response = NextResponse.json(
          {
            error:
              "Access Denied: Your account currently has participant permissions only. Organizer credentials are required for this portal.",
            code: "FORBIDDEN_PORTAL",
          },
          { status: 403 }
        );
        clearAuthJwtCookie(response);
        return response;
      }
    }

    const response = NextResponse.json({ user: profile }, { status: 200 });
    await attachJwtCookieForUser(response, profile, rememberMe);
    if (profile.character_variant) {
      response.cookies.set(CHARACTER_COOKIE_NAME, profile.character_variant, {
        path: "/",
        maxAge: 60 * 60 * 24 * 365,
        sameSite: "lax",
      });
    } else {
      response.cookies.delete(CHARACTER_COOKIE_NAME);
    }
    return response;
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "An unexpected error occurred during sign in.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
