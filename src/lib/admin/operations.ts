import { createClient } from "@/lib/supabase/server";
import { enrichEventWithImageUrl } from "@/lib/events/storage";
import { isValidUuid } from "@/lib/registrations/validation";
import type { Event, EventStatus, EventType, RegistrationType } from "@/types/event";
import type {
  AdminEventRecord,
  AdminOperationResult,
  AdminPlatformOverview,
  AdminUserRecord,
  CommunityRole,
  GetAdminUsersOptions,
} from "@/types/admin";
import {
  isValidCommunityRole,
  normalizeAndValidateRoleUpdate,
} from "./validation";

interface AdminAuthContext {
  userId: string;
  roles: string[];
}

const ADMIN_RPC_ERROR_MAP: Array<{
  prefix: string;
  code: string;
  message: string;
}> = [
  {
    prefix: "ADMIN_UNAUTHORIZED",
    code: "UNAUTHORIZED",
    message: "You must be signed in to perform administrator actions.",
  },
  {
    prefix: "ADMIN_FORBIDDEN",
    code: "FORBIDDEN",
    message: "Access denied. Administrator role is required.",
  },
  {
    prefix: "ADMIN_SELF_DEMOTION",
    code: "SELF_DEMOTION_FORBIDDEN",
    message: "You cannot remove your own administrator role.",
  },
  {
    prefix: "ADMIN_LAST_ADMIN",
    code: "LAST_ADMIN_FORBIDDEN",
    message: "At least one administrator account must remain active.",
  },
  {
    prefix: "ADMIN_USER_NOT_FOUND",
    code: "NOT_FOUND",
    message: "Target user profile was not found.",
  },
  {
    prefix: "ADMIN_INVALID_ROLES",
    code: "INVALID_ROLES",
    message: "At least one valid role (participant, organizer, admin) is required.",
  },
  {
    prefix: "ADMIN_INVALID_ROLE",
    code: "INVALID_ROLES",
    message: "Invalid role filter specified.",
  },
  {
    prefix: "ADMIN_INVALID_USER",
    code: "INVALID_ID",
    message: "Invalid target user ID.",
  },
];

function isMissingAdminMigrationError(code?: string, message?: string): boolean {
  return (
    code === "42P01" ||
    code === "PGRST202" ||
    code === "PGRST205" ||
    (message || "").includes("Could not find the function") ||
    (message || "").includes("does not exist")
  );
}

function mapAdminRpcError(
  rawMessage?: string,
  rawCode?: string
): { message: string; code: string } {
  if (isMissingAdminMigrationError(rawCode, rawMessage)) {
    return {
      message:
        "Admin oversight database migration has not been applied yet.",
      code: "MIGRATION_PENDING",
    };
  }

  const msg = rawMessage || "";
  for (const entry of ADMIN_RPC_ERROR_MAP) {
    if (msg.includes(entry.prefix)) {
      return { message: entry.message, code: entry.code };
    }
  }

  if (rawCode === "42501") {
    return {
      message: "Permission denied. Administrator privileges are required.",
      code: "FORBIDDEN",
    };
  }

  return {
    message: rawMessage || "Administrator operation failed.",
    code: rawCode || "INTERNAL_ERROR",
  };
}

/**
 * Independently authenticates the caller via Supabase Auth and verifies
 * server-side that their profile holds the 'admin' role.
 */
async function verifyAdminAccess(
  supabase: Awaited<ReturnType<typeof createClient>>
): Promise<AdminOperationResult<AdminAuthContext>> {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      data: null,
      error: {
        message: "You must be signed in to access admin oversight.",
        code: "UNAUTHORIZED",
      },
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("roles")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile) {
    return {
      data: null,
      error: {
        message: "Permission denied. Administrator profile not found.",
        code: "FORBIDDEN",
      },
    };
  }

  const roles: string[] = Array.isArray(profile.roles) ? profile.roles : [];
  if (!roles.includes("admin")) {
    return {
      data: null,
      error: {
        message: "Permission denied. Administrator privileges are required.",
        code: "FORBIDDEN",
      },
    };
  }

  return {
    data: {
      userId: user.id,
      roles,
    },
    error: null,
  };
}

/**
 * Fetches platform-wide overview counts strictly for verified admins.
 */
export async function getAdminPlatformOverview(): Promise<
  AdminOperationResult<AdminPlatformOverview>
> {
  try {
    const supabase = await createClient();
    const authRes = await verifyAdminAccess(supabase);
    if (authRes.error || !authRes.data) {
      return { data: null, error: authRes.error };
    }

    const { data, error } = await supabase.rpc("get_admin_platform_overview");

    if (error) {
      return {
        data: null,
        error: mapAdminRpcError(error.message, error.code),
      };
    }

    const row = Array.isArray(data) ? data[0] : data;
    if (!row) {
      return {
        data: {
          total_users: 0,
          total_organizers: 0,
          total_admins: 0,
          total_events: 0,
          published_events: 0,
          total_confirmed_registrations: 0,
        },
        error: null,
      };
    }

    return {
      data: row as AdminPlatformOverview,
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while loading platform overview.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Lists registered platform users with email, profile roles, and activity counts
 * strictly for verified admins.
 */
export async function getAdminUsers(
  options?: GetAdminUsersOptions
): Promise<AdminOperationResult<AdminUserRecord[]>> {
  if (options?.role !== undefined && !isValidCommunityRole(options.role)) {
    return {
      data: null,
      error: {
        message: "Invalid role filter specified.",
        code: "INVALID_ROLES",
      },
    };
  }

  try {
    const supabase = await createClient();
    const authRes = await verifyAdminAccess(supabase);
    if (authRes.error || !authRes.data) {
      return { data: null, error: authRes.error };
    }

    const { data, error } = await supabase.rpc("get_admin_users", {
      p_search: options?.search?.trim() || null,
      p_role: options?.role ?? null,
      p_limit: options?.limit ?? 200,
      p_offset: options?.offset ?? 0,
    });

    if (error) {
      return {
        data: null,
        error: mapAdminRpcError(error.message, error.code),
      };
    }

    interface RpcAdminUserRow {
      id: string;
      full_name: string;
      email: string;
      roles: string[];
      created_at: string;
      updated_at: string;
      events_count: number;
      registrations_count: number;
    }

    const users: AdminUserRecord[] = ((data || []) as RpcAdminUserRow[]).map(
      (row) => ({
        id: row.id,
        full_name: row.full_name || "",
        email: row.email || "",
        roles: (Array.isArray(row.roles) ? row.roles : []).filter(
          isValidCommunityRole
        ),
        created_at: row.created_at,
        updated_at: row.updated_at,
        events_count: row.events_count ?? 0,
        registrations_count: row.registrations_count ?? 0,
      })
    );

    return { data: users, error: null };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while loading users.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Updates a user's roles as an authenticated administrator.
 * Enforces server-side admin verification, role allowlist, anti-self-demotion,
 * and last-admin protection.
 */
export async function updateUserRolesAsAdmin(
  targetUserId: string,
  newRoles: CommunityRole[]
): Promise<AdminOperationResult<AdminUserRecord>> {
  if (!isValidUuid(targetUserId)) {
    return {
      data: null,
      error: {
        message: "Invalid user ID format.",
        code: "INVALID_ID",
      },
    };
  }

  try {
    const supabase = await createClient();
    const authRes = await verifyAdminAccess(supabase);
    if (authRes.error || !authRes.data) {
      return { data: null, error: authRes.error };
    }

    const cleanTargetId = targetUserId.trim();
    const validation = normalizeAndValidateRoleUpdate({
      roles: newRoles,
      actorUserId: authRes.data.userId,
      targetUserId: cleanTargetId,
    });

    if (!validation.valid) {
      return {
        data: null,
        error: {
          message: validation.errorMessage || "Invalid role update.",
          code: validation.errorCode || "INVALID_ROLES",
        },
      };
    }

    const { data, error } = await supabase.rpc("admin_update_user_roles", {
      p_target_user_id: cleanTargetId,
      p_new_roles: validation.normalizedRoles,
    });

    if (error) {
      return {
        data: null,
        error: mapAdminRpcError(error.message, error.code),
      };
    }

    const row = Array.isArray(data) ? data[0] : data;
    if (!row) {
      return {
        data: null,
        error: {
          message: "Updated user record was not returned.",
          code: "INTERNAL_ERROR",
        },
      };
    }

    return {
      data: {
        id: row.id,
        full_name: row.full_name || "",
        email: row.email || "",
        roles: (Array.isArray(row.roles) ? row.roles : []).filter(
          isValidCommunityRole
        ),
        created_at: row.created_at,
        updated_at: row.updated_at,
        events_count: 0,
        registrations_count: 0,
      },
      error: null,
    };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while updating user roles.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}

/**
 * Fetches all events across all organizers with organizer details strictly for admins.
 */
export async function getAdminEvents(options?: {
  limit?: number;
  offset?: number;
}): Promise<AdminOperationResult<AdminEventRecord[]>> {
  try {
    const supabase = await createClient();
    const authRes = await verifyAdminAccess(supabase);
    if (authRes.error || !authRes.data) {
      return { data: null, error: authRes.error };
    }

    const { data, error } = await supabase.rpc("get_admin_events", {
      p_limit: options?.limit ?? 200,
      p_offset: options?.offset ?? 0,
    });

    if (error) {
      return {
        data: null,
        error: mapAdminRpcError(error.message, error.code),
      };
    }

    interface RpcAdminEventRow {
      id: string;
      organizer_id: string;
      title: string;
      description: string;
      category: string;
      event_type: EventType;
      location: string | null;
      online_meeting_url: string | null;
      start_at: string;
      end_at: string;
      registration_type: RegistrationType;
      registration_url: string | null;
      capacity: number | null;
      status: EventStatus;
      image_path: string | null;
      created_at: string;
      updated_at: string;
      published_at: string | null;
      organizer_full_name: string;
      organizer_email: string;
    }

    const events: AdminEventRecord[] = ((data || []) as RpcAdminEventRow[]).map(
      (row) => {
        const baseEvent: Event = {
          id: row.id,
          organizer_id: row.organizer_id,
          title: row.title,
          description: row.description,
          category: row.category,
          event_type: row.event_type,
          location: row.location,
          online_meeting_url: row.online_meeting_url,
          start_at: row.start_at,
          end_at: row.end_at,
          registration_type: row.registration_type,
          registration_url: row.registration_url,
          capacity: row.capacity,
          status: row.status,
          image_path: row.image_path,
          created_at: row.created_at,
          updated_at: row.updated_at,
          published_at: row.published_at,
        };

        return {
          ...enrichEventWithImageUrl(baseEvent),
          organizer: {
            id: row.organizer_id,
            full_name: row.organizer_full_name || "Community Organizer",
            email: row.organizer_email || "",
          },
        };
      }
    );

    return { data: events, error: null };
  } catch (err) {
    return {
      data: null,
      error: {
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while loading platform events.",
        code: "INTERNAL_ERROR",
      },
    };
  }
}
