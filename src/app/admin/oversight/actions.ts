"use server";

import { revalidatePath } from "next/cache";
import { updateUserRolesAsAdmin } from "@/lib/admin";
import { moderateEventSubmissionAsAdmin } from "@/lib/event-import";
import type {
  AdminOperationResult,
  AdminUserRecord,
  CommunityRole,
} from "@/types/admin";
import type {
  EventImportOperationResult,
  EventSubmissionRecord,
} from "@/types/event-import";

/**
 * Server Action allowing a verified administrator to update a user's roles.
 * Enforces server-side authentication, admin verification, role allowlist,
 * anti-self-demotion, and last-admin protection.
 */
export async function updateUserRolesAction(
  targetUserId: string,
  newRoles: CommunityRole[]
): Promise<AdminOperationResult<AdminUserRecord>> {
  const result = await updateUserRolesAsAdmin(targetUserId, newRoles);

  if (result.data) {
    revalidatePath("/admin/oversight");
    revalidatePath("/admin/dashboard");
    revalidatePath("/explore");
  }

  return result;
}

/**
 * Server Action allowing an administrator to approve (publishing to public.events)
 * or reject a participant-submitted external event.
 */
export async function moderateEventSubmissionAction(params: {
  submissionId: string;
  decision: "approved" | "rejected";
  moderationNotes?: string;
  publish?: boolean;
}): Promise<EventImportOperationResult<EventSubmissionRecord>> {
  const result = await moderateEventSubmissionAsAdmin(params);

  if (result.data) {
    revalidatePath("/admin/oversight");
    revalidatePath("/admin/dashboard");
    revalidatePath("/explore");
    revalidatePath("/participant/submit-event");
  }

  return result;
}
