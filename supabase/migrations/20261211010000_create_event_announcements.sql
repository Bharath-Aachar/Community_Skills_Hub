-- ==============================================================================
-- Community Skills Hub — Event Announcements Schema & RLS Migration
-- Phase 5: Event Announcements
-- ==============================================================================

-- 1. Create public.event_announcements table
CREATE TABLE IF NOT EXISTS public.event_announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  organizer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- Enforce non-empty bounded title and message lengths
  CONSTRAINT valid_announcement_title CHECK (
    char_length(trim(title)) BETWEEN 3 AND 160
  ),
  CONSTRAINT valid_announcement_message CHECK (
    char_length(trim(message)) BETWEEN 5 AND 5000
  )
);

-- 2. Lookup Indexes
-- Fast per-event announcement history ordered newest-first
CREATE INDEX IF NOT EXISTS idx_event_announcements_event_created
  ON public.event_announcements (event_id, created_at DESC);

-- Fast organizer announcement lookup
CREATE INDEX IF NOT EXISTS idx_event_announcements_organizer_created
  ON public.event_announcements (organizer_id, created_at DESC);

-- 3. Integrity & Timestamp Maintenance Trigger
-- Prevents cross-event reassignment or author tampering on UPDATE and tracks updated_at.
CREATE OR REPLACE FUNCTION public.handle_event_announcement_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.created_at IS NULL THEN
      NEW.created_at = now();
    END IF;
    IF NEW.updated_at IS NULL THEN
      NEW.updated_at = NEW.created_at;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.event_id IS DISTINCT FROM OLD.event_id THEN
      RAISE EXCEPTION 'ANN_CROSS_EVENT: Announcements cannot be moved to another event.'
        USING ERRCODE = '23514';
    END IF;
    IF NEW.organizer_id IS DISTINCT FROM OLD.organizer_id THEN
      RAISE EXCEPTION 'ANN_AUTHOR_IMMUTABLE: Announcement author cannot be changed.'
        USING ERRCODE = '42501';
    END IF;
    NEW.created_at = OLD.created_at;
    NEW.updated_at = now();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_event_announcement_integrity ON public.event_announcements;
CREATE TRIGGER on_event_announcement_integrity
  BEFORE INSERT OR UPDATE ON public.event_announcements
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_event_announcement_integrity();

-- 4. Enable Row Level Security (RLS)
ALTER TABLE public.event_announcements ENABLE ROW LEVEL SECURITY;

-- Policy 1: Organizers can view announcements only for events they own; Admins can view all
DROP POLICY IF EXISTS "Organizers and admins can view event announcements" ON public.event_announcements;
CREATE POLICY "Organizers and admins can view event announcements"
  ON public.event_announcements
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR (
      public.is_organizer_or_admin()
      AND EXISTS (
        SELECT 1
        FROM public.events e
        WHERE e.id = event_announcements.event_id
          AND e.organizer_id = (SELECT auth.uid())
      )
    )
  );

-- Policy 2: Registered participants can view announcements only for non-draft events they are registered for
DROP POLICY IF EXISTS "Registered participants can view event announcements" ON public.event_announcements;
CREATE POLICY "Registered participants can view event announcements"
  ON public.event_announcements
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.event_registrations r
      JOIN public.events e ON e.id = r.event_id
      WHERE r.event_id = event_announcements.event_id
        AND r.participant_id = (SELECT auth.uid())
        AND r.status = 'registered'
        AND e.status <> 'draft'
    )
  );

-- Policy 3: Organizers (for owned events) and Admins can create announcements
DROP POLICY IF EXISTS "Organizers and admins can create event announcements" ON public.event_announcements;
CREATE POLICY "Organizers and admins can create event announcements"
  ON public.event_announcements
  FOR INSERT
  TO authenticated
  WITH CHECK (
    organizer_id = (SELECT auth.uid())
    AND (
      public.is_admin()
      OR (
        public.is_organizer_or_admin()
        AND EXISTS (
          SELECT 1
          FROM public.events e
          WHERE e.id = event_announcements.event_id
            AND e.organizer_id = (SELECT auth.uid())
        )
      )
    )
  );

-- Policy 4: Organizers (for owned events) and Admins can update announcements
DROP POLICY IF EXISTS "Organizers and admins can update event announcements" ON public.event_announcements;
CREATE POLICY "Organizers and admins can update event announcements"
  ON public.event_announcements
  FOR UPDATE
  TO authenticated
  USING (
    public.is_admin()
    OR (
      public.is_organizer_or_admin()
      AND EXISTS (
        SELECT 1
        FROM public.events e
        WHERE e.id = event_announcements.event_id
          AND e.organizer_id = (SELECT auth.uid())
      )
    )
  )
  WITH CHECK (
    public.is_admin()
    OR (
      public.is_organizer_or_admin()
      AND EXISTS (
        SELECT 1
        FROM public.events e
        WHERE e.id = event_announcements.event_id
          AND e.organizer_id = (SELECT auth.uid())
      )
    )
  );

-- Policy 5: Organizers (for owned events) and Admins can delete announcements
DROP POLICY IF EXISTS "Organizers and admins can delete event announcements" ON public.event_announcements;
CREATE POLICY "Organizers and admins can delete event announcements"
  ON public.event_announcements
  FOR DELETE
  TO authenticated
  USING (
    public.is_admin()
    OR (
      public.is_organizer_or_admin()
      AND EXISTS (
        SELECT 1
        FROM public.events e
        WHERE e.id = event_announcements.event_id
          AND e.organizer_id = (SELECT auth.uid())
      )
    )
  );

-- 5. Table Grants
REVOKE ALL ON public.event_announcements FROM PUBLIC;
REVOKE ALL ON public.event_announcements FROM anon;
REVOKE ALL ON public.event_announcements FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_announcements TO authenticated;
GRANT ALL ON public.event_announcements TO service_role;
