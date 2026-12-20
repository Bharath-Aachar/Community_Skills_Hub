import { createClient } from "@/lib/supabase/server";
import { hasValidParticipantProfileRole } from "@/lib/registrations/validation";
import {
  parseCharacterVariant,
  type CharacterVariant,
} from "@/lib/characters";
import type {
  ParticipantProfile,
  ProfileOperationResult,
} from "@/types/profile";
import { validateProfileFullName } from "./validation";

interface ProfileRow {
  id: string;
  full_name: string;
  roles: string[];
  character_variant?: string | null;
  created_at: string;
  updated_at: string;
}

function isMissingCharacterColumnError(
  code?: string | null,
  message?: string | null
): boolean {
  return (
    code === "42703" ||
    code === "PGRST204" ||
    (message || "").includes("character_variant")
  );
}

function buildParticipantProfile(
  row: ProfileRow,
  email: string,
  authCreatedAt: string | null,
  metaFullName?: unknown,
  metaCharacterVariant?: unknown
): ParticipantProfile {
  const metaName =
    typeof metaFullName === "string" ? metaFullName.trim() : "";
  const resolvedFullName = row.full_name?.trim() || metaName;
  const roles =
    Array.isArray(row.roles) && row.roles.length > 0
      ? row.roles
      : ["participant"];
  const resolvedCharacter: CharacterVariant | null =
    parseCharacterVariant(row.character_variant) ??
    parseCharacterVariant(metaCharacterVariant);

  return {
    id: row.id,
    full_name: resolvedFullName,
    email,
    roles,
    character_variant: resolvedCharacter,
    created_at: row.created_at,
    updated_at: row.updated_at,
    auth_created_at: authCreatedAt,
  };
}

/**
 * Fetches the authenticated participant's profile from public.profiles
 * combined with read-only Supabase Auth email and creation metadata.
 */
export async function getMyProfile(): Promise<
  ProfileOperationResult<ParticipantProfile>
> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return {
        data: null,
        error: {
          message: "You must be signed in to view your profile.",
          code: "UNAUTHORIZED",
        },
      };
    }

    let profile: ProfileRow | null = null;
    const { data: primaryProfile, error: primaryError } = await supabase
      .from("profiles")
      .select("id, full_name, roles, character_variant, created_at, updated_at")
      .eq("id", user.id)
      .maybeSingle();

    if (primaryError) {
      if (isMissingCharacterColumnError(primaryError.code, primaryError.message)) {
        const { data: fallbackProfile, error: fallbackError } = await supabase
          .from("profiles")
          .select("id, full_name, roles, created_at, updated_at")
          .eq("id", user.id)
          .maybeSingle();

        if (fallbackError) {
          return {
            data: null,
            error: {
              message: fallbackError.message || "Failed to load your profile.",
              code: fallbackError.code,
            },
          };
        }
        profile = fallbackProfile as ProfileRow | null;
      } else {
        return {
          data: null,
          error: {
            message: primaryError.message || "Failed to load your profile.",
            code: primaryError.code,
          },
        };
      }
    } else {
      profile = primaryProfile as ProfileRow | null;
    }

    if (!profile) {
      return {
        data: null,
        error: {
          message: "User profile record not found.",
          code: "NOT_FOUND",
        },
      };
    }

    const row = profile as ProfileRow;
    if (!hasValidParticipantProfileRole(row.roles)) {
      return {
        data: null,
        error: {
          message:
            "Permission denied. Your account lacks an active community role.",
          code: "FORBIDDEN",
        },
      };
    }

    return {
      data: buildParticipantProfile(
        row,
        user.email ?? "",
        user.created_at ?? null,
        user.user_metadata?.full_name,
        user.user_metadata?.character_variant
      ),
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while loading your profile.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Updates the authenticated participant's editable `full_name` and optional
 * `character_variant` on public.profiles under existing RLS and column-level grants.
 */
export async function updateMyProfileName(
  fullNameInput: unknown,
  characterVariantInput?: unknown
): Promise<ProfileOperationResult<ParticipantProfile>> {
  const validation = validateProfileFullName(fullNameInput);
  if (!validation.valid) {
    return {
      data: null,
      error: {
        message: validation.error || "Please enter a valid full name.",
        code: "VALIDATION_ERROR",
      },
    };
  }

  let parsedCharacter: CharacterVariant | undefined;
  if (characterVariantInput !== undefined && characterVariantInput !== null) {
    const validChar = parseCharacterVariant(characterVariantInput);
    if (!validChar) {
      return {
        data: null,
        error: {
          message: "Character selection must be either male or female.",
          code: "VALIDATION_ERROR",
        },
      };
    }
    parsedCharacter = validChar;
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return {
        data: null,
        error: {
          message: "You must be signed in to update your profile.",
          code: "UNAUTHORIZED",
        },
      };
    }

    const { data: existingProfile, error: lookupError } = await supabase
      .from("profiles")
      .select("roles")
      .eq("id", user.id)
      .maybeSingle();

    if (lookupError) {
      return {
        data: null,
        error: {
          message:
            lookupError.message || "Unable to verify your profile permissions.",
          code: lookupError.code,
        },
      };
    }

    if (!existingProfile) {
      return {
        data: null,
        error: {
          message: "User profile record not found.",
          code: "NOT_FOUND",
        },
      };
    }

    const existingRoles = Array.isArray(existingProfile.roles)
      ? existingProfile.roles
      : [];
    if (!hasValidParticipantProfileRole(existingRoles)) {
      return {
        data: null,
        error: {
          message:
            "Permission denied. Your account lacks an active community role.",
          code: "FORBIDDEN",
        },
      };
    }

    let updated: ProfileRow | null = null;
    const updatePayload: { full_name: string; character_variant?: CharacterVariant } = {
      full_name: validation.value,
    };
    if (parsedCharacter !== undefined) {
      updatePayload.character_variant = parsedCharacter;
    }

    const { data: primaryUpdated, error: primaryUpdateError } = await supabase
      .from("profiles")
      .update(updatePayload)
      .eq("id", user.id)
      .select("id, full_name, roles, character_variant, created_at, updated_at")
      .single();

    if (primaryUpdateError) {
      if (
        isMissingCharacterColumnError(
          primaryUpdateError.code,
          primaryUpdateError.message
        )
      ) {
        const { data: fallbackUpdated, error: fallbackUpdateError } =
          await supabase
            .from("profiles")
            .update({ full_name: validation.value })
            .eq("id", user.id)
            .select("id, full_name, roles, created_at, updated_at")
            .single();

        if (fallbackUpdateError) {
          return {
            data: null,
            error: {
              message:
                fallbackUpdateError.code === "42501"
                  ? "Permission denied while updating your profile."
                  : fallbackUpdateError.message ||
                    "Failed to update your profile.",
              code: fallbackUpdateError.code,
            },
          };
        }
        updated = fallbackUpdated as ProfileRow;
      } else {
        return {
          data: null,
          error: {
            message:
              primaryUpdateError.code === "42501"
                ? "Permission denied while updating your profile."
                : primaryUpdateError.message || "Failed to update your profile.",
            code: primaryUpdateError.code,
          },
        };
      }
    } else {
      updated = primaryUpdated as ProfileRow;
    }

    if (parsedCharacter !== undefined) {
      await supabase.auth
        .updateUser({
          data: { character_variant: parsedCharacter },
        })
        .catch(() => null);
    }

    return {
      data: buildParticipantProfile(
        updated,
        user.email ?? "",
        user.created_at ?? null,
        user.user_metadata?.full_name,
        parsedCharacter ?? user.user_metadata?.character_variant
      ),
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while saving your profile.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}
