import { createClient } from "@/lib/supabase/server";
import type {
  CreateEventInput,
  Event,
  EventOperationResult,
  EventWithOrganizer,
  GetOrganizerEventsOptions,
  GetPublishedEventsOptions,
  UpdateEventInput,
} from "@/types/event";
import {
  validateCreateEventInput,
  validateUpdateEventInput,
  getStatusTransitionError,
} from "./validation";
import {
  enrichEventWithImageUrl,
  deletePosterFromStorage,
} from "./storage";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(id: string): boolean {
  return typeof id === "string" && UUID_REGEX.test(id.trim());
}

/**
 * Fetches the authenticated user's profile roles for server-side authorization checks.
 */
async function getUserRoleFlags(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string
): Promise<{ isOrganizerOrAdmin: boolean; isAdmin: boolean }> {
  const { data: profile } = await supabase
    .from("profiles")
    .select("roles")
    .eq("id", userId)
    .maybeSingle();

  const roles: string[] = profile?.roles || [];
  const isAdmin = roles.includes("admin");
  const isOrganizerOrAdmin = isAdmin || roles.includes("organizer");
  return { isOrganizerOrAdmin, isAdmin };
}

/**
 * Removes an event poster from Storage only when no event record still references it.
 */
async function deletePosterIfUnreferenced(
  supabase: Awaited<ReturnType<typeof createClient>>,
  imagePath: string
): Promise<void> {
  const cleanPath = imagePath.replace(/^\/+/, "").trim();
  if (!cleanPath) return;

  const { data: stillReferenced, error } = await supabase
    .from("events")
    .select("id")
    .eq("image_path", cleanPath)
    .limit(1);

  if (error || (stillReferenced && stillReferenced.length > 0)) {
    return;
  }

  await deletePosterFromStorage(supabase, cleanPath);
}

/**
 * Creates a new event for the currently authenticated organizer.
 *
 * Enforces role and ownership through Supabase Row-Level Security (RLS).
 * Only users possessing the 'organizer' or 'admin' role in profiles.roles
 * are permitted to insert rows into public.events.
 */
export async function createEvent(
  input: CreateEventInput
): Promise<EventOperationResult<Event>> {
  // 1. Validate payload
  const validation = validateCreateEventInput(input);
  if (!validation.isValid) {
    return {
      data: null,
      error: {
        message: validation.errorMessage || "Event validation failed.",
        code: "VALIDATION_ERROR",
        fieldErrors: validation.fieldErrors,
      },
    };
  }

  try {
    const supabase = await createClient();

    // 2. Authenticate user
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return {
        data: null,
        error: {
          message: "You must be logged in to create an event.",
          code: "UNAUTHORIZED",
        },
      };
    }

    // 3. Prepare sanitized payload
    const insertPayload = {
      organizer_id: user.id,
      title: input.title.trim(),
      description: (input.description || "").trim(),
      category: input.category.trim(),
      event_type: input.event_type,
      location: input.location?.trim() || null,
      online_meeting_url: input.online_meeting_url?.trim() || null,
      start_at: input.start_at,
      end_at: input.end_at,
      registration_type: input.registration_type || "internal",
      registration_url: input.registration_url?.trim() || null,
      capacity: input.capacity ?? null,
      status: input.status || "draft",
      image_path: input.image_path?.trim() || null,
    };

    // 4. Insert row (RLS policy enforces organizer/admin role and ownership)
    const { data, error } = await supabase
      .from("events")
      .insert(insertPayload)
      .select()
      .single();

    if (error) {
      if (error.code === "42501") {
        return {
          data: null,
          error: {
            message:
              "Permission denied. Only approved organizers or administrators can create events.",
            code: "FORBIDDEN",
          },
        };
      }

      return {
        data: null,
        error: {
          message: error.message || "Failed to create event.",
          code: error.code,
        },
      };
    }

    return {
      data: enrichEventWithImageUrl(data as Event),
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while creating the event.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

type ServerSupabaseClient = Awaited<ReturnType<typeof createClient>>;

/**
 * Enriches published events with poster public URLs and public organizer names
 * fetched in a single batched query from public.public_organizers.
 */
async function attachOrganizersAndImageUrls(
  supabase: ServerSupabaseClient,
  eventsList: Event[]
): Promise<EventWithOrganizer[]> {
  if (eventsList.length === 0) {
    return [];
  }

  const organizerIds = Array.from(
    new Set(eventsList.map((e) => e.organizer_id).filter(Boolean))
  );

  let organizerMap = new Map<string, { id: string; full_name: string }>();

  if (organizerIds.length > 0) {
    const { data: organizersData } = await supabase
      .from("public_organizers")
      .select("id, full_name")
      .in("id", organizerIds);

    if (organizersData) {
      organizerMap = new Map(
        organizersData.map((o) => [
          o.id,
          { id: o.id, full_name: o.full_name },
        ])
      );
    }
  }

  return eventsList.map((e) => ({
    ...enrichEventWithImageUrl(e),
    organizer: organizerMap.get(e.organizer_id) ?? null,
  }));
}

/**
 * Fetches published events for public discovery.
 *
 * Open to both unauthenticated and authenticated users.
 * Supports filtering by category, event_type, search query, upcoming only,
 * and pagination.
 *
 * Organizer information is retrieved strictly from the secure public_organizers
 * view (exposing ONLY id and full_name). Private profile columns and roles are never queried.
 */
export async function getPublishedEvents(
  options?: GetPublishedEventsOptions
): Promise<EventOperationResult<EventWithOrganizer[]>> {
  try {
    const supabase = await createClient();

    let query = supabase
      .from("events")
      .select("*")
      .eq("status", "published");

    // Optional category filter
    if (options?.category && options.category.trim()) {
      query = query.eq("category", options.category.trim());
    }

    // Optional event type filter
    if (options?.eventType) {
      query = query.eq("event_type", options.eventType);
    }

    // Optional upcoming only filter
    if (options?.upcomingOnly) {
      query = query.gte("start_at", new Date().toISOString());
    }

    // Optional search across title and description
    if (options?.search && options.search.trim()) {
      const sanitized = options.search.replace(/[%,()]/g, "").trim();
      if (sanitized) {
        query = query.or(
          `title.ilike.%${sanitized}%,description.ilike.%${sanitized}%`
        );
      }
    }

    // Default sorting: upcoming start date first
    query = query.order("start_at", { ascending: true });

    // Pagination
    const limit = Math.min(Math.max(options?.limit ?? 20, 1), 100);
    const offset = Math.max(options?.offset ?? 0, 0);
    query = query.range(offset, offset + limit - 1);

    const { data: eventsData, error: eventsError } = await query;

    if (eventsError) {
      return {
        data: null,
        error: {
          message: eventsError.message || "Failed to fetch published events.",
          code: eventsError.code,
        },
      };
    }

    const eventsList = (eventsData || []) as Event[];
    const eventsWithOrganizer = await attachOrganizersAndImageUrls(
      supabase,
      eventsList
    );

    return {
      data: eventsWithOrganizer,
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while fetching events.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Fetches all published events across pages for the participant dashboard.
 *
 * Paginates in 100-row batches ordered by start_at ascending so the catalog
 * never silently truncates at a fixed page cap, then enriches every event
 * with poster URLs and public organizer names.
 */
export async function getAllPublishedEvents(): Promise<
  EventOperationResult<EventWithOrganizer[]>
> {
  const PAGE_SIZE = 100;
  const MAX_PAGES = 50;

  try {
    const supabase = await createClient();
    const allEvents: Event[] = [];

    for (let page = 0; page < MAX_PAGES; page += 1) {
      const offset = page * PAGE_SIZE;
      const { data, error } = await supabase
        .from("events")
        .select("*")
        .eq("status", "published")
        .order("start_at", { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1);

      if (error) {
        return {
          data: null,
          error: {
            message: error.message || "Failed to fetch published events.",
            code: error.code,
          },
        };
      }

      const batch = (data || []) as Event[];
      allEvents.push(...batch);

      if (batch.length < PAGE_SIZE) {
        break;
      }
    }

    const eventsWithOrganizer = await attachOrganizersAndImageUrls(
      supabase,
      allEvents
    );

    return {
      data: eventsWithOrganizer,
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while fetching events.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Fetches events created by the currently authenticated organizer.
 *
 * Includes drafts, published, completed, and cancelled events owned by the user.
 */
export async function getOrganizerEvents(
  options?: GetOrganizerEventsOptions
): Promise<EventOperationResult<Event[]>> {
  try {
    const supabase = await createClient();

    // 1. Authenticate user
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return {
        data: null,
        error: {
          message: "You must be logged in to view your events.",
          code: "UNAUTHORIZED",
        },
      };
    }

    let query = supabase
      .from("events")
      .select("*")
      .eq("organizer_id", user.id);

    if (options?.status) {
      query = query.eq("status", options.status);
    }

    query = query.order("created_at", { ascending: false });

    if (options?.limit !== undefined || options?.offset !== undefined) {
      const limit = Math.min(Math.max(options.limit ?? 20, 1), 100);
      const offset = Math.max(options.offset ?? 0, 0);
      query = query.range(offset, offset + limit - 1);
    }

    const { data, error } = await query;

    if (error) {
      return {
        data: null,
        error: {
          message: error.message || "Failed to fetch organizer events.",
          code: error.code,
        },
      };
    }

    return {
      data: ((data || []) as Event[]).map((e) => enrichEventWithImageUrl(e)),
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while fetching your events.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Fetches single event details by UUID.
 *
 * Returns published events for any visitor, or private/draft events if the
 * authenticated caller is the event organizer or an admin (enforced via RLS).
 *
 * Organizer details are retrieved strictly through the secure public_organizers view.
 */
export async function getEventById(
  id: string
): Promise<EventOperationResult<EventWithOrganizer>> {
  if (!isValidUuid(id)) {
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

    const { data: eventData, error: eventError } = await supabase
      .from("events")
      .select("*")
      .eq("id", id.trim())
      .maybeSingle();

    if (eventError) {
      return {
        data: null,
        error: {
          message: eventError.message || "Failed to fetch event.",
          code: eventError.code,
        },
      };
    }

    if (!eventData) {
      return {
        data: null,
        error: {
          message: "Event not found or access is restricted.",
          code: "NOT_FOUND",
        },
      };
    }

    const event = eventData as Event;

    // Fetch public organizer details from secure view
    let organizer: { id: string; full_name: string } | null = null;
    if (event.organizer_id) {
      const { data: orgData } = await supabase
        .from("public_organizers")
        .select("id, full_name")
        .eq("id", event.organizer_id)
        .maybeSingle();

      if (orgData) {
        organizer = {
          id: orgData.id,
          full_name: orgData.full_name,
        };
      }
    }

    return {
      data: {
        ...enrichEventWithImageUrl(event),
        organizer,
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
            : "An unexpected error occurred while fetching event details.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Updates an existing event.
 *
 * Enforces ownership and active organizer/admin status via Supabase RLS policies.
 * Accurately detects zero-row updates (e.g. non-existent event or unauthorized caller)
 * and returns a clear NOT_FOUND_OR_FORBIDDEN error.
 */
export async function updateEvent(
  id: string,
  input: UpdateEventInput
): Promise<EventOperationResult<Event>> {
  if (!isValidUuid(id)) {
    return {
      data: null,
      error: {
        message: "Invalid event ID format.",
        code: "INVALID_ID",
      },
    };
  }

  const validation = validateUpdateEventInput(input);
  if (!validation.isValid) {
    return {
      data: null,
      error: {
        message: validation.errorMessage || "Event update validation failed.",
        code: "VALIDATION_ERROR",
        fieldErrors: validation.fieldErrors,
      },
    };
  }

  // Construct filtered update payload
  const updatePayload: Record<string, unknown> = {};
  if (input.title !== undefined) updatePayload.title = input.title.trim();
  if (input.description !== undefined)
    updatePayload.description = input.description.trim();
  if (input.category !== undefined)
    updatePayload.category = input.category.trim();
  if (input.event_type !== undefined)
    updatePayload.event_type = input.event_type;
  if (input.location !== undefined)
    updatePayload.location = input.location?.trim() || null;
  if (input.online_meeting_url !== undefined)
    updatePayload.online_meeting_url = input.online_meeting_url?.trim() || null;
  if (input.start_at !== undefined) updatePayload.start_at = input.start_at;
  if (input.end_at !== undefined) updatePayload.end_at = input.end_at;
  if (input.registration_type !== undefined)
    updatePayload.registration_type = input.registration_type;
  if (input.registration_url !== undefined)
    updatePayload.registration_url = input.registration_url?.trim() || null;
  if (input.capacity !== undefined) updatePayload.capacity = input.capacity;
  if (input.status !== undefined) updatePayload.status = input.status;
  if (input.image_path !== undefined)
    updatePayload.image_path = input.image_path?.trim() || null;

  if (Object.keys(updatePayload).length === 0) {
    return {
      data: null,
      error: {
        message: "No fields provided to update.",
        code: "BAD_REQUEST",
      },
    };
  }

  try {
    const supabase = await createClient();

    // Authenticate user
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return {
        data: null,
        error: {
          message: "You must be logged in to update an event.",
          code: "UNAUTHORIZED",
        },
      };
    }

    const { isOrganizerOrAdmin, isAdmin } = await getUserRoleFlags(
      supabase,
      user.id
    );
    if (!isOrganizerOrAdmin) {
      return {
        data: null,
        error: {
          message:
            "Permission denied. Only approved organizers or administrators can modify events.",
          code: "FORBIDDEN",
        },
      };
    }

    // Fetch existing event to verify ownership, status transitions, merged invariants, and poster path
    const { data: existingEvent, error: existingError } = await supabase
      .from("events")
      .select(
        "organizer_id, title, description, category, event_type, location, online_meeting_url, start_at, end_at, registration_type, registration_url, capacity, status, image_path"
      )
      .eq("id", id.trim())
      .maybeSingle();

    if (existingError) {
      return {
        data: null,
        error: {
          message: existingError.message || "Failed to verify existing event.",
          code: existingError.code,
        },
      };
    }

    if (!existingEvent) {
      return {
        data: null,
        error: {
          message:
            "Event not found or you do not have permission to modify it.",
          code: "NOT_FOUND_OR_FORBIDDEN",
        },
      };
    }

    if (existingEvent.organizer_id !== user.id && !isAdmin) {
      return {
        data: null,
        error: {
          message:
            "Permission denied. You can only modify events that you created.",
          code: "FORBIDDEN",
        },
      };
    }

    if (input.status !== undefined) {
      const transitionError = getStatusTransitionError(
        existingEvent.status as Event["status"],
        input.status
      );
      if (transitionError) {
        return {
          data: null,
          error: {
            message: transitionError,
            code: "INVALID_STATUS_TRANSITION",
          },
        };
      }
    }

    const previousImagePath: string | null = existingEvent.image_path || null;

    // Validate complete post-update state so cross-field rules return clean field errors
    const mergedPostUpdate: CreateEventInput = {
      title:
        updatePayload.title !== undefined
          ? (updatePayload.title as string)
          : existingEvent.title,
      description:
        updatePayload.description !== undefined
          ? (updatePayload.description as string)
          : existingEvent.description,
      category:
        updatePayload.category !== undefined
          ? (updatePayload.category as string)
          : existingEvent.category,
      event_type:
        updatePayload.event_type !== undefined
          ? (updatePayload.event_type as Event["event_type"])
          : existingEvent.event_type,
      location:
        updatePayload.location !== undefined
          ? (updatePayload.location as string | null)
          : existingEvent.location,
      online_meeting_url:
        updatePayload.online_meeting_url !== undefined
          ? (updatePayload.online_meeting_url as string | null)
          : existingEvent.online_meeting_url,
      start_at:
        updatePayload.start_at !== undefined
          ? (updatePayload.start_at as string)
          : existingEvent.start_at,
      end_at:
        updatePayload.end_at !== undefined
          ? (updatePayload.end_at as string)
          : existingEvent.end_at,
      registration_type:
        updatePayload.registration_type !== undefined
          ? (updatePayload.registration_type as Event["registration_type"])
          : existingEvent.registration_type,
      registration_url:
        updatePayload.registration_url !== undefined
          ? (updatePayload.registration_url as string | null)
          : existingEvent.registration_url,
      capacity:
        updatePayload.capacity !== undefined
          ? (updatePayload.capacity as number | null)
          : existingEvent.capacity,
      status:
        updatePayload.status !== undefined
          ? (updatePayload.status as Event["status"])
          : existingEvent.status,
      image_path:
        updatePayload.image_path !== undefined
          ? (updatePayload.image_path as string | null)
          : existingEvent.image_path,
    };

    const mergedValidation = validateCreateEventInput(mergedPostUpdate);
    if (!mergedValidation.isValid) {
      return {
        data: null,
        error: {
          message:
            mergedValidation.errorMessage || "Event update validation failed.",
          code: "VALIDATION_ERROR",
          fieldErrors: mergedValidation.fieldErrors,
        },
      };
    }

    const { data, error } = await supabase
      .from("events")
      .update(updatePayload)
      .eq("id", id.trim())
      .select()
      .maybeSingle();

    if (error) {
      return {
        data: null,
        error: {
          message:
            error.code === "42501"
              ? "Permission denied. You do not have permission to modify this event."
              : error.message || "Failed to update event.",
          code: error.code === "42501" ? "FORBIDDEN" : error.code,
        },
      };
    }

    // Explicitly detect zero-row update: event does not exist or caller is unauthorized under RLS USING clause
    if (!data) {
      return {
        data: null,
        error: {
          message:
            "Event not found or you do not have permission to modify it.",
          code: "NOT_FOUND_OR_FORBIDDEN",
        },
      };
    }

    // Clean up replaced poster file only if no other event still references it
    if (
      input.image_path !== undefined &&
      previousImagePath &&
      previousImagePath !== (updatePayload.image_path ?? null)
    ) {
      await deletePosterIfUnreferenced(supabase, previousImagePath);
    }

    return {
      data: enrichEventWithImageUrl(data as Event),
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while updating the event.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Deletes an event by UUID.
 *
 * Enforces ownership and active organizer/admin status via Supabase RLS policies.
 * Accurately distinguishes successful deletions from zero-row affected attempts.
 */
export async function deleteEvent(
  id: string
): Promise<EventOperationResult<boolean>> {
  if (!isValidUuid(id)) {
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

    // Authenticate user
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return {
        data: null,
        error: {
          message: "You must be logged in to delete an event.",
          code: "UNAUTHORIZED",
        },
      };
    }

    const { isOrganizerOrAdmin, isAdmin } = await getUserRoleFlags(
      supabase,
      user.id
    );
    if (!isOrganizerOrAdmin) {
      return {
        data: null,
        error: {
          message:
            "Permission denied. Only approved organizers or administrators can delete events.",
          code: "FORBIDDEN",
        },
      };
    }

    // Query event first to verify ownership and retrieve image_path for storage cleanup
    const { data: eventToDelete, error: fetchError } = await supabase
      .from("events")
      .select("organizer_id, image_path")
      .eq("id", id.trim())
      .maybeSingle();

    if (fetchError) {
      return {
        data: null,
        error: {
          message: fetchError.message || "Failed to verify event for deletion.",
          code: fetchError.code,
        },
      };
    }

    if (!eventToDelete) {
      return {
        data: null,
        error: {
          message:
            "Event not found or you do not have permission to delete it.",
          code: "NOT_FOUND_OR_FORBIDDEN",
        },
      };
    }

    if (eventToDelete.organizer_id !== user.id && !isAdmin) {
      return {
        data: null,
        error: {
          message:
            "Permission denied. You can only delete events that you created.",
          code: "FORBIDDEN",
        },
      };
    }

    const { error, count } = await supabase
      .from("events")
      .delete({ count: "exact" })
      .eq("id", id.trim());

    if (error) {
      return {
        data: null,
        error: {
          message:
            error.code === "42501"
              ? "Permission denied. You do not have permission to delete this event."
              : error.message || "Failed to delete event.",
          code: error.code === "42501" ? "FORBIDDEN" : error.code,
        },
      };
    }

    // Accurately detect zero rows affected (event does not exist or caller unauthorized under RLS)
    if (!count || count === 0) {
      return {
        data: null,
        error: {
          message:
            "Event not found or you do not have permission to delete it.",
          code: "NOT_FOUND_OR_FORBIDDEN",
        },
      };
    }

    // If deletion succeeded and event had a poster, clean it up if unreferenced
    if (eventToDelete?.image_path) {
      await deletePosterIfUnreferenced(supabase, eventToDelete.image_path);
    }

    return {
      data: true,
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while deleting the event.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}
