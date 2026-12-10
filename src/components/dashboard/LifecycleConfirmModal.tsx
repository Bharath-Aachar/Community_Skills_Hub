"use client";

import { useEffect } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Trash2,
  X,
  XCircle,
} from "lucide-react";

export type LifecycleConfirmAction = "delete" | "cancelled" | "completed";

interface LifecycleConfirmModalProps {
  isOpen: boolean;
  action: LifecycleConfirmAction | null;
  eventTitle: string;
  eventStatus?: string;
  isSubmitting: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function LifecycleConfirmModal({
  isOpen,
  action,
  eventTitle,
  eventStatus,
  isSubmitting,
  onConfirm,
  onCancel,
}: LifecycleConfirmModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) {
        onCancel();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isSubmitting, onCancel]);

  if (!isOpen || !action) return null;

  const configMap = {
    delete: {
      title: "Delete Event Permanently?",
      badge: "Destructive Action",
      badgeClass: "bg-red-50 text-red-700 border-red-200",
      iconBg: "bg-red-50 border-red-100 text-red-600",
      icon: <Trash2 className="w-6 h-6" />,
      description:
        eventStatus === "published"
          ? "This event is currently published. Deleting it will permanently remove the listing and its uploaded poster from the platform."
          : "Deleting this event will permanently remove it and clean up its uploaded poster from storage. This action cannot be undone.",
      confirmLabel: "Delete Event",
      confirmClass:
        "bg-red-600 hover:bg-red-700 text-white shadow-md shadow-red-600/20",
    },
    cancelled: {
      title: "Cancel This Event?",
      badge: "Status Change",
      badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
      iconBg: "bg-amber-50 border-amber-100 text-amber-600",
      icon: <XCircle className="w-6 h-6" />,
      description:
        "Cancelling removes the event from the public Explore catalog and marks it as Cancelled. Cancelled events cannot be republished later.",
      confirmLabel: "Confirm Cancellation",
      confirmClass:
        "bg-red-600 hover:bg-red-700 text-white shadow-md shadow-red-600/20",
    },
    completed: {
      title: "Mark Event as Completed?",
      badge: "Archive Session",
      badgeClass: "bg-[#F4F0FF] text-[#7543DF] border-purple-200",
      iconBg: "bg-[#F4F0FF] border-purple-100 text-[#7543DF]",
      icon: <CheckCircle2 className="w-6 h-6" />,
      description:
        "Marking this event as Completed archives it from active public discovery and records it in your Completed metrics. Completed events cannot transition back to active status.",
      confirmLabel: "Mark as Completed",
      confirmClass:
        "bg-[#7543DF] hover:bg-[#6332C9] text-white shadow-md shadow-[#7543DF]/20",
    },
  } as const;

  const cfg = configMap[action];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="lifecycle-confirm-title"
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-[#1E1242]/55 backdrop-blur-sm animate-fade-in"
      onClick={() => {
        if (!isSubmitting) onCancel();
      }}
    >
      <div
        className="relative w-full max-w-md bg-white rounded-3xl p-6 sm:p-7 border border-purple-100 shadow-2xl shadow-purple-950/25 text-[#242136]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          disabled={isSubmitting}
          onClick={onCancel}
          className="absolute top-5 right-5 p-2 rounded-full text-[#64607D] hover:text-[#242136] hover:bg-[#F4F0FF] transition-colors disabled:opacity-50"
          aria-label="Close confirmation dialog"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-start gap-4 mb-4 pr-8">
          <div
            className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 ${cfg.iconBg}`}
          >
            {cfg.icon}
          </div>
          <div>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border mb-1.5 ${cfg.badgeClass}`}
            >
              <AlertTriangle className="w-3 h-3" />
              <span>{cfg.badge}</span>
            </span>
            <h3
              id="lifecycle-confirm-title"
              className="text-lg sm:text-xl font-black text-[#242136] tracking-tight"
            >
              {cfg.title}
            </h3>
          </div>
        </div>

        <div className="bg-[#FAF8FE] rounded-2xl p-3.5 border border-purple-100 mb-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#64607D]">
            Target Event
          </p>
          <p className="text-sm font-bold text-[#242136] mt-0.5 line-clamp-2">
            {eventTitle}
          </p>
        </div>

        <p className="text-xs sm:text-sm text-[#64607D] leading-relaxed mb-6">
          {cfg.description}
        </p>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onCancel}
            className="w-full sm:w-auto px-5 py-2.5 rounded-full text-xs font-semibold text-[#64607D] bg-white border border-purple-200 hover:bg-[#F4F0FF] hover:text-[#242136] transition-colors disabled:opacity-50"
          >
            Keep Event
          </button>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={onConfirm}
            className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full text-xs font-bold transition-all active:scale-95 disabled:opacity-60 disabled:pointer-events-none ${cfg.confirmClass}`}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Processing...</span>
              </>
            ) : (
              <span>{cfg.confirmLabel}</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
