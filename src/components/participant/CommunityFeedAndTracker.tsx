"use client";

import Link from "next/link";
import {
  ArrowRight,
  BellRing,
  BookmarkCheck,
  Bot,
  CalendarClock,
  CheckCircle2,
  History,
  Megaphone,
} from "lucide-react";
import type { EventAnnouncement } from "@/types/announcement";
import type { EventRegistrationWithEvent } from "@/types/registration";
import type { TrackedEventItem } from "@/types/tracker";

interface CommunityFeedAndTrackerProps {
  registrations: EventRegistrationWithEvent[];
  announcementsByEvent: Record<string, EventAnnouncement[]>;
  trackedEvents: TrackedEventItem[];
  nowMs: number;
  onSelectEvent: (eventId: string) => void;
  formatAnnouncementDate: (iso: string) => string;
}

interface TimelineEntry {
  id: string;
  kind: "announcement" | "change" | "registration" | "deadline";
  badge: string;
  badgeStyle: string;
  dotStyle: string;
  eventTitle: string;
  headline: string;
  detail: string;
  timestampIso: string;
  eventId: string;
  canOpenModal: boolean;
}

function getDeadlineBadge(iso: string | null | undefined, nowMs: number): string | null {
  if (!iso) return null;
  const targetMs = new Date(iso).getTime();
  if (!Number.isFinite(targetMs)) return null;
  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) return "Passed";
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  if (hours < 24) return hours <= 1 ? "Within 1h" : `In ${hours}h`;
  const days = Math.ceil(hours / 24);
  return days === 1 ? "Tomorrow" : `In ${days} days`;
}

/**
 * Sections E & F — Vertical Community Updates Timeline + Event Tracker AI Deck.
 */
export default function CommunityFeedAndTracker({
  registrations,
  announcementsByEvent,
  trackedEvents,
  nowMs,
  onSelectEvent,
  formatAnnouncementDate,
}: CommunityFeedAndTrackerProps) {
  const registeredEventIds = new Set(registrations.map((r) => r.event_id));
  const eventTitleById = new Map<string, string>();
  for (const reg of registrations) {
    if (reg.event) eventTitleById.set(reg.event.id, reg.event.title);
  }
  for (const tracked of trackedEvents) {
    if (tracked.event) eventTitleById.set(tracked.event.id, tracked.event.title);
  }

  const timelineEntries: TimelineEntry[] = [];

  // 1. Recent Organizer Announcements
  for (const [eventId, list] of Object.entries(announcementsByEvent)) {
    const eventTitle = eventTitleById.get(eventId) || "Community Event";
    for (const ann of list) {
      timelineEntries.push({
        id: `ann-${ann.id}`,
        kind: "announcement",
        badge: "Announcement",
        badgeStyle: "bg-[#173C91]/10 text-[#173C91]",
        dotStyle: "bg-[#173C91]",
        eventTitle,
        headline: ann.title,
        detail: ann.message,
        timestampIso: ann.created_at,
        eventId,
        canOpenModal: registeredEventIds.has(eventId),
      });
    }
  }

  // 2. Detected Event Changes from Tracker
  for (const item of trackedEvents) {
    const eventTitle = item.event?.title || "Tracked Event";
    for (const chg of item.recent_changes) {
      timelineEntries.push({
        id: `chg-${chg.id}`,
        kind: "change",
        badge: "Event Change",
        badgeStyle: "bg-[#2563EB]/12 text-[#2563EB]",
        dotStyle: "bg-[#2563EB]",
        eventTitle,
        headline: "Organizer update detected",
        detail: chg.change_summary,
        timestampIso: chg.created_at,
        eventId: item.event_id,
        canOpenModal: registeredEventIds.has(item.event_id),
      });
    }

    // 3. Upcoming Registration Deadline Alerts
    if (item.event?.registration_deadline_at && item.event.status === "published") {
      const deadlineMs = new Date(item.event.registration_deadline_at).getTime();
      if (Number.isFinite(deadlineMs) && deadlineMs >= nowMs) {
        const badgeLabel = getDeadlineBadge(
          item.event.registration_deadline_at,
          nowMs
        );
        timelineEntries.push({
          id: `ddl-${item.event_id}`,
          kind: "deadline",
          badge: badgeLabel ? `Deadline • ${badgeLabel}` : "Deadline",
          badgeStyle: "bg-amber-100 text-amber-900",
          dotStyle: "bg-amber-500",
          eventTitle,
          headline: "Upcoming registration cutoff",
          detail: `Registration closes ${formatAnnouncementDate(
            item.event.registration_deadline_at
          )}.`,
          timestampIso: item.event.registration_deadline_at,
          eventId: item.event_id,
          canOpenModal: registeredEventIds.has(item.event_id),
        });
      }
    }
  }

  // 4. Recent Registration Updates
  for (const reg of registrations) {
    if (!reg.event) continue;
    const isWaitlist = reg.status === "waitlisted";
    if (reg.status !== "registered" && !isWaitlist) continue;
    const ts =
      (isWaitlist ? reg.waitlisted_at : reg.registered_at) || reg.created_at;
    timelineEntries.push({
      id: `reg-${reg.id}`,
      kind: "registration",
      badge: isWaitlist ? "Waitlist Update" : "Registration",
      badgeStyle: isWaitlist
        ? "bg-amber-100 text-amber-900"
        : "bg-[#737B45]/14 text-[#5B6334]",
      dotStyle: isWaitlist ? "bg-amber-500" : "bg-[#737B45]",
      eventTitle: reg.event.title,
      headline: isWaitlist
        ? "Added to waitlist queue"
        : "Seat confirmed",
      detail: isWaitlist
        ? "You will be promoted automatically if a registered participant cancels."
        : "Your seat is confirmed for this event.",
      timestampIso: ts,
      eventId: reg.event_id,
      canOpenModal: true,
    });
  }

  const sortedTimeline = timelineEntries
    .sort(
      (a, b) =>
        new Date(b.timestampIso).getTime() - new Date(a.timestampIso).getTime()
    )
    .slice(0, 6);

  const highlightedTracked = [...trackedEvents]
    .filter((t) => t.event !== null)
    .sort((a, b) => {
      const aTarget =
        a.event?.registration_deadline_at || a.event?.start_at || a.created_at;
      const bTarget =
        b.event?.registration_deadline_at || b.event?.start_at || b.created_at;
      return new Date(aTarget).getTime() - new Date(bTarget).getTime();
    })
    .slice(0, 3);

  const totalChanges = trackedEvents.reduce(
    (sum, t) => sum + t.recent_changes.length,
    0
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      {/* Section E — Community Updates Timeline (6 cols) */}
      <section
        aria-label="Community updates timeline"
        className="lg:col-span-6 glass-apple-card rounded-[2.25rem] p-6 sm:p-8 flex flex-col justify-between gap-6"
      >
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#173C91]/10 text-[#173C91] flex items-center justify-center">
                <BellRing className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#737B45]">
                  Live Feed
                </span>
                <h2 className="text-xl sm:text-2xl font-bold text-[#101B3C] tracking-tight">
                  Community Updates
                </h2>
              </div>
            </div>

            <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#FFF1DF] text-[#173C91]">
              {sortedTimeline.length} recent
            </span>
          </div>

          {sortedTimeline.length > 0 ? (
            <ol className="relative space-y-5 before:content-[''] before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-[2px] before:bg-[#173C91]/12">
              {sortedTimeline.map((entry) => (
                <li key={entry.id} className="relative pl-9">
                  <span
                    aria-hidden="true"
                    className={`absolute left-[5px] top-1.5 w-3.5 h-3.5 rounded-full ring-4 ring-[#FFFCF7] ${entry.dotStyle}`}
                  />

                  <div className="p-4 rounded-2xl bg-[#FFF1DF]/50 hover:bg-[#FFFCF7] border border-[#173C91]/10 transition-colors space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${entry.badgeStyle}`}
                      >
                        {entry.badge}
                      </span>
                      <span
                        suppressHydrationWarning
                        className="text-[11px] text-[#4C5673]"
                      >
                        {formatAnnouncementDate(entry.timestampIso)}
                      </span>
                    </div>

                    <p className="text-xs font-semibold text-[#173C91] truncate">
                      {entry.eventTitle}
                    </p>
                    <h3 className="text-sm font-bold text-[#101B3C]">
                      {entry.headline}
                    </h3>
                    <p className="text-xs text-[#4C5673] line-clamp-2 leading-relaxed">
                      {entry.detail}
                    </p>

                    <div className="pt-1">
                      {entry.canOpenModal ? (
                        <button
                          type="button"
                          onClick={() => onSelectEvent(entry.eventId)}
                          className="text-xs font-bold text-[#173C91] hover:text-[#2563EB] hover:underline cursor-pointer"
                        >
                          View Event Details →
                        </button>
                      ) : (
                        <Link
                          href={`/participant/tracked?event=${entry.eventId}`}
                          className="text-xs font-bold text-[#173C91] hover:text-[#2563EB] hover:underline"
                        >
                          Inspect in Tracker →
                        </Link>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <div className="p-8 rounded-3xl bg-[#FFF1DF]/50 border border-dashed border-[#173C91]/20 text-center space-y-2">
              <Megaphone className="w-7 h-7 text-[#173C91] mx-auto" />
              <h3 className="text-sm font-bold text-[#101B3C]">
                Your update timeline is clear
              </h3>
              <p className="text-xs text-[#4C5673] max-w-sm mx-auto leading-relaxed">
                Organizer announcements, registration confirmations, schedule
                edits, and deadline alerts will appear chronologically here.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Section F — Event Tracker AI Workspace Card (6 cols) */}
      <section
        aria-label="Event Tracker AI area"
        className="lg:col-span-6 relative overflow-hidden rounded-[2.25rem] bg-[#FFFCF7]/90 border border-[#2563EB]/20 p-6 sm:p-8 shadow-[0_24px_60px_-20px_rgba(37,99,235,0.18)] flex flex-col justify-between gap-6"
      >
        <div
          aria-hidden="true"
          className="absolute -top-20 -right-16 w-56 h-56 rounded-full bg-[#2563EB]/10 blur-3xl pointer-events-none"
        />

        <div className="relative z-10 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[#2563EB] text-[#FFFCF7] flex items-center justify-center shadow-md shadow-[#2563EB]/25">
                <Bot className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#2563EB]">
                  Personal AI Assistant
                </span>
                <h2 className="text-xl sm:text-2xl font-bold text-[#101B3C] tracking-tight">
                  Event Tracker AI
                </h2>
              </div>
            </div>

            <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#2563EB]/10 text-[#173C91]">
              {trackedEvents.length} tracked
            </span>
          </div>

          <p className="text-xs sm:text-sm text-[#4C5673] leading-relaxed">
            Monitor schedule, venue, and deadline edits automatically and ask
            database-grounded AI questions about every event you follow.
          </p>

          {/* Mini Metrics Strip */}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3.5 rounded-2xl bg-[#FFF1DF]/70 border border-[#173C91]/10">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#4C5673] block">
                Tracked Events
              </span>
              <span className="text-2xl font-bold text-[#101B3C] mt-0.5 block">
                {trackedEvents.length}
              </span>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#F3F6FF] border border-[#2563EB]/15">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#173C91] block">
                Detected Changes
              </span>
              <span className="text-2xl font-bold text-[#2563EB] mt-0.5 block">
                {totalChanges}
              </span>
            </div>
          </div>

          {/* Upcoming Tracked List */}
          {highlightedTracked.length > 0 ? (
            <div className="space-y-2.5">
              {highlightedTracked.map((item) => {
                const ev = item.event!;
                const targetIso = ev.registration_deadline_at || ev.start_at;
                const countdown = getDeadlineBadge(targetIso, nowMs);
                const latestChange = item.recent_changes[0] ?? null;

                return (
                  <Link
                    key={item.id}
                    href={`/participant/tracked?event=${item.event_id}`}
                    className="block p-4 rounded-2xl bg-[#FFF1DF]/45 hover:bg-[#F3F6FF] border border-[#173C91]/10 hover:border-[#2563EB]/30 transition-all space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#101B3C] truncate">
                        {ev.title}
                      </span>
                      {countdown && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#2563EB]/12 text-[#173C91] shrink-0">
                          <CalendarClock className="w-3 h-3" />
                          <span>{countdown}</span>
                        </span>
                      )}
                    </div>

                    {latestChange ? (
                      <p className="text-xs text-[#173C91] flex items-start gap-1.5">
                        <History className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span className="line-clamp-1">
                          {latestChange.change_summary}
                        </span>
                      </p>
                    ) : (
                      <p className="text-xs text-[#4C5673] inline-flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#737B45]" />
                        <span>No unexpected schedule changes</span>
                      </p>
                    )}
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="p-6 rounded-3xl bg-[#FFF1DF]/55 border border-dashed border-[#2563EB]/30 text-center space-y-2">
              <BookmarkCheck className="w-7 h-7 text-[#2563EB] mx-auto" />
              <p className="text-xs font-bold text-[#101B3C]">
                Start tracking events on Explore
              </p>
              <p className="text-xs text-[#4C5673]">
                Track any published event—even before registering—to watch
                deadlines and chat with Event Tracker AI.
              </p>
            </div>
          )}
        </div>

        <div className="relative z-10 pt-2">
          <Link
            href="/participant/tracked"
            className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-full text-xs sm:text-sm font-semibold text-[#FFFCF7] bg-[#173C91] hover:bg-[#2563EB] shadow-[0_14px_30px_-10px_rgba(23,60,145,0.45)] transition-all active:scale-[0.98]"
          >
            <Bot className="w-4 h-4" />
            <span>Open Event Tracker AI</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </section>
    </div>
  );
}
