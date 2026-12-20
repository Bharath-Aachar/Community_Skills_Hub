"use client";

import Link from "next/link";
import {
  ArrowUpRight,
  CalendarCheck,
  Clock,
  Ticket,
  UserCheck,
} from "lucide-react";
import AnimatedCounter from "./AnimatedCounter";

interface DashboardStatsGridProps {
  stats: {
    activeRegistrations: number;
    upcomingRegistered: number;
    waitlisted: number;
    attended: number | null;
  };
  nextSessionSummary?: string | null;
}

/**
 * Section B — Asymmetrical Spatial Activity Bento:
 * Features a dominant Cobalt showcase card alongside varied Cream/Ivory
 * and Olive Green bento tiles rather than four uniform stat boxes.
 */
export default function DashboardStatsGrid({
  stats,
  nextSessionSummary = null,
}: DashboardStatsGridProps) {
  return (
    <section aria-label="Participant activity bento" className="space-y-4">
      <div className="flex items-end justify-between gap-4">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-[0.15em] text-[#737B45]">
            Your Activity Pulse
          </span>
          <h2 className="text-xl sm:text-2xl font-bold text-[#101B3C] tracking-tight mt-0.5">
            Participation Snapshot
          </h2>
        </div>
        <Link
          href="/participant/my-registrations"
          className="text-xs font-semibold text-[#173C91] hover:text-[#2563EB] inline-flex items-center gap-1"
        >
          <span>Full Activity</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 sm:gap-5 items-stretch">
        {/* Dominant Hero Metric Card — Active Registrations (5 cols) */}
        <div className="md:col-span-6 lg:col-span-5 relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#101B3C] via-[#173C91] to-[#2563EB] text-[#FFFCF7] p-6 sm:p-7 shadow-[0_24px_56px_-18px_rgba(23,60,145,0.45)] flex flex-col justify-between min-h-[210px] transition-transform duration-300 hover:-translate-y-1">
          <div
            aria-hidden="true"
            className="absolute -top-16 -right-12 w-48 h-48 rounded-full bg-white/10 blur-2xl pointer-events-none"
          />

          <div className="relative z-10 flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-white/14 backdrop-blur-md border border-white/20">
              <Ticket className="w-3.5 h-3.5 text-[#FFF1DF]" />
              <span>Active Registrations</span>
            </span>
            <Link
              href="/participant/my-registrations"
              aria-label="Open my registrations"
              className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors"
            >
              <ArrowUpRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="relative z-10 pt-5 space-y-2">
            <p className="text-5xl sm:text-6xl font-bold tracking-tight leading-none">
              <AnimatedCounter value={stats.activeRegistrations} />
            </p>
            <p className="text-xs sm:text-sm text-[#FFF1DF]/85 leading-relaxed">
              {nextSessionSummary
                ? `Next up: ${nextSessionSummary}`
                : "Confirmed seats across published workshops and sessions."}
            </p>
          </div>
        </div>

        {/* Middle Asymmetric Stacked Indicators (4 cols) */}
        <div className="md:col-span-6 lg:col-span-4 flex flex-col gap-4 sm:gap-5">
          {/* Upcoming Registered */}
          <div className="flex-1 glass-apple-card rounded-[1.75rem] p-5 flex items-center justify-between gap-4 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg">
            <div className="space-y-1 min-w-0">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#737B45]">
                <CalendarCheck className="w-3.5 h-3.5" />
                <span>Upcoming Registered</span>
              </span>
              <p className="text-xs text-[#4C5673]">
                Live &amp; scheduled upcoming sessions
              </p>
            </div>
            <div className="w-16 h-16 rounded-2xl bg-[#FFF1DF] border border-[#173C91]/10 flex items-center justify-center shrink-0">
              <span className="text-3xl font-bold text-[#101B3C]">
                <AnimatedCounter value={stats.upcomingRegistered} />
              </span>
            </div>
          </div>

          {/* Waitlisted Events */}
          <div className="flex-1 rounded-[1.75rem] bg-[#FFFCF7]/90 border border-amber-300/60 p-5 shadow-[0_14px_36px_-18px_rgba(16,27,60,0.12)] flex items-center justify-between gap-4 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg">
            <div className="space-y-1 min-w-0">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-800">
                <Clock className="w-3.5 h-3.5" />
                <span>Waitlisted Events</span>
              </span>
              <p className="text-xs text-[#4C5673]">
                Auto-promotes when seats open
              </p>
            </div>
            <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200/70 flex items-center justify-center shrink-0">
              <span className="text-3xl font-bold text-amber-900">
                <AnimatedCounter value={stats.waitlisted} />
              </span>
            </div>
          </div>
        </div>

        {/* Right Olive Accent Vertical Card — Sessions Attended (3 cols) */}
        <div className="md:col-span-12 lg:col-span-3 relative overflow-hidden rounded-[2rem] bg-[#737B45] text-[#FFFCF7] p-6 shadow-[0_22px_48px_-18px_rgba(115,123,69,0.45)] flex flex-col justify-between min-h-[190px] transition-transform duration-300 hover:-translate-y-1">
          <div
            aria-hidden="true"
            className="absolute -bottom-10 -right-10 w-36 h-36 rounded-full bg-white/15 blur-xl pointer-events-none"
          />

          <div className="relative z-10 flex items-center justify-between">
            <span className="w-10 h-10 rounded-2xl bg-white/18 flex items-center justify-center">
              <UserCheck className="w-5 h-5" />
            </span>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#FFF1DF]/90">
              Verified
            </span>
          </div>

          <div className="relative z-10 pt-4 space-y-1">
            <p className="text-4xl sm:text-5xl font-bold tracking-tight leading-none">
              <AnimatedCounter value={stats.attended} />
            </p>
            <h3 className="text-sm font-bold pt-1">Sessions Attended</h3>
            <p className="text-[11px] text-[#FFF1DF]/85 leading-snug">
              {stats.attended !== null
                ? "Marked present by organizers"
                : "Attendance tracking unavailable"}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
