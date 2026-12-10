import { isValidUuid } from "@/lib/registrations/validation";
import type {
  CreateAnnouncementInput,
  UpdateAnnouncementInput,
} from "@/types/announcement";

export const ANNOUNCEMENT_TITLE_MIN = 3;
export const ANNOUNCEMENT_TITLE_MAX = 160;
export const ANNOUNCEMENT_MESSAGE_MIN = 5;
export const ANNOUNCEMENT_MESSAGE_MAX = 5000;

export interface AnnouncementValidationResult {
  isValid: boolean;
  errorMessage?: string;
  fieldErrors: Record<string, string>;
}

/**
 * Validates announcement title and message lengths consistently with database constraints.
 */
export function validateAnnouncementFields(input: {
  title?: string;
  message?: string;
}): AnnouncementValidationResult {
  const fieldErrors: Record<string, string> = {};

  const title = typeof input.title === "string" ? input.title.trim() : "";
  const message = typeof input.message === "string" ? input.message.trim() : "";

  if (!title) {
    fieldErrors.title = "Announcement title is required.";
  } else if (title.length < ANNOUNCEMENT_TITLE_MIN) {
    fieldErrors.title = `Title must be at least ${ANNOUNCEMENT_TITLE_MIN} characters.`;
  } else if (title.length > ANNOUNCEMENT_TITLE_MAX) {
    fieldErrors.title = `Title must be ${ANNOUNCEMENT_TITLE_MAX} characters or fewer.`;
  }

  if (!message) {
    fieldErrors.message = "Announcement message is required.";
  } else if (message.length < ANNOUNCEMENT_MESSAGE_MIN) {
    fieldErrors.message = `Message must be at least ${ANNOUNCEMENT_MESSAGE_MIN} characters.`;
  } else if (message.length > ANNOUNCEMENT_MESSAGE_MAX) {
    fieldErrors.message = `Message must be ${ANNOUNCEMENT_MESSAGE_MAX} characters or fewer.`;
  }

  const isValid = Object.keys(fieldErrors).length === 0;
  return {
    isValid,
    errorMessage: isValid
      ? undefined
      : Object.values(fieldErrors)[0] || "Announcement validation failed.",
    fieldErrors,
  };
}

/**
 * Validates payload for creating a new event announcement.
 */
export function validateCreateAnnouncementInput(
  input: CreateAnnouncementInput
): AnnouncementValidationResult {
  const result = validateAnnouncementFields(input);

  if (!isValidUuid(input.event_id)) {
    result.fieldErrors.event_id = "Invalid event ID format.";
    result.isValid = false;
    result.errorMessage = result.fieldErrors.event_id;
  }

  return result;
}

/**
 * Validates payload for editing an existing event announcement.
 */
export function validateUpdateAnnouncementInput(
  input: UpdateAnnouncementInput
): AnnouncementValidationResult {
  return validateAnnouncementFields(input);
}
