import { createClient } from "@/lib/supabase/server";
import { enrichEventWithImageUrl } from "@/lib/events/storage";
import type { Event } from "@/types/event";
import type {
  EventRegistration,
  EventRegistrationCounts,
  EventRegistrationWithEvent,
  EventRegistrationWithParticipant,
  GetEventRegistrationsOptions,
  GetMyRegistrationsOptions,
  RegistrationOperationResult,
  RegistrationStatus,
} from "@/types/registration";
import {
  hasValidParticipantProfileRole,
  isValidRegistrationStatus,
  isValidUuid,
  validateEventRegistrationEligibility,
} from "./validation";

interface UserAuthContext {
  userId: string;
  roles: string[];
  isAdmin: boolean;
  isOrganizerOrAdmin: boolean;
}

/**
 * Authenticates the current user via Supabase Auth and loads their server-side profile roles.
 */
async function getAuthenticatedUserContext(
  supabase: Awaited<ReturnType<typeof createClient>>
): Promise<RegistrationOperationResult<UserAuthContext>> {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      data: null,
      error: {
        message: "You must be signed in to manage event registrations.",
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
        message: "User profile not found. Please complete your account setup.",
        code: "FORBIDDEN",
      },
    };
  }

  const roles: string[] = Array.isArray(profile.roles) ? profile.roles : [];
  if (!hasValidParticipantProfileRole(roles)) {
    return {
      data: null,
      error: {
        message: "Permission denied. Your account lacks an active community role.",
        code: "FORBIDDEN",
      },
    };
  }

  const isAdmin = roles.includes("admin");
  const isOrganizerOrAdmin = isAdmin || roles.includes("organizer");

  return {
    data: {
      userId: user.id,
      roles,
      isAdmin,
      isOrganizerOrAdmin,
    },
    error: null,
  };
}

const RPC_ERROR_MAP: Array<{
  prefix: string;
  code: string;
  message: string;
}> = [
  {
    prefix: "REG_UNAUTHORIZED",
    code: "UNAUTHORIZED",
    message: "You must be signed in to perform this registration action.",
  },
  {
    prefix: "REG_FORBIDDEN",
    code: "FORBIDDEN",
    message: "You do not have permission to perform this registration action.",
  },
  {
    prefix: "REG_INVALID_EVENT",
    code: "INVALID_ID",
    message: "Invalid event ID.",
  },
  {
    prefix: "REG_EVENT_NOT_FOUND",
    code: "NOT_FOUND",
    message: "Event not found.",
  },
  {
    prefix: "REG_EVENT_NOT_PUBLISHED",
    code: "EVENT_NOT_PUBLISHED",
    message: "Registrations are only open for published events.",
  },
  {
    prefix: "REG_EXTERNAL_ONLY",
    code: "EXTERNAL_REGISTRATION_ONLY",
    message:
      "This event uses external registration. Please register via the external link.",
  },
  {
    prefix: "REG_ALREADY_REGISTERED",
    code: "ALREADY_REGISTERED",
    message: "You are already registered for this event.",
  },
  {
    prefix: "REG_ALREADY_WAITLISTED",
    code: "ALREADY_WAITLISTED",
    message: "You are already on the waitlist for this event.",
  },
  {
    prefix: "REG_NOT_FOUND",
    code: "NOT_FOUND",
    message: "No registration found for this event.",
  },
  {
    prefix: "REG_ALREADY_CANCELLED",
    code: "ALREADY_CANCELLED",
    message: "This registration has already been cancelled.",
  },
  {
    prefix: "REG_INVALID_STATUS",
    code: "INVALID_STATUS",
    message: "Invalid registration status filter.",
  },
];

function mapRegistrationRpcError(
  rawMessage?: string,
  rawCode?: string
): { message: string; code: string } {
  const msg = rawMessage || "";
  for (const entry of RPC_ERROR_MAP) {
    if (msg.includes(entry.prefix)) {
      return { message: entry.message, code: entry.code };
    }
  }

  if (rawCode === "23505") {
    return {
      message: "You already have an active registration for this event.",
      code: "ALREADY_REGISTERED",
    };
  }

  if (rawCode === "42501") {
    return {
      message: "Permission denied for this registration operation.",
      code: "FORBIDDEN",
    };
  }

  return {
    message: rawMessage || "Registration operation failed.",
    code: rawCode || "INTERNAL_ERROR",
  };
}

/**
 * Registers the authenticated participant for an internal published event.
 *
 * Delegates insertion and capacity/waitlist determination to the database's
 * transaction-safe `register_for_event` RPC (which locks the event row `FOR UPDATE`).
 */
export async function registerForEvent(
  eventId: string
): Promise<RegistrationOperationResult<EventRegistration>> {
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
    const authCtx = await getAuthenticatedUserContext(supabase);

    if (authCtx.error || !authCtx.data) {
      return { data: null, error: authCtx.error };
    }

    const cleanEventId = eventId.trim();

    // Pre-check event eligibility before invoking the locking RPC
    const { data: eventRow, error: eventError } = await supabase
      .from("events")
      .select("id, status, registration_type")
      .eq("id", cleanEventId)
      .maybeSingle();

    if (eventError) {
      return {
        data: null,
        error: {
          message: eventError.message || "Unable to verify event details.",
          code: eventError.code,
        },
      };
    }

    if (!eventRow) {
      return {
        data: null,
        error: {
          message: "Event not found or registrations are not open.",
          code: "NOT_FOUND",
        },
      };
    }

    const eligibility = validateEventRegistrationEligibility(
      eventRow as Pick<Event, "status" | "registration_type">
    );
    if (!eligibility.eligible) {
      return {
        data: null,
        error: {
          message:
            eligibility.message || "This event is not open for registration.",
          code: eligibility.code || "NOT_ELIGIBLE",
        },
      };
    }

    // Execute atomic, locked registration in Postgres
    const { data, error } = await supabase.rpc("register_for_event", {
      p_event_id: cleanEventId,
    });

    if (error) {
      return {
        data: null,
        error: mapRegistrationRpcError(error.message, error.code),
      };
    }

    return {
      data: data as EventRegistration,
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred during event registration.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Cancels the authenticated participant's registration for an event.
 *
 * Atomically marks the registration as 'cancelled' and promotes the earliest
 * waitlisted participant if a confirmed seat opens.
 */
export async function cancelEventRegistration(
  eventId: string,
  options?: { promoteWaitlist?: boolean }
): Promise<RegistrationOperationResult<EventRegistration>> {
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
    const authCtx = await getAuthenticatedUserContext(supabase);

    if (authCtx.error || !authCtx.data) {
      return { data: null, error: authCtx.error };
    }

    const { data, error } = await supabase.rpc("cancel_event_registration", {
      p_event_id: eventId.trim(),
      p_promote_waitlist: options?.promoteWaitlist ?? true,
    });

    if (error) {
      return {
        data: null,
        error: mapRegistrationRpcError(error.message, error.code),
      };
    }

    return {
      data: data as EventRegistration,
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while cancelling registration.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Fetches the authenticated participant's registration record for a single event, if any.
 */
export async function getMyEventRegistration(
  eventId: string
): Promise<RegistrationOperationResult<EventRegistration | null>> {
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
    const authCtx = await getAuthenticatedUserContext(supabase);

    if (authCtx.error || !authCtx.data) {
      return { data: null, error: authCtx.error };
    }

    const { data, error } = await supabase
      .from("event_registrations")
      .select("*")
      .eq("event_id", eventId.trim())
      .eq("participant_id", authCtx.data.userId)
      .maybeSingle();

    if (error) {
      return {
        data: null,
        error: {
          message: error.message || "Failed to fetch registration status.",
          code: error.code,
        },
      };
    }

    return {
      data: (data as EventRegistration | null) ?? null,
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while fetching registration.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Fetches all registrations belonging to the currently authenticated participant,
 * enriched with their associated event metadata.
 */
export async function getMyRegistrations(
  options?: GetMyRegistrationsOptions
): Promise<RegistrationOperationResult<EventRegistrationWithEvent[]>> {
  if (options?.status !== undefined && !isValidRegistrationStatus(options.status)) {
    return {
      data: null,
      error: {
        message: "Invalid registration status filter.",
        code: "INVALID_STATUS",
      },
    };
  }

  try {
    const supabase = await createClient();
    const authCtx = await getAuthenticatedUserContext(supabase);

    if (authCtx.error || !authCtx.data) {
      return { data: null, error: authCtx.error };
    }

    let query = supabase
      .from("event_registrations")
      .select("*")
      .eq("participant_id", authCtx.data.userId)
      .order("created_at", { ascending: false });

    if (options?.status) {
      query = query.eq("status", options.status);
    }

    const limit = Math.min(Math.max(options?.limit ?? 50, 1), 100);
    const offset = Math.max(options?.offset ?? 0, 0);
    query = query.range(offset, offset + limit - 1);

    const { data: registrationsData, error: regError } = await query;

    if (regError) {
      return {
        data: null,
        error: {
          message: regError.message || "Failed to fetch your registrations.",
          code: regError.code,
        },
      };
    }

    const registrations = (registrationsData || []) as EventRegistration[];
    if (registrations.length === 0) {
      return { data: [], error: null };
    }

    const eventIds = Array.from(
      new Set(registrations.map((r) => r.event_id).filter(Boolean))
    );

    let eventMap = new Map<string, Event>();
    if (eventIds.length > 0) {
      const { data: eventsData } = await supabase
        .from("events")
        .select("*")
        .in("id", eventIds);

      if (eventsData) {
        eventMap = new Map(
          (eventsData as Event[]).map((e) => [e.id, enrichEventWithImageUrl(e)])
        );
      }
    }

    const enriched: EventRegistrationWithEvent[] = registrations.map((r) => ({
      ...r,
      event: eventMap.get(r.event_id) ?? null,
    }));

    return { data: enriched, error: null };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while fetching your registrations.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Fetches registrations for an event owned by the authenticated organizer (or any event for admins).
 * Uses the scoped `get_event_registrations_for_organizer` RPC so participant names are only
 * visible to authorized owners/admins.
 */
export async function getEventRegistrations(
  eventId: string,
  options?: GetEventRegistrationsOptions
): Promise<RegistrationOperationResult<EventRegistrationWithParticipant[]>> {
  if (!isValidUuid(eventId)) {
    return {
      data: null,
      error: {
        message: "Invalid event ID format.",
        code: "INVALID_ID",
      },
    };
  }

  if (options?.status !== undefined && !isValidRegistrationStatus(options.status)) {
    return {
      data: null,
      error: {
        message: "Invalid registration status filter.",
        code: "INVALID_STATUS",
      },
    };
  }

  try {
    const supabase = await createClient();
    const authCtx = await getAuthenticatedUserContext(supabase);

    if (authCtx.error || !authCtx.data) {
      return { data: null, error: authCtx.error };
    }

    if (!authCtx.data.isOrganizerOrAdmin) {
      return {
        data: null,
        error: {
          message:
            "Permission denied. Only approved organizers or administrators can view event registrations.",
          code: "FORBIDDEN",
        },
      };
    }

    const cleanEventId = eventId.trim();

    // Verify event existence and ownership explicitly before querying registrations
    const { data: eventRow, error: eventError } = await supabase
      .from("events")
      .select("id, organizer_id")
      .eq("id", cleanEventId)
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
          message: "Event not found or you do not have permission to view it.",
          code: "NOT_FOUND_OR_FORBIDDEN",
        },
      };
    }

    if (eventRow.organizer_id !== authCtx.data.userId && !authCtx.data.isAdmin) {
      return {
        data: null,
        error: {
          message:
            "Permission denied. You can only view registrations for events that you created.",
          code: "FORBIDDEN",
        },
      };
    }

    const limit = Math.min(Math.max(options?.limit ?? 50, 1), 200);
    const offset = Math.max(options?.offset ?? 0, 0);

    const { data: rpcRows, error: rpcError } = await supabase.rpc(
      "get_event_registrations_for_organizer",
      {
        p_event_id: cleanEventId,
        p_status: options?.status ?? null,
        p_limit: limit,
        p_offset: offset,
      }
    );

    if (rpcError) {
      return {
        data: null,
        error: mapRegistrationRpcError(rpcError.message, rpcError.code),
      };
    }

    interface RpcRegistrationRow {
      id: string;
      event_id: string;
      participant_id: string;
      status: RegistrationStatus;
      registered_at: string;
      waitlisted_at: string | null;
      cancelled_at: string | null;
      created_at: string;
      updated_at: string;
      participant_full_name: string | null;
    }

    const formatted: EventRegistrationWithParticipant[] = (
      (rpcRows || []) as RpcRegistrationRow[]
    ).map((row) => ({
      id: row.id,
      event_id: row.event_id,
      participant_id: row.participant_id,
      status: row.status,
      registered_at: row.registered_at,
      waitlisted_at: row.waitlisted_at,
      cancelled_at: row.cancelled_at,
      created_at: row.created_at,
      updated_at: row.updated_at,
      participant: {
        id: row.participant_id,
        full_name: row.participant_full_name || "Community Member",
      },
    }));

    return {
      data: formatted,
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while fetching event registrations.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Fetches all registrations for an organizer/admin event across pagination pages.
 */
export async function getAllEventRegistrations(
  eventId: string,
  status?: RegistrationStatus
): Promise<RegistrationOperationResult<EventRegistrationWithParticipant[]>> {
  const PAGE_SIZE = 200;
  const allRows: EventRegistrationWithParticipant[] = [];
  let offset = 0;

  while (true) {
    const batch = await getEventRegistrations(eventId, {
      status,
      limit: PAGE_SIZE,
      offset,
    });

    if (batch.error || !batch.data) {
      return {
        data: null,
        error: batch.error ?? {
          message: "Failed to fetch event registrations.",
          code: "INTERNAL_ERROR",
        },
      };
    }

    allRows.push(...batch.data);

    if (batch.data.length < PAGE_SIZE) {
      break;
    }
    offset += PAGE_SIZE;
  }

  return { data: allRows, error: null };
}

/**
 * Fetches aggregate confirmed & waitlisted counts for a list of event IDs without exposing PII.
 */
export async function getEventRegistrationCounts(
  eventIds: string[]
): Promise<RegistrationOperationResult<Record<string, EventRegistrationCounts>>> {
  const validIds = Array.from(
    new Set((eventIds || []).map((id) => id?.trim()).filter(isValidUuid))
  );

  if (validIds.length === 0) {
    return { data: {}, error: null };
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("get_event_registration_counts", {
      p_event_ids: validIds,
    });

    if (error) {
      return {
        data: null,
        error: mapRegistrationRpcError(error.message, error.code),
      };
    }

    const countsMap: Record<string, EventRegistrationCounts> = {};
    for (const row of (data || []) as EventRegistrationCounts[]) {
      countsMap[row.event_id] = {
        event_id: row.event_id,
        registered_count: row.registered_count ?? 0,
        waitlisted_count: row.waitlisted_count ?? 0,
      };
    }

    return { data: countsMap, error: null };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while fetching registration counts.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}
