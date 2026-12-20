"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { updateMyProfileName } from "@/lib/profile";
import {
  CHARACTER_COOKIE_NAME,
  type CharacterVariant,
} from "@/lib/characters";
import type {
  ParticipantProfile,
  ProfileOperationResult,
} from "@/types/profile";

/**
 * Server Action enabling an authenticated participant to update their own
 * display name and optional 3D character preference.
 */
export async function updateParticipantProfileAction(
  fullName: string,
  characterVariant?: CharacterVariant | null
): Promise<ProfileOperationResult<ParticipantProfile>> {
  const result = await updateMyProfileName(fullName, characterVariant);

  if (result.data) {
    if (result.data.character_variant) {
      try {
        const cookieStore = await cookies();
        cookieStore.set(CHARACTER_COOKIE_NAME, result.data.character_variant, {
          path: "/",
          maxAge: 60 * 60 * 24 * 365,
          sameSite: "lax",
        });
      } catch {
        // Ignore cookie write failure if unavailable
      }
    }

    revalidatePath("/participant/profile");
    revalidatePath("/participant/dashboard");
    revalidatePath("/participant/my-registrations");
    revalidatePath("/explore");
    revalidatePath("/");
  }

  return result;
}
