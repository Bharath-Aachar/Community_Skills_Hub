"use server";

import { revalidatePath } from "next/cache";
import { deleteEvent, updateEvent } from "@/lib/events";
import { Event, EventOperationResult, EventStatus } from "@/types/event";

/**
 * Server Action for transitioning an event's lifecycle status
 * (e.g. draft -> published, published -> draft/cancelled/completed).
 * Enforces authentication, organizer/admin ownership, and valid transitions server-side.
 */
export async function updateEventStatusAction(
  id: string,
  nextStatus: EventStatus
): Promise<EventOperationResult<Event>> {
  const result = await updateEvent(id, { status: nextStatus });

  if (result.data) {
    revalidatePath("/admin/dashboard");
    revalidatePath("/admin/oversight");
    revalidatePath("/explore");
    revalidatePath("/participant/tracked");
    revalidatePath(`/admin/events/${id}/edit`);
  }

  return result;
}

/**
 * Server Action for permanently deleting an event and cleaning up its unreferenced poster.
 * Enforces authentication, organizer/admin ownership, and RLS server-side.
 */
export async function deleteEventAction(
  id: string
): Promise<EventOperationResult<boolean>> {
  const result = await deleteEvent(id);

  if (result.data) {
    revalidatePath("/admin/dashboard");
    revalidatePath("/admin/oversight");
    revalidatePath("/explore");
    revalidatePath("/participant/tracked");
    revalidatePath(`/admin/events/${id}/edit`);
  }

  return result;
}
