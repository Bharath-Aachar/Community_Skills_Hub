import { createClient } from "@/lib/supabase/server";
import { enrichEventWithImageUrl } from "@/lib/events/storage";
import { getEventRegistrationCounts } from "@/lib/registrations";
import { hasValidParticipantProfileRole, isValidUuid } from "@/lib/registrations/validation";
import { getMyEventAnnouncements } from "@/lib/announcements";
import type { Event } from "@/types/event";
import type { EventAnnouncement } from "@/types/announcement";
import type {
  EventRegistrationCounts,
  RegistrationStatus,
} from "@/types/registration";
import type {
  AppNotification,
  EventChangeLog,
  EventWithOptionalDeadline,
  TrackedEventItem,
  TrackedEventRecord,
  TrackerOperationResult,
} from "@/types/tracker";
import {
  isMissingTrackerSchemaError,
  mapTrackerDatabaseError,
  sanitizePersonalNote,
  validateTrackerEventId,
} from "./validation";

async function verifyAuthenticatedParticipant(
  supabase: Awaited<ReturnType<typeof createClient>>
): Promise<TrackerOperationResult<string>> {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      data: null,
      error: {
        message: "You must be signed in to manage event tracking.",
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
        message: "Permission denied. A valid community profile is required.",
        code: "FORBIDDEN",
      },
    };
  }

  return { data: user.id, error: null };
}

/**
 * Tracks a published event for the authenticated participant (even if not registered).
 */
export async function trackEvent(
  eventId: string,
  personalNote?: string | null
): Promise<TrackerOperationResult<TrackedEventRecord>> {
  const cleanId = validateTrackerEventId(eventId);
  if (!cleanId) {
    return {
      data: null,
      error: { message: "Invalid event ID format.", code: "INVALID_ID" },
    };
  }

  const noteCheck = sanitizePersonalNote(personalNote);
  if (!noteCheck.valid) {
    return {
      data: null,
      error: {
        message: noteCheck.error || "Invalid reminder note.",
        code: "VALIDATION_ERROR",
      },
    };
  }

  try {
    const supabase = await createClient();
    const authRes = await verifyAuthenticatedParticipant(supabase);
    if (authRes.error || !authRes.data) {
      return { data: null, error: authRes.error };
    }

    const userId = authRes.data;

    // Verify event exists and is published under RLS
    const { data: ev, error: evError } = await supabase
      .from("events")
      .select("id, status")
      .eq("id", cleanId)
      .maybeSingle();

    if (evError) {
      return {
        data: null,
        error: mapTrackerDatabaseError(evError, "Unable to verify event."),
      };
    }

    if (!ev || ev.status !== "published") {
      return {
        data: null,
        error: {
          message: "Only published events can be newly tracked.",
          code: "EVENT_NOT_PUBLISHED",
        },
      };
    }

    // Check existing record first instead of `.upsert()`, because `tracked_events`
    // restricts `UPDATE` privilege strictly to `personal_note` (column-level GRANT),
    // which causes PostgreSQL `ON CONFLICT DO UPDATE` on `(participant_id, event_id)`
    // to fail with 42501 permission denied.
    const { data: existing, error: existingError } = await supabase
      .from("tracked_events")
      .select("*")
      .eq("participant_id", userId)
      .eq("event_id", cleanId)
      .maybeSingle();

    if (existingError) {
      return {
        data: null,
        error: mapTrackerDatabaseError(
          existingError,
          "Failed to check event tracking status."
        ),
      };
    }

    if (existing) {
      if (
        personalNote !== undefined &&
        existing.personal_note !== noteCheck.value
      ) {
        const { data: updated, error: updateError } = await supabase
          .from("tracked_events")
          .update({ personal_note: noteCheck.value })
          .eq("participant_id", userId)
          .eq("event_id", cleanId)
          .select("*")
          .single();

        if (updateError) {
          return {
            data: null,
            error: mapTrackerDatabaseError(
              updateError,
              "Failed to update reminder note on tracked event."
            ),
          };
        }

        return { data: updated as TrackedEventRecord, error: null };
      }

      return { data: existing as TrackedEventRecord, error: null };
    }

    const { data, error } = await supabase
      .from("tracked_events")
      .insert({
        participant_id: userId,
        event_id: cleanId,
        personal_note: noteCheck.value,
      })
      .select("*")
      .single();

    if (error) {
      if (error.code === "23505") {
        const { data: raceExisting, error: raceError } = await supabase
          .from("tracked_events")
          .select("*")
          .eq("participant_id", userId)
          .eq("event_id", cleanId)
          .maybeSingle();
        if (!raceError && raceExisting) {
          return { data: raceExisting as TrackedEventRecord, error: null };
        }
      }
      return {
        data: null,
        error: mapTrackerDatabaseError(error, "Failed to track event."),
      };
    }

    return { data: data as TrackedEventRecord, error: null };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error ? err.message : "Failed to track event.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Removes an event from the authenticated participant's tracked list.
 */
export async function untrackEvent(
  eventId: string
): Promise<TrackerOperationResult<boolean>> {
  const cleanId = validateTrackerEventId(eventId);
  if (!cleanId) {
    return {
      data: null,
      error: { message: "Invalid event ID format.", code: "INVALID_ID" },
    };
  }

  try {
    const supabase = await createClient();
    const authRes = await verifyAuthenticatedParticipant(supabase);
    if (authRes.error || !authRes.data) {
      return { data: null, error: authRes.error };
    }

    const { error } = await supabase
      .from("tracked_events")
      .delete()
      .eq("participant_id", authRes.data)
      .eq("event_id", cleanId);

    if (error) {
      return {
        data: null,
        error: mapTrackerDatabaseError(error, "Failed to untrack event."),
      };
    }

    return { data: true, error: null };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error ? err.message : "Failed to untrack event.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Updates the participant's private reminder note on a tracked event.
 */
export async function updateTrackedEventNote(
  eventId: string,
  personalNote: string | null
): Promise<TrackerOperationResult<TrackedEventRecord>> {
  const cleanId = validateTrackerEventId(eventId);
  if (!cleanId) {
    return {
      data: null,
      error: { message: "Invalid event ID format.", code: "INVALID_ID" },
    };
  }

  const noteCheck = sanitizePersonalNote(personalNote);
  if (!noteCheck.valid) {
    return {
      data: null,
      error: {
        message: noteCheck.error || "Invalid reminder note.",
        code: "VALIDATION_ERROR",
      },
    };
  }

  try {
    const supabase = await createClient();
    const authRes = await verifyAuthenticatedParticipant(supabase);
    if (authRes.error || !authRes.data) {
      return { data: null, error: authRes.error };
    }

    const { data, error } = await supabase
      .from("tracked_events")
      .update({ personal_note: noteCheck.value })
      .eq("participant_id", authRes.data)
      .eq("event_id", cleanId)
      .select("*")
      .maybeSingle();

    if (error) {
      return {
        data: null,
        error: mapTrackerDatabaseError(
          error,
          "Failed to update reminder note."
        ),
      };
    }

    if (!data) {
      return {
        data: null,
        error: {
          message: "Tracked event entry not found.",
          code: "NOT_FOUND",
        },
      };
    }

    return { data: data as TrackedEventRecord, error: null };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "Failed to update reminder note.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Returns tracked event IDs for lightweight toggle badges on Explore Events.
 */
export async function getMyTrackedEventIds(): Promise<
  TrackerOperationResult<string[]>
> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { data: [], error: null };
    }

    const { data, error } = await supabase
      .from("tracked_events")
      .select("event_id")
      .eq("participant_id", user.id);

    if (error) {
      if (isMissingTrackerSchemaError(error.code, error.message)) {
        return { data: [], error: null };
      }
      return {
        data: null,
        error: {
          message: error.message || "Unable to fetch tracked events.",
          code: error.code,
        },
      };
    }

    return {
      data: ((data || []) as Array<{ event_id: string }>).map(
        (r) => r.event_id
      ),
      error: null,
    };
  } catch {
    return { data: [], error: null };
  }
}

/**
 * Loads the authenticated participant's tracked events enriched with event metadata,
 * organizer name, registration status, capacity counts, recent changes, and announcements.
 */
export async function getMyTrackedEvents(): Promise<
  TrackerOperationResult<TrackedEventItem[]>
> {
  try {
    const supabase = await createClient();
    const authRes = await verifyAuthenticatedParticipant(supabase);
    if (authRes.error || !authRes.data) {
      return { data: null, error: authRes.error };
    }

    const userId = authRes.data;
    const { data: trackedRows, error: trackError } = await supabase
      .from("tracked_events")
      .select("*")
      .eq("participant_id", userId)
      .order("created_at", { ascending: false })
      .limit(100);

    if (trackError) {
      const mapped = mapTrackerDatabaseError(
        trackError,
        "Failed to load tracked events."
      );
      return {
        data: mapped.code === "MIGRATION_PENDING" ? [] : null,
        error: mapped,
      };
    }

    const tracked = (trackedRows || []) as TrackedEventRecord[];
    if (tracked.length === 0) {
      return { data: [], error: null };
    }

    const eventIds = Array.from(new Set(tracked.map((t) => t.event_id)));

    const [eventsRes, regsRes, countsRes, changesRes] = await Promise.all([
      supabase.from("events").select("*").in("id", eventIds),
      supabase
        .from("event_registrations")
        .select("event_id, status")
        .eq("participant_id", userId)
        .in("event_id", eventIds),
      getEventRegistrationCounts(eventIds),
      supabase
        .from("event_change_logs")
        .select("*")
        .in("event_id", eventIds)
        .order("created_at", { ascending: false })
        .limit(150),
    ]);

    const rawEvents = (eventsRes.data || []) as EventWithOptionalDeadline[];
    const organizerIds = Array.from(
      new Set(rawEvents.map((e) => e.organizer_id).filter(Boolean))
    );

    const organizerMap = new Map<string, { id: string; full_name: string }>();
    if (organizerIds.length > 0) {
      const { data: orgs } = await supabase
        .from("public_organizers")
        .select("id, full_name")
        .in("id", organizerIds);
      for (const org of (orgs || []) as Array<{ id: string; full_name: string }>) {
        organizerMap.set(org.id, org);
      }
    }

    const eventMap = new Map<string, EventWithOptionalDeadline>();
    for (const ev of rawEvents) {
      const enriched = enrichEventWithImageUrl(ev as Event) as EventWithOptionalDeadline;
      eventMap.set(ev.id, {
        ...enriched,
        registration_deadline_at: ev.registration_deadline_at ?? null,
        organizer: organizerMap.get(ev.organizer_id) ?? null,
      });
    }

    const regStatusMap = new Map<string, RegistrationStatus>();
    const confirmedRegEventIds: string[] = [];
    for (const row of (regsRes.data || []) as Array<{
      event_id: string;
      status: RegistrationStatus;
    }>) {
      regStatusMap.set(row.event_id, row.status);
      if (row.status === "registered") {
        confirmedRegEventIds.push(row.event_id);
      }
    }

    const countsMap: Record<string, EventRegistrationCounts> =
      countsRes.data ?? {};

    const changesByEvent = new Map<string, EventChangeLog[]>();
    if (!changesRes.error && changesRes.data) {
      for (const log of changesRes.data as EventChangeLog[]) {
        const list = changesByEvent.get(log.event_id) ?? [];
        if (list.length < 5) {
          list.push(log);
          changesByEvent.set(log.event_id, list);
        }
      }
    }

    let announcementsMap: Record<string, EventAnnouncement[]> = {};
    if (confirmedRegEventIds.length > 0) {
      const annRes = await getMyEventAnnouncements(confirmedRegEventIds);
      if (annRes.data) {
        announcementsMap = annRes.data;
      }
    }

    const items: TrackedEventItem[] = tracked.map((record) => ({
      ...record,
      event: eventMap.get(record.event_id) ?? null,
      registration_status: regStatusMap.get(record.event_id) ?? null,
      counts: countsMap[record.event_id] ?? null,
      recent_changes: changesByEvent.get(record.event_id) ?? [],
      announcements: announcementsMap[record.event_id] ?? [],
    }));

    return { data: items, error: null };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while loading tracked events.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Fetches in-app notifications strictly owned by the signed-in user.
 */
export async function getMyNotifications(limit = 30): Promise<
  TrackerOperationResult<{
    notifications: AppNotification[];
    unreadCount: number;
  }>
> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return {
        data: { notifications: [], unreadCount: 0 },
        error: { message: "Authentication required.", code: "UNAUTHORIZED" },
      };
    }

    const boundedLimit = Math.min(Math.max(limit, 1), 100);

    const [listRes, unreadRes] = await Promise.all([
      supabase
        .from("notifications")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(boundedLimit),
      supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .eq("is_read", false),
    ]);

    if (listRes.error) {
      const mapped = mapTrackerDatabaseError(
        listRes.error,
        "Failed to load notifications."
      );
      return {
        data:
          mapped.code === "MIGRATION_PENDING"
            ? { notifications: [], unreadCount: 0 }
            : null,
        error: mapped,
      };
    }

    return {
      data: {
        notifications: (listRes.data || []) as AppNotification[],
        unreadCount: unreadRes.count ?? 0,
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
            : "Failed to load notifications.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

export async function markNotificationRead(
  notificationId: string
): Promise<TrackerOperationResult<AppNotification>> {
  if (!isValidUuid(notificationId)) {
    return {
      data: null,
      error: { message: "Invalid notification ID.", code: "INVALID_ID" },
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
        error: { message: "Authentication required.", code: "UNAUTHORIZED" },
      };
    }

    const { data, error } = await supabase
      .from("notifications")
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq("id", notificationId.trim())
      .eq("user_id", user.id)
      .select("*")
      .maybeSingle();

    if (error) {
      return {
        data: null,
        error: mapTrackerDatabaseError(error, "Unable to update notification."),
      };
    }

    if (!data) {
      return {
        data: null,
        error: { message: "Notification not found.", code: "NOT_FOUND" },
      };
    }

    return { data: data as AppNotification, error: null };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "Unable to mark notification as read.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

export async function markAllNotificationsRead(): Promise<
  TrackerOperationResult<boolean>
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
        error: { message: "Authentication required.", code: "UNAUTHORIZED" },
      };
    }

    const { error } = await supabase
      .from("notifications")
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq("user_id", user.id)
      .eq("is_read", false);

    if (error) {
      const mapped = mapTrackerDatabaseError(
        error,
        "Failed to mark all notifications read."
      );
      if (mapped.code === "MIGRATION_PENDING") {
        return { data: true, error: null };
      }
      return {
        data: null,
        error: mapped,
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
            : "Failed to mark notifications read.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

export interface GroundedEventAssistantContext {
  event: EventWithOptionalDeadline;
  registrationStatus: RegistrationStatus | null;
  personalNote: string | null;
  counts: EventRegistrationCounts | null;
  recentChanges: EventChangeLog[];
  announcements: EventAnnouncement[];
}

/**
 * Retrieves grounded, RLS-authorized context for a tracked/published event
 * to answer participant questions without exposing unauthorized fields.
 */
export async function getTrackedEventContextForAssistant(
  eventId: string
): Promise<TrackerOperationResult<GroundedEventAssistantContext>> {
  const cleanId = validateTrackerEventId(eventId);
  if (!cleanId) {
    return {
      data: null,
      error: { message: "Invalid event ID.", code: "INVALID_ID" },
    };
  }

  try {
    const supabase = await createClient();
    const authRes = await verifyAuthenticatedParticipant(supabase);
    if (authRes.error || !authRes.data) {
      return { data: null, error: authRes.error };
    }

    const userId = authRes.data;

    const [evRes, trackRes, regRes, countsRes, changesRes] = await Promise.all([
      supabase.from("events").select("*").eq("id", cleanId).maybeSingle(),
      supabase
        .from("tracked_events")
        .select("personal_note")
        .eq("participant_id", userId)
        .eq("event_id", cleanId)
        .maybeSingle(),
      supabase
        .from("event_registrations")
        .select("status")
        .eq("participant_id", userId)
        .eq("event_id", cleanId)
        .maybeSingle(),
      getEventRegistrationCounts([cleanId]),
      supabase
        .from("event_change_logs")
        .select("*")
        .eq("event_id", cleanId)
        .order("created_at", { ascending: false })
        .limit(8),
    ]);

    if (evRes.error || !evRes.data) {
      return {
        data: null,
        error: {
          message: "Event not found or access restricted.",
          code: "NOT_FOUND",
        },
      };
    }

    const rawEvent = evRes.data as EventWithOptionalDeadline;
    let organizer: { id: string; full_name: string } | null = null;
    if (rawEvent.organizer_id) {
      const { data: orgData } = await supabase
        .from("public_organizers")
        .select("id, full_name")
        .eq("id", rawEvent.organizer_id)
        .maybeSingle();
      if (orgData) {
        organizer = orgData as { id: string; full_name: string };
      }
    }

    const enrichedEvent: EventWithOptionalDeadline = {
      ...(enrichEventWithImageUrl(rawEvent as Event) as EventWithOptionalDeadline),
      registration_deadline_at: rawEvent.registration_deadline_at ?? null,
      organizer,
    };

    const regStatus =
      (regRes.data as { status: RegistrationStatus } | null)?.status ?? null;

    let announcements: EventAnnouncement[] = [];
    if (regStatus === "registered") {
      const annRes = await getMyEventAnnouncements([cleanId]);
      announcements = annRes.data?.[cleanId] ?? [];
    }

    // Never expose online_meeting_url to unregistered participants via assistant context
    if (regStatus !== "registered") {
      enrichedEvent.online_meeting_url = null;
    }

    return {
      data: {
        event: enrichedEvent,
        registrationStatus: regStatus,
        personalNote:
          (trackRes.data as { personal_note: string | null } | null)
            ?.personal_note ?? null,
        counts: countsRes.data?.[cleanId] ?? null,
        recentChanges:
          !changesRes.error && changesRes.data
            ? (changesRes.data as EventChangeLog[])
            : [],
        announcements,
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
            : "Unable to assemble event assistant context.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}
