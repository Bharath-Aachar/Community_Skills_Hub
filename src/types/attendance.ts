/**
 * Supported attendance statuses matching public.event_attendance.
 */
export type AttendanceStatus = "present" | "absent";

export interface EventAttendance {
  id: string;
  event_id: string;
  registration_id: string;
  participant_id: string;
  status: AttendanceStatus;
  marked_by: string | null;
  marked_at: string;
  created_at: string;
  updated_at: string;
}

/**
 * Aggregated attendance summary for a single event.
 * Excludes waitlisted and cancelled registrations from eligible totals.
 */
export interface EventAttendanceSummary {
  event_id: string;
  total_registered: number;
  present_count: number;
  absent_count: number;
  unmarked_count: number;
}

export interface AttendanceOperationResult<T> {
  data: T | null;
  error: {
    message: string;
    code?: string;
  } | null;
}
