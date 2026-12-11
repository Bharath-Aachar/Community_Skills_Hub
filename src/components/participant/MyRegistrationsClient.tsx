"use client";

import { useState, useMemo, useEffect, type KeyboardEvent as ReactKeyboardEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Laptop,
  Loader2,
  MapPin,
  Megaphone,
  Ticket,
  UserCheck,
  Users,
  X,
  XCircle,
} from "lucide-react";
import type { Event } from "@/types/event";
import type { EventAnnouncement } from "@/types/announcement";
import type { EventAttendance } from "@/types/attendance";
import type {
  EventRegistration,
  EventRegistrationCounts,
  EventRegistrationWithEvent,
  RegistrationStatus,
} from "@/types/registration";
import { cancelEventRegistrationAction } from "@/app/explore/actions";
import { getEventTimingState, TIMING_BADGE_STYLES } from "@/lib/events/timing";

type RegistrationFilterTab =
  | "all"
  | "registered"
  | "waitlisted"
  | "completed"
  | "cancelled";

interface MyRegistrationsClientProps {
  initialRegistrations: EventRegistrationWithEvent[];
  initialCounts: Record<string, EventRegistrationCounts>;
  announcementsByEvent: Record<string, EventAnnouncement[]>;
  attendanceByRegistrationId: Record<string, EventAttendance>;
  attendanceAvailable: boolean;
  nowMs: number;
  fetchError?: string | null;
}

interface FeedbackBanner {
  type: "success" | "error";
  title: string;
  message: string;
}

function formatSchedule(startIso: string, endIso: string) {
  try {
    const start = new Date(startIso);
    const end = new Date(endIso);

    const dateStr = new Intl.DateTimeFormat("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(start);

    const timeFmt = new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });

    return {
      dateStr,
      timeStr: `${timeFmt.format(start)} – ${timeFmt.format(end)}`,
    };
  } catch {
    return {
      dateStr: startIso.slice(0, 10),
      timeStr: `${startIso.slice(11, 16)} – ${endIso.slice(11, 16)}`,
    };
  }
}

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function getVenueLabel(event: Event): string {
  if (event.event_type === "online") {
    return "Online Session";
  }
  if (event.event_type === "offline") {
    return event.location || "In-Person Venue";
  }
  return event.location ? `Hybrid • ${event.location}` : "Hybrid Event";
}

function isCompletedRegistration(
  reg: EventRegistrationWithEvent,
  attendanceByRegId: Record<string, EventAttendance>,
  nowMs: number
): boolean {
  if (reg.status !== "registered") return false;
  if (reg.event) {
    if (reg.event.status === "cancelled") return false;
    if (reg.event.status === "completed") return true;
    return (
      reg.event.status === "published" &&
      getEventTimingState(reg.event.start_at, reg.event.end_at, nowMs) === "past"
    );
  }
  // Fallback if an archived/completed event row could not be loaded
  return Boolean(attendanceByRegId[reg.id]);
}

function isActiveWaitlistedRegistration(
  reg: EventRegistrationWithEvent,
  nowMs: number
): boolean {
  if (reg.status !== "waitlisted") return false;
  if (!reg.event) return true;
  if (reg.event.status !== "published") return false;
  return (
    getEventTimingState(reg.event.start_at, reg.event.end_at, nowMs) !== "past"
  );
}

function isCancelledRegistrationOrEvent(
  reg: EventRegistrationWithEvent
): boolean {
  return reg.status === "cancelled" || reg.event?.status === "cancelled";
}

function isUpcomingRegistration(
  reg: EventRegistrationWithEvent,
  nowMs: number
): boolean {
  if (reg.status !== "registered" || !reg.event) return false;
  if (reg.event.status !== "published") return false;
  return (
    getEventTimingState(reg.event.start_at, reg.event.end_at, nowMs) !== "past"
  );
}

function canCancelRegistration(
  reg: EventRegistrationWithEvent,
  nowMs: number
): boolean {
  if (reg.status !== "registered" && reg.status !== "waitlisted") {
    return false;
  }
  if (!reg.event || reg.event.status !== "published") {
    return false;
  }
  return (
    getEventTimingState(reg.event.start_at, reg.event.end_at, nowMs) !== "past"
  );
}

function renderRegistrationStatusBadge(status: RegistrationStatus) {
  if (status === "registered") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
        <span>Registered</span>
      </span>
    );
  }
  if (status === "waitlisted") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
        <Clock className="w-3.5 h-3.5 text-amber-600" />
        <span>Waitlisted</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
      <XCircle className="w-3.5 h-3.5 text-rose-500" />
      <span>Cancelled</span>
    </span>
  );
}

function renderAttendanceBadge(
  reg: EventRegistrationWithEvent,
  attendance: EventAttendance | undefined,
  attendanceAvailable: boolean,
  nowMs: number
) {
  if (attendance?.status === "present") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
        <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
        <span>Present</span>
      </span>
    );
  }
  if (attendance?.status === "absent") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
        <XCircle className="w-3.5 h-3.5 text-rose-600" />
        <span>Absent</span>
      </span>
    );
  }
  if (
    attendanceAvailable &&
    reg.status === "registered" &&
    reg.event &&
    getEventTimingState(reg.event.start_at, reg.event.end_at, nowMs) !==
      "upcoming"
  ) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#FAF8FE] text-[#64607D] border border-purple-100">
        <span>Attendance Not Marked</span>
      </span>
    );
  }
  return null;
}

const FILTER_TABS: Array<{ id: RegistrationFilterTab; label: string }> = [
  { id: "all", label: "All" },
  { id: "registered", label: "Registered" },
  { id: "waitlisted", label: "Waitlisted" },
  { id: "completed", label: "Completed" },
  { id: "cancelled", label: "Cancelled" },
];

export default function MyRegistrationsClient({
  initialRegistrations,
  initialCounts,
  announcementsByEvent,
  attendanceByRegistrationId,
  attendanceAvailable,
  nowMs,
  fetchError = null,
}: MyRegistrationsClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<RegistrationFilterTab>("all");
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [confirmTarget, setConfirmTarget] =
    useState<EventRegistrationWithEvent | null>(null);
  const [busyEventId, setBusyEventId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);

  // Store client overrides keyed to the latest SSR snapshot so router.refresh() replaces stale local state cleanly
  const [localRegUpdates, setLocalRegUpdates] = useState<{
    base: EventRegistrationWithEvent[];
    overrides: Record<string, EventRegistration>;
  }>({ base: initialRegistrations, overrides: {} });

  const [localCountUpdates, setLocalCountUpdates] = useState<{
    base: Record<string, EventRegistrationCounts>;
    overrides: Record<string, EventRegistrationCounts>;
  }>({ base: initialCounts, overrides: {} });

  const [localAnnouncementUpdates, setLocalAnnouncementUpdates] = useState<{
    base: Record<string, EventAnnouncement[]>;
    overrides: Record<string, EventAnnouncement[]>;
  }>({ base: announcementsByEvent, overrides: {} });

  const registrations = useMemo(() => {
    const activeOverrides =
      localRegUpdates.base === initialRegistrations
        ? localRegUpdates.overrides
        : {};
    if (Object.keys(activeOverrides).length === 0) {
      return initialRegistrations;
    }
    return initialRegistrations.map((item) => {
      const updated = activeOverrides[item.event_id];
      return updated ? { ...updated, event: item.event } : item;
    });
  }, [initialRegistrations, localRegUpdates]);

  const countsByEvent = useMemo(
    () =>
      localCountUpdates.base === initialCounts
        ? { ...initialCounts, ...localCountUpdates.overrides }
        : initialCounts,
    [initialCounts, localCountUpdates]
  );

  const effectiveAnnouncementsByEvent = useMemo(
    () =>
      localAnnouncementUpdates.base === announcementsByEvent
        ? { ...announcementsByEvent, ...localAnnouncementUpdates.overrides }
        : announcementsByEvent,
    [announcementsByEvent, localAnnouncementUpdates]
  );

  const stats = useMemo(() => {
    let totalRegistered = 0;
    let totalWaitlisted = 0;
    let totalUpcoming = 0;
    let totalCompleted = 0;
    let totalCancelled = 0;

    for (const reg of registrations) {
      if (isCancelledRegistrationOrEvent(reg)) {
        totalCancelled += 1;
        continue;
      }

      if (reg.status === "registered") {
        totalRegistered += 1;
        if (isUpcomingRegistration(reg, nowMs)) {
          totalUpcoming += 1;
        }
        if (
          isCompletedRegistration(reg, attendanceByRegistrationId, nowMs)
        ) {
          totalCompleted += 1;
        }
      } else if (isActiveWaitlistedRegistration(reg, nowMs)) {
        totalWaitlisted += 1;
      }
    }

    return {
      all: registrations.length,
      totalRegistered,
      totalWaitlisted,
      totalUpcoming,
      totalCompleted,
      totalCancelled,
    };
  }, [registrations, attendanceByRegistrationId, nowMs]);

  const filteredRegistrations = useMemo(() => {
    return registrations.filter((reg) => {
      switch (activeTab) {
        case "registered":
          return reg.status === "registered" && reg.event?.status !== "cancelled";
        case "waitlisted":
          return isActiveWaitlistedRegistration(reg, nowMs);
        case "completed":
          return isCompletedRegistration(
            reg,
            attendanceByRegistrationId,
            nowMs
          );
        case "cancelled":
          return isCancelledRegistrationOrEvent(reg);
        case "all":
        default:
          return true;
      }
    });
  }, [registrations, activeTab, attendanceByRegistrationId, nowMs]);

  const selectedRegistration = useMemo(
    () =>
      selectedEventId
        ? registrations.find(
            (r) => r.event && r.event.id === selectedEventId
          ) ?? null
        : null,
    [registrations, selectedEventId]
  );

  // Close open dialogs on Escape unless an async cancellation is in flight
  useEffect(() => {
    if (!confirmTarget && !selectedRegistration) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (confirmTarget) {
        if (!busyEventId) {
          setConfirmTarget(null);
        }
        return;
      }
      if (selectedRegistration) {
        setSelectedEventId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmTarget, selectedRegistration, busyEventId]);

  const handleTabKeyDown = (
    e: ReactKeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    let nextIndex: number | null = null;
    if (e.key === "ArrowRight") {
      nextIndex = (index + 1) % FILTER_TABS.length;
    } else if (e.key === "ArrowLeft") {
      nextIndex = (index - 1 + FILTER_TABS.length) % FILTER_TABS.length;
    } else if (e.key === "Home") {
      nextIndex = 0;
    } else if (e.key === "End") {
      nextIndex = FILTER_TABS.length - 1;
    }

    if (nextIndex !== null) {
      e.preventDefault();
      const targetTab = FILTER_TABS[nextIndex];
      setActiveTab(targetTab.id);
      const nextEl = document.getElementById(`reg-tab-${targetTab.id}`);
      nextEl?.focus();
    }
  };

  const handleConfirmCancellation = async () => {
    if (!confirmTarget || busyEventId) return;

    const targetEventId = confirmTarget.event_id;
    const targetTitle = confirmTarget.event?.title ?? "this event";
    const previousStatus = confirmTarget.status;

    setBusyEventId(targetEventId);
    setFeedback(null);

    try {
      const result = await cancelEventRegistrationAction(targetEventId);

      if (result.error) {
        if (result.error.code === "UNAUTHORIZED") {
          setConfirmTarget(null);
          router.push("/participant");
          return;
        }
        setConfirmTarget(null);
        setFeedback({
          type: "error",
          title: "Cancellation Failed",
          message: result.error.message,
        });
        return;
      }

      if (result.data) {
        const updatedReg = result.data;
        const currentCount = countsByEvent[targetEventId] ?? {
          event_id: targetEventId,
          registered_count: 0,
          waitlisted_count: 0,
        };
        const hasWaitlistToPromote =
          previousStatus === "registered" &&
          currentCount.waitlisted_count > 0;

        setLocalRegUpdates((prev) => ({
          base: initialRegistrations,
          overrides: {
            ...(prev.base === initialRegistrations ? prev.overrides : {}),
            [targetEventId]: updatedReg,
          },
        }));

        setLocalAnnouncementUpdates((prev) => ({
          base: announcementsByEvent,
          overrides: {
            ...(prev.base === announcementsByEvent ? prev.overrides : {}),
            [targetEventId]: [],
          },
        }));

        setLocalCountUpdates((prev) => ({
          base: initialCounts,
          overrides: {
            ...(prev.base === initialCounts ? prev.overrides : {}),
            [targetEventId]: {
              ...currentCount,
              registered_count:
                previousStatus === "registered" && !hasWaitlistToPromote
                  ? Math.max(0, currentCount.registered_count - 1)
                  : currentCount.registered_count,
              waitlisted_count:
                previousStatus === "waitlisted" || hasWaitlistToPromote
                  ? Math.max(0, currentCount.waitlisted_count - 1)
                  : currentCount.waitlisted_count,
            },
          },
        }));

        setConfirmTarget(null);
        setFeedback({
          type: "success",
          title:
            previousStatus === "waitlisted"
              ? "Waitlist Entry Removed"
              : "Registration Cancelled",
          message:
            previousStatus === "waitlisted"
              ? `You have left the waitlist for "${targetTitle}".`
              : hasWaitlistToPromote
              ? `Your registration for "${targetTitle}" was cancelled, and the next waitlisted participant has been promoted.`
              : `Your registration for "${targetTitle}" has been cancelled.`,
        });

        router.refresh();
      }
    } catch (err) {
      setConfirmTarget(null);
      setFeedback({
        type: "error",
        title: "Cancellation Failed",
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while cancelling your registration.",
      });
    } finally {
      setBusyEventId(null);
    }
  };

  const tabCountFor = (tabId: RegistrationFilterTab): number => {
    switch (tabId) {
      case "all":
        return stats.all;
      case "registered":
        return stats.totalRegistered;
      case "waitlisted":
        return stats.totalWaitlisted;
      case "completed":
        return stats.totalCompleted;
      case "cancelled":
        return stats.totalCancelled;
    }
  };

  const overviewCards = [
    {
      label: "Total Registered",
      value: String(stats.totalRegistered),
      hint: "Confirmed spots (excludes cancelled)",
      icon: <Ticket className="w-5 h-5 text-[#7543DF]" />,
      iconBg: "bg-[#F4F0FF]",
      valueColor: "text-[#242136]",
    },
    {
      label: "Waitlisted",
      value: String(stats.totalWaitlisted),
      hint: "Awaiting open spots",
      icon: <Clock className="w-5 h-5 text-amber-600" />,
      iconBg: "bg-amber-50",
      valueColor: "text-amber-700",
    },
    {
      label: "Upcoming Events",
      value: String(stats.totalUpcoming),
      hint: "Confirmed upcoming & live",
      icon: <CalendarCheck className="w-5 h-5 text-emerald-600" />,
      iconBg: "bg-emerald-50",
      valueColor: "text-emerald-700",
    },
    {
      label: "Completed Events",
      value: String(stats.totalCompleted),
      hint: "Finished registered sessions",
      icon: <CheckCircle2 className="w-5 h-5 text-[#302063]" />,
      iconBg: "bg-purple-100/70",
      valueColor: "text-[#302063]",
    },
  ];

  const renderEmptyStateForTab = () => {
    const emptyCopy: Record<
      RegistrationFilterTab,
      { title: string; body: string; showExploreCta: boolean }
    > = {
      all: {
        title: "No event registrations yet",
        body: "Browse upcoming workshops, hackathons, and community sessions on Explore Events to reserve your first spot.",
        showExploreCta: true,
      },
      registered: {
        title: "No active registrations",
        body: "You don't have any confirmed registrations right now. Explore published events to join a session.",
        showExploreCta: true,
      },
      waitlisted: {
        title: "No waitlisted events",
        body: "You have no active waitlist entries. When an event reaches capacity, joining puts you in line for automatic promotion.",
        showExploreCta: true,
      },
      completed: {
        title: "No completed events yet",
        body: "Completed events you registered for will appear here once their scheduled time finishes or the organizer marks the event complete.",
        showExploreCta: false,
      },
      cancelled: {
        title: "No cancelled registrations",
        body: "You haven't cancelled any event registrations. Cancelled bookings remain separate from your active seats.",
        showExploreCta: false,
      },
    };

    const current = emptyCopy[activeTab];

    return (
      <div className="bg-white rounded-3xl border border-purple-100 p-8 sm:p-12 text-center shadow-xs">
        <div className="max-w-md mx-auto space-y-3.5">
          <div className="w-14 h-14 rounded-2xl bg-[#F4F0FF] text-[#7543DF] mx-auto flex items-center justify-center">
            <Ticket className="w-7 h-7" />
          </div>
          <h2 className="text-lg sm:text-xl font-black text-[#242136]">
            {current.title}
          </h2>
          <p className="text-xs sm:text-sm text-[#64607D] leading-relaxed">
            {current.body}
          </p>
          {current.showExploreCta && (
            <div className="pt-2">
              <Link
                href="/explore"
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full text-xs sm:text-sm font-bold text-white bg-[#7543DF] hover:bg-[#6332C9] transition-all shadow-sm shadow-[#7543DF]/20 active:scale-95"
              >
                <span>Explore Events</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <main className="flex-1 bg-[#FAF8FE] text-[#242136] py-8 sm:py-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        {/* Header Hero */}
        <section className="relative rounded-3xl overflow-hidden bg-gradient-to-br from-[#302063] via-[#3C2278] to-[#5C33BF] text-white p-6 sm:p-9 shadow-xl shadow-purple-950/15 border border-purple-800/40">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2.5 max-w-2xl">
              <Link
                href="/participant/dashboard"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-purple-200 hover:text-white transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Dashboard</span>
              </Link>

              <h1 className="text-2xl sm:text-3xl md:text-4xl font-black tracking-tight">
                My Registrations
              </h1>

              <p className="text-xs sm:text-sm text-purple-100/90 leading-relaxed">
                Track every workshop and session you have joined, monitor
                waitlist promotions, check attendance status, and manage your
                upcoming seats.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link
                href="/explore"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs sm:text-sm font-bold text-[#302063] bg-white hover:bg-purple-50 transition-all shadow-md active:scale-95"
              >
                <span>Explore More Events</span>
                <ArrowRight className="w-4 h-4 text-[#7543DF]" />
              </Link>
            </div>
          </div>
        </section>

        {/* Feedback Banner */}
        {feedback && (
          <div
            role="status"
            aria-live="polite"
            className={`rounded-2xl p-4 sm:p-5 border flex items-start justify-between gap-4 shadow-xs ${
              feedback.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                : "bg-red-50 border-red-200 text-red-900"
            }`}
          >
            <div className="flex items-start gap-3">
              {feedback.type === "success" ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              )}
              <div>
                <p className="text-sm font-bold">{feedback.title}</p>
                <p className="text-xs mt-0.5 opacity-90">{feedback.message}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              aria-label="Dismiss notification"
              className="p-1 rounded-full hover:bg-black/5 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {fetchError ? (
          <div
            role="alert"
            className="bg-white rounded-3xl border border-red-200 p-8 sm:p-10 text-center shadow-xs space-y-3"
          >
            <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 mx-auto flex items-center justify-center">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-bold text-[#242136]">
              Unable to load your registrations
            </h2>
            <p className="text-xs sm:text-sm text-[#64607D] max-w-md mx-auto">
              {fetchError}
            </p>
          </div>
        ) : (
          <>
            {/* 1. Registration Overview */}
            <section
              aria-label="Registration overview"
              className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5"
            >
              {overviewCards.map((card) => (
                <div
                  key={card.label}
                  className="bg-white rounded-3xl border border-purple-100/90 p-5 sm:p-6 shadow-xs flex flex-col justify-between"
                >
                  <div
                    className={`w-10 h-10 rounded-2xl flex items-center justify-center mb-3 ${card.iconBg}`}
                  >
                    {card.icon}
                  </div>
                  <div>
                    <p
                      className={`text-2xl sm:text-3xl font-black tracking-tight ${card.valueColor}`}
                    >
                      {card.value}
                    </p>
                    <h2 className="text-xs sm:text-sm font-bold text-[#242136] mt-1">
                      {card.label}
                    </h2>
                    <p className="text-[11px] text-[#64607D] mt-0.5">
                      {card.hint}
                    </p>
                  </div>
                </div>
              ))}
            </section>

            {/* 2. Filter Tabs */}
            <section aria-label="Registration filters" className="space-y-5">
              <div className="bg-white rounded-2xl border border-purple-100 p-2 shadow-xs overflow-x-auto">
                <div
                  role="tablist"
                  aria-label="Filter registrations by category"
                  className="flex items-center gap-1.5 min-w-max"
                >
                  {FILTER_TABS.map((tab, index) => {
                    const isSelected = activeTab === tab.id;
                    const count = tabCountFor(tab.id);
                    return (
                      <button
                        key={tab.id}
                        id={`reg-tab-${tab.id}`}
                        role="tab"
                        type="button"
                        aria-selected={isSelected}
                        aria-controls="registrations-tabpanel"
                        tabIndex={isSelected ? 0 : -1}
                        onClick={() => setActiveTab(tab.id)}
                        onKeyDown={(e) => handleTabKeyDown(e, index)}
                        className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7543DF] ${
                          isSelected
                            ? "bg-[#7543DF] text-white shadow-sm shadow-[#7543DF]/25"
                            : "text-[#64607D] hover:bg-[#FAF8FE] hover:text-[#242136]"
                        }`}
                      >
                        <span>{tab.label}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            isSelected
                              ? "bg-white/20 text-white"
                              : "bg-[#F4F0FF] text-[#7543DF]"
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3. Registration Cards List */}
              <div
                id="registrations-tabpanel"
                role="tabpanel"
                aria-labelledby={`reg-tab-${activeTab}`}
              >
                {filteredRegistrations.length === 0 ? (
                  renderEmptyStateForTab()
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {filteredRegistrations.map((reg) => {
                      const ev = reg.event;
                      const attendance = attendanceByRegistrationId[reg.id];
                      const counts = countsByEvent[reg.event_id];
                      const isBusy = busyEventId === reg.event_id;
                      const isCancellable = canCancelRegistration(reg, nowMs);
                      const timing = ev
                        ? getEventTimingState(ev.start_at, ev.end_at, nowMs)
                        : null;
                      const timingMeta = timing
                        ? TIMING_BADGE_STYLES[timing]
                        : null;
                      const schedule = ev
                        ? formatSchedule(ev.start_at, ev.end_at)
                        : null;

                      const statusTimestampLabel =
                        reg.status === "cancelled" && reg.cancelled_at
                          ? `Cancelled ${formatDateTime(reg.cancelled_at)}`
                          : reg.status === "waitlisted" && reg.waitlisted_at
                          ? `Waitlisted ${formatDateTime(reg.waitlisted_at)}`
                          : `Registered ${formatDateTime(reg.registered_at)}`;

                      return (
                        <article
                          key={reg.id}
                          className="bg-white rounded-3xl border border-purple-100/90 shadow-xs hover:shadow-md hover:border-[#7543DF]/35 transition-all overflow-hidden flex flex-col"
                        >
                          {/* Event Poster */}
                          <div className="relative w-full aspect-[16/7] bg-gradient-to-tr from-[#302063] via-[#4F2C99] to-[#7543DF] overflow-hidden">
                            {ev?.image_url ? (
                              <Image
                                src={ev.image_url}
                                alt={ev.title}
                                fill
                                unoptimized
                                className="object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex flex-col items-center justify-center text-white/80 p-4">
                                <Calendar className="w-7 h-7 mb-1.5" />
                                <span className="text-[11px] font-semibold uppercase tracking-wider text-white/75">
                                  {ev ? ev.category : "Community Event"}
                                </span>
                              </div>
                            )}

                            <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2">
                              {ev?.category && (
                                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-white/95 text-[#7543DF] border border-purple-100 shadow-xs">
                                  {ev.category}
                                </span>
                              )}

                              {timingMeta && (
                                <span
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${timingMeta.className}`}
                                >
                                  {timingMeta.dotClassName && (
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full ${timingMeta.dotClassName}`}
                                    />
                                  )}
                                  <span>{timingMeta.label}</span>
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Card Body */}
                          <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-4">
                            <div className="space-y-3">
                              {/* Status & Attendance Pills */}
                              <div className="flex flex-wrap items-center gap-2">
                                {renderRegistrationStatusBadge(reg.status)}
                                {ev?.status === "cancelled" && (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                                    Event Cancelled by Organizer
                                  </span>
                                )}
                                {ev?.status === "completed" && (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#F4F0FF] text-[#302063] border border-purple-200">
                                    Event Completed
                                  </span>
                                )}
                                {renderAttendanceBadge(
                                  reg,
                                  attendance,
                                  attendanceAvailable,
                                  nowMs
                                )}
                              </div>

                              {/* Title */}
                              <div>
                                <h2 className="text-base sm:text-lg font-black text-[#242136] leading-snug line-clamp-2">
                                  {ev
                                    ? ev.title
                                    : "Event no longer publicly listed"}
                                </h2>
                                <p
                                  suppressHydrationWarning
                                  className="text-[11px] font-medium text-[#64607D] mt-1"
                                >
                                  {statusTimestampLabel}
                                </p>
                              </div>

                              {/* Schedule & Venue Metadata */}
                              {ev && schedule ? (
                                <div className="space-y-1.5 text-xs text-[#64607D]">
                                  <div className="flex items-center gap-2">
                                    <Calendar className="w-3.5 h-3.5 text-[#7543DF] shrink-0" />
                                    <span suppressHydrationWarning>
                                      {schedule.dateStr} • {schedule.timeStr}
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-2">
                                    {ev.event_type === "online" ? (
                                      <Laptop className="w-3.5 h-3.5 text-[#7543DF] shrink-0" />
                                    ) : ev.event_type === "offline" ? (
                                      <MapPin className="w-3.5 h-3.5 text-[#7543DF] shrink-0" />
                                    ) : (
                                      <Globe className="w-3.5 h-3.5 text-[#7543DF] shrink-0" />
                                    )}
                                    <span className="truncate">
                                      {getVenueLabel(ev)}
                                    </span>
                                  </div>

                                  {counts && (
                                    <div className="flex items-center gap-2">
                                      <Users className="w-3.5 h-3.5 text-[#7543DF] shrink-0" />
                                      <span>
                                        {counts.registered_count} registered
                                        {ev.capacity !== null
                                          ? ` / ${ev.capacity} seats`
                                          : ""}
                                        {counts.waitlisted_count > 0
                                          ? ` • ${counts.waitlisted_count} waitlisted`
                                          : ""}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <p className="text-xs text-[#64607D] bg-[#FAF8FE] p-3 rounded-xl border border-purple-100">
                                  Detailed event information is unavailable
                                  because this event is currently archived,
                                  completed, or cancelled by the organizer.
                                </p>
                              )}

                              {/* Confirmed Online Meeting Link Shortcut */}
                              {ev?.online_meeting_url &&
                                reg.status === "registered" && (
                                  <div className="px-3 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-semibold text-emerald-900">
                                      Online meeting link ready
                                    </span>
                                    <a
                                      href={ev.online_meeting_url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:underline shrink-0"
                                    >
                                      <span>Join Session</span>
                                      <ExternalLink className="w-3 h-3" />
                                    </a>
                                  </div>
                                )}
                            </div>

                            {/* Card Footer Actions */}
                            <div className="pt-3 border-t border-purple-50 flex flex-wrap items-center gap-2.5">
                              {ev ? (
                                <button
                                  type="button"
                                  onClick={() => setSelectedEventId(ev.id)}
                                  className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-[#7543DF] bg-[#FAF8FE] hover:bg-[#F4F0FF] border border-purple-200 transition-colors cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>View Event Details</span>
                                </button>
                              ) : (
                                <Link
                                  href="/explore"
                                  className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-[#7543DF] bg-[#FAF8FE] hover:bg-[#F4F0FF] border border-purple-200 transition-colors"
                                >
                                  <span>Browse Events</span>
                                  <ArrowRight className="w-3.5 h-3.5" />
                                </Link>
                              )}

                              {isCancellable && (
                                <button
                                  type="button"
                                  disabled={isBusy || busyEventId !== null}
                                  onClick={() => setConfirmTarget(reg)}
                                  className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-red-600 bg-red-50 border border-red-200 hover:bg-red-600 hover:text-white transition-all cursor-pointer disabled:opacity-60 disabled:pointer-events-none"
                                >
                                  {isBusy ? (
                                    <>
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      <span>Cancelling...</span>
                                    </>
                                  ) : (
                                    <>
                                      <XCircle className="w-3.5 h-3.5" />
                                      <span>
                                        {reg.status === "waitlisted"
                                          ? "Leave Waitlist"
                                          : "Cancel Registration"}
                                      </span>
                                    </>
                                  )}
                                </button>
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          </>
        )}
      </div>

      {/* Confirmation Dialog for Registration / Waitlist Cancellation */}
      {confirmTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-reg-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1E1242]/60 backdrop-blur-sm"
          onClick={() => {
            if (!busyEventId) setConfirmTarget(null);
          }}
        >
          <div
            className="w-full max-w-md bg-white rounded-3xl border border-purple-100 shadow-2xl p-6 space-y-5 text-[#242136]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h2
                  id="cancel-reg-modal-title"
                  className="text-lg font-black text-[#242136]"
                >
                  {confirmTarget.status === "waitlisted"
                    ? "Leave Waitlist?"
                    : "Cancel Registration?"}
                </h2>
                <p className="text-xs sm:text-sm text-[#64607D] leading-relaxed">
                  {confirmTarget.status === "waitlisted" ? (
                    <>
                      Are you sure you want to leave the waitlist for{" "}
                      <span className="font-bold text-[#242136]">
                        {confirmTarget.event?.title ?? "this event"}
                      </span>
                      ? You will lose your current queue position.
                    </>
                  ) : (
                    <>
                      Are you sure you want to cancel your confirmed spot for{" "}
                      <span className="font-bold text-[#242136]">
                        {confirmTarget.event?.title ?? "this event"}
                      </span>
                      ?
                      {(countsByEvent[confirmTarget.event_id]?.waitlisted_count ??
                        0) > 0 &&
                        " The next waitlisted participant will be promoted automatically."}
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={busyEventId !== null}
                onClick={() => setConfirmTarget(null)}
                className="px-4 py-2 rounded-full text-xs font-semibold text-[#64607D] bg-[#FAF8FE] border border-purple-100 hover:bg-[#F4F0FF] hover:text-[#242136] transition-colors cursor-pointer disabled:opacity-60"
              >
                Keep Spot
              </button>
              <button
                type="button"
                disabled={busyEventId !== null}
                onClick={handleConfirmCancellation}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-xs font-bold text-white bg-red-600 hover:bg-red-700 transition-colors shadow-sm cursor-pointer disabled:opacity-60"
              >
                {busyEventId === confirmTarget.event_id ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Processing...</span>
                  </>
                ) : (
                  <span>
                    {confirmTarget.status === "waitlisted"
                      ? "Yes, Leave Waitlist"
                      : "Yes, Cancel Registration"}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Event Details Modal */}
      {selectedRegistration?.event && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="my-reg-event-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 md:p-6 bg-[#1E1242]/60 backdrop-blur-sm overflow-y-auto"
          onClick={() => setSelectedEventId(null)}
        >
          <div
            className="relative w-full max-w-2xl bg-white rounded-3xl border border-purple-100 shadow-2xl shadow-purple-950/25 my-8 overflow-hidden text-[#242136]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setSelectedEventId(null)}
              className="absolute top-4 right-4 z-20 p-2 rounded-full bg-white/90 text-[#64607D] hover:text-[#242136] hover:bg-white shadow-sm border border-purple-100/50 transition-all cursor-pointer"
              aria-label="Close event details"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="relative w-full aspect-[21/9] sm:aspect-[2/1] bg-gradient-to-tr from-[#302063] via-[#4F2C99] to-[#7543DF] overflow-hidden">
              {selectedRegistration.event.image_url ? (
                <Image
                  src={selectedRegistration.event.image_url}
                  alt={selectedRegistration.event.title}
                  fill
                  unoptimized
                  className="object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-white/80 p-6">
                  <Calendar className="w-8 h-8 mb-2" />
                  <span className="text-xs font-semibold uppercase tracking-wider text-white/70">
                    Community Gathering
                  </span>
                </div>
              )}

              <div className="absolute bottom-3 left-4 right-4 flex flex-wrap items-center justify-between gap-2">
                <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-white/95 text-[#7543DF] border border-purple-100 shadow-xs">
                  {selectedRegistration.event.category}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {renderRegistrationStatusBadge(selectedRegistration.status)}
                  {selectedRegistration.event.status === "cancelled" && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                      Event Cancelled
                    </span>
                  )}
                  {selectedRegistration.event.status === "completed" && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#F4F0FF] text-[#302063] border border-purple-200">
                      Event Completed
                    </span>
                  )}
                  {renderAttendanceBadge(
                    selectedRegistration,
                    attendanceByRegistrationId[selectedRegistration.id],
                    attendanceAvailable,
                    nowMs
                  )}
                </div>
              </div>
            </div>

            <div className="p-5 sm:p-7 space-y-5 max-h-[calc(85vh-200px)] overflow-y-auto">
              <div>
                <h2
                  id="my-reg-event-modal-title"
                  className="text-xl sm:text-2xl font-black text-[#242136] tracking-tight"
                >
                  {selectedRegistration.event.title}
                </h2>
                <p
                  suppressHydrationWarning
                  className="text-xs text-[#64607D] mt-1"
                >
                  {selectedRegistration.status === "cancelled" &&
                  selectedRegistration.cancelled_at
                    ? `Cancelled on ${formatDateTime(
                        selectedRegistration.cancelled_at
                      )}`
                    : selectedRegistration.status === "waitlisted" &&
                      selectedRegistration.waitlisted_at
                    ? `Waitlisted on ${formatDateTime(
                        selectedRegistration.waitlisted_at
                      )}`
                    : `Registered on ${formatDateTime(
                        selectedRegistration.registered_at
                      )}`}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-2xl bg-[#FAF8FE] border border-purple-100/80 flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-purple-100 text-[#7543DF] flex items-center justify-center shrink-0">
                    <Calendar className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#64607D]">
                      Date &amp; Time
                    </span>
                    <p
                      suppressHydrationWarning
                      className="text-xs font-bold text-[#242136] mt-0.5"
                    >
                      {
                        formatSchedule(
                          selectedRegistration.event.start_at,
                          selectedRegistration.event.end_at
                        ).dateStr
                      }
                    </p>
                    <p
                      suppressHydrationWarning
                      className="text-[11px] text-[#64607D] mt-0.5"
                    >
                      {
                        formatSchedule(
                          selectedRegistration.event.start_at,
                          selectedRegistration.event.end_at
                        ).timeStr
                      }
                    </p>
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-[#FAF8FE] border border-purple-100/80 flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-purple-100 text-[#7543DF] flex items-center justify-center shrink-0">
                    {selectedRegistration.event.event_type === "online" ? (
                      <Laptop className="w-4 h-4" />
                    ) : selectedRegistration.event.event_type === "offline" ? (
                      <MapPin className="w-4 h-4" />
                    ) : (
                      <Globe className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#64607D]">
                      Venue &amp; Capacity
                    </span>
                    <p className="text-xs font-bold text-[#242136] mt-0.5">
                      {getVenueLabel(selectedRegistration.event)}
                    </p>
                    <p className="text-[11px] text-[#64607D] mt-0.5 inline-flex items-center gap-1">
                      <Users className="w-3 h-3 text-[#7543DF]" />
                      <span>
                        {countsByEvent[selectedRegistration.event.id]
                          ?.registered_count ?? 0}{" "}
                        registered
                        {selectedRegistration.event.capacity !== null
                          ? ` / ${selectedRegistration.event.capacity} seats`
                          : ""}
                      </span>
                    </p>
                  </div>
                </div>
              </div>

              {selectedRegistration.event.description && (
                <div className="space-y-1.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#302063] flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-[#7543DF]" />
                    <span>About this Event</span>
                  </h3>
                  <p className="text-xs sm:text-sm text-[#64607D] leading-relaxed whitespace-pre-wrap bg-[#FAF8FE]/60 p-4 rounded-2xl border border-purple-50">
                    {selectedRegistration.event.description}
                  </p>
                </div>
              )}

              {selectedRegistration.event.online_meeting_url &&
                selectedRegistration.status === "registered" && (
                  <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-emerald-900">
                      Registered Meeting Link Ready
                    </span>
                    <a
                      href={selectedRegistration.event.online_meeting_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:underline"
                    >
                      <span>Open Meeting</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                )}

              {selectedRegistration.status === "registered" && (
                <div className="space-y-2.5 pt-1">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#302063] flex items-center gap-1.5">
                      <Megaphone className="w-3.5 h-3.5 text-[#7543DF]" />
                      <span>Organizer Announcements</span>
                    </h3>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#F4F0FF] text-[#7543DF] border border-purple-100">
                      {(
                        effectiveAnnouncementsByEvent[
                          selectedRegistration.event.id
                        ] || []
                      ).length}
                    </span>
                  </div>

                  {(
                    effectiveAnnouncementsByEvent[
                      selectedRegistration.event.id
                    ] || []
                  ).length > 0 ? (
                    <div className="space-y-2.5">
                      {(
                        effectiveAnnouncementsByEvent[
                          selectedRegistration.event.id
                        ] || []
                      ).map((item) => (
                        <div
                          key={item.id}
                          className="p-4 rounded-2xl bg-[#FAF8FE] border border-purple-100 space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h4 className="text-xs sm:text-sm font-bold text-[#242136]">
                              {item.title}
                            </h4>
                            <span
                              suppressHydrationWarning
                              className="text-[11px] text-[#64607D]"
                            >
                              {formatDateTime(item.created_at)}
                            </span>
                          </div>
                          <p className="text-xs text-[#64607D] leading-relaxed whitespace-pre-wrap">
                            {item.message}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-2xl bg-[#FAF8FE]/60 border border-purple-50 text-xs text-[#64607D]">
                      No announcements posted by the organizer yet.
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="p-4 sm:p-5 bg-[#FAF8FE] border-t border-purple-100 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setSelectedEventId(null)}
                className="px-4 py-2 rounded-full text-xs font-semibold text-[#64607D] bg-white border border-purple-100 hover:bg-[#F4F0FF] hover:text-[#242136] transition-colors cursor-pointer"
              >
                Close
              </button>

              {canCancelRegistration(selectedRegistration, nowMs) && (
                <button
                  type="button"
                  disabled={busyEventId !== null}
                  onClick={() => {
                    const regToCancel = selectedRegistration;
                    setSelectedEventId(null);
                    setConfirmTarget(regToCancel);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold text-red-600 bg-red-50 border border-red-200 hover:bg-red-600 hover:text-white transition-all cursor-pointer disabled:opacity-60"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>
                    {selectedRegistration.status === "waitlisted"
                      ? "Leave Waitlist"
                      : "Cancel Registration"}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
