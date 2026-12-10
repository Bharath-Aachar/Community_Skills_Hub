"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  ExternalLink,
  Loader2,
  Megaphone,
  Pencil,
  Search,
  Sparkles,
  UserCheck,
  UserX,
  Users,
  X,
  XCircle,
} from "lucide-react";
import Logo from "@/components/Logo";
import type { EventWithOrganizer } from "@/types/event";
import type {
  EventRegistrationCounts,
  EventRegistrationWithParticipant,
  RegistrationStatus,
} from "@/types/registration";
import type { AttendanceStatus, EventAttendance } from "@/types/attendance";
import type { EventAnnouncement } from "@/types/announcement";
import { computeAttendanceSummary } from "@/lib/attendance/validation";
import { markAttendanceAction } from "@/app/admin/events/[id]/registrations/actions";
import { getRegistrationDateIso } from "@/lib/registrations/csv";
import EventAnnouncementsManager from "./EventAnnouncementsManager";

interface EventRosterClientProps {
  event: EventWithOrganizer;
  registrations: EventRegistrationWithParticipant[];
  counts: EventRegistrationCounts;
  initialAttendance?: Record<string, EventAttendance>;
  attendanceMigrationPending?: boolean;
  initialAnnouncements?: EventAnnouncement[];
  announcementsMigrationPending?: boolean;
  userName: string;
  userEmail: string;
  fetchError?: string | null;
}

type RosterFilterStatus = "all" | RegistrationStatus;

function formatTimestamp(iso: string): string {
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

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "CM";
  return parts
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
}

function renderStatusPill(status: RegistrationStatus) {
  switch (status) {
    case "registered":
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
          <span>Registered</span>
        </span>
      );
    case "waitlisted":
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
          <Clock className="w-3.5 h-3.5 text-amber-600" />
          <span>Waitlisted</span>
        </span>
      );
    case "cancelled":
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
          <XCircle className="w-3.5 h-3.5 text-slate-500" />
          <span>Cancelled</span>
        </span>
      );
    default:
      return null;
  }
}

export default function EventRosterClient({
  event,
  registrations,
  counts,
  initialAttendance = {},
  attendanceMigrationPending = false,
  initialAnnouncements = [],
  announcementsMigrationPending = false,
  userName,
  userEmail,
  fetchError = null,
}: EventRosterClientProps) {
  const router = useRouter();
  const [statusFilter, setStatusFilter] = useState<RosterFilterStatus>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [localAttendance, setLocalAttendance] = useState<
    Record<string, EventAttendance>
  >({});
  const [busyRegistrationId, setBusyRegistrationId] = useState<string | null>(
    null
  );
  const [attendanceFeedback, setAttendanceFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const attendanceByRegistrationId = useMemo(
    () => ({ ...initialAttendance, ...localAttendance }),
    [initialAttendance, localAttendance]
  );

  const attendanceSummary = useMemo(
    () =>
      computeAttendanceSummary(
        event.id,
        registrations,
        attendanceByRegistrationId
      ),
    [event.id, registrations, attendanceByRegistrationId]
  );

  const handleMarkAttendance = async (
    reg: EventRegistrationWithParticipant,
    status: AttendanceStatus
  ) => {
    if (busyRegistrationId || reg.status !== "registered") return;

    const current = attendanceByRegistrationId[reg.id];
    if (current?.status === status) {
      return;
    }

    setBusyRegistrationId(reg.id);
    setAttendanceFeedback(null);

    try {
      const result = await markAttendanceAction(event.id, reg.id, status);
      if (result.error || !result.data) {
        setAttendanceFeedback({
          type: "error",
          message:
            result.error?.message || "Unable to update attendance record.",
        });
        return;
      }

      const saved = result.data;
      setLocalAttendance((prev) => ({
        ...prev,
        [reg.id]: saved,
      }));

      const participantName =
        reg.participant?.full_name || "Community Member";
      setAttendanceFeedback({
        type: "success",
        message: `Marked ${participantName} as ${status}.`,
      });
      router.refresh();
    } catch (err) {
      setAttendanceFeedback({
        type: "error",
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while saving attendance.",
      });
    } finally {
      setBusyRegistrationId(null);
    }
  };

  const registeredCount = useMemo(
    () =>
      Math.max(
        counts.registered_count,
        registrations.filter((r) => r.status === "registered").length
      ),
    [counts.registered_count, registrations]
  );

  const waitlistedCount = useMemo(
    () =>
      Math.max(
        counts.waitlisted_count,
        registrations.filter((r) => r.status === "waitlisted").length
      ),
    [counts.waitlisted_count, registrations]
  );

  const cancelledCount = useMemo(
    () => registrations.filter((r) => r.status === "cancelled").length,
    [registrations]
  );

  const filteredRegistrations = useMemo(() => {
    const statusOrder: Record<RegistrationStatus, number> = {
      registered: 0,
      waitlisted: 1,
      cancelled: 2,
    };

    return registrations
      .filter((reg) => {
        if (statusFilter !== "all" && reg.status !== statusFilter) {
          return false;
        }
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const name = (reg.participant?.full_name || "Community Member").toLowerCase();
          return name.includes(q);
        }
        return true;
      })
      .sort((a, b) => {
        const orderDiff = statusOrder[a.status] - statusOrder[b.status];
        if (orderDiff !== 0) return orderDiff;
        return (
          new Date(getRegistrationDateIso(a)).getTime() -
          new Date(getRegistrationDateIso(b)).getTime()
        );
      });
  }, [registrations, statusFilter, searchQuery]);

  const exportUrl =
    statusFilter === "all"
      ? `/api/admin/events/${event.id}/registrations/export`
      : `/api/admin/events/${event.id}/registrations/export?status=${statusFilter}`;

  return (
    <div className="min-h-screen bg-[#FAF8FE] text-[#242136]">
      {/* Sticky Header Bar matching Organizer Studio */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-xl border-b border-purple-100/90 py-3.5 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              href="/admin/dashboard"
              className="p-2 rounded-xl text-[#64607D] hover:text-[#7543DF] hover:bg-[#F4F0FF] transition-colors"
              title="Return to Dashboard"
            >
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <Logo />
            <div className="hidden sm:flex items-center gap-2 text-xs text-[#64607D] pl-2 border-l border-purple-100">
              <Link href="/admin/dashboard" className="hover:text-[#7543DF]">
                Dashboard
              </Link>
              <span>/</span>
              <span className="font-semibold text-[#7543DF]">
                Attendee Roster
              </span>
            </div>
          </div>

          <div className="text-right">
            <p className="text-xs font-bold text-[#242136] leading-none">
              {userName}
            </p>
            <p className="text-[10px] text-[#64607D] leading-none mt-0.5">
              {userEmail}
            </p>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
        {/* Event Header Card */}
        <section className="bg-white rounded-3xl border border-purple-100 p-6 sm:p-8 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-[#302063] text-white">
              <Sparkles className="w-3.5 h-3.5 text-purple-300" />
              <span>ATTENDEE ROSTER</span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-black text-[#242136] tracking-tight">
              {event.title}
            </h1>

            <div className="flex flex-wrap items-center gap-3 text-xs text-[#64607D]">
              <span className="px-2.5 py-0.5 rounded-full font-semibold bg-[#F4F0FF] text-[#7543DF] border border-purple-100">
                {event.category}
              </span>
              <span className="capitalize font-medium">{event.status}</span>
              <span suppressHydrationWarning className="inline-flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-[#7543DF]" />
                {formatTimestamp(event.start_at)}
              </span>
              <span>
                {event.capacity !== null
                  ? `${event.capacity} capacity limit`
                  : "Unlimited capacity"}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <a
              href="#announcements"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-semibold text-[#302063] bg-white hover:bg-[#F4F0FF] border border-purple-200 transition-all"
            >
              <Megaphone className="w-3.5 h-3.5 text-[#7543DF]" />
              <span>Announcements ({initialAnnouncements.length})</span>
            </a>

            <Link
              href={`/admin/events/${event.id}/edit`}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-semibold text-[#7543DF] bg-[#F4F0FF] hover:bg-purple-100 border border-purple-200 transition-all"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Edit Event</span>
            </Link>

            {filteredRegistrations.length > 0 ? (
              <a
                href={exportUrl}
                download
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-bold text-white bg-[#7543DF] hover:bg-[#6332C9] transition-all shadow-md shadow-[#7543DF]/20 active:scale-95"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV ({filteredRegistrations.length})</span>
              </a>
            ) : (
              <button
                type="button"
                disabled
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-bold text-white bg-purple-300 cursor-not-allowed"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            )}
          </div>
        </section>

        {/* Summary Metric Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-5">
          <div className="bg-white rounded-3xl border border-purple-100 p-5 sm:p-6 shadow-xs">
            <div className="flex items-center justify-between mb-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                Confirmed
              </span>
            </div>
            <p className="text-3xl sm:text-4xl font-black text-emerald-700">
              {registeredCount}
              {event.capacity !== null && (
                <span className="text-base font-semibold text-[#64607D]">
                  {" "}
                  / {event.capacity}
                </span>
              )}
            </p>
            <p className="text-xs font-bold text-[#242136] mt-1">
              Registered Participants
            </p>
          </div>

          <div className="bg-white rounded-3xl border border-purple-100 p-5 sm:p-6 shadow-xs">
            <div className="flex items-center justify-between mb-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <Clock className="w-5 h-5" />
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900">
                Queue
              </span>
            </div>
            <p className="text-3xl sm:text-4xl font-black text-amber-700">
              {waitlistedCount}
            </p>
            <p className="text-xs font-bold text-[#242136] mt-1">
              Waitlisted Participants
            </p>
          </div>

          <div className="bg-white rounded-3xl border border-purple-100 p-5 sm:p-6 shadow-xs">
            <div className="flex items-center justify-between mb-3">
              <div className="w-10 h-10 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center">
                <XCircle className="w-5 h-5" />
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700">
                Withdrawn
              </span>
            </div>
            <p className="text-3xl sm:text-4xl font-black text-[#242136]">
              {cancelledCount}
            </p>
            <p className="text-xs font-bold text-[#242136] mt-1">
              Cancelled Registrations
            </p>
          </div>
        </section>

        {/* Attendance Summary Strip (Registered Only; Excludes Waitlisted & Cancelled) */}
        <section className="bg-white rounded-3xl border border-purple-100 p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-[#7543DF]" />
              <h2 className="text-sm font-black uppercase tracking-wider text-[#302063]">
                Attendance Summary
              </h2>
            </div>
            <span className="text-xs text-[#64607D]">
              Tracks confirmed registered participants only (waitlisted &amp;
              cancelled excluded)
            </span>
          </div>

          {attendanceMigrationPending && (
            <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                Attendance database migration has not been applied yet. Apply{" "}
                <code className="font-mono font-semibold">
                  20261211000000_create_event_attendance.sql
                </code>{" "}
                in Supabase SQL Editor to enable saving attendance.
              </span>
            </div>
          )}

          {attendanceFeedback && (
            <div
              role={attendanceFeedback.type === "error" ? "alert" : "status"}
              className={`p-3 rounded-2xl border text-xs flex items-center justify-between gap-3 ${
                attendanceFeedback.type === "error"
                  ? "bg-red-50 border-red-200 text-red-700"
                  : "bg-emerald-50 border-emerald-200 text-emerald-800"
              }`}
            >
              <span className="font-medium">{attendanceFeedback.message}</span>
              <button
                type="button"
                onClick={() => setAttendanceFeedback(null)}
                className="p-1 rounded-full hover:bg-black/5"
                aria-label="Dismiss attendance notice"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-2xl bg-[#FAF8FE] border border-purple-100">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#64607D]">
                Total Registered
              </p>
              <p className="text-2xl font-black text-[#242136] mt-1">
                {attendanceSummary.total_registered}
              </p>
            </div>
            <div className="p-3.5 rounded-2xl bg-emerald-50/60 border border-emerald-100">
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                Present
              </p>
              <p className="text-2xl font-black text-emerald-700 mt-1">
                {attendanceSummary.present_count}
              </p>
            </div>
            <div className="p-3.5 rounded-2xl bg-red-50/60 border border-red-100">
              <p className="text-[11px] font-bold uppercase tracking-wider text-red-700">
                Absent
              </p>
              <p className="text-2xl font-black text-red-700 mt-1">
                {attendanceSummary.absent_count}
              </p>
            </div>
            <div className="p-3.5 rounded-2xl bg-amber-50/60 border border-amber-100">
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                Not Yet Marked
              </p>
              <p className="text-2xl font-black text-amber-800 mt-1">
                {attendanceSummary.unmarked_count}
              </p>
            </div>
          </div>
        </section>

        {/* Error banner if roster fetch failed */}
        {fetchError ? (
          <div className="bg-white rounded-3xl border border-red-200 p-8 text-center">
            <p className="text-sm font-bold text-red-700">
              Unable to load attendee roster
            </p>
            <p className="text-xs text-[#64607D] mt-1">{fetchError}</p>
          </div>
        ) : (
          <section className="space-y-4">
            {/* Filter Tabs & Search */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {(
                  [
                    { id: "all", label: `All (${registrations.length})` },
                    {
                      id: "registered",
                      label: `Registered (${registeredCount})`,
                    },
                    {
                      id: "waitlisted",
                      label: `Waitlisted (${waitlistedCount})`,
                    },
                    { id: "cancelled", label: `Cancelled (${cancelledCount})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap ${
                      statusFilter === tab.id
                        ? "bg-[#302063] text-white shadow-xs"
                        : "bg-white text-[#64607D] border border-purple-100 hover:border-purple-300 hover:text-[#242136]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-[#64607D] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search participant by name..."
                  className="w-full sm:w-64 pl-9 pr-4 py-2 text-xs rounded-full bg-white border border-purple-100 text-[#242136] placeholder-[#64607D]/60 focus:outline-none focus:ring-2 focus:ring-[#7543DF]"
                />
              </div>
            </div>

            {/* Roster Table or Empty State */}
            {filteredRegistrations.length > 0 ? (
              <div className="bg-white rounded-3xl border border-purple-100 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#FAF8FE] border-b border-purple-100 text-[11px] font-bold uppercase tracking-wider text-[#64607D]">
                        <th className="py-3.5 px-5">Participant</th>
                        <th className="py-3.5 px-5">Status</th>
                        <th className="py-3.5 px-5">Registration Date</th>
                        <th className="py-3.5 px-5">Attendance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-purple-50 text-sm">
                      {filteredRegistrations.map((reg) => {
                        const participantName =
                          reg.participant?.full_name || "Community Member";
                        const dateIso = getRegistrationDateIso(reg);
                        const attendanceRecord =
                          attendanceByRegistrationId[reg.id];
                        const isBusy = busyRegistrationId === reg.id;

                        return (
                          <tr
                            key={reg.id}
                            className="hover:bg-[#FAF8FE]/70 transition-colors"
                          >
                            <td className="py-3.5 px-5">
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-full bg-[#F4F0FF] text-[#302063] border border-purple-100 flex items-center justify-center text-xs font-bold shrink-0">
                                  {getInitials(participantName)}
                                </div>
                                <span className="font-semibold text-[#242136]">
                                  {participantName}
                                </span>
                              </div>
                            </td>
                            <td className="py-3.5 px-5">
                              {renderStatusPill(reg.status)}
                            </td>
                            <td
                              suppressHydrationWarning
                              className="py-3.5 px-5 text-xs text-[#64607D]"
                            >
                              {formatTimestamp(dateIso)}
                            </td>
                            <td className="py-3.5 px-5">
                              {reg.status === "registered" ? (
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={
                                      isBusy || attendanceMigrationPending
                                    }
                                    onClick={() =>
                                      handleMarkAttendance(reg, "present")
                                    }
                                    className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold border transition-all disabled:opacity-50 ${
                                      attendanceRecord?.status === "present"
                                        ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                                        : "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-600 hover:text-white"
                                    }`}
                                  >
                                    {isBusy ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <UserCheck className="w-3 h-3" />
                                    )}
                                    <span>Present</span>
                                  </button>

                                  <button
                                    type="button"
                                    disabled={
                                      isBusy || attendanceMigrationPending
                                    }
                                    onClick={() =>
                                      handleMarkAttendance(reg, "absent")
                                    }
                                    className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold border transition-all disabled:opacity-50 ${
                                      attendanceRecord?.status === "absent"
                                        ? "bg-red-600 text-white border-red-600 shadow-xs"
                                        : "bg-red-50 text-red-700 border-red-200 hover:bg-red-600 hover:text-white"
                                    }`}
                                  >
                                    <UserX className="w-3 h-3" />
                                    <span>Absent</span>
                                  </button>

                                  {!attendanceRecord && (
                                    <span className="text-[11px] font-medium text-amber-700">
                                      Not marked
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-xs text-[#64607D]/70 italic">
                                  Not eligible
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-3xl border border-purple-100 p-8 sm:p-12 text-center shadow-xs">
                <div className="max-w-md mx-auto space-y-3">
                  <div className="w-14 h-14 rounded-2xl bg-[#F4F0FF] text-[#7543DF] mx-auto flex items-center justify-center">
                    <Users className="w-7 h-7" />
                  </div>

                  {registrations.length === 0 ? (
                    <>
                      <h3 className="text-lg font-black text-[#242136]">
                        No participants registered yet
                      </h3>
                      <p className="text-xs sm:text-sm text-[#64607D] leading-relaxed">
                        {event.registration_type === "external"
                          ? "This event uses an external registration URL, so attendees RSVP on your external platform."
                          : event.status === "published"
                          ? "Once community learners click Join Event on Explore, their registrations and waitlist positions will appear here."
                          : "Publish this event so participants can discover it on Explore and register."}
                      </p>
                      {event.registration_type === "external" &&
                        event.registration_url && (
                          <div className="pt-2">
                            <a
                              href={event.registration_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold text-[#7543DF] bg-[#F4F0FF] hover:bg-purple-100 transition-colors"
                            >
                              <span>Open External Registration Link</span>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        )}
                    </>
                  ) : (
                    <>
                      <h3 className="text-lg font-black text-[#242136]">
                        No matching registrations
                      </h3>
                      <p className="text-xs sm:text-sm text-[#64607D]">
                        No participants matched your active status filter or
                        search query.
                      </p>
                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            setStatusFilter("all");
                            setSearchQuery("");
                          }}
                          className="px-4 py-1.5 rounded-full text-xs font-semibold text-[#7543DF] bg-[#F4F0FF] hover:bg-purple-100 transition-colors"
                        >
                          Clear Filters
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Organizer Event Announcements Management Section */}
        <EventAnnouncementsManager
          eventId={event.id}
          eventStatus={event.status}
          initialAnnouncements={initialAnnouncements}
          migrationPending={announcementsMigrationPending}
        />
      </main>
    </div>
  );
}
