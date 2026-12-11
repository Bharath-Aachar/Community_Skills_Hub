"use server";

import { revalidatePath } from "next/cache";
import {
  markAllNotificationsRead,
  markNotificationRead,
  trackEvent,
  untrackEvent,
  updateTrackedEventNote,
} from "@/lib/tracker";
import type {
  AppNotification,
  TrackedEventRecord,
  TrackerOperationResult,
} from "@/types/tracker";

export async function trackEventAction(
  eventId: string,
  personalNote?: string | null
): Promise<TrackerOperationResult<TrackedEventRecord>> {
  const result = await trackEvent(eventId, personalNote);
  if (result.data) {
    revalidatePath("/participant/tracked");
    revalidatePath("/explore");
    revalidatePath("/participant/dashboard");
    revalidatePath("/participant/my-registrations");
  }
  return result;
}

export async function untrackEventAction(
  eventId: string
): Promise<TrackerOperationResult<boolean>> {
  const result = await untrackEvent(eventId);
  if (result.data) {
    revalidatePath("/participant/tracked");
    revalidatePath("/explore");
    revalidatePath("/participant/dashboard");
    revalidatePath("/participant/my-registrations");
  }
  return result;
}

export async function updateTrackedNoteAction(
  eventId: string,
  personalNote: string | null
): Promise<TrackerOperationResult<TrackedEventRecord>> {
  const result = await updateTrackedEventNote(eventId, personalNote);
  if (result.data) {
    revalidatePath("/participant/tracked");
  }
  return result;
}

export async function markNotificationReadAction(
  notificationId: string
): Promise<TrackerOperationResult<AppNotification>> {
  const result = await markNotificationRead(notificationId);
  if (result.data) {
    revalidatePath("/participant/tracked");
    revalidatePath("/participant/dashboard");
  }
  return result;
}

export async function markAllNotificationsReadAction(): Promise<
  TrackerOperationResult<boolean>
> {
  const result = await markAllNotificationsRead();
  if (result.data) {
    revalidatePath("/participant/tracked");
    revalidatePath("/participant/dashboard");
  }
  return result;
}
