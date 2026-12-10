import type { AttendanceStatus, EventAttendance, EventAttendanceSummary } from "@/types/attendance";
import type { EventRegistration, RegistrationStatus } from "@/types/registration";

export const VALID_ATTENDANCE_STATUSES: readonly AttendanceStatus[] = [
  "present",
  "absent",
];

export function isValidAttendanceStatus(
  status: unknown
): status is AttendanceStatus {
  return (
    typeof status === "string" &&
    VALID_ATTENDANCE_STATUSES.includes(status as AttendanceStatus)
  );
}

/**
 * Validates that a registration belongs to the expected event and has 'registered' status.
 * Waitlisted and cancelled registrations are excluded from attendance marking.
 */
export function validateRegistrationForAttendance(
  registration: Pick<EventRegistration, "event_id" | "status">,
  expectedEventId: string
): { eligible: boolean; message?: string; code?: string } {
  if (registration.event_id !== expectedEventId) {
    return {
      eligible: false,
      message: "Registration does not belong to the specified event.",
      code: "CROSS_EVENT_FORBIDDEN",
    };
  }

  if (registration.status !== "registered") {
    return {
      eligible: false,
      message:
        "Only confirmed ('registered') participants can be marked for attendance.",
      code: "INELIGIBLE_REGISTRATION_STATUS",
    };
  }

  return { eligible: true };
}

/**
 * Computes attendance summary metrics from roster registrations and attendance records.
 * Strictly excludes waitlisted and cancelled registrations from eligible totals.
 */
export function computeAttendanceSummary(
  eventId: string,
  registrations: Array<{ id: string; status: RegistrationStatus }>,
  attendanceByRegistrationId: Record<string, EventAttendance>
): EventAttendanceSummary {
  const eligible = registrations.filter((r) => r.status === "registered");
  let presentCount = 0;
  let absentCount = 0;

  for (const reg of eligible) {
    const record = attendanceByRegistrationId[reg.id];
    if (record?.status === "present") {
      presentCount += 1;
    } else if (record?.status === "absent") {
      absentCount += 1;
    }
  }

  const totalRegistered = eligible.length;
  const unmarkedCount = Math.max(0, totalRegistered - presentCount - absentCount);

  return {
    event_id: eventId,
    total_registered: totalRegistered,
    present_count: presentCount,
    absent_count: absentCount,
    unmarked_count: unmarkedCount,
  };
}
