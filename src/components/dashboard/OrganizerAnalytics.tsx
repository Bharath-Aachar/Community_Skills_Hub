"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import {
  Activity,
  BarChart3,
  Calendar,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  Clock,
  Globe,
  Percent,
  Sparkles,
  Ticket,
  UserCheck,
  Users,
} from "lucide-react";
import type { EventStatus } from "@/types/event";
import type {
  EventPerformanceMetric,
  OrganizerAnalyticsSummary,
} from "@/types/analytics";
import { formatRateLabel } from "@/lib/analytics/metrics";

interface OrganizerAnalyticsProps {
  analytics: OrganizerAnalyticsSummary;
}

type PerformanceSortKey = "registrations" | "attendance" | "date";

function formatShortDateTime(iso: string): string {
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

function renderStatusBadge(status: EventStatus) {
  switch (status) {
    case "published":
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
          <span>Published</span>
        </span>
      );
    case "draft":
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
          <span>Draft</span>
        </span>
      );
    case "completed":
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#F4F0FF] text-[#302063] border border-purple-200">
          <span>Completed</span>
        </span>
      );
    case "cancelled":
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-red-50 text-red-700 border border-red-200">
          <span>Cancelled</span>
        </span>
      );
    default:
      return null;
  }
}

export default function OrganizerAnalytics({
  analytics,
}: OrganizerAnalyticsProps) {
  const { overview, eventPerformance, upcomingEvents } = analytics;
  const [sortBy, setSortBy] = useState<PerformanceSortKey>("registrations");

  // Registration distribution visualization data (top 7 active events by total volume)
  const registrationChartRows = useMemo(() => {
    const withVolume = eventPerformance
      .map((item) => ({
        ...item,
        totalVolume: item.confirmedRegistrations + item.waitlistedParticipants,
      }))
      .sort((a, b) => b.totalVolume - a.totalVolume)
      .slice(0, 7);

    const maxVolume = Math.max(
      1,
      ...withVolume.map((row) => row.totalVolume)
    );

    return { rows: withVolume, maxVolume };
  }, [eventPerformance]);

  const hasAnyRegistrations = useMemo(
    () =>
      registrationChartRows.rows.some(
        (r) => r.confirmedRegistrations > 0 || r.waitlistedParticipants > 0
      ),
    [registrationChartRows]
  );

  // Attendance performance visualization data (events with confirmed registrations)
  const attendanceChartRows = useMemo(() => {
    return eventPerformance
      .filter((item) => item.confirmedRegistrations > 0)
      .sort((a, b) => {
        const rateA = a.attendanceRate ?? -1;
        const rateB = b.attendanceRate ?? -1;
        if (rateB !== rateA) return rateB - rateA;
        return b.confirmedRegistrations - a.confirmedRegistrations;
      })
      .slice(0, 7);
  }, [eventPerformance]);

  // Sortable event-wise performance table
  const sortedPerformance = useMemo<EventPerformanceMetric[]>(() => {
    const list = [...eventPerformance];
    if (sortBy === "attendance") {
      return list.sort((a, b) => {
        const rateA = a.attendanceRate ?? -1;
        const rateB = b.attendanceRate ?? -1;
        if (rateB !== rateA) return rateB - rateA;
        return b.presentCount - a.presentCount;
      });
    }
    if (sortBy === "date") {
      return list.sort(
        (a, b) =>
          new Date(b.startAt).getTime() - new Date(a.startAt).getTime()
      );
    }
    return list;
  }, [eventPerformance, sortBy]);

  // SVG Ring Gauge calculations for overall attendance rate
  const ringRadius = 32;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const safeOverallRate = overview.overallAttendanceRate ?? 0;
  const ringOffset =
    ringCircumference - (safeOverallRate / 100) * ringCircumference;

  const overviewCards = [
    {
      label: "Total Events",
      value: String(overview.totalEvents),
      hint: "Created in studio",
      icon: <CalendarDays className="w-4 h-4 text-[#302063]" />,
      iconBg: "bg-[#F4F0FF]",
      valueClass: "text-[#242136]",
    },
    {
      label: "Published Events",
      value: String(overview.publishedEvents),
      hint: "Live on Explore",
      icon: <Globe className="w-4 h-4 text-emerald-600" />,
      iconBg: "bg-emerald-50",
      valueClass: "text-emerald-700",
    },
    {
      label: "Confirmed Registrations",
      value: String(overview.totalConfirmedRegistrations),
      hint: "Excludes cancelled",
      icon: <Ticket className="w-4 h-4 text-[#7543DF]" />,
      iconBg: "bg-[#F4F0FF]",
      valueClass: "text-[#7543DF]",
    },
    {
      label: "Waitlisted Participants",
      value: String(overview.totalWaitlistedParticipants),
      hint: "Queued for open seats",
      icon: <Clock className="w-4 h-4 text-amber-600" />,
      iconBg: "bg-amber-50",
      valueClass: "text-amber-700",
    },
    {
      label: "Marked Present",
      value: String(overview.totalPresent),
      hint: "Verified attendees",
      icon: <UserCheck className="w-4 h-4 text-emerald-600" />,
      iconBg: "bg-emerald-50",
      valueClass: "text-emerald-700",
    },
    {
      label: "Overall Attendance Rate",
      value: formatRateLabel(overview.overallAttendanceRate),
      hint:
        overview.totalConfirmedRegistrations > 0
          ? `${overview.totalPresent} of ${overview.totalConfirmedRegistrations} confirmed`
          : "No confirmed registrations",
      icon: <Percent className="w-4 h-4 text-[#302063]" />,
      iconBg: "bg-purple-100",
      valueClass: "text-[#302063]",
    },
  ];

  return (
    <section id="analytics" className="space-y-6 pt-2 scroll-mt-24">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl sm:text-2xl font-black text-[#242136] tracking-tight">
              Organizer Analytics
            </h2>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#302063] text-white">
              <Sparkles className="w-3 h-3 text-purple-300" />
              <span>LIVE INSIGHTS</span>
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[#64607D] mt-0.5">
            Registration reach, waitlist demand, upcoming schedule, and
            confirmed attendance across your events.
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white text-[#64607D] border border-purple-100 self-start sm:self-auto">
          <Activity className="w-3.5 h-3.5 text-[#7543DF]" />
          <span>Confirmed-only rate formula</span>
        </div>
      </div>

      {/* 1. Overview KPI Strip (6 Real DB-Backed Metrics) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5 sm:gap-4">
        {overviewCards.map((card) => (
          <div
            key={card.label}
            className="bg-white rounded-3xl border border-purple-100/90 p-4 sm:p-5 shadow-xs hover:border-purple-200 transition-colors flex flex-col justify-between"
          >
            <div className="flex items-center justify-between mb-3">
              <div
                className={`w-9 h-9 rounded-2xl flex items-center justify-center ${card.iconBg}`}
              >
                {card.icon}
              </div>
            </div>
            <div>
              <p
                className={`text-2xl sm:text-3xl font-black tracking-tight ${card.valueClass}`}
              >
                {card.value}
              </p>
              <h3 className="text-xs font-bold text-[#242136] mt-1 leading-snug">
                {card.label}
              </h3>
              <p className="text-[11px] text-[#64607D] mt-0.5 truncate">
                {card.hint}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* 2. Visualizations Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Visualization A: Registration Distribution Across Events */}
        <div className="bg-white rounded-3xl border border-purple-100/90 p-5 sm:p-6 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-2xl bg-[#F4F0FF] text-[#7543DF] flex items-center justify-center shrink-0">
                <BarChart3 className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-black text-[#242136]">
                  Registration Distribution
                </h3>
                <p className="text-xs text-[#64607D]">
                  Confirmed seats vs. waitlisted demand across events
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1.5 text-[#302063]">
                <span className="w-2.5 h-2.5 rounded-full bg-[#7543DF]" />
                Confirmed
              </span>
              <span className="inline-flex items-center gap-1.5 text-amber-800">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                Waitlisted
              </span>
            </div>
          </div>

          {hasAnyRegistrations ? (
            <div className="space-y-3.5">
              {registrationChartRows.rows.map((row) => {
                const confirmedWidthPct =
                  (row.confirmedRegistrations / registrationChartRows.maxVolume) *
                  100;
                const waitlistWidthPct =
                  (row.waitlistedParticipants / registrationChartRows.maxVolume) *
                  100;

                return (
                  <div key={row.eventId} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <Link
                        href={`/admin/events/${row.eventId}/registrations`}
                        className="font-bold text-[#242136] hover:text-[#7543DF] truncate transition-colors"
                      >
                        {row.title}
                      </Link>
                      <span className="text-[11px] font-semibold text-[#64607D] shrink-0">
                        <span className="text-[#302063]">
                          {row.confirmedRegistrations} reg
                        </span>
                        {row.waitlistedParticipants > 0 && (
                          <span className="text-amber-700">
                            {" "}
                            • {row.waitlistedParticipants} wait
                          </span>
                        )}
                        {row.capacity !== null && (
                          <span className="text-[#64607D]/70">
                            {" "}
                            / {row.capacity} cap
                          </span>
                        )}
                      </span>
                    </div>

                    <div
                      className="h-3 w-full rounded-full bg-[#FAF8FE] border border-purple-100/80 overflow-hidden flex"
                      role="img"
                      aria-label={`${row.title}: ${row.confirmedRegistrations} confirmed registrations, ${row.waitlistedParticipants} waitlisted`}
                    >
                      {row.confirmedRegistrations > 0 && (
                        <div
                          className="h-full bg-gradient-to-r from-[#302063] to-[#7543DF] transition-all duration-500"
                          style={{ width: `${Math.max(confirmedWidthPct, 2)}%` }}
                        />
                      )}
                      {row.waitlistedParticipants > 0 && (
                        <div
                          className="h-full bg-amber-400 transition-all duration-500"
                          style={{ width: `${Math.max(waitlistWidthPct, 2)}%` }}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-10 px-4 rounded-2xl bg-[#FAF8FE] border border-dashed border-purple-200 text-center space-y-2">
              <Users className="w-6 h-6 text-[#7543DF] mx-auto" />
              <p className="text-xs font-bold text-[#242136]">
                No registration activity yet
              </p>
              <p className="text-xs text-[#64607D] max-w-xs mx-auto">
                Publish an event with internal registration to visualize
                confirmed seats and waitlist demand here.
              </p>
            </div>
          )}
        </div>

        {/* Visualization B: Attendance Performance Across Events */}
        <div className="bg-white rounded-3xl border border-purple-100/90 p-5 sm:p-6 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              {/* SVG Circular Gauge */}
              <div className="relative w-20 h-20 shrink-0 flex items-center justify-center">
                <svg
                  className="w-20 h-20 -rotate-90"
                  viewBox="0 0 80 80"
                  aria-hidden="true"
                >
                  <circle
                    cx="40"
                    cy="40"
                    r={ringRadius}
                    fill="none"
                    stroke="#F4F0FF"
                    strokeWidth="8"
                  />
                  <circle
                    cx="40"
                    cy="40"
                    r={ringRadius}
                    fill="none"
                    stroke="#10B981"
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                    className="transition-all duration-500"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-sm font-black text-[#242136]">
                    {formatRateLabel(overview.overallAttendanceRate)}
                  </span>
                </div>
              </div>

              <div>
                <h3 className="text-sm sm:text-base font-black text-[#242136]">
                  Attendance Performance
                </h3>
                <p className="text-xs text-[#64607D] mt-0.5">
                  Present vs. absent across confirmed registrations
                </p>
                <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold mt-2">
                  <span className="inline-flex items-center gap-1 text-emerald-700">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    Present ({overview.totalPresent})
                  </span>
                  <span className="inline-flex items-center gap-1 text-red-600">
                    <span className="w-2 h-2 rounded-full bg-red-400" />
                    Absent ({overview.totalAbsent})
                  </span>
                </div>
              </div>
            </div>
          </div>

          {attendanceChartRows.length > 0 ? (
            <div className="space-y-3.5">
              {attendanceChartRows.map((row) => {
                const denom = row.confirmedRegistrations;
                const presentPct = denom > 0 ? (row.presentCount / denom) * 100 : 0;
                const absentPct = denom > 0 ? (row.absentCount / denom) * 100 : 0;
                const unmarkedPct = Math.max(0, 100 - presentPct - absentPct);

                return (
                  <div key={row.eventId} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <Link
                        href={`/admin/events/${row.eventId}/registrations`}
                        className="font-bold text-[#242136] hover:text-[#7543DF] truncate transition-colors"
                      >
                        {row.title}
                      </Link>
                      <span className="text-[11px] font-bold text-emerald-700 shrink-0">
                        {formatRateLabel(row.attendanceRate)}{" "}
                        <span className="font-medium text-[#64607D]">
                          ({row.presentCount}/{row.confirmedRegistrations})
                        </span>
                      </span>
                    </div>

                    <div
                      className="h-3 w-full rounded-full bg-slate-100 border border-purple-100/60 overflow-hidden flex"
                      role="img"
                      aria-label={`${row.title}: ${row.presentCount} present, ${row.absentCount} absent, ${row.unmarkedCount} unmarked out of ${row.confirmedRegistrations} registered`}
                    >
                      {presentPct > 0 && (
                        <div
                          className="h-full bg-emerald-500 transition-all duration-500"
                          style={{ width: `${presentPct}%` }}
                        />
                      )}
                      {absentPct > 0 && (
                        <div
                          className="h-full bg-red-400 transition-all duration-500"
                          style={{ width: `${absentPct}%` }}
                        />
                      )}
                      {unmarkedPct > 0 && (
                        <div
                          className="h-full bg-slate-200 transition-all duration-500"
                          style={{ width: `${unmarkedPct}%` }}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-10 px-4 rounded-2xl bg-[#FAF8FE] border border-dashed border-purple-200 text-center space-y-2">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 mx-auto" />
              <p className="text-xs font-bold text-[#242136]">
                No attendance data available yet
              </p>
              <p className="text-xs text-[#64607D] max-w-xs mx-auto">
                Once participants register and attendance is marked in the event
                roster, rates appear here automatically.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* 3. Upcoming Events Schedule Card */}
      <div className="bg-white rounded-3xl border border-purple-100/90 p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-[#F4F0FF] text-[#7543DF] flex items-center justify-center shrink-0">
              <CalendarClock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-black text-[#242136]">
                Upcoming Events ({upcomingEvents.length})
              </h3>
              <p className="text-xs text-[#64607D]">
                Scheduled published and draft sessions ordered soonest first
              </p>
            </div>
          </div>
        </div>

        {upcomingEvents.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {upcomingEvents.map((item) => (
              <div
                key={item.eventId}
                className="p-4 rounded-2xl bg-[#FAF8FE]/80 border border-purple-100 hover:border-[#7543DF]/40 transition-colors flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-sm font-bold text-[#242136] line-clamp-2">
                      {item.title}
                    </h4>
                    <div className="shrink-0">
                      {renderStatusBadge(item.status)}
                    </div>
                  </div>

                  <p
                    suppressHydrationWarning
                    className="text-xs text-[#64607D] flex items-center gap-1.5"
                  >
                    <Calendar className="w-3.5 h-3.5 text-[#7543DF] shrink-0" />
                    <span>{formatShortDateTime(item.startAt)}</span>
                  </p>
                </div>

                <div className="pt-2.5 border-t border-purple-100/70 flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#302063] inline-flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-[#7543DF]" />
                    <span>
                      {item.confirmedRegistrations} registered
                      {item.capacity !== null ? ` / ${item.capacity}` : ""}
                    </span>
                  </span>

                  <Link
                    href={`/admin/events/${item.eventId}/registrations`}
                    className="text-xs font-bold text-[#7543DF] hover:underline"
                  >
                    Open Roster
                  </Link>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-6 rounded-2xl bg-[#FAF8FE] border border-dashed border-purple-200 text-center space-y-1.5">
            <p className="text-xs font-bold text-[#242136]">
              No upcoming events scheduled
            </p>
            <p className="text-xs text-[#64607D]">
              Create a future workshop or publish an upcoming draft to see it
              tracked here.
            </p>
          </div>
        )}
      </div>

      {/* 4. Event-Wise Performance Breakdown */}
      <div className="bg-white rounded-3xl border border-purple-100/90 p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-black text-[#242136]">
              Event-Wise Performance
            </h3>
            <p className="text-xs text-[#64607D]">
              Registration, waitlist, and attendance conversion per event
            </p>
          </div>

          {eventPerformance.length > 1 && (
            <div className="flex items-center gap-1.5 bg-[#FAF8FE] p-1 rounded-full border border-purple-100 self-start sm:self-auto">
              {(
                [
                  { id: "registrations", label: "Registrations" },
                  { id: "attendance", label: "Attendance Rate" },
                  { id: "date", label: "Event Date" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSortBy(tab.id)}
                  className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-all ${
                    sortBy === tab.id
                      ? "bg-[#302063] text-white shadow-xs"
                      : "text-[#64607D] hover:text-[#242136]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {sortedPerformance.length > 0 ? (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto rounded-2xl border border-purple-100">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#FAF8FE] border-b border-purple-100 text-[11px] font-bold uppercase tracking-wider text-[#64607D]">
                    <th className="py-3 px-4">Event</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Confirmed</th>
                    <th className="py-3 px-4 text-right">Waitlisted</th>
                    <th className="py-3 px-4 text-right">Present</th>
                    <th className="py-3 px-4 text-right">Attendance Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-purple-50 text-xs">
                  {sortedPerformance.map((row) => (
                    <tr
                      key={row.eventId}
                      className="hover:bg-[#FAF8FE]/70 transition-colors"
                    >
                      <td className="py-3.5 px-4 max-w-xs">
                        <Link
                          href={`/admin/events/${row.eventId}/registrations`}
                          className="font-bold text-[#242136] hover:text-[#7543DF] line-clamp-1 transition-colors"
                        >
                          {row.title}
                        </Link>
                        <span
                          suppressHydrationWarning
                          className="text-[11px] text-[#64607D]"
                        >
                          {row.category} • {formatShortDateTime(row.startAt)}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        {renderStatusBadge(row.status)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-bold text-[#242136]">
                        {row.confirmedRegistrations}
                        {row.capacity !== null && (
                          <span className="font-normal text-[#64607D]">
                            {" "}
                            / {row.capacity}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-semibold text-amber-700">
                        {row.waitlistedParticipants}
                      </td>
                      <td className="py-3.5 px-4 text-right font-bold text-emerald-700">
                        {row.presentCount}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <div className="w-16 h-1.5 rounded-full bg-purple-50 overflow-hidden">
                            <div
                              className="h-full bg-emerald-500 rounded-full"
                              style={{
                                width: `${row.attendanceRate ?? 0}%`,
                              }}
                            />
                          </div>
                          <span className="font-bold text-[#302063] min-w-[40px]">
                            {formatRateLabel(row.attendanceRate)}
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card Stack */}
            <div className="grid grid-cols-1 gap-3 md:hidden">
              {sortedPerformance.map((row) => (
                <div
                  key={row.eventId}
                  className="p-4 rounded-2xl bg-[#FAF8FE]/70 border border-purple-100 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        href={`/admin/events/${row.eventId}/registrations`}
                        className="text-sm font-bold text-[#242136] hover:text-[#7543DF] line-clamp-2"
                      >
                        {row.title}
                      </Link>
                      <p
                        suppressHydrationWarning
                        className="text-[11px] text-[#64607D] mt-0.5"
                      >
                        {formatShortDateTime(row.startAt)}
                      </p>
                    </div>
                    {renderStatusBadge(row.status)}
                  </div>

                  <div className="grid grid-cols-4 gap-2 pt-2 border-t border-purple-100/70 text-center">
                    <div>
                      <p className="text-[10px] font-semibold text-[#64607D]">
                        Confirmed
                      </p>
                      <p className="text-sm font-black text-[#242136]">
                        {row.confirmedRegistrations}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold text-[#64607D]">
                        Waitlist
                      </p>
                      <p className="text-sm font-black text-amber-700">
                        {row.waitlistedParticipants}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold text-[#64607D]">
                        Present
                      </p>
                      <p className="text-sm font-black text-emerald-700">
                        {row.presentCount}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold text-[#64607D]">
                        Rate
                      </p>
                      <p className="text-sm font-black text-[#302063]">
                        {formatRateLabel(row.attendanceRate)}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="p-6 rounded-2xl bg-[#FAF8FE] border border-dashed border-purple-200 text-center text-xs text-[#64607D]">
            No events found yet. Performance metrics will appear once you create
            your first event.
          </div>
        )}
      </div>
    </section>
  );
}
