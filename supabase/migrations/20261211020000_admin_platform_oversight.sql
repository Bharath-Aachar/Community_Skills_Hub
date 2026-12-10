-- ==============================================================================
-- Community Skills Hub — Admin Management & Platform Oversight Migration
-- Phase 7: Admin User Management, Role Controls & Platform-Wide Oversight
-- ==============================================================================

-- 1. Extend protect_profile_roles() trigger safely for admin RPC updates
-- Preserves full protection against direct client-side role edits:
-- - Runs as SECURITY INVOKER so `current_user` reflects the actual executing
--   database role (e.g. 'postgres' only inside postgres-owned SECURITY DEFINER RPCs
--   or direct admin sessions, never inside a direct client table UPDATE).
-- - Still requires either service_role JWT, direct postgres/supabase_admin session,
--   OR execution inside a postgres-owned SECURITY DEFINER admin RPC where
--   `cskills.allow_admin_role_update = 'true'` AND `public.is_admin()` is verified.
CREATE OR REPLACE FUNCTION public.protect_profile_roles()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  jwt_role TEXT;
  allow_admin_rpc BOOLEAN;
BEGIN
  -- If roles have not changed, allow update to proceed
  IF (OLD.roles IS NOT DISTINCT FROM NEW.roles) THEN
    RETURN NEW;
  END IF;

  -- Attempt to resolve the JWT role claim from the calling request context
  BEGIN
    jwt_role := COALESCE(
      auth.jwt() ->> 'role',
      current_setting('request.jwt.claim.role', true)
    );
  EXCEPTION WHEN OTHERS THEN
    jwt_role := NULL;
  END;

  allow_admin_rpc :=
    current_user IN ('postgres', 'supabase_admin')
    AND current_setting('cskills.allow_admin_role_update', true) = 'true'
    AND public.is_admin();

  IF (
    jwt_role = 'service_role'
    OR session_user IN ('postgres', 'supabase_admin')
    OR allow_admin_rpc
  ) THEN
    RETURN NEW;
  ELSE
    RAISE EXCEPTION 'Security Violation: Modifying the roles column requires administrative authorization.'
      USING ERRCODE = '42501';
  END IF;
END;
$$;

ALTER FUNCTION public.protect_profile_roles() OWNER TO postgres;

-- 2. Admin Platform Overview RPC
-- Returns real-time platform-wide metrics strictly for authenticated administrators.
CREATE OR REPLACE FUNCTION public.get_admin_platform_overview()
RETURNS TABLE (
  total_users INTEGER,
  total_organizers INTEGER,
  total_admins INTEGER,
  total_events INTEGER,
  published_events INTEGER,
  total_confirmed_registrations INTEGER
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'ADMIN_UNAUTHORIZED: Authentication required.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_FORBIDDEN: Administrator privileges are required.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    (SELECT count(*)::INTEGER FROM public.profiles),
    (SELECT count(*)::INTEGER FROM public.profiles WHERE 'organizer' = ANY(roles)),
    (SELECT count(*)::INTEGER FROM public.profiles WHERE 'admin' = ANY(roles)),
    (SELECT count(*)::INTEGER FROM public.events),
    (SELECT count(*)::INTEGER FROM public.events WHERE status = 'published'),
    (SELECT count(*)::INTEGER FROM public.event_registrations WHERE status = 'registered');
END;
$$;

ALTER FUNCTION public.get_admin_platform_overview() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.get_admin_platform_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_platform_overview() TO authenticated, service_role;

-- 3. Admin Users Directory RPC
-- Joins public.profiles with auth.users for authorized administrators only,
-- keeping public.profiles and auth.users locked down for non-admin users.
CREATE OR REPLACE FUNCTION public.get_admin_users(
  p_search TEXT DEFAULT NULL,
  p_role TEXT DEFAULT NULL,
  p_limit INTEGER DEFAULT 200,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
  id UUID,
  full_name TEXT,
  email TEXT,
  roles TEXT[],
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  events_count INTEGER,
  registrations_count INTEGER
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_search TEXT;
  v_limit INTEGER;
  v_offset INTEGER;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'ADMIN_UNAUTHORIZED: Authentication required.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_FORBIDDEN: Administrator privileges are required.'
      USING ERRCODE = '42501';
  END IF;

  IF p_role IS NOT NULL AND p_role NOT IN ('participant', 'organizer', 'admin') THEN
    RAISE EXCEPTION 'ADMIN_INVALID_ROLE: Invalid role filter.'
      USING ERRCODE = '22023';
  END IF;

  v_search := NULLIF(TRIM(COALESCE(p_search, '')), '');
  IF v_search IS NOT NULL THEN
    v_search := replace(replace(replace(v_search, '\', '\\'), '%', '\%'), '_', '\_');
  END IF;
  v_limit := LEAST(GREATEST(COALESCE(p_limit, 200), 1), 500);
  v_offset := GREATEST(COALESCE(p_offset, 0), 0);

  RETURN QUERY
  SELECT
    p.id,
    p.full_name,
    COALESCE(u.email, '')::TEXT AS email,
    p.roles,
    p.created_at,
    p.updated_at,
    (
      SELECT count(*)::INTEGER
      FROM public.events e
      WHERE e.organizer_id = p.id
    ) AS events_count,
    (
      SELECT count(*)::INTEGER
      FROM public.event_registrations r
      WHERE r.participant_id = p.id
        AND r.status = 'registered'
    ) AS registrations_count
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE u.deleted_at IS NULL
    AND (p_role IS NULL OR p_role = ANY(p.roles))
    AND (
      v_search IS NULL
      OR p.full_name ILIKE '%' || v_search || '%' ESCAPE '\'
      OR COALESCE(u.email, '') ILIKE '%' || v_search || '%' ESCAPE '\'
    )
  ORDER BY p.created_at DESC
  LIMIT v_limit
  OFFSET v_offset;
END;
$$;

ALTER FUNCTION public.get_admin_users(TEXT, TEXT, INTEGER, INTEGER) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.get_admin_users(TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_users(TEXT, TEXT, INTEGER, INTEGER) TO authenticated, service_role;

-- 4. Admin Role Update RPC
-- Safely updates a user's roles with strict checks:
-- - Caller must be authenticated admin
-- - Roles array must be non-empty subset of ('participant', 'organizer', 'admin')
-- - Admins cannot remove their own admin role
-- - Cannot remove the last admin account on the platform
CREATE OR REPLACE FUNCTION public.admin_update_user_roles(
  p_target_user_id UUID,
  p_new_roles TEXT[]
)
RETURNS TABLE (
  id UUID,
  full_name TEXT,
  email TEXT,
  roles TEXT[],
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_actor_id UUID;
  v_existing public.profiles%ROWTYPE;
  v_clean_roles TEXT[];
  v_other_admin_count INTEGER;
BEGIN
  v_actor_id := auth.uid();
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'ADMIN_UNAUTHORIZED: Authentication required.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_FORBIDDEN: Administrator privileges are required to modify user roles.'
      USING ERRCODE = '42501';
  END IF;

  IF p_target_user_id IS NULL THEN
    RAISE EXCEPTION 'ADMIN_INVALID_USER: Target user ID is required.'
      USING ERRCODE = '22023';
  END IF;

  IF p_new_roles IS NULL OR cardinality(p_new_roles) = 0 THEN
    RAISE EXCEPTION 'ADMIN_INVALID_ROLES: At least one valid role must be assigned.'
      USING ERRCODE = '22023';
  END IF;

  -- Deduplicate and normalize role ordering cleanly
  SELECT ARRAY(
    SELECT r
    FROM unnest(ARRAY['participant', 'organizer', 'admin']::TEXT[]) AS r
    WHERE r = ANY(p_new_roles)
  ) INTO v_clean_roles;

  IF v_clean_roles IS NULL
    OR cardinality(v_clean_roles) = 0
    OR NOT (p_new_roles <@ ARRAY['participant', 'organizer', 'admin']::TEXT[])
  THEN
    RAISE EXCEPTION 'ADMIN_INVALID_ROLES: Roles may only include participant, organizer, or admin.'
      USING ERRCODE = '22023';
  END IF;

  -- Always retain baseline 'participant' capability if omitted? No, require explicit valid roles,
  -- and ensure participant is included whenever organizer/admin is assigned only if caller passes it,
  -- or enforce at least one valid role (already checked above).

  -- Prevent admins from accidentally removing their own admin access
  IF p_target_user_id = v_actor_id AND NOT ('admin' = ANY(v_clean_roles)) THEN
    RAISE EXCEPTION 'ADMIN_SELF_DEMOTION: You cannot remove your own admin role.'
      USING ERRCODE = '42501';
  END IF;

  -- Acquire transaction-scoped advisory lock BEFORE row-locking target profile
  -- whenever admin removal is possible, guaranteeing consistent lock order
  -- and preventing concurrent last-admin demotion race conditions or deadlocks.
  IF NOT ('admin' = ANY(v_clean_roles)) THEN
    PERFORM pg_advisory_xact_lock(
      hashtext('public.admin_update_user_roles.last_admin_guard')
    );
  END IF;

  SELECT * INTO v_existing
  FROM public.profiles
  WHERE profiles.id = p_target_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ADMIN_USER_NOT_FOUND: Target user profile not found.'
      USING ERRCODE = 'P0002';
  END IF;

  -- Prevent removing the last remaining administrator
  IF ('admin' = ANY(v_existing.roles)) AND NOT ('admin' = ANY(v_clean_roles)) THEN
    SELECT count(*)::INTEGER INTO v_other_admin_count
    FROM public.profiles
    WHERE profiles.id <> p_target_user_id
      AND 'admin' = ANY(profiles.roles);

    IF v_other_admin_count = 0 THEN
      RAISE EXCEPTION 'ADMIN_LAST_ADMIN: At least one administrator account must remain active.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Authorize the trigger strictly for this transaction-local RPC update
  PERFORM set_config('cskills.allow_admin_role_update', 'true', true);

  UPDATE public.profiles
  SET roles = v_clean_roles
  WHERE profiles.id = p_target_user_id;

  PERFORM set_config('cskills.allow_admin_role_update', '', true);

  RETURN QUERY
  SELECT
    p.id,
    p.full_name,
    COALESCE(u.email, '')::TEXT AS email,
    p.roles,
    p.created_at,
    p.updated_at
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE p.id = p_target_user_id;
END;
$$;

ALTER FUNCTION public.admin_update_user_roles(UUID, TEXT[]) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.admin_update_user_roles(UUID, TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_user_roles(UUID, TEXT[]) TO authenticated, service_role;

-- 5. Admin Platform-Wide Events Oversight RPC
-- Lists all events across all organizers with organizer attribution for admins only.
CREATE OR REPLACE FUNCTION public.get_admin_events(
  p_limit INTEGER DEFAULT 200,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
  id UUID,
  organizer_id UUID,
  title TEXT,
  description TEXT,
  category TEXT,
  event_type TEXT,
  location TEXT,
  online_meeting_url TEXT,
  start_at TIMESTAMPTZ,
  end_at TIMESTAMPTZ,
  registration_type TEXT,
  registration_url TEXT,
  capacity INTEGER,
  status TEXT,
  image_path TEXT,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  organizer_full_name TEXT,
  organizer_email TEXT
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
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'ADMIN_UNAUTHORIZED: Authentication required.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_FORBIDDEN: Administrator privileges are required.'
      USING ERRCODE = '42501';
  END IF;

  v_limit := LEAST(GREATEST(COALESCE(p_limit, 200), 1), 500);
  v_offset := GREATEST(COALESCE(p_offset, 0), 0);

  RETURN QUERY
  SELECT
    e.id,
    e.organizer_id,
    e.title,
    e.description,
    e.category,
    e.event_type,
    e.location,
    e.online_meeting_url,
    e.start_at,
    e.end_at,
    e.registration_type,
    e.registration_url,
    e.capacity,
    e.status,
    e.image_path,
    e.created_at,
    e.updated_at,
    e.published_at,
    p.full_name AS organizer_full_name,
    COALESCE(u.email, '')::TEXT AS organizer_email
  FROM public.events e
  JOIN public.profiles p ON p.id = e.organizer_id
  LEFT JOIN auth.users u ON u.id = e.organizer_id
  ORDER BY e.created_at DESC
  LIMIT v_limit
  OFFSET v_offset;
END;
$$;

ALTER FUNCTION public.get_admin_events(INTEGER, INTEGER) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.get_admin_events(INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_events(INTEGER, INTEGER) TO authenticated, service_role;
