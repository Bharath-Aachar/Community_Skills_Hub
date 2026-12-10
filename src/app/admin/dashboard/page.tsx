import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getVerifiedJwtFromCookies } from "@/lib/auth/session";
import { getOrganizerEvents } from "@/lib/events";
import { getEventRegistrationCounts } from "@/lib/registrations";
import { getEventsAttendanceCounts } from "@/lib/attendance";
import { getEventAnnouncementCountsForOrganizer } from "@/lib/announcements";
import { computeOrganizerAnalytics } from "@/lib/analytics";
import OrganizerDashboardClient from "@/components/dashboard/OrganizerDashboardClient";
import { Event } from "@/types/event";
import type { EventRegistrationCounts } from "@/types/registration";
import type { EventAttendanceSummary } from "@/types/attendance";

export const metadata = {
  title: "Organizer Dashboard | Community Skills Hub",
  description: "Curate workshops, manage events, and grow your community.",
};

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const jwtPayload = await getVerifiedJwtFromCookies();
  if (
    jwtPayload &&
    !jwtPayload.roles.includes("organizer") &&
    !jwtPayload.roles.includes("admin")
  ) {
    redirect("/admin/login?error=unauthorized");
  }

  const supabase = await createClient();

  // 1. Verify authenticated user identity server-side
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    redirect("/admin/login?error=unauthorized");
  }

  // 2. Fetch server-side profile to enforce roles
  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, roles")
    .eq("id", user.id)
    .single();

  const roles: string[] = profile?.roles || [];
  const isAuthorized = roles.includes("organizer") || roles.includes("admin");

  if (!isAuthorized) {
    redirect("/admin/login?error=unauthorized");
  }

  // 3. Fetch organizer's actual events from the database
  const eventsResult = await getOrganizerEvents();

  const events: Event[] = eventsResult.data || [];
  const fetchError: string | null = eventsResult.error?.message || null;

  // Fetch live registration, attendance, and announcement counts per event
  let registrationCounts: Record<string, EventRegistrationCounts> = {};
  let attendanceCounts: Record<string, EventAttendanceSummary> = {};
  let announcementCounts: Record<string, number> = {};
  if (events.length > 0) {
    const eventIds = events.map((e) => e.id);
    const [countsResult, attendanceResult, announcementResult] = await Promise.all([
      getEventRegistrationCounts(eventIds),
      getEventsAttendanceCounts(eventIds),
      getEventAnnouncementCountsForOrganizer(eventIds),
    ]);
    if (countsResult.data) {
      registrationCounts = countsResult.data;
    }
    if (attendanceResult.data) {
      attendanceCounts = attendanceResult.data;
    }
    if (announcementResult.data) {
      announcementCounts = announcementResult.data;
    }
  }

  // 4. Calculate real database-backed metrics & analytics (no fake statistics)
  const analytics = computeOrganizerAnalytics(
    events,
    registrationCounts,
    attendanceCounts,
    new Date().toISOString()
  );

  const metrics = {
    total: analytics.overview.totalEvents,
    published: analytics.overview.publishedEvents,
    draft: analytics.overview.draftEvents,
    completed: analytics.overview.completedEvents,
  };

  const displayName = profile?.full_name || user.email?.split("@")[0] || "Organizer";
  const userEmail = user.email || "";

  return (
    <OrganizerDashboardClient
      userName={displayName}
      userEmail={userEmail}
      roles={roles}
      events={events}
      metrics={metrics}
      analytics={analytics}
      registrationCounts={registrationCounts}
      attendanceCounts={attendanceCounts}
      announcementCounts={announcementCounts}
      fetchError={fetchError}
    />
  );
}
