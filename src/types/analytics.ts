import type { EventStatus, EventType, RegistrationType } from "@/types/event";

export interface OrganizerAnalyticsOverview {
  totalEvents: number;
  publishedEvents: number;
  draftEvents: number;
  completedEvents: number;
  cancelledEvents: number;
  totalConfirmedRegistrations: number;
  totalWaitlistedParticipants: number;
  totalPresent: number;
  totalAbsent: number;
  overallAttendanceRate: number | null;
}

export interface EventPerformanceMetric {
  eventId: string;
  title: string;
  category: string;
  status: EventStatus;
  eventType: EventType;
  registrationType: RegistrationType;
  startAt: string;
  endAt: string;
  capacity: number | null;
  confirmedRegistrations: number;
  waitlistedParticipants: number;
  presentCount: number;
  absentCount: number;
  unmarkedCount: number;
  attendanceRate: number | null;
}

export interface UpcomingEventMetric {
  eventId: string;
  title: string;
  category: string;
  status: EventStatus;
  eventType: EventType;
  startAt: string;
  endAt: string;
  capacity: number | null;
  confirmedRegistrations: number;
  waitlistedParticipants: number;
}

export interface OrganizerAnalyticsSummary {
  overview: OrganizerAnalyticsOverview;
  eventPerformance: EventPerformanceMetric[];
  upcomingEvents: UpcomingEventMetric[];
}
