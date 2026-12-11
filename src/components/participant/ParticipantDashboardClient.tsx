"use client";

import { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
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
  MapPin,
  Megaphone,
  Sparkles,
  Ticket,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import type { Event } from "@/types/event";
import type { EventAnnouncement } from "@/types/announcement";
import type {
  EventRegistrationCounts,
  EventRegistrationWithEvent,
  RegistrationStatus,
} from "@/types/registration";
import { getEventTimingState, TIMING_BADGE_STYLES } from "@/lib/events/timing";
import {
  CHARACTER_LIST,
  CHARACTER_STORAGE_KEY,
  DEFAULT_CHARACTER_VARIANT,
  resolveCharacterOption,
  type CharacterVariant,
} from "@/lib/characters";

interface ParticipantDashboardClientProps {
  userName: string;
  userEmail: string | null;
  initialCharacterVariant?: CharacterVariant;
  registrations: EventRegistrationWithEvent[];
  announcementsByEvent: Record<string, EventAnnouncement[]>;
  countsByEvent: Record<string, EventRegistrationCounts>;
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
  return null;
}

export default function ParticipantDashboardClient({
  userName,
  userEmail,
  initialCharacterVariant = DEFAULT_CHARACTER_VARIANT,
  registrations,
  announcementsByEvent,
  countsByEvent,
  stats,
  nowMs,
  fetchError = null,
}: ParticipantDashboardClientProps) {
  const router = useRouter();
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [characterVariant, setCharacterVariant] = useState<CharacterVariant>(
    initialCharacterVariant
  );
  const activeCharacter = resolveCharacterOption(characterVariant);

  const handleCharacterSwitch = async (variant: CharacterVariant) => {
    if (variant === characterVariant) return;
    setCharacterVariant(variant);
    try {
      window.localStorage.setItem(CHARACTER_STORAGE_KEY, variant);
    } catch {
      // Ignore storage failure
    }
    await fetch("/api/participant/character", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ variant }),
    }).catch(() => null);
    router.refresh();
  };

  const firstName = userName ? userName.split(" ")[0] : "Participant";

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

  const recentAnnouncements = useMemo(() => {
    const eventTitleById = new Map<string, string>();
    for (const reg of registrations) {
      if (reg.status === "registered" && reg.event) {
        eventTitleById.set(reg.event.id, reg.event.title);
      }
    }

    const flattened: Array<EventAnnouncement & { eventTitle: string }> = [];
    for (const [eventId, items] of Object.entries(announcementsByEvent)) {
      const eventTitle = eventTitleById.get(eventId);
      if (!eventTitle) continue;
      for (const item of items) {
        flattened.push({ ...item, eventTitle });
      }
    }

    return flattened
      .sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      )
      .slice(0, 6);
  }, [announcementsByEvent, registrations]);

  const selectedRegistration = useMemo(
    () =>
      selectedEventId
        ? registrations.find(
            (r) => r.event && r.event.id === selectedEventId
          ) ?? null
        : null,
    [registrations, selectedEventId]
  );

  useEffect(() => {
    if (!selectedRegistration) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedEventId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedRegistration]);

  const hasAnyActiveOrWaitlist =
    stats.activeRegistrations > 0 || stats.waitlisted > 0;

  const overviewCards = [
    {
      label: "Active Registrations",
      value: String(stats.activeRegistrations),
      hint: "Confirmed seats held",
      icon: <Ticket className="w-5 h-5 text-[#7543DF]" />,
      iconBg: "bg-[#F4F0FF]",
      valueColor: "text-[#242136]",
    },
    {
      label: "Upcoming Registered",
      value: String(stats.upcomingRegistered),
      hint: "Upcoming & live sessions",
      icon: <CalendarCheck className="w-5 h-5 text-emerald-600" />,
      iconBg: "bg-emerald-50",
      valueColor: "text-emerald-700",
    },
    {
      label: "Waitlisted Events",
      value: String(stats.waitlisted),
      hint: "Auto-promotes if spots open",
      icon: <Clock className="w-5 h-5 text-amber-600" />,
      iconBg: "bg-amber-50",
      valueColor: "text-amber-700",
    },
    {
      label: "Sessions Attended",
      value: stats.attended !== null ? String(stats.attended) : "—",
      hint:
        stats.attended !== null
          ? "Verified present by organizer"
          : "Attendance tracking unavailable",
      icon: <UserCheck className="w-5 h-5 text-[#302063]" />,
      iconBg: "bg-purple-100/70",
      valueColor: "text-[#302063]",
    },
  ];

  return (
    <main className="flex-1 bg-[#FAF8FE] text-[#242136] py-8 sm:py-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        {/* 1. Welcome Hero Section */}
        <section className="relative rounded-3xl overflow-hidden bg-gradient-to-br from-[#302063] via-[#3C2278] to-[#5C33BF] text-white p-6 sm:p-10 shadow-xl shadow-purple-950/15 border border-purple-800/40">
          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-start sm:items-center gap-4 sm:gap-5 max-w-2xl">
              <div className="shrink-0 flex flex-col items-center gap-2">
                <div className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden border-2 border-white/30 bg-[#FFF1DF] shadow-lg">
                  <Image
                    src={activeCharacter.imageSrc}
                    alt={activeCharacter.alt}
                    fill
                    sizes="80px"
                    className="object-cover"
                  />
                </div>
                <div
                  role="group"
                  aria-label="Switch dashboard character"
                  className="inline-flex rounded-full bg-white/15 p-0.5 border border-white/20"
                >
                  {CHARACTER_LIST.map((opt) => (
                    <button
                      key={opt.variant}
                      type="button"
                      onClick={() => void handleCharacterSwitch(opt.variant)}
                      aria-pressed={characterVariant === opt.variant}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold transition-colors cursor-pointer ${
                        characterVariant === opt.variant
                          ? "bg-white text-[#173C91]"
                          : "text-white/80 hover:text-white"
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full text-xs font-semibold bg-white/10 border border-white/15 text-purple-200">
                  <Sparkles className="w-3.5 h-3.5 text-purple-300" />
                  <span>
                    Participant Dashboard
                    {userEmail ? ` • ${userEmail}` : ""}
                  </span>
                </div>

                <h1 className="text-3xl sm:text-4xl font-black tracking-tight leading-tight">
                  Welcome back,{" "}
                  <span className="bg-gradient-to-r from-purple-200 via-pink-200 to-white bg-clip-text text-transparent">
                    {firstName}
                  </span>
                </h1>

                <p className="text-sm sm:text-base text-purple-100/90 leading-relaxed">
                  Keep track of your upcoming workshops, waitlist status,
                  attendance progress, and latest organizer announcements in one
                  place.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link
                href="/explore"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-full text-xs sm:text-sm font-bold text-[#302063] bg-white hover:bg-purple-50 transition-all shadow-lg shadow-black/10 active:scale-95"
              >
                <span>Explore Events</span>
                <ArrowRight className="w-4 h-4 text-[#7543DF]" />
              </Link>

              <Link
                href="/participant/my-registrations"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-full text-xs sm:text-sm font-semibold text-white bg-white/10 hover:bg-white/20 border border-white/20 transition-all"
              >
                <Ticket className="w-4 h-4 text-purple-200" />
                <span>View All Registrations</span>
              </Link>

              <Link
                href="/participant/submit-event"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-full text-xs sm:text-sm font-semibold text-white bg-white/10 hover:bg-white/20 border border-white/20 transition-all"
              >
                <Sparkles className="w-4 h-4 text-purple-200" />
                <span>Submit Event</span>
              </Link>

              <Link
                href="/participant/tracked"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-full text-xs sm:text-sm font-semibold text-white bg-blue-500/25 hover:bg-blue-500/35 border border-blue-300/30 transition-all"
              >
                <Sparkles className="w-4 h-4 text-blue-200" />
                <span>Tracked Events AI</span>
              </Link>
            </div>
          </div>
        </section>

        {/* Error State */}
        {fetchError ? (
          <div
            role="alert"
            className="bg-white rounded-3xl border border-red-200 p-8 sm:p-10 text-center shadow-sm space-y-3"
          >
            <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 mx-auto flex items-center justify-center">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-bold text-[#242136]">
              Unable to load your dashboard data
            </h2>
            <p className="text-xs sm:text-sm text-[#64607D] max-w-md mx-auto">
              {fetchError}
            </p>
          </div>
        ) : (
          <>
            {/* 2. Overview Statistics */}
            <section aria-label="Participant overview statistics" className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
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
              </div>
            </section>

            {/* Full Empty State if Participant Has No Active or Waitlisted Registrations */}
            {!hasAnyActiveOrWaitlist ? (
              <section className="bg-white rounded-3xl border border-purple-100 p-8 sm:p-12 text-center shadow-xs">
                <div className="max-w-md mx-auto space-y-4">
                  <div className="w-14 h-14 rounded-2xl bg-[#F4F0FF] text-[#7543DF] mx-auto flex items-center justify-center">
                    <Calendar className="w-7 h-7" />
                  </div>
                  <h2 className="text-xl font-black text-[#242136]">
                    You haven&apos;t registered for any events yet
                  </h2>
                  <p className="text-xs sm:text-sm text-[#64607D] leading-relaxed">
                    Browse upcoming workshops, hackathons, and community
                    sessions on Explore to reserve your first spot.
                  </p>
                  <div className="pt-2">
                    <Link
                      href="/explore"
                      className="inline-flex items-center gap-2 px-6 py-3 rounded-full text-xs sm:text-sm font-bold text-white bg-[#7543DF] hover:bg-[#6332C9] transition-all shadow-md shadow-[#7543DF]/20 active:scale-95"
                    >
                      <span>Explore Events</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>
                </div>
              </section>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left Column: Upcoming Events & Waitlist */}
                <div className="lg:col-span-7 space-y-6">
                  {/* 3. Upcoming Registered Events */}
                  <section className="bg-white rounded-3xl border border-purple-100/90 p-5 sm:p-6 shadow-xs space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <h2 className="text-lg sm:text-xl font-black text-[#242136] tracking-tight">
                          Upcoming Registered Events
                        </h2>
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#F4F0FF] text-[#7543DF] border border-purple-100">
                          {upcomingRegistered.length}
                        </span>
                      </div>

                      <Link
                        href="/participant/my-registrations"
                        className="inline-flex items-center gap-1 text-xs font-bold text-[#7543DF] hover:underline"
                      >
                        <span>View All Registrations</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>

                    {upcomingRegistered.length > 0 ? (
                      <div className="space-y-3">
                        {upcomingRegistered.map((reg) => {
                          const ev = reg.event;
                          const schedule = formatSchedule(ev.start_at, ev.end_at);
                          const timing = getEventTimingState(
                            ev.start_at,
                            ev.end_at,
                            nowMs
                          );
                          const timingMeta = TIMING_BADGE_STYLES[timing];

                          return (
                            <article
                              key={reg.id}
                              className="p-4 rounded-2xl bg-[#FAF8FE]/80 border border-purple-100 hover:border-[#7543DF]/40 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                            >
                              <div className="space-y-1.5 min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  {renderRegistrationStatusBadge(reg.status)}
                                  {timing === "ongoing" && (
                                    <span
                                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${timingMeta.className}`}
                                    >
                                      <span className="w-1.5 h-1.5 rounded-full bg-[#7543DF] animate-pulse" />
                                      <span>Live Now</span>
                                    </span>
                                  )}
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-white text-[#7543DF] border border-purple-100">
                                    {ev.category}
                                  </span>
                                </div>

                                <h3 className="text-sm sm:text-base font-bold text-[#242136] line-clamp-1">
                                  {ev.title}
                                </h3>

                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#64607D]">
                                  <span
                                    suppressHydrationWarning
                                    className="inline-flex items-center gap-1.5"
                                  >
                                    <Calendar className="w-3.5 h-3.5 text-[#7543DF]" />
                                    <span>
                                      {schedule.dateStr} • {schedule.timeStr}
                                    </span>
                                  </span>

                                  <span className="inline-flex items-center gap-1.5">
                                    {ev.event_type === "online" ? (
                                      <Laptop className="w-3.5 h-3.5 text-[#7543DF]" />
                                    ) : ev.event_type === "offline" ? (
                                      <MapPin className="w-3.5 h-3.5 text-[#7543DF]" />
                                    ) : (
                                      <Globe className="w-3.5 h-3.5 text-[#7543DF]" />
                                    )}
                                    <span className="truncate max-w-[200px]">
                                      {getVenueLabel(ev)}
                                    </span>
                                  </span>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => setSelectedEventId(ev.id)}
                                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold text-[#7543DF] bg-white hover:bg-[#7543DF] hover:text-white border border-purple-200 transition-all shrink-0 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>View Details</span>
                              </button>
                            </article>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="p-6 rounded-2xl bg-[#FAF8FE] border border-dashed border-purple-200 text-center space-y-2">
                        <p className="text-xs font-bold text-[#242136]">
                          No upcoming confirmed sessions
                        </p>
                        <p className="text-xs text-[#64607D]">
                          Explore published events to join your next upcoming
                          workshop.
                        </p>
                        <div className="pt-1">
                          <Link
                            href="/explore"
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold text-white bg-[#7543DF] hover:bg-[#6332C9] transition-colors"
                          >
                            <span>Explore Events</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </Link>
                        </div>
                      </div>
                    )}
                  </section>

                  {/* 4. Waitlist Section */}
                  <section className="bg-white rounded-3xl border border-purple-100/90 p-5 sm:p-6 shadow-xs space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <h2 className="text-lg sm:text-xl font-black text-[#242136] tracking-tight">
                          Waitlist Queue
                        </h2>
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                          {waitlistedRegistrations.length}
                        </span>
                      </div>
                      <Link
                        href="/participant/my-registrations"
                        className="text-xs font-semibold text-[#64607D] hover:text-[#7543DF]"
                      >
                        Manage Registrations
                      </Link>
                    </div>

                    {waitlistedRegistrations.length > 0 ? (
                      <div className="space-y-3">
                        {waitlistedRegistrations.map((reg) => {
                          const ev = reg.event;
                          const schedule = formatSchedule(ev.start_at, ev.end_at);

                          return (
                            <article
                              key={reg.id}
                              className="p-4 rounded-2xl bg-amber-50/40 border border-amber-200/70 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                            >
                              <div className="space-y-1.5 min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  {renderRegistrationStatusBadge(reg.status)}
                                  <span className="text-[11px] font-medium text-amber-900">
                                    Automatic promotion enabled if a spot opens
                                  </span>
                                </div>
                                <h3 className="text-sm sm:text-base font-bold text-[#242136] line-clamp-1">
                                  {ev.title}
                                </h3>
                                <p
                                  suppressHydrationWarning
                                  className="text-xs text-[#64607D]"
                                >
                                  {schedule.dateStr} • {schedule.timeStr} •{" "}
                                  {getVenueLabel(ev)}
                                </p>
                              </div>

                              <button
                                type="button"
                                onClick={() => setSelectedEventId(ev.id)}
                                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold text-amber-900 bg-white hover:bg-amber-100 border border-amber-200 transition-colors shrink-0 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>View Details</span>
                              </button>
                            </article>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="p-5 rounded-2xl bg-[#FAF8FE] border border-purple-100 text-xs text-[#64607D]">
                        You are not currently waitlisted for any events.
                      </div>
                    )}
                  </section>
                </div>

                {/* Right Column: Recent Announcements */}
                <section className="lg:col-span-5 bg-white rounded-3xl border border-purple-100/90 p-5 sm:p-6 shadow-xs space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-xl bg-[#F4F0FF] text-[#7543DF] flex items-center justify-center">
                        <Megaphone className="w-4 h-4" />
                      </div>
                      <h2 className="text-lg font-black text-[#242136] tracking-tight">
                        Recent Announcements
                      </h2>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#F4F0FF] text-[#7543DF] border border-purple-100">
                      {recentAnnouncements.length}
                    </span>
                  </div>

                  {recentAnnouncements.length > 0 ? (
                    <div className="space-y-3">
                      {recentAnnouncements.map((item) => (
                        <article
                          key={item.id}
                          className="p-4 rounded-2xl bg-[#FAF8FE] border border-purple-100 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-white text-[#7543DF] border border-purple-100 truncate max-w-[200px]">
                              {item.eventTitle}
                            </span>
                            <span
                              suppressHydrationWarning
                              className="text-[11px] text-[#64607D]"
                            >
                              {formatAnnouncementDate(item.created_at)}
                            </span>
                          </div>

                          <h3 className="text-sm font-bold text-[#242136]">
                            {item.title}
                          </h3>

                          <p className="text-xs text-[#64607D] leading-relaxed line-clamp-3 whitespace-pre-wrap">
                            {item.message}
                          </p>

                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() => setSelectedEventId(item.event_id)}
                              className="text-xs font-bold text-[#7543DF] hover:underline cursor-pointer"
                            >
                              View Event Details →
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <div className="p-6 rounded-2xl bg-[#FAF8FE] border border-dashed border-purple-200 text-center space-y-2">
                      <Megaphone className="w-6 h-6 text-[#7543DF] mx-auto" />
                      <p className="text-xs font-bold text-[#242136]">
                        No announcements yet
                      </p>
                      <p className="text-xs text-[#64607D]">
                        Updates posted by organizers for your registered events
                        will appear here automatically.
                      </p>
                    </div>
                  )}
                </section>
              </div>
            )}
          </>
        )}
      </div>

      {/* Event Details Modal */}
      {selectedRegistration?.event && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="participant-event-modal-title"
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

              <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between gap-2">
                <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-white/95 text-[#7543DF] border border-purple-100 shadow-xs">
                  {selectedRegistration.event.category}
                </span>
                {renderRegistrationStatusBadge(selectedRegistration.status)}
              </div>
            </div>

            <div className="p-5 sm:p-7 space-y-5 max-h-[calc(85vh-200px)] overflow-y-auto">
              <h2
                id="participant-event-modal-title"
                className="text-xl sm:text-2xl font-black text-[#242136] tracking-tight"
              >
                {selectedRegistration.event.title}
              </h2>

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
                              {formatAnnouncementDate(item.created_at)}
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

            <div className="p-4 sm:p-5 bg-[#FAF8FE] border-t border-purple-100 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setSelectedEventId(null)}
                className="px-4 py-2 rounded-full text-xs font-semibold text-[#64607D] bg-white border border-purple-100 hover:bg-[#F4F0FF] hover:text-[#242136] transition-colors"
              >
                Close
              </button>

              <Link
                href="/participant/my-registrations"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold text-white bg-[#7543DF] hover:bg-[#6332C9] transition-all"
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
