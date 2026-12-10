import type { CommunityRole } from "@/types/admin";

export const VALID_COMMUNITY_ROLES: readonly CommunityRole[] = [
  "participant",
  "organizer",
  "admin",
];

export function isValidCommunityRole(value: unknown): value is CommunityRole {
  return (
    typeof value === "string" &&
    VALID_COMMUNITY_ROLES.includes(value as CommunityRole)
  );
}

/**
 * Resolves a single highest-privilege role tier for UI selection.
 */
export function getPrimaryRoleTier(roles: string[]): CommunityRole {
  if (roles.includes("admin")) return "admin";
  if (roles.includes("organizer")) return "organizer";
  return "participant";
}

/**
 * Expands a selected role tier into a normalized cumulative role array.
 */
export function buildRolesForTier(tier: CommunityRole): CommunityRole[] {
  switch (tier) {
    case "admin":
      return ["participant", "organizer", "admin"];
    case "organizer":
      return ["participant", "organizer"];
    case "participant":
    default:
      return ["participant"];
  }
}

/**
 * Validates and deduplicates role updates while enforcing anti-self-demotion
 * and preventing invalid/empty role sets.
 */
export function normalizeAndValidateRoleUpdate(params: {
  roles: unknown;
  actorUserId: string;
  targetUserId: string;
}): {
  valid: boolean;
  normalizedRoles: CommunityRole[];
  errorMessage?: string;
  errorCode?: string;
} {
  const { roles, actorUserId, targetUserId } = params;

  if (!Array.isArray(roles) || roles.length === 0) {
    return {
      valid: false,
      normalizedRoles: [],
      errorMessage: "At least one valid community role must be selected.",
      errorCode: "INVALID_ROLES",
    };
  }

  for (const item of roles) {
    if (!isValidCommunityRole(item)) {
      return {
        valid: false,
        normalizedRoles: [],
        errorMessage: `Invalid role "${String(item)}". Allowed roles: participant, organizer, admin.`,
        errorCode: "INVALID_ROLES",
      };
    }
  }

  const normalizedRoles = VALID_COMMUNITY_ROLES.filter((role) =>
    roles.includes(role)
  );

  if (normalizedRoles.length === 0) {
    return {
      valid: false,
      normalizedRoles: [],
      errorMessage: "At least one valid community role must be selected.",
      errorCode: "INVALID_ROLES",
    };
  }

  if (actorUserId === targetUserId && !normalizedRoles.includes("admin")) {
    return {
      valid: false,
      normalizedRoles: [],
      errorMessage:
        "You cannot remove your own administrator access.",
      errorCode: "SELF_DEMOTION_FORBIDDEN",
    };
  }

  return {
    valid: true,
    normalizedRoles,
  };
}
