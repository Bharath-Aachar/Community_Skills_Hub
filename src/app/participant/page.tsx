import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import ParticipantAuthCard from "@/components/auth/ParticipantAuthCard";
import { createClient } from "@/lib/supabase/server";
import { getVerifiedJwtFromCookies } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Participant Portal | Community Skills Hub",
  description:
    "Log in or sign up as a participant to discover workshops, hackathons, and learning opportunities.",
};

export const dynamic = "force-dynamic";

export default async function ParticipantAuthPage() {
  const jwtPayload = await getVerifiedJwtFromCookies();
  let isAuthenticated = Boolean(jwtPayload);

  if (!isAuthenticated) {
    try {
      const supabase = await createClient();
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser();

      if (!error && user) {
        isAuthenticated = true;
      }
    } catch {
      // Treat missing env vars or transient auth errors as unauthenticated
    }
  }

  if (isAuthenticated) {
    redirect("/explore");
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8FE]">
      <Navbar />

      <main className="flex-1 flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
        <Suspense
          fallback={
            <div className="p-12 text-center text-[#64607D]">Loading...</div>
          }
        >
          <ParticipantAuthCard initialTab="login" />
        </Suspense>
      </main>

      <Footer />
    </div>
  );
}
