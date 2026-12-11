import { createClient } from "@/lib/supabase/server";
import { hasValidParticipantProfileRole } from "@/lib/registrations/validation";
import type {
  ParticipantProfile,
  ProfileOperationResult,
} from "@/types/profile";
import { validateProfileFullName } from "./validation";

interface ProfileRow {
  id: string;
  full_name: string;
  roles: string[];
  created_at: string;
  updated_at: string;
}

function buildParticipantProfile(
  row: ProfileRow,
  email: string,
  authCreatedAt: string | null,
  metaFullName?: unknown
): ParticipantProfile {
  const metaName =
    typeof metaFullName === "string" ? metaFullName.trim() : "";
  const resolvedFullName = row.full_name?.trim() || metaName;
  const roles =
    Array.isArray(row.roles) && row.roles.length > 0
      ? row.roles
      : ["participant"];

  return {
    id: row.id,
    full_name: resolvedFullName,
    email,
    roles,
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

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("id, full_name, roles, created_at, updated_at")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) {
      return {
        data: null,
        error: {
          message: profileError.message || "Failed to load your profile.",
          code: profileError.code,
        },
      };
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
        user.user_metadata?.full_name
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
 * Updates the authenticated participant's editable `full_name` on public.profiles
 * under existing RLS ("Users can update own profile") and column-level grants.
 */
export async function updateMyProfileName(
  fullNameInput: unknown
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

    const { data: updated, error: updateError } = await supabase
      .from("profiles")
      .update({ full_name: validation.value })
      .eq("id", user.id)
      .select("id, full_name, roles, created_at, updated_at")
      .single();

    if (updateError) {
      return {
        data: null,
        error: {
          message:
            updateError.code === "42501"
              ? "Permission denied while updating your profile."
              : updateError.message || "Failed to update your profile.",
          code: updateError.code,
        },
      };
    }

    return {
      data: buildParticipantProfile(
        updated as ProfileRow,
        user.email ?? "",
        user.created_at ?? null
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
