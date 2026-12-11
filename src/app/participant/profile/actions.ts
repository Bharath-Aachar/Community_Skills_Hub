"use server";

import { revalidatePath } from "next/cache";
import { updateMyProfileName } from "@/lib/profile";
import type {
  ParticipantProfile,
  ProfileOperationResult,
} from "@/types/profile";

/**
 * Server Action enabling an authenticated participant to update their own profile name.
 */
export async function updateParticipantProfileAction(
  fullName: string
): Promise<ProfileOperationResult<ParticipantProfile>> {
  const result = await updateMyProfileName(fullName);

  if (result.data) {
    revalidatePath("/participant/profile");
    revalidatePath("/participant/dashboard");
    revalidatePath("/participant/my-registrations");
    revalidatePath("/explore");
    revalidatePath("/");
  }

  return result;
}
