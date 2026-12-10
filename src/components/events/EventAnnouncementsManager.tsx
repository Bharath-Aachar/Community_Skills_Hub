"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  Megaphone,
  Pencil,
  Plus,
  Send,
  Trash2,
  X,
} from "lucide-react";
import type { EventStatus } from "@/types/event";
import type { EventAnnouncement } from "@/types/announcement";
import {
  ANNOUNCEMENT_MESSAGE_MAX,
  ANNOUNCEMENT_TITLE_MAX,
  validateAnnouncementFields,
} from "@/lib/announcements/validation";
import {
  createAnnouncementAction,
  deleteAnnouncementAction,
  updateAnnouncementAction,
} from "@/app/admin/events/[id]/registrations/actions";

interface EventAnnouncementsManagerProps {
  eventId: string;
  eventStatus: EventStatus;
  initialAnnouncements: EventAnnouncement[];
  migrationPending?: boolean;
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

function wasAnnouncementEdited(item: EventAnnouncement): boolean {
  const created = new Date(item.created_at).getTime();
  const updated = new Date(item.updated_at).getTime();
  return Number.isFinite(created) && Number.isFinite(updated) && updated - created > 1500;
}

export default function EventAnnouncementsManager({
  eventId,
  eventStatus,
  initialAnnouncements,
  migrationPending = false,
}: EventAnnouncementsManagerProps) {
  const router = useRouter();
  const [localUpserts, setLocalUpserts] = useState<
    Record<string, EventAnnouncement>
  >({});
  const [localDeletedIds, setLocalDeletedIds] = useState<
    Record<string, boolean>
  >({});

  const announcements = useMemo(() => {
    const merged = new Map<string, EventAnnouncement>();
    for (const item of initialAnnouncements) {
      if (!localDeletedIds[item.id]) {
        merged.set(item.id, item);
      }
    }
    for (const item of Object.values(localUpserts)) {
      if (!localDeletedIds[item.id]) {
        merged.set(item.id, item);
      }
    }
    return Array.from(merged.values()).sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  }, [initialAnnouncements, localUpserts, localDeletedIds]);

  // Create form state
  const [isComposerOpen, setIsComposerOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newMessage, setNewMessage] = useState("");
  const [createFieldErrors, setCreateFieldErrors] = useState<
    Record<string, string>
  >({});
  const [isCreating, setIsCreating] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editMessage, setEditMessage] = useState("");
  const [editFieldErrors, setEditFieldErrors] = useState<
    Record<string, string>
  >({});
  const [isUpdating, setIsUpdating] = useState(false);

  // Delete confirmation modal state
  const [pendingDelete, setPendingDelete] =
    useState<EventAnnouncement | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!pendingDelete) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isDeleting) {
        setPendingDelete(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pendingDelete, isDeleting]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreating || migrationPending) return;

    const validation = validateAnnouncementFields({
      title: newTitle,
      message: newMessage,
    });
    if (!validation.isValid) {
      setCreateFieldErrors(validation.fieldErrors);
      return;
    }

    setCreateFieldErrors({});
    setIsCreating(true);
    setFeedback(null);

    try {
      const result = await createAnnouncementAction(
        eventId,
        newTitle.trim(),
        newMessage.trim()
      );

      if (result.error || !result.data) {
        if (result.error?.fieldErrors) {
          setCreateFieldErrors(result.error.fieldErrors);
        }
        setFeedback({
          type: "error",
          message:
            result.error?.message || "Unable to publish announcement.",
        });
        return;
      }

      const created = result.data;
      setLocalUpserts((prev) => ({ ...prev, [created.id]: created }));
      setNewTitle("");
      setNewMessage("");
      setIsComposerOpen(false);
      setFeedback({
        type: "success",
        message: `Published announcement "${created.title}".`,
      });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while publishing announcement.",
      });
    } finally {
      setIsCreating(false);
    }
  };

  const startEditing = (item: EventAnnouncement) => {
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditMessage(item.message);
    setEditFieldErrors({});
    setFeedback(null);
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditTitle("");
    setEditMessage("");
    setEditFieldErrors({});
  };

  const handleUpdateSubmit = async (e: React.FormEvent, itemId: string) => {
    e.preventDefault();
    if (isUpdating || migrationPending) return;

    const validation = validateAnnouncementFields({
      title: editTitle,
      message: editMessage,
    });
    if (!validation.isValid) {
      setEditFieldErrors(validation.fieldErrors);
      return;
    }

    setEditFieldErrors({});
    setIsUpdating(true);
    setFeedback(null);

    try {
      const result = await updateAnnouncementAction(
        itemId,
        eventId,
        editTitle.trim(),
        editMessage.trim()
      );

      if (result.error || !result.data) {
        if (result.error?.fieldErrors) {
          setEditFieldErrors(result.error.fieldErrors);
        }
        setFeedback({
          type: "error",
          message:
            result.error?.message || "Unable to update announcement.",
        });
        return;
      }

      const updated = result.data;
      setLocalUpserts((prev) => ({ ...prev, [updated.id]: updated }));
      cancelEditing();
      setFeedback({
        type: "success",
        message: `Updated announcement "${updated.title}".`,
      });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while updating announcement.",
      });
    } finally {
      setIsUpdating(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete || isDeleting || migrationPending) return;

    setIsDeleting(true);
    setFeedback(null);

    try {
      const target = pendingDelete;
      const result = await deleteAnnouncementAction(target.id, eventId);

      if (result.error || !result.data) {
        setFeedback({
          type: "error",
          message:
            result.error?.message || "Unable to delete announcement.",
        });
        setPendingDelete(null);
        return;
      }

      setLocalDeletedIds((prev) => ({ ...prev, [target.id]: true }));
      if (editingId === target.id) {
        cancelEditing();
      }
      setPendingDelete(null);
      setFeedback({
        type: "success",
        message: `Deleted announcement "${target.title}".`,
      });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while deleting announcement.",
      });
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <section
      id="announcements"
      className="bg-white rounded-3xl border border-purple-100 p-5 sm:p-7 shadow-xs space-y-5 scroll-mt-24"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#F4F0FF] text-[#7543DF] flex items-center justify-center">
              <Megaphone className="w-4 h-4" />
            </div>
            <h2 className="text-lg sm:text-xl font-black text-[#242136] tracking-tight">
              Event Announcements
            </h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#F4F0FF] text-[#7543DF] border border-purple-100">
              {announcements.length}
            </span>
          </div>
          <p className="text-xs text-[#64607D]">
            Post schedule updates, preparation notes, or venue instructions
            visible exclusively to confirmed registered participants.
          </p>
        </div>

        <button
          type="button"
          disabled={migrationPending}
          onClick={() => {
            setIsComposerOpen((prev) => !prev);
            setCreateFieldErrors({});
            setFeedback(null);
          }}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-xs font-bold text-white bg-[#7543DF] hover:bg-[#6332C9] transition-all shadow-sm shadow-[#7543DF]/20 active:scale-95 disabled:opacity-50 shrink-0"
        >
          {isComposerOpen ? (
            <>
              <X className="w-3.5 h-3.5" />
              <span>Close Composer</span>
            </>
          ) : (
            <>
              <Plus className="w-3.5 h-3.5" />
              <span>New Announcement</span>
            </>
          )}
        </button>
      </div>

      {/* Migration pending notice */}
      {migrationPending && (
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Announcements database migration has not been applied yet. Apply{" "}
            <code className="font-mono font-semibold">
              20261211010000_create_event_announcements.sql
            </code>{" "}
            in Supabase SQL Editor to enable publishing announcements.
          </span>
        </div>
      )}

      {/* Draft visibility note */}
      {eventStatus === "draft" && !migrationPending && (
        <div className="p-3.5 rounded-2xl bg-[#FAF8FE] border border-purple-100 text-xs text-[#64607D] flex items-center gap-2.5">
          <Clock className="w-4 h-4 text-[#7543DF] shrink-0" />
          <span>
            This event is currently a <strong>draft</strong>. Announcements you
            prepare here will become visible to registered participants once the
            event is published.
          </span>
        </div>
      )}

      {/* Feedback Banner */}
      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`p-3.5 rounded-2xl border text-xs flex items-center justify-between gap-3 ${
            feedback.type === "error"
              ? "bg-red-50 border-red-200 text-red-700"
              : "bg-emerald-50 border-emerald-200 text-emerald-800"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "error" ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span className="font-medium">{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 rounded-full hover:bg-black/5"
            aria-label="Dismiss announcement notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Create Announcement Form */}
      {isComposerOpen && (
        <form
          onSubmit={handleCreateSubmit}
          className="p-5 rounded-3xl bg-[#FAF8FE] border border-purple-200/80 space-y-4 animate-fade-in"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-[#302063]">
              Compose Announcement
            </h3>
            <span className="text-[11px] text-[#64607D]">
              Visible to confirmed registrants
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="announcement-title"
                className="text-xs font-bold text-[#242136]"
              >
                Title <span className="text-red-500">*</span>
              </label>
              <span className="text-[11px] text-[#64607D]">
                {newTitle.trim().length}/{ANNOUNCEMENT_TITLE_MAX}
              </span>
            </div>
            <input
              id="announcement-title"
              type="text"
              value={newTitle}
              maxLength={ANNOUNCEMENT_TITLE_MAX}
              onChange={(e) => {
                setNewTitle(e.target.value);
                if (createFieldErrors.title) {
                  setCreateFieldErrors((prev) => ({ ...prev, title: "" }));
                }
              }}
              placeholder="e.g., Pre-workshop setup instructions & Zoom check-in"
              className={`w-full px-4 py-2.5 text-sm rounded-2xl bg-white border text-[#242136] placeholder-[#64607D]/60 focus:outline-none focus:ring-2 focus:ring-[#7543DF] ${
                createFieldErrors.title ? "border-red-300" : "border-purple-200"
              }`}
            />
            {createFieldErrors.title && (
              <p className="text-xs text-red-600 font-medium">
                {createFieldErrors.title}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="announcement-message"
                className="text-xs font-bold text-[#242136]"
              >
                Message <span className="text-red-500">*</span>
              </label>
              <span className="text-[11px] text-[#64607D]">
                {newMessage.trim().length}/{ANNOUNCEMENT_MESSAGE_MAX}
              </span>
            </div>
            <textarea
              id="announcement-message"
              rows={4}
              value={newMessage}
              maxLength={ANNOUNCEMENT_MESSAGE_MAX}
              onChange={(e) => {
                setNewMessage(e.target.value);
                if (createFieldErrors.message) {
                  setCreateFieldErrors((prev) => ({ ...prev, message: "" }));
                }
              }}
              placeholder="Share clear updates, required tools, room changes, or reminders for attendees..."
              className={`w-full px-4 py-3 text-sm rounded-2xl bg-white border text-[#242136] placeholder-[#64607D]/60 focus:outline-none focus:ring-2 focus:ring-[#7543DF] resize-y ${
                createFieldErrors.message
                  ? "border-red-300"
                  : "border-purple-200"
              }`}
            />
            {createFieldErrors.message && (
              <p className="text-xs text-red-600 font-medium">
                {createFieldErrors.message}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={isCreating}
              onClick={() => {
                setIsComposerOpen(false);
                setCreateFieldErrors({});
              }}
              className="px-4 py-2 rounded-full text-xs font-semibold text-[#64607D] bg-white border border-purple-200 hover:bg-[#F4F0FF] transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isCreating}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-full text-xs font-bold text-white bg-[#7543DF] hover:bg-[#6332C9] transition-all shadow-sm shadow-[#7543DF]/20 active:scale-95 disabled:opacity-60"
            >
              {isCreating ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Publishing...</span>
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  <span>Publish Announcement</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* Announcement History */}
      {announcements.length > 0 ? (
        <div className="space-y-3">
          {announcements.map((item) => {
            const isEditing = editingId === item.id;
            const edited = wasAnnouncementEdited(item);

            return (
              <article
                key={item.id}
                className="p-4 sm:p-5 rounded-2xl bg-[#FAF8FE]/70 border border-purple-100 space-y-3"
              >
                {isEditing ? (
                  <form
                    onSubmit={(e) => handleUpdateSubmit(e, item.id)}
                    className="space-y-3"
                  >
                    <div className="space-y-1">
                      <label className="text-xs font-bold text-[#242136]">
                        Title
                      </label>
                      <input
                        type="text"
                        value={editTitle}
                        maxLength={ANNOUNCEMENT_TITLE_MAX}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="w-full px-3.5 py-2 text-sm rounded-xl bg-white border border-purple-200 text-[#242136] focus:outline-none focus:ring-2 focus:ring-[#7543DF]"
                      />
                      {editFieldErrors.title && (
                        <p className="text-xs text-red-600 font-medium">
                          {editFieldErrors.title}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-bold text-[#242136]">
                        Message
                      </label>
                      <textarea
                        rows={4}
                        value={editMessage}
                        maxLength={ANNOUNCEMENT_MESSAGE_MAX}
                        onChange={(e) => setEditMessage(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-white border border-purple-200 text-[#242136] focus:outline-none focus:ring-2 focus:ring-[#7543DF] resize-y"
                      />
                      {editFieldErrors.message && (
                        <p className="text-xs text-red-600 font-medium">
                          {editFieldErrors.message}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={isUpdating}
                        onClick={cancelEditing}
                        className="px-4 py-1.5 rounded-full text-xs font-semibold text-[#64607D] bg-white border border-purple-200 hover:bg-[#F4F0FF] disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={isUpdating}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-bold text-white bg-[#7543DF] hover:bg-[#6332C9] disabled:opacity-60"
                      >
                        {isUpdating && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        )}
                        <span>Save Changes</span>
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div className="space-y-1">
                        <h3 className="text-sm sm:text-base font-bold text-[#242136]">
                          {item.title}
                        </h3>
                        <p
                          suppressHydrationWarning
                          className="text-[11px] text-[#64607D] flex flex-wrap items-center gap-2"
                        >
                          <span>
                            Published {formatAnnouncementDate(item.created_at)}
                          </span>
                          {edited && (
                            <span className="px-2 py-0.5 rounded-full bg-white border border-purple-100 text-[#7543DF] font-semibold">
                              Edited {formatAnnouncementDate(item.updated_at)}
                            </span>
                          )}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditing(item)}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold text-[#7543DF] bg-white border border-purple-200 hover:bg-[#F4F0FF] transition-colors"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDelete(item)}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold text-red-600 bg-white border border-red-200 hover:bg-red-600 hover:text-white transition-colors"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>

                    <p className="text-xs sm:text-sm text-[#242136]/90 leading-relaxed whitespace-pre-wrap">
                      {item.message}
                    </p>
                  </>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <div className="p-6 sm:p-8 rounded-2xl bg-[#FAF8FE]/60 border border-dashed border-purple-200 text-center space-y-2">
          <div className="w-11 h-11 rounded-2xl bg-white text-[#7543DF] border border-purple-100 mx-auto flex items-center justify-center shadow-xs">
            <Megaphone className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-[#242136]">
            No announcements posted yet
          </h3>
          <p className="text-xs text-[#64607D] max-w-md mx-auto">
            Keep confirmed attendees informed about room details, prerequisites,
            or schedule updates.
          </p>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {pendingDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-announcement-title"
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-[#1E1242]/55 backdrop-blur-sm animate-fade-in"
          onClick={() => {
            if (!isDeleting) setPendingDelete(null);
          }}
        >
          <div
            className="relative w-full max-w-md bg-white rounded-3xl p-6 sm:p-7 border border-purple-100 shadow-2xl shadow-purple-950/25 text-[#242136]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              disabled={isDeleting}
              onClick={() => setPendingDelete(null)}
              className="absolute top-5 right-5 p-2 rounded-full text-[#64607D] hover:text-[#242136] hover:bg-[#F4F0FF] transition-colors disabled:opacity-50"
              aria-label="Close confirmation dialog"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-start gap-4 mb-4 pr-8">
              <div className="w-12 h-12 rounded-2xl bg-red-50 border border-red-100 text-red-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-red-50 text-red-700 border border-red-200 mb-1.5">
                  <AlertTriangle className="w-3 h-3" />
                  <span>Delete Announcement</span>
                </span>
                <h3
                  id="delete-announcement-title"
                  className="text-lg font-black text-[#242136] tracking-tight"
                >
                  Remove this announcement?
                </h3>
              </div>
            </div>

            <div className="bg-[#FAF8FE] rounded-2xl p-3.5 border border-purple-100 mb-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#64607D]">
                Announcement Title
              </p>
              <p className="text-sm font-bold text-[#242136] mt-0.5 line-clamp-2">
                {pendingDelete.title}
              </p>
            </div>

            <p className="text-xs sm:text-sm text-[#64607D] leading-relaxed mb-6">
              This will permanently delete the announcement so it is no longer
              visible to registered participants.
            </p>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setPendingDelete(null)}
                className="w-full sm:w-auto px-5 py-2.5 rounded-full text-xs font-semibold text-[#64607D] bg-white border border-purple-200 hover:bg-[#F4F0FF] hover:text-[#242136] transition-colors disabled:opacity-50"
              >
                Keep Announcement
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full text-xs font-bold text-white bg-red-600 hover:bg-red-700 transition-all shadow-md shadow-red-600/20 disabled:opacity-60"
              >
                {isDeleting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <span>Delete Announcement</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
