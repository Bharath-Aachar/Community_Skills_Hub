"use client";

import { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, CheckCircle2, X } from "lucide-react";
import { Event, EventStatus } from "@/types/event";
import type { EventRegistrationCounts } from "@/types/registration";
import type { EventAttendanceSummary } from "@/types/attendance";
import type { OrganizerAnalyticsSummary } from "@/types/analytics";
import { computeOrganizerAnalytics } from "@/lib/analytics";
import { isValidEventStatusTransition } from "@/lib/events/validation";
import {
  deleteEventAction,
  updateEventStatusAction,
} from "@/app/admin/events/actions";
import DashboardNav from "./DashboardNav";
import DashboardHero from "./DashboardHero";
import EventMetrics, { EventMetricsData } from "./EventMetrics";
import OrganizerAnalytics from "./OrganizerAnalytics";
import QuickActions from "./QuickActions";
import RecentEvents from "./RecentEvents";
import PlaceholderModal, { ModalType } from "./PlaceholderModal";
import LifecycleConfirmModal, {
  LifecycleConfirmAction,
} from "./LifecycleConfirmModal";
import DashboardErrorState from "./DashboardErrorState";
import Footer from "@/components/Footer";
import BottomDock from "@/components/BottomDock";

export type EventFilterStatus =
  | "all"
  | "published"
  | "draft"
  | "completed"
  | "cancelled";

function CreationBanner() {
  const searchParams = useSearchParams();
  const created = searchParams.get("created");
  const updated = searchParams.get("updated");
  const status = searchParams.get("status");
  const title = searchParams.get("title");
  const [dismissed, setDismissed] = useState(false);

  const isUpdated = updated === "true";
  const isCreated = created === "true";

  if ((!isCreated && !isUpdated) || dismissed) return null;

  const heading = isUpdated
    ? status === "published"
      ? "Event Updated & Published!"
      : status === "draft"
      ? "Draft Updated in Studio"
      : "Event Updated Successfully!"
    : status === "published"
    ? "Event Published Successfully!"
    : "Draft Saved to Studio";

  const descriptionSuffix = isUpdated
    ? status === "published"
      ? "has been updated and is live in the public explore catalog."
      : "draft changes have been saved privately. You can publish it anytime."
    : status === "published"
    ? "is now live and visible in the public explore catalog."
    : "is saved privately. You can publish it anytime.";

  return (
    <div className="p-4 sm:p-5 rounded-3xl bg-white border border-emerald-200 shadow-md shadow-emerald-950/5 flex items-center justify-between gap-4 animate-fade-in">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
          <CheckCircle2 className="w-5 h-5" />
        </div>
        <div>
          <h4 className="text-sm font-bold text-[#242136]">{heading}</h4>
          <p className="text-xs text-[#64607D] mt-0.5">
            {title ? `"${title}"` : "Your event"} {descriptionSuffix}
          </p>
        </div>
      </div>
      <button
        onClick={() => setDismissed(true)}
        className="p-1.5 rounded-full text-[#64607D] hover:bg-emerald-50 transition-colors"
        aria-label="Dismiss banner"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

interface OrganizerDashboardClientProps {
  userName: string;
  userEmail: string;
  roles: string[];
  events: Event[];
  metrics: EventMetricsData;
  analytics?: OrganizerAnalyticsSummary;
  registrationCounts?: Record<string, EventRegistrationCounts>;
  attendanceCounts?: Record<string, EventAttendanceSummary>;
  announcementCounts?: Record<string, number>;
  fetchError?: string | null;
}

export default function OrganizerDashboardClient({
  userName,
  userEmail,
  roles,
  events,
  metrics,
  analytics,
  registrationCounts = {},
  attendanceCounts = {},
  announcementCounts = {},
  fetchError,
}: OrganizerDashboardClientProps) {
  const resolvedAnalytics =
    analytics ??
    computeOrganizerAnalytics(events, registrationCounts, attendanceCounts);
  const router = useRouter();

  // Modal state
  const [modalType, setModalType] = useState<ModalType>(null);
  const [selectedEventTitle, setSelectedEventTitle] = useState<string | undefined>(undefined);

  // Active filter state
  const [activeFilter, setActiveFilter] = useState<EventFilterStatus>("all");

  // Lifecycle management state
  const [busyEventId, setBusyEventId] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<{
    action: LifecycleConfirmAction;
    event: Event;
  } | null>(null);
  const [lifecycleFeedback, setLifecycleFeedback] = useState<{
    type: "success" | "error";
    title: string;
    message: string;
  } | null>(null);

  const handleOpenModal = (type: ModalType, eventTitle?: string) => {
    setSelectedEventTitle(eventTitle);
    setModalType(type);
  };

  const handleCloseModal = () => {
    setModalType(null);
    setSelectedEventTitle(undefined);
  };

  const handleFilterChange = (status: EventFilterStatus) => {
    setActiveFilter(status);
  };

  const executeStatusChange = async (event: Event, nextStatus: EventStatus) => {
    if (busyEventId) return;

    if (!isValidEventStatusTransition(event.status, nextStatus)) {
      setLifecycleFeedback({
        type: "error",
        title: "Invalid Status Transition",
        message: `Cannot move "${event.title}" from ${event.status} to ${nextStatus}.`,
      });
      return;
    }

    setBusyEventId(event.id);
    setLifecycleFeedback(null);

    try {
      const result = await updateEventStatusAction(event.id, nextStatus);

      if (result.error || !result.data) {
        setLifecycleFeedback({
          type: "error",
          title: "Status Update Failed",
          message:
            result.error?.message || "Unable to update the event status.",
        });
        return;
      }

      const labels: Record<EventStatus, { title: string; detail: string }> = {
        published: {
          title: "Event Published",
          detail: `"${event.title}" is now live in the community catalog.`,
        },
        draft: {
          title: "Event Moved to Draft",
          detail: `"${event.title}" has been unpublished and saved privately as a draft.`,
        },
        completed: {
          title: "Event Marked as Completed",
          detail: `"${event.title}" has been archived as a completed session.`,
        },
        cancelled: {
          title: "Event Cancelled",
          detail: `"${event.title}" has been cancelled and removed from active discovery.`,
        },
      };

      setLifecycleFeedback({
        type: "success",
        title: labels[nextStatus].title,
        message: labels[nextStatus].detail,
      });
      setPendingConfirm(null);
      router.refresh();
    } catch (err) {
      setLifecycleFeedback({
        type: "error",
        title: "Status Update Failed",
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while updating event status.",
      });
    } finally {
      setBusyEventId(null);
    }
  };

  const executeDeleteEvent = async (event: Event) => {
    if (busyEventId) return;

    setBusyEventId(event.id);
    setLifecycleFeedback(null);

    try {
      const result = await deleteEventAction(event.id);

      if (result.error || !result.data) {
        setLifecycleFeedback({
          type: "error",
          title: "Deletion Failed",
          message: result.error?.message || "Unable to delete this event.",
        });
        return;
      }

      setLifecycleFeedback({
        type: "success",
        title: "Event Deleted",
        message: `"${event.title}" and any unreferenced poster assets were permanently removed.`,
      });
      setPendingConfirm(null);
      router.refresh();
    } catch (err) {
      setLifecycleFeedback({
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

  const handleRequestStatusChange = (event: Event, nextStatus: EventStatus) => {
    if (busyEventId) return;

    if (!isValidEventStatusTransition(event.status, nextStatus)) {
      setLifecycleFeedback({
        type: "error",
        title: "Invalid Status Transition",
        message: `Cannot move "${event.title}" from ${event.status} to ${nextStatus}.`,
      });
      return;
    }

    if (nextStatus === "cancelled" || nextStatus === "completed") {
      setPendingConfirm({ action: nextStatus, event });
      return;
    }

    void executeStatusChange(event, nextStatus);
  };

  const handleRequestDelete = (event: Event) => {
    if (busyEventId) return;
    setPendingConfirm({ action: "delete", event });
  };

  const handleConfirmLifecycleAction = () => {
    if (!pendingConfirm) return;
    if (pendingConfirm.action === "delete") {
      void executeDeleteEvent(pendingConfirm.event);
    } else {
      void executeStatusChange(pendingConfirm.event, pendingConfirm.action);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8FE] text-[#242136] selection:bg-[#F4F0FF] selection:text-[#7543DF]">
      {/* 1. Visually Interesting Floating Navigation Bar */}
      <DashboardNav
        userName={userName}
        userEmail={userEmail}
        roles={roles}
        onOpenModal={handleOpenModal}
      />

      {/* Main Studio Content Area */}
      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 space-y-10 sm:space-y-12 pb-16">
        {/* Creation Success Banner (Dismissible) */}
        <Suspense fallback={null}>
          <CreationBanner />
        </Suspense>

        {/* Lifecycle Action Feedback Banner */}
        {lifecycleFeedback && (
          <div
            role={lifecycleFeedback.type === "error" ? "alert" : "status"}
            className={`p-4 sm:p-5 rounded-3xl bg-white border shadow-md flex items-center justify-between gap-4 animate-fade-in ${
              lifecycleFeedback.type === "error"
                ? "border-red-200 shadow-red-950/5"
                : "border-emerald-200 shadow-emerald-950/5"
            }`}
          >
            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                  lifecycleFeedback.type === "error"
                    ? "bg-red-50 text-red-600"
                    : "bg-emerald-50 text-emerald-600"
                }`}
              >
                {lifecycleFeedback.type === "error" ? (
                  <AlertCircle className="w-5 h-5" />
                ) : (
                  <CheckCircle2 className="w-5 h-5" />
                )}
              </div>
              <div>
                <h4 className="text-sm font-bold text-[#242136]">
                  {lifecycleFeedback.title}
                </h4>
                <p className="text-xs text-[#64607D] mt-0.5">
                  {lifecycleFeedback.message}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLifecycleFeedback(null)}
              className="p-1.5 rounded-full text-[#64607D] hover:bg-purple-50 transition-colors"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* 2. Welcome Hero with 2D Community Animation */}
        <DashboardHero userName={userName} />

        {/* Database Error Handling if query failed */}
        {fetchError ? (
          <DashboardErrorState message={fetchError} />
        ) : (
          <>
            {/* 3. Event Overview (Real database-backed metrics) */}
            <EventMetrics
              metrics={metrics}
              activeFilter={activeFilter}
              onFilterClick={handleFilterChange}
            />

            {/* 4. Quick Actions Bento Strip */}
            <QuickActions
              onOpenModal={handleOpenModal}
              onFilterChange={handleFilterChange}
            />

            {/* 5. Organizer Analytics & Performance Insights */}
            <OrganizerAnalytics analytics={resolvedAnalytics} />

            {/* 6. Recent Events Grid with Search and Filter */}
            <RecentEvents
              events={events}
              registrationCounts={registrationCounts}
              attendanceCounts={attendanceCounts}
              announcementCounts={announcementCounts}
              activeFilter={activeFilter}
              onFilterChange={handleFilterChange}
              onOpenModal={handleOpenModal}
              onStatusChange={handleRequestStatusChange}
              onDeleteEvent={handleRequestDelete}
              busyEventId={busyEventId}
            />
          </>
        )}
      </main>

      {/* Reusable Placeholder / Preview Modal */}
      <PlaceholderModal
        type={modalType}
        isOpen={modalType !== null}
        onClose={handleCloseModal}
        eventTitle={selectedEventTitle}
      />

      {/* Lifecycle Confirmation Modal (Delete / Cancel / Complete) */}
      <LifecycleConfirmModal
        isOpen={pendingConfirm !== null}
        action={pendingConfirm?.action ?? null}
        eventTitle={pendingConfirm?.event.title ?? ""}
        eventStatus={pendingConfirm?.event.status}
        isSubmitting={
          pendingConfirm !== null && busyEventId === pendingConfirm.event.id
        }
        onConfirm={handleConfirmLifecycleAction}
        onCancel={() => setPendingConfirm(null)}
      />

      {/* Footer */}
      <Footer reserveDockSpace />

      <BottomDock
        isAuthenticated
        isOrganizerOrAdmin
        isAdmin={roles.includes("admin")}
        unreadCount={0}
        notifOpen={false}
        onToggleNotifications={() => {}}
      />
    </div>
  );
}
