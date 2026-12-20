import { cookies } from "next/headers";
import {
  CHARACTER_COOKIE_NAME,
  DEFAULT_CHARACTER_VARIANT,
  parseCharacterVariant,
  type CharacterVariant,
} from "./characters";

/**
 * Resolves the user's chosen 3D character variant consistently on the server
 * from explicit user/profile preference first, or cookie for unauthenticated
 * visitors, falling back to DEFAULT_CHARACTER_VARIANT (never inferred from names).
 */
export async function getServerCharacterVariant(
  profileOrMetaVariant?: unknown,
  isAuthenticated: boolean = false
): Promise<CharacterVariant> {
  const fromProfile = parseCharacterVariant(profileOrMetaVariant);
  if (fromProfile) {
    return fromProfile;
  }

  // For authenticated users without a saved profile preference, return the
  // clean neutral fallback so another session's cookie cannot override them.
  if (isAuthenticated) {
    return DEFAULT_CHARACTER_VARIANT;
  }

  try {
    const cookieStore = await cookies();
    const fromCookie = parseCharacterVariant(
      cookieStore.get(CHARACTER_COOKIE_NAME)?.value
    );
    if (fromCookie) {
      return fromCookie;
    }
  } catch {
    // Ignore outside request cookie context
  }

  return DEFAULT_CHARACTER_VARIANT;
}
