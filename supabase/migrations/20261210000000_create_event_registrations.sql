-- ==============================================================================
-- Community Skills Hub — Event Registrations Schema, RLS & Transactional Logic
-- Phase 1: Registration Database & Backend Foundation
-- ==============================================================================

-- 1. Create public.event_registrations table
CREATE TABLE IF NOT EXISTS public.event_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  participant_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'registered',
  registered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  waitlisted_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- Enforce supported lifecycle statuses
  CONSTRAINT valid_registration_status CHECK (
    status IN ('registered', 'waitlisted', 'cancelled')
  ),

  -- Prevent duplicate registrations for the same participant and event
  CONSTRAINT unique_event_participant_registration UNIQUE (event_id, participant_id)
);

-- 2. Performance & Queue Indexes
-- Supports fast active seat counting and FIFO waitlist promotion ordering
CREATE INDEX IF NOT EXISTS idx_event_registrations_event_status
  ON public.event_registrations (event_id, status, created_at ASC);

-- Supports fast participant "My Registrations" queries
CREATE INDEX IF NOT EXISTS idx_event_registrations_participant
  ON public.event_registrations (participant_id, status, created_at DESC);

-- 3. Timestamp Maintenance Trigger
CREATE OR REPLACE FUNCTION public.handle_event_registration_timestamps()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'waitlisted' AND NEW.waitlisted_at IS NULL THEN
      NEW.waitlisted_at = now();
    ELSIF NEW.status = 'cancelled' AND NEW.cancelled_at IS NULL THEN
      NEW.cancelled_at = now();
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    NEW.updated_at = now();

    IF NEW.status = 'registered' AND OLD.status IS DISTINCT FROM 'registered' THEN
      NEW.registered_at = now();
      NEW.waitlisted_at = NULL;
      NEW.cancelled_at = NULL;
    ELSIF NEW.status = 'waitlisted' AND OLD.status IS DISTINCT FROM 'waitlisted' THEN
      NEW.waitlisted_at = now();
      NEW.cancelled_at = NULL;
    ELSIF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
      NEW.cancelled_at = now();
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_event_registration_timestamps ON public.event_registrations;
CREATE TRIGGER on_event_registration_timestamps
  BEFORE INSERT OR UPDATE ON public.event_registrations
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_event_registration_timestamps();

-- 4. Enable Row Level Security (RLS)
ALTER TABLE public.event_registrations ENABLE ROW LEVEL SECURITY;

-- Policy 1: Participants can view only their own registrations
DROP POLICY IF EXISTS "Participants can view own registrations" ON public.event_registrations;
CREATE POLICY "Participants can view own registrations"
  ON public.event_registrations
  FOR SELECT
  TO authenticated
  USING (participant_id = (SELECT auth.uid()));

-- Policy 2: Organizers can view registrations only for events they own; Admins can view all
DROP POLICY IF EXISTS "Organizers and admins can view event registrations" ON public.event_registrations;
CREATE POLICY "Organizers and admins can view event registrations"
  ON public.event_registrations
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

-- 5. Strict Privilege Hygiene
-- Revoke direct DML from client roles so all mutations pass through
-- transaction-safe SECURITY DEFINER RPC functions that enforce event eligibility,
-- duplicate prevention, row-level locking, capacity bounds, and waitlist transitions.
REVOKE ALL ON public.event_registrations FROM PUBLIC;
REVOKE ALL ON public.event_registrations FROM anon;
REVOKE ALL ON public.event_registrations FROM authenticated;

GRANT SELECT ON public.event_registrations TO authenticated;
GRANT ALL ON public.event_registrations TO service_role;

-- 6. Transaction-Safe Registration RPC
-- Acquires a row-level lock (FOR UPDATE) on the target event row to guarantee
-- race-free capacity enforcement and automatic waitlist assignment.
CREATE OR REPLACE FUNCTION public.register_for_event(p_event_id UUID)
RETURNS public.event_registrations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_roles TEXT[];
  v_event public.events%ROWTYPE;
  v_existing public.event_registrations%ROWTYPE;
  v_registered_count INTEGER;
  v_target_status TEXT;
  v_result public.event_registrations;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'REG_UNAUTHORIZED: You must be signed in to register for an event.'
      USING ERRCODE = '42501';
  END IF;

  IF p_event_id IS NULL THEN
    RAISE EXCEPTION 'REG_INVALID_EVENT: Event ID is required.'
      USING ERRCODE = '22023';
  END IF;

  -- Verify active profile and valid role
  SELECT roles INTO v_roles
  FROM public.profiles
  WHERE id = v_user_id;

  IF NOT FOUND OR v_roles IS NULL OR cardinality(v_roles) = 0 OR NOT (
    v_roles && ARRAY['participant', 'organizer', 'admin']::TEXT[]
  ) THEN
    RAISE EXCEPTION 'REG_FORBIDDEN: A valid community profile is required to register.'
      USING ERRCODE = '42501';
  END IF;

  -- Lock the event row to serialize concurrent capacity checks
  SELECT * INTO v_event
  FROM public.events
  WHERE id = p_event_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'REG_EVENT_NOT_FOUND: Event not found.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_event.status <> 'published' THEN
    RAISE EXCEPTION 'REG_EVENT_NOT_PUBLISHED: Registrations are only open for published events.'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_event.registration_type <> 'internal' THEN
    RAISE EXCEPTION 'REG_EXTERNAL_ONLY: This event requires registration via an external registration link.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Lock any existing registration row for this participant and event
  SELECT * INTO v_existing
  FROM public.event_registrations
  WHERE event_id = p_event_id
    AND participant_id = v_user_id
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing.status = 'registered' THEN
      RAISE EXCEPTION 'REG_ALREADY_REGISTERED: You are already registered for this event.'
        USING ERRCODE = '23505';
    ELSIF v_existing.status = 'waitlisted' THEN
      RAISE EXCEPTION 'REG_ALREADY_WAITLISTED: You are already on the waitlist for this event.'
        USING ERRCODE = '23505';
    END IF;
  END IF;

  -- Count confirmed seats under the event lock
  SELECT count(*)::INTEGER INTO v_registered_count
  FROM public.event_registrations
  WHERE event_id = p_event_id
    AND status = 'registered';

  IF v_event.capacity IS NULL OR v_registered_count < v_event.capacity THEN
    v_target_status := 'registered';
  ELSE
    v_target_status := 'waitlisted';
  END IF;

  IF v_existing.id IS NOT NULL THEN
    -- Reactivate a previously cancelled registration without creating a duplicate row
    UPDATE public.event_registrations
    SET
      status = v_target_status,
      registered_at = now(),
      waitlisted_at = CASE WHEN v_target_status = 'waitlisted' THEN now() ELSE NULL END,
      cancelled_at = NULL
    WHERE id = v_existing.id
    RETURNING * INTO v_result;
  ELSE
    INSERT INTO public.event_registrations (
      event_id,
      participant_id,
      status,
      registered_at,
      waitlisted_at
    )
    VALUES (
      p_event_id,
      v_user_id,
      v_target_status,
      now(),
      CASE WHEN v_target_status = 'waitlisted' THEN now() ELSE NULL END
    )
    RETURNING * INTO v_result;
  END IF;

  RETURN v_result;
END;
$$;

ALTER FUNCTION public.register_for_event(UUID) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.register_for_event(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_for_event(UUID) TO authenticated, service_role;

-- 7. Transaction-Safe Registration Cancellation & Waitlist Promotion RPC
CREATE OR REPLACE FUNCTION public.cancel_event_registration(
  p_event_id UUID,
  p_promote_waitlist BOOLEAN DEFAULT true
)
RETURNS public.event_registrations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_event public.events%ROWTYPE;
  v_reg public.event_registrations%ROWTYPE;
  v_cancelled_reg public.event_registrations;
  v_previous_status TEXT;
  v_registered_count INTEGER;
  v_next_waitlist_id UUID;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'REG_UNAUTHORIZED: You must be signed in to cancel a registration.'
      USING ERRCODE = '42501';
  END IF;

  IF p_event_id IS NULL THEN
    RAISE EXCEPTION 'REG_INVALID_EVENT: Event ID is required.'
      USING ERRCODE = '22023';
  END IF;

  -- Lock event row first (consistent lock ordering with register_for_event)
  SELECT * INTO v_event
  FROM public.events
  WHERE id = p_event_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'REG_EVENT_NOT_FOUND: Event not found.'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_reg
  FROM public.event_registrations
  WHERE event_id = p_event_id
    AND participant_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'REG_NOT_FOUND: No registration found for this event.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_reg.status = 'cancelled' THEN
    RAISE EXCEPTION 'REG_ALREADY_CANCELLED: This registration is already cancelled.'
      USING ERRCODE = 'P0001';
  END IF;

  v_previous_status := v_reg.status;

  UPDATE public.event_registrations
  SET
    status = 'cancelled',
    cancelled_at = now()
  WHERE id = v_reg.id
  RETURNING * INTO v_cancelled_reg;

  -- Atomically promote the earliest waitlisted participant when a confirmed seat opens
  IF p_promote_waitlist
    AND v_previous_status = 'registered'
    AND v_event.status = 'published'
    AND v_event.registration_type = 'internal'
  THEN
    SELECT count(*)::INTEGER INTO v_registered_count
    FROM public.event_registrations
    WHERE event_id = p_event_id
      AND status = 'registered';

    IF v_event.capacity IS NULL OR v_registered_count < v_event.capacity THEN
      SELECT id INTO v_next_waitlist_id
      FROM public.event_registrations
      WHERE event_id = p_event_id
        AND status = 'waitlisted'
      ORDER BY COALESCE(waitlisted_at, created_at) ASC, created_at ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED;

      IF v_next_waitlist_id IS NOT NULL THEN
        UPDATE public.event_registrations
        SET
          status = 'registered',
          registered_at = now(),
          waitlisted_at = NULL
        WHERE id = v_next_waitlist_id;
      END IF;
    END IF;
  END IF;

  RETURN v_cancelled_reg;
END;
$$;

ALTER FUNCTION public.cancel_event_registration(UUID, BOOLEAN) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.cancel_event_registration(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_event_registration(UUID, BOOLEAN) TO authenticated, service_role;

-- 8. Scoped Organizer/Admin Roster Query RPC
-- Preserves strict privacy on public.profiles while letting event owners and admins
-- retrieve participant names strictly for events they are authorized to manage.
CREATE OR REPLACE FUNCTION public.get_event_registrations_for_organizer(
  p_event_id UUID,
  p_status TEXT DEFAULT NULL,
  p_limit INTEGER DEFAULT 50,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
  id UUID,
  event_id UUID,
  participant_id UUID,
  status TEXT,
  registered_at TIMESTAMPTZ,
  waitlisted_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  participant_full_name TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_event_organizer_id UUID;
  v_limit INTEGER;
  v_offset INTEGER;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'REG_UNAUTHORIZED: Authentication required.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_organizer_or_admin() THEN
    RAISE EXCEPTION 'REG_FORBIDDEN: Only approved organizers or administrators can view event registrations.'
      USING ERRCODE = '42501';
  END IF;

  SELECT e.organizer_id INTO v_event_organizer_id
  FROM public.events e
  WHERE e.id = p_event_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'REG_EVENT_NOT_FOUND: Event not found.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_event_organizer_id <> v_user_id AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'REG_FORBIDDEN: You can only view registrations for events you own.'
      USING ERRCODE = '42501';
  END IF;

  IF p_status IS NOT NULL AND p_status NOT IN ('registered', 'waitlisted', 'cancelled') THEN
    RAISE EXCEPTION 'REG_INVALID_STATUS: Invalid registration status filter.'
      USING ERRCODE = '22023';
  END IF;

  v_limit := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200);
  v_offset := GREATEST(COALESCE(p_offset, 0), 0);

  RETURN QUERY
  SELECT
    r.id,
    r.event_id,
    r.participant_id,
    r.status,
    r.registered_at,
    r.waitlisted_at,
    r.cancelled_at,
    r.created_at,
    r.updated_at,
    p.full_name AS participant_full_name
  FROM public.event_registrations r
  JOIN public.profiles p ON p.id = r.participant_id
  WHERE r.event_id = p_event_id
    AND (p_status IS NULL OR r.status = p_status)
  ORDER BY r.created_at ASC
  LIMIT v_limit
  OFFSET v_offset;
END;
$$;

ALTER FUNCTION public.get_event_registrations_for_organizer(UUID, TEXT, INTEGER, INTEGER) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.get_event_registrations_for_organizer(UUID, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_event_registrations_for_organizer(UUID, TEXT, INTEGER, INTEGER) TO authenticated, service_role;

-- 9. Aggregate Registration Counts RPC (No PII exposed)
-- Returns confirmed & waitlisted counts only for published events or events owned by the caller.
CREATE OR REPLACE FUNCTION public.get_event_registration_counts(
  p_event_ids UUID[]
)
RETURNS TABLE (
  event_id UUID,
  registered_count INTEGER,
  waitlisted_count INTEGER
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT
    e.id AS event_id,
    COUNT(r.id) FILTER (WHERE r.status = 'registered')::INTEGER AS registered_count,
    COUNT(r.id) FILTER (WHERE r.status = 'waitlisted')::INTEGER AS waitlisted_count
  FROM public.events e
  LEFT JOIN public.event_registrations r ON r.event_id = e.id
  WHERE e.id = ANY(COALESCE(p_event_ids, ARRAY[]::UUID[]))
    AND (
      e.status = 'published'
      OR public.is_admin()
      OR (e.organizer_id = auth.uid() AND public.is_organizer_or_admin())
    )
  GROUP BY e.id;
$$;

ALTER FUNCTION public.get_event_registration_counts(UUID[]) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.get_event_registration_counts(UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_event_registration_counts(UUID[]) TO anon, authenticated, service_role;
