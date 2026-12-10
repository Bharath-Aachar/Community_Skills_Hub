import type { Event } from "@/types/event";
import type { EventRegistrationCounts } from "@/types/registration";
import type { EventAttendanceSummary } from "@/types/attendance";
import type {
  EventPerformanceMetric,
  OrganizerAnalyticsOverview,
  OrganizerAnalyticsSummary,
  UpcomingEventMetric,
} from "@/types/analytics";

/**
 * Computes percentage rounded to at most 1 decimal place.
 * Returns null when denominator <= 0 to prevent division-by-zero errors.
 */
export function computeSafePercentage(
  numerator: number,
  denominator: number
): number | null {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) {
    return null;
  }

  const boundedNumerator = Math.max(0, numerator);
  const rawPercent = (boundedNumerator / denominator) * 100;
  return Math.min(100, Math.round(rawPercent * 10) / 10);
}

/**
 * Formats an optional percentage rate cleanly for UI display.
 */
export function formatRateLabel(rate: number | null): string {
  if (rate === null || !Number.isFinite(rate)) {
    return "—";
  }
  return Number.isInteger(rate) ? `${rate}%` : `${rate.toFixed(1)}%`;
}

/**
 * Computes organizer overview metrics, event-wise performance rows, and upcoming events
 * strictly from authorized database-backed event, registration, and attendance records.
 *
 * Accuracy guarantees:
 * - Excludes cancelled registrations from confirmed registration totals (counts use status = 'registered').
 * - Excludes waitlisted and cancelled registrations from attendance-rate denominators.
 * - Guards all division operations against zero denominators.
 */
export function computeOrganizerAnalytics(
  events: Event[],
  registrationCounts: Record<string, EventRegistrationCounts> = {},
  attendanceCounts: Record<string, EventAttendanceSummary> = {},
  referenceNowIso?: string
): OrganizerAnalyticsSummary {
  const referenceMs = referenceNowIso
    ? new Date(referenceNowIso).getTime()
    : Date.now();
  const safeReferenceMs = Number.isFinite(referenceMs) ? referenceMs : Date.now();

  let publishedEvents = 0;
  let draftEvents = 0;
  let completedEvents = 0;
  let cancelledEvents = 0;
  let totalConfirmedRegistrations = 0;
  let totalWaitlistedParticipants = 0;
  let totalPresent = 0;
  let totalAbsent = 0;

  const eventPerformance: EventPerformanceMetric[] = [];
  const upcomingEvents: UpcomingEventMetric[] = [];

  for (const event of events) {
    if (event.status === "published") publishedEvents += 1;
    else if (event.status === "draft") draftEvents += 1;
    else if (event.status === "completed") completedEvents += 1;
    else if (event.status === "cancelled") cancelledEvents += 1;

    const regEntry = registrationCounts[event.id];
    const attEntry = attendanceCounts[event.id];

    const confirmedRegistrations = Math.max(
      0,
      regEntry?.registered_count ?? attEntry?.total_registered ?? 0
    );
    const waitlistedParticipants = Math.max(0, regEntry?.waitlisted_count ?? 0);
    const presentCount = Math.max(0, attEntry?.present_count ?? 0);
    const absentCount = Math.max(0, attEntry?.absent_count ?? 0);
    const unmarkedCount = Math.max(
      0,
      confirmedRegistrations - presentCount - absentCount
    );

    const attendanceRate = computeSafePercentage(
      presentCount,
      confirmedRegistrations
    );

    totalConfirmedRegistrations += confirmedRegistrations;
    totalWaitlistedParticipants += waitlistedParticipants;
    totalPresent += presentCount;
    totalAbsent += absentCount;

    eventPerformance.push({
      eventId: event.id,
      title: event.title,
      category: event.category,
      status: event.status,
      eventType: event.event_type,
      registrationType: event.registration_type,
      startAt: event.start_at,
      endAt: event.end_at,
      capacity: event.capacity,
      confirmedRegistrations,
      waitlistedParticipants,
      presentCount,
      absentCount,
      unmarkedCount,
      attendanceRate,
    });

    const startMs = new Date(event.start_at).getTime();
    const isUpcomingStatus =
      event.status === "published" || event.status === "draft";
    if (isUpcomingStatus && Number.isFinite(startMs) && startMs >= safeReferenceMs) {
      upcomingEvents.push({
        eventId: event.id,
        title: event.title,
        category: event.category,
        status: event.status,
        eventType: event.event_type,
        startAt: event.start_at,
        endAt: event.end_at,
        capacity: event.capacity,
        confirmedRegistrations,
        waitlistedParticipants,
      });
    }
  }

  // Sort event performance by highest engagement first, then most recent start date
  eventPerformance.sort((a, b) => {
    if (b.confirmedRegistrations !== a.confirmedRegistrations) {
      return b.confirmedRegistrations - a.confirmedRegistrations;
    }
    if (b.presentCount !== a.presentCount) {
      return b.presentCount - a.presentCount;
    }
    return new Date(b.startAt).getTime() - new Date(a.startAt).getTime();
  });

  // Sort upcoming events soonest first
  upcomingEvents.sort(
    (a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime()
  );

  const overview: OrganizerAnalyticsOverview = {
    totalEvents: events.length,
    publishedEvents,
    draftEvents,
    completedEvents,
    cancelledEvents,
    totalConfirmedRegistrations,
    totalWaitlistedParticipants,
    totalPresent,
    totalAbsent,
    overallAttendanceRate: computeSafePercentage(
      totalPresent,
      totalConfirmedRegistrations
    ),
  };

  return {
    overview,
    eventPerformance,
    upcomingEvents,
  };
}
