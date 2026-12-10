import type {
  CreateEventInput,
  UpdateEventInput,
  EventType,
  RegistrationType,
  EventStatus,
} from "@/types/event";

export interface ValidationResult {
  isValid: boolean;
  fieldErrors: Record<string, string>;
  errorMessage?: string;
}

const VALID_EVENT_TYPES: EventType[] = ["online", "offline", "hybrid"];
const VALID_REGISTRATION_TYPES: RegistrationType[] = ["internal", "external"];
const VALID_STATUSES: EventStatus[] = ["draft", "published", "completed", "cancelled"];

/**
 * Allowed event status transitions from an existing status.
 * Terminal states ('cancelled', 'completed') cannot transition to another status.
 */
export const ALLOWED_STATUS_TRANSITIONS: Record<
  EventStatus,
  readonly EventStatus[]
> = {
  draft: ["published"],
  published: ["draft", "cancelled", "completed"],
  cancelled: [],
  completed: [],
};

/**
 * Checks whether transitioning from currentStatus to nextStatus is permitted.
 * Same-status updates (editing fields without changing status) are allowed.
 */
export function isValidEventStatusTransition(
  currentStatus: EventStatus,
  nextStatus: EventStatus
): boolean {
  if (!VALID_STATUSES.includes(nextStatus)) {
    return false;
  }
  if (currentStatus === nextStatus) {
    return true;
  }
  return ALLOWED_STATUS_TRANSITIONS[currentStatus]?.includes(nextStatus) ?? false;
}

/**
 * Returns a descriptive error message when a status transition is invalid, or null if valid.
 */
export function getStatusTransitionError(
  currentStatus: EventStatus,
  nextStatus: EventStatus
): string | null {
  if (!VALID_STATUSES.includes(nextStatus)) {
    return "Status must be 'draft', 'published', 'completed', or 'cancelled'.";
  }
  if (isValidEventStatusTransition(currentStatus, nextStatus)) {
    return null;
  }
  if (currentStatus === "cancelled" || currentStatus === "completed") {
    return `Events marked as '${currentStatus}' cannot transition to '${nextStatus}'.`;
  }
  if (currentStatus === "draft") {
    return `Draft events cannot transition directly to '${nextStatus}'. Publish the event first or delete the draft.`;
  }
  return `Cannot transition event from '${currentStatus}' to '${nextStatus}'.`;
}

/**
 * Validates whether a string is a well-formed HTTP or HTTPS URL.
 */
export function isValidUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== "string") return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Validates whether a string is a valid ISO timestamp.
 */
export function isValidIsoDate(dateString: string | null | undefined): boolean {
  if (!dateString || typeof dateString !== "string") return false;
  const timestamp = Date.parse(dateString);
  return !Number.isNaN(timestamp);
}

function validateTitleField(
  title: unknown,
  fieldErrors: Record<string, string>,
  isUpdate = false
): void {
  if (typeof title !== "string" || title.trim().length < 3) {
    fieldErrors.title = isUpdate
      ? "Event title must be at least 3 characters long."
      : "Event title is required and must be at least 3 characters long.";
  } else if (title.trim().length > 200) {
    fieldErrors.title = "Event title cannot exceed 200 characters.";
  }
}

function validateCategoryField(
  category: unknown,
  fieldErrors: Record<string, string>,
  isUpdate = false
): void {
  if (typeof category !== "string" || category.trim().length < 2) {
    fieldErrors.category = isUpdate
      ? "Category must be at least 2 characters long."
      : "Category is required and must be at least 2 characters long.";
  } else if (category.trim().length > 60) {
    fieldErrors.category = "Category cannot exceed 60 characters.";
  }
}

function validateVenueFields(
  eventType: EventType,
  location: string | null | undefined,
  onlineMeetingUrl: string | null | undefined,
  fieldErrors: Record<string, string>
): void {
  if (eventType === "offline") {
    if (!location || typeof location !== "string" || location.trim().length < 2) {
      fieldErrors.location =
        "Physical venue location is required for in-person events.";
    }
  } else if (eventType === "online") {
    if (onlineMeetingUrl && !isValidUrl(onlineMeetingUrl)) {
      fieldErrors.online_meeting_url =
        "Please enter a valid HTTP/HTTPS online meeting URL.";
    }
  } else if (eventType === "hybrid") {
    const hasLocation = typeof location === "string" && location.trim().length > 0;
    const hasMeetingUrl =
      typeof onlineMeetingUrl === "string" && onlineMeetingUrl.trim().length > 0;

    if (!hasLocation && !hasMeetingUrl) {
      fieldErrors.location =
        "Hybrid events must specify at least a venue location or meeting URL.";
    }
    if (onlineMeetingUrl && !isValidUrl(onlineMeetingUrl)) {
      fieldErrors.online_meeting_url =
        "Please enter a valid HTTP/HTTPS online meeting URL.";
    }
  }
}

function validateRegistrationFields(
  regType: RegistrationType,
  registrationUrl: string | null | undefined,
  fieldErrors: Record<string, string>
): void {
  if (!VALID_REGISTRATION_TYPES.includes(regType)) {
    fieldErrors.registration_type =
      "Registration type must be 'internal' or 'external'.";
    return;
  }

  if (regType === "external") {
    if (!registrationUrl || typeof registrationUrl !== "string" || !registrationUrl.trim()) {
      fieldErrors.registration_url =
        "Registration URL is required for external registrations.";
    } else if (!isValidUrl(registrationUrl)) {
      fieldErrors.registration_url =
        "Please enter a valid HTTP/HTTPS registration URL.";
    }
  } else if (registrationUrl && !isValidUrl(registrationUrl)) {
    fieldErrors.registration_url =
      "Please enter a valid HTTP/HTTPS registration URL.";
  }
}

/**
 * Comprehensive input validator for event creation.
 */
export function validateCreateEventInput(input: CreateEventInput): ValidationResult {
  const fieldErrors: Record<string, string> = {};

  // 1. Title & Category validation
  validateTitleField(input.title, fieldErrors);
  validateCategoryField(input.category, fieldErrors);

  // 2. Event Type validation
  if (!input.event_type || !VALID_EVENT_TYPES.includes(input.event_type)) {
    fieldErrors.event_type = "Event type must be 'online', 'offline', or 'hybrid'.";
  }

  // 3. Dates validation
  const hasValidStart = isValidIsoDate(input.start_at);
  const hasValidEnd = isValidIsoDate(input.end_at);

  if (!hasValidStart) {
    fieldErrors.start_at = "A valid start date and time is required.";
  }

  if (!hasValidEnd) {
    fieldErrors.end_at = "A valid end date and time is required.";
  }

  if (hasValidStart && hasValidEnd) {
    const startDate = new Date(input.start_at);
    const endDate = new Date(input.end_at);

    if (endDate <= startDate) {
      fieldErrors.end_at = "Event end date must be strictly after the start date.";
    }
  }

  // 4. Venue / Location and Meeting URL validation
  if (input.event_type && VALID_EVENT_TYPES.includes(input.event_type)) {
    validateVenueFields(
      input.event_type,
      input.location,
      input.online_meeting_url,
      fieldErrors
    );
  }

  // 5. Registration Type & URL validation
  const regType = input.registration_type || "internal";
  validateRegistrationFields(regType, input.registration_url, fieldErrors);

  // 6. Capacity validation
  if (input.capacity !== undefined && input.capacity !== null) {
    if (!Number.isInteger(input.capacity) || input.capacity <= 0) {
      fieldErrors.capacity = "Event capacity must be a positive whole number.";
    }
  }

  // 7. Status validation
  if (input.status && !VALID_STATUSES.includes(input.status)) {
    fieldErrors.status = "Status must be 'draft', 'published', 'completed', or 'cancelled'.";
  }

  // 8. Image path validation
  if (input.image_path !== undefined && input.image_path !== null) {
    if (typeof input.image_path !== "string" || input.image_path.trim().length > 500) {
      fieldErrors.image_path = "Image path must not exceed 500 characters.";
    }
  }

  const isValid = Object.keys(fieldErrors).length === 0;

  return {
    isValid,
    fieldErrors,
    errorMessage: isValid
      ? undefined
      : Object.values(fieldErrors)[0] || "Invalid event input payload.",
  };
}

/**
 * Validates an update payload for an existing event.
 */
export function validateUpdateEventInput(input: UpdateEventInput): ValidationResult {
  const fieldErrors: Record<string, string> = {};

  if (input.title !== undefined) {
    validateTitleField(input.title, fieldErrors, true);
  }

  if (input.category !== undefined) {
    validateCategoryField(input.category, fieldErrors, true);
  }

  if (input.event_type !== undefined && !VALID_EVENT_TYPES.includes(input.event_type)) {
    fieldErrors.event_type = "Event type must be 'online', 'offline', or 'hybrid'.";
  }

  if (input.start_at !== undefined && !isValidIsoDate(input.start_at)) {
    fieldErrors.start_at = "Start date must be a valid ISO date timestamp.";
  }

  if (input.end_at !== undefined && !isValidIsoDate(input.end_at)) {
    fieldErrors.end_at = "End date must be a valid ISO date timestamp.";
  }

  if (input.start_at && input.end_at && isValidIsoDate(input.start_at) && isValidIsoDate(input.end_at)) {
    if (new Date(input.end_at) <= new Date(input.start_at)) {
      fieldErrors.end_at = "Event end date must be strictly after the start date.";
    }
  }

  if (input.location !== undefined && input.location !== null && typeof input.location !== "string") {
    fieldErrors.location = "Physical venue location must be a valid string.";
  }

  if (
    input.online_meeting_url !== undefined &&
    input.online_meeting_url !== null &&
    (typeof input.online_meeting_url !== "string" ||
      (input.online_meeting_url.trim() !== "" && !isValidUrl(input.online_meeting_url)))
  ) {
    fieldErrors.online_meeting_url = "Please enter a valid HTTP/HTTPS meeting URL.";
  }

  if (input.event_type === "offline") {
    if (
      input.location !== undefined &&
      (!input.location || typeof input.location !== "string" || input.location.trim().length < 2)
    ) {
      fieldErrors.location = "Physical venue location is required for in-person events.";
    }
  } else if (input.event_type === "hybrid") {
    if (input.location !== undefined && input.online_meeting_url !== undefined) {
      const hasLocation =
        typeof input.location === "string" && input.location.trim().length > 0;
      const hasMeetingUrl =
        typeof input.online_meeting_url === "string" &&
        input.online_meeting_url.trim().length > 0;

      if (!hasLocation && !hasMeetingUrl) {
        fieldErrors.location =
          "Hybrid events must specify at least a venue location or meeting URL.";
      }
    }
  }

  if (input.registration_type !== undefined && !VALID_REGISTRATION_TYPES.includes(input.registration_type)) {
    fieldErrors.registration_type = "Registration type must be 'internal' or 'external'.";
  }

  if (input.registration_type === "external") {
    if (input.registration_url !== undefined) {
      if (
        !input.registration_url ||
        typeof input.registration_url !== "string" ||
        !input.registration_url.trim()
      ) {
        fieldErrors.registration_url =
          "Registration URL is required for external registrations.";
      } else if (!isValidUrl(input.registration_url)) {
        fieldErrors.registration_url =
          "Please enter a valid HTTP/HTTPS registration URL.";
      }
    }
  } else if (
    input.registration_url !== undefined &&
    input.registration_url !== null &&
    (typeof input.registration_url !== "string" ||
      (input.registration_url.trim() !== "" && !isValidUrl(input.registration_url)))
  ) {
    fieldErrors.registration_url = "Please enter a valid HTTP/HTTPS registration URL.";
  }

  if (input.capacity !== undefined && input.capacity !== null) {
    if (!Number.isInteger(input.capacity) || input.capacity <= 0) {
      fieldErrors.capacity = "Event capacity must be a positive whole number.";
    }
  }

  if (input.status !== undefined && !VALID_STATUSES.includes(input.status)) {
    fieldErrors.status = "Status must be 'draft', 'published', 'completed', or 'cancelled'.";
  }

  if (input.image_path !== undefined && input.image_path !== null) {
    if (typeof input.image_path !== "string" || input.image_path.trim().length > 500) {
      fieldErrors.image_path = "Image path must not exceed 500 characters.";
    }
  }

  const isValid = Object.keys(fieldErrors).length === 0;

  return {
    isValid,
    fieldErrors,
    errorMessage: isValid
      ? undefined
      : Object.values(fieldErrors)[0] || "Invalid event update payload.",
  };
}
