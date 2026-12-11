-- ==============================================================================
-- Community Skills Hub — AI Event Submissions & Moderation Workflow
-- Phase 13: Participant External Event Importer & Admin Moderation
-- ==============================================================================
-- Purpose:
--   1. Store participant-submitted external events in a dedicated moderation queue
--      (public.event_submissions) before they can ever appear in public.events.
--   2. Preserve organizer ownership and public.events RLS without allowing
--      participants to directly publish events or impersonate organizers.
--   3. Prevent race-condition duplicates on canonical_source_url via partial
--      unique index, and expose a privacy-safe duplicate check RPC across both
--      public.event_submissions and public.events.
--   4. Provide an admin-only moderation RPC to approve (creating a published or
--      draft event in public.events) or reject submissions atomically.

-- 1. Create public.event_submissions table
CREATE TABLE IF NOT EXISTS public.event_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submitted_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  normalized_title TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Community Event',
  event_type TEXT NOT NULL,
  location TEXT,
  city TEXT,
  online_meeting_url TEXT,
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ NOT NULL,
  timezone TEXT,
  organizer_name TEXT,
  registration_url TEXT,
  canonical_registration_url TEXT,
  poster_url TEXT,
  source_url TEXT NOT NULL,
  canonical_source_url TEXT NOT NULL,
  source_platform TEXT,
  extraction_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending',
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  moderation_notes TEXT,
  approved_event_id UUID REFERENCES public.events(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT valid_submission_title CHECK (char_length(trim(title)) BETWEEN 3 AND 200),
  CONSTRAINT valid_submission_category CHECK (char_length(trim(category)) BETWEEN 2 AND 60),
  CONSTRAINT valid_submission_dates CHECK (end_at > start_at),
  CONSTRAINT valid_submission_event_type CHECK (event_type IN ('online', 'offline', 'hybrid')),
  CONSTRAINT valid_submission_source_url CHECK (
    char_length(trim(source_url)) BETWEEN 10 AND 1000
    AND source_url ~* '^https?://'
  ),
  CONSTRAINT valid_submission_canonical_url CHECK (
    char_length(trim(canonical_source_url)) BETWEEN 10 AND 1000
  ),
  CONSTRAINT valid_submission_reg_url CHECK (
    registration_url IS NULL
    OR (char_length(trim(registration_url)) <= 1000 AND registration_url ~* '^https?://')
  ),
  CONSTRAINT valid_submission_poster_url CHECK (
    poster_url IS NULL
    OR (char_length(trim(poster_url)) <= 500 AND poster_url ~* '^https?://')
  ),
  CONSTRAINT valid_submission_status CHECK (status IN ('pending', 'approved', 'rejected'))
);

-- 2. Indexes & Atomic Duplicate Guard
-- Guarantees two concurrent requests cannot insert active/approved duplicates for the same canonical source URL.
CREATE UNIQUE INDEX IF NOT EXISTS uq_event_submissions_active_source_url
  ON public.event_submissions (canonical_source_url)
  WHERE status IN ('pending', 'approved');

CREATE INDEX IF NOT EXISTS idx_event_submissions_submitter
  ON public.event_submissions (submitted_by, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_event_submissions_status
  ON public.event_submissions (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_event_submissions_title_date
  ON public.event_submissions (normalized_title, ((start_at AT TIME ZONE 'UTC')::date))
  WHERE status IN ('pending', 'approved');

CREATE INDEX IF NOT EXISTS idx_event_submissions_reg_url
  ON public.event_submissions (canonical_registration_url)
  WHERE canonical_registration_url IS NOT NULL AND status IN ('pending', 'approved');

-- 3. Integrity & Moderation Protection Trigger
CREATE OR REPLACE FUNCTION public.handle_event_submission_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  jwt_role TEXT;
  allow_moderation BOOLEAN;
BEGIN
  NEW.normalized_title = lower(regexp_replace(trim(NEW.title), '\s+', ' ', 'g'));

  IF TG_OP = 'INSERT' THEN
    -- Force initial moderation state regardless of caller payload
    NEW.status = 'pending';
    NEW.reviewed_by = NULL;
    NEW.reviewed_at = NULL;
    NEW.moderation_notes = NULL;
    NEW.approved_event_id = NULL;
    IF NEW.created_at IS NULL THEN
      NEW.created_at = now();
    END IF;
    NEW.updated_at = NEW.created_at;
    RETURN NEW;
  END IF;

  -- UPDATE protection
  IF NEW.submitted_by IS DISTINCT FROM OLD.submitted_by THEN
    RAISE EXCEPTION 'SUB_OWNER_IMMUTABLE: Submission owner cannot be changed.'
      USING ERRCODE = '42501';
  END IF;

  NEW.created_at = OLD.created_at;
  NEW.updated_at = now();

  IF (
    NEW.status IS DISTINCT FROM OLD.status
    OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
    OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
    OR NEW.approved_event_id IS DISTINCT FROM OLD.approved_event_id
    OR NEW.moderation_notes IS DISTINCT FROM OLD.moderation_notes
  ) THEN
    BEGIN
      jwt_role := COALESCE(
        auth.jwt() ->> 'role',
        current_setting('request.jwt.claim.role', true)
      );
    EXCEPTION WHEN OTHERS THEN
      jwt_role := NULL;
    END;

    allow_moderation :=
      current_user IN ('postgres', 'supabase_admin')
      AND current_setting('cskills.allow_submission_moderation', true) = 'true'
      AND public.is_admin();

    IF NOT (
      jwt_role = 'service_role'
      OR session_user IN ('postgres', 'supabase_admin')
      OR allow_moderation
    ) THEN
      RAISE EXCEPTION 'SUB_FORBIDDEN_MODERATION: Moderation fields can only be updated by administrators.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION public.handle_event_submission_guard() OWNER TO postgres;

DROP TRIGGER IF EXISTS on_event_submission_guard ON public.event_submissions;
CREATE TRIGGER on_event_submission_guard
  BEFORE INSERT OR UPDATE ON public.event_submissions
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_event_submission_guard();

-- 4. Enable Row Level Security & Least-Privilege Grants
ALTER TABLE public.event_submissions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.event_submissions FROM PUBLIC;
REVOKE ALL ON public.event_submissions FROM anon;
REVOKE ALL ON public.event_submissions FROM authenticated;

GRANT SELECT, INSERT ON public.event_submissions TO authenticated;
GRANT ALL ON public.event_submissions TO service_role;

DROP POLICY IF EXISTS "Participants can view own submissions" ON public.event_submissions;
CREATE POLICY "Participants can view own submissions"
  ON public.event_submissions
  FOR SELECT
  TO authenticated
  USING (submitted_by = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Admins can view all submissions" ON public.event_submissions;
CREATE POLICY "Admins can view all submissions"
  ON public.event_submissions
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Participants can create own pending submissions" ON public.event_submissions;
CREATE POLICY "Participants can create own pending submissions"
  ON public.event_submissions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    submitted_by = (SELECT auth.uid())
    AND status = 'pending'
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
    AND approved_event_id IS NULL
  );

-- 5. Privacy-Safe Duplicate Check RPC
-- Checks both public.event_submissions (pending/approved) and public.events (published/completed)
-- without exposing other users' private profile identifiers.
CREATE OR REPLACE FUNCTION public.check_event_submission_duplicate(
  p_canonical_source_url TEXT,
  p_normalized_title TEXT DEFAULT NULL,
  p_start_date DATE DEFAULT NULL,
  p_canonical_registration_url TEXT DEFAULT NULL
)
RETURNS TABLE (
  is_duplicate BOOLEAN,
  match_reason TEXT,
  matched_source TEXT,
  matched_status TEXT,
  matched_title TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_clean_source TEXT := lower(trim(COALESCE(p_canonical_source_url, '')));
  v_clean_reg TEXT := lower(trim(COALESCE(p_canonical_registration_url, '')));
  v_clean_title TEXT := lower(regexp_replace(trim(COALESCE(p_normalized_title, '')), '\s+', ' ', 'g'));
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'SUB_UNAUTHORIZED: Authentication required.'
      USING ERRCODE = '42501';
  END IF;

  -- 1. Check canonical source URL against pending/approved submissions
  IF v_clean_source <> '' THEN
    RETURN QUERY
    SELECT
      true,
      'source_url'::TEXT,
      'event_submissions'::TEXT,
      s.status,
      s.title
    FROM public.event_submissions s
    WHERE s.status IN ('pending', 'approved')
      AND s.canonical_source_url = v_clean_source
    ORDER BY s.created_at DESC
    LIMIT 1;
    IF FOUND THEN
      RETURN;
    END IF;
  END IF;

  -- 2. Check canonical registration URL against events and submissions
  IF v_clean_reg <> '' THEN
    RETURN QUERY
    SELECT
      true,
      'registration_url'::TEXT,
      'events'::TEXT,
      e.status,
      e.title
    FROM public.events e
    WHERE e.status IN ('published', 'completed')
      AND e.registration_url IS NOT NULL
      AND lower(regexp_replace(split_part(split_part(trim(e.registration_url), '#', 1), '?', 1), '/+$', '')) =
          regexp_replace(split_part(v_clean_reg, '?', 1), '/+$', '')
    LIMIT 1;
    IF FOUND THEN
      RETURN;
    END IF;

    RETURN QUERY
    SELECT
      true,
      'registration_url'::TEXT,
      'event_submissions'::TEXT,
      s.status,
      s.title
    FROM public.event_submissions s
    WHERE s.status IN ('pending', 'approved')
      AND s.canonical_registration_url = v_clean_reg
    ORDER BY s.created_at DESC
    LIMIT 1;
    IF FOUND THEN
      RETURN;
    END IF;
  END IF;

  -- 3. Check normalized title + UTC start date across events and submissions
  IF v_clean_title <> '' AND p_start_date IS NOT NULL THEN
    RETURN QUERY
    SELECT
      true,
      'title_and_date'::TEXT,
      'events'::TEXT,
      e.status,
      e.title
    FROM public.events e
    WHERE e.status IN ('published', 'completed')
      AND lower(regexp_replace(trim(e.title), '\s+', ' ', 'g')) = v_clean_title
      AND (e.start_at AT TIME ZONE 'UTC')::date = p_start_date
    LIMIT 1;
    IF FOUND THEN
      RETURN;
    END IF;

    RETURN QUERY
    SELECT
      true,
      'title_and_date'::TEXT,
      'event_submissions'::TEXT,
      s.status,
      s.title
    FROM public.event_submissions s
    WHERE s.status IN ('pending', 'approved')
      AND s.normalized_title = v_clean_title
      AND (s.start_at AT TIME ZONE 'UTC')::date = p_start_date
    ORDER BY s.created_at DESC
    LIMIT 1;
    IF FOUND THEN
      RETURN;
    END IF;
  END IF;

  RETURN QUERY SELECT false, NULL::TEXT, NULL::TEXT, NULL::TEXT, NULL::TEXT;
END;
$$;

ALTER FUNCTION public.check_event_submission_duplicate(TEXT, TEXT, DATE, TEXT) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.check_event_submission_duplicate(TEXT, TEXT, DATE, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_event_submission_duplicate(TEXT, TEXT, DATE, TEXT) TO authenticated, service_role;

-- 6. Admin Submissions Directory RPC
CREATE OR REPLACE FUNCTION public.get_event_submissions_for_admin(
  p_status TEXT DEFAULT NULL,
  p_limit INTEGER DEFAULT 100,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
  id UUID,
  submitted_by UUID,
  submitter_full_name TEXT,
  submitter_email TEXT,
  title TEXT,
  description TEXT,
  category TEXT,
  event_type TEXT,
  location TEXT,
  city TEXT,
  online_meeting_url TEXT,
  start_at TIMESTAMPTZ,
  end_at TIMESTAMPTZ,
  timezone TEXT,
  organizer_name TEXT,
  registration_url TEXT,
  poster_url TEXT,
  source_url TEXT,
  source_platform TEXT,
  extraction_metadata JSONB,
  status TEXT,
  reviewed_by UUID,
  reviewed_at TIMESTAMPTZ,
  moderation_notes TEXT,
  approved_event_id UUID,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_limit INTEGER;
  v_offset INTEGER;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'ADMIN_UNAUTHORIZED: Authentication required.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_FORBIDDEN: Administrator privileges are required.'
      USING ERRCODE = '42501';
  END IF;

  IF p_status IS NOT NULL AND p_status NOT IN ('pending', 'approved', 'rejected') THEN
    RAISE EXCEPTION 'SUB_INVALID_STATUS: Invalid submission filter status.'
      USING ERRCODE = '22023';
  END IF;

  v_limit := LEAST(GREATEST(COALESCE(p_limit, 100), 1), 300);
  v_offset := GREATEST(COALESCE(p_offset, 0), 0);

  RETURN QUERY
  SELECT
    s.id,
    s.submitted_by,
    COALESCE(p.full_name, '')::TEXT AS submitter_full_name,
    COALESCE(u.email, '')::TEXT AS submitter_email,
    s.title,
    s.description,
    s.category,
    s.event_type,
    s.location,
    s.city,
    s.online_meeting_url,
    s.start_at,
    s.end_at,
    s.timezone,
    s.organizer_name,
    s.registration_url,
    s.poster_url,
    s.source_url,
    s.source_platform,
    s.extraction_metadata,
    s.status,
    s.reviewed_by,
    s.reviewed_at,
    s.moderation_notes,
    s.approved_event_id,
    s.created_at,
    s.updated_at
  FROM public.event_submissions s
  JOIN public.profiles p ON p.id = s.submitted_by
  LEFT JOIN auth.users u ON u.id = s.submitted_by
  WHERE p_status IS NULL OR s.status = p_status
  ORDER BY
    CASE WHEN s.status = 'pending' THEN 0 ELSE 1 END ASC,
    s.created_at DESC
  LIMIT v_limit
  OFFSET v_offset;
END;
$$;

ALTER FUNCTION public.get_event_submissions_for_admin(TEXT, INTEGER, INTEGER) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.get_event_submissions_for_admin(TEXT, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_event_submissions_for_admin(TEXT, INTEGER, INTEGER) TO authenticated, service_role;

-- 7. Admin Submission Moderation RPC (Approve -> Create Event in public.events, or Reject)
CREATE OR REPLACE FUNCTION public.moderate_event_submission(
  p_submission_id UUID,
  p_decision TEXT,
  p_moderation_notes TEXT DEFAULT NULL,
  p_publish BOOLEAN DEFAULT true
)
RETURNS public.event_submissions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_admin_id UUID;
  v_sub public.event_submissions%ROWTYPE;
  v_updated public.event_submissions;
  v_new_event_id UUID;
  v_combined_location TEXT;
  v_reg_type TEXT;
  v_effective_reg_url TEXT;
  v_description TEXT;
  v_poster_path TEXT;
BEGIN
  v_admin_id := (SELECT auth.uid());
  IF v_admin_id IS NULL THEN
    RAISE EXCEPTION 'ADMIN_UNAUTHORIZED: Authentication required.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_FORBIDDEN: Only administrators can moderate event submissions.'
      USING ERRCODE = '42501';
  END IF;

  IF p_submission_id IS NULL THEN
    RAISE EXCEPTION 'SUB_INVALID_ID: Submission ID is required.'
      USING ERRCODE = '22023';
  END IF;

  IF p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'SUB_INVALID_DECISION: Decision must be approved or rejected.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_sub
  FROM public.event_submissions
  WHERE id = p_submission_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SUB_NOT_FOUND: Event submission not found.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_sub.status <> 'pending' THEN
    RAISE EXCEPTION 'SUB_ALREADY_REVIEWED: This submission has already been reviewed.'
      USING ERRCODE = 'P0001';
  END IF;

  PERFORM set_config('cskills.allow_submission_moderation', 'true', true);

  IF p_decision = 'rejected' THEN
    UPDATE public.event_submissions
    SET
      status = 'rejected',
      reviewed_by = v_admin_id,
      reviewed_at = now(),
      moderation_notes = NULLIF(trim(COALESCE(p_moderation_notes, '')), '')
    WHERE id = v_sub.id
    RETURNING * INTO v_updated;

    RETURN v_updated;
  END IF;

  -- Approved path: create a vetted external-registration event attributed safely
  -- to the reviewing administrator while preserving external organizer attribution in text.
  v_combined_location := CASE
    WHEN NULLIF(trim(COALESCE(v_sub.location, '')), '') IS NOT NULL
      AND NULLIF(trim(COALESCE(v_sub.city, '')), '') IS NOT NULL
      AND position(lower(trim(v_sub.city)) IN lower(trim(v_sub.location))) = 0
    THEN trim(v_sub.location) || ', ' || trim(v_sub.city)
    ELSE COALESCE(NULLIF(trim(COALESCE(v_sub.location, '')), ''), NULLIF(trim(COALESCE(v_sub.city, '')), ''))
  END;

  v_effective_reg_url := COALESCE(
    NULLIF(trim(COALESCE(v_sub.registration_url, '')), ''),
    NULLIF(trim(COALESCE(v_sub.source_url, '')), '')
  );

  IF v_effective_reg_url IS NOT NULL THEN
    v_reg_type := 'external';
  ELSE
    v_reg_type := 'internal';
  END IF;

  v_description := trim(COALESCE(v_sub.description, ''));
  IF NULLIF(trim(COALESCE(v_sub.organizer_name, '')), '') IS NOT NULL THEN
    v_description := CASE
      WHEN v_description <> '' THEN v_description || E'\n\nOrganizer: ' || trim(v_sub.organizer_name)
      ELSE 'Organizer: ' || trim(v_sub.organizer_name)
    END;
  END IF;

  v_poster_path := NULLIF(trim(COALESCE(v_sub.poster_url, '')), '');
  IF v_poster_path IS NOT NULL AND char_length(v_poster_path) > 500 THEN
    v_poster_path := NULL;
  END IF;

  INSERT INTO public.events (
    organizer_id,
    title,
    description,
    category,
    event_type,
    location,
    online_meeting_url,
    start_at,
    end_at,
    registration_type,
    registration_url,
    capacity,
    status,
    image_path
  )
  VALUES (
    v_admin_id,
    trim(v_sub.title),
    v_description,
    trim(v_sub.category),
    v_sub.event_type,
    v_combined_location,
    NULLIF(trim(COALESCE(v_sub.online_meeting_url, '')), ''),
    v_sub.start_at,
    v_sub.end_at,
    v_reg_type,
    v_effective_reg_url,
    NULL,
    CASE WHEN COALESCE(p_publish, true) THEN 'published' ELSE 'draft' END,
    v_poster_path
  )
  RETURNING id INTO v_new_event_id;

  UPDATE public.event_submissions
  SET
    status = 'approved',
    reviewed_by = v_admin_id,
    reviewed_at = now(),
    moderation_notes = NULLIF(trim(COALESCE(p_moderation_notes, '')), ''),
    approved_event_id = v_new_event_id
  WHERE id = v_sub.id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

ALTER FUNCTION public.moderate_event_submission(UUID, TEXT, TEXT, BOOLEAN) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.moderate_event_submission(UUID, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.moderate_event_submission(UUID, TEXT, TEXT, BOOLEAN) TO authenticated, service_role;
