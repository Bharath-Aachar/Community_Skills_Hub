import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import MyRegistrationsClient from "@/components/participant/MyRegistrationsClient";
import { createClient } from "@/lib/supabase/server";
import {
  getEventRegistrationCounts,
  getMyRegistrations,
} from "@/lib/registrations";
import { getMyEventAnnouncements } from "@/lib/announcements";
import { getMyAttendance } from "@/lib/attendance";
import type { EventAnnouncement } from "@/types/announcement";
import type { EventAttendance } from "@/types/attendance";
import type {
  EventRegistrationCounts,
  EventRegistrationWithEvent,
} from "@/types/registration";

export const metadata: Metadata = {
  title: "My Registrations | Community Skills Hub",
  description:
    "View, filter, and manage your active, waitlisted, completed, and cancelled event registrations.",
};

export const dynamic = "force-dynamic";

interface MyRegistrationsPageData {
  registrations: EventRegistrationWithEvent[];
  countsByEvent: Record<string, EventRegistrationCounts>;
  announcementsByEvent: Record<string, EventAnnouncement[]>;
  attendanceByRegistrationId: Record<string, EventAttendance>;
  attendanceAvailable: boolean;
  fetchError: string | null;
  nowMs: number;
}

async function loadMyRegistrationsData(): Promise<MyRegistrationsPageData> {
  const nowMs = Date.now();
  let registrations: EventRegistrationWithEvent[] = [];
  let countsByEvent: Record<string, EventRegistrationCounts> = {};
  let announcementsByEvent: Record<string, EventAnnouncement[]> = {};
  const attendanceByRegistrationId: Record<string, EventAttendance> = {};
  let attendanceAvailable = true;
  let fetchError: string | null = null;

  try {
    const [regResult, attendanceResult] = await Promise.all([
      getMyRegistrations({ limit: 100 }),
      getMyAttendance(),
    ]);

    if (regResult.error) {
      fetchError = regResult.error.message;
    } else {
      registrations = regResult.data || [];
    }

    if (attendanceResult.error) {
      if (attendanceResult.error.code === "MIGRATION_PENDING") {
        attendanceAvailable = false;
      }
    } else {
      for (const record of attendanceResult.data || []) {
        attendanceByRegistrationId[record.registration_id] = record;
      }
    }

    const registeredEventIds = Array.from(
      new Set(
        registrations
          .filter((r) => r.status === "registered")
          .map((r) => r.event_id)
      )
    );
    const visibleEventIds = Array.from(
      new Set(
        registrations
          .filter((r) => r.event !== null)
          .map((r) => r.event_id)
      )
    );

    const [announcementsResult, countsResult] = await Promise.all([
      registeredEventIds.length > 0
        ? getMyEventAnnouncements(registeredEventIds)
        : Promise.resolve({ data: {}, error: null }),
      visibleEventIds.length > 0
        ? getEventRegistrationCounts(visibleEventIds)
        : Promise.resolve({ data: {}, error: null }),
    ]);

    if (announcementsResult.data) {
      announcementsByEvent = announcementsResult.data;
    }
    if (countsResult.data) {
      countsByEvent = countsResult.data;
    }
  } catch (err) {
    fetchError =
      err instanceof Error
        ? err.message
        : "Unable to load your registrations right now.";
  }

  return {
    registrations,
    countsByEvent,
    announcementsByEvent,
    attendanceByRegistrationId,
    attendanceAvailable,
    fetchError,
    nowMs,
  };
}

export default async function MyRegistrationsPage() {
  const supabase = await createClient();

  // Verify authenticated user identity server-side
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/participant");
  }

  // Load authoritative role & profile name from public.profiles
  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, roles")
    .eq("id", user.id)
    .maybeSingle();

  const roles: string[] =
    Array.isArray(profile?.roles) && profile.roles.length > 0
      ? profile.roles
      : ["participant"];

  const metaName =
    typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name.trim()
      : "";
  const userName =
    profile?.full_name?.trim() ||
    metaName ||
    user.email?.split("@")[0] ||
    "Participant";
  const userEmail = user.email ?? null;

  const pageData = await loadMyRegistrationsData();

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8FE]">
      <Navbar
        initialSession={{
          isAuthenticated: true,
          userName,
          userEmail,
          roles,
        }}
      />
      <MyRegistrationsClient
        initialRegistrations={pageData.registrations}
        initialCounts={pageData.countsByEvent}
        announcementsByEvent={pageData.announcementsByEvent}
        attendanceByRegistrationId={pageData.attendanceByRegistrationId}
        attendanceAvailable={pageData.attendanceAvailable}
        nowMs={pageData.nowMs}
        fetchError={pageData.fetchError}
      />
      <Footer reserveDockSpace />
    </div>
  );
}
