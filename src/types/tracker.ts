import type { EventWithOrganizer } from "./event";
import type { EventAnnouncement } from "./announcement";
import type {
  EventRegistrationCounts,
  RegistrationStatus,
} from "./registration";

export type NotificationType =
  | "event_update"
  | "event_cancelled"
  | "event_schedule_changed"
  | "event_venue_changed"
  | "event_format_changed"
  | "event_deadline_changed"
  | "system_info";

export interface EventWithOptionalDeadline extends EventWithOrganizer {
  registration_deadline_at?: string | null;
}

export interface EventChangeLog {
  id: string;
  event_id: string;
  changed_fields: string[];
  change_summary: string;
  previous_values: Record<string, unknown>;
  new_values: Record<string, unknown>;
  created_at: string;
}

export interface TrackedEventRecord {
  id: string;
  participant_id: string;
  event_id: string;
  personal_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface TrackedEventItem extends TrackedEventRecord {
  event: EventWithOptionalDeadline | null;
  registration_status: RegistrationStatus | null;
  counts: EventRegistrationCounts | null;
  recent_changes: EventChangeLog[];
  announcements: EventAnnouncement[];
}

export interface AppNotification {
  id: string;
  user_id: string;
  event_id: string | null;
  type: NotificationType;
  title: string;
  message: string;
  metadata: Record<string, unknown>;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export type AssistantPresetIntent =
  | "summary"
  | "schedule_deadlines"
  | "recent_updates"
  | "custom";

export interface TrackerAssistantReply {
  event_id: string;
  answer: string;
  highlights: string[];
  mode: "gemini_grounded" | "deterministic_grounded";
  ai_provider: string | null;
  grounded_facts_count: number;
}

export interface TrackerOperationResult<T> {
  data: T | null;
  error: {
    message: string;
    code?: string;
  } | null;
}
