import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { clearAuthJwtCookie } from "@/lib/auth/jwt";
import { resolveUserProfile } from "@/lib/auth/session";

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      const response = NextResponse.json(
        { error: "Unauthorized" },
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
      return NextResponse.json(
        { error: "Unable to resolve profile." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        user: {
          id: profile.id,
          email: profile.email,
          full_name: profile.full_name,
          roles: profile.roles,
          character_variant:
            typeof user.user_metadata?.character_variant === "string"
              ? user.user_metadata.character_variant
              : null,
        },
      },
      { status: 200 }
    );
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
}
