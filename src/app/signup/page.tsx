import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import ParticipantAuthCard from "@/components/auth/ParticipantAuthCard";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Sign Up | Community Skills Hub",
  description:
    "Create your Community Skills Hub participant account to discover workshops, hackathons, and learning paths.",
};

export const dynamic = "force-dynamic";

export default async function SignupPage() {
  let isAuthenticated = false;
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
    // Render signup form if auth verification fails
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
          <ParticipantAuthCard initialTab="signup" />
        </Suspense>
      </main>

      <Footer />
    </div>
  );
}
