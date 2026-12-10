/**
 * TypeScript definitions matching public.event_announcements.
 * Phase 5: Event Announcements
 */

export interface EventAnnouncement {
  id: string;
  event_id: string;
  organizer_id: string;
  title: string;
  message: string;
  created_at: string;
  updated_at: string;
}

export interface CreateAnnouncementInput {
  event_id: string;
  title: string;
  message: string;
}

export interface UpdateAnnouncementInput {
  title: string;
  message: string;
}

export interface AnnouncementOperationResult<T> {
  data: T | null;
  error: {
    message: string;
    code?: string;
    fieldErrors?: Record<string, string>;
  } | null;
}
