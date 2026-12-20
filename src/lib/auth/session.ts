import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import type { createClient } from "@/lib/supabase/server";
import {
  parseCharacterVariant,
  type CharacterVariant,
} from "@/lib/characters";
import {
  AUTH_COOKIE_NAME,
  REMEMBER_ME_MAX_AGE_SECONDS,
  SESSION_MAX_AGE_SECONDS,
  setAuthJwtCookie,
  signAppJwt,
  verifyAppJwt,
  type AppJwtPayload,
} from "./jwt";

type ServerSupabaseClient = Awaited<ReturnType<typeof createClient>>;

export interface AuthenticatedProfileSummary {
  id: string;
  email: string;
  full_name: string;
  roles: string[];
  character_variant: CharacterVariant | null;
}

/**
 * Reads and verifies the application JWT from incoming Server Component / Route Handler cookies.
 */
export async function getVerifiedJwtFromCookies(): Promise<AppJwtPayload | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
    return await verifyAppJwt(token);
  } catch {
    return null;
  }
}

/**
 * Resolves authoritative user profile details (full_name and roles) from public.profiles
 * for a verified Supabase user.
 */
export async function resolveUserProfile(
  supabase: ServerSupabaseClient,
  user: User
): Promise<{ profile: AuthenticatedProfileSummary | null; error: string | null }> {
  let profileRow: {
    full_name?: string | null;
    roles?: string[] | null;
    character_variant?: string | null;
  } | null = null;

  const { data: primaryData, error: primaryError } = await supabase
    .from("profiles")
    .select("full_name, roles, character_variant")
    .eq("id", user.id)
    .maybeSingle();

  if (primaryError) {
    // Graceful fallback if character_variant migration is not yet applied remotely
    if (
      primaryError.code === "42703" ||
      primaryError.code === "PGRST204" ||
      (primaryError.message || "").includes("character_variant")
    ) {
      const { data: fallbackData, error: fallbackError } = await supabase
        .from("profiles")
        .select("full_name, roles")
        .eq("id", user.id)
        .maybeSingle();

      if (fallbackError) {
        return { profile: null, error: fallbackError.message };
      }
      profileRow = fallbackData;
    } else {
      return { profile: null, error: primaryError.message };
    }
  } else {
    profileRow = primaryData;
  }

  const email = user.email || "";
  const metaName =
    typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name.trim()
      : "";
  const fullName =
    profileRow?.full_name?.trim() ||
    metaName ||
    (email ? email.split("@")[0] : "Participant");

  const roles =
    Array.isArray(profileRow?.roles) && profileRow.roles.length > 0
      ? profileRow.roles
      : ["participant"];

  const characterVariant =
    parseCharacterVariant(profileRow?.character_variant) ??
    parseCharacterVariant(user.user_metadata?.character_variant);

  return {
    profile: {
      id: user.id,
      email,
      full_name: fullName,
      roles,
      character_variant: characterVariant,
    },
    error: null,
  };
}

/**
 * Mints a signed application JWT for a verified user and attaches it as an httpOnly cookie.
 */
export async function attachJwtCookieForUser(
  response: NextResponse,
  profile: AuthenticatedProfileSummary,
  rememberMe: boolean = true
): Promise<string> {
  const expiresIn = rememberMe ? "7d" : "1d";
  const maxAge = rememberMe
    ? REMEMBER_ME_MAX_AGE_SECONDS
    : SESSION_MAX_AGE_SECONDS;

  const token = await signAppJwt(
    {
      sub: profile.id,
      email: profile.email,
      full_name: profile.full_name,
      roles: profile.roles,
    },
    expiresIn
  );

  setAuthJwtCookie(response, token, maxAge);
  return token;
}
