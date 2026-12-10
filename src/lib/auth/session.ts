import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import type { createClient } from "@/lib/supabase/server";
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
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("full_name, roles")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    return { profile: null, error: profileError.message };
  }

  const email = user.email || "";
  const metaName =
    typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name.trim()
      : "";
  const fullName =
    profile?.full_name?.trim() ||
    metaName ||
    (email ? email.split("@")[0] : "Participant");

  const roles =
    Array.isArray(profile?.roles) && profile.roles.length > 0
      ? profile.roles
      : ["participant"];

  return {
    profile: {
      id: user.id,
      email,
      full_name: fullName,
      roles,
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
