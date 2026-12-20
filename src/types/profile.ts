import type { CharacterVariant } from "@/lib/characters";

/**
 * Reusable TypeScript types for participant account profiles matching public.profiles
 * and Supabase Auth user identity metadata.
 */

export interface ParticipantProfile {
  id: string;
  full_name: string;
  email: string;
  roles: string[];
  character_variant: CharacterVariant | null;
  created_at: string;
  updated_at: string;
  auth_created_at: string | null;
}

export interface ProfileOperationResult<T> {
  data: T | null;
  error: {
    message: string;
    code?: string;
  } | null;
}
