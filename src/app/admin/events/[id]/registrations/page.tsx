import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getEventById } from "@/lib/events";
import {
  getAllEventRegistrations,
  getEventRegistrationCounts,
} from "@/lib/registrations";
import { getEventAttendance } from "@/lib/attendance";
import { getEventAnnouncementsForOrganizer } from "@/lib/announcements";
import EventRosterClient from "@/components/events/EventRosterClient";
import type { EventAttendance } from "@/types/attendance";

export const metadata = {
  title: "Attendee Roster | Community Skills Hub",
  description:
    "View confirmed and waitlisted participants and export event attendee lists.",
};

export const dynamic = "force-dynamic";

interface EventRosterPageProps {
  params: Promise<{ id: string }>;
}

export default async function EventRosterPage({
  params,
}: EventRosterPageProps) {
  const { id } = await params;
  const supabase = await createClient();

  // 1. Verify authenticated user identity server-side
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    redirect("/admin/login?error=unauthorized");
  }

  // 2. Enforce organizer/admin role server-side
  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, roles")
    .eq("id", user.id)
    .maybeSingle();

  const roles: string[] = Array.isArray(profile?.roles) ? profile.roles : [];
  const isAdmin = roles.includes("admin");
  const isAuthorized = isAdmin || roles.includes("organizer");

  if (!isAuthorized) {
    redirect("/admin/login?error=unauthorized");
  }

  // 3. Load event & verify ownership
  const eventResult = await getEventById(id);
  if (!eventResult.data) {
    notFound();
  }

  const event = eventResult.data;
  if (event.organizer_id !== user.id && !isAdmin) {
    redirect("/admin/dashboard?error=forbidden");
  }

  // 4. Load full registration roster via getAllEventRegistrations -> getEventRegistrations()
  const rosterResult = await getAllEventRegistrations(event.id);
  const registrations = rosterResult.data || [];
  const fetchError = rosterResult.error?.message || null;

  const countsResult = await getEventRegistrationCounts([event.id]);
  const counts = countsResult.data?.[event.id] ?? {
    event_id: event.id,
    registered_count: registrations.filter((r) => r.status === "registered")
      .length,
    waitlisted_count: registrations.filter((r) => r.status === "waitlisted")
      .length,
  };

  // 5. Load attendance records & announcements in parallel
  const [attendanceResult, announcementsResult] = await Promise.all([
    getEventAttendance(event.id),
    getEventAnnouncementsForOrganizer(event.id),
  ]);
  const attendanceMigrationPending =
    attendanceResult.error?.code === "MIGRATION_PENDING";
  const announcementsMigrationPending =
    announcementsResult.error?.code === "MIGRATION_PENDING";
  const initialAttendance: Record<string, EventAttendance> = {};
  if (attendanceResult.data) {
    for (const record of attendanceResult.data) {
      initialAttendance[record.registration_id] = record;
    }
  }
  const initialAnnouncements = announcementsResult.data || [];

  const displayName =
    profile?.full_name || user.email?.split("@")[0] || "Organizer";
  const userEmail = user.email || "";

  return (
    <EventRosterClient
      event={event}
      registrations={registrations}
      counts={counts}
      initialAttendance={initialAttendance}
      attendanceMigrationPending={attendanceMigrationPending}
      initialAnnouncements={initialAnnouncements}
      announcementsMigrationPending={announcementsMigrationPending}
      userName={displayName}
      userEmail={userEmail}
      fetchError={fetchError}
    />
  );
}
