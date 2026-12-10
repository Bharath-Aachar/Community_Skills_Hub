import type { Event } from "@/types/event";

export type CommunityRole = "participant" | "organizer" | "admin";

export interface AdminPlatformOverview {
  total_users: number;
  total_organizers: number;
  total_admins: number;
  total_events: number;
  published_events: number;
  total_confirmed_registrations: number;
}

export interface AdminUserRecord {
  id: string;
  full_name: string;
  email: string;
  roles: CommunityRole[];
  created_at: string;
  updated_at: string;
  events_count: number;
  registrations_count: number;
}

export interface AdminEventRecord extends Event {
  organizer: {
    id: string;
    full_name: string;
    email: string;
  };
}

export interface GetAdminUsersOptions {
  search?: string;
  role?: CommunityRole;
  limit?: number;
  offset?: number;
}

export interface AdminOperationResult<T> {
  data: T | null;
  error: {
    message: string;
    code?: string;
  } | null;
}
