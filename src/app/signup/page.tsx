import { Suspense } from "react";
import type { Metadata } from "next";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import ParticipantAuthCard from "@/components/auth/ParticipantAuthCard";

export const metadata: Metadata = {
  title: "Sign Up | Community Skills Hub",
  description:
    "Create your Community Skills Hub participant account to discover workshops, hackathons, and learning paths.",
};

export default function SignupPage() {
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
