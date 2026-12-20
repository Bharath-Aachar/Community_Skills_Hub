import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import ParticipantProfileClient from "@/components/participant/ParticipantProfileClient";
import { createClient } from "@/lib/supabase/server";
import { getMyProfile } from "@/lib/profile";
import { getServerCharacterVariant } from "@/lib/characters.server";

export const metadata: Metadata = {
  title: "My Profile | Community Skills Hub",
  description:
    "View your Community Skills Hub participant account details and manage your display name.",
};

export const dynamic = "force-dynamic";

export default async function ParticipantProfilePage() {
  const supabase = await createClient();

  // Verify authenticated session server-side
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/participant");
  }

  const profileResult = await getMyProfile();
  const profile = profileResult.data;

  const userEmail = profile?.email || user.email || null;
  const metaName =
    typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name.trim()
      : "";
  const userName =
    profile?.full_name?.trim() ||
    metaName ||
    userEmail?.split("@")[0] ||
    "Participant";
  const roles =
    profile && profile.roles.length > 0 ? profile.roles : ["participant"];
  const initialCharacterVariant = await getServerCharacterVariant(
    profile?.character_variant ?? user.user_metadata?.character_variant,
    true
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8FE]">
      <Navbar
        initialCharacterVariant={initialCharacterVariant}
        initialSession={{
          isAuthenticated: true,
          userName,
          userEmail,
          roles,
          characterVariant: initialCharacterVariant,
        }}
      />
      <ParticipantProfileClient
        initialProfile={profile}
        fetchError={profileResult.error?.message ?? null}
      />
      <Footer reserveDockSpace />
    </div>
  );
}
