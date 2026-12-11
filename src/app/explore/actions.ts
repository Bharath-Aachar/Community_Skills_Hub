"use server";

import { revalidatePath } from "next/cache";
import {
  cancelEventRegistration,
  registerForEvent,
} from "@/lib/registrations";
import { getMyEventAnnouncements } from "@/lib/announcements";
import type {
  EventRegistration,
  RegistrationOperationResult,
} from "@/types/registration";
import type {
  AnnouncementOperationResult,
  EventAnnouncement,
} from "@/types/announcement";

/**
 * Server Action allowing an authenticated participant to register for
 * an internal, published community event.
 */
export async function registerForEventAction(
  eventId: string
): Promise<RegistrationOperationResult<EventRegistration>> {
  const result = await registerForEvent(eventId);

  if (result.data) {
    revalidatePath("/explore");
    revalidatePath("/participant/dashboard");
    revalidatePath("/participant/my-registrations");
    revalidatePath("/participant/tracked");
    revalidatePath("/admin/dashboard");
  }

  return result;
}

/**
 * Server Action allowing an authenticated participant to cancel
 * their own registration (and atomically promote waitlisted participants).
 */
export async function cancelEventRegistrationAction(
  eventId: string
): Promise<RegistrationOperationResult<EventRegistration>> {
  const result = await cancelEventRegistration(eventId);

  if (result.data) {
    revalidatePath("/explore");
    revalidatePath("/participant/dashboard");
    revalidatePath("/participant/my-registrations");
    revalidatePath("/participant/tracked");
    revalidatePath("/admin/dashboard");
  }

  return result;
}

/**
 * Server Action allowing an authenticated, confirmed-registered participant
 * to fetch announcements for a single event (e.g. immediately after joining).
 */
export async function getMyEventAnnouncementsAction(
  eventId: string
): Promise<AnnouncementOperationResult<EventAnnouncement[]>> {
  const result = await getMyEventAnnouncements([eventId]);

  if (result.error) {
    return { data: null, error: result.error };
  }

  return {
    data: result.data?.[eventId] ?? [],
    error: null,
  };
}
