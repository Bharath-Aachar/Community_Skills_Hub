import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import ParticipantDashboardClient from "@/components/participant/ParticipantDashboardClient";
import { createClient } from "@/lib/supabase/server";
import {
  getEventRegistrationCounts,
  getMyRegistrations,
} from "@/lib/registrations";
import { getMyEventAnnouncements } from "@/lib/announcements";
import { getMyAttendance } from "@/lib/attendance";
import { getEventTimingState } from "@/lib/events/timing";
import { getServerCharacterVariant } from "@/lib/characters.server";
import type { EventAnnouncement } from "@/types/announcement";
import type {
  EventRegistrationCounts,
  EventRegistrationWithEvent,
} from "@/types/registration";

export const metadata: Metadata = {
  title: "Participant Dashboard | Community Skills Hub",
  description:
    "View your active registrations, upcoming events, waitlist status, attendance summary, and organizer announcements.",
};

export const dynamic = "force-dynamic";

interface DashboardDataResult {
  registrations: EventRegistrationWithEvent[];
  announcementsByEvent: Record<string, EventAnnouncement[]>;
  countsByEvent: Record<string, EventRegistrationCounts>;
  attendedCount: number | null;
  fetchError: string | null;
  nowMs: number;
  stats: {
    activeRegistrations: number;
    upcomingRegistered: number;
    waitlisted: number;
    attended: number | null;
  };
}

async function loadParticipantDashboardData(): Promise<DashboardDataResult> {
  const nowMs = Date.now();
  let registrations: EventRegistrationWithEvent[] = [];
  let announcementsByEvent: Record<string, EventAnnouncement[]> = {};
  let countsByEvent: Record<string, EventRegistrationCounts> = {};
  let attendedCount: number | null = 0;
  let fetchError: string | null = null;

  try {
    // Fetch participant's registrations and attendance records in parallel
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
        attendedCount = null;
      }
    } else {
      attendedCount = (attendanceResult.data || []).filter(
        (a) => a.status === "present"
      ).length;
    }

    // Fetch announcements (confirmed registrations only) & seat counts
    const registeredIds = Array.from(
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
      registeredIds.length > 0
        ? getMyEventAnnouncements(registeredIds)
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
        : "Unable to load participant dashboard data.";
  }

  const activeRegistrations = registrations.filter(
    (r) => r.status === "registered" && r.event?.status !== "cancelled"
  ).length;
  const upcomingRegistered = registrations.filter(
    (r) =>
      r.status === "registered" &&
      r.event !== null &&
      r.event.status === "published" &&
      getEventTimingState(r.event.start_at, r.event.end_at, nowMs) !== "past"
  ).length;
  const waitlisted = registrations.filter(
    (r) =>
      r.status === "waitlisted" &&
      r.event !== null &&
      r.event.status === "published" &&
      getEventTimingState(r.event.start_at, r.event.end_at, nowMs) !== "past"
  ).length;

  return {
    registrations,
    announcementsByEvent,
    countsByEvent,
    attendedCount,
    fetchError,
    nowMs,
    stats: {
      activeRegistrations,
      upcomingRegistered,
      waitlisted,
      attended: attendedCount,
    },
  };
}

export default async function ParticipantDashboardPage() {
  const supabase = await createClient();

  // 1. Verify authenticated user identity server-side
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/participant");
  }

  // 2. Load authoritative profile from public.profiles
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
  const initialCharacterVariant = await getServerCharacterVariant(
    user.user_metadata?.character_variant
  );

  const dashboardData = await loadParticipantDashboardData();

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8FE]">
      <Navbar
        initialCharacterVariant={initialCharacterVariant}
        initialSession={{
          isAuthenticated: true,
          userName,
          userEmail,
          roles,
          characterVariant: initialCharacterVariant,
        }}
      />
      <ParticipantDashboardClient
        userName={userName}
        userEmail={userEmail}
        initialCharacterVariant={initialCharacterVariant}
        registrations={dashboardData.registrations}
        announcementsByEvent={dashboardData.announcementsByEvent}
        countsByEvent={dashboardData.countsByEvent}
        stats={dashboardData.stats}
        nowMs={dashboardData.nowMs}
        fetchError={dashboardData.fetchError}
      />
      <Footer />
    </div>
  );
}
