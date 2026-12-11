-- ==============================================================================
-- Community Skills Hub — Event Tracker AI, Change Detection & Notifications
-- Phase 14: Event Tracking, Automated Change Logs, In-App Notifications & RLS
-- ==============================================================================
-- Purpose:
--   1. Add optional registration_deadline_at column on public.events so organizers
--      can specify explicit registration deadlines tracked for deadline changes.
--   2. Create public.tracked_events so authenticated participants can track/untrack
--      any published event (even without registering) with optional personal notes.
--   3. Add non-recursive RLS visibility so tracking participants can continue
--      viewing metadata if a tracked event transitions to completed or cancelled.
--   4. Create public.event_change_logs + public.notifications maintained atomically
--      by an AFTER UPDATE trigger on public.events whenever schedule, venue,
--      format, status (e.g. cancellation), or registration deadline changes.
--   5. Enforce strict owner-only RLS policies so participants access strictly
--      their own tracking entries and notifications, while organizers/admins
--      cannot inspect private participant tracking lists.

-- 1. Optional registration deadline column on public.events
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS registration_deadline_at TIMESTAMPTZ;

-- 2. Create public.tracked_events table
CREATE TABLE IF NOT EXISTS public.tracked_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  personal_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT unique_participant_tracked_event UNIQUE (participant_id, event_id),
  CONSTRAINT valid_tracked_personal_note CHECK (
    personal_note IS NULL OR char_length(personal_note) <= 500
  )
);

CREATE INDEX IF NOT EXISTS idx_tracked_events_participant
  ON public.tracked_events (participant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tracked_events_event
  ON public.tracked_events (event_id);

CREATE OR REPLACE FUNCTION public.handle_tracked_event_timestamps()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.updated_at = now();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_tracked_event_timestamps ON public.tracked_events;
CREATE TRIGGER on_tracked_event_timestamps
  BEFORE UPDATE ON public.tracked_events
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_tracked_event_timestamps();

ALTER TABLE public.tracked_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.tracked_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.tracked_events TO authenticated;
GRANT UPDATE (personal_note) ON public.tracked_events TO authenticated;
GRANT ALL ON public.tracked_events TO service_role;

DROP POLICY IF EXISTS "Participants can view own tracked events" ON public.tracked_events;
CREATE POLICY "Participants can view own tracked events"
  ON public.tracked_events
  FOR SELECT
  TO authenticated
  USING (participant_id = (SELECT auth.uid()));

-- Participants may only track non-draft (published) events under their own user ID.
DROP POLICY IF EXISTS "Participants can track published events" ON public.tracked_events;
CREATE POLICY "Participants can track published events"
  ON public.tracked_events
  FOR INSERT
  TO authenticated
  WITH CHECK (
    participant_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.events e
      WHERE e.id = event_id
        AND e.status = 'published'
    )
  );

DROP POLICY IF EXISTS "Participants can update own tracked event notes" ON public.tracked_events;
CREATE POLICY "Participants can update own tracked event notes"
  ON public.tracked_events
  FOR UPDATE
  TO authenticated
  USING (participant_id = (SELECT auth.uid()))
  WITH CHECK (participant_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Participants can untrack own events" ON public.tracked_events;
CREATE POLICY "Participants can untrack own events"
  ON public.tracked_events
  FOR DELETE
  TO authenticated
  USING (participant_id = (SELECT auth.uid()));

-- Non-recursive helper so tracking participants keep read access to tracked events
-- even after an organizer transitions the event to completed or cancelled.
CREATE OR REPLACE FUNCTION public.is_tracking_participant_for_event(
  p_event_id UUID
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tracked_events t
    WHERE t.event_id = p_event_id
      AND t.participant_id = (SELECT auth.uid())
  );
$$;

ALTER FUNCTION public.is_tracking_participant_for_event(UUID) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.is_tracking_participant_for_event(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_tracking_participant_for_event(UUID) TO authenticated, service_role;

DROP POLICY IF EXISTS "Participants can view tracked non-draft events" ON public.events;
CREATE POLICY "Participants can view tracked non-draft events"
  ON public.events
  FOR SELECT
  TO authenticated
  USING (
    status IN ('published', 'completed', 'cancelled')
    AND public.is_tracking_participant_for_event(id)
  );

-- 3. Event Change Logs Table (Audit & Assistant Context)
CREATE TABLE IF NOT EXISTS public.event_change_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  changed_fields TEXT[] NOT NULL,
  change_summary TEXT NOT NULL,
  previous_values JSONB NOT NULL DEFAULT '{}'::jsonb,
  new_values JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_event_change_logs_event_created
  ON public.event_change_logs (event_id, created_at DESC);

ALTER TABLE public.event_change_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.event_change_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.event_change_logs TO authenticated;
GRANT ALL ON public.event_change_logs TO service_role;

DROP POLICY IF EXISTS "Authorized viewers can read event change logs" ON public.event_change_logs;
CREATE POLICY "Authorized viewers can read event change logs"
  ON public.event_change_logs
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR (
      public.is_organizer_or_admin()
      AND EXISTS (
        SELECT 1
        FROM public.events e
        WHERE e.id = event_change_logs.event_id
          AND e.organizer_id = (SELECT auth.uid())
      )
    )
    OR (
      EXISTS (
        SELECT 1
        FROM public.events e
        WHERE e.id = event_change_logs.event_id
          AND e.status <> 'draft'
      )
      AND (
        public.is_tracking_participant_for_event(event_change_logs.event_id)
        OR public.is_registered_participant_for_event(event_change_logs.event_id)
      )
    )
  );

-- 4. Reusable In-App Notifications Table
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  event_id UUID REFERENCES public.events(id) ON DELETE CASCADE,
  type TEXT NOT NULL DEFAULT 'event_update',
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_read BOOLEAN NOT NULL DEFAULT false,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT valid_notification_type CHECK (
    type IN (
      'event_update',
      'event_cancelled',
      'event_schedule_changed',
      'event_venue_changed',
      'event_format_changed',
      'event_deadline_changed',
      'system_info'
    )
  )
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_created
  ON public.notifications (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON public.notifications (user_id, is_read)
  WHERE is_read = false;

CREATE OR REPLACE FUNCTION public.handle_notification_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.event_id IS DISTINCT FROM OLD.event_id
       OR NEW.type IS DISTINCT FROM OLD.type
       OR NEW.title IS DISTINCT FROM OLD.title
       OR NEW.message IS DISTINCT FROM OLD.message
    THEN
      RAISE EXCEPTION 'NOTIF_IMMUTABLE: Notification content cannot be altered by recipients.'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.is_read AND NOT OLD.is_read AND NEW.read_at IS NULL THEN
      NEW.read_at = now();
    ELSIF NOT NEW.is_read THEN
      NEW.read_at = NULL;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_notification_guard ON public.notifications;
CREATE TRIGGER on_notification_guard
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_notification_guard();

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.notifications FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.notifications TO authenticated;
GRANT UPDATE (is_read, read_at) ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;

DROP POLICY IF EXISTS "Users can view own notifications" ON public.notifications;
CREATE POLICY "Users can view own notifications"
  ON public.notifications
  FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Users can update own notification read status" ON public.notifications;
CREATE POLICY "Users can update own notification read status"
  ON public.notifications
  FOR UPDATE
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Users can delete own notifications" ON public.notifications;
CREATE POLICY "Users can delete own notifications"
  ON public.notifications
  FOR DELETE
  TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- 5. Automated Event Change Detection Trigger
-- Detects schedule, venue/meeting link, online/offline format, cancellation,
-- and registration deadline changes on public.events and emits both an audit
-- change log and deduplicated notifications for tracking or registered users.
CREATE OR REPLACE FUNCTION public.detect_and_notify_event_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_changed_fields TEXT[] := ARRAY[]::TEXT[];
  v_summary_parts TEXT[] := ARRAY[]::TEXT[];
  v_prev JSONB := '{}'::jsonb;
  v_next JSONB := '{}'::jsonb;
  v_notif_type TEXT := 'event_update';
  v_notif_title TEXT;
  v_notif_message TEXT;
BEGIN
  -- Never emit participant notifications while an event remains an unsubmitted/unpublished draft
  IF OLD.status = 'draft' AND NEW.status = 'draft' THEN
    RETURN NEW;
  END IF;

  -- Ignore brand-new publishing transitions without pre-existing followers
  IF OLD.status = 'draft' AND NEW.status = 'published' THEN
    RETURN NEW;
  END IF;

  IF OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'cancelled' THEN
    v_changed_fields := array_append(v_changed_fields, 'status');
    v_summary_parts := array_append(v_summary_parts, 'Event was cancelled by the organizer');
    v_prev := v_prev || jsonb_build_object('status', OLD.status);
    v_next := v_next || jsonb_build_object('status', NEW.status);
    v_notif_type := 'event_cancelled';
  END IF;

  IF OLD.start_at IS DISTINCT FROM NEW.start_at OR OLD.end_at IS DISTINCT FROM NEW.end_at THEN
    v_changed_fields := array_append(v_changed_fields, 'schedule');
    v_summary_parts := array_append(v_summary_parts, 'Date or time schedule updated');
    v_prev := v_prev || jsonb_build_object('start_at', OLD.start_at, 'end_at', OLD.end_at);
    v_next := v_next || jsonb_build_object('start_at', NEW.start_at, 'end_at', NEW.end_at);
    IF v_notif_type = 'event_update' THEN
      v_notif_type := 'event_schedule_changed';
    END IF;
  END IF;

  IF OLD.event_type IS DISTINCT FROM NEW.event_type THEN
    v_changed_fields := array_append(v_changed_fields, 'event_type');
    v_summary_parts := array_append(
      v_summary_parts,
      'Format changed from ' || OLD.event_type || ' to ' || NEW.event_type
    );
    v_prev := v_prev || jsonb_build_object('event_type', OLD.event_type);
    v_next := v_next || jsonb_build_object('event_type', NEW.event_type);
    IF v_notif_type = 'event_update' THEN
      v_notif_type := 'event_format_changed';
    END IF;
  END IF;

  IF OLD.location IS DISTINCT FROM NEW.location
     OR OLD.online_meeting_url IS DISTINCT FROM NEW.online_meeting_url
  THEN
    v_changed_fields := array_append(v_changed_fields, 'venue');
    v_summary_parts := array_append(v_summary_parts, 'Venue or online meeting details updated');
    v_prev := v_prev || jsonb_build_object(
      'location', OLD.location,
      'online_meeting_url', OLD.online_meeting_url
    );
    v_next := v_next || jsonb_build_object(
      'location', NEW.location,
      'online_meeting_url', NEW.online_meeting_url
    );
    IF v_notif_type = 'event_update' THEN
      v_notif_type := 'event_venue_changed';
    END IF;
  END IF;

  IF OLD.registration_deadline_at IS DISTINCT FROM NEW.registration_deadline_at THEN
    v_changed_fields := array_append(v_changed_fields, 'registration_deadline');
    v_summary_parts := array_append(v_summary_parts, 'Registration deadline updated');
    v_prev := v_prev || jsonb_build_object('registration_deadline_at', OLD.registration_deadline_at);
    v_next := v_next || jsonb_build_object('registration_deadline_at', NEW.registration_deadline_at);
    IF v_notif_type = 'event_update' THEN
      v_notif_type := 'event_deadline_changed';
    END IF;
  END IF;

  IF cardinality(v_changed_fields) = 0 THEN
    RETURN NEW;
  END IF;

  v_notif_message := array_to_string(v_summary_parts, '. ') || '.';
  v_notif_title := CASE
    WHEN v_notif_type = 'event_cancelled' THEN 'Event Cancelled: ' || NEW.title
    ELSE 'Update for ' || NEW.title
  END;

  INSERT INTO public.event_change_logs (
    event_id,
    changed_fields,
    change_summary,
    previous_values,
    new_values
  )
  VALUES (
    NEW.id,
    v_changed_fields,
    v_notif_message,
    v_prev,
    v_next
  );

  -- Deduplicate recipients across active trackers and active registrants
  INSERT INTO public.notifications (
    user_id,
    event_id,
    type,
    title,
    message,
    metadata
  )
  SELECT
    recipients.user_id,
    NEW.id,
    v_notif_type,
    left(v_notif_title, 180),
    left(v_notif_message, 600),
    jsonb_build_object(
      'changed_fields', v_changed_fields,
      'event_status', NEW.status
    )
  FROM (
    SELECT t.participant_id AS user_id
    FROM public.tracked_events t
    WHERE t.event_id = NEW.id
    UNION
    SELECT r.participant_id AS user_id
    FROM public.event_registrations r
    WHERE r.event_id = NEW.id
      AND r.status IN ('registered', 'waitlisted')
  ) AS recipients;

  RETURN NEW;
END;
$$;

ALTER FUNCTION public.detect_and_notify_event_changes() OWNER TO postgres;

DROP TRIGGER IF EXISTS on_event_change_detect ON public.events;
CREATE TRIGGER on_event_change_detect
  AFTER UPDATE ON public.events
  FOR EACH ROW
  EXECUTE FUNCTION public.detect_and_notify_event_changes();
