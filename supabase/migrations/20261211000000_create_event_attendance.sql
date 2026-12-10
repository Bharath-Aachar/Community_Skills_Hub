-- ==============================================================================
-- Community Skills Hub — Event Attendance Schema, RLS & Transactional Logic
-- Phase 4: Attendance Management
-- ==============================================================================

-- 1. Create public.event_attendance table
CREATE TABLE IF NOT EXISTS public.event_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  registration_id UUID NOT NULL REFERENCES public.event_registrations(id) ON DELETE CASCADE,
  participant_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  marked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  marked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- Enforce supported attendance statuses
  CONSTRAINT valid_attendance_status CHECK (status IN ('present', 'absent')),

  -- Prevent duplicate attendance records for the same registration
  CONSTRAINT unique_registration_attendance UNIQUE (registration_id)
);

-- 2. Indexes
CREATE INDEX IF NOT EXISTS idx_event_attendance_event_status
  ON public.event_attendance (event_id, status);

CREATE INDEX IF NOT EXISTS idx_event_attendance_participant
  ON public.event_attendance (participant_id, event_id);

-- 3. Integrity & Timestamp Trigger
-- Ensures cross-event mismatches are impossible and only 'registered' registrations
-- can have attendance recorded, even for direct table writes.
CREATE OR REPLACE FUNCTION public.handle_event_attendance_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_reg public.event_registrations%ROWTYPE;
BEGIN
  SELECT * INTO v_reg
  FROM public.event_registrations
  WHERE id = NEW.registration_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ATT_REG_NOT_FOUND: Registration record does not exist.'
      USING ERRCODE = '23503';
  END IF;

  IF NEW.event_id IS DISTINCT FROM v_reg.event_id THEN
    RAISE EXCEPTION 'ATT_CROSS_EVENT: Attendance event_id must match registration event_id.'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.participant_id IS DISTINCT FROM v_reg.participant_id THEN
    RAISE EXCEPTION 'ATT_PARTICIPANT_MISMATCH: Attendance participant_id must match registration participant_id.'
      USING ERRCODE = '23514';
  END IF;

  IF v_reg.status <> 'registered' THEN
    RAISE EXCEPTION 'ATT_INELIGIBLE_STATUS: Attendance can only be marked for registered participants.'
      USING ERRCODE = 'P0001';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.marked_at IS NULL THEN
      NEW.marked_at = now();
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    NEW.updated_at = now();
    IF NEW.status IS DISTINCT FROM OLD.status OR NEW.marked_by IS DISTINCT FROM OLD.marked_by THEN
      NEW.marked_at = now();
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_event_attendance_integrity ON public.event_attendance;
CREATE TRIGGER on_event_attendance_integrity
  BEFORE INSERT OR UPDATE ON public.event_attendance
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_event_attendance_integrity();

-- 4. Enable Row Level Security (RLS)
ALTER TABLE public.event_attendance ENABLE ROW LEVEL SECURITY;

-- Policy 1: Participants can view only their own attendance records (read-only)
DROP POLICY IF EXISTS "Participants can view own attendance" ON public.event_attendance;
CREATE POLICY "Participants can view own attendance"
  ON public.event_attendance
  FOR SELECT
  TO authenticated
  USING (participant_id = (SELECT auth.uid()));

-- Policy 2: Organizers can view attendance only for events they own; Admins can view all
DROP POLICY IF EXISTS "Organizers and admins can view event attendance" ON public.event_attendance;
CREATE POLICY "Organizers and admins can view event attendance"
  ON public.event_attendance
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR (
      public.is_organizer_or_admin()
      AND EXISTS (
        SELECT 1
        FROM public.events e
        WHERE e.id = event_id
          AND e.organizer_id = (SELECT auth.uid())
      )
    )
  );

-- Policy 3: Organizers (for owned events) and Admins can mark attendance
DROP POLICY IF EXISTS "Organizers and admins can mark event attendance" ON public.event_attendance;
CREATE POLICY "Organizers and admins can mark event attendance"
  ON public.event_attendance
  FOR INSERT
  TO authenticated
  WITH CHECK (
    marked_by = (SELECT auth.uid())
    AND (
      public.is_admin()
      OR (
        public.is_organizer_or_admin()
        AND EXISTS (
          SELECT 1
          FROM public.events e
          WHERE e.id = event_id
            AND e.organizer_id = (SELECT auth.uid())
        )
      )
    )
  );

-- Policy 4: Organizers (for owned events) and Admins can update attendance
DROP POLICY IF EXISTS "Organizers and admins can update event attendance" ON public.event_attendance;
CREATE POLICY "Organizers and admins can update event attendance"
  ON public.event_attendance
  FOR UPDATE
  TO authenticated
  USING (
    public.is_admin()
    OR (
      public.is_organizer_or_admin()
      AND EXISTS (
        SELECT 1
        FROM public.events e
        WHERE e.id = event_id
          AND e.organizer_id = (SELECT auth.uid())
      )
    )
  )
  WITH CHECK (
    marked_by = (SELECT auth.uid())
    AND (
      public.is_admin()
      OR (
        public.is_organizer_or_admin()
        AND EXISTS (
          SELECT 1
          FROM public.events e
          WHERE e.id = event_id
            AND e.organizer_id = (SELECT auth.uid())
        )
      )
    )
  );

-- Policy 5: Organizers (for owned events) and Admins can remove attendance records
DROP POLICY IF EXISTS "Organizers and admins can delete event attendance" ON public.event_attendance;
CREATE POLICY "Organizers and admins can delete event attendance"
  ON public.event_attendance
  FOR DELETE
  TO authenticated
  USING (
    public.is_admin()
    OR (
      public.is_organizer_or_admin()
      AND EXISTS (
        SELECT 1
        FROM public.events e
        WHERE e.id = event_id
          AND e.organizer_id = (SELECT auth.uid())
      )
    )
  );

-- 5. Table Grants
REVOKE ALL ON public.event_attendance FROM PUBLIC;
REVOKE ALL ON public.event_attendance FROM anon;
REVOKE ALL ON public.event_attendance FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_attendance TO authenticated;
GRANT ALL ON public.event_attendance TO service_role;

-- 6. Transaction-Safe Attendance Marking RPC
-- Serializes against concurrent registration cancellations via FOR UPDATE on registration row.
CREATE OR REPLACE FUNCTION public.mark_event_attendance(
  p_event_id UUID,
  p_registration_id UUID,
  p_status TEXT
)
RETURNS public.event_attendance
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_event public.events%ROWTYPE;
  v_reg public.event_registrations%ROWTYPE;
  v_result public.event_attendance;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'ATT_UNAUTHORIZED: Authentication required to manage attendance.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_organizer_or_admin() THEN
    RAISE EXCEPTION 'ATT_FORBIDDEN: Only approved organizers or administrators can mark attendance.'
      USING ERRCODE = '42501';
  END IF;

  IF p_status IS NULL OR p_status NOT IN ('present', 'absent') THEN
    RAISE EXCEPTION 'ATT_INVALID_STATUS: Attendance status must be ''present'' or ''absent''.'
      USING ERRCODE = '22023';
  END IF;

  IF p_event_id IS NULL OR p_registration_id IS NULL THEN
    RAISE EXCEPTION 'ATT_INVALID_ID: Event ID and Registration ID are required.'
      USING ERRCODE = '22023';
  END IF;

  -- Verify event existence and ownership
  SELECT * INTO v_event
  FROM public.events
  WHERE id = p_event_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ATT_EVENT_NOT_FOUND: Event not found.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_event.organizer_id <> v_user_id AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'ATT_FORBIDDEN: You can only manage attendance for events you own.'
      USING ERRCODE = '42501';
  END IF;

  -- Lock registration row to verify cross-event match and eligible status
  SELECT * INTO v_reg
  FROM public.event_registrations
  WHERE id = p_registration_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ATT_REG_NOT_FOUND: Registration record not found.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_reg.event_id <> p_event_id THEN
    RAISE EXCEPTION 'ATT_CROSS_EVENT: Registration does not belong to the specified event.'
      USING ERRCODE = '23514';
  END IF;

  IF v_reg.status <> 'registered' THEN
    RAISE EXCEPTION 'ATT_INELIGIBLE_STATUS: Only participants with ''registered'' status can be marked for attendance.'
      USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.event_attendance (
    event_id,
    registration_id,
    participant_id,
    status,
    marked_by,
    marked_at
  )
  VALUES (
    p_event_id,
    p_registration_id,
    v_reg.participant_id,
    p_status,
    v_user_id,
    now()
  )
  ON CONFLICT (registration_id) DO UPDATE SET
    status = EXCLUDED.status,
    marked_by = EXCLUDED.marked_by,
    marked_at = now()
  RETURNING * INTO v_result;

  RETURN v_result;
END;
$$;

ALTER FUNCTION public.mark_event_attendance(UUID, UUID, TEXT) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.mark_event_attendance(UUID, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_event_attendance(UUID, UUID, TEXT) TO authenticated, service_role;

-- 7. Scoped Attendance Summary RPC for Organizer Dashboard & Roster
-- Excludes waitlisted and cancelled registrations from eligible totals and counts.
CREATE OR REPLACE FUNCTION public.get_events_attendance_counts(
  p_event_ids UUID[]
)
RETURNS TABLE (
  event_id UUID,
  total_registered INTEGER,
  present_count INTEGER,
  absent_count INTEGER
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT
    e.id AS event_id,
    COUNT(r.id) FILTER (WHERE r.status = 'registered')::INTEGER AS total_registered,
    COUNT(a.id) FILTER (WHERE r.status = 'registered' AND a.status = 'present')::INTEGER AS present_count,
    COUNT(a.id) FILTER (WHERE r.status = 'registered' AND a.status = 'absent')::INTEGER AS absent_count
  FROM public.events e
  LEFT JOIN public.event_registrations r
    ON r.event_id = e.id AND r.status = 'registered'
  LEFT JOIN public.event_attendance a
    ON a.registration_id = r.id
  WHERE e.id = ANY(COALESCE(p_event_ids, ARRAY[]::UUID[]))
    AND (
      public.is_admin()
      OR (e.organizer_id = auth.uid() AND public.is_organizer_or_admin())
    )
  GROUP BY e.id;
$$;

ALTER FUNCTION public.get_events_attendance_counts(UUID[]) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.get_events_attendance_counts(UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_events_attendance_counts(UUID[]) TO authenticated, service_role;
