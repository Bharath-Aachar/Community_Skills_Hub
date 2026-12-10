import type { Event } from "@/types/event";

/**
 * Supported registration lifecycle statuses matching public.event_registrations.
 */
export type RegistrationStatus = "registered" | "waitlisted" | "cancelled";

export interface EventRegistration {
  id: string;
  event_id: string;
  participant_id: string;
  status: RegistrationStatus;
  registered_at: string;
  waitlisted_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Registration enriched with basic participant profile attribution
 * for authorized organizer/admin roster queries.
 */
export interface EventRegistrationWithParticipant extends EventRegistration {
  participant: {
    id: string;
    full_name: string;
  } | null;
}

/**
 * Registration enriched with its associated event details
 * for a participant's personal registrations view.
 */
export interface EventRegistrationWithEvent extends EventRegistration {
  event: Event | null;
}

/**
 * Aggregate seat & waitlist counts for an event (no PII).
 */
export interface EventRegistrationCounts {
  event_id: string;
  registered_count: number;
  waitlisted_count: number;
}

export interface GetMyRegistrationsOptions {
  status?: RegistrationStatus;
  limit?: number;
  offset?: number;
}

export interface GetEventRegistrationsOptions {
  status?: RegistrationStatus;
  limit?: number;
  offset?: number;
}

export interface RegistrationOperationResult<T> {
  data: T | null;
  error: {
    message: string;
    code?: string;
  } | null;
}
