"use server";

import { revalidatePath } from "next/cache";
import {
  checkDuplicateEventSubmission,
  submitParticipantEvent,
} from "@/lib/event-import";
import type {
  DuplicateCheckResult,
  EventImportOperationResult,
  EventSubmissionRecord,
  SubmitParticipantEventInput,
} from "@/types/event-import";

export async function checkSubmissionDuplicateAction(params: {
  sourceUrl: string;
  title?: string | null;
  startAt?: string | null;
  registrationUrl?: string | null;
}): Promise<EventImportOperationResult<DuplicateCheckResult>> {
  return checkDuplicateEventSubmission(params);
}

export async function submitEventForApprovalAction(
  input: SubmitParticipantEventInput
): Promise<EventImportOperationResult<EventSubmissionRecord>> {
  const result = await submitParticipantEvent(input);

  if (result.data) {
    revalidatePath("/participant/submit-event");
    revalidatePath("/participant/dashboard");
    revalidatePath("/admin/oversight");
  }

  return result;
}
