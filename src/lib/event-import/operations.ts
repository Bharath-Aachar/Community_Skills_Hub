import { createClient } from "@/lib/supabase/server";
import { hasValidParticipantProfileRole, isValidUuid } from "@/lib/registrations/validation";
import type {
  AdminEventSubmissionRecord,
  DuplicateCheckResult,
  EventImportOperationResult,
  EventSubmissionRecord,
  SubmissionStatus,
  SubmitParticipantEventInput,
} from "@/types/event-import";
import {
  canonicalizeEventUrl,
  detectSourcePlatform,
  validatePublicEventUrl,
} from "./url-security";
import { validateSubmitParticipantEventInput } from "./validation";

function isMissingSubmissionsSchemaError(
  code?: string,
  message?: string
): boolean {
  return (
    code === "42P01" ||
    code === "PGRST202" ||
    code === "PGRST205" ||
    (message || "").includes("event_submissions") ||
    (message || "").includes("check_event_submission_duplicate") ||
    (message || "").includes("moderate_event_submission")
  );
}

function normalizeTitleForDuplicate(title: string): string {
  return title.trim().replace(/\s+/g, " ").toLowerCase();
}

function toUtcDateString(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Checks whether a submitted event duplicates an existing pending/approved
 * submission or published/completed event.
 */
export async function checkDuplicateEventSubmission(params: {
  sourceUrl: string;
  title?: string | null;
  startAt?: string | null;
  registrationUrl?: string | null;
}): Promise<EventImportOperationResult<DuplicateCheckResult>> {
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
          message: "You must be signed in to check duplicate submissions.",
          code: "UNAUTHORIZED",
        },
      };
    }

    let canonicalSource = "";
    try {
      canonicalSource = canonicalizeEventUrl(params.sourceUrl);
    } catch {
      canonicalSource = params.sourceUrl.trim().toLowerCase();
    }

    let canonicalReg: string | null = null;
    if (params.registrationUrl?.trim()) {
      try {
        canonicalReg = canonicalizeEventUrl(params.registrationUrl);
      } catch {
        canonicalReg = null;
      }
    }

    const normalizedTitle = params.title?.trim()
      ? normalizeTitleForDuplicate(params.title)
      : null;
    const startDate = toUtcDateString(params.startAt);

    const { data, error } = await supabase.rpc(
      "check_event_submission_duplicate",
      {
        p_canonical_source_url: canonicalSource,
        p_normalized_title: normalizedTitle,
        p_start_date: startDate,
        p_canonical_registration_url: canonicalReg,
      }
    );

    if (error) {
      if (isMissingSubmissionsSchemaError(error.code, error.message)) {
        return {
          data: {
            is_duplicate: false,
            match_reason: null,
            matched_source: null,
            matched_status: null,
            matched_title: null,
          },
          error: null,
        };
      }
      return {
        data: null,
        error: {
          message: error.message || "Unable to run duplicate check.",
          code: error.code,
        },
      };
    }

    const row = Array.isArray(data) ? data[0] : data;
    return {
      data: {
        is_duplicate: Boolean(row?.is_duplicate),
        match_reason: row?.match_reason ?? null,
        matched_source: row?.matched_source ?? null,
        matched_status: row?.matched_status ?? null,
        matched_title: row?.matched_title ?? null,
      },
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred during duplicate check.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Validates and submits a participant-reviewed external event into the pending
 * moderation queue (`public.event_submissions`), never directly publishing.
 */
export async function submitParticipantEvent(
  input: SubmitParticipantEventInput
): Promise<EventImportOperationResult<EventSubmissionRecord>> {
  const validation = validateSubmitParticipantEventInput(input);
  if (!validation.isValid) {
    return {
      data: null,
      error: {
        message: validation.errorMessage || "Invalid submission fields.",
        code: "VALIDATION_ERROR",
        fieldErrors: validation.fieldErrors,
      },
    };
  }

  const urlCheck = await validatePublicEventUrl(input.source_url);
  if (!urlCheck.valid) {
    return {
      data: null,
      error: {
        message: urlCheck.reason,
        code: "INVALID_URL",
        fieldErrors: { source_url: urlCheck.reason },
      },
    };
  }

  const regUrlCheck = await validatePublicEventUrl(input.registration_url);
  if (!regUrlCheck.valid) {
    return {
      data: null,
      error: {
        message: regUrlCheck.reason,
        code: "INVALID_URL",
        fieldErrors: { registration_url: regUrlCheck.reason },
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
          message: "You must be signed in to submit an event.",
          code: "UNAUTHORIZED",
        },
      };
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("roles")
      .eq("id", user.id)
      .maybeSingle();

    const roles: string[] = Array.isArray(profile?.roles) ? profile.roles : [];
    if (profileError || !hasValidParticipantProfileRole(roles)) {
      return {
        data: null,
        error: {
          message:
            "Permission denied. Your account lacks an active community role.",
          code: "FORBIDDEN",
        },
      };
    }

    // Re-run duplicate detection right before insertion
    const dupCheck = await checkDuplicateEventSubmission({
      sourceUrl: urlCheck.url.toString(),
      title: input.title,
      startAt: input.start_at,
      registrationUrl: regUrlCheck.url.toString(),
    });

    if (dupCheck.data?.is_duplicate) {
      return {
        data: null,
        error: {
          message: `Duplicate event detected: "${dupCheck.data.matched_title}" (${dupCheck.data.matched_status || "existing"}) is already in Community Skills Hub.`,
          code: "DUPLICATE_SUBMISSION",
          duplicate: dupCheck.data,
        },
      };
    }

    const sourcePlatform =
      input.source_platform || detectSourcePlatform(urlCheck.url.toString());

    const { data, error } = await supabase
      .from("event_submissions")
      .insert({
        submitted_by: user.id,
        title: input.title.trim(),
        description: input.description.trim(),
        category: input.category.trim(),
        event_type: input.event_type,
        location: input.location?.trim() || null,
        city: input.city?.trim() || null,
        online_meeting_url: input.online_meeting_url?.trim() || null,
        start_at: new Date(input.start_at).toISOString(),
        end_at: new Date(input.end_at).toISOString(),
        timezone: input.timezone?.trim() || null,
        organizer_name: input.organizer_name?.trim() || null,
        registration_url: regUrlCheck.url.toString(),
        canonical_registration_url: regUrlCheck.canonicalUrl,
        poster_url: input.poster_url?.trim() || null,
        source_url: urlCheck.url.toString(),
        canonical_source_url: urlCheck.canonicalUrl,
        source_platform: sourcePlatform,
        extraction_metadata: input.extraction_metadata ?? {},
        status: "pending",
      })
      .select("*")
      .single();

    if (error) {
      if (isMissingSubmissionsSchemaError(error.code, error.message)) {
        return {
          data: null,
          error: {
            message:
              "Event submissions database migration has not been applied yet.",
            code: "MIGRATION_PENDING",
          },
        };
      }

      if (error.code === "23505") {
        return {
          data: null,
          error: {
            message:
              "This event URL has already been submitted and is pending review or approved.",
            code: "DUPLICATE_SUBMISSION",
          },
        };
      }

      return {
        data: null,
        error: {
          message: error.message || "Failed to submit event for approval.",
          code: error.code,
        },
      };
    }

    return {
      data: data as EventSubmissionRecord,
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while submitting the event.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Fetches the authenticated participant's own submitted external events.
 */
export async function getMyEventSubmissions(): Promise<
  EventImportOperationResult<EventSubmissionRecord[]>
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
          message: "You must be signed in to view your submissions.",
          code: "UNAUTHORIZED",
        },
      };
    }

    const { data, error } = await supabase
      .from("event_submissions")
      .select("*")
      .eq("submitted_by", user.id)
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) {
      if (isMissingSubmissionsSchemaError(error.code, error.message)) {
        return {
          data: [],
          error: {
            message:
              "Event submissions database migration has not been applied yet.",
            code: "MIGRATION_PENDING",
          },
        };
      }
      return {
        data: null,
        error: {
          message: error.message || "Unable to fetch your submissions.",
          code: error.code,
        },
      };
    }

    return {
      data: (data || []) as EventSubmissionRecord[],
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while fetching submissions.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Admin-only directory of participant external event submissions.
 */
export async function getAdminEventSubmissions(
  statusFilter?: SubmissionStatus
): Promise<EventImportOperationResult<AdminEventSubmissionRecord[]>> {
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
          message: "Authentication required.",
          code: "UNAUTHORIZED",
        },
      };
    }

    const { data, error } = await supabase.rpc(
      "get_event_submissions_for_admin",
      {
        p_status: statusFilter ?? null,
        p_limit: 100,
        p_offset: 0,
      }
    );

    if (error) {
      if (isMissingSubmissionsSchemaError(error.code, error.message)) {
        return {
          data: [],
          error: {
            message:
              "Event submissions migration has not been applied yet.",
            code: "MIGRATION_PENDING",
          },
        };
      }
      return {
        data: null,
        error: {
          message: error.message || "Failed to load submissions queue.",
          code: error.code,
        },
      };
    }

    return {
      data: (data || []) as AdminEventSubmissionRecord[],
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while loading submissions.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Admin-only approval or rejection of a pending participant submission.
 */
export async function moderateEventSubmissionAsAdmin(params: {
  submissionId: string;
  decision: "approved" | "rejected";
  moderationNotes?: string;
  publish?: boolean;
}): Promise<EventImportOperationResult<EventSubmissionRecord>> {
  if (!isValidUuid(params.submissionId)) {
    return {
      data: null,
      error: {
        message: "Invalid submission ID.",
        code: "INVALID_ID",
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
          message: "Authentication required.",
          code: "UNAUTHORIZED",
        },
      };
    }

    const { data, error } = await supabase.rpc("moderate_event_submission", {
      p_submission_id: params.submissionId.trim(),
      p_decision: params.decision,
      p_moderation_notes: params.moderationNotes?.trim() || null,
      p_publish: params.publish ?? true,
    });

    if (error) {
      if (isMissingSubmissionsSchemaError(error.code, error.message)) {
        return {
          data: null,
          error: {
            message:
              "Event submissions migration has not been applied yet.",
            code: "MIGRATION_PENDING",
          },
        };
      }
      return {
        data: null,
        error: {
          message: error.message || "Moderation action failed.",
          code: error.code,
        },
      };
    }

    return {
      data: data as EventSubmissionRecord,
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred during moderation.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}
