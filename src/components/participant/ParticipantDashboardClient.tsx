"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Globe,
  Laptop,
  MapPin,
  Megaphone,
  Users,
  X,
} from "lucide-react";
import type { Event, EventWithOrganizer } from "@/types/event";
import type { EventAnnouncement } from "@/types/announcement";
import type {
  EventRegistrationCounts,
  EventRegistrationWithEvent,
  RegistrationStatus,
} from "@/types/registration";
import type { TrackedEventItem } from "@/types/tracker";
import { getEventTimingState } from "@/lib/events/timing";
import {
  CHARACTER_STORAGE_KEY,
  DEFAULT_CHARACTER_VARIANT,
  type CharacterVariant,
} from "@/lib/characters";
import DashboardHeroSection from "./DashboardHeroSection";
import DashboardStatsGrid from "./DashboardStatsGrid";
import AiExtractorSpotlightCard from "./AiExtractorSpotlightCard";
import UpcomingEventsShowcase from "./UpcomingEventsShowcase";
import CommunityFeedAndTracker from "./CommunityFeedAndTracker";
import DiscoverEventsShowcase from "./DiscoverEventsShowcase";
import RevealSection from "./RevealSection";

interface ParticipantDashboardClientProps {
  userName: string;
  userEmail: string | null;
  initialCharacterVariant?: CharacterVariant;
  registrations: EventRegistrationWithEvent[];
  announcementsByEvent: Record<string, EventAnnouncement[]>;
  countsByEvent: Record<string, EventRegistrationCounts>;
  trackedEvents?: TrackedEventItem[];
  recommendedEvents?: EventWithOrganizer[];
  stats: {
    activeRegistrations: number;
    upcomingRegistered: number;
    waitlisted: number;
    attended: number | null;
  };
  nowMs: number;
  fetchError?: string | null;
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

function getVenueLabel(event: Event): string {
  if (event.event_type === "online") {
    return "Online Session";
  }
  if (event.event_type === "offline") {
    return event.location || "In-Person Venue";
  }
  return event.location ? `Hybrid • ${event.location}` : "Hybrid Event";
}

function renderRegistrationStatusBadge(status: RegistrationStatus) {
  if (status === "registered") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#737B45]/12 text-[#5B6334] border border-[#737B45]/25">
        <CheckCircle2 className="w-3.5 h-3.5 text-[#737B45]" />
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
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
      <span>Cancelled</span>
    </span>
  );
}

export default function ParticipantDashboardClient({
  userName,
  userEmail,
  initialCharacterVariant = DEFAULT_CHARACTER_VARIANT,
  registrations,
  announcementsByEvent,
  countsByEvent,
  trackedEvents = [],
  recommendedEvents = [],
  stats,
  nowMs,
  fetchError = null,
}: ParticipantDashboardClientProps) {
  const router = useRouter();
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [characterVariant, setCharacterVariant] = useState<CharacterVariant>(
    initialCharacterVariant
  );

  const firstName = userName ? userName.split(" ")[0] : "Participant";

  const handleCharacterSwitch = async (variant: CharacterVariant) => {
    if (variant === characterVariant) return;
    setCharacterVariant(variant);
    try {
      window.localStorage.setItem(CHARACTER_STORAGE_KEY, variant);
    } catch {
      // Ignore storage error
    }
    await fetch("/api/participant/character", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ variant }),
    }).catch(() => null);
    router.refresh();
  };

  const upcomingRegistered = useMemo(() => {
    return registrations
      .filter((reg): reg is EventRegistrationWithEvent & { event: Event } => {
        if (reg.status !== "registered" || !reg.event) return false;
        if (reg.event.status !== "published") return false;
        return (
          getEventTimingState(reg.event.start_at, reg.event.end_at, nowMs) !==
          "past"
        );
      })
      .sort(
        (a, b) =>
          new Date(a.event.start_at).getTime() -
          new Date(b.event.start_at).getTime()
      );
  }, [registrations, nowMs]);

  const waitlistedRegistrations = useMemo(() => {
    return registrations
      .filter((reg): reg is EventRegistrationWithEvent & { event: Event } => {
        if (reg.status !== "waitlisted" || !reg.event) return false;
        if (reg.event.status !== "published") return false;
        return (
          getEventTimingState(reg.event.start_at, reg.event.end_at, nowMs) !==
          "past"
        );
      })
      .sort(
        (a, b) =>
          new Date(a.event.start_at).getTime() -
          new Date(b.event.start_at).getTime()
      );
  }, [registrations, nowMs]);

  const nextSessionSummary = useMemo(() => {
    const firstUpcoming = upcomingRegistered[0]?.event;
    if (!firstUpcoming) return null;
    const schedule = formatSchedule(
      firstUpcoming.start_at,
      firstUpcoming.end_at
    );
    return `${firstUpcoming.title} (${schedule.dateStr})`;
  }, [upcomingRegistered]);

  const selectedRegistration = useMemo(() => {
    if (!selectedEventId) return null;
    return registrations.find((r) => r.event_id === selectedEventId) ?? null;
  }, [registrations, selectedEventId]);

  return (
    <main className="relative flex-1 bg-gradient-to-b from-[#FFF1DF] via-[#FFF6EB] to-[#FFFCF7] bg-paper-grain text-[#101B3C] py-8 sm:py-12 overflow-x-hidden">
      {/* Layered Cream, Cobalt & Olive Spatial Background Shapes */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none fixed inset-0 overflow-hidden z-0"
      >
        <div className="absolute -top-28 right-[-6%] w-[520px] h-[520px] rounded-full bg-[#2563EB]/9 blur-[130px]" />
        <div className="absolute top-[36%] -left-32 w-[480px] h-[480px] rounded-full bg-[#737B45]/11 blur-[130px]" />
        <div className="absolute bottom-[-10%] right-[12%] w-[460px] h-[460px] rounded-full bg-[#173C91]/9 blur-[130px]" />
      </div>

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12 sm:space-y-16">
        {/* Section A — Immersive Open-Canvas Hero */}
        <DashboardHeroSection
          firstName={firstName}
          userEmail={userEmail}
          characterVariant={characterVariant}
          onSwitchCharacter={handleCharacterSwitch}
        />

        {fetchError ? (
          <div
            role="alert"
            className="glass-apple-card rounded-3xl border border-red-200 p-8 sm:p-10 text-center space-y-3"
          >
            <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 mx-auto flex items-center justify-center">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-bold text-[#101B3C]">
              Unable to load your dashboard data
            </h2>
            <p className="text-xs sm:text-sm text-[#4C5673] max-w-md mx-auto">
              {fetchError}
            </p>
          </div>
        ) : (
          <>
            {/* Section B — Asymmetrical Participant Activity Bento */}
            <RevealSection>
              <DashboardStatsGrid
                stats={stats}
                nextSessionSummary={nextSessionSummary}
              />
            </RevealSection>

            {/* Section C — Contrasting Deep Cobalt AI Event Extractor Showcase */}
            <RevealSection delayMs={60}>
              <AiExtractorSpotlightCard />
            </RevealSection>

            {/* Section D — Editorial Asymmetric Upcoming Events Showcase */}
            <RevealSection delayMs={90}>
              <UpcomingEventsShowcase
                upcomingRegistered={upcomingRegistered}
                waitlistedRegistrations={waitlistedRegistrations}
                nowMs={nowMs}
                onSelectEvent={setSelectedEventId}
                formatSchedule={formatSchedule}
                getVenueLabel={getVenueLabel}
              />
            </RevealSection>

            {/* Sections E & F — Community Updates Timeline + Event Tracker AI Deck */}
            <RevealSection delayMs={120}>
              <CommunityFeedAndTracker
                registrations={registrations}
                announcementsByEvent={announcementsByEvent}
                trackedEvents={trackedEvents}
                nowMs={nowMs}
                onSelectEvent={setSelectedEventId}
                formatAnnouncementDate={formatAnnouncementDate}
              />
            </RevealSection>

            {/* Editorial Discover Showcase */}
            <RevealSection delayMs={150}>
              <DiscoverEventsShowcase
                recommendedEvents={recommendedEvents}
                countsByEvent={countsByEvent}
                formatSchedule={formatSchedule}
                getVenueLabel={getVenueLabel}
              />
            </RevealSection>
          </>
        )}
      </div>

      {/* Cohesive Apple-Styled Event Details Modal */}
      {selectedRegistration?.event && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="participant-event-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 md:p-6 bg-[#101B3C]/55 backdrop-blur-md animate-fade-in overflow-y-auto"
          onClick={() => setSelectedEventId(null)}
        >
          <div
            className="relative w-full max-w-2xl bg-[#FFFCF7] rounded-[2rem] border border-white shadow-2xl my-8 overflow-hidden text-[#101B3C]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setSelectedEventId(null)}
              className="absolute top-4 right-4 z-20 p-2 rounded-full bg-[#FFFCF7]/95 text-[#4C5673] hover:text-[#101B3C] shadow-sm border border-[#173C91]/12 transition-all cursor-pointer"
              aria-label="Close event details"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="relative w-full aspect-[21/9] sm:aspect-[2/1] bg-gradient-to-tr from-[#101B3C] via-[#173C91] to-[#2563EB] overflow-hidden">
              {selectedRegistration.event.image_url ? (
                <Image
                  src={selectedRegistration.event.image_url}
                  alt={selectedRegistration.event.title}
                  fill
                  unoptimized
                  className="object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-[#FFFCF7]/85 p-6">
                  <Calendar className="w-8 h-8 mb-2" />
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#FFFCF7]/75">
                    Community Gathering
                  </span>
                </div>
              )}

              <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between gap-2">
                <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-[#FFFCF7]/95 text-[#173C91] border border-white shadow-xs">
                  {selectedRegistration.event.category}
                </span>
                {renderRegistrationStatusBadge(selectedRegistration.status)}
              </div>
            </div>

            <div className="p-5 sm:p-7 space-y-5 max-h-[calc(85vh-200px)] overflow-y-auto">
              <h2
                id="participant-event-modal-title"
                className="text-xl sm:text-2xl font-bold text-[#101B3C] tracking-tight"
              >
                {selectedRegistration.event.title}
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-2xl bg-[#FFF1DF]/60 border border-[#173C91]/10 flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-[#173C91]/10 text-[#173C91] flex items-center justify-center shrink-0">
                    <Calendar className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#4C5673]">
                      Date &amp; Time
                    </span>
                    <p
                      suppressHydrationWarning
                      className="text-xs font-bold text-[#101B3C] mt-0.5"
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
                      className="text-[11px] text-[#4C5673] mt-0.5"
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

                <div className="p-3.5 rounded-2xl bg-[#FFF1DF]/60 border border-[#173C91]/10 flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-[#737B45]/12 text-[#737B45] flex items-center justify-center shrink-0">
                    {selectedRegistration.event.event_type === "online" ? (
                      <Laptop className="w-4 h-4" />
                    ) : selectedRegistration.event.event_type === "offline" ? (
                      <MapPin className="w-4 h-4" />
                    ) : (
                      <Globe className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#4C5673]">
                      Venue &amp; Capacity
                    </span>
                    <p className="text-xs font-bold text-[#101B3C] mt-0.5">
                      {getVenueLabel(selectedRegistration.event)}
                    </p>
                    <p className="text-[11px] text-[#4C5673] mt-0.5 inline-flex items-center gap-1">
                      <Users className="w-3 h-3 text-[#173C91]" />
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
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#173C91] flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5" />
                    <span>About this Event</span>
                  </h3>
                  <p className="text-xs sm:text-sm text-[#4C5673] leading-relaxed whitespace-pre-wrap bg-[#FFF1DF]/45 p-4 rounded-2xl border border-[#173C91]/10">
                    {selectedRegistration.event.description}
                  </p>
                </div>
              )}

              {selectedRegistration.event.online_meeting_url &&
                selectedRegistration.status === "registered" && (
                  <div className="p-3.5 rounded-2xl bg-[#737B45]/10 border border-[#737B45]/25 flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-[#5B6334]">
                      Registered Meeting Link Ready
                    </span>
                    <a
                      href={selectedRegistration.event.online_meeting_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-[#173C91] hover:underline"
                    >
                      <span>Open Meeting</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                )}

              {selectedRegistration.status === "registered" && (
                <div className="space-y-2.5 pt-1">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#173C91] flex items-center gap-1.5">
                      <Megaphone className="w-3.5 h-3.5" />
                      <span>Organizer Announcements</span>
                    </h3>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#173C91]/10 text-[#173C91]">
                      {(announcementsByEvent[selectedRegistration.event.id] || [])
                        .length}
                    </span>
                  </div>

                  {(announcementsByEvent[selectedRegistration.event.id] || [])
                    .length > 0 ? (
                    <div className="space-y-2.5">
                      {(
                        announcementsByEvent[selectedRegistration.event.id] || []
                      ).map((item) => (
                        <div
                          key={item.id}
                          className="p-4 rounded-2xl bg-[#FFF1DF]/50 border border-[#173C91]/10 space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h4 className="text-xs sm:text-sm font-bold text-[#101B3C]">
                              {item.title}
                            </h4>
                            <span
                              suppressHydrationWarning
                              className="text-[11px] text-[#4C5673]"
                            >
                              {formatAnnouncementDate(item.created_at)}
                            </span>
                          </div>
                          <p className="text-xs text-[#4C5673] leading-relaxed whitespace-pre-wrap">
                            {item.message}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-2xl bg-[#FFF1DF]/45 border border-[#173C91]/10 text-xs text-[#4C5673]">
                      No announcements posted by the organizer yet.
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="p-4 sm:p-5 bg-[#FFF1DF]/55 border-t border-[#173C91]/10 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setSelectedEventId(null)}
                className="px-4 py-2 rounded-full text-xs font-semibold text-[#4C5673] bg-white border border-[#173C91]/15 hover:text-[#101B3C] transition-colors cursor-pointer"
              >
                Close
              </button>

              <Link
                href="/participant/my-registrations"
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-xs font-semibold text-[#FFFCF7] bg-[#173C91] hover:bg-[#2563EB] transition-all"
              >
                <span>Manage Registrations</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
