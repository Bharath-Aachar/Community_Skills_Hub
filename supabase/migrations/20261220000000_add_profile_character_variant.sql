-- ==============================================================================
-- Community Skills Hub — Profile Character Variant Persistence
-- Adds an optional `character_variant` ('female' | 'male') column on public.profiles
-- while preserving all existing RLS policies, role protection triggers, and grants.
-- ==============================================================================

-- 1. Add nullable character_variant column with strict constraint
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS character_variant TEXT;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS valid_profile_character_variant;

ALTER TABLE public.profiles
  ADD CONSTRAINT valid_profile_character_variant CHECK (
    character_variant IS NULL OR character_variant IN ('female', 'male')
  );

-- 2. Grant authenticated users UPDATE exclusively on character_variant (alongside existing full_name)
GRANT UPDATE (character_variant) ON public.profiles TO authenticated;

-- 3. Safely persist signup character selection inside handle_new_user()
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_raw_character TEXT;
  v_character TEXT;
BEGIN
  v_raw_character := lower(trim(COALESCE(NEW.raw_user_meta_data->>'character_variant', '')));
  v_character := CASE
    WHEN v_raw_character IN ('female', 'male') THEN v_raw_character
    ELSE NULL
  END;

  INSERT INTO public.profiles (
    id,
    full_name,
    roles,
    character_variant,
    created_at,
    updated_at
  )
  VALUES (
    NEW.id,
    COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''), ''),
    ARRAY['participant']::TEXT[], -- Enforce participant role exclusively for public registrations
    v_character,
    now(),
    now()
  )
  ON CONFLICT (id) DO UPDATE
  SET
    full_name = EXCLUDED.full_name,
    character_variant = COALESCE(EXCLUDED.character_variant, public.profiles.character_variant),
    updated_at = now();
    -- Note: roles is deliberately omitted from ON CONFLICT UPDATE to prevent role escalation.
  RETURN NEW;
END;
$$;

ALTER FUNCTION public.handle_new_user() OWNER TO postgres;
