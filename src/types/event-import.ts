import type { EventType } from "./event";

export type SourcePlatform =
  | "luma"
  | "linkedin"
  | "meetup"
  | "eventbrite"
  | "website";

export type FieldConfidenceLevel = "high" | "medium" | "low";
export type FieldProvenance = "extracted" | "inferred" | "missing";
export type SubmissionStatus = "pending" | "approved" | "rejected";
export type ExtractionMode =
  | "ai_and_structured"
  | "structured_fallback"
  | "manual_required";

export interface ExtractedFieldMeta {
  confidence: FieldConfidenceLevel;
  provenance: FieldProvenance;
}

export interface ExtractionDevDiagnostics {
  http_status?: number;
  has_open_graph?: boolean;
  has_json_ld?: boolean;
  has_next_data?: boolean;
  readable_text_length?: number;
  gemini_called?: boolean;
  gemini_http_status?: number;
  gemini_parse_status?: "ok" | "invalid_json" | "error" | "skipped";
  ai_error_reason?: string | null;
}

export interface ExtractedEventDraft {
  title: string | null;
  description: string | null;
  start_at: string | null;
  end_at: string | null;
  timezone: string | null;
  location: string | null;
  city: string | null;
  event_type: EventType | null;
  category: string | null;
  organizer_name: string | null;
  registration_url: string | null;
  online_meeting_url: string | null;
  poster_url: string | null;
  source_url: string;
  canonical_source_url: string;
  source_platform: SourcePlatform;
  extraction_confidence: number; // 0 to 1
  field_metadata: Record<string, ExtractedFieldMeta>;
  missing_fields: string[];
  warnings: string[];
  extraction_mode: ExtractionMode;
  dates_ambiguous: boolean;
  ai_provider: string | null;
  diagnostics?: ExtractionDevDiagnostics;
}

export interface DuplicateCheckResult {
  is_duplicate: boolean;
  match_reason: "source_url" | "registration_url" | "title_and_date" | null;
  matched_source: "events" | "event_submissions" | null;
  matched_status: string | null;
  matched_title: string | null;
}

export interface SubmitParticipantEventInput {
  title: string;
  description: string;
  category: string;
  event_type: EventType;
  location?: string | null;
  city?: string | null;
  online_meeting_url?: string | null;
  start_at: string;
  end_at: string;
  timezone?: string | null;
  organizer_name?: string | null;
  registration_url: string;
  poster_url?: string | null;
  source_url: string;
  source_platform?: SourcePlatform | null;
  extraction_metadata?: Record<string, unknown>;
}

export interface EventSubmissionRecord {
  id: string;
  submitted_by: string;
  title: string;
  description: string;
  category: string;
  event_type: EventType;
  location: string | null;
  city: string | null;
  online_meeting_url: string | null;
  start_at: string;
  end_at: string;
  timezone: string | null;
  organizer_name: string | null;
  registration_url: string | null;
  poster_url: string | null;
  source_url: string;
  canonical_source_url: string;
  source_platform: string | null;
  extraction_metadata: Record<string, unknown>;
  status: SubmissionStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  moderation_notes: string | null;
  approved_event_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminEventSubmissionRecord extends EventSubmissionRecord {
  submitter_full_name: string;
  submitter_email: string;
}

export interface EventImportOperationResult<T> {
  data: T | null;
  error: {
    message: string;
    code?: string;
    fieldErrors?: Record<string, string>;
    duplicate?: DuplicateCheckResult;
  } | null;
}
