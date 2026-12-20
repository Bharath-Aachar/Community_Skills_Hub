"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Eye,
  FileEdit,
  Globe,
  Loader2,
  Lock,
  Pencil,
  Search,
  Send,
  Shield,
  ShieldCheck,
  Sparkles,
  Ticket,
  Trash2,
  UserCog,
  Users,
  X,
  XCircle,
} from "lucide-react";
import Logo from "@/components/Logo";
import Footer from "@/components/Footer";
import BottomDock from "@/components/BottomDock";
import EventDetailsModal from "@/components/dashboard/EventDetailsModal";
import LifecycleConfirmModal, {
  LifecycleConfirmAction,
} from "@/components/dashboard/LifecycleConfirmModal";
import AdminRoleConfirmModal from "./AdminRoleConfirmModal";
import type { Event, EventStatus } from "@/types/event";
import type { EventRegistrationCounts } from "@/types/registration";
import type {
  AdminEventRecord,
  AdminPlatformOverview,
  AdminUserRecord,
  CommunityRole,
} from "@/types/admin";
import type {
  AdminEventSubmissionRecord,
  SubmissionStatus,
} from "@/types/event-import";
import {
  buildRolesForTier,
  getPrimaryRoleTier,
} from "@/lib/admin/validation";
import { isValidEventStatusTransition } from "@/lib/events/validation";
import {
  moderateEventSubmissionAction,
  updateUserRolesAction,
} from "@/app/admin/oversight/actions";
import {
  deleteEventAction,
  updateEventStatusAction,
} from "@/app/admin/events/actions";

interface AdminOversightClientProps {
  currentUserId: string;
  currentUserName: string;
  currentUserEmail: string;
  overview: AdminPlatformOverview;
  initialUsers: AdminUserRecord[];
  initialEvents: AdminEventRecord[];
  initialSubmissions?: AdminEventSubmissionRecord[];
  registrationCounts: Record<string, EventRegistrationCounts>;
  migrationPending?: boolean;
  fetchError?: string | null;
}

type OversightTab = "users" | "events" | "submissions";
type RoleFilter = "all" | CommunityRole;
type EventStatusFilter = "all" | EventStatus;
type SubmissionFilter = "all" | SubmissionStatus;

function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

function renderRoleBadge(role: CommunityRole) {
  switch (role) {
    case "admin":
      return (
        <span
          key={role}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#302063] text-white"
        >
          <ShieldCheck className="w-3 h-3 text-purple-300" />
          <span>Admin</span>
        </span>
      );
    case "organizer":
      return (
        <span
          key={role}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#F4F0FF] text-[#7543DF] border border-purple-200"
        >
          <span>Organizer</span>
        </span>
      );
    case "participant":
    default:
      return (
        <span
          key={role}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200"
        >
          <span>Participant</span>
        </span>
      );
  }
}

function renderEventStatusBadge(status: EventStatus) {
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

export default function AdminOversightClient({
  currentUserId,
  currentUserName,
  currentUserEmail,
  overview,
  initialUsers,
  initialEvents,
  initialSubmissions = [],
  registrationCounts,
  migrationPending = false,
  fetchError = null,
}: AdminOversightClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<OversightTab>("users");

  // Local optimistic state synced cleanly with SSR via maps
  const [userOverrides, setUserOverrides] = useState<
    Record<string, AdminUserRecord>
  >({});
  const [eventOverrides, setEventOverrides] = useState<
    Record<string, AdminEventRecord>
  >({});
  const [deletedEventIds, setDeletedEventIds] = useState<
    Record<string, boolean>
  >({});
  const [submissionFilter, setSubmissionFilter] =
    useState<SubmissionFilter>("pending");
  const [submissionOverrides, setSubmissionOverrides] = useState<
    Record<string, Partial<AdminEventSubmissionRecord>>
  >({});
  const [moderationNotesById, setModerationNotesById] = useState<
    Record<string, string>
  >({});
  const [busySubmissionId, setBusySubmissionId] = useState<string | null>(null);

  const users = useMemo(
    () =>
      initialUsers.map((u) => {
        const override = userOverrides[u.id];
        return override
          ? {
              ...u,
              roles: override.roles,
              updated_at: override.updated_at,
            }
          : u;
      }),
    [initialUsers, userOverrides]
  );

  const events = useMemo(
    () =>
      initialEvents
        .filter((e) => !deletedEventIds[e.id])
        .map((e) => eventOverrides[e.id] ?? e),
    [initialEvents, eventOverrides, deletedEventIds]
  );

  const submissions = useMemo(
    () =>
      initialSubmissions.map((s) =>
        submissionOverrides[s.id]
          ? { ...s, ...submissionOverrides[s.id] }
          : s
      ),
    [initialSubmissions, submissionOverrides]
  );

  const pendingSubmissionCount = useMemo(
    () => submissions.filter((s) => s.status === "pending").length,
    [submissions]
  );

  const filteredSubmissions = useMemo(
    () =>
      submissions.filter((s) =>
        submissionFilter === "all" ? true : s.status === submissionFilter
      ),
    [submissions, submissionFilter]
  );

  const handleModerateSubmission = async (
    sub: AdminEventSubmissionRecord,
    decision: "approved" | "rejected"
  ) => {
    if (busySubmissionId) return;
    setBusySubmissionId(sub.id);
    setFeedback(null);

    try {
      const notes = moderationNotesById[sub.id]?.trim() || undefined;
      const result = await moderateEventSubmissionAction({
        submissionId: sub.id,
        decision,
        moderationNotes: notes,
        publish: true,
      });

      if (result.error) {
        setFeedback({
          type: "error",
          title: "Submission Moderation Failed",
          message: result.error.message,
        });
        return;
      }

      if (result.data) {
        setSubmissionOverrides((prev) => ({
          ...prev,
          [sub.id]: {
            status: result.data!.status,
            moderation_notes: result.data!.moderation_notes,
            reviewed_at: result.data!.reviewed_at,
            approved_event_id: result.data!.approved_event_id,
          },
        }));
        setFeedback({
          type: "success",
          title:
            decision === "approved"
              ? "Submission Approved & Published"
              : "Submission Rejected",
          message:
            decision === "approved"
              ? `"${sub.title}" has been approved and published to Explore Events.`
              : `"${sub.title}" was marked as rejected.`,
        });
        router.refresh();
      }
    } catch (err) {
      setFeedback({
        type: "error",
        title: "Submission Moderation Failed",
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred during submission moderation.",
      });
    } finally {
      setBusySubmissionId(null);
    }
  };

  // User Management filters & role change state
  const [userSearch, setUserSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [selectedTierByUser, setSelectedTierByUser] = useState<
    Record<string, CommunityRole>
  >({});
  const [pendingRoleChange, setPendingRoleChange] = useState<{
    user: AdminUserRecord;
    targetTier: CommunityRole;
    nextRoles: CommunityRole[];
  } | null>(null);
  const [isUpdatingRole, setIsUpdatingRole] = useState(false);

  // Event Oversight filters & moderation state
  const [eventSearch, setEventSearch] = useState("");
  const [eventStatusFilter, setEventStatusFilter] =
    useState<EventStatusFilter>("all");
  const [organizerFilter, setOrganizerFilter] = useState<string>("all");
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [busyEventId, setBusyEventId] = useState<string | null>(null);
  const [pendingEventConfirm, setPendingEventConfirm] = useState<{
    action: LifecycleConfirmAction;
    event: AdminEventRecord;
  } | null>(null);

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    title: string;
    message: string;
  } | null>(null);

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      if (roleFilter !== "all" && !u.roles.includes(roleFilter)) {
        return false;
      }
      if (userSearch.trim()) {
        const q = userSearch.toLowerCase().trim();
        const matchesName = u.full_name.toLowerCase().includes(q);
        const matchesEmail = u.email.toLowerCase().includes(q);
        return matchesName || matchesEmail;
      }
      return true;
    });
  }, [users, roleFilter, userSearch]);

  const organizersList = useMemo(() => {
    const map = new Map<string, { id: string; label: string }>();
    for (const ev of events) {
      if (!map.has(ev.organizer.id)) {
        const label = ev.organizer.email
          ? `${ev.organizer.full_name} (${ev.organizer.email})`
          : ev.organizer.full_name;
        map.set(ev.organizer.id, { id: ev.organizer.id, label });
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.label.localeCompare(b.label)
    );
  }, [events]);

  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      if (eventStatusFilter !== "all" && ev.status !== eventStatusFilter) {
        return false;
      }
      if (organizerFilter !== "all" && ev.organizer.id !== organizerFilter) {
        return false;
      }
      if (eventSearch.trim()) {
        const q = eventSearch.toLowerCase().trim();
        const matchesTitle = ev.title.toLowerCase().includes(q);
        const matchesCategory = ev.category.toLowerCase().includes(q);
        const matchesOrgName = ev.organizer.full_name.toLowerCase().includes(q);
        const matchesOrgEmail = ev.organizer.email.toLowerCase().includes(q);
        return (
          matchesTitle ||
          matchesCategory ||
          matchesOrgName ||
          matchesOrgEmail
        );
      }
      return true;
    });
  }, [events, eventStatusFilter, organizerFilter, eventSearch]);

  const selectedEventForDetails = useMemo(
    () =>
      selectedEventId
        ? events.find((e) => e.id === selectedEventId) ?? null
        : null,
    [events, selectedEventId]
  );

  // Live platform overview synced optimistically when roles or events change
  const computedOverview = useMemo(() => {
    if (migrationPending || fetchError) return overview;
    return {
      total_users: Math.max(overview.total_users, users.length),
      total_organizers: users.filter((u) => u.roles.includes("organizer"))
        .length,
      total_admins: users.filter((u) => u.roles.includes("admin")).length,
      total_events: events.length,
      published_events: events.filter((e) => e.status === "published").length,
      total_confirmed_registrations: overview.total_confirmed_registrations,
    };
  }, [overview, users, events, migrationPending, fetchError]);

  const handleRequestRoleUpdate = (user: AdminUserRecord) => {
    const currentTier = getPrimaryRoleTier(user.roles);
    const chosenTier = selectedTierByUser[user.id] ?? currentTier;

    if (chosenTier === currentTier) return;

    const nextRoles = buildRolesForTier(chosenTier);
    if (user.id === currentUserId && !nextRoles.includes("admin")) {
      setFeedback({
        type: "error",
        title: "Self-Demotion Blocked",
        message: "You cannot remove your own administrator access.",
      });
      return;
    }

    setPendingRoleChange({
      user,
      targetTier: chosenTier,
      nextRoles,
    });
  };

  const handleConfirmRoleUpdate = async () => {
    if (!pendingRoleChange || isUpdatingRole) return;

    setIsUpdatingRole(true);
    setFeedback(null);

    try {
      const { user, nextRoles, targetTier } = pendingRoleChange;
      const result = await updateUserRolesAction(user.id, nextRoles);

      if (result.error || !result.data) {
        setFeedback({
          type: "error",
          title: "Role Update Failed",
          message:
            result.error?.message || "Unable to update user account roles.",
        });
        setPendingRoleChange(null);
        return;
      }

      const updatedUser = result.data;
      setUserOverrides((prev) => ({
        ...prev,
        [user.id]: {
          ...user,
          roles: updatedUser.roles,
          updated_at: updatedUser.updated_at,
        },
      }));
      setSelectedTierByUser((prev) => {
        const copy = { ...prev };
        delete copy[user.id];
        return copy;
      });
      setPendingRoleChange(null);
      setFeedback({
        type: "success",
        title: "Account Role Updated",
        message: `${user.full_name || user.email} is now assigned the ${targetTier} role tier.`,
      });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        title: "Role Update Failed",
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while updating roles.",
      });
    } finally {
      setIsUpdatingRole(false);
    }
  };

  const executeEventStatusChange = async (
    event: AdminEventRecord,
    nextStatus: EventStatus
  ) => {
    if (busyEventId) return;

    if (!isValidEventStatusTransition(event.status, nextStatus)) {
      setFeedback({
        type: "error",
        title: "Invalid Status Transition",
        message: `Cannot transition "${event.title}" from ${event.status} to ${nextStatus}.`,
      });
      return;
    }

    setBusyEventId(event.id);
    setFeedback(null);

    try {
      const result = await updateEventStatusAction(event.id, nextStatus);
      if (result.error || !result.data) {
        setFeedback({
          type: "error",
          title: "Moderation Failed",
          message:
            result.error?.message || "Unable to update event status.",
        });
        return;
      }

      setEventOverrides((prev) => ({
        ...prev,
        [event.id]: {
          ...event,
          ...result.data!,
        },
      }));
      setPendingEventConfirm(null);
      setFeedback({
        type: "success",
        title: "Event Moderated",
        message: `"${event.title}" status changed to ${nextStatus}.`,
      });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        title: "Moderation Failed",
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while updating event status.",
      });
    } finally {
      setBusyEventId(null);
    }
  };

  const executeEventDelete = async (event: AdminEventRecord) => {
    if (busyEventId) return;

    setBusyEventId(event.id);
    setFeedback(null);

    try {
      const result = await deleteEventAction(event.id);
      if (result.error || !result.data) {
        setFeedback({
          type: "error",
          title: "Deletion Failed",
          message: result.error?.message || "Unable to delete this event.",
        });
        return;
      }

      setDeletedEventIds((prev) => ({ ...prev, [event.id]: true }));
      if (selectedEventId === event.id) {
        setSelectedEventId(null);
      }
      setPendingEventConfirm(null);
      setFeedback({
        type: "success",
        title: "Event Removed",
        message: `"${event.title}" was permanently deleted from the platform.`,
      });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        title: "Deletion Failed",
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while deleting the event.",
      });
    } finally {
      setBusyEventId(null);
    }
  };

  const handleRequestEventStatus = (event: Event, nextStatus: EventStatus) => {
    const adminEvent =
      events.find((e) => e.id === event.id) ??
      ({
        ...event,
        organizer: { id: event.organizer_id, full_name: "Organizer", email: "" },
      } as AdminEventRecord);

    if (nextStatus === "cancelled" || nextStatus === "completed") {
      setPendingEventConfirm({ action: nextStatus, event: adminEvent });
      return;
    }

    void executeEventStatusChange(adminEvent, nextStatus);
  };

  const handleRequestEventDelete = (event: Event) => {
    const adminEvent =
      events.find((e) => e.id === event.id) ??
      ({
        ...event,
        organizer: { id: event.organizer_id, full_name: "Organizer", email: "" },
      } as AdminEventRecord);
    setPendingEventConfirm({ action: "delete", event: adminEvent });
  };

  const handleConfirmLifecycle = () => {
    if (!pendingEventConfirm) return;
    if (pendingEventConfirm.action === "delete") {
      void executeEventDelete(pendingEventConfirm.event);
    } else {
      void executeEventStatusChange(
        pendingEventConfirm.event,
        pendingEventConfirm.action
      );
    }
  };

  const overviewCards = [
    {
      label: "Total Users",
      value: computedOverview.total_users,
      hint: `${computedOverview.total_admins} admin accounts`,
      icon: <Users className="w-5 h-5 text-[#302063]" />,
      iconBg: "bg-[#F4F0FF]",
      valueColor: "text-[#242136]",
    },
    {
      label: "Total Organizers",
      value: computedOverview.total_organizers,
      hint: "Approved event hosts",
      icon: <UserCog className="w-5 h-5 text-[#7543DF]" />,
      iconBg: "bg-[#F4F0FF]",
      valueColor: "text-[#7543DF]",
    },
    {
      label: "Total Events",
      value: computedOverview.total_events,
      hint: "Across all organizers",
      icon: <CalendarDays className="w-5 h-5 text-[#302063]" />,
      iconBg: "bg-purple-100/70",
      valueColor: "text-[#242136]",
    },
    {
      label: "Published Events",
      value: computedOverview.published_events,
      hint: "Live on Explore",
      icon: <Globe className="w-5 h-5 text-emerald-600" />,
      iconBg: "bg-emerald-50",
      valueColor: "text-emerald-700",
    },
    {
      label: "Confirmed Registrations",
      value: computedOverview.total_confirmed_registrations,
      hint: "Platform-wide RSVPs",
      icon: <Ticket className="w-5 h-5 text-[#7543DF]" />,
      iconBg: "bg-[#F4F0FF]",
      valueColor: "text-[#302063]",
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8FE] text-[#242136]">
      {/* Sticky Header */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-xl border-b border-purple-100/90 py-3.5 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              href="/admin/dashboard"
              className="p-2 rounded-xl text-[#64607D] hover:text-[#7543DF] hover:bg-[#F4F0FF] transition-colors"
              title="Return to Organizer Studio"
            >
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <Logo />
            <div className="hidden sm:flex items-center gap-2 text-xs text-[#64607D] pl-2 border-l border-purple-100">
              <Link href="/admin/dashboard" className="hover:text-[#7543DF]">
                Organizer Studio
              </Link>
              <span>/</span>
              <span className="font-bold text-[#302063]">Admin Oversight</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right hidden sm:block">
              <p className="text-xs font-bold text-[#242136] leading-none">
                {currentUserName}
              </p>
              <p className="text-[10px] text-[#64607D] leading-none mt-0.5">
                {currentUserEmail}
              </p>
            </div>
            <Link
              href="/admin/dashboard"
              className="px-3.5 py-1.5 rounded-full text-xs font-semibold text-[#7543DF] bg-[#F4F0FF] hover:bg-purple-100 border border-purple-200 transition-colors"
            >
              Organizer Studio
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
        {/* Hero Header */}
        <section className="relative rounded-3xl overflow-hidden bg-gradient-to-br from-[#302063] via-[#3C2278] to-[#5C33BF] text-white p-6 sm:p-8 shadow-xl shadow-purple-950/15 border border-purple-800/40">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-white/10 border border-white/15 text-purple-200">
                <Shield className="w-3.5 h-3.5 text-purple-300" />
                <span>PLATFORM ADMINISTRATION</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
                Admin Management &amp; Platform Oversight
              </h1>
              <p className="text-xs sm:text-sm text-purple-100/90 leading-relaxed">
                Manage community account roles, inspect platform-wide growth
                metrics, and moderate events across every organizer.
              </p>
            </div>

            <div className="flex items-center gap-2 bg-white/10 backdrop-blur-md px-4 py-2.5 rounded-2xl border border-white/15 text-xs shrink-0 self-start md:self-auto">
              <Lock className="w-4 h-4 text-emerald-300" />
              <span>Admin RLS Enforced</span>
            </div>
          </div>
        </section>

        {/* Migration Pending Banner */}
        {migrationPending && (
          <div className="p-4 sm:p-5 rounded-3xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-950 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold">
                Admin Oversight Database Migration Required
              </p>
              <p className="text-xs text-amber-900">
                Apply{" "}
                <code className="font-mono font-semibold">
                  supabase/migrations/20261211020000_admin_platform_oversight.sql
                </code>{" "}
                in your Supabase SQL Editor to enable admin user directory, role
                updates, platform overview metrics, and cross-organizer event
                oversight.
              </p>
            </div>
          </div>
        )}

        {/* Fetch Error Banner */}
        {fetchError && !migrationPending && (
          <div
            role="alert"
            className="p-4 sm:p-5 rounded-3xl bg-red-50 border border-red-200 text-xs sm:text-sm text-red-800 flex items-center gap-3"
          >
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />
            <span>{fetchError}</span>
          </div>
        )}

        {/* Feedback Banner */}
        {feedback && (
          <div
            role={feedback.type === "error" ? "alert" : "status"}
            className={`p-4 sm:p-5 rounded-3xl bg-white border shadow-md flex items-center justify-between gap-4 animate-fade-in ${
              feedback.type === "error"
                ? "border-red-200 shadow-red-950/5"
                : "border-emerald-200 shadow-emerald-950/5"
            }`}
          >
            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                  feedback.type === "error"
                    ? "bg-red-50 text-red-600"
                    : "bg-emerald-50 text-emerald-600"
                }`}
              >
                {feedback.type === "error" ? (
                  <AlertCircle className="w-5 h-5" />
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
              className="p-1.5 rounded-full text-[#64607D] hover:bg-purple-50"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Platform Overview (5 Real Supabase Metrics) */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg sm:text-xl font-black text-[#242136] tracking-tight">
              Platform Overview
            </h2>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#F4F0FF] text-[#7543DF] border border-purple-100">
              <Sparkles className="w-3.5 h-3.5" />
              <span>All Organizers &amp; Users</span>
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {overviewCards.map((card) => (
              <div
                key={card.label}
                className="bg-white rounded-3xl border border-purple-100/90 p-5 shadow-xs flex flex-col justify-between"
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
                  <h3 className="text-xs font-bold text-[#242136] mt-1">
                    {card.label}
                  </h3>
                  <p className="text-[11px] text-[#64607D] mt-0.5">
                    {card.hint}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Oversight Workspace Tabs */}
        <section className="space-y-5">
          <div className="flex flex-wrap items-center gap-2 border-b border-purple-100 pb-3">
            <button
              type="button"
              onClick={() => setActiveTab("users")}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold transition-all ${
                activeTab === "users"
                  ? "bg-[#302063] text-white shadow-sm"
                  : "bg-white text-[#64607D] border border-purple-100 hover:border-purple-300 hover:text-[#242136]"
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>User Management ({users.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("events")}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold transition-all ${
                activeTab === "events"
                  ? "bg-[#302063] text-white shadow-sm"
                  : "bg-white text-[#64607D] border border-purple-100 hover:border-purple-300 hover:text-[#242136]"
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>Platform Events ({events.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("submissions")}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold transition-all ${
                activeTab === "submissions"
                  ? "bg-[#302063] text-white shadow-sm"
                  : "bg-white text-[#64607D] border border-purple-100 hover:border-purple-300 hover:text-[#242136]"
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                External Submissions ({pendingSubmissionCount} pending)
              </span>
            </button>
          </div>

          {/* TAB 1: User Management */}
          {activeTab === "users" && (
            <div className="space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {(
                    [
                      { id: "all", label: `All (${users.length})` },
                      {
                        id: "participant",
                        label: `Participant (${
                          users.filter((u) => u.roles.includes("participant"))
                            .length
                        })`,
                      },
                      {
                        id: "organizer",
                        label: `Organizer (${
                          users.filter((u) => u.roles.includes("organizer"))
                            .length
                        })`,
                      },
                      {
                        id: "admin",
                        label: `Admin (${
                          users.filter((u) => u.roles.includes("admin")).length
                        })`,
                      },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setRoleFilter(tab.id)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap ${
                        roleFilter === tab.id
                          ? "bg-[#302063] text-white shadow-xs"
                          : "bg-white text-[#64607D] border border-purple-100 hover:border-purple-300"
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
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search user by name or email..."
                    className="w-full sm:w-72 pl-9 pr-4 py-2 text-xs rounded-full bg-white border border-purple-100 text-[#242136] placeholder-[#64607D]/60 focus:outline-none focus:ring-2 focus:ring-[#7543DF]"
                  />
                </div>
              </div>

              {filteredUsers.length > 0 ? (
                <>
                  {/* Desktop Table */}
                  <div className="hidden lg:block bg-white rounded-3xl border border-purple-100 shadow-xs overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-[#FAF8FE] border-b border-purple-100 text-[11px] font-bold uppercase tracking-wider text-[#64607D]">
                            <th className="py-3.5 px-5">User</th>
                            <th className="py-3.5 px-5">Current Roles</th>
                            <th className="py-3.5 px-5">Activity</th>
                            <th className="py-3.5 px-5">Joined</th>
                            <th className="py-3.5 px-5 text-right">
                              Manage Role
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-purple-50 text-xs">
                          {filteredUsers.map((u) => {
                            const isSelf = u.id === currentUserId;
                            const currentTier = getPrimaryRoleTier(u.roles);
                            const selectedTier =
                              selectedTierByUser[u.id] ?? currentTier;
                            const hasPendingChange = selectedTier !== currentTier;

                            return (
                              <tr
                                key={u.id}
                                className="hover:bg-[#FAF8FE]/70 transition-colors"
                              >
                                <td className="py-3.5 px-5">
                                  <div className="flex items-center gap-2">
                                    <span className="font-bold text-[#242136] text-sm">
                                      {u.full_name || "Community Member"}
                                    </span>
                                    {isSelf && (
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                        You
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs text-[#64607D] mt-0.5">
                                    {u.email || "No email"}
                                  </p>
                                </td>

                                <td className="py-3.5 px-5">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {u.roles.map(renderRoleBadge)}
                                  </div>
                                </td>

                                <td className="py-3.5 px-5 text-[#64607D]">
                                  <span>{u.events_count} hosted</span>
                                  <span className="mx-1.5">•</span>
                                  <span>
                                    {u.registrations_count} registered
                                  </span>
                                </td>

                                <td
                                  suppressHydrationWarning
                                  className="py-3.5 px-5 text-[#64607D]"
                                >
                                  {formatShortDate(u.created_at)}
                                </td>

                                <td className="py-3.5 px-5 text-right">
                                  <div className="inline-flex items-center justify-end gap-2">
                                    <select
                                      aria-label={`Select role tier for ${
                                        u.full_name || u.email
                                      }`}
                                      disabled={isSelf || migrationPending}
                                      value={selectedTier}
                                      onChange={(e) =>
                                        setSelectedTierByUser((prev) => ({
                                          ...prev,
                                          [u.id]: e.target
                                            .value as CommunityRole,
                                        }))
                                      }
                                      className="px-3 py-1.5 rounded-full text-xs font-semibold bg-[#FAF8FE] border border-purple-200 text-[#242136] focus:outline-none focus:ring-2 focus:ring-[#7543DF] disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                      <option value="participant">
                                        Participant
                                      </option>
                                      <option value="organizer">
                                        Organizer
                                      </option>
                                      <option value="admin">
                                        Administrator
                                      </option>
                                    </select>

                                    {isSelf ? (
                                      <span
                                        title="Admins cannot remove their own admin role"
                                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-500"
                                      >
                                        <Lock className="w-3 h-3" />
                                        <span>Locked</span>
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={
                                          !hasPendingChange || migrationPending
                                        }
                                        onClick={() =>
                                          handleRequestRoleUpdate(u)
                                        }
                                        className="px-3.5 py-1.5 rounded-full text-xs font-bold text-white bg-[#7543DF] hover:bg-[#6332C9] transition-all disabled:bg-purple-200 disabled:cursor-not-allowed"
                                      >
                                        Update
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Mobile Card Stack */}
                  <div className="grid grid-cols-1 gap-3 lg:hidden">
                    {filteredUsers.map((u) => {
                      const isSelf = u.id === currentUserId;
                      const currentTier = getPrimaryRoleTier(u.roles);
                      const selectedTier =
                        selectedTierByUser[u.id] ?? currentTier;
                      const hasPendingChange = selectedTier !== currentTier;

                      return (
                        <div
                          key={u.id}
                          className="bg-white rounded-3xl border border-purple-100 p-4 space-y-3 shadow-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <h3 className="text-sm font-bold text-[#242136]">
                                  {u.full_name || "Community Member"}
                                </h3>
                                {isSelf && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                    You
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-[#64607D]">
                                {u.email || "No email"}
                              </p>
                            </div>
                            <span
                              suppressHydrationWarning
                              className="text-[11px] text-[#64607D]"
                            >
                              {formatShortDate(u.created_at)}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {u.roles.map(renderRoleBadge)}
                          </div>

                          <div className="text-xs text-[#64607D]">
                            {u.events_count} events hosted •{" "}
                            {u.registrations_count} registered
                          </div>

                          <div className="pt-2 border-t border-purple-50 flex items-center justify-between gap-2">
                            <select
                              aria-label={`Select role tier for ${
                                u.full_name || u.email
                              }`}
                              disabled={isSelf || migrationPending}
                              value={selectedTier}
                              onChange={(e) =>
                                setSelectedTierByUser((prev) => ({
                                  ...prev,
                                  [u.id]: e.target.value as CommunityRole,
                                }))
                              }
                              className="flex-1 px-3 py-2 rounded-full text-xs font-semibold bg-[#FAF8FE] border border-purple-200 text-[#242136] disabled:opacity-50"
                            >
                              <option value="participant">Participant</option>
                              <option value="organizer">Organizer</option>
                              <option value="admin">Administrator</option>
                            </select>

                            {isSelf ? (
                              <span className="inline-flex items-center gap-1 px-3 py-2 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-500">
                                <Lock className="w-3 h-3" />
                                <span>Self-locked</span>
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={
                                  !hasPendingChange || migrationPending
                                }
                                onClick={() => handleRequestRoleUpdate(u)}
                                className="px-4 py-2 rounded-full text-xs font-bold text-white bg-[#7543DF] hover:bg-[#6332C9] disabled:bg-purple-200"
                              >
                                Update
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="bg-white rounded-3xl border border-purple-100 p-8 text-center space-y-2">
                  <Users className="w-8 h-8 text-[#7543DF] mx-auto" />
                  <h3 className="text-base font-bold text-[#242136]">
                    No matching users found
                  </h3>
                  <p className="text-xs text-[#64607D]">
                    {users.length === 0
                      ? "Registered user accounts will appear here."
                      : "Try adjusting your search query or role filter."}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Platform-Wide Event Oversight */}
          {activeTab === "events" && (
            <div className="space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {(
                    [
                      "all",
                      "published",
                      "draft",
                      "completed",
                      "cancelled",
                    ] as const
                  ).map((st) => {
                    const count =
                      st === "all"
                        ? events.length
                        : events.filter((e) => e.status === st).length;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setEventStatusFilter(st)}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-semibold capitalize transition-all whitespace-nowrap ${
                          eventStatusFilter === st
                            ? "bg-[#302063] text-white shadow-xs"
                            : "bg-white text-[#64607D] border border-purple-100 hover:border-purple-300"
                        }`}
                      >
                        {st} ({count})
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <select
                    aria-label="Filter by organizer"
                    value={organizerFilter}
                    onChange={(e) => setOrganizerFilter(e.target.value)}
                    className="px-3.5 py-2 text-xs rounded-full bg-white border border-purple-100 text-[#242136] focus:outline-none focus:ring-2 focus:ring-[#7543DF]"
                  >
                    <option value="all">All Organizers</option>
                    {organizersList.map((org) => (
                      <option key={org.id} value={org.id}>
                        {org.label}
                      </option>
                    ))}
                  </select>

                  <div className="relative">
                    <Search className="w-4 h-4 text-[#64607D] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={eventSearch}
                      onChange={(e) => setEventSearch(e.target.value)}
                      placeholder="Search event title or organizer..."
                      className="w-full sm:w-64 pl-9 pr-4 py-2 text-xs rounded-full bg-white border border-purple-100 text-[#242136] placeholder-[#64607D]/60 focus:outline-none focus:ring-2 focus:ring-[#7543DF]"
                    />
                  </div>
                </div>
              </div>

              {filteredEvents.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredEvents.map((ev) => {
                    const counts = registrationCounts[ev.id];
                    const isBusy = busyEventId === ev.id;

                    return (
                      <article
                        key={ev.id}
                        className="bg-white rounded-3xl border border-purple-100/90 p-5 shadow-xs hover:border-[#7543DF]/40 transition-all flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2 mb-1">
                                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#F4F0FF] text-[#7543DF] border border-purple-100">
                                  {ev.category}
                                </span>
                                {renderEventStatusBadge(ev.status)}
                              </div>
                              <h3
                                onClick={() => setSelectedEventId(ev.id)}
                                className="text-base font-bold text-[#242136] hover:text-[#7543DF] cursor-pointer line-clamp-2 transition-colors"
                              >
                                {ev.title}
                              </h3>
                            </div>
                          </div>

                          <div className="p-3 rounded-2xl bg-[#FAF8FE] border border-purple-50 text-xs space-y-1">
                            <p className="text-[#242136]">
                              <span className="text-[#64607D]">Organizer:</span>{" "}
                              <strong>{ev.organizer.full_name}</strong>
                              {ev.organizer.email && (
                                <span className="text-[#64607D]">
                                  {" "}
                                  ({ev.organizer.email})
                                </span>
                              )}
                            </p>
                            <p
                              suppressHydrationWarning
                              className="text-[#64607D]"
                            >
                              Schedule: {formatShortDate(ev.start_at)} •{" "}
                              <span className="capitalize">
                                {ev.event_type}
                              </span>
                            </p>
                            <p className="text-[#302063] font-semibold">
                              {counts?.registered_count ?? 0} confirmed
                              {(counts?.waitlisted_count ?? 0) > 0 &&
                                ` • ${counts.waitlisted_count} waitlisted`}
                              {ev.capacity !== null &&
                                ` / ${ev.capacity} capacity`}
                            </p>
                          </div>
                        </div>

                        <div className="space-y-2.5 pt-2 border-t border-purple-50">
                          {/* Moderation Status Controls */}
                          {(ev.status === "draft" ||
                            ev.status === "published") && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {ev.status === "draft" && (
                                <>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      handleRequestEventStatus(ev, "published")
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-600 hover:text-white transition-all disabled:opacity-50"
                                  >
                                    {isBusy ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Send className="w-3 h-3" />
                                    )}
                                    <span>Publish</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleRequestEventDelete(ev)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold text-red-600 bg-red-50 border border-red-200 hover:bg-red-600 hover:text-white transition-all disabled:opacity-50"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    <span>Delete</span>
                                  </button>
                                </>
                              )}

                              {ev.status === "published" && (
                                <>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      handleRequestEventStatus(ev, "draft")
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-600 hover:text-white transition-all disabled:opacity-50"
                                  >
                                    {isBusy ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <FileEdit className="w-3 h-3" />
                                    )}
                                    <span>Unpublish</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      handleRequestEventStatus(ev, "completed")
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold text-[#302063] bg-[#F4F0FF] border border-purple-200 hover:bg-[#7543DF] hover:text-white transition-all disabled:opacity-50"
                                  >
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>Complete</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      handleRequestEventStatus(ev, "cancelled")
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold text-red-600 bg-red-50 border border-red-200 hover:bg-red-600 hover:text-white transition-all disabled:opacity-50"
                                  >
                                    <XCircle className="w-3 h-3" />
                                    <span>Cancel</span>
                                  </button>
                                </>
                              )}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => setSelectedEventId(ev.id)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#64607D] hover:text-[#7543DF]"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Details</span>
                              </button>
                              <Link
                                href={`/admin/events/${ev.id}/registrations`}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#302063] hover:text-[#7543DF]"
                              >
                                <Users className="w-3.5 h-3.5 text-[#7543DF]" />
                                <span>Roster</span>
                              </Link>
                            </div>

                            <div className="flex items-center gap-2">
                              {(ev.status === "cancelled" ||
                                ev.status === "completed") && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleRequestEventDelete(ev)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold text-red-600 bg-red-50 border border-red-200 hover:bg-red-600 hover:text-white transition-all disabled:opacity-50"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Delete</span>
                                </button>
                              )}
                              <Link
                                href={`/admin/events/${ev.id}/edit`}
                                className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold text-[#7543DF] bg-[#F4F0FF] hover:bg-[#7543DF] hover:text-white transition-all"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>Edit</span>
                              </Link>
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="bg-white rounded-3xl border border-purple-100 p-8 text-center space-y-2">
                  <CalendarDays className="w-8 h-8 text-[#7543DF] mx-auto" />
                  <h3 className="text-base font-bold text-[#242136]">
                    No matching events found
                  </h3>
                  <p className="text-xs text-[#64607D]">
                    {events.length === 0
                      ? "Platform events created by organizers will appear here."
                      : "Try clearing your search, status filter, or organizer selection."}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: External Participant Submissions Moderation */}
          {activeTab === "submissions" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: "pending", label: `Pending (${pendingSubmissionCount})` },
                    { id: "approved", label: "Approved" },
                    { id: "rejected", label: "Rejected" },
                    { id: "all", label: `All (${submissions.length})` },
                  ] as Array<{ id: SubmissionFilter; label: string }>
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSubmissionFilter(item.id)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all ${
                      submissionFilter === item.id
                        ? "bg-[#7543DF] text-white shadow-xs"
                        : "bg-white text-[#64607D] border border-purple-100 hover:text-[#242136]"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {filteredSubmissions.length > 0 ? (
                <div className="space-y-4">
                  {filteredSubmissions.map((sub) => {
                    const isBusy = busySubmissionId === sub.id;
                    return (
                      <article
                        key={sub.id}
                        className="bg-white rounded-3xl border border-purple-100/90 p-5 sm:p-6 shadow-xs space-y-4"
                      >
                        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                                  sub.status === "approved"
                                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                    : sub.status === "rejected"
                                    ? "bg-rose-50 text-rose-700 border border-rose-200"
                                    : "bg-amber-50 text-amber-800 border border-amber-200"
                                }`}
                              >
                                {sub.status}
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#F4F0FF] text-[#7543DF] border border-purple-100">
                                {sub.category}
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 capitalize">
                                {sub.event_type}
                              </span>
                              {sub.source_platform && (
                                <span className="text-[11px] text-[#64607D] capitalize">
                                  Source: {sub.source_platform}
                                </span>
                              )}
                            </div>

                            <h3 className="text-base sm:text-lg font-black text-[#242136]">
                              {sub.title}
                            </h3>

                            <p className="text-xs text-[#64607D]">
                              Submitted by{" "}
                              <span className="font-semibold text-[#242136]">
                                {sub.submitter_full_name ||
                                  sub.submitter_email ||
                                  "Participant"}
                              </span>{" "}
                              {sub.submitter_email
                                ? `(${sub.submitter_email}) `
                                : ""}
                              • Starts {formatShortDate(sub.start_at)}
                              {sub.organizer_name
                                ? ` • External Host: ${sub.organizer_name}`
                                : ""}
                            </p>

                            {sub.description && (
                              <p className="text-xs text-[#64607D] line-clamp-3 leading-relaxed pt-1">
                                {sub.description}
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <a
                              href={sub.source_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold text-[#7543DF] bg-[#FAF8FE] hover:bg-[#F4F0FF] border border-purple-200"
                            >
                              <Globe className="w-3.5 h-3.5" />
                              <span>Source Link</span>
                            </a>
                          </div>
                        </div>

                        {sub.status === "pending" && (
                          <div className="pt-3 border-t border-purple-50 flex flex-col sm:flex-row sm:items-center gap-3">
                            <input
                              type="text"
                              value={moderationNotesById[sub.id] ?? ""}
                              disabled={isBusy}
                              onChange={(e) =>
                                setModerationNotesById((prev) => ({
                                  ...prev,
                                  [sub.id]: e.target.value,
                                }))
                              }
                              placeholder="Optional moderation note for participant..."
                              className="flex-1 px-3.5 py-2 rounded-xl text-xs bg-[#FAF8FE] border border-purple-200 focus:outline-none focus:border-[#7543DF]"
                            />

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  handleModerateSubmission(sub, "rejected")
                                }
                                className="inline-flex items-center gap-1 px-4 py-2 rounded-full text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-600 hover:text-white border border-rose-200 transition-all cursor-pointer disabled:opacity-50"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>Reject</span>
                              </button>

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  handleModerateSubmission(sub, "approved")
                                }
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition-all cursor-pointer disabled:opacity-50"
                              >
                                {isBusy ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                )}
                                <span>Approve &amp; Publish</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="bg-white rounded-3xl border border-purple-100 p-8 text-center space-y-2">
                  <Send className="w-8 h-8 text-[#7543DF] mx-auto" />
                  <h3 className="text-base font-bold text-[#242136]">
                    No event submissions in this view
                  </h3>
                  <p className="text-xs text-[#64607D]">
                    External event links submitted by participants via AI Event
                    Importer will appear here for review.
                  </p>
                </div>
              )}
            </div>
          )}
        </section>
      </main>

      <Footer reserveDockSpace />

      {/* Event Details Modal (reused with admin moderation callbacks) */}
      <EventDetailsModal
        event={selectedEventForDetails}
        isOpen={selectedEventForDetails !== null}
        onClose={() => setSelectedEventId(null)}
        onStatusChange={handleRequestEventStatus}
        onDeleteEvent={handleRequestEventDelete}
        isProcessing={
          selectedEventForDetails !== null &&
          busyEventId === selectedEventForDetails.id
        }
      />

      {/* Event Moderation Confirmation Modal */}
      <LifecycleConfirmModal
        isOpen={pendingEventConfirm !== null}
        action={pendingEventConfirm?.action ?? null}
        eventTitle={pendingEventConfirm?.event.title ?? ""}
        eventStatus={pendingEventConfirm?.event.status}
        isSubmitting={
          pendingEventConfirm !== null &&
          busyEventId === pendingEventConfirm.event.id
        }
        onConfirm={handleConfirmLifecycle}
        onCancel={() => setPendingEventConfirm(null)}
      />

      {/* User Role Update Confirmation Modal */}
      <AdminRoleConfirmModal
        isOpen={pendingRoleChange !== null}
        user={pendingRoleChange?.user ?? null}
        targetTier={pendingRoleChange?.targetTier ?? null}
        nextRoles={pendingRoleChange?.nextRoles ?? []}
        isSubmitting={isUpdatingRole}
        onConfirm={handleConfirmRoleUpdate}
        onCancel={() => setPendingRoleChange(null)}
      />

      <BottomDock
        isAuthenticated
        isOrganizerOrAdmin
        isAdmin
        unreadCount={0}
        notifOpen={false}
        onToggleNotifications={() => {}}
      />
    </div>
  );
}
