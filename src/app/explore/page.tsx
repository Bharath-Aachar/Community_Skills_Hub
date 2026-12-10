import type { Metadata } from "next";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import ExploreEventsClient from "@/components/explore/ExploreEventsClient";
import { createClient } from "@/lib/supabase/server";
import { getPublishedEvents } from "@/lib/events";
import {
  getEventRegistrationCounts,
  getMyRegistrations,
} from "@/lib/registrations";
import { getMyEventAnnouncements } from "@/lib/announcements";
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

export default async function ExplorePage() {
  let isAuthenticated = false;
  let userName: string | null = null;
  let userEmail: string | null = null;
  let isOrganizerOrAdmin = false;

  let events: EventWithOrganizer[] = [];
  let fetchError: string | null = null;
  const initialRegistrations: Record<string, EventRegistration> = {};
  let initialCounts: Record<string, EventRegistrationCounts> = {};
  let initialAnnouncements: Record<string, EventAnnouncement[]> = {};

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

      const roles: string[] = Array.isArray(profile?.roles)
        ? profile.roles
        : [];
      isOrganizerOrAdmin =
        roles.includes("organizer") || roles.includes("admin");
      userName =
        profile?.full_name || user.email?.split("@")[0] || "Participant";

      const myRegResult = await getMyRegistrations({ limit: 100 });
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
    }

    const eventsResult = await getPublishedEvents({ limit: 50 });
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
      <Navbar />
      <ExploreEventsClient
        events={events}
        initialRegistrations={initialRegistrations}
        initialCounts={initialCounts}
        initialAnnouncements={initialAnnouncements}
        isAuthenticated={isAuthenticated}
        userName={userName}
        userEmail={userEmail}
        isOrganizerOrAdmin={isOrganizerOrAdmin}
        fetchError={fetchError}
      />
      <Footer />
    </div>
  );
}
