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
import { getAllPublishedEvents } from "@/lib/events";
import { getMyEventAnnouncements } from "@/lib/announcements";
import { getMyAttendance } from "@/lib/attendance";
import { getMyTrackedEvents } from "@/lib/tracker";
import { getEventTimingState } from "@/lib/events/timing";
import { getServerCharacterVariant } from "@/lib/characters.server";
import type { EventWithOrganizer } from "@/types/event";
import type { EventAnnouncement } from "@/types/announcement";
import type {
  EventRegistrationCounts,
  EventRegistrationWithEvent,
} from "@/types/registration";
import type { TrackedEventItem } from "@/types/tracker";

export const metadata: Metadata = {
  title: "Participant Dashboard | Community Skills Hub",
  description:
    "View your active registrations, upcoming events, waitlist status, attendance summary, tracked events AI, and organizer announcements.",
};

export const dynamic = "force-dynamic";

interface DashboardDataResult {
  registrations: EventRegistrationWithEvent[];
  announcementsByEvent: Record<string, EventAnnouncement[]>;
  countsByEvent: Record<string, EventRegistrationCounts>;
  trackedEvents: TrackedEventItem[];
  recommendedEvents: EventWithOrganizer[];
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
  let trackedEvents: TrackedEventItem[] = [];
  let recommendedEvents: EventWithOrganizer[] = [];
  let attendedCount: number | null = 0;
  let fetchError: string | null = null;

  try {
    const [regResult, attendanceResult, trackedResult, publishedResult] =
      await Promise.all([
        getMyRegistrations({ limit: 100 }),
        getMyAttendance(),
        getMyTrackedEvents(),
        getAllPublishedEvents(),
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

    if (!trackedResult.error && trackedResult.data) {
      trackedEvents = trackedResult.data;
    }

    const published = (publishedResult.data || []).filter(
      (ev) => ev.status === "published"
    );
    const activeOrWaitlistedIds = new Set(
      registrations
        .filter((r) => r.status === "registered" || r.status === "waitlisted")
        .map((r) => r.event_id)
    );
    const upcomingPublished = published
      .filter(
        (ev) =>
          getEventTimingState(ev.start_at, ev.end_at, nowMs) !== "past"
      )
      .sort(
        (a, b) =>
          new Date(a.start_at).getTime() - new Date(b.start_at).getTime()
      );
    const unjoinedUpcoming = upcomingPublished.filter(
      (ev) => !activeOrWaitlistedIds.has(ev.id)
    );
    recommendedEvents = (
      unjoinedUpcoming.length > 0 ? unjoinedUpcoming : upcomingPublished
    ).slice(0, 4);

    const registeredIds = Array.from(
      new Set(
        registrations
          .filter((r) => r.status === "registered")
          .map((r) => r.event_id)
      )
    );
    const visibleEventIds = Array.from(
      new Set([
        ...registrations
          .filter((r) => r.event !== null)
          .map((r) => r.event_id),
        ...recommendedEvents.map((e) => e.id),
      ])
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
    trackedEvents,
    recommendedEvents,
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

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/participant");
  }

  const { data: primaryProfile, error: primaryProfileError } = await supabase
    .from("profiles")
    .select("full_name, roles, character_variant")
    .eq("id", user.id)
    .maybeSingle();

  const profile =
    primaryProfileError &&
    (primaryProfileError.code === "42703" ||
      primaryProfileError.code === "PGRST204")
      ? (
          await supabase
            .from("profiles")
            .select("full_name, roles")
            .eq("id", user.id)
            .maybeSingle()
        ).data
      : primaryProfile;

  const profileCharacter =
    profile && "character_variant" in profile
      ? profile.character_variant
      : null;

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
    profileCharacter ?? user.user_metadata?.character_variant,
    true
  );

  const dashboardData = await loadParticipantDashboardData();

  return (
    <div className="min-h-screen flex flex-col bg-[#FFF1DF] text-[#101B3C]">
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
        trackedEvents={dashboardData.trackedEvents}
        recommendedEvents={dashboardData.recommendedEvents}
        stats={dashboardData.stats}
        nowMs={dashboardData.nowMs}
        fetchError={dashboardData.fetchError}
      />
      <Footer reserveDockSpace />
    </div>
  );
}
