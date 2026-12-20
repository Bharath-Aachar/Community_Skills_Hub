import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import ExploreEventsClient from "@/components/explore/ExploreEventsClient";
import { createClient } from "@/lib/supabase/server";
import { getAllPublishedEvents } from "@/lib/events";
import {
  getEventRegistrationCounts,
  getMyRegistrations,
} from "@/lib/registrations";
import { getMyEventAnnouncements } from "@/lib/announcements";
import { getMyTrackedEventIds } from "@/lib/tracker";
import type { EventWithOrganizer } from "@/types/event";
import type { EventAnnouncement } from "@/types/announcement";
import type {
  EventRegistration,
  EventRegistrationCounts,
} from "@/types/registration";

export const metadata: Metadata = {
  title: "Explore Events | Community Skills Hub",
  description:
    "Discover published community events, workshops, and meetups, and register directly.",
};

export const dynamic = "force-dynamic";

interface ExplorePageProps {
  searchParams?: Promise<{ view?: string }>;
}

export default async function ExplorePage({ searchParams }: ExplorePageProps) {
  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const initialOnlyMyRegistrations =
    resolvedSearchParams?.view === "registrations";

  let isAuthenticated = false;
  let userEmail: string | null = null;
  let userName: string | null = null;
  let roles: string[] = [];
  let isOrganizerOrAdmin = false;

  let events: EventWithOrganizer[] = [];
  let fetchError: string | null = null;
  const initialRegistrations: Record<string, EventRegistration> = {};
  let initialCounts: Record<string, EventRegistrationCounts> = {};
  let initialAnnouncements: Record<string, EventAnnouncement[]> = {};
  let initialTrackedIds: string[] = [];

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (!authError && user) {
      isAuthenticated = true;
      userEmail = user.email ?? null;

      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name, roles")
        .eq("id", user.id)
        .maybeSingle();

      roles =
        Array.isArray(profile?.roles) && profile.roles.length > 0
          ? profile.roles
          : ["participant"];
      isOrganizerOrAdmin =
        roles.includes("organizer") || roles.includes("admin");

      const metaName =
        typeof user.user_metadata?.full_name === "string"
          ? user.user_metadata.full_name.trim()
          : "";
      userName =
        profile?.full_name?.trim() ||
        metaName ||
        (userEmail ? userEmail.split("@")[0] : "Participant");
    }
  } catch {
    // Treated as unauthenticated and redirected below
  }

  if (!isAuthenticated) {
    redirect("/participant");
  }

  try {
    const [myRegResult, trackedResult] = await Promise.all([
      getMyRegistrations({ limit: 100 }),
      getMyTrackedEventIds(),
    ]);
    if (trackedResult.data) {
      initialTrackedIds = trackedResult.data;
    }
    if (myRegResult.data) {
      const registeredIds: string[] = [];
      for (const reg of myRegResult.data) {
        initialRegistrations[reg.event_id] = {
          id: reg.id,
          event_id: reg.event_id,
          participant_id: reg.participant_id,
          status: reg.status,
          registered_at: reg.registered_at,
          waitlisted_at: reg.waitlisted_at,
          cancelled_at: reg.cancelled_at,
          created_at: reg.created_at,
          updated_at: reg.updated_at,
        };
        if (reg.status === "registered") {
          registeredIds.push(reg.event_id);
        }
      }

      if (registeredIds.length > 0) {
        const announcementsResult =
          await getMyEventAnnouncements(registeredIds);
        if (announcementsResult.data) {
          initialAnnouncements = announcementsResult.data;
        }
      }
    }

    const eventsResult = await getAllPublishedEvents();
    if (eventsResult.error) {
      fetchError = eventsResult.error.message;
    } else {
      events = (eventsResult.data || []).filter(
        (event) => event.status === "published"
      );
    }

    if (events.length > 0) {
      const countsResult = await getEventRegistrationCounts(
        events.map((e) => e.id)
      );
      if (countsResult.data) {
        initialCounts = countsResult.data;
      }
    }
  } catch (err) {
    fetchError =
      err instanceof Error
        ? err.message
        : "Unable to load published events at this time.";
  }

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
      <ExploreEventsClient
        events={events}
        initialRegistrations={initialRegistrations}
        initialCounts={initialCounts}
        initialAnnouncements={initialAnnouncements}
        initialTrackedIds={initialTrackedIds}
        initialOnlyMyRegistrations={initialOnlyMyRegistrations}
        isAuthenticated={isAuthenticated}
        userName={userName}
        userEmail={userEmail}
        isOrganizerOrAdmin={isOrganizerOrAdmin}
        fetchError={fetchError}
      />
      <Footer reserveDockSpace />
    </div>
  );
}
