import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { attachJwtCookieForUser, resolveUserProfile } from "@/lib/auth/session";
import {
  CHARACTER_COOKIE_NAME,
  parseCharacterVariant,
} from "@/lib/characters";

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

    const fullName =
      typeof body.fullName === "string" ? body.fullName.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const characterVariant = parseCharacterVariant(body.characterVariant);

    if (fullName.length < 2) {
      return NextResponse.json(
        { error: "Full name must be at least 2 characters." },
        { status: 400 }
      );
    }

    if (!EMAIL_REGEX.test(email)) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    if (password.length < 8 || !/(?=.*[a-zA-Z])(?=.*[0-9])/.test(password)) {
      return NextResponse.json(
        {
          error:
            "Password must be at least 8 characters long and include at least one letter and one number.",
        },
        { status: 400 }
      );
    }

    if (!characterVariant) {
      return NextResponse.json(
        { error: "Please choose either the Male or Female character." },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const { origin } = new URL(request.url);

    // Never trust client-supplied roles; public signups always receive participant role via DB trigger.
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
          character_variant: characterVariant,
        },
        emailRedirectTo: `${origin}/auth/callback?next=/explore`,
      },
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    if (!data.user) {
      return NextResponse.json(
        { error: "Unable to create user account." },
        { status: 500 }
      );
    }

    // If email verification is disabled and a session is immediately active, persist
    // character_variant to public.profiles (if migrated) and issue the app JWT cookie.
    if (data.session) {
      await supabase
        .from("profiles")
        .update({ character_variant: characterVariant })
        .eq("id", data.user.id)
        .then(
          () => null,
          () => null
        );

      const { profile } = await resolveUserProfile(supabase, data.user);
      if (profile) {
        const response = NextResponse.json(
          {
            user: profile,
            requiresEmailVerification: false,
          },
          { status: 201 }
        );
        await attachJwtCookieForUser(response, profile, true);
        response.cookies.set(CHARACTER_COOKIE_NAME, characterVariant, {
          path: "/",
          maxAge: 60 * 60 * 24 * 365,
          sameSite: "lax",
        });
        return response;
      }
    }

    const response = NextResponse.json(
      {
        user: {
          id: data.user.id,
          email: data.user.email || email,
          full_name: fullName,
          roles: ["participant"],
          character_variant: characterVariant,
        },
        requiresEmailVerification: true,
      },
      { status: 201 }
    );
    response.cookies.set(CHARACTER_COOKIE_NAME, characterVariant, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
    });
    return response;
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "An unexpected error occurred during signup.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
