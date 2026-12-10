"use server";

import { revalidatePath } from "next/cache";
import { markEventAttendance } from "@/lib/attendance";
import {
  createEventAnnouncement,
  deleteEventAnnouncement,
  updateEventAnnouncement,
} from "@/lib/announcements";
import type {
  AttendanceOperationResult,
  AttendanceStatus,
  EventAttendance,
} from "@/types/attendance";
import type {
  AnnouncementOperationResult,
  EventAnnouncement,
} from "@/types/announcement";

/**
 * Server Action allowing the event organizer or an admin to mark
 * a registered participant as 'present' or 'absent'.
 */
export async function markAttendanceAction(
  eventId: string,
  registrationId: string,
  status: AttendanceStatus
): Promise<AttendanceOperationResult<EventAttendance>> {
  const result = await markEventAttendance(eventId, registrationId, status);

  if (result.data) {
    revalidatePath(`/admin/events/${eventId}/registrations`);
    revalidatePath("/admin/dashboard");
  }

  return result;
}

/**
 * Server Action allowing the event organizer or an admin to publish an announcement
 * for an event they are authorized to manage.
 */
export async function createAnnouncementAction(
  eventId: string,
  title: string,
  message: string
): Promise<AnnouncementOperationResult<EventAnnouncement>> {
  const result = await createEventAnnouncement({
    event_id: eventId,
    title,
    message,
  });

  if (result.data) {
    revalidatePath(`/admin/events/${eventId}/registrations`);
    revalidatePath("/admin/dashboard");
    revalidatePath("/explore");
  }

  return result;
}

/**
 * Server Action allowing the event organizer or an admin to update an existing announcement.
 */
export async function updateAnnouncementAction(
  announcementId: string,
  eventId: string,
  title: string,
  message: string
): Promise<AnnouncementOperationResult<EventAnnouncement>> {
  const result = await updateEventAnnouncement(announcementId, eventId, {
    title,
    message,
  });

  if (result.data) {
    revalidatePath(`/admin/events/${eventId}/registrations`);
    revalidatePath("/admin/dashboard");
    revalidatePath("/explore");
  }

  return result;
}

/**
 * Server Action allowing the event organizer or an admin to delete an announcement.
 */
export async function deleteAnnouncementAction(
  announcementId: string,
  eventId: string
): Promise<AnnouncementOperationResult<boolean>> {
  const result = await deleteEventAnnouncement(announcementId, eventId);

  if (result.data) {
    revalidatePath(`/admin/events/${eventId}/registrations`);
    revalidatePath("/admin/dashboard");
    revalidatePath("/explore");
  }

  return result;
}
