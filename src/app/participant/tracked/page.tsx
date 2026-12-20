import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import TrackedEventsClient from "@/components/participant/TrackedEventsClient";
import { createClient } from "@/lib/supabase/server";
import { getMyNotifications, getMyTrackedEvents } from "@/lib/tracker";

export const metadata: Metadata = {
  title: "Event Tracker AI | Community Skills Hub",
  description:
    "Track upcoming events, receive deadline and schedule change notifications, and ask database-grounded AI questions.",
};

export const dynamic = "force-dynamic";

interface TrackedPageProps {
  searchParams?: Promise<{ event?: string }>;
}

async function loadTrackedPageData() {
  const nowMs = Date.now();
  const [trackedResult, notifResult] = await Promise.all([
    getMyTrackedEvents(),
    getMyNotifications(25),
  ]);
  return { nowMs, trackedResult, notifResult };
}

export default async function TrackedEventsPage({
  searchParams,
}: TrackedPageProps) {
  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const initialSelectedEventId =
    typeof resolvedSearchParams?.event === "string"
      ? resolvedSearchParams.event
      : null;

  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/participant");
  }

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

  const { nowMs, trackedResult, notifResult } = await loadTrackedPageData();

  const migrationPending =
    trackedResult.error?.code === "MIGRATION_PENDING" ||
    notifResult.error?.code === "MIGRATION_PENDING";

  const fetchError =
    !migrationPending && (trackedResult.error || notifResult.error)
      ? trackedResult.error?.message ||
        notifResult.error?.message ||
        "Unable to load tracked events."
      : null;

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
      <TrackedEventsClient
        initialTrackedEvents={trackedResult.data || []}
        initialNotifications={notifResult.data?.notifications || []}
        initialUnreadCount={notifResult.data?.unreadCount ?? 0}
        initialSelectedEventId={initialSelectedEventId}
        nowMs={nowMs}
        migrationPending={migrationPending}
        fetchError={fetchError}
      />
      <Footer reserveDockSpace />
    </div>
  );
}
