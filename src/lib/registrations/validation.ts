import type { Event } from "@/types/event";
import type { RegistrationStatus } from "@/types/registration";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const VALID_REGISTRATION_STATUSES: readonly RegistrationStatus[] = [
  "registered",
  "waitlisted",
  "cancelled",
];

export const VALID_COMMUNITY_ROLES = [
  "participant",
  "organizer",
  "admin",
] as const;

export function isValidUuid(id: string): boolean {
  return typeof id === "string" && UUID_REGEX.test(id.trim());
}

export function isValidRegistrationStatus(
  status: unknown
): status is RegistrationStatus {
  return (
    typeof status === "string" &&
    VALID_REGISTRATION_STATUSES.includes(status as RegistrationStatus)
  );
}

/**
 * Verifies whether a profile's role array authorizes community participation.
 */
export function hasValidParticipantProfileRole(
  roles: string[] | null | undefined
): boolean {
  if (!Array.isArray(roles) || roles.length === 0) {
    return false;
  }
  return roles.some((role) =>
    (VALID_COMMUNITY_ROLES as readonly string[]).includes(role)
  );
}

/**
 * Validates that an event is eligible for internal registration.
 */
export function validateEventRegistrationEligibility(
  event: Pick<Event, "status" | "registration_type">
): { eligible: boolean; message?: string; code?: string } {
  if (event.status !== "published") {
    return {
      eligible: false,
      message: "Registrations are only open for published events.",
      code: "EVENT_NOT_PUBLISHED",
    };
  }

  if (event.registration_type !== "internal") {
    return {
      eligible: false,
      message:
        "This event uses external registration. Please register via the external link.",
      code: "EXTERNAL_REGISTRATION_ONLY",
    };
  }

  return { eligible: true };
}
