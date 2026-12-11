export const PROFILE_NAME_MIN_LENGTH = 2;
export const PROFILE_NAME_MAX_LENGTH = 120;

const CONTROL_CHAR_REGEX = /[\r\n\t\u0000-\u001F\u007F]/;

export interface FullNameValidationResult {
  valid: boolean;
  value: string;
  error?: string;
}

/**
 * Validates and sanitizes a participant's display full name consistently
 * across signup and profile updates.
 */
export function validateProfileFullName(
  rawValue: unknown
): FullNameValidationResult {
  if (typeof rawValue !== "string") {
    return {
      valid: false,
      value: "",
      error: "Full name must be a valid text string.",
    };
  }

  const trimmed = rawValue.trim();

  if (trimmed.length === 0) {
    return {
      valid: false,
      value: trimmed,
      error: "Full name is required.",
    };
  }

  if (CONTROL_CHAR_REGEX.test(trimmed)) {
    return {
      valid: false,
      value: trimmed,
      error: "Full name contains unsupported control characters.",
    };
  }

  if (trimmed.length < PROFILE_NAME_MIN_LENGTH) {
    return {
      valid: false,
      value: trimmed,
      error: `Full name must be at least ${PROFILE_NAME_MIN_LENGTH} characters.`,
    };
  }

  if (trimmed.length > PROFILE_NAME_MAX_LENGTH) {
    return {
      valid: false,
      value: trimmed,
      error: `Full name must not exceed ${PROFILE_NAME_MAX_LENGTH} characters.`,
    };
  }

  return {
    valid: true,
    value: trimmed,
  };
}
