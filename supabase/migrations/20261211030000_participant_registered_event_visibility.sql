-- ==============================================================================
-- Community Skills Hub — Participant Visibility for Registered Non-Draft Events
-- Phase 12: Backend Stabilization & Non-Recursive RLS
-- ==============================================================================
-- Purpose:
--   1. Allow authenticated participants to read event metadata from public.events
--      for non-draft events ('published', 'completed', 'cancelled') that they have
--      registered for (including waitlisted or cancelled registrations), so
--      Participant Dashboard and My Registrations display full event details
--      even after an organizer marks an event completed or cancelled.
--   2. Extend get_event_registration_counts() so registered participants can
--      still retrieve aggregate counts for their completed/cancelled events.
--
-- Security Notes:
--   - public.event_registrations Policy 2 references public.events; a direct
--     EXISTS subquery on public.event_registrations inside a public.events
--     policy would cause infinite RLS recursion (42P17).
--   - is_registered_participant_for_event(UUID) runs as postgres-owned
--     SECURITY DEFINER with an explicit safe search_path, bypassing RLS cleanly
--     while checking strictly against (SELECT auth.uid()).
--   - Draft events (status = 'draft') remain completely invisible to participants.
--   - EXECUTE on is_registered_participant_for_event(UUID) is revoked from
--     PUBLIC and anon, and granted only to authenticated and service_role.

CREATE OR REPLACE FUNCTION public.is_registered_participant_for_event(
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
    FROM public.event_registrations r
    WHERE r.event_id = p_event_id
      AND r.participant_id = (SELECT auth.uid())
      AND r.status IN ('registered', 'waitlisted', 'cancelled')
  );
$$;

ALTER FUNCTION public.is_registered_participant_for_event(UUID) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.is_registered_participant_for_event(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_registered_participant_for_event(UUID) TO authenticated, service_role;

-- Add non-recursive participant SELECT policy for registered non-draft events
DROP POLICY IF EXISTS "Participants can view registered non-draft events" ON public.events;
CREATE POLICY "Participants can view registered non-draft events"
  ON public.events
  FOR SELECT
  TO authenticated
  USING (
    status IN ('published', 'completed', 'cancelled')
    AND public.is_registered_participant_for_event(id)
  );

-- Update Aggregate Registration Counts RPC so participants can also view
-- seat/waitlist counts for non-draft events they have registered for.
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
      OR (
        (SELECT auth.uid()) IS NOT NULL
        AND (
          public.is_admin()
          OR (
            e.organizer_id = (SELECT auth.uid())
            AND public.is_organizer_or_admin()
          )
          OR (
            e.status IN ('completed', 'cancelled')
            AND public.is_registered_participant_for_event(e.id)
          )
        )
      )
    )
  GROUP BY e.id;
$$;

ALTER FUNCTION public.get_event_registration_counts(UUID[]) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.get_event_registration_counts(UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_event_registration_counts(UUID[]) TO anon, authenticated, service_role;
