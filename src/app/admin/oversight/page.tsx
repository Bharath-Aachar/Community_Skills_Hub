import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  getAdminEvents,
  getAdminPlatformOverview,
  getAdminUsers,
} from "@/lib/admin";
import { getEventRegistrationCounts } from "@/lib/registrations";
import { getAdminEventSubmissions } from "@/lib/event-import";
import AdminOversightClient from "@/components/admin/AdminOversightClient";
import type { EventRegistrationCounts } from "@/types/registration";

export const metadata = {
  title: "Admin Oversight | Community Skills Hub",
  description:
    "Manage platform users, role permissions, and cross-organizer event oversight.",
};

export const dynamic = "force-dynamic";

export default async function AdminOversightPage() {
  const supabase = await createClient();

  // 1. Verify authenticated user identity server-side
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    redirect("/admin/login?error=unauthorized");
  }

  // 2. Enforce strictly 'admin' role server-side
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("full_name, roles")
    .eq("id", user.id)
    .maybeSingle();

  const roles: string[] = Array.isArray(profile?.roles) ? profile.roles : [];
  if (profileError || !roles.includes("admin")) {
    if (roles.includes("organizer")) {
      redirect("/admin/dashboard?error=forbidden");
    }
    redirect("/admin/login?error=unauthorized");
  }

  // 3. Fetch platform overview, users, events, and external submissions in parallel
  const [overviewResult, usersResult, eventsResult, submissionsResult] =
    await Promise.all([
      getAdminPlatformOverview(),
      getAdminUsers({ limit: 200 }),
      getAdminEvents({ limit: 200 }),
      getAdminEventSubmissions(),
    ]);

  const migrationPending =
    overviewResult.error?.code === "MIGRATION_PENDING" ||
    usersResult.error?.code === "MIGRATION_PENDING" ||
    eventsResult.error?.code === "MIGRATION_PENDING";

  const fetchError =
    !migrationPending
      ? overviewResult.error?.message ||
        usersResult.error?.message ||
        eventsResult.error?.message ||
        null
      : null;

  const overview = overviewResult.data ?? {
    total_users: 0,
    total_organizers: 0,
    total_admins: 0,
    total_events: 0,
    published_events: 0,
    total_confirmed_registrations: 0,
  };

  const users = usersResult.data || [];
  const events = eventsResult.data || [];
  const submissions = submissionsResult.data || [];

  // 4. Load per-event registration counts across all platform events
  let registrationCounts: Record<string, EventRegistrationCounts> = {};
  if (events.length > 0) {
    const countsResult = await getEventRegistrationCounts(
      events.map((e) => e.id)
    );
    if (countsResult.data) {
      registrationCounts = countsResult.data;
    }
  }

  const displayName =
    profile?.full_name || user.email?.split("@")[0] || "Administrator";
  const userEmail = user.email || "";

  return (
    <AdminOversightClient
      currentUserId={user.id}
      currentUserName={displayName}
      currentUserEmail={userEmail}
      overview={overview}
      initialUsers={users}
      initialEvents={events}
      initialSubmissions={submissions}
      registrationCounts={registrationCounts}
      migrationPending={migrationPending}
      fetchError={fetchError}
    />
  );
}
