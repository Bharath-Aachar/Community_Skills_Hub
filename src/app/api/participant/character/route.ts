import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  CHARACTER_COOKIE_NAME,
  parseCharacterVariant,
} from "@/lib/characters";

/**
 * Saves the participant's chosen 3D character variant in a cookie (for immediate
 * SSR/guest consistency across Welcome and Dashboard pages) and persists it to
 * Supabase Auth user_metadata when signed in (preserving existing DB schemas).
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

    let persistedToUserMetadata = false;

    try {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        const { error: updateError } = await supabase.auth.updateUser({
          data: { character_variant: variant },
        });
        if (!updateError) {
          persistedToUserMetadata = true;
        }
      }
    } catch {
      // Guest selection still persists cleanly via HTTP cookie + client storage
    }

    const response = NextResponse.json({
      ok: true,
      variant,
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
