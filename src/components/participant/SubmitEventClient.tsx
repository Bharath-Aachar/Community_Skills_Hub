"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe,
  Info,
  Link2,
  Loader2,
  RefreshCw,
  Send,
  Sparkles,
  User,
  X,
  XCircle,
} from "lucide-react";
import type { EventType } from "@/types/event";
import type {
  DuplicateCheckResult,
  EventSubmissionRecord,
  ExtractedEventDraft,
  ExtractedFieldMeta,
  SourcePlatform,
  SubmissionStatus,
} from "@/types/event-import";
import { validateSubmitParticipantEventInput } from "@/lib/event-import/validation";
import {
  dateTimeInTimeZoneToIso,
  isoToDateTimeInTimeZone,
} from "@/lib/event-import/timezone";
import { submitEventForApprovalAction } from "@/app/participant/submit-event/actions";

interface SubmitEventClientProps {
  initialSubmissions: EventSubmissionRecord[];
  migrationPending?: boolean;
  fetchError?: string | null;
}

interface FormState {
  title: string;
  description: string;
  category: string;
  eventType: EventType;
  startLocal: string;
  endLocal: string;
  timezone: string;
  location: string;
  city: string;
  onlineMeetingUrl: string;
  organizerName: string;
  registrationUrl: string;
  posterUrl: string;
  sourceUrl: string;
  sourcePlatform: SourcePlatform;
}

const INITIAL_FORM: FormState = {
  title: "",
  description: "",
  category: "Workshop",
  eventType: "online",
  startLocal: "",
  endLocal: "",
  timezone: "",
  location: "",
  city: "",
  onlineMeetingUrl: "",
  organizerName: "",
  registrationUrl: "",
  posterUrl: "",
  sourceUrl: "",
  sourcePlatform: "website",
};

const PLATFORM_LABELS: Record<SourcePlatform, string> = {
  luma: "Luma",
  linkedin: "LinkedIn Events",
  meetup: "Meetup",
  eventbrite: "Eventbrite",
  website: "Public Website",
};

function formatDateTime(iso: string): string {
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

function renderFieldMetaBadge(meta?: ExtractedFieldMeta) {
  if (!meta) return null;
  if (meta.provenance === "missing") {
    return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
        Needs Entry
      </span>
    );
  }
  if (meta.provenance === "inferred") {
    return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-[#7543DF] border border-purple-200">
        Inferred
      </span>
    );
  }
  return (
    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
      Extracted
    </span>
  );
}

function renderSubmissionStatusBadge(status: SubmissionStatus) {
  switch (status) {
    case "approved":
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
          <span>Approved</span>
        </span>
      );
    case "rejected":
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
          <XCircle className="w-3.5 h-3.5 text-rose-600" />
          <span>Rejected</span>
        </span>
      );
    case "pending":
    default:
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
          <Clock className="w-3.5 h-3.5 text-amber-600" />
          <span>Pending Review</span>
        </span>
      );
  }
}

export default function SubmitEventClient({
  initialSubmissions,
  migrationPending = false,
  fetchError = null,
}: SubmitEventClientProps) {
  const router = useRouter();

  const [urlInput, setUrlInput] = useState("");
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);

  const [extractedDraft, setExtractedDraft] =
    useState<ExtractedEventDraft | null>(null);
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [posterPreviewFailed, setPosterPreviewFailed] = useState(false);

  const [duplicateWarning, setDuplicateWarning] =
    useState<DuplicateCheckResult | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitFeedback, setSubmitFeedback] = useState<{
    type: "success" | "error";
    title: string;
    message: string;
  } | null>(null);

  const [submittedItems, setSubmittedItems] = useState<EventSubmissionRecord[]>(
    []
  );
  const submissions = useMemoSafe(initialSubmissions, submittedItems);

  const applyDraftToForm = (draft: ExtractedEventDraft) => {
    const fallbackTz =
      draft.timezone ||
      (typeof Intl !== "undefined"
        ? Intl.DateTimeFormat().resolvedOptions().timeZone
        : "UTC");

    setExtractedDraft(draft);
    setPosterPreviewFailed(false);
    setFieldErrors({});
    setForm({
      title: draft.title || "",
      description: draft.description || "",
      category: draft.category || "Workshop",
      eventType: draft.event_type || "online",
      startLocal: isoToDateTimeInTimeZone(draft.start_at, fallbackTz),
      endLocal: isoToDateTimeInTimeZone(draft.end_at, fallbackTz),
      timezone: fallbackTz,
      location: draft.location || "",
      city: draft.city || "",
      onlineMeetingUrl: draft.online_meeting_url || "",
      organizerName: draft.organizer_name || "",
      registrationUrl: draft.registration_url || draft.source_url,
      posterUrl: draft.poster_url || "",
      sourceUrl: draft.source_url,
      sourcePlatform: draft.source_platform,
    });
    setShowReviewForm(true);
  };

  const runExtraction = async (targetUrl: string) => {
    const trimmed = targetUrl.trim();
    if (!trimmed) {
      setExtractError("Please paste an event URL first.");
      return;
    }

    setIsExtracting(true);
    setExtractError(null);
    setDuplicateWarning(null);
    setSubmitFeedback(null);

    try {
      const response = await fetch("/api/participant/extract-event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: trimmed }),
      });

      const payload = await response.json().catch(() => null);

      if (response.status === 401) {
        router.push("/participant");
        return;
      }

      if (!response.ok || !payload?.draft) {
        setExtractError(
          payload?.error ||
            "Could not extract details from that URL. Please verify the link or switch to manual entry."
        );
        return;
      }

      const draft = payload.draft as ExtractedEventDraft;
      applyDraftToForm(draft);

      if (payload.duplicate?.is_duplicate) {
        setDuplicateWarning(payload.duplicate as DuplicateCheckResult);
      }
    } catch {
      setExtractError(
        "Network error while extracting event details. Please retry or fill out the form manually."
      );
    } finally {
      setIsExtracting(false);
    }
  };

  const handleExtractSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isExtracting) return;
    await runExtraction(urlInput);
  };

  const handleOpenManualEntry = () => {
    setExtractError(null);
    setDuplicateWarning(null);
    setSubmitFeedback(null);
    setExtractedDraft(null);
    setFieldErrors({});
    setPosterPreviewFailed(false);
    setForm({
      ...INITIAL_FORM,
      sourceUrl: urlInput.trim(),
      registrationUrl: urlInput.trim(),
      timezone:
        typeof Intl !== "undefined"
          ? Intl.DateTimeFormat().resolvedOptions().timeZone
          : "UTC",
    });
    setShowReviewForm(true);
  };

  const handleCancelReview = () => {
    if (isSubmitting) return;
    setShowReviewForm(false);
    setExtractedDraft(null);
    setDuplicateWarning(null);
    setFieldErrors({});
    setForm(INITIAL_FORM);
  };

  const handleFinalSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;

    setSubmitFeedback(null);
    const startIso = dateTimeInTimeZoneToIso(form.startLocal, form.timezone);
    const endIso = dateTimeInTimeZoneToIso(form.endLocal, form.timezone);

    const payload = {
      title: form.title.trim(),
      description: form.description.trim(),
      category: form.category.trim(),
      event_type: form.eventType,
      location: form.location.trim() || null,
      city: form.city.trim() || null,
      online_meeting_url: form.onlineMeetingUrl.trim() || null,
      start_at: startIso,
      end_at: endIso,
      timezone: form.timezone.trim() || null,
      organizer_name: form.organizerName.trim() || null,
      registration_url: form.registrationUrl.trim(),
      poster_url: form.posterUrl.trim() || null,
      source_url: form.sourceUrl.trim(),
      source_platform: form.sourcePlatform,
      extraction_metadata: extractedDraft
        ? {
            extraction_mode: extractedDraft.extraction_mode,
            extraction_confidence: extractedDraft.extraction_confidence,
            missing_fields: extractedDraft.missing_fields,
            ai_provider: extractedDraft.ai_provider,
            dates_ambiguous: extractedDraft.dates_ambiguous,
          }
        : { extraction_mode: "manual" },
    };

    const validation = validateSubmitParticipantEventInput(payload);
    if (!validation.isValid) {
      setFieldErrors(validation.fieldErrors);
      setSubmitFeedback({
        type: "error",
        title: "Please Check Form Fields",
        message:
          validation.errorMessage ||
          "Please resolve the highlighted validation errors before submitting.",
      });
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const result = await submitEventForApprovalAction(payload);

      if (result.error) {
        if (result.error.code === "UNAUTHORIZED") {
          router.push("/participant");
          return;
        }
        if (result.error.fieldErrors) {
          setFieldErrors(result.error.fieldErrors);
        }
        if (result.error.duplicate) {
          setDuplicateWarning(result.error.duplicate);
        }
        setSubmitFeedback({
          type: "error",
          title:
            result.error.code === "DUPLICATE_SUBMISSION"
              ? "Duplicate Event Detected"
              : "Submission Failed",
          message: result.error.message,
        });
        return;
      }

      if (result.data) {
        setSubmittedItems((prev) => [result.data!, ...prev]);
        setShowReviewForm(false);
        setExtractedDraft(null);
        setDuplicateWarning(null);
        setUrlInput("");
        setForm(INITIAL_FORM);
        setSubmitFeedback({
          type: "success",
          title: "Event Submitted for Review",
          message: `"${result.data.title}" has been added to the moderation queue. An administrator will review and approve it before it appears on Explore Events.`,
        });
        router.refresh();
      }
    } catch (err) {
      setSubmitFeedback({
        type: "error",
        title: "Submission Failed",
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while submitting the event.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="flex-1 bg-[#FAF8FE] text-[#242136] py-8 sm:py-10">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        {/* Hero */}
        <section className="relative rounded-3xl overflow-hidden bg-gradient-to-br from-[#302063] via-[#3C2278] to-[#5C33BF] text-white p-6 sm:p-9 shadow-xl shadow-purple-950/15 border border-purple-800/40">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2.5 max-w-2xl">
              <Link
                href="/participant/dashboard"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-purple-200 hover:text-white transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Dashboard</span>
              </Link>

              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-white/10 border border-white/15 text-purple-200 ml-3">
                <Sparkles className="w-3.5 h-3.5 text-purple-300" />
                <span>AI Event Importer</span>
              </div>

              <h1 className="text-2xl sm:text-3xl md:text-4xl font-black tracking-tight">
                Submit an External Community Event
              </h1>

              <p className="text-xs sm:text-sm text-purple-100/90 leading-relaxed">
                Paste an event link from Luma, Meetup, Eventbrite, LinkedIn
                Events, or any public website. We extract key details for you to
                verify before sending the event for admin approval.
              </p>
            </div>

            <div className="flex flex-wrap gap-2 text-xs text-purple-100/90 shrink-0">
              {["Luma", "Meetup", "Eventbrite", "LinkedIn", "Public Web"].map(
                (label) => (
                  <span
                    key={label}
                    className="px-3 py-1 rounded-full bg-white/10 border border-white/15 font-semibold"
                  >
                    {label}
                  </span>
                )
              )}
            </div>
          </div>
        </section>

        {/* Migration Notice */}
        {migrationPending && (
          <div
            role="status"
            className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-xs sm:text-sm text-amber-900 flex items-start gap-3"
          >
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Event Submissions Migration Pending</p>
              <p className="mt-0.5">
                URL extraction preview works now; apply the{" "}
                <code>20261211040000_event_submissions_and_moderation.sql</code>{" "}
                migration in Supabase before saving submissions.
              </p>
            </div>
          </div>
        )}

        {/* Submit Feedback */}
        {submitFeedback && (
          <div
            role={submitFeedback.type === "error" ? "alert" : "status"}
            aria-live="polite"
            className={`rounded-2xl p-4 sm:p-5 border flex items-start justify-between gap-4 shadow-xs ${
              submitFeedback.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                : "bg-red-50 border-red-200 text-red-900"
            }`}
          >
            <div className="flex items-start gap-3">
              {submitFeedback.type === "success" ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              )}
              <div>
                <p className="text-sm font-bold">{submitFeedback.title}</p>
                <p className="text-xs mt-0.5 opacity-90">
                  {submitFeedback.message}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSubmitFeedback(null)}
              aria-label="Dismiss notification"
              className="p-1 rounded-full hover:bg-black/5 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Step 1: URL Extractor */}
        <section className="bg-white rounded-3xl border border-purple-100/90 p-6 sm:p-8 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg sm:text-xl font-black text-[#242136]">
                1. Paste Event URL
              </h2>
              <p className="text-xs sm:text-sm text-[#64607D]">
                Supports public HTTP/HTTPS pages from Luma, Meetup, Eventbrite,
                LinkedIn, or community sites.
              </p>
            </div>

            {!showReviewForm && (
              <button
                type="button"
                onClick={handleOpenManualEntry}
                className="text-xs font-bold text-[#7543DF] hover:underline self-start sm:self-center cursor-pointer"
              >
                Or enter details manually →
              </button>
            )}
          </div>

          <form
            onSubmit={handleExtractSubmit}
            className="flex flex-col sm:flex-row gap-3"
          >
            <div className="relative flex-1">
              <Link2 className="w-4 h-4 text-[#7543DF] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <label htmlFor="importer-event-url" className="sr-only">
                Public event URL
              </label>
              <input
                id="importer-event-url"
                type="url"
                value={urlInput}
                disabled={isExtracting || isSubmitting}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://lu.ma/your-community-event"
                className="w-full pl-10 pr-4 py-3 rounded-2xl text-sm bg-[#FAF8FE] border border-purple-200 focus:outline-none focus:border-[#7543DF] focus:ring-2 focus:ring-[#7543DF]/20"
              />
            </div>

            <button
              type="submit"
              disabled={isExtracting || isSubmitting || !urlInput.trim()}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl text-sm font-bold text-white bg-[#7543DF] hover:bg-[#6332C9] shadow-sm shadow-[#7543DF]/25 transition-all cursor-pointer disabled:opacity-50 disabled:pointer-events-none shrink-0"
            >
              {isExtracting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Extracting...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Extract Event Details</span>
                </>
              )}
            </button>
          </form>

          {extractError && (
            <div
              role="alert"
              className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs sm:text-sm text-red-800 flex items-start justify-between gap-3"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{extractError}</span>
              </div>
              <button
                type="button"
                onClick={handleOpenManualEntry}
                className="text-xs font-bold text-red-900 underline shrink-0 cursor-pointer"
              >
                Enter Manually
              </button>
            </div>
          )}
        </section>

        {/* Step 2: Editable Review Form */}
        {showReviewForm && (
          <section className="bg-white rounded-3xl border border-purple-100/90 p-6 sm:p-8 shadow-xs space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-purple-50">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg sm:text-xl font-black text-[#242136]">
                    2. Review &amp; Confirm Details
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#F4F0FF] text-[#7543DF] border border-purple-200">
                    {PLATFORM_LABELS[form.sourcePlatform]}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-[#64607D]">
                  All fields remain editable. Events enter pending moderation
                  and are never published without administrator approval.
                </p>
              </div>

              {extractedDraft && (
                <div className="flex flex-wrap items-center gap-2.5">
                  <div
                    className={`px-3.5 py-2 rounded-2xl border text-xs ${
                      extractedDraft.extraction_mode === "manual_required"
                        ? "bg-amber-50 border-amber-200 text-amber-900"
                        : extractedDraft.missing_fields.length > 0
                        ? "bg-purple-50 border-purple-200 text-[#302063]"
                        : "bg-emerald-50 border-emerald-200 text-emerald-900"
                    }`}
                  >
                    <span className="font-medium">
                      {extractedDraft.extraction_mode === "manual_required"
                        ? "Manual Entry Required • "
                        : extractedDraft.missing_fields.length > 0
                        ? "Partial Extraction • "
                        : "Extraction Confidence: "}
                    </span>
                    <span className="font-black">
                      {Math.round(extractedDraft.extraction_confidence * 100)}%
                    </span>
                  </div>

                  {urlInput.trim() && (
                    <button
                      type="button"
                      disabled={isExtracting || isSubmitting}
                      onClick={() => runExtraction(urlInput)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl text-xs font-bold text-[#7543DF] bg-[#FAF8FE] hover:bg-[#F4F0FF] border border-purple-200 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${
                          isExtracting ? "animate-spin" : ""
                        }`}
                      />
                      <span>Retry Extraction</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Duplicate Warning */}
            {duplicateWarning?.is_duplicate && (
              <div
                role="alert"
                className="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 flex items-start gap-3"
              >
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-xs sm:text-sm space-y-1">
                  <p className="font-bold">
                    Possible Duplicate Event Detected ({duplicateWarning.matched_status})
                  </p>
                  <p>
                    &ldquo;{duplicateWarning.matched_title}&rdquo; already
                    exists in{" "}
                    {duplicateWarning.matched_source === "events"
                      ? "the published catalog"
                      : "the moderation queue"}{" "}
                    (matched by{" "}
                    {duplicateWarning.match_reason?.replace(/_/g, " ")}).
                    Duplicate submissions cannot overwrite existing events.
                  </p>
                </div>
              </div>
            )}

            {/* Extraction Warnings & Missing Fields */}
            {extractedDraft &&
              (extractedDraft.warnings.length > 0 ||
                extractedDraft.missing_fields.length > 0) && (
                <div className="p-4 rounded-2xl bg-[#FAF8FE] border border-purple-200 space-y-2.5 text-xs">
                  {extractedDraft.warnings.map((w, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-2 text-[#302063]"
                    >
                      <Info className="w-4 h-4 text-[#7543DF] shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ))}
                  {extractedDraft.missing_fields.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="font-bold text-amber-800">
                        Missing / needs confirmation:
                      </span>
                      {extractedDraft.missing_fields.map((field) => (
                        <span
                          key={field}
                          className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-semibold"
                        >
                          {field.replace(/_/g, " ")}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

            <form
              onSubmit={handleFinalSubmit}
              noValidate
              className="space-y-6"
            >
              {/* Poster Preview + Source URL */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-5 space-y-2">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="sub-poster-url"
                      className="text-xs font-bold text-[#242136]"
                    >
                      Poster Image URL
                    </label>
                    {renderFieldMetaBadge(
                      extractedDraft?.field_metadata.poster_url
                    )}
                  </div>
                  <div className="relative w-full aspect-[16/9] rounded-2xl overflow-hidden bg-gradient-to-tr from-[#302063] via-[#4F2C99] to-[#7543DF] border border-purple-100">
                    {form.posterUrl.trim() && !posterPreviewFailed ? (
                      <Image
                        src={form.posterUrl.trim()}
                        alt={form.title || "Extracted event poster"}
                        fill
                        unoptimized
                        onError={() => setPosterPreviewFailed(true)}
                        className="object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-white/80 p-4 text-center">
                        <Calendar className="w-7 h-7 mb-1.5" />
                        <span className="text-[11px] font-semibold">
                          Poster preview will appear for valid image URLs
                        </span>
                      </div>
                    )}
                  </div>
                  <input
                    id="sub-poster-url"
                    type="url"
                    value={form.posterUrl}
                    disabled={isSubmitting}
                    onChange={(e) => {
                      setPosterPreviewFailed(false);
                      setForm({ ...form, posterUrl: e.target.value });
                    }}
                    placeholder="https://..."
                    className="w-full px-3.5 py-2.5 rounded-xl text-xs bg-[#FAF8FE] border border-purple-200 focus:outline-none focus:border-[#7543DF]"
                  />
                  {fieldErrors.poster_url && (
                    <p className="text-xs font-semibold text-red-600">
                      {fieldErrors.poster_url}
                    </p>
                  )}
                </div>

                <div className="lg:col-span-7 space-y-4">
                  {/* Title */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="sub-title"
                        className="text-xs sm:text-sm font-bold text-[#242136]"
                      >
                        Event Title <span className="text-red-500">*</span>
                      </label>
                      {renderFieldMetaBadge(
                        extractedDraft?.field_metadata.title
                      )}
                    </div>
                    <input
                      id="sub-title"
                      type="text"
                      required
                      value={form.title}
                      disabled={isSubmitting}
                      onChange={(e) =>
                        setForm({ ...form, title: e.target.value })
                      }
                      placeholder="Full workshop or event title"
                      className="w-full px-4 py-2.5 rounded-2xl text-sm bg-white border border-purple-200 focus:outline-none focus:border-[#7543DF] focus:ring-2 focus:ring-[#7543DF]/20"
                    />
                    {fieldErrors.title && (
                      <p className="text-xs font-semibold text-red-600">
                        {fieldErrors.title}
                      </p>
                    )}
                  </div>

                  {/* Category + Event Format */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="sub-category"
                          className="text-xs font-bold text-[#242136]"
                        >
                          Category <span className="text-red-500">*</span>
                        </label>
                        {renderFieldMetaBadge(
                          extractedDraft?.field_metadata.category
                        )}
                      </div>
                      <input
                        id="sub-category"
                        type="text"
                        required
                        value={form.category}
                        disabled={isSubmitting}
                        onChange={(e) =>
                          setForm({ ...form, category: e.target.value })
                        }
                        placeholder="Workshop, Hackathon, Meetup..."
                        className="w-full px-4 py-2.5 rounded-2xl text-sm bg-white border border-purple-200 focus:outline-none focus:border-[#7543DF]"
                      />
                      {fieldErrors.category && (
                        <p className="text-xs font-semibold text-red-600">
                          {fieldErrors.category}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="sub-event-type"
                          className="text-xs font-bold text-[#242136]"
                        >
                          Event Format <span className="text-red-500">*</span>
                        </label>
                        {renderFieldMetaBadge(
                          extractedDraft?.field_metadata.event_type
                        )}
                      </div>
                      <select
                        id="sub-event-type"
                        value={form.eventType}
                        disabled={isSubmitting}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            eventType: e.target.value as EventType,
                          })
                        }
                        className="w-full px-4 py-2.5 rounded-2xl text-sm bg-white border border-purple-200 focus:outline-none focus:border-[#7543DF]"
                      >
                        <option value="online">Online</option>
                        <option value="offline">In-Person (Offline)</option>
                        <option value="hybrid">Hybrid</option>
                      </select>
                      {fieldErrors.event_type && (
                        <p className="text-xs font-semibold text-red-600">
                          {fieldErrors.event_type}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Organizer Attribution + Source URL */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="sub-organizer"
                          className="text-xs font-bold text-[#242136]"
                        >
                          Organizer / Host Name
                        </label>
                        {renderFieldMetaBadge(
                          extractedDraft?.field_metadata.organizer_name
                        )}
                      </div>
                      <div className="relative">
                        <User className="w-4 h-4 text-[#7543DF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="sub-organizer"
                          type="text"
                          value={form.organizerName}
                          disabled={isSubmitting}
                          onChange={(e) =>
                            setForm({ ...form, organizerName: e.target.value })
                          }
                          placeholder="Community / host name"
                          className="w-full pl-9 pr-3.5 py-2.5 rounded-2xl text-sm bg-white border border-purple-200 focus:outline-none focus:border-[#7543DF]"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="sub-source-url"
                          className="text-xs font-bold text-[#242136]"
                        >
                          Source URL <span className="text-red-500">*</span>
                        </label>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#F4F0FF] text-[#7543DF] border border-purple-200">
                          Submitted Link
                        </span>
                      </div>
                      <input
                        id="sub-source-url"
                        type="url"
                        required
                        value={form.sourceUrl}
                        disabled={isSubmitting}
                        onChange={(e) =>
                          setForm({ ...form, sourceUrl: e.target.value })
                        }
                        placeholder="https://..."
                        className="w-full px-3.5 py-2.5 rounded-2xl text-sm bg-[#FAF8FE] border border-purple-200 focus:outline-none focus:border-[#7543DF]"
                      />
                      {fieldErrors.source_url && (
                        <p className="text-xs font-semibold text-red-600">
                          {fieldErrors.source_url}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Description */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="sub-description"
                    className="text-xs sm:text-sm font-bold text-[#242136]"
                  >
                    Description <span className="text-red-500">*</span>
                  </label>
                  {renderFieldMetaBadge(
                    extractedDraft?.field_metadata.description
                  )}
                </div>
                <textarea
                  id="sub-description"
                  rows={4}
                  required
                  value={form.description}
                  disabled={isSubmitting}
                  onChange={(e) =>
                    setForm({ ...form, description: e.target.value })
                  }
                  placeholder="Summarize the agenda, speakers, or prerequisites..."
                  className="w-full px-4 py-3 rounded-2xl text-sm bg-white border border-purple-200 focus:outline-none focus:border-[#7543DF]"
                />
                {fieldErrors.description && (
                  <p className="text-xs font-semibold text-red-600">
                    {fieldErrors.description}
                  </p>
                )}
              </div>

              {/* Schedule & Timezone */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="sub-start-at"
                      className="text-xs font-bold text-[#242136]"
                    >
                      Start Date &amp; Time <span className="text-red-500">*</span>
                    </label>
                    {renderFieldMetaBadge(
                      extractedDraft?.field_metadata.start_at
                    )}
                  </div>
                  <input
                    id="sub-start-at"
                    type="datetime-local"
                    required
                    value={form.startLocal}
                    disabled={isSubmitting}
                    onChange={(e) =>
                      setForm({ ...form, startLocal: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 rounded-2xl text-sm bg-white border border-purple-200 focus:outline-none focus:border-[#7543DF]"
                  />
                  {fieldErrors.start_at && (
                    <p className="text-xs font-semibold text-red-600">
                      {fieldErrors.start_at}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="sub-end-at"
                      className="text-xs font-bold text-[#242136]"
                    >
                      End Date &amp; Time <span className="text-red-500">*</span>
                    </label>
                    {renderFieldMetaBadge(extractedDraft?.field_metadata.end_at)}
                  </div>
                  <input
                    id="sub-end-at"
                    type="datetime-local"
                    required
                    value={form.endLocal}
                    disabled={isSubmitting}
                    onChange={(e) =>
                      setForm({ ...form, endLocal: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 rounded-2xl text-sm bg-white border border-purple-200 focus:outline-none focus:border-[#7543DF]"
                  />
                  {fieldErrors.end_at && (
                    <p className="text-xs font-semibold text-red-600">
                      {fieldErrors.end_at}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="sub-timezone"
                      className="text-xs font-bold text-[#242136]"
                    >
                      Timezone
                    </label>
                    {renderFieldMetaBadge(
                      extractedDraft?.field_metadata.timezone
                    )}
                  </div>
                  <input
                    id="sub-timezone"
                    type="text"
                    value={form.timezone}
                    disabled={isSubmitting}
                    onChange={(e) =>
                      setForm({ ...form, timezone: e.target.value })
                    }
                    placeholder="Asia/Kolkata, UTC, America/Los_Angeles"
                    className="w-full px-3.5 py-2.5 rounded-2xl text-sm bg-white border border-purple-200 focus:outline-none focus:border-[#7543DF]"
                  />
                </div>
              </div>

              {/* Venue, City & Links */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="sub-location"
                      className="text-xs font-bold text-[#242136]"
                    >
                      Venue / Location{" "}
                      {form.eventType !== "online" && (
                        <span className="text-red-500">*</span>
                      )}
                    </label>
                    {renderFieldMetaBadge(
                      extractedDraft?.field_metadata.location
                    )}
                  </div>
                  <input
                    id="sub-location"
                    type="text"
                    value={form.location}
                    disabled={isSubmitting}
                    onChange={(e) =>
                      setForm({ ...form, location: e.target.value })
                    }
                    placeholder="Street address, auditorium, or Online"
                    className="w-full px-3.5 py-2.5 rounded-2xl text-sm bg-white border border-purple-200 focus:outline-none focus:border-[#7543DF]"
                  />
                  {fieldErrors.location && (
                    <p className="text-xs font-semibold text-red-600">
                      {fieldErrors.location}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="sub-city"
                      className="text-xs font-bold text-[#242136]"
                    >
                      City
                    </label>
                    {renderFieldMetaBadge(extractedDraft?.field_metadata.city)}
                  </div>
                  <input
                    id="sub-city"
                    type="text"
                    value={form.city}
                    disabled={isSubmitting}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    placeholder="Bengaluru, San Francisco, London..."
                    className="w-full px-3.5 py-2.5 rounded-2xl text-sm bg-white border border-purple-200 focus:outline-none focus:border-[#7543DF]"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="sub-registration-url"
                      className="text-xs font-bold text-[#242136]"
                    >
                      Registration Link <span className="text-red-500">*</span>
                    </label>
                    {renderFieldMetaBadge(
                      extractedDraft?.field_metadata.registration_url
                    )}
                  </div>
                  <input
                    id="sub-registration-url"
                    type="url"
                    required
                    value={form.registrationUrl}
                    disabled={isSubmitting}
                    onChange={(e) =>
                      setForm({ ...form, registrationUrl: e.target.value })
                    }
                    placeholder="https://lu.ma/..."
                    className="w-full px-3.5 py-2.5 rounded-2xl text-sm bg-white border border-purple-200 focus:outline-none focus:border-[#7543DF]"
                  />
                  {fieldErrors.registration_url && (
                    <p className="text-xs font-semibold text-red-600">
                      {fieldErrors.registration_url}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="sub-meeting-url"
                    className="block text-xs font-bold text-[#242136]"
                  >
                    Online Meeting URL (Optional)
                  </label>
                  <input
                    id="sub-meeting-url"
                    type="url"
                    value={form.onlineMeetingUrl}
                    disabled={isSubmitting}
                    onChange={(e) =>
                      setForm({ ...form, onlineMeetingUrl: e.target.value })
                    }
                    placeholder="https://meet.google.com/..."
                    className="w-full px-3.5 py-2.5 rounded-2xl text-sm bg-white border border-purple-200 focus:outline-none focus:border-[#7543DF]"
                  />
                  {fieldErrors.online_meeting_url && (
                    <p className="text-xs font-semibold text-red-600">
                      {fieldErrors.online_meeting_url}
                    </p>
                  )}
                </div>
              </div>

              {/* Actions */}
              <div className="pt-4 border-t border-purple-50 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-[#64607D]">
                  Submitting sends this event for moderation review; it will
                  only appear on Explore after approval.
                </p>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleCancelReview}
                    className="px-5 py-2.5 rounded-full text-xs sm:text-sm font-semibold text-[#64607D] bg-[#FAF8FE] hover:bg-[#F4F0FF] border border-purple-100 cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting || migrationPending}
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full text-xs sm:text-sm font-bold text-white bg-[#7543DF] hover:bg-[#6332C9] shadow-sm shadow-[#7543DF]/25 cursor-pointer disabled:opacity-50 disabled:pointer-events-none"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Submitting...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4" />
                        <span>Submit for Approval</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>
          </section>
        )}

        {/* Step 3: My Submitted Events History */}
        <section className="bg-white rounded-3xl border border-purple-100/90 p-6 sm:p-8 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-black text-[#242136]">
                Your Submitted Events
              </h2>
              <p className="text-xs text-[#64607D]">
                Track moderation progress for external events you have shared.
              </p>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#F4F0FF] text-[#7543DF] border border-purple-100">
              {submissions.length}
            </span>
          </div>

          {fetchError ? (
            <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700">
              {fetchError}
            </div>
          ) : submissions.length === 0 ? (
            <div className="p-6 rounded-2xl bg-[#FAF8FE] border border-dashed border-purple-200 text-center text-xs text-[#64607D]">
              You haven&apos;t submitted any external events yet. Paste a public
              event link above to get started.
            </div>
          ) : (
            <div className="space-y-3">
              {submissions.map((sub) => (
                <article
                  key={sub.id}
                  className="p-4 rounded-2xl bg-[#FAF8FE] border border-purple-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {renderSubmissionStatusBadge(sub.status)}
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-white text-[#7543DF] border border-purple-100">
                        {sub.category}
                      </span>
                      {sub.source_platform && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#64607D]">
                          <Globe className="w-3 h-3 text-[#7543DF]" />
                          <span className="capitalize">
                            {sub.source_platform}
                          </span>
                        </span>
                      )}
                    </div>

                    <h3 className="text-sm font-bold text-[#242136] line-clamp-1">
                      {sub.title}
                    </h3>

                    <p
                      suppressHydrationWarning
                      className="text-xs text-[#64607D]"
                    >
                      Starts {formatDateTime(sub.start_at)} • Submitted{" "}
                      {formatDateTime(sub.created_at)}
                    </p>

                    {sub.moderation_notes && (
                      <p className="text-xs text-[#302063] bg-white px-3 py-1.5 rounded-xl border border-purple-100">
                        Moderator note: {sub.moderation_notes}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <a
                      href={sub.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold text-[#7543DF] bg-white hover:bg-[#F4F0FF] border border-purple-200"
                    >
                      <span>Source</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    {sub.status === "approved" && (
                      <Link
                        href="/explore"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700"
                      >
                        <span>View on Explore</span>
                      </Link>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

function useMemoSafe(
  initial: EventSubmissionRecord[],
  added: EventSubmissionRecord[]
): EventSubmissionRecord[] {
  const seen = new Set(added.map((a) => a.id));
  return [...added, ...initial.filter((item) => !seen.has(item.id))];
}
