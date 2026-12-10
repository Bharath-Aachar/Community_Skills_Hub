"use client";

import { useEffect } from "react";
import { AlertTriangle, Loader2, ShieldAlert, ShieldCheck, X } from "lucide-react";
import type { AdminUserRecord, CommunityRole } from "@/types/admin";

interface AdminRoleConfirmModalProps {
  isOpen: boolean;
  user: AdminUserRecord | null;
  targetTier: CommunityRole | null;
  nextRoles: CommunityRole[];
  isSubmitting: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

const TIER_LABELS: Record<CommunityRole, string> = {
  participant: "Participant",
  organizer: "Organizer",
  admin: "Administrator",
};

export default function AdminRoleConfirmModal({
  isOpen,
  user,
  targetTier,
  nextRoles,
  isSubmitting,
  onConfirm,
  onCancel,
}: AdminRoleConfirmModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) {
        onCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, isSubmitting, onCancel]);

  if (!isOpen || !user || !targetTier) return null;

  const isGrantingAdmin =
    targetTier === "admin" && !user.roles.includes("admin");

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-role-confirm-title"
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
          aria-label="Close role confirmation dialog"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-start gap-4 mb-4 pr-8">
          <div
            className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 ${
              isGrantingAdmin
                ? "bg-amber-50 border-amber-200 text-amber-700"
                : "bg-[#F4F0FF] border-purple-100 text-[#7543DF]"
            }`}
          >
            {isGrantingAdmin ? (
              <ShieldAlert className="w-6 h-6" />
            ) : (
              <ShieldCheck className="w-6 h-6" />
            )}
          </div>
          <div>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border mb-1.5 ${
                isGrantingAdmin
                  ? "bg-amber-50 text-amber-800 border-amber-200"
                  : "bg-[#F4F0FF] text-[#7543DF] border-purple-200"
              }`}
            >
              <AlertTriangle className="w-3 h-3" />
              <span>
                {isGrantingAdmin ? "High Privilege Change" : "Role Assignment"}
              </span>
            </span>
            <h3
              id="admin-role-confirm-title"
              className="text-lg font-black text-[#242136] tracking-tight"
            >
              Change User Role to {TIER_LABELS[targetTier]}?
            </h3>
          </div>
        </div>

        <div className="bg-[#FAF8FE] rounded-2xl p-3.5 border border-purple-100 space-y-2 mb-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#64607D]">
              Account
            </p>
            <p className="text-sm font-bold text-[#242136] mt-0.5">
              {user.full_name || "Community Member"}
            </p>
            {user.email && (
              <p className="text-xs text-[#64607D]">{user.email}</p>
            )}
          </div>

          <div className="pt-2 border-t border-purple-100/70 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#64607D]">
              Current:{" "}
              <strong className="text-[#242136] capitalize">
                {user.roles.join(", ")}
              </strong>
            </span>
            <span className="text-[#7543DF]">
              New:{" "}
              <strong className="capitalize">{nextRoles.join(", ")}</strong>
            </span>
          </div>
        </div>

        <p className="text-xs sm:text-sm text-[#64607D] leading-relaxed mb-6">
          {isGrantingAdmin
            ? "Granting Administrator access allows this account to manage platform users, roles, and all organizer events."
            : targetTier === "organizer"
            ? "Organizer access allows this account to create, publish, and manage their own events, rosters, attendance, and announcements."
            : "Participant access restricts this account to discovering and registering for published community events."}
        </p>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onCancel}
            className="w-full sm:w-auto px-5 py-2.5 rounded-full text-xs font-semibold text-[#64607D] bg-white border border-purple-200 hover:bg-[#F4F0FF] hover:text-[#242136] transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onConfirm}
            className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full text-xs font-bold text-white transition-all shadow-md active:scale-95 disabled:opacity-60 ${
              isGrantingAdmin
                ? "bg-amber-600 hover:bg-amber-700 shadow-amber-600/20"
                : "bg-[#7543DF] hover:bg-[#6332C9] shadow-[#7543DF]/20"
            }`}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Updating Role...</span>
              </>
            ) : (
              <span>Confirm Role Change</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
