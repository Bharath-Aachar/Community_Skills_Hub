import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LogOut, Sparkles, AlertCircle, ArrowLeft } from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import ParticipantEventsCatalog from "@/components/participant/ParticipantEventsCatalog";
import { createClient } from "@/lib/supabase/server";
import { getVerifiedJwtFromCookies } from "@/lib/auth/session";
import { getAllPublishedEvents } from "@/lib/events";
import type { EventWithOrganizer } from "@/types/event";

export const metadata: Metadata = {
  title: "Participant Dashboard | Community Skills Hub",
  description:
    "Discover all published community events, workshops, and learning opportunities.",
};

export const dynamic = "force-dynamic";

export default async function ExplorePage() {
  const jwtPayload = await getVerifiedJwtFromCookies();
  let userEmail = jwtPayload?.email || "";
  let displayName =
    jwtPayload?.full_name ||
    (userEmail ? userEmail.split("@")[0] : "Participant");
  let isAuthenticated = Boolean(jwtPayload);

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (!error && user) {
      isAuthenticated = true;
      userEmail = user.email || userEmail;
      const metaName =
        typeof user.user_metadata?.full_name === "string"
          ? user.user_metadata.full_name.trim()
          : "";
      displayName =
        jwtPayload?.full_name ||
        metaName ||
        (userEmail ? userEmail.split("@")[0] : "Participant");
    }
  } catch {
    // Treated as unauthenticated and redirected below if no valid JWT exists
  }

  if (!isAuthenticated) {
    redirect("/participant");
  }

  const eventsResult = await getAllPublishedEvents();
  const events: EventWithOrganizer[] = eventsResult.data || [];
  const fetchError: string | null = eventsResult.error?.message || null;

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8FE]">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
        {/* Participant Header Banner */}
        <section className="bg-gradient-to-br from-[#302063] via-[#3d287d] to-[#5324AA] rounded-2xl p-6 sm:p-8 text-white shadow-lg shadow-purple-950/15 mb-8">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white/15 border border-white/20 text-purple-100 mb-3">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Participant Dashboard</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                Welcome, {displayName}
              </h1>
              <p className="mt-1.5 text-sm sm:text-base text-purple-100/90">
                Explore upcoming community workshops, hackathons, and learning
                sessions.
                {userEmail && (
                  <span className="block sm:inline sm:ml-2 text-xs text-purple-200/80">
                    ({userEmail})
                  </span>
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link
                href="/"
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-white/10 hover:bg-white/20 border border-white/20 rounded-xl transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Home</span>
              </Link>

              <form action="/auth/signout" method="POST">
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#302063] bg-white hover:bg-[#F4F0FF] rounded-xl shadow-xs transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign Out</span>
                </button>
              </form>
            </div>
          </div>
        </section>

        {fetchError ? (
          <div
            className="flex items-start gap-2.5 p-4 mb-6 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm"
            role="alert"
          >
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Unable to load events</p>
              <p className="text-xs mt-0.5 text-red-600">{fetchError}</p>
            </div>
          </div>
        ) : (
          <ParticipantEventsCatalog events={events} />
        )}
      </main>

      <Footer />
    </div>
  );
}
