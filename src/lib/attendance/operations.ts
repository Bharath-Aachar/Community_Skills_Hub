import { createClient } from "@/lib/supabase/server";
import { isValidUuid } from "@/lib/registrations/validation";
import type {
  AttendanceOperationResult,
  AttendanceStatus,
  EventAttendance,
  EventAttendanceSummary,
} from "@/types/attendance";
import type { EventRegistration } from "@/types/registration";
import {
  isValidAttendanceStatus,
  validateRegistrationForAttendance,
} from "./validation";

interface OrganizerAuthContext {
  userId: string;
  isAdmin: boolean;
  isOrganizerOrAdmin: boolean;
}

const ATTENDANCE_RPC_ERROR_MAP: Array<{
  prefix: string;
  code: string;
  message: string;
}> = [
  {
    prefix: "ATT_UNAUTHORIZED",
    code: "UNAUTHORIZED",
    message: "You must be signed in to manage attendance.",
  },
  {
    prefix: "ATT_FORBIDDEN",
    code: "FORBIDDEN",
    message:
      "Permission denied. Only the event organizer or an administrator can manage attendance.",
  },
  {
    prefix: "ATT_INVALID_STATUS",
    code: "INVALID_STATUS",
    message: "Attendance status must be 'present' or 'absent'.",
  },
  {
    prefix: "ATT_INVALID_ID",
    code: "INVALID_ID",
    message: "Invalid event or registration ID.",
  },
  {
    prefix: "ATT_EVENT_NOT_FOUND",
    code: "NOT_FOUND",
    message: "Event not found.",
  },
  {
    prefix: "ATT_REG_NOT_FOUND",
    code: "NOT_FOUND",
    message: "Registration record not found.",
  },
  {
    prefix: "ATT_CROSS_EVENT",
    code: "CROSS_EVENT_FORBIDDEN",
    message: "Registration does not belong to this event.",
  },
  {
    prefix: "ATT_INELIGIBLE_STATUS",
    code: "INELIGIBLE_REGISTRATION_STATUS",
    message:
      "Only participants with 'registered' status can be marked for attendance.",
  },
];

function mapAttendanceRpcError(
  rawMessage?: string,
  rawCode?: string
): { message: string; code: string } {
  const msg = rawMessage || "";
  for (const entry of ATTENDANCE_RPC_ERROR_MAP) {
    if (msg.includes(entry.prefix)) {
      return { message: entry.message, code: entry.code };
    }
  }

  if (rawCode === "42501") {
    return {
      message: "Permission denied for this attendance operation.",
      code: "FORBIDDEN",
    };
  }

  return {
    message: rawMessage || "Attendance operation failed.",
    code: rawCode || "INTERNAL_ERROR",
  };
}

function isMissingSchemaObjectError(code?: string, message?: string): boolean {
  return (
    code === "42P01" ||
    code === "PGRST202" ||
    code === "PGRST205" ||
    (message || "").includes("does not exist") ||
    (message || "").includes("Could not find the")
  );
}

async function verifyOrganizerAccess(
  supabase: Awaited<ReturnType<typeof createClient>>
): Promise<AttendanceOperationResult<OrganizerAuthContext>> {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      data: null,
      error: {
        message: "You must be signed in to manage attendance.",
        code: "UNAUTHORIZED",
      },
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("roles")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile) {
    return {
      data: null,
      error: {
        message: "Permission denied. Organizer profile not found.",
        code: "FORBIDDEN",
      },
    };
  }

  const roles: string[] = Array.isArray(profile.roles) ? profile.roles : [];
  const isAdmin = roles.includes("admin");
  const isOrganizerOrAdmin = isAdmin || roles.includes("organizer");

  if (!isOrganizerOrAdmin) {
    return {
      data: null,
      error: {
        message:
          "Permission denied. Only approved organizers or administrators can manage attendance.",
        code: "FORBIDDEN",
      },
    };
  }

  return {
    data: {
      userId: user.id,
      isAdmin,
      isOrganizerOrAdmin,
    },
    error: null,
  };
}

async function verifyEventOwnership(
  supabase: Awaited<ReturnType<typeof createClient>>,
  eventId: string,
  authCtx: OrganizerAuthContext
): Promise<AttendanceOperationResult<boolean>> {
  const { data: eventRow, error: eventError } = await supabase
    .from("events")
    .select("id, organizer_id")
    .eq("id", eventId)
    .maybeSingle();

  if (eventError) {
    return {
      data: null,
      error: {
        message: eventError.message || "Failed to verify event ownership.",
        code: eventError.code,
      },
    };
  }

  if (!eventRow) {
    return {
      data: null,
      error: {
        message: "Event not found or access is restricted.",
        code: "NOT_FOUND_OR_FORBIDDEN",
      },
    };
  }

  if (eventRow.organizer_id !== authCtx.userId && !authCtx.isAdmin) {
    return {
      data: null,
      error: {
        message:
          "Permission denied. You can only manage attendance for events that you created.",
        code: "FORBIDDEN",
      },
    };
  }

  return { data: true, error: null };
}

/**
 * Marks or updates attendance ('present' | 'absent') for a registered participant.
 * Enforces organizer/admin ownership, cross-event checks, and transactional safety.
 */
export async function markEventAttendance(
  eventId: string,
  registrationId: string,
  status: AttendanceStatus
): Promise<AttendanceOperationResult<EventAttendance>> {
  if (!isValidUuid(eventId) || !isValidUuid(registrationId)) {
    return {
      data: null,
      error: {
        message: "Invalid event or registration ID format.",
        code: "INVALID_ID",
      },
    };
  }

  if (!isValidAttendanceStatus(status)) {
    return {
      data: null,
      error: {
        message: "Attendance status must be 'present' or 'absent'.",
        code: "INVALID_STATUS",
      },
    };
  }

  try {
    const supabase = await createClient();
    const authRes = await verifyOrganizerAccess(supabase);
    if (authRes.error || !authRes.data) {
      return { data: null, error: authRes.error };
    }

    const cleanEventId = eventId.trim();
    const cleanRegId = registrationId.trim();

    const ownerRes = await verifyEventOwnership(
      supabase,
      cleanEventId,
      authRes.data
    );
    if (ownerRes.error) {
      return { data: null, error: ownerRes.error };
    }

    // Verify registration eligibility and prevent cross-event tampering
    const { data: regRow, error: regError } = await supabase
      .from("event_registrations")
      .select("id, event_id, status")
      .eq("id", cleanRegId)
      .maybeSingle();

    if (regError) {
      return {
        data: null,
        error: {
          message: regError.message || "Failed to verify registration record.",
          code: regError.code,
        },
      };
    }

    if (!regRow) {
      return {
        data: null,
        error: {
          message: "Registration record not found.",
          code: "NOT_FOUND",
        },
      };
    }

    const eligibility = validateRegistrationForAttendance(
      regRow as Pick<EventRegistration, "event_id" | "status">,
      cleanEventId
    );
    if (!eligibility.eligible) {
      return {
        data: null,
        error: {
          message:
            eligibility.message || "Registration is not eligible for attendance.",
          code: eligibility.code || "INELIGIBLE_REGISTRATION_STATUS",
        },
      };
    }

    const { data, error } = await supabase.rpc("mark_event_attendance", {
      p_event_id: cleanEventId,
      p_registration_id: cleanRegId,
      p_status: status,
    });

    if (error) {
      return {
        data: null,
        error: mapAttendanceRpcError(error.message, error.code),
      };
    }

    return {
      data: data as EventAttendance,
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while marking attendance.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Fetches attendance records for an event owned by the organizer (or any event for admins).
 */
export async function getEventAttendance(
  eventId: string
): Promise<AttendanceOperationResult<EventAttendance[]>> {
  if (!isValidUuid(eventId)) {
    return {
      data: null,
      error: {
        message: "Invalid event ID format.",
        code: "INVALID_ID",
      },
    };
  }

  try {
    const supabase = await createClient();
    const authRes = await verifyOrganizerAccess(supabase);
    if (authRes.error || !authRes.data) {
      return { data: null, error: authRes.error };
    }

    const cleanEventId = eventId.trim();
    const ownerRes = await verifyEventOwnership(
      supabase,
      cleanEventId,
      authRes.data
    );
    if (ownerRes.error) {
      return { data: null, error: ownerRes.error };
    }

    const { data, error } = await supabase
      .from("event_attendance")
      .select("*")
      .eq("event_id", cleanEventId)
      .order("marked_at", { ascending: false });

    if (error) {
      if (isMissingSchemaObjectError(error.code, error.message)) {
        return {
          data: [],
          error: {
            message:
              "Attendance database migration has not been applied yet.",
            code: "MIGRATION_PENDING",
          },
        };
      }
      return {
        data: null,
        error: {
          message: error.message || "Failed to fetch attendance records.",
          code: error.code,
        },
      };
    }

    return {
      data: (data || []) as EventAttendance[],
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while fetching attendance.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Fetches per-event attendance statistics for the authenticated organizer/admin.
 * Strictly excludes waitlisted and cancelled registrations from eligible totals.
 */
export async function getEventsAttendanceCounts(
  eventIds: string[]
): Promise<AttendanceOperationResult<Record<string, EventAttendanceSummary>>> {
  const validIds = Array.from(
    new Set((eventIds || []).map((id) => id?.trim()).filter(isValidUuid))
  );

  if (validIds.length === 0) {
    return { data: {}, error: null };
  }

  try {
    const supabase = await createClient();
    const authRes = await verifyOrganizerAccess(supabase);
    if (authRes.error || !authRes.data) {
      return { data: null, error: authRes.error };
    }

    const { data, error } = await supabase.rpc("get_events_attendance_counts", {
      p_event_ids: validIds,
    });

    if (error) {
      if (isMissingSchemaObjectError(error.code, error.message)) {
        return { data: {}, error: null };
      }
      return {
        data: null,
        error: mapAttendanceRpcError(error.message, error.code),
      };
    }

    interface RpcSummaryRow {
      event_id: string;
      total_registered: number;
      present_count: number;
      absent_count: number;
    }

    const summaryMap: Record<string, EventAttendanceSummary> = {};
    for (const row of (data || []) as RpcSummaryRow[]) {
      const total = row.total_registered ?? 0;
      const present = row.present_count ?? 0;
      const absent = row.absent_count ?? 0;
      summaryMap[row.event_id] = {
        event_id: row.event_id,
        total_registered: total,
        present_count: present,
        absent_count: absent,
        unmarked_count: Math.max(0, total - present - absent),
      };
    }

    return { data: summaryMap, error: null };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while loading attendance summaries.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Fetches attendance records belonging to the currently authenticated participant.
 * Protected by server-side auth verification and the "Participants can view own attendance" RLS policy.
 */
export async function getMyAttendance(): Promise<
  AttendanceOperationResult<EventAttendance[]>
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
          message: "You must be signed in to view your attendance.",
          code: "UNAUTHORIZED",
        },
      };
    }

    const { data, error } = await supabase
      .from("event_attendance")
      .select("*")
      .eq("participant_id", user.id)
      .order("marked_at", { ascending: false });

    if (error) {
      if (isMissingSchemaObjectError(error.code, error.message)) {
        return {
          data: [],
          error: {
            message: "Attendance tracking is not available yet.",
            code: "MIGRATION_PENDING",
          },
        };
      }
      return {
        data: null,
        error: {
          message: error.message || "Failed to load your attendance records.",
          code: error.code,
        },
      };
    }

    return {
      data: (data || []) as EventAttendance[],
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while loading your attendance.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}
