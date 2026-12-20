import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import SubmitEventClient from "@/components/participant/SubmitEventClient";
import { createClient } from "@/lib/supabase/server";
import { getMyEventSubmissions } from "@/lib/event-import";

export const metadata: Metadata = {
  title: "Submit External Event | Community Skills Hub",
  description:
    "Import an event URL from Luma, Meetup, Eventbrite, LinkedIn, or public websites, review extracted details, and submit for moderation.",
};

export const dynamic = "force-dynamic";

export default async function SubmitEventPage() {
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

  const submissionsResult = await getMyEventSubmissions();
  const migrationPending =
    submissionsResult.error?.code === "MIGRATION_PENDING";
  const fetchError =
    !migrationPending && submissionsResult.error
      ? submissionsResult.error.message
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
      <SubmitEventClient
        initialSubmissions={submissionsResult.data ?? []}
        migrationPending={migrationPending}
        fetchError={fetchError}
      />
      <Footer reserveDockSpace />
    </div>
  );
}
