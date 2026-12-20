import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  CHARACTER_COOKIE_NAME,
  parseCharacterVariant,
} from "@/lib/characters";

/**
 * Saves the participant's chosen 3D character variant:
 * - Updates public.profiles.character_variant (when signed in and migration applied)
 * - Persists character_variant in Supabase Auth user_metadata (when signed in)
 * - Sets the preference cookie for SSR consistency across Welcome & Dashboard views
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const variant = parseCharacterVariant(body?.variant);

    if (!variant) {
      return NextResponse.json(
        { error: "Character variant must be 'female' or 'male'." },
        { status: 400 }
      );
    }

    let persistedToProfile = false;
    let persistedToUserMetadata = false;

    try {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        const [profileRes, authRes] = await Promise.all([
          supabase
            .from("profiles")
            .update({ character_variant: variant })
            .eq("id", user.id)
            .select("id")
            .maybeSingle(),
          supabase.auth.updateUser({
            data: { character_variant: variant },
          }),
        ]);

        if (!profileRes.error && profileRes.data) {
          persistedToProfile = true;
        }
        if (!authRes.error) {
          persistedToUserMetadata = true;
        }
      }
    } catch {
      // Guest selection still persists cleanly via cookie + client storage
    }

    const response = NextResponse.json({
      ok: true,
      variant,
      persistedToProfile,
      persistedToUserMetadata,
    });

    response.cookies.set(CHARACTER_COOKIE_NAME, variant, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
    });

    return response;
  } catch {
    return NextResponse.json(
      { error: "Unable to save character selection." },
      { status: 500 }
    );
  }
}
