import type { AssistantPresetIntent } from "@/types/tracker";
import { isValidUuid } from "@/lib/registrations/validation";

export const TRACKER_NOTE_MAX_LENGTH = 500;
export const ASSISTANT_QUESTION_MAX_LENGTH = 500;

const MISSING_SCHEMA_CODES = new Set([
  "42P01", // undefined_table
  "42703", // undefined_column
  "42883", // undefined_function
  "PGRST202", // PostgREST RPC missing from schema cache
  "PGRST204", // PostgREST column missing from schema cache
  "PGRST205", // PostgREST table missing from schema cache
]);

const NON_MIGRATION_CODES = new Set([
  "42501", // insufficient_privilege / RLS policy violation
  "23505", // unique_violation
  "23503", // foreign_key_violation
  "23514", // check_violation
  "23502", // not_null_violation
  "PGRST301", // JWT invalid/missing
  "PGRST302", // auth header invalid
]);

/**
 * Returns true ONLY when Postgres or PostgREST reports an actual missing table,
 * column, function, or stale schema cache entry — never for RLS or permission errors.
 */
export function isMissingTrackerSchemaError(
  code?: string | null,
  message?: string | null
): boolean {
  const cleanCode = (code || "").trim();
  if (cleanCode && NON_MIGRATION_CODES.has(cleanCode)) {
    return false;
  }
  if (cleanCode && MISSING_SCHEMA_CODES.has(cleanCode)) {
    return true;
  }

  const msg = message || "";
  return (
    /could not find the table/i.test(msg) ||
    /could not find the ['"]?[^'"]+['"]? column/i.test(msg) ||
    /in the schema cache/i.test(msg) ||
    /relation ["']?[^"']*["']? does not exist/i.test(msg) ||
    /function ["']?[^"']*["']? does not exist/i.test(msg)
  );
}

/**
 * Preserves and classifies Supabase/PostgREST errors without masking RLS,
 * permission, auth, or constraint failures behind a generic migration error.
 */
export function mapTrackerDatabaseError(
  error: {
    code?: string | null;
    message?: string | null;
  },
  fallbackMessage: string
): { message: string; code?: string } {
  const code = error.code?.trim() || undefined;
  const msg = (error.message || "").trim();

  if (isMissingTrackerSchemaError(code, msg)) {
    return {
      code: "MIGRATION_PENDING",
      message: msg
        ? `Event tracking database schema is missing or not reloaded (${code || "SCHEMA"}): ${msg}`
        : "Event tracking database migration has not been applied yet.",
    };
  }

  if (code === "PGRST301" || code === "PGRST302" || /jwt expired|not authenticated/i.test(msg)) {
    return {
      code: "UNAUTHORIZED",
      message: "Your session has expired. Please sign in again.",
    };
  }

  if (code === "42501" || /row-level security|permission denied/i.test(msg)) {
    return {
      code: "PERMISSION_DENIED",
      message: msg
        ? `Database permission or RLS policy check failed (${code || "42501"}): ${msg}`
        : "Database permission denied for this event tracking action.",
    };
  }

  if (code === "23505") {
    return {
      code: "CONFLICT",
      message: msg || "This event is already tracked.",
    };
  }

  if (code === "23503") {
    return {
      code: "FOREIGN_KEY_ERROR",
      message: msg || "Referenced event or participant record does not exist.",
    };
  }

  if (code === "23514") {
    return {
      code: "VALIDATION_ERROR",
      message: msg || "Input violated database validation rules.",
    };
  }

  return {
    code,
    message: msg || fallbackMessage,
  };
}

const VALID_PRESET_INTENTS: readonly AssistantPresetIntent[] = [
  "summary",
  "schedule_deadlines",
  "recent_updates",
  "custom",
];

export function validateTrackerEventId(eventId: unknown): string | null {
  if (typeof eventId !== "string" || !isValidUuid(eventId)) {
    return null;
  }
  return eventId.trim();
}

export function sanitizePersonalNote(raw: unknown): {
  valid: boolean;
  value: string | null;
  error?: string;
} {
  if (raw === undefined || raw === null) {
    return { valid: true, value: null };
  }
  if (typeof raw !== "string") {
    return { valid: false, value: null, error: "Personal note must be text." };
  }
  const cleaned = raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
  if (!cleaned) {
    return { valid: true, value: null };
  }
  if (cleaned.length > TRACKER_NOTE_MAX_LENGTH) {
    return {
      valid: false,
      value: null,
      error: `Personal note must not exceed ${TRACKER_NOTE_MAX_LENGTH} characters.`,
    };
  }
  return { valid: true, value: cleaned };
}

export function validateAssistantRequest(body: unknown): {
  valid: boolean;
  eventId?: string;
  intent?: AssistantPresetIntent;
  question?: string;
  error?: string;
} {
  if (!body || typeof body !== "object") {
    return { valid: false, error: "Invalid request payload." };
  }

  const record = body as Record<string, unknown>;
  const eventId = validateTrackerEventId(record.eventId);
  if (!eventId) {
    return { valid: false, error: "A valid event ID is required." };
  }

  const intent: AssistantPresetIntent =
    typeof record.intent === "string" &&
    VALID_PRESET_INTENTS.includes(record.intent as AssistantPresetIntent)
      ? (record.intent as AssistantPresetIntent)
      : "custom";

  const rawQuestion =
    typeof record.question === "string"
      ? record.question
          .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
          .trim()
      : "";

  if (intent === "custom" && !rawQuestion) {
    return {
      valid: false,
      error: "Please enter a question about this event.",
    };
  }

  if (rawQuestion.length > ASSISTANT_QUESTION_MAX_LENGTH) {
    return {
      valid: false,
      error: `Question must not exceed ${ASSISTANT_QUESTION_MAX_LENGTH} characters.`,
    };
  }

  return {
    valid: true,
    eventId,
    intent,
    question: rawQuestion,
  };
}
