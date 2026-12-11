import Navbar from "@/components/Navbar";
import HeroSection from "@/components/HeroSection";
import AboutSection from "@/components/AboutSection";
import Footer from "@/components/Footer";
import { createClient } from "@/lib/supabase/server";
import { getServerCharacterVariant } from "@/lib/characters.server";

export const dynamic = "force-dynamic";

export default async function WelcomePage() {
  let isAuthenticated = false;
  let userName: string | null = null;
  let userEmail: string | null = null;
  let roles: string[] = [];
  let metaCharacter: unknown = null;

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (!error && user) {
      isAuthenticated = true;
      userEmail = user.email ?? null;
      metaCharacter = user.user_metadata?.character_variant;

      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name, roles")
        .eq("id", user.id)
        .maybeSingle();

      roles =
        Array.isArray(profile?.roles) && profile.roles.length > 0
          ? profile.roles
          : ["participant"];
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
    // Render cleanly for unauthenticated guests
  }

  const initialCharacterVariant = await getServerCharacterVariant(metaCharacter);

  return (
    <div className="min-h-screen flex flex-col bg-[#FFF1DF]">
      <Navbar
        initialCharacterVariant={initialCharacterVariant}
        initialSession={
          isAuthenticated
            ? {
                isAuthenticated: true,
                userName,
                userEmail,
                roles,
                characterVariant: initialCharacterVariant,
              }
            : { isAuthenticated: false, characterVariant: initialCharacterVariant }
        }
      />

      <main className="flex-1">
        <HeroSection
          initialCharacterVariant={initialCharacterVariant}
          isAuthenticated={isAuthenticated}
        />
        <AboutSection />
      </main>

      <Footer />
    </div>
  );
}
