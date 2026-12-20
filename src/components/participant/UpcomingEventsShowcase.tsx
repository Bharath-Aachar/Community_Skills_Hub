"use client";

import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  Globe,
  Laptop,
  MapPin,
  Sparkles,
} from "lucide-react";
import type { Event } from "@/types/event";
import type { EventRegistrationWithEvent } from "@/types/registration";
import { getEventTimingState, TIMING_BADGE_STYLES } from "@/lib/events/timing";

interface UpcomingEventsShowcaseProps {
  upcomingRegistered: Array<EventRegistrationWithEvent & { event: Event }>;
  waitlistedRegistrations: Array<EventRegistrationWithEvent & { event: Event }>;
  nowMs: number;
  onSelectEvent: (eventId: string) => void;
  formatSchedule: (startIso: string, endIso: string) => {
    dateStr: string;
    timeStr: string;
  };
  getVenueLabel: (event: Event) => string;
}

/**
 * Section D — Editorial Asymmetric Upcoming Events Showcase:
 * Lead event takes center stage alongside asymmetric secondary tiles and a
 * dedicated Waitlist Queue strip.
 */
export default function UpcomingEventsShowcase({
  upcomingRegistered,
  waitlistedRegistrations,
  nowMs,
  onSelectEvent,
  formatSchedule,
  getVenueLabel,
}: UpcomingEventsShowcaseProps) {
  const leadReg = upcomingRegistered[0] ?? null;
  const secondaryRegs = upcomingRegistered.slice(1, 5);

  return (
    <section aria-label="Upcoming events editorial showcase" className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-[0.15em] text-[#737B45]">
            Your Schedule
          </span>
          <div className="flex items-center gap-3 mt-0.5">
            <h2 className="text-2xl sm:text-3xl font-bold text-[#101B3C] tracking-tight">
              Upcoming Registered Events
            </h2>
            <span className="px-3 py-0.5 rounded-full text-xs font-bold bg-[#173C91]/10 text-[#173C91]">
              {upcomingRegistered.length}
            </span>
          </div>
        </div>

        <Link
          href="/participant/my-registrations"
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#173C91] hover:text-[#2563EB]"
        >
          <span>View All Registrations</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      {/* Empty State */}
      {!leadReg ? (
        <div className="rounded-[2.25rem] glass-apple-card p-8 sm:p-12 flex flex-col md:flex-row items-center justify-between gap-8">
          <div className="space-y-3 max-w-lg text-center md:text-left">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#FFF1DF] text-[#173C91]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Ready for your first session</span>
            </span>
            <h3 className="text-xl sm:text-2xl font-bold text-[#101B3C]">
              No upcoming confirmed events on your calendar yet
            </h3>
            <p className="text-xs sm:text-sm text-[#4C5673] leading-relaxed">
              Explore upcoming community workshops, hackathons, and bootcamps or
              extract an external link with AI to get started.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 shrink-0">
            <Link
              href="/explore"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-full text-xs sm:text-sm font-semibold text-[#FFFCF7] bg-[#173C91] hover:bg-[#2563EB] shadow-md transition-all"
            >
              <span>Explore Events</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Featured Lead Event — Asymmetric Editorial Split */}
          {(() => {
            const ev = leadReg.event;
            const schedule = formatSchedule(ev.start_at, ev.end_at);
            const timing = getEventTimingState(ev.start_at, ev.end_at, nowMs);
            const timingMeta = TIMING_BADGE_STYLES[timing];

            return (
              <article className="group rounded-[2.25rem] overflow-hidden glass-apple-card transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_28px_64px_-20px_rgba(23,60,145,0.22)]">
                <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
                  {/* Large Imagery Panel */}
                  <div className="lg:col-span-6 relative min-h-[230px] sm:min-h-[290px] bg-gradient-to-br from-[#101B3C] via-[#173C91] to-[#2563EB] overflow-hidden">
                    {ev.image_url ? (
                      <Image
                        src={ev.image_url}
                        alt={ev.title}
                        fill
                        unoptimized
                        className="object-cover group-hover:scale-[1.03] transition-transform duration-500"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-[#FFF1DF]/80 p-8">
                        <Calendar className="w-12 h-12 mb-2" />
                        <span className="text-xs font-bold uppercase tracking-widest">
                          Featured Session
                        </span>
                      </div>
                    )}

                    <div className="absolute top-4 left-4 flex flex-wrap items-center gap-2">
                      <span className="px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-[#FFFCF7]/95 text-[#173C91] shadow-xs">
                        {ev.category}
                      </span>
                      {timing === "ongoing" && (
                        <span
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold ${timingMeta.className}`}
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB] animate-pulse" />
                          <span>Live Now</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Editorial Details Column */}
                  <div className="lg:col-span-6 p-6 sm:p-8 flex flex-col justify-between gap-6">
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#737B45]/14 text-[#5B6334] border border-[#737B45]/25">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#737B45]" />
                          <span>Registered • Next Up</span>
                        </span>
                      </div>

                      <h3 className="text-2xl sm:text-3xl font-bold text-[#101B3C] tracking-tight leading-snug">
                        {ev.title}
                      </h3>

                      {ev.description && (
                        <p className="text-xs sm:text-sm text-[#4C5673] line-clamp-2 leading-relaxed">
                          {ev.description}
                        </p>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        <div className="p-3 rounded-2xl bg-[#FFF1DF]/65 border border-[#173C91]/10">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#4C5673] block">
                            Date &amp; Time
                          </span>
                          <span
                            suppressHydrationWarning
                            className="text-xs font-bold text-[#101B3C] mt-0.5 block"
                          >
                            {schedule.dateStr}
                          </span>
                          <span
                            suppressHydrationWarning
                            className="text-[11px] text-[#4C5673]"
                          >
                            {schedule.timeStr}
                          </span>
                        </div>

                        <div className="p-3 rounded-2xl bg-[#FFF1DF]/65 border border-[#173C91]/10">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#4C5673] block">
                            Format &amp; Venue
                          </span>
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#101B3C] mt-0.5">
                            {ev.event_type === "online" ? (
                              <Laptop className="w-3.5 h-3.5 text-[#173C91]" />
                            ) : ev.event_type === "offline" ? (
                              <MapPin className="w-3.5 h-3.5 text-[#737B45]" />
                            ) : (
                              <Globe className="w-3.5 h-3.5 text-[#2563EB]" />
                            )}
                            <span className="truncate">{getVenueLabel(ev)}</span>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => onSelectEvent(ev.id)}
                        className="inline-flex items-center gap-2 px-6 py-3 rounded-full text-xs sm:text-sm font-semibold text-[#FFFCF7] bg-[#173C91] hover:bg-[#2563EB] shadow-sm transition-all cursor-pointer active:scale-95"
                      >
                        <Eye className="w-4 h-4" />
                        <span>View Event Details</span>
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })()}

          {/* Secondary Asymmetric Showcase Cards */}
          {secondaryRegs.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 sm:gap-5">
              {secondaryRegs.map((reg, index) => {
                const ev = reg.event;
                const schedule = formatSchedule(ev.start_at, ev.end_at);
                const colSpan =
                  secondaryRegs.length === 1
                    ? "md:col-span-12"
                    : index % 3 === 0
                    ? "md:col-span-7"
                    : "md:col-span-5";

                return (
                  <article
                    key={reg.id}
                    className={`${colSpan} group rounded-[1.85rem] glass-apple-card p-4 sm:p-5 flex flex-col sm:flex-row gap-4 items-stretch justify-between transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg`}
                  >
                    <div className="relative w-full sm:w-32 h-36 sm:h-auto rounded-2xl overflow-hidden bg-[#FFF1DF] shrink-0">
                      {ev.image_url ? (
                        <Image
                          src={ev.image_url}
                          alt={ev.title}
                          fill
                          unoptimized
                          className="object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#FFF1DF] to-[#DBEAFE] text-[#173C91]">
                          <Calendar className="w-6 h-6" />
                        </div>
                      )}
                    </div>

                    <div className="flex-1 min-w-0 flex flex-col justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#FFF1DF] text-[#173C91]">
                            {ev.category}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#737B45]/12 text-[#5B6334]">
                            Registered
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-[#101B3C] line-clamp-1">
                          {ev.title}
                        </h3>
                        <p
                          suppressHydrationWarning
                          className="text-xs text-[#4C5673]"
                        >
                          {schedule.dateStr} • {schedule.timeStr}
                        </p>
                        <p className="text-xs text-[#4C5673] truncate">
                          {getVenueLabel(ev)}
                        </p>
                      </div>

                      <div>
                        <button
                          type="button"
                          onClick={() => onSelectEvent(ev.id)}
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#173C91] hover:text-[#2563EB] cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View Details →</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Waitlist Queue Ribbon */}
      {waitlistedRegistrations.length > 0 && (
        <div className="rounded-[2rem] bg-[#FFFCF7]/92 border border-amber-300/70 p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center">
                <Clock className="w-4 h-4" />
              </span>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-[#101B3C]">
                  Waitlist Queue ({waitlistedRegistrations.length})
                </h3>
                <p className="text-[11px] text-[#4C5673]">
                  Automatic promotion activates if a registered seat opens
                </p>
              </div>
            </div>

            <Link
              href="/participant/my-registrations"
              className="text-xs font-semibold text-[#173C91] hover:text-[#2563EB]"
            >
              Manage Registrations →
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {waitlistedRegistrations.map((reg) => {
              const ev = reg.event;
              const schedule = formatSchedule(ev.start_at, ev.end_at);
              return (
                <div
                  key={reg.id}
                  className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/80 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-amber-900">
                      Waitlisted
                    </span>
                    <p className="text-sm font-bold text-[#101B3C] truncate">
                      {ev.title}
                    </p>
                    <p
                      suppressHydrationWarning
                      className="text-xs text-[#4C5673] truncate"
                    >
                      {schedule.dateStr} • {getVenueLabel(ev)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectEvent(ev.id)}
                    className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-white text-amber-900 border border-amber-200 hover:bg-amber-100 shrink-0 cursor-pointer"
                  >
                    Details
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
