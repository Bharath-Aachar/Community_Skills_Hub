import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import ParticipantAuthCard from "@/components/auth/ParticipantAuthCard";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Log In | Community Skills Hub",
  description:
    "Sign in to your Community Skills Hub participant account to explore workshops and events.",
};

export const dynamic = "force-dynamic";

interface LoginPageProps {
  searchParams?: Promise<{ error?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const resolvedParams = searchParams ? await searchParams : undefined;
  const hasExplicitError = Boolean(resolvedParams?.error);

  if (!hasExplicitError) {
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
      // Render login form if auth verification fails
    }

    if (isAuthenticated) {
      redirect("/explore");
    }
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
