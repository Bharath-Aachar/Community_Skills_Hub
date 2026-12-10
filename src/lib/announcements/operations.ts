import { createClient } from "@/lib/supabase/server";
import { isValidUuid } from "@/lib/registrations/validation";
import type {
  AnnouncementOperationResult,
  CreateAnnouncementInput,
  EventAnnouncement,
  UpdateAnnouncementInput,
} from "@/types/announcement";
import {
  validateCreateAnnouncementInput,
  validateUpdateAnnouncementInput,
} from "./validation";

interface OrganizerAuthContext {
  userId: string;
  isAdmin: boolean;
  isOrganizerOrAdmin: boolean;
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
): Promise<AnnouncementOperationResult<OrganizerAuthContext>> {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      data: null,
      error: {
        message: "You must be signed in to manage event announcements.",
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
          "Permission denied. Only approved organizers or administrators can manage announcements.",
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
): Promise<AnnouncementOperationResult<boolean>> {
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
          "Permission denied. You can only manage announcements for events that you created.",
        code: "FORBIDDEN",
      },
    };
  }

  return { data: true, error: null };
}

async function verifyAnnouncementBelongsToEvent(
  supabase: Awaited<ReturnType<typeof createClient>>,
  announcementId: string,
  eventId: string
): Promise<AnnouncementOperationResult<boolean>> {
  const { data: existingRow, error: existingError } = await supabase
    .from("event_announcements")
    .select("id, event_id")
    .eq("id", announcementId)
    .maybeSingle();

  if (existingError) {
    return {
      data: null,
      error: mapSupabaseAnnouncementError(
        existingError,
        "Failed to verify announcement."
      ),
    };
  }

  if (!existingRow) {
    return {
      data: null,
      error: {
        message: "Announcement not found or access is restricted.",
        code: "NOT_FOUND",
      },
    };
  }

  if (existingRow.event_id !== eventId) {
    return {
      data: null,
      error: {
        message: "Announcement does not belong to the specified event.",
        code: "CROSS_EVENT_FORBIDDEN",
      },
    };
  }

  return { data: true, error: null };
}

function mapSupabaseAnnouncementError(
  error: { code?: string; message?: string },
  fallbackMessage: string
): { message: string; code?: string } {
  if (isMissingSchemaObjectError(error.code, error.message)) {
    return {
      message: "Announcements database migration has not been applied yet.",
      code: "MIGRATION_PENDING",
    };
  }

  if (error.code === "42501") {
    return {
      message: "Permission denied for this announcement operation.",
      code: "FORBIDDEN",
    };
  }

  return {
    message: error.message || fallbackMessage,
    code: error.code,
  };
}

/**
 * Fetches all announcements for an event owned by the authenticated organizer (or any event for admins),
 * sorted newest-first.
 */
export async function getEventAnnouncementsForOrganizer(
  eventId: string
): Promise<AnnouncementOperationResult<EventAnnouncement[]>> {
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
      .from("event_announcements")
      .select("*")
      .eq("event_id", cleanEventId)
      .order("created_at", { ascending: false });

    if (error) {
      if (isMissingSchemaObjectError(error.code, error.message)) {
        return {
          data: [],
          error: {
            message:
              "Announcements database migration has not been applied yet.",
            code: "MIGRATION_PENDING",
          },
        };
      }
      return {
        data: null,
        error: mapSupabaseAnnouncementError(
          error,
          "Failed to load event announcements."
        ),
      };
    }

    return {
      data: (data || []) as EventAnnouncement[],
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while fetching announcements.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Fetches announcement counts per event for the authenticated organizer/admin dashboard.
 */
export async function getEventAnnouncementCountsForOrganizer(
  eventIds: string[]
): Promise<AnnouncementOperationResult<Record<string, number>>> {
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

    const { data, error } = await supabase
      .from("event_announcements")
      .select("event_id")
      .in("event_id", validIds);

    if (error) {
      if (isMissingSchemaObjectError(error.code, error.message)) {
        return { data: {}, error: null };
      }
      return {
        data: null,
        error: mapSupabaseAnnouncementError(
          error,
          "Failed to load announcement counts."
        ),
      };
    }

    const counts: Record<string, number> = {};
    for (const row of (data || []) as Array<{ event_id: string }>) {
      counts[row.event_id] = (counts[row.event_id] || 0) + 1;
    }

    return { data: counts, error: null };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while loading announcement counts.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Creates a new announcement for an event owned by the authenticated organizer (or admin).
 */
export async function createEventAnnouncement(
  input: CreateAnnouncementInput
): Promise<AnnouncementOperationResult<EventAnnouncement>> {
  const validation = validateCreateAnnouncementInput(input);
  if (!validation.isValid) {
    return {
      data: null,
      error: {
        message: validation.errorMessage || "Announcement validation failed.",
        code: "VALIDATION_ERROR",
        fieldErrors: validation.fieldErrors,
      },
    };
  }

  try {
    const supabase = await createClient();
    const authRes = await verifyOrganizerAccess(supabase);
    if (authRes.error || !authRes.data) {
      return { data: null, error: authRes.error };
    }

    const cleanEventId = input.event_id.trim();
    const ownerRes = await verifyEventOwnership(
      supabase,
      cleanEventId,
      authRes.data
    );
    if (ownerRes.error) {
      return { data: null, error: ownerRes.error };
    }

    const { data, error } = await supabase
      .from("event_announcements")
      .insert({
        event_id: cleanEventId,
        organizer_id: authRes.data.userId,
        title: input.title.trim(),
        message: input.message.trim(),
      })
      .select()
      .single();

    if (error || !data) {
      return {
        data: null,
        error: mapSupabaseAnnouncementError(
          error || {},
          "Failed to publish announcement."
        ),
      };
    }

    return {
      data: data as EventAnnouncement,
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while publishing announcement.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Updates an existing announcement for an event owned by the authenticated organizer (or admin).
 * Verifies the announcement belongs to the specified event to prevent cross-event tampering.
 */
export async function updateEventAnnouncement(
  announcementId: string,
  eventId: string,
  input: UpdateAnnouncementInput
): Promise<AnnouncementOperationResult<EventAnnouncement>> {
  if (!isValidUuid(announcementId) || !isValidUuid(eventId)) {
    return {
      data: null,
      error: {
        message: "Invalid announcement or event ID format.",
        code: "INVALID_ID",
      },
    };
  }

  const validation = validateUpdateAnnouncementInput(input);
  if (!validation.isValid) {
    return {
      data: null,
      error: {
        message: validation.errorMessage || "Announcement validation failed.",
        code: "VALIDATION_ERROR",
        fieldErrors: validation.fieldErrors,
      },
    };
  }

  try {
    const supabase = await createClient();
    const authRes = await verifyOrganizerAccess(supabase);
    if (authRes.error || !authRes.data) {
      return { data: null, error: authRes.error };
    }

    const cleanAnnouncementId = announcementId.trim();
    const cleanEventId = eventId.trim();

    const ownerRes = await verifyEventOwnership(
      supabase,
      cleanEventId,
      authRes.data
    );
    if (ownerRes.error) {
      return { data: null, error: ownerRes.error };
    }

    const annCheck = await verifyAnnouncementBelongsToEvent(
      supabase,
      cleanAnnouncementId,
      cleanEventId
    );
    if (annCheck.error) {
      return { data: null, error: annCheck.error };
    }

    const { data, error } = await supabase
      .from("event_announcements")
      .update({
        title: input.title.trim(),
        message: input.message.trim(),
      })
      .eq("id", cleanAnnouncementId)
      .eq("event_id", cleanEventId)
      .select()
      .single();

    if (error || !data) {
      return {
        data: null,
        error: mapSupabaseAnnouncementError(
          error || {},
          "Failed to update announcement."
        ),
      };
    }

    return {
      data: data as EventAnnouncement,
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while updating announcement.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Deletes an announcement for an event owned by the authenticated organizer (or admin).
 */
export async function deleteEventAnnouncement(
  announcementId: string,
  eventId: string
): Promise<AnnouncementOperationResult<boolean>> {
  if (!isValidUuid(announcementId) || !isValidUuid(eventId)) {
    return {
      data: null,
      error: {
        message: "Invalid announcement or event ID format.",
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

    const cleanAnnouncementId = announcementId.trim();
    const cleanEventId = eventId.trim();

    const ownerRes = await verifyEventOwnership(
      supabase,
      cleanEventId,
      authRes.data
    );
    if (ownerRes.error) {
      return { data: null, error: ownerRes.error };
    }

    const annCheck = await verifyAnnouncementBelongsToEvent(
      supabase,
      cleanAnnouncementId,
      cleanEventId
    );
    if (annCheck.error) {
      return { data: null, error: annCheck.error };
    }

    const { error } = await supabase
      .from("event_announcements")
      .delete()
      .eq("id", cleanAnnouncementId)
      .eq("event_id", cleanEventId);

    if (error) {
      return {
        data: null,
        error: mapSupabaseAnnouncementError(
          error,
          "Failed to delete announcement."
        ),
      };
    }

    return { data: true, error: null };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while deleting announcement.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Fetches announcements strictly for published/non-draft events where the signed-in user
 * holds an active 'registered' status. Never exposes announcements to unauthenticated,
 * unregistered, waitlisted, or cancelled users.
 */
export async function getMyEventAnnouncements(
  eventIds: string[]
): Promise<AnnouncementOperationResult<Record<string, EventAnnouncement[]>>> {
  const validIds = Array.from(
    new Set((eventIds || []).map((id) => id?.trim()).filter(isValidUuid))
  );

  if (validIds.length === 0) {
    return { data: {}, error: null };
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { data: {}, error: null };
    }

    // Verify confirmed registration status server-side before querying announcements
    const { data: confirmedRegs, error: regError } = await supabase
      .from("event_registrations")
      .select("event_id")
      .eq("participant_id", user.id)
      .eq("status", "registered")
      .in("event_id", validIds);

    if (regError) {
      return {
        data: null,
        error: {
          message: regError.message || "Failed to verify registrations.",
          code: regError.code,
        },
      };
    }

    const registeredEventIds = Array.from(
      new Set(
        ((confirmedRegs || []) as Array<{ event_id: string }>).map(
          (r) => r.event_id
        )
      )
    );

    if (registeredEventIds.length === 0) {
      return { data: {}, error: null };
    }

    const { data, error } = await supabase
      .from("event_announcements")
      .select("*")
      .in("event_id", registeredEventIds)
      .order("created_at", { ascending: false });

    if (error) {
      if (isMissingSchemaObjectError(error.code, error.message)) {
        return { data: {}, error: null };
      }
      return {
        data: null,
        error: mapSupabaseAnnouncementError(
          error,
          "Failed to load event announcements."
        ),
      };
    }

    const grouped: Record<string, EventAnnouncement[]> = {};
    for (const item of (data || []) as EventAnnouncement[]) {
      if (!grouped[item.event_id]) {
        grouped[item.event_id] = [];
      }
      grouped[item.event_id].push(item);
    }

    return { data: grouped, error: null };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while loading announcements.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}
