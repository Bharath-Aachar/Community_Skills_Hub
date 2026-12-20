"use client";

import { useState, useMemo, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Bookmark,
  BookmarkCheck,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Laptop,
  Link2,
  Loader2,
  MapPin,
  Megaphone,
  Search,
  Sparkles,
  Ticket,
  Users,
  X,
  XCircle,
} from "lucide-react";
import type { EventType, EventWithOrganizer } from "@/types/event";
import type { EventAnnouncement } from "@/types/announcement";
import type {
  EventRegistration,
  EventRegistrationCounts,
  RegistrationStatus,
} from "@/types/registration";
import {
  getEventTimingState,
  TIMING_BADGE_STYLES,
  type TimingFilter,
} from "@/lib/events/timing";
import {
  cancelEventRegistrationAction,
  getMyEventAnnouncementsAction,
  registerForEventAction,
} from "@/app/explore/actions";
import {
  trackEventAction,
  untrackEventAction,
} from "@/app/participant/tracked/actions";

interface ExploreEventsClientProps {
  events: EventWithOrganizer[];
  initialRegistrations: Record<string, EventRegistration>;
  initialCounts: Record<string, EventRegistrationCounts>;
  initialAnnouncements?: Record<string, EventAnnouncement[]>;
  initialTrackedIds?: string[];
  initialOnlyMyRegistrations?: boolean;
  isAuthenticated: boolean;
  userName?: string | null;
  userEmail?: string | null;
  isOrganizerOrAdmin?: boolean;
  fetchError?: string | null;
}

type FormatFilter = "all" | EventType;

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
      combined: `${dateStr} • ${timeFmt.format(start)} – ${timeFmt.format(end)}`,
    };
  } catch {
    return {
      dateStr: startIso.slice(0, 10),
      timeStr: `${startIso.slice(11, 16)} – ${endIso.slice(11, 16)}`,
      combined: `${startIso.slice(0, 10)} to ${endIso.slice(0, 10)}`,
    };
  }
}

function getVenueLabel(event: EventWithOrganizer): string {
  if (event.event_type === "online") {
    return "Online Session";
  }
  if (event.event_type === "offline") {
    return event.location || "In-Person Venue";
  }
  return event.location ? `Hybrid • ${event.location}` : "Hybrid Event";
}

function renderRegistrationBadge(status?: RegistrationStatus) {
  if (!status) return null;

  switch (status) {
    case "registered":
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-xs">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
          <span>Registered</span>
        </span>
      );
    case "waitlisted":
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 shadow-xs">
          <Clock className="w-3.5 h-3.5 text-amber-600" />
          <span>Waitlisted</span>
        </span>
      );
    case "cancelled":
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200 shadow-xs">
          <XCircle className="w-3.5 h-3.5 text-slate-500" />
          <span>Cancelled</span>
        </span>
      );
    default:
      return null;
  }
}

function formatAnnouncementDate(iso: string): string {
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

export default function ExploreEventsClient({
  events,
  initialRegistrations,
  initialCounts,
  initialAnnouncements = {},
  initialTrackedIds = [],
  initialOnlyMyRegistrations = false,
  isAuthenticated,
  userName,
  userEmail,
  fetchError = null,
}: ExploreEventsClientProps) {
  const router = useRouter();

  const [localRegistrations, setLocalRegistrations] = useState<{
    base: Record<string, EventRegistration>;
    overrides: Record<string, EventRegistration>;
  }>({ base: initialRegistrations, overrides: {} });
  const [localCounts, setLocalCounts] = useState<{
    base: Record<string, EventRegistrationCounts>;
    overrides: Record<string, EventRegistrationCounts>;
  }>({ base: initialCounts, overrides: {} });
  const [localAnnouncements, setLocalAnnouncements] = useState<{
    base: Record<string, EventAnnouncement[]>;
    overrides: Record<string, EventAnnouncement[]>;
  }>({ base: initialAnnouncements, overrides: {} });
  const [localTracked, setLocalTracked] = useState<{
    base: string[];
    overrides: Record<string, boolean>;
  }>({ base: initialTrackedIds, overrides: {} });

  const trackedSet = useMemo(() => {
    const set = new Set<string>(initialTrackedIds);
    if (localTracked.base === initialTrackedIds) {
      for (const [id, value] of Object.entries(localTracked.overrides)) {
        if (value) {
          set.add(id);
        } else {
          set.delete(id);
        }
      }
    }
    return set;
  }, [initialTrackedIds, localTracked]);

  const registrationsByEvent = useMemo(
    () =>
      localRegistrations.base === initialRegistrations
        ? { ...initialRegistrations, ...localRegistrations.overrides }
        : initialRegistrations,
    [initialRegistrations, localRegistrations]
  );

  const countsByEvent = useMemo(
    () =>
      localCounts.base === initialCounts
        ? { ...initialCounts, ...localCounts.overrides }
        : initialCounts,
    [initialCounts, localCounts]
  );

  const announcementsByEvent = useMemo(
    () =>
      localAnnouncements.base === initialAnnouncements
        ? { ...initialAnnouncements, ...localAnnouncements.overrides }
        : initialAnnouncements,
    [initialAnnouncements, localAnnouncements]
  );

  const [searchQuery, setSearchQuery] = useState("");
  const [formatFilter, setFormatFilter] = useState<FormatFilter>("all");
  const [timingFilter, setTimingFilter] = useState<TimingFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [onlyMyRegistrations, setOnlyMyRegistrations] = useState(
    initialOnlyMyRegistrations
  );
  const [prevInitialOnlyMyRegs, setPrevInitialOnlyMyRegs] = useState(
    initialOnlyMyRegistrations
  );
  if (initialOnlyMyRegistrations !== prevInitialOnlyMyRegs) {
    setPrevInitialOnlyMyRegs(initialOnlyMyRegistrations);
    setOnlyMyRegistrations(initialOnlyMyRegistrations);
  }
  const [nowMs] = useState<number>(() => Date.now());

  const [busyEventId, setBusyEventId] = useState<string | null>(null);
  const [trackingBusyId, setTrackingBusyId] = useState<string | null>(null);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "warning" | "error";
    title: string;
    message: string;
  } | null>(null);

  const categories = useMemo(() => {
    const unique = Array.from(
      new Set(events.map((e) => e.category).filter(Boolean))
    );
    return unique.sort((a, b) => a.localeCompare(b));
  }, [events]);

  const myActiveRegistrationCount = useMemo(
    () =>
      Object.values(registrationsByEvent).filter(
        (r) => r.status === "registered" || r.status === "waitlisted"
      ).length,
    [registrationsByEvent]
  );

  const filteredEvents = useMemo(() => {
    return events.filter((event) => {
      // Defensive guard: never display non-published events
      if (event.status !== "published") return false;

      if (formatFilter !== "all" && event.event_type !== formatFilter) {
        return false;
      }

      if (categoryFilter !== "all" && event.category !== categoryFilter) {
        return false;
      }

      if (timingFilter !== "all") {
        const timing = getEventTimingState(
          event.start_at,
          event.end_at,
          nowMs
        );
        if (timingFilter === "upcoming" && timing === "past") {
          return false;
        }
        if (timingFilter === "past" && timing !== "past") {
          return false;
        }
      }

      if (onlyMyRegistrations) {
        const regStatus = registrationsByEvent[event.id]?.status;
        if (regStatus !== "registered" && regStatus !== "waitlisted") {
          return false;
        }
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesTitle = event.title.toLowerCase().includes(q);
        const matchesCategory = event.category.toLowerCase().includes(q);
        const matchesDesc = (event.description || "").toLowerCase().includes(q);
        const matchesLocation = (event.location || "").toLowerCase().includes(q);
        const matchesOrganizer = (event.organizer?.full_name || "")
          .toLowerCase()
          .includes(q);
        return (
          matchesTitle ||
          matchesCategory ||
          matchesDesc ||
          matchesLocation ||
          matchesOrganizer
        );
      }

      return true;
    });
  }, [
    events,
    formatFilter,
    categoryFilter,
    timingFilter,
    nowMs,
    onlyMyRegistrations,
    registrationsByEvent,
    searchQuery,
  ]);

  const selectedEvent = useMemo(
    () =>
      selectedEventId
        ? events.find((e) => e.id === selectedEventId) ?? null
        : null,
    [events, selectedEventId]
  );

  useEffect(() => {
    if (!selectedEvent) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedEventId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedEvent]);

  const handleJoinEvent = async (event: EventWithOrganizer) => {
    if (busyEventId) return;

    if (!isAuthenticated) {
      router.push("/participant");
      return;
    }

    const existingReg = registrationsByEvent[event.id];
    if (
      existingReg?.status === "registered" ||
      existingReg?.status === "waitlisted"
    ) {
      return;
    }

    setBusyEventId(event.id);
    setFeedback(null);

    try {
      const result = await registerForEventAction(event.id);

      if (result.error) {
        if (result.error.code === "UNAUTHORIZED") {
          router.push("/participant");
          return;
        }
        setFeedback({
          type: "error",
          title: "Registration Unsuccessful",
          message: result.error.message,
        });
        return;
      }

      if (result.data) {
        const reg = result.data;
        setLocalRegistrations((prev) => ({
          base: initialRegistrations,
          overrides: {
            ...(prev.base === initialRegistrations ? prev.overrides : {}),
            [event.id]: reg,
          },
        }));
        setLocalAnnouncements((prev) => ({
          base: initialAnnouncements,
          overrides: {
            ...(prev.base === initialAnnouncements ? prev.overrides : {}),
            [event.id]: [],
          },
        }));

        const currentCount = countsByEvent[event.id] ?? {
          event_id: event.id,
          registered_count: 0,
          waitlisted_count: 0,
        };
        setLocalCounts((prev) => ({
          base: initialCounts,
          overrides: {
            ...(prev.base === initialCounts ? prev.overrides : {}),
            [event.id]: {
              ...currentCount,
              registered_count:
                reg.status === "registered"
                  ? currentCount.registered_count + 1
                  : currentCount.registered_count,
              waitlisted_count:
                reg.status === "waitlisted"
                  ? currentCount.waitlisted_count + 1
                  : currentCount.waitlisted_count,
            },
          },
        }));

        if (reg.status === "waitlisted") {
          setFeedback({
            type: "warning",
            title: "Added to Waitlist",
            message: `"${event.title}" has reached capacity. You are on the waitlist and will be promoted automatically if a spot opens.`,
          });
        } else {
          setFeedback({
            type: "success",
            title: "You're Registered!",
            message: `Your spot for "${event.title}" is confirmed.`,
          });
          const annResult = await getMyEventAnnouncementsAction(event.id);
          if (annResult.data) {
            setLocalAnnouncements((prev) => ({
              base: initialAnnouncements,
              overrides: {
                ...(prev.base === initialAnnouncements ? prev.overrides : {}),
                [event.id]: annResult.data || [],
              },
            }));
          }
        }

        router.refresh();
      }
    } catch (err) {
      setFeedback({
        type: "error",
        title: "Registration Unsuccessful",
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while registering.",
      });
    } finally {
      setBusyEventId(null);
    }
  };

  const handleToggleTrack = async (event: EventWithOrganizer) => {
    if (trackingBusyId) return;

    if (!isAuthenticated) {
      router.push("/participant");
      return;
    }

    const currentlyTracked = trackedSet.has(event.id);
    setTrackingBusyId(event.id);
    setFeedback(null);

    try {
      if (currentlyTracked) {
        const result = await untrackEventAction(event.id);
        if (result.error) {
          if (result.error.code === "UNAUTHORIZED") {
            router.push("/participant");
            return;
          }
          setFeedback({
            type: "error",
            title: "Could Not Untrack Event",
            message: result.error.message,
          });
          return;
        }
        setLocalTracked((prev) => ({
          base: initialTrackedIds,
          overrides: {
            ...(prev.base === initialTrackedIds ? prev.overrides : {}),
            [event.id]: false,
          },
        }));
        setFeedback({
          type: "success",
          title: "Removed from Tracker",
          message: `"${event.title}" is no longer in your Event Tracker.`,
        });
      } else {
        const result = await trackEventAction(event.id);
        if (result.error) {
          if (result.error.code === "UNAUTHORIZED") {
            router.push("/participant");
            return;
          }
          setFeedback({
            type: "error",
            title: "Could Not Track Event",
            message: result.error.message,
          });
          return;
        }
        setLocalTracked((prev) => ({
          base: initialTrackedIds,
          overrides: {
            ...(prev.base === initialTrackedIds ? prev.overrides : {}),
            [event.id]: true,
          },
        }));
        setFeedback({
          type: "success",
          title: "Event Tracked",
          message: `You're now tracking "${event.title}". View deadlines, updates, and AI insights on Tracked Events.`,
        });
      }
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        title: "Tracker Update Failed",
        message:
          err instanceof Error
            ? err.message
            : "Unable to update event tracking right now.",
      });
    } finally {
      setTrackingBusyId(null);
    }
  };

  const handleCancelRegistration = async (event: EventWithOrganizer) => {
    if (busyEventId) return;

    if (!isAuthenticated) {
      router.push("/participant");
      return;
    }

    const previousStatus = registrationsByEvent[event.id]?.status;
    setBusyEventId(event.id);
    setFeedback(null);

    try {
      const result = await cancelEventRegistrationAction(event.id);

      if (result.error) {
        if (result.error.code === "UNAUTHORIZED") {
          router.push("/participant");
          return;
        }
        setFeedback({
          type: "error",
          title: "Cancellation Failed",
          message: result.error.message,
        });
        return;
      }

      if (result.data) {
        const reg = result.data;
        setLocalRegistrations((prev) => ({
          base: initialRegistrations,
          overrides: {
            ...(prev.base === initialRegistrations ? prev.overrides : {}),
            [event.id]: reg,
          },
        }));
        setLocalAnnouncements((prev) => ({
          base: initialAnnouncements,
          overrides: {
            ...(prev.base === initialAnnouncements ? prev.overrides : {}),
            [event.id]: [],
          },
        }));

        const currentCount = countsByEvent[event.id] ?? {
          event_id: event.id,
          registered_count: 0,
          waitlisted_count: 0,
        };
        const hasWaitlistToPromote =
          previousStatus === "registered" && currentCount.waitlisted_count > 0;

        setLocalCounts((prev) => ({
          base: initialCounts,
          overrides: {
            ...(prev.base === initialCounts ? prev.overrides : {}),
            [event.id]: {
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

        setFeedback({
          type: "success",
          title: "Registration Cancelled",
          message: `Your registration for "${event.title}" has been cancelled.`,
        });

        router.refresh();
      }
    } catch (err) {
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

  const renderRegistrationAction = (
    event: EventWithOrganizer,
    compact = false
  ) => {
    const isBusy = busyEventId === event.id;
    const reg = registrationsByEvent[event.id];
    const counts = countsByEvent[event.id];
    const isAtCapacity =
      event.capacity !== null &&
      (counts?.registered_count ?? 0) >= event.capacity;

    if (event.registration_type === "external") {
      if (event.registration_url) {
        return (
          <a
            href={event.registration_url}
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex items-center justify-center gap-2 font-bold text-white bg-[#7543DF] hover:bg-[#6332C9] transition-all shadow-xs active:scale-[0.98] ${
              compact
                ? "w-full py-2.5 px-4 rounded-xl text-xs"
                : "px-5 py-2.5 rounded-full text-xs"
            }`}
          >
            <span>Register Now</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        );
      }
      return (
        <div className="w-full py-2 px-3 rounded-xl text-xs text-center font-medium bg-[#FAF8FE] text-[#64607D] border border-purple-100">
          External Registration Unavailable
        </div>
      );
    }

    if (reg?.status === "registered" || reg?.status === "waitlisted") {
      return (
        <button
          type="button"
          disabled={isBusy}
          onClick={() => handleCancelRegistration(event)}
          className={`inline-flex items-center justify-center gap-2 font-semibold text-red-600 bg-red-50 border border-red-200 hover:bg-red-600 hover:text-white transition-all disabled:opacity-60 disabled:pointer-events-none ${
            compact
              ? "w-full py-2.5 px-4 rounded-xl text-xs"
              : "px-5 py-2.5 rounded-full text-xs"
          }`}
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
      );
    }

    return (
      <button
        type="button"
        disabled={isBusy}
        onClick={() => handleJoinEvent(event)}
        className={`inline-flex items-center justify-center gap-2 font-bold text-white bg-[#7543DF] hover:bg-[#6332C9] transition-all shadow-sm shadow-[#7543DF]/20 active:scale-[0.98] disabled:opacity-60 disabled:pointer-events-none ${
          compact
            ? "w-full py-2.5 px-4 rounded-xl text-xs"
            : "px-5 py-2.5 rounded-full text-xs"
        }`}
      >
        {isBusy ? (
          <>
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Registering...</span>
          </>
        ) : (
          <>
            <Ticket className="w-3.5 h-3.5" />
            <span>
              {!isAuthenticated
                ? "Sign In to Join Event"
                : isAtCapacity
                ? "Join Waitlist"
                : reg?.status === "cancelled"
                ? "Register Again"
                : "Join Event"}
            </span>
          </>
        )}
      </button>
    );
  };

  const renderCapacityLabel = (event: EventWithOrganizer) => {
    const counts = countsByEvent[event.id];
    const registered = counts?.registered_count ?? 0;
    const waitlisted = counts?.waitlisted_count ?? 0;

    if (event.capacity === null) {
      return registered > 0
        ? `${registered} joined • Open seats`
        : "Open capacity";
    }

    const remaining = Math.max(0, event.capacity - registered);
    if (remaining === 0) {
      return waitlisted > 0
        ? `Full (${event.capacity}/${event.capacity}) • ${waitlisted} waitlisted`
        : `Full (${event.capacity}/${event.capacity}) • Waitlist open`;
    }

    return `${registered} / ${event.capacity} spots filled (${remaining} left)`;
  };

  return (
    <main className="flex-1 bg-[#FAF8FE] text-[#242136] py-8 sm:py-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        {/* Hero Banner */}
        <section className="relative rounded-3xl overflow-hidden bg-gradient-to-br from-[#302063] via-[#3C2278] to-[#5C33BF] text-white p-6 sm:p-10 shadow-xl shadow-purple-950/15 border border-purple-800/40">
          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full text-xs font-semibold bg-white/10 border border-white/15 text-purple-200">
                <Sparkles className="w-3.5 h-3.5 text-purple-300" />
                <span>
                  {isAuthenticated
                    ? `Participant Portal • ${userName || userEmail}`
                    : "Community Skills Hub • Public Catalog"}
                </span>
              </div>

              <h1 className="text-3xl sm:text-4xl font-black tracking-tight leading-tight">
                Explore Community{" "}
                <span className="bg-gradient-to-r from-purple-200 via-pink-200 to-white bg-clip-text text-transparent">
                  Events &amp; Workshops
                </span>
              </h1>

              <p className="text-sm sm:text-base text-purple-100/90 leading-relaxed">
                Browse live skill-building sessions, workshops, and meetups.
                Reserve your spot in one click or track your waitlist status.
              </p>
            </div>

            {isAuthenticated && (
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <Link
                  href="/participant/submit-event"
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-full text-xs sm:text-sm font-semibold text-[#101B3C] bg-[#FFFCF7]/95 hover:bg-[#FFF1DF] border border-white/80 shadow-lg shadow-black/10 transition-all active:scale-95"
                >
                  <Link2 className="w-4 h-4 text-[#173C91]" />
                  <span>Import Event with AI</span>
                </Link>
              </div>
            )}
          </div>
        </section>

        {/* Feedback Notification Banner */}
        {feedback && (
          <div
            role={feedback.type === "error" ? "alert" : "status"}
            className={`p-4 sm:p-5 rounded-3xl bg-white border shadow-md flex items-center justify-between gap-4 animate-fade-in ${
              feedback.type === "error"
                ? "border-red-200 shadow-red-950/5"
                : feedback.type === "warning"
                ? "border-amber-200 shadow-amber-950/5"
                : "border-emerald-200 shadow-emerald-950/5"
            }`}
          >
            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                  feedback.type === "error"
                    ? "bg-red-50 text-red-600"
                    : feedback.type === "warning"
                    ? "bg-amber-50 text-amber-600"
                    : "bg-emerald-50 text-emerald-600"
                }`}
              >
                {feedback.type === "error" ? (
                  <AlertCircle className="w-5 h-5" />
                ) : feedback.type === "warning" ? (
                  <Clock className="w-5 h-5" />
                ) : (
                  <CheckCircle2 className="w-5 h-5" />
                )}
              </div>
              <div>
                <h4 className="text-sm font-bold text-[#242136]">
                  {feedback.title}
                </h4>
                <p className="text-xs text-[#64607D] mt-0.5">
                  {feedback.message}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="p-1.5 rounded-full text-[#64607D] hover:bg-purple-50 transition-colors"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Fetch Error State */}
        {fetchError ? (
          <div className="bg-white rounded-3xl border border-red-100 p-8 sm:p-12 text-center shadow-sm">
            <div className="w-14 h-14 rounded-2xl bg-red-50 text-red-600 mx-auto flex items-center justify-center mb-4">
              <AlertCircle className="w-7 h-7" />
            </div>
            <h2 className="text-xl font-bold text-[#242136] mb-2">
              Unable to load published events
            </h2>
            <p className="text-xs sm:text-sm text-[#64607D] max-w-md mx-auto">
              {fetchError}
            </p>
          </div>
        ) : (
          <>
            {/* Search & Filter Controls */}
            <section className="space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-xl sm:text-2xl font-black text-[#242136] tracking-tight">
                    Published Events
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#F4F0FF] text-[#7543DF] border border-purple-100">
                    {filteredEvents.length}
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                  {/* Search Box */}
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#64607D] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search events, topics, or venues..."
                      className="w-full sm:w-72 pl-9 pr-4 py-2 text-xs rounded-full bg-white border border-purple-100 text-[#242136] placeholder-[#64607D]/60 focus:outline-none focus:ring-2 focus:ring-[#7543DF] focus:border-transparent transition-all shadow-xs"
                    />
                  </div>

                  {isAuthenticated && (
                    <button
                      type="button"
                      onClick={() =>
                        setOnlyMyRegistrations(!onlyMyRegistrations)
                      }
                      className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold transition-all ${
                        onlyMyRegistrations
                          ? "bg-[#302063] text-white shadow-xs"
                          : "bg-white text-[#242136] border border-purple-100 hover:border-purple-300"
                      }`}
                    >
                      <Ticket className="w-3.5 h-3.5 text-[#7543DF]" />
                      <span>
                        My Registrations ({myActiveRegistrationCount})
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {/* Format, Timing & Category Pills */}
              <div className="flex flex-wrap items-center gap-2">
                {(["all", "online", "offline", "hybrid"] as const).map(
                  (fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setFormatFilter(fmt)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold capitalize transition-all ${
                        formatFilter === fmt
                          ? "bg-[#302063] text-white shadow-xs"
                          : "bg-white text-[#64607D] border border-purple-100 hover:border-purple-300 hover:text-[#242136]"
                      }`}
                    >
                      {fmt === "all" ? "All Formats" : fmt}
                    </button>
                  )
                )}

                <span className="h-4 w-px bg-purple-200 mx-1 hidden sm:inline-block" />

                {(
                  [
                    { id: "all", label: "Any Time" },
                    { id: "upcoming", label: "Upcoming" },
                    { id: "past", label: "Past" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTimingFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all ${
                      timingFilter === tab.id
                        ? "bg-[#7543DF] text-white shadow-xs"
                        : "bg-white text-[#64607D] border border-purple-100 hover:border-purple-300"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}

                {categories.length > 0 && (
                  <span className="h-4 w-px bg-purple-200 mx-1 hidden sm:inline-block" />
                )}

                {categories.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCategoryFilter("all")}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all ${
                      categoryFilter === "all"
                        ? "bg-[#F4F0FF] text-[#7543DF] border border-purple-200"
                        : "bg-white text-[#64607D] border border-purple-100 hover:border-purple-300"
                    }`}
                  >
                    All Categories
                  </button>
                )}

                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all ${
                      categoryFilter === cat
                        ? "bg-[#F4F0FF] text-[#7543DF] border border-purple-200"
                        : "bg-white text-[#64607D] border border-purple-100 hover:border-purple-300"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </section>

            {/* Events Grid */}
            {filteredEvents.length > 0 ? (
              <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredEvents.map((event) => {
                  const reg = registrationsByEvent[event.id];
                  const schedule = formatSchedule(event.start_at, event.end_at);
                  const timing = getEventTimingState(
                    event.start_at,
                    event.end_at,
                    nowMs
                  );
                  const timingMeta = TIMING_BADGE_STYLES[timing];

                  return (
                    <article
                      key={event.id}
                      className="group bg-white rounded-3xl border border-purple-100/90 p-5 shadow-sm hover:shadow-xl hover:shadow-purple-950/5 hover:border-[#7543DF]/40 transition-all duration-200 flex flex-col justify-between"
                    >
                      <div>
                        {/* Poster */}
                        <div
                          onClick={() => setSelectedEventId(event.id)}
                          className="relative aspect-video w-full rounded-2xl overflow-hidden mb-4 bg-purple-50 border border-purple-100/60 cursor-pointer group/poster"
                        >
                          {event.image_url ? (
                            <Image
                              src={event.image_url}
                              alt={event.title}
                              fill
                              unoptimized
                              className="object-cover transition-transform duration-300 group-hover/poster:scale-105"
                            />
                          ) : (
                            <div className="w-full h-full bg-gradient-to-br from-[#F4F0FF] via-[#FAF8FE] to-purple-100/40 flex flex-col items-center justify-center p-4 text-center">
                              <div className="w-10 h-10 rounded-xl bg-white shadow-xs text-[#7543DF] flex items-center justify-center mb-1.5">
                                <Calendar className="w-5 h-5" />
                              </div>
                              <span className="text-[11px] font-semibold text-[#64607D]">
                                Community Workshop
                              </span>
                            </div>
                          )}

                          <div className="absolute top-2.5 left-2.5 z-10">
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-white/95 backdrop-blur-xs text-[#7543DF] border border-purple-100 shadow-xs">
                              {event.category}
                            </span>
                          </div>

                          {reg?.status && (
                            <div className="absolute top-2.5 right-2.5 z-10">
                              {renderRegistrationBadge(reg.status)}
                            </div>
                          )}

                          <div className="absolute bottom-2.5 left-2.5 z-10">
                            <span
                              suppressHydrationWarning
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold backdrop-blur-xs ${timingMeta.className}`}
                            >
                              {timingMeta.dotClassName && (
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${timingMeta.dotClassName}`}
                                />
                              )}
                              <span>{timingMeta.label}</span>
                            </span>
                          </div>
                        </div>

                        {/* Title & Host */}
                        <h3
                          onClick={() => setSelectedEventId(event.id)}
                          className="text-base sm:text-lg font-bold text-[#242136] group-hover:text-[#7543DF] transition-colors leading-snug mb-1.5 line-clamp-2 cursor-pointer"
                        >
                          {event.title}
                        </h3>

                        {event.organizer?.full_name && (
                          <p className="text-[11px] text-[#64607D] mb-2">
                            Hosted by{" "}
                            <span className="font-semibold text-[#302063]">
                              {event.organizer.full_name}
                            </span>
                          </p>
                        )}

                        {event.description && (
                          <p className="text-xs text-[#64607D] line-clamp-2 mb-4 leading-relaxed">
                            {event.description}
                          </p>
                        )}

                        {/* Metadata */}
                        <div className="space-y-2 py-3 border-t border-purple-50 text-xs">
                          <div className="flex items-center gap-2 text-[#242136]">
                            <Clock className="w-3.5 h-3.5 text-[#7543DF] shrink-0" />
                            <span
                              suppressHydrationWarning
                              className="font-medium text-[11px] sm:text-xs"
                            >
                              {schedule.combined}
                            </span>
                          </div>

                          <div className="flex items-center gap-2 text-[#64607D]">
                            {event.event_type === "online" ? (
                              <Laptop className="w-3.5 h-3.5 text-[#7543DF] shrink-0" />
                            ) : event.event_type === "offline" ? (
                              <MapPin className="w-3.5 h-3.5 text-[#7543DF] shrink-0" />
                            ) : (
                              <Globe className="w-3.5 h-3.5 text-[#7543DF] shrink-0" />
                            )}
                            <span className="truncate text-xs">
                              {getVenueLabel(event)}
                            </span>
                          </div>

                          <div className="flex items-center gap-2 text-[#64607D]">
                            <Users className="w-3.5 h-3.5 text-[#7543DF] shrink-0" />
                            <span className="text-[11px] font-medium">
                              {renderCapacityLabel(event)}
                            </span>
                          </div>
                        </div>

                        {reg?.status === "registered" &&
                          (announcementsByEvent[event.id]?.length ?? 0) > 0 && (
                            <button
                              type="button"
                              onClick={() => setSelectedEventId(event.id)}
                              className="w-full mb-3 p-2.5 rounded-2xl bg-[#F4F0FF]/80 hover:bg-[#F4F0FF] border border-purple-100 text-left flex items-start gap-2.5 transition-colors"
                            >
                              <Megaphone className="w-3.5 h-3.5 text-[#7543DF] shrink-0 mt-0.5" />
                              <div className="min-w-0 flex-1">
                                <p className="text-[11px] font-bold text-[#302063]">
                                  {announcementsByEvent[event.id].length}{" "}
                                  {announcementsByEvent[event.id].length === 1
                                    ? "Organizer Announcement"
                                    : "Organizer Announcements"}
                                </p>
                                <p className="text-[11px] text-[#64607D] truncate">
                                  {announcementsByEvent[event.id][0].title}
                                </p>
                              </div>
                            </button>
                          )}
                      </div>

                      {/* Card Actions */}
                      <div className="pt-3 space-y-2.5 border-t border-purple-50">
                        {renderRegistrationAction(event, true)}

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleTrack(event)}
                            disabled={trackingBusyId === event.id}
                            aria-pressed={trackedSet.has(event.id)}
                            className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold border transition-all disabled:opacity-60 ${
                              trackedSet.has(event.id)
                                ? "bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100"
                                : "bg-white text-[#64607D] border-purple-100 hover:text-blue-700 hover:border-blue-200 hover:bg-blue-50/40"
                            }`}
                          >
                            {trackingBusyId === event.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : trackedSet.has(event.id) ? (
                              <BookmarkCheck className="w-3.5 h-3.5 text-blue-600" />
                            ) : (
                              <Bookmark className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {trackedSet.has(event.id) ? "Tracking" : "Track"}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setSelectedEventId(event.id)}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold text-[#64607D] border border-purple-100 hover:text-[#7543DF] hover:bg-[#F4F0FF]/50 transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Details</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </section>
            ) : (
              /* Empty State */
              <div className="bg-white rounded-3xl border border-purple-100 p-8 sm:p-12 text-center shadow-xs">
                <div className="max-w-md mx-auto space-y-3">
                  <div className="w-14 h-14 rounded-2xl bg-[#F4F0FF] text-[#7543DF] mx-auto flex items-center justify-center">
                    <Calendar className="w-7 h-7" />
                  </div>
                  <h3 className="text-lg font-black text-[#242136]">
                    {events.length === 0
                      ? "No published events yet"
                      : "No matching events found"}
                  </h3>
                  <p className="text-xs sm:text-sm text-[#64607D]">
                    {events.length === 0
                      ? "Check back soon — community organizers are preparing new workshops and gatherings."
                      : "Try clearing your search or switching format/category filters."}
                  </p>
                  {events.length > 0 && (
                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery("");
                          setFormatFilter("all");
                          setTimingFilter("all");
                          setCategoryFilter("all");
                          setOnlyMyRegistrations(false);
                        }}
                        className="px-4 py-1.5 rounded-full text-xs font-semibold text-[#7543DF] bg-[#F4F0FF] hover:bg-purple-100 transition-colors"
                      >
                        Reset Filters
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Participant Event Details Modal */}
      {selectedEvent && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="explore-event-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 md:p-6 bg-[#1E1242]/60 backdrop-blur-sm animate-fade-in overflow-y-auto"
          onClick={() => setSelectedEventId(null)}
        >
          <div
            className="relative w-full max-w-2xl bg-white rounded-3xl border border-purple-100 shadow-2xl shadow-purple-950/25 my-8 overflow-hidden text-[#242136]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setSelectedEventId(null)}
              className="absolute top-4 right-4 z-20 p-2 rounded-full bg-white/90 text-[#64607D] hover:text-[#242136] hover:bg-white shadow-sm border border-purple-100/50 transition-all"
              aria-label="Close event details"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="relative w-full aspect-[21/9] sm:aspect-[2/1] bg-gradient-to-tr from-[#302063] via-[#4F2C99] to-[#7543DF] overflow-hidden">
              {selectedEvent.image_url ? (
                <Image
                  src={selectedEvent.image_url}
                  alt={selectedEvent.title}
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

              <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between gap-2">
                <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-white/95 text-[#7543DF] border border-purple-100 shadow-xs">
                  {selectedEvent.category}
                </span>
                {renderRegistrationBadge(
                  registrationsByEvent[selectedEvent.id]?.status
                )}
              </div>
            </div>

            <div className="p-5 sm:p-7 space-y-5 max-h-[calc(85vh-200px)] overflow-y-auto">
              <div>
                <h2
                  id="explore-event-modal-title"
                  className="text-xl sm:text-2xl font-black text-[#242136] tracking-tight"
                >
                  {selectedEvent.title}
                </h2>
                {selectedEvent.organizer?.full_name && (
                  <p className="text-xs text-[#64607D] mt-1">
                    Hosted by{" "}
                    <span className="font-semibold text-[#7543DF]">
                      {selectedEvent.organizer.full_name}
                    </span>
                  </p>
                )}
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
                          selectedEvent.start_at,
                          selectedEvent.end_at
                        ).dateStr
                      }
                    </p>
                    <p
                      suppressHydrationWarning
                      className="text-[11px] text-[#64607D] mt-0.5"
                    >
                      {
                        formatSchedule(
                          selectedEvent.start_at,
                          selectedEvent.end_at
                        ).timeStr
                      }
                    </p>
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-[#FAF8FE] border border-purple-100/80 flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-purple-100 text-[#7543DF] flex items-center justify-center shrink-0">
                    {selectedEvent.event_type === "online" ? (
                      <Laptop className="w-4 h-4" />
                    ) : selectedEvent.event_type === "offline" ? (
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
                      {getVenueLabel(selectedEvent)}
                    </p>
                    <p className="text-[11px] text-[#64607D] mt-0.5">
                      {renderCapacityLabel(selectedEvent)}
                    </p>
                  </div>
                </div>
              </div>

              {selectedEvent.description && (
                <div className="space-y-1.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#302063] flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-[#7543DF]" />
                    <span>About this Event</span>
                  </h4>
                  <p className="text-xs sm:text-sm text-[#64607D] leading-relaxed whitespace-pre-wrap bg-[#FAF8FE]/60 p-4 rounded-2xl border border-purple-50">
                    {selectedEvent.description}
                  </p>
                </div>
              )}

              {selectedEvent.online_meeting_url &&
                registrationsByEvent[selectedEvent.id]?.status ===
                  "registered" && (
                  <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-emerald-900">
                      Registered Meeting Link Ready
                    </span>
                    <a
                      href={selectedEvent.online_meeting_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:underline"
                    >
                      <span>Open Meeting</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                )}

              {registrationsByEvent[selectedEvent.id]?.status ===
                "registered" && (
                <div className="space-y-2.5 pt-1">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[#302063] flex items-center gap-1.5">
                      <Megaphone className="w-3.5 h-3.5 text-[#7543DF]" />
                      <span>Organizer Announcements</span>
                    </h4>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#F4F0FF] text-[#7543DF] border border-purple-100">
                      {(announcementsByEvent[selectedEvent.id] || []).length}
                    </span>
                  </div>

                  {(announcementsByEvent[selectedEvent.id] || []).length > 0 ? (
                    <div className="space-y-2.5">
                      {(announcementsByEvent[selectedEvent.id] || []).map(
                        (item) => (
                          <div
                            key={item.id}
                            className="p-4 rounded-2xl bg-[#FAF8FE] border border-purple-100 space-y-1.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h5 className="text-xs sm:text-sm font-bold text-[#242136]">
                                {item.title}
                              </h5>
                              <span
                                suppressHydrationWarning
                                className="text-[11px] text-[#64607D]"
                              >
                                {formatAnnouncementDate(item.created_at)}
                              </span>
                            </div>
                            <p className="text-xs text-[#64607D] leading-relaxed whitespace-pre-wrap">
                              {item.message}
                            </p>
                          </div>
                        )
                      )}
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
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedEventId(null)}
                  className="px-4 py-2 rounded-full text-xs font-semibold text-[#64607D] bg-white border border-purple-100 hover:bg-[#F4F0FF] hover:text-[#242136] transition-colors"
                >
                  Close
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleTrack(selectedEvent)}
                  disabled={trackingBusyId === selectedEvent.id}
                  aria-pressed={trackedSet.has(selectedEvent.id)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold border transition-all disabled:opacity-60 ${
                    trackedSet.has(selectedEvent.id)
                      ? "bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100"
                      : "bg-white text-[#64607D] border-purple-100 hover:text-blue-700 hover:border-blue-200"
                  }`}
                >
                  {trackingBusyId === selectedEvent.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : trackedSet.has(selectedEvent.id) ? (
                    <BookmarkCheck className="w-3.5 h-3.5 text-blue-600" />
                  ) : (
                    <Bookmark className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {trackedSet.has(selectedEvent.id)
                      ? "Tracking Event"
                      : "Track Event"}
                  </span>
                </button>
              </div>

              <div>{renderRegistrationAction(selectedEvent, false)}</div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
