"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Bell,
  BookmarkCheck,
  Bot,
  Calendar,
  CheckCheck,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  Eye,
  History,
  Info,
  Laptop,
  Loader2,
  MapPin,
  Megaphone,
  Save,
  Search,
  Send,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type {
  AppNotification,
  AssistantPresetIntent,
  TrackedEventItem,
  TrackerAssistantReply,
} from "@/types/tracker";
import { TRACKER_NOTE_MAX_LENGTH } from "@/lib/tracker/validation";
import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
  untrackEventAction,
  updateTrackedNoteAction,
} from "@/app/participant/tracked/actions";

interface TrackedEventsClientProps {
  initialTrackedEvents: TrackedEventItem[];
  initialNotifications: AppNotification[];
  initialUnreadCount: number;
  initialSelectedEventId?: string | null;
  nowMs: number;
  migrationPending?: boolean;
  fetchError?: string | null;
}

type TrackerFilter = "all" | "upcoming" | "deadlines" | "ended_cancelled";

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "TBA";
  try {
    return new Intl.DateTimeFormat("en-US", {
      weekday: "short",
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

function getDeadlineCountdownLabel(
  iso: string | null | undefined,
  nowMs: number
): string | null {
  if (!iso) return null;
  const targetMs = new Date(iso).getTime();
  if (!Number.isFinite(targetMs)) return null;
  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) return "Passed";
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  if (hours < 24) {
    return hours <= 1 ? "Within 1 hour" : `In ${hours}h`;
  }
  const days = Math.ceil(hours / 24);
  return days === 1 ? "Tomorrow" : `In ${days} days`;
}

function getEventStatusStyle(status: string): string {
  switch (status) {
    case "published":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "cancelled":
      return "bg-red-50 text-red-700 border-red-200";
    case "completed":
      return "bg-slate-100 text-slate-700 border-slate-200";
    default:
      return "bg-amber-50 text-amber-800 border-amber-200";
  }
}

function getSafeExternalHref(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:"
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}

export default function TrackedEventsClient({
  initialTrackedEvents,
  initialNotifications,
  initialUnreadCount,
  initialSelectedEventId = null,
  nowMs,
  migrationPending = false,
  fetchError = null,
}: TrackedEventsClientProps) {
  const router = useRouter();

  const [trackedEvents, setTrackedEvents] =
    useState<TrackedEventItem[]>(initialTrackedEvents);
  const [notifications, setNotifications] =
    useState<AppNotification[]>(initialNotifications);
  const [unreadCount, setUnreadCount] = useState<number>(initialUnreadCount);

  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<TrackerFilter>("all");
  const [untrackingId, setUntrackingId] = useState<string | null>(null);

  // Personal note editing state per event
  const [editingNoteEventId, setEditingNoteEventId] = useState<string | null>(
    null
  );
  const [noteDraft, setNoteDraft] = useState("");
  const [savingNoteEventId, setSavingNoteEventId] = useState<string | null>(
    null
  );

  // Event Details modal
  const [detailEventId, setDetailEventId] = useState<string | null>(null);

  // AI Assistant state
  const [assistantEventId, setAssistantEventId] = useState<string>(() => {
    if (
      initialSelectedEventId &&
      initialTrackedEvents.some((t) => t.event_id === initialSelectedEventId)
    ) {
      return initialSelectedEventId;
    }
    return initialTrackedEvents[0]?.event_id ?? "";
  });
  const [assistantQuestion, setAssistantQuestion] = useState("");
  const [assistantLoading, setAssistantLoading] = useState(false);
  const [assistantError, setAssistantError] = useState<string | null>(null);
  const [assistantRepliesByEvent, setAssistantRepliesByEvent] = useState<
    Record<string, TrackerAssistantReply>
  >({});

  const [markingAllRead, setMarkingAllRead] = useState(false);
  const [busyNotifId, setBusyNotifId] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const activeAssistantReply = assistantEventId
    ? assistantRepliesByEvent[assistantEventId] ?? null
    : null;

  const selectedDetailItem = useMemo(
    () => trackedEvents.find((item) => item.event_id === detailEventId) ?? null,
    [trackedEvents, detailEventId]
  );

  const selectedAssistantItem = useMemo(
    () =>
      trackedEvents.find((item) => item.event_id === assistantEventId) ?? null,
    [trackedEvents, assistantEventId]
  );

  const metrics = useMemo(() => {
    let upcomingDeadlines = 0;
    let totalChanges = 0;

    for (const item of trackedEvents) {
      totalChanges += item.recent_changes.length;
      const ev = item.event;
      if (!ev || ev.status === "cancelled" || ev.status === "completed") {
        continue;
      }
      const deadlineIso = ev.registration_deadline_at || ev.start_at;
      const ts = new Date(deadlineIso).getTime();
      if (Number.isFinite(ts) && ts >= nowMs) {
        upcomingDeadlines += 1;
      }
    }

    return {
      trackedCount: trackedEvents.length,
      upcomingDeadlines,
      unreadAlerts: unreadCount,
      recentChangesCount: totalChanges,
    };
  }, [trackedEvents, unreadCount, nowMs]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return trackedEvents.filter((item) => {
      const ev = item.event;
      if (!ev) return false;

      if (q) {
        const hay = `${ev.title} ${ev.category} ${ev.location || ""} ${
          ev.organizer?.full_name || ""
        } ${item.personal_note || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      const startMs = new Date(ev.start_at).getTime();
      const endMs = new Date(ev.end_at).getTime();
      const deadlineMs = ev.registration_deadline_at
        ? new Date(ev.registration_deadline_at).getTime()
        : null;

      if (activeFilter === "upcoming") {
        return (
          ev.status === "published" &&
          Number.isFinite(endMs) &&
          endMs >= nowMs
        );
      }

      if (activeFilter === "deadlines") {
        const sevenDaysMs = nowMs + 7 * 24 * 60 * 60 * 1000;
        const nextCheckMs =
          deadlineMs && Number.isFinite(deadlineMs) ? deadlineMs : startMs;
        return (
          ev.status === "published" &&
          Number.isFinite(nextCheckMs) &&
          nextCheckMs >= nowMs &&
          nextCheckMs <= sevenDaysMs
        );
      }

      if (activeFilter === "ended_cancelled") {
        return (
          ev.status === "cancelled" ||
          ev.status === "completed" ||
          (Number.isFinite(endMs) && endMs < nowMs)
        );
      }

      return true;
    });
  }, [trackedEvents, searchQuery, activeFilter, nowMs]);

  const handleUntrack = async (eventId: string, title: string) => {
    if (untrackingId) return;
    setUntrackingId(eventId);
    setFeedback(null);

    try {
      const res = await untrackEventAction(eventId);
      if (res.error) {
        setFeedback({ type: "error", message: res.error.message });
        return;
      }

      const remaining = trackedEvents.filter((t) => t.event_id !== eventId);
      setTrackedEvents(remaining);
      if (assistantEventId === eventId) {
        setAssistantEventId(remaining[0]?.event_id ?? "");
      }
      if (detailEventId === eventId) {
        setDetailEventId(null);
      }
      setFeedback({
        type: "success",
        message: `Stopped tracking "${title}".`,
      });
      router.refresh();
    } finally {
      setUntrackingId(null);
    }
  };

  const handleStartNoteEdit = (item: TrackedEventItem) => {
    setEditingNoteEventId(item.event_id);
    setNoteDraft(item.personal_note ?? "");
    setFeedback(null);
  };

  const handleSaveNote = async (eventId: string) => {
    if (savingNoteEventId) return;
    setSavingNoteEventId(eventId);
    setFeedback(null);

    try {
      const res = await updateTrackedNoteAction(eventId, noteDraft);
      if (res.error || !res.data) {
        setFeedback({
          type: "error",
          message: res.error?.message || "Failed to save reminder note.",
        });
        return;
      }

      setTrackedEvents((prev) =>
        prev.map((item) =>
          item.event_id === eventId
            ? { ...item, personal_note: res.data?.personal_note ?? null }
            : item
        )
      );
      setEditingNoteEventId(null);
      setFeedback({
        type: "success",
        message: "Reminder note updated.",
      });
    } finally {
      setSavingNoteEventId(null);
    }
  };

  const handleAskAssistant = async (
    intent: AssistantPresetIntent,
    overrideQuestion?: string
  ) => {
    if (!assistantEventId || assistantLoading) return;
    const customQ = (overrideQuestion ?? assistantQuestion).trim();
    if (intent === "custom" && !customQ) {
      setAssistantError("Enter a question about this event first.");
      return;
    }

    setAssistantLoading(true);
    setAssistantError(null);

    try {
      const res = await fetch("/api/participant/tracker-assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId: assistantEventId,
          intent,
          question: intent === "custom" ? customQ : undefined,
        }),
      });

      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        setAssistantError(
          payload?.error || "Unable to analyze this event right now."
        );
        return;
      }

      const reply = payload as TrackerAssistantReply;
      setAssistantRepliesByEvent((prev) => ({
        ...prev,
        [assistantEventId]: reply,
      }));
      if (intent === "custom") {
        setAssistantQuestion("");
      }
    } catch {
      setAssistantError("Network error while contacting Event Tracker AI.");
    } finally {
      setAssistantLoading(false);
    }
  };

  const handleMarkNotificationRead = async (notif: AppNotification) => {
    if (notif.event_id && trackedEvents.some((t) => t.event_id === notif.event_id)) {
      setAssistantEventId(notif.event_id);
    }
    if (notif.is_read || busyNotifId) return;

    setBusyNotifId(notif.id);
    try {
      const res = await markNotificationReadAction(notif.id);
      if (res.data) {
        setNotifications((prev) =>
          prev.map((n) => (n.id === notif.id ? { ...n, is_read: true } : n))
        );
        setUnreadCount((c) => Math.max(0, c - 1));
      }
    } finally {
      setBusyNotifId(null);
    }
  };

  const handleMarkAllRead = async () => {
    if (markingAllRead || unreadCount === 0) return;
    setMarkingAllRead(true);
    try {
      const res = await markAllNotificationsReadAction();
      if (res.data) {
        setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
        setUnreadCount(0);
      }
    } finally {
      setMarkingAllRead(false);
    }
  };

  return (
    <main className="flex-1 py-8 sm:py-10 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full space-y-8">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#1B1838] via-[#302063] to-[#2563EB] p-6 sm:p-8 lg:p-10 text-white shadow-xl">
        <div
          aria-hidden="true"
          className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-blue-400/20 blur-3xl pointer-events-none"
        />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 backdrop-blur-md border border-white/20 text-xs font-semibold tracking-wide text-blue-100">
              <Sparkles className="w-3.5 h-3.5 text-blue-300" />
              <span>Personal Event Tracker AI</span>
            </div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight">
              Track Deadlines, Live Updates & AI Insights
            </h1>
            <p className="text-sm sm:text-base text-blue-100/90 leading-relaxed">
              Follow events before or after registering, catch schedule or venue
              changes automatically, and ask our database-grounded assistant any
              question about your tracked events.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link
              href="/explore"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-full text-xs sm:text-sm font-bold text-[#1B1838] bg-white hover:bg-blue-50 transition-all shadow-lg active:scale-95"
            >
              <span>Browse Events to Track</span>
              <ArrowRight className="w-4 h-4 text-blue-600" />
            </Link>
            <Link
              href="/participant/my-registrations"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-full text-xs sm:text-sm font-semibold text-white bg-white/10 hover:bg-white/20 border border-white/20 transition-all"
            >
              <span>My Registrations</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Migration Notice */}
      {migrationPending && (
        <div
          role="status"
          className="rounded-2xl border border-amber-200 bg-amber-50/90 p-4 sm:p-5 flex items-start gap-3 text-amber-900"
        >
          <Info className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs sm:text-sm">
            <p className="font-bold">
              Event Tracker database migration pending
            </p>
            <p className="text-amber-800">
              Apply{" "}
              <code className="px-1.5 py-0.5 rounded bg-amber-100 font-mono text-xs">
                supabase/migrations/20261211050000_event_tracker_and_notifications.sql
              </code>{" "}
              to enable tracked events, automatic change detection triggers, and
              notifications in Supabase.
            </p>
          </div>
        </div>
      )}

      {/* Feedback / Fetch Error */}
      {feedback && (
        <div
          role="status"
          className={`rounded-2xl border px-4 py-3 text-xs sm:text-sm font-medium flex items-center justify-between gap-3 animate-fade-in ${
            feedback.type === "error"
              ? "bg-red-50 border-red-200 text-red-800"
              : "bg-blue-50 border-blue-200 text-blue-900"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "error" ? (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notification banner"
            className="p-1 rounded-lg hover:bg-black/5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {fetchError && !migrationPending ? (
        <div
          role="alert"
          className="bg-white rounded-3xl border border-red-200 p-8 text-center space-y-2 shadow-sm"
        >
          <AlertCircle className="w-8 h-8 text-red-500 mx-auto" />
          <h2 className="text-lg font-bold text-[#242136]">
            Unable to load tracked events
          </h2>
          <p className="text-sm text-[#64607D]">{fetchError}</p>
        </div>
      ) : (
        <>
          {/* Metrics Strip */}
          <section
            aria-label="Tracker summary metrics"
            className="grid grid-cols-2 lg:grid-cols-4 gap-4"
          >
            <div className="rounded-2xl bg-white/90 backdrop-blur-md border border-purple-100 p-4 sm:p-5 shadow-xs">
              <p className="text-xs font-semibold text-[#64607D]">
                Tracked Events
              </p>
              <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold text-[#242136]">
                {metrics.trackedCount}
              </p>
            </div>
            <div className="rounded-2xl bg-white/90 backdrop-blur-md border border-blue-100 p-4 sm:p-5 shadow-xs">
              <p className="text-xs font-semibold text-[#64607D]">
                Upcoming Deadlines
              </p>
              <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold text-blue-600">
                {metrics.upcomingDeadlines}
              </p>
            </div>
            <div className="rounded-2xl bg-white/90 backdrop-blur-md border border-purple-100 p-4 sm:p-5 shadow-xs">
              <p className="text-xs font-semibold text-[#64607D]">
                Unread Alerts
              </p>
              <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold text-[#7543DF]">
                {metrics.unreadAlerts}
              </p>
            </div>
            <div className="rounded-2xl bg-white/90 backdrop-blur-md border border-purple-100 p-4 sm:p-5 shadow-xs">
              <p className="text-xs font-semibold text-[#64607D]">
                Changes Logged
              </p>
              <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold text-[#242136]">
                {metrics.recentChangesCount}
              </p>
            </div>
          </section>

          {/* Main 2-Column Workspace */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
            {/* Left Column: Tracked Events List */}
            <div className="lg:col-span-7 space-y-5">
              {/* Filter & Search Bar */}
              <div className="rounded-2xl bg-white/95 backdrop-blur-md border border-purple-100 p-4 shadow-xs space-y-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#64607D] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search tracked events, venues, or notes..."
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-purple-100 bg-[#FAF8FE] text-sm text-[#242136] placeholder:text-[#64607D]/70 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { key: "all", label: "All Tracked" },
                      { key: "upcoming", label: "Upcoming" },
                      { key: "deadlines", label: "Next 7 Days" },
                      { key: "ended_cancelled", label: "Ended / Cancelled" },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setActiveFilter(tab.key)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                        activeFilter === tab.key
                          ? "bg-blue-600 text-white shadow-xs"
                          : "bg-[#FAF8FE] text-[#64607D] hover:text-blue-700 border border-purple-100"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Event Cards */}
              {filteredEvents.length === 0 ? (
                <div className="rounded-3xl bg-white/95 border border-purple-100 p-8 sm:p-10 text-center space-y-4 shadow-xs">
                  <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 mx-auto flex items-center justify-center">
                    <BookmarkCheck className="w-6 h-6" />
                  </div>
                  <div className="space-y-1.5 max-w-md mx-auto">
                    <h2 className="text-lg font-bold text-[#242136]">
                      {trackedEvents.length === 0
                        ? "No tracked events yet"
                        : "No events match your current filter"}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#64607D]">
                      {trackedEvents.length === 0
                        ? "Click Track on any event in Explore Events to monitor deadlines, catch schedule or venue updates, and ask AI questions."
                        : "Try clearing your search or switching back to All Tracked."}
                    </p>
                  </div>
                  {trackedEvents.length === 0 && (
                    <Link
                      href="/explore"
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs sm:text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 transition-colors shadow-xs"
                    >
                      <span>Explore Events</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredEvents.map((item) => {
                    const ev = item.event!;
                    const deadlineTarget =
                      ev.registration_deadline_at || ev.start_at;
                    const countdown = getDeadlineCountdownLabel(
                      deadlineTarget,
                      nowMs
                    );
                    const isAssistantSelected =
                      assistantEventId === item.event_id;
                    const latestChange = item.recent_changes[0] ?? null;
                    const isEditingNote =
                      editingNoteEventId === item.event_id;

                    return (
                      <article
                        key={item.id}
                        className={`rounded-3xl bg-white/95 backdrop-blur-md border transition-all p-5 sm:p-6 shadow-xs space-y-4 ${
                          isAssistantSelected
                            ? "border-blue-400 ring-2 ring-blue-500/15"
                            : "border-purple-100 hover:border-blue-200"
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row gap-4">
                          {ev.image_url ? (
                            <div className="relative w-full sm:w-32 h-36 sm:h-28 rounded-2xl overflow-hidden bg-purple-50 shrink-0">
                              <Image
                                src={ev.image_url}
                                alt={ev.title}
                                fill
                                className="object-cover"
                              />
                            </div>
                          ) : (
                            <div className="w-full sm:w-32 h-24 sm:h-28 rounded-2xl bg-gradient-to-br from-[#F4F0FF] to-blue-50 border border-purple-100 flex items-center justify-center shrink-0">
                              <Calendar className="w-7 h-7 text-[#7543DF]/60" />
                            </div>
                          )}

                          <div className="min-w-0 flex-1 space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border capitalize ${getEventStatusStyle(
                                  ev.status
                                )}`}
                              >
                                {ev.status}
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#F4F0FF] text-[#7543DF]">
                                {ev.category}
                              </span>
                              {item.registration_status && (
                                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 capitalize">
                                  {item.registration_status}
                                </span>
                              )}
                              {countdown && ev.status === "published" && (
                                <span className="ml-auto inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                                  <Clock className="w-3 h-3" />
                                  <span>{countdown}</span>
                                </span>
                              )}
                            </div>

                            <h2 className="text-base sm:text-lg font-bold text-[#242136] leading-snug">
                              {ev.title}
                            </h2>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-[#64607D]">
                              <div className="flex items-center gap-1.5 truncate">
                                <Calendar className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                <span className="truncate">
                                  {formatDateTime(ev.start_at)}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 truncate">
                                {ev.event_type === "online" ? (
                                  <Laptop className="w-3.5 h-3.5 text-[#7543DF] shrink-0" />
                                ) : (
                                  <MapPin className="w-3.5 h-3.5 text-[#7543DF] shrink-0" />
                                )}
                                <span className="truncate">
                                  {ev.event_type === "online"
                                    ? "Online Session"
                                    : ev.location || "Venue TBA"}
                                </span>
                              </div>
                            </div>

                            {ev.registration_deadline_at && (
                              <p className="text-[11px] font-semibold text-blue-700">
                                Registration deadline:{" "}
                                {formatDateTime(ev.registration_deadline_at)}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Recent Detected Change */}
                        {latestChange && (
                          <div className="rounded-2xl bg-blue-50/70 border border-blue-200/80 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-blue-950">
                            <History className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                            <div className="min-w-0 flex-1">
                              <span className="font-bold">Latest update: </span>
                              <span>{latestChange.change_summary}</span>
                            </div>
                          </div>
                        )}

                        {/* Personal Note */}
                        <div className="rounded-2xl bg-[#FAF8FE] border border-purple-100/80 p-3 space-y-2">
                          {isEditingNote ? (
                            <div className="space-y-2">
                              <textarea
                                value={noteDraft}
                                onChange={(e) => setNoteDraft(e.target.value)}
                                maxLength={TRACKER_NOTE_MAX_LENGTH}
                                rows={2}
                                placeholder="Add a private reminder (e.g. prepare laptop setup, submit form before Friday)..."
                                className="w-full rounded-xl border border-purple-200 bg-white px-3 py-2 text-xs text-[#242136] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                              />
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] text-[#64607D]">
                                  {noteDraft.length}/{TRACKER_NOTE_MAX_LENGTH}
                                </span>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setEditingNoteEventId(null)}
                                    className="px-3 py-1 rounded-full text-xs font-semibold text-[#64607D] hover:bg-purple-100/50"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleSaveNote(item.event_id)
                                    }
                                    disabled={
                                      savingNoteEventId === item.event_id
                                    }
                                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60"
                                  >
                                    {savingNoteEventId === item.event_id ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Save className="w-3 h-3" />
                                    )}
                                    <span>Save Note</span>
                                  </button>
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-start justify-between gap-3">
                              <p className="text-xs text-[#64607D]">
                                <span className="font-semibold text-[#242136]">
                                  Reminder note:{" "}
                                </span>
                                {item.personal_note || "No reminder note yet."}
                              </p>
                              <button
                                type="button"
                                onClick={() => handleStartNoteEdit(item)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#7543DF] hover:text-[#6332C9] shrink-0"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>
                                  {item.personal_note ? "Edit" : "Add note"}
                                </span>
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Actions Footer */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setAssistantEventId(item.event_id);
                                setAssistantError(null);
                              }}
                              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold transition-all ${
                                isAssistantSelected
                                  ? "bg-blue-600 text-white shadow-xs"
                                  : "bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200"
                              }`}
                            >
                              <Bot className="w-3.5 h-3.5" />
                              <span>Ask AI Assistant</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setDetailEventId(item.event_id)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold bg-[#FAF8FE] text-[#242136] hover:bg-[#F4F0FF] border border-purple-100 transition-colors"
                            >
                              <Eye className="w-3.5 h-3.5 text-[#7543DF]" />
                              <span>Details</span>
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              void handleUntrack(item.event_id, ev.title)
                            }
                            disabled={untrackingId === item.event_id}
                            className="inline-flex items-center gap-1 px-3 py-2 rounded-full text-xs font-semibold text-red-600 hover:bg-red-50 border border-transparent hover:border-red-200 transition-colors disabled:opacity-50"
                          >
                            {untrackingId === item.event_id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                            <span>Untrack</span>
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right Column: AI Event Assistant + Notification Feed */}
            <aside className="lg:col-span-5 space-y-6 lg:sticky lg:top-24">
              {/* AI Assistant Card */}
              <div className="rounded-3xl bg-white/95 backdrop-blur-md border border-blue-200/80 shadow-md overflow-hidden">
                <div className="px-5 py-4 bg-gradient-to-r from-[#302063] to-blue-600 text-white flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center">
                      <Bot className="w-4 h-4 text-blue-100" />
                    </div>
                    <div>
                      <h2 className="text-sm font-bold leading-tight">
                        Event Tracker AI Assistant
                      </h2>
                      <p className="text-[11px] text-blue-100/90">
                        Strictly grounded in Supabase event records
                      </p>
                    </div>
                  </div>
                </div>

                <div className="p-5 space-y-4">
                  {trackedEvents.length === 0 ? (
                    <p className="text-xs text-[#64607D]">
                      Track an event from Explore Events to unlock AI summaries,
                      deadline checks, and grounded Q&A.
                    </p>
                  ) : (
                    <>
                      <div className="space-y-1.5">
                        <label
                          htmlFor="tracker-ai-event-select"
                          className="block text-[11px] font-bold uppercase tracking-wider text-[#64607D]"
                        >
                          Selected Event
                        </label>
                        <select
                          id="tracker-ai-event-select"
                          value={assistantEventId}
                          onChange={(e) => {
                            setAssistantEventId(e.target.value);
                            setAssistantError(null);
                          }}
                          className="w-full rounded-xl border border-purple-100 bg-[#FAF8FE] px-3 py-2.5 text-xs font-semibold text-[#242136] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                        >
                          {trackedEvents.map((item) => (
                            <option key={item.event_id} value={item.event_id}>
                              {item.event?.title ?? "Tracked Event"}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Quick Presets */}
                      <div className="flex flex-wrap gap-2">
                        {(
                          [
                            { intent: "summary", label: "Summarize Event" },
                            {
                              intent: "schedule_deadlines",
                              label: "Schedule & Deadlines",
                            },
                            {
                              intent: "recent_updates",
                              label: "Recent Updates",
                            },
                          ] as const
                        ).map((preset) => (
                          <button
                            key={preset.intent}
                            type="button"
                            disabled={assistantLoading || !assistantEventId}
                            onClick={() =>
                              void handleAskAssistant(preset.intent)
                            }
                            className="px-3 py-1.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 transition-colors disabled:opacity-50"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>

                      {/* Custom Question Input */}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleAskAssistant("custom");
                        }}
                        className="flex items-center gap-2"
                      >
                        <input
                          type="text"
                          value={assistantQuestion}
                          onChange={(e) => setAssistantQuestion(e.target.value)}
                          maxLength={500}
                          placeholder={`Ask about ${
                            selectedAssistantItem?.event?.title
                              ?.slice(0, 28)
                              .trim() || "this event"
                          }...`}
                          className="flex-1 rounded-xl border border-purple-100 bg-[#FAF8FE] px-3.5 py-2.5 text-xs text-[#242136] placeholder:text-[#64607D]/70 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                        />
                        <button
                          type="submit"
                          disabled={
                            assistantLoading ||
                            !assistantEventId ||
                            !assistantQuestion.trim()
                          }
                          aria-label="Ask Event Tracker AI"
                          className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors shrink-0"
                        >
                          {assistantLoading ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Send className="w-4 h-4" />
                          )}
                        </button>
                      </form>

                      {assistantError && (
                        <div
                          role="alert"
                          className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700"
                        >
                          {assistantError}
                        </div>
                      )}

                      {/* Grounded Reply Box */}
                      {assistantLoading ? (
                        <div className="rounded-2xl bg-[#FAF8FE] border border-purple-100 p-4 flex items-center gap-2.5 text-xs text-[#64607D]">
                          <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                          <span>
                            Analyzing verified event, schedule, and update records...
                          </span>
                        </div>
                      ) : activeAssistantReply ? (
                        <div className="rounded-2xl bg-[#FAF8FE] border border-blue-100 p-4 space-y-3 animate-fade-in">
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-bold text-blue-700 inline-flex items-center gap-1">
                              <Sparkles className="w-3.5 h-3.5" />
                              {activeAssistantReply.mode === "gemini_grounded"
                                ? "Gemini Grounded Answer"
                                : "Verified Database Answer"}
                            </span>
                            <span className="text-[#64607D]">
                              {activeAssistantReply.grounded_facts_count} DB fields
                            </span>
                          </div>

                          <p className="text-xs sm:text-[13px] text-[#242136] leading-relaxed whitespace-pre-line">
                            {activeAssistantReply.answer}
                          </p>

                          {activeAssistantReply.highlights.length > 0 && (
                            <ul className="space-y-1 pt-2 border-t border-purple-100/80">
                              {activeAssistantReply.highlights.map(
                                (point, idx) => (
                                  <li
                                    key={idx}
                                    className="text-[11px] text-[#64607D] flex items-start gap-1.5"
                                  >
                                    <span className="text-blue-600 font-bold">
                                      •
                                    </span>
                                    <span>{point}</span>
                                  </li>
                                )
                              )}
                            </ul>
                          )}
                        </div>
                      ) : (
                        <p className="text-[11px] text-[#64607D]">
                          Choose a quick action above or ask about venue, timing,
                          capacity, deadlines, or organizer updates.
                        </p>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Notifications Center Card */}
              <div className="rounded-3xl bg-white/95 backdrop-blur-md border border-purple-100 shadow-xs overflow-hidden">
                <div className="px-5 py-3.5 bg-[#FAF8FE] border-b border-purple-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Bell className="w-4 h-4 text-blue-600" />
                    <h2 className="text-sm font-bold text-[#242136]">
                      In-App Notifications
                    </h2>
                    {unreadCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-600 text-white">
                        {unreadCount}
                      </span>
                    )}
                  </div>

                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleMarkAllRead()}
                      disabled={markingAllRead}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 disabled:opacity-50"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      <span>Mark all read</span>
                    </button>
                  )}
                </div>

                <div className="max-h-96 overflow-y-auto divide-y divide-purple-50">
                  {notifications.length === 0 ? (
                    <div className="p-6 text-center space-y-1">
                      <p className="text-xs font-semibold text-[#242136]">
                        No notifications yet
                      </p>
                      <p className="text-[11px] text-[#64607D]">
                        When an organizer updates a tracked event&apos;s date,
                        venue, format, deadline, or status, alerts appear here.
                      </p>
                    </div>
                  ) : (
                    notifications.map((notif) => (
                      <div
                        key={notif.id}
                        className={`p-4 flex items-start gap-3 transition-colors ${
                          notif.is_read ? "bg-white" : "bg-blue-50/40"
                        }`}
                      >
                        <span
                          className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                            notif.is_read ? "bg-slate-300" : "bg-blue-600"
                          }`}
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-bold text-[#242136]">
                              {notif.title}
                            </p>
                            {!notif.is_read && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleMarkNotificationRead(notif)
                                }
                                disabled={busyNotifId === notif.id}
                                className="text-[11px] font-semibold text-blue-600 hover:underline shrink-0"
                              >
                                Mark read
                              </button>
                            )}
                          </div>
                          <p className="text-xs text-[#64607D]">
                            {notif.message}
                          </p>
                          <p className="text-[10px] text-[#64607D]/80">
                            {formatDateTime(notif.created_at)}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </aside>
          </section>
        </>
      )}

      {/* Event Details Modal */}
      {selectedDetailItem && selectedDetailItem.event && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="tracked-detail-title"
          className="fixed inset-0 z-50 bg-[#1B1838]/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-3xl border border-purple-100 shadow-2xl max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden animate-fade-in">
            <div className="px-6 py-4 bg-[#FAF8FE] border-b border-purple-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border capitalize ${getEventStatusStyle(
                    selectedDetailItem.event.status
                  )}`}
                >
                  {selectedDetailItem.event.status}
                </span>
                <span className="text-xs font-semibold text-[#7543DF] truncate">
                  {selectedDetailItem.event.category}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDetailEventId(null)}
                aria-label="Close event details"
                className="p-1.5 rounded-full text-[#64607D] hover:bg-purple-100/60"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              {selectedDetailItem.event.image_url && (
                <div className="relative w-full h-52 rounded-2xl overflow-hidden bg-purple-50">
                  <Image
                    src={selectedDetailItem.event.image_url}
                    alt={selectedDetailItem.event.title}
                    fill
                    className="object-cover"
                  />
                </div>
              )}

              <div className="space-y-2">
                <h2
                  id="tracked-detail-title"
                  className="text-xl font-extrabold text-[#242136]"
                >
                  {selectedDetailItem.event.title}
                </h2>
                {selectedDetailItem.event.organizer?.full_name && (
                  <p className="text-xs font-semibold text-[#64607D]">
                    Organized by {selectedDetailItem.event.organizer.full_name}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-[#FAF8FE] p-4 rounded-2xl border border-purple-100">
                <div>
                  <span className="font-bold text-[#242136] block">Starts</span>
                  <span className="text-[#64607D]">
                    {formatDateTime(selectedDetailItem.event.start_at)}
                  </span>
                </div>
                <div>
                  <span className="font-bold text-[#242136] block">Ends</span>
                  <span className="text-[#64607D]">
                    {formatDateTime(selectedDetailItem.event.end_at)}
                  </span>
                </div>
                <div>
                  <span className="font-bold text-[#242136] block">
                    Format & Venue
                  </span>
                  <span className="text-[#64607D] capitalize">
                    {selectedDetailItem.event.event_type} •{" "}
                    {selectedDetailItem.event.location || "Online / TBA"}
                  </span>
                </div>
                <div>
                  <span className="font-bold text-[#242136] block">
                    Registration Deadline
                  </span>
                  <span className="text-[#64607D]">
                    {selectedDetailItem.event.registration_deadline_at
                      ? formatDateTime(
                          selectedDetailItem.event.registration_deadline_at
                        )
                      : "Not specified"}
                  </span>
                </div>
              </div>

              {selectedDetailItem.event.description && (
                <div className="space-y-1.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#64607D]">
                    About This Event
                  </h3>
                  <p className="text-sm text-[#242136] leading-relaxed whitespace-pre-line">
                    {selectedDetailItem.event.description}
                  </p>
                </div>
              )}

              {selectedDetailItem.recent_changes.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#64607D] flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5 text-blue-600" />
                    <span>Detected Change History</span>
                  </h3>
                  <div className="space-y-2">
                    {selectedDetailItem.recent_changes.map((chg) => (
                      <div
                        key={chg.id}
                        className="rounded-xl bg-blue-50/70 border border-blue-100 p-3 text-xs space-y-0.5"
                      >
                        <p className="font-semibold text-blue-950">
                          {chg.change_summary}
                        </p>
                        <p className="text-[11px] text-blue-700/80">
                          {formatDateTime(chg.created_at)}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedDetailItem.announcements.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#64607D] flex items-center gap-1.5">
                    <Megaphone className="w-3.5 h-3.5 text-[#7543DF]" />
                    <span>Organizer Announcements</span>
                  </h3>
                  <div className="space-y-2">
                    {selectedDetailItem.announcements.map((ann) => (
                      <div
                        key={ann.id}
                        className="rounded-xl bg-[#FAF8FE] border border-purple-100 p-3 text-xs space-y-1"
                      >
                        <p className="font-bold text-[#242136]">{ann.title}</p>
                        <p className="text-[#64607D] whitespace-pre-line">
                          {ann.message}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 py-4 bg-[#FAF8FE] border-t border-purple-100 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  setAssistantEventId(selectedDetailItem.event_id);
                  setDetailEventId(null);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 transition-colors"
              >
                <Bot className="w-3.5 h-3.5" />
                <span>Ask AI About This Event</span>
              </button>

              {(() => {
                const extHref = getSafeExternalHref(
                  selectedDetailItem.event?.registration_url
                );
                if (
                  selectedDetailItem.event?.registration_type === "external" &&
                  extHref
                ) {
                  return (
                    <a
                      href={extHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold bg-[#7543DF] text-white hover:bg-[#6332C9] transition-colors"
                    >
                      <span>External Registration</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  );
                }
                return (
                  <Link
                    href="/explore"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold bg-[#7543DF] text-white hover:bg-[#6332C9] transition-colors"
                  >
                    <span>Manage in Explore</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
