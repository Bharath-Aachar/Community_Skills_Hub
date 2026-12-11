import { cookies } from "next/headers";
import {
  CHARACTER_COOKIE_NAME,
  DEFAULT_CHARACTER_VARIANT,
  parseCharacterVariant,
  type CharacterVariant,
} from "./characters";

/**
 * Resolves the user's chosen 3D character variant consistently on the server
 * from explicit user metadata or the preference cookie (never inferred from names).
 */
export async function getServerCharacterVariant(
  metaVariant?: unknown
): Promise<CharacterVariant> {
  const fromMeta = parseCharacterVariant(metaVariant);
  if (fromMeta) {
    return fromMeta;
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
