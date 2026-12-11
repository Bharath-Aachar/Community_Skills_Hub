import type { EventType } from "@/types/event";
import type { SubmitParticipantEventInput } from "@/types/event-import";
import {
  isValidIsoDate,
  isValidUrl,
  type ValidationResult,
} from "@/lib/events/validation";

const VALID_EVENT_TYPES: readonly EventType[] = ["online", "offline", "hybrid"];

/**
 * Validates participant-reviewed event submission input consistently across
 * the review form and server-side submission action.
 */
export function validateSubmitParticipantEventInput(
  input: SubmitParticipantEventInput
): ValidationResult {
  const fieldErrors: Record<string, string> = {};

  if (typeof input.title !== "string" || input.title.trim().length < 3) {
    fieldErrors.title = "Event title must be at least 3 characters long.";
  } else if (input.title.trim().length > 200) {
    fieldErrors.title = "Event title cannot exceed 200 characters.";
  }

  if (typeof input.category !== "string" || input.category.trim().length < 2) {
    fieldErrors.category = "Category must be at least 2 characters long.";
  } else if (input.category.trim().length > 60) {
    fieldErrors.category = "Category cannot exceed 60 characters.";
  }

  if (typeof input.description !== "string" || input.description.trim().length < 10) {
    fieldErrors.description =
      "Please provide a brief event description (at least 10 characters).";
  } else if (input.description.trim().length > 5000) {
    fieldErrors.description = "Description cannot exceed 5000 characters.";
  }

  if (!input.event_type || !VALID_EVENT_TYPES.includes(input.event_type)) {
    fieldErrors.event_type = "Event type must be online, offline, or hybrid.";
  }

  const hasValidStart = isValidIsoDate(input.start_at);
  const hasValidEnd = isValidIsoDate(input.end_at);

  if (!hasValidStart) {
    fieldErrors.start_at = "A valid start date and time is required.";
  }
  if (!hasValidEnd) {
    fieldErrors.end_at = "A valid end date and time is required.";
  }
  if (hasValidStart && hasValidEnd) {
    if (new Date(input.end_at) <= new Date(input.start_at)) {
      fieldErrors.end_at = "End date and time must be after the start date.";
    }
  }

  if (input.event_type === "offline") {
    if (!input.location || input.location.trim().length < 2) {
      fieldErrors.location =
        "Physical venue location is required for in-person events.";
    }
  } else if (input.event_type === "hybrid") {
    const hasLoc = Boolean(input.location?.trim() || input.city?.trim());
    const hasUrl = Boolean(input.online_meeting_url?.trim());
    if (!hasLoc && !hasUrl) {
      fieldErrors.location =
        "Hybrid events require at least a physical venue/city or an online meeting link.";
    }
  }

  if (input.online_meeting_url?.trim() && !isValidUrl(input.online_meeting_url)) {
    fieldErrors.online_meeting_url =
      "Online meeting URL must be a valid HTTP/HTTPS URL.";
  }

  if (!isValidUrl(input.source_url)) {
    fieldErrors.source_url = "A valid HTTP/HTTPS source URL is required.";
  }

  if (!isValidUrl(input.registration_url)) {
    fieldErrors.registration_url =
      "A valid HTTP/HTTPS external registration URL is required.";
  }

  if (input.poster_url?.trim()) {
    if (!isValidUrl(input.poster_url)) {
      fieldErrors.poster_url = "Poster URL must be a valid HTTP/HTTPS image URL.";
    } else if (input.poster_url.trim().length > 500) {
      fieldErrors.poster_url = "Poster URL must not exceed 500 characters.";
    }
  }

  const isValid = Object.keys(fieldErrors).length === 0;
  return {
    isValid,
    fieldErrors,
    errorMessage: isValid
      ? undefined
      : Object.values(fieldErrors)[0] || "Please fix highlighted submission fields.",
  };
}
