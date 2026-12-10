"use server";

import { revalidatePath } from "next/cache";
import { updateUserRolesAsAdmin } from "@/lib/admin";
import type {
  AdminOperationResult,
  AdminUserRecord,
  CommunityRole,
} from "@/types/admin";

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
