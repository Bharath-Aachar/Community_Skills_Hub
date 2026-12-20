"use client";

import { useState, useMemo, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  Lock,
  Mail,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Ticket,
  User,
  X,
} from "lucide-react";
import {
  CHARACTER_LIST,
  CHARACTER_STORAGE_KEY,
  DEFAULT_CHARACTER_VARIANT,
  resolveCharacterOption,
  type CharacterVariant,
} from "@/lib/characters";
import type { ParticipantProfile } from "@/types/profile";
import {
  PROFILE_NAME_MAX_LENGTH,
  PROFILE_NAME_MIN_LENGTH,
  validateProfileFullName,
} from "@/lib/profile/validation";
import { updateParticipantProfileAction } from "@/app/participant/profile/actions";

interface ParticipantProfileClientProps {
  initialProfile: ParticipantProfile | null;
  fetchError?: string | null;
}

interface FeedbackBanner {
  type: "success" | "error";
  title: string;
  message: string;
}

function formatDate(iso: string | null | undefined, includeTime = false): string {
  if (!iso) return "Unavailable";
  try {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      ...(includeTime
        ? { hour: "numeric", minute: "2-digit", hour12: true }
        : {}),
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function ParticipantProfileClient({
  initialProfile,
  fetchError = null,
}: ParticipantProfileClientProps) {
  const router = useRouter();

  const [savedSnapshot, setSavedSnapshot] = useState<{
    base: ParticipantProfile | null;
    override: ParticipantProfile | null;
  }>({ base: initialProfile, override: null });

  const profile = useMemo(() => {
    if (savedSnapshot.base === initialProfile && savedSnapshot.override) {
      return savedSnapshot.override;
    }
    return initialProfile;
  }, [initialProfile, savedSnapshot]);

  const savedFullName = profile?.full_name ?? "";
  const savedCharacterVariant: CharacterVariant =
    profile?.character_variant ?? DEFAULT_CHARACTER_VARIANT;
  const [fullNameInput, setFullNameInput] = useState<string>(savedFullName);
  const [characterInput, setCharacterInput] = useState<CharacterVariant>(
    savedCharacterVariant
  );
  const [nameTouched, setNameTouched] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);

  const trimmedInput = fullNameInput.trim();
  const hasNameChanges = profile !== null && trimmedInput !== savedFullName.trim();
  const hasCharacterChanges =
    profile !== null && characterInput !== profile.character_variant;
  const hasChanges = hasNameChanges || hasCharacterChanges;
  const clientValidation = validateProfileFullName(fullNameInput);
  const showInlineError = nameTouched && !clientValidation.valid;

  const displayName =
    profile?.full_name?.trim() ||
    profile?.email?.split("@")[0] ||
    "Participant";
  const activeCharacter = resolveCharacterOption(characterInput);
  const roles =
    profile && profile.roles.length > 0 ? profile.roles : ["participant"];
  const memberSinceIso = profile?.auth_created_at || profile?.created_at || null;

  const handleReset = () => {
    if (!profile || isSaving) return;
    setFullNameInput(profile.full_name);
    setCharacterInput(profile.character_variant ?? DEFAULT_CHARACTER_VARIANT);
    setNameTouched(false);
    setFeedback(null);
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!profile || isSaving) return;

    setNameTouched(true);
    setFeedback(null);

    const validation = validateProfileFullName(fullNameInput);
    if (!validation.valid) {
      setFeedback({
        type: "error",
        title: "Invalid Name",
        message: validation.error || "Please enter a valid full name.",
      });
      return;
    }

    if (!hasChanges) {
      return;
    }

    setIsSaving(true);

    try {
      const result = await updateParticipantProfileAction(
        validation.value,
        characterInput
      );

      if (result.error) {
        if (result.error.code === "UNAUTHORIZED") {
          router.push("/participant");
          return;
        }
        setFeedback({
          type: "error",
          title: "Save Failed",
          message: result.error.message,
        });
        return;
      }

      if (result.data) {
        const updatedProfile = result.data;
        setSavedSnapshot({
          base: initialProfile,
          override: updatedProfile,
        });
        setFullNameInput(updatedProfile.full_name);
        setCharacterInput(
          updatedProfile.character_variant ?? characterInput
        );
        try {
          window.localStorage.setItem(
            CHARACTER_STORAGE_KEY,
            updatedProfile.character_variant ?? characterInput
          );
        } catch {
          // Ignore storage error
        }
        setNameTouched(false);
        setFeedback({
          type: "success",
          title: "Profile Updated",
          message:
            "Your profile details and 3D character preference have been saved across Community Skills Hub.",
        });
        router.refresh();
      }
    } catch (err) {
      setFeedback({
        type: "error",
        title: "Save Failed",
        message:
          err instanceof Error
            ? err.message
            : "An unexpected error occurred while saving your profile.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <main className="flex-1 bg-[#FAF8FE] text-[#242136] py-8 sm:py-10">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        {/* Header Hero */}
        <section className="relative rounded-3xl overflow-hidden bg-gradient-to-br from-[#302063] via-[#3C2278] to-[#5C33BF] text-white p-6 sm:p-9 shadow-xl shadow-purple-950/15 border border-purple-800/40">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2.5 max-w-2xl">
              <Link
                href="/participant/dashboard"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-purple-200 hover:text-white transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Dashboard</span>
              </Link>

              <h1 className="text-2xl sm:text-3xl md:text-4xl font-black tracking-tight">
                Participant Profile
              </h1>

              <p className="text-xs sm:text-sm text-purple-100/90 leading-relaxed">
                View your verified account details and keep your community
                display name up to date across dashboards, rosters, and event
                sessions.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link
                href="/participant/my-registrations"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs sm:text-sm font-bold text-[#302063] bg-white hover:bg-purple-50 transition-all shadow-md active:scale-95"
              >
                <Ticket className="w-4 h-4 text-[#7543DF]" />
                <span>My Registrations</span>
              </Link>
            </div>
          </div>
        </section>

        {/* Feedback Banner */}
        {feedback && (
          <div
            role={feedback.type === "error" ? "alert" : "status"}
            aria-live="polite"
            className={`rounded-2xl p-4 sm:p-5 border flex items-start justify-between gap-4 shadow-xs ${
              feedback.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                : "bg-red-50 border-red-200 text-red-900"
            }`}
          >
            <div className="flex items-start gap-3">
              {feedback.type === "success" ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              )}
              <div>
                <p className="text-sm font-bold">{feedback.title}</p>
                <p className="text-xs mt-0.5 opacity-90">{feedback.message}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              aria-label="Dismiss notification"
              className="p-1 rounded-full hover:bg-black/5 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Fetch Error / Empty Profile State */}
        {fetchError || !profile ? (
          <div
            role="alert"
            className="bg-white rounded-3xl border border-red-200 p-8 sm:p-10 text-center shadow-xs space-y-3"
          >
            <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 mx-auto flex items-center justify-center">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-bold text-[#242136]">
              Unable to load your profile
            </h2>
            <p className="text-xs sm:text-sm text-[#64607D] max-w-md mx-auto">
              {fetchError ||
                "Your profile record could not be loaded. Please try refreshing or signing in again."}
            </p>
            <div className="pt-2">
              <Link
                href="/participant/dashboard"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-bold text-white bg-[#7543DF] hover:bg-[#6332C9] transition-colors"
              >
                <span>Return to Dashboard</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Avatar & Account Summary */}
            <aside className="lg:col-span-5 space-y-5">
              <section className="bg-white rounded-3xl border border-purple-100/90 p-6 sm:p-7 shadow-xs space-y-6">
                <div className="flex items-center gap-4">
                  <div className="relative w-20 h-20 rounded-3xl overflow-hidden border-2 border-[#173C91]/20 bg-[#FFF1DF] shadow-lg shadow-[#173C91]/15 shrink-0 select-none">
                    <Image
                      src={activeCharacter.imageSrc}
                      alt={activeCharacter.alt}
                      fill
                      sizes="80px"
                      className="object-cover object-top"
                    />
                  </div>

                  <div className="min-w-0 space-y-1">
                    <h2 className="text-lg sm:text-xl font-black text-[#242136] truncate">
                      {displayName}
                    </h2>
                    {profile.email && (
                      <p className="text-xs text-[#64607D] truncate">
                        {profile.email}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {roles.map((role) => (
                        <span
                          key={role}
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold capitalize bg-[#F4F0FF] text-[#7543DF] border border-purple-100"
                        >
                          <ShieldCheck className="w-3 h-3" />
                          <span>{role}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Active 3D Character Notice */}
                <div className="p-3.5 rounded-2xl bg-[#FFF1DF]/65 border border-[#173C91]/12 text-xs text-[#4C5673] leading-relaxed flex items-start gap-2.5">
                  <Sparkles className="w-4 h-4 text-[#173C91] shrink-0 mt-0.5" />
                  <span>
                    Showing your{" "}
                    <strong className="text-[#101B3C]">
                      {activeCharacter.shortLabel}
                    </strong>{" "}
                    3D student companion. You can switch companions in Account
                    Details.
                  </span>
                </div>

                {/* Account Metadata */}
                <dl className="space-y-3 pt-2 border-t border-purple-50 text-xs">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="inline-flex items-center gap-1.5 text-[#64607D] font-medium">
                      <Calendar className="w-3.5 h-3.5 text-[#7543DF]" />
                      <span>Member Since</span>
                    </dt>
                    <dd
                      suppressHydrationWarning
                      className="font-bold text-[#242136]"
                    >
                      {formatDate(memberSinceIso)}
                    </dd>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <dt className="inline-flex items-center gap-1.5 text-[#64607D] font-medium">
                      <Clock className="w-3.5 h-3.5 text-[#7543DF]" />
                      <span>Last Updated</span>
                    </dt>
                    <dd
                      suppressHydrationWarning
                      className="font-bold text-[#242136]"
                    >
                      {formatDate(profile.updated_at, true)}
                    </dd>
                  </div>
                </dl>
              </section>

              {/* Quick Links Card */}
              <section className="bg-white rounded-3xl border border-purple-100/90 p-5 sm:p-6 shadow-xs space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#302063]">
                  Quick Navigation
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
                  <Link
                    href="/explore"
                    className="flex items-center justify-between px-4 py-2.5 rounded-2xl bg-[#FAF8FE] hover:bg-[#F4F0FF] border border-purple-100 text-xs font-bold text-[#242136] hover:text-[#7543DF] transition-colors"
                  >
                    <span>Explore Community Events</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#7543DF]" />
                  </Link>
                  <Link
                    href="/participant/my-registrations"
                    className="flex items-center justify-between px-4 py-2.5 rounded-2xl bg-[#FAF8FE] hover:bg-[#F4F0FF] border border-purple-100 text-xs font-bold text-[#242136] hover:text-[#7543DF] transition-colors"
                  >
                    <span>Manage My Registrations</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#7543DF]" />
                  </Link>
                </div>
              </section>
            </aside>

            {/* Right Column: Editable Profile Form */}
            <section className="lg:col-span-7 bg-white rounded-3xl border border-purple-100/90 p-6 sm:p-8 shadow-xs">
              <div className="space-y-1 pb-5 border-b border-purple-50">
                <h2 className="text-lg sm:text-xl font-black text-[#242136]">
                  Account Details
                </h2>
                <p className="text-xs sm:text-sm text-[#64607D]">
                  Update your display name below. Security-sensitive account
                  fields are read-only.
                </p>
              </div>

              <form onSubmit={handleSubmit} noValidate className="space-y-6 pt-6">
                {/* Editable Full Name */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="profile-full-name"
                      className="block text-xs sm:text-sm font-bold text-[#242136]"
                    >
                      Full Name <span className="text-red-500">*</span>
                    </label>
                    <span className="text-[11px] font-medium text-[#64607D]">
                      {trimmedInput.length}/{PROFILE_NAME_MAX_LENGTH}
                    </span>
                  </div>

                  <div className="relative">
                    <User className="w-4 h-4 text-[#7543DF] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="profile-full-name"
                      name="fullName"
                      type="text"
                      required
                      minLength={PROFILE_NAME_MIN_LENGTH}
                      maxLength={PROFILE_NAME_MAX_LENGTH}
                      value={fullNameInput}
                      disabled={isSaving}
                      onChange={(e) => {
                        setFullNameInput(e.target.value);
                        if (!nameTouched) setNameTouched(true);
                      }}
                      onBlur={() => setNameTouched(true)}
                      aria-invalid={showInlineError}
                      aria-describedby={
                        showInlineError
                          ? "profile-full-name-error"
                          : "profile-full-name-hint"
                      }
                      placeholder="Enter your full name"
                      className={`w-full pl-10 pr-4 py-3 rounded-2xl text-sm bg-white border transition-all focus:outline-none focus:ring-2 ${
                        showInlineError
                          ? "border-red-300 focus:border-red-500 focus:ring-red-200"
                          : "border-purple-200 focus:border-[#7543DF] focus:ring-[#7543DF]/20"
                      } disabled:opacity-60`}
                    />
                  </div>

                  {showInlineError ? (
                    <p
                      id="profile-full-name-error"
                      role="alert"
                      className="text-xs font-semibold text-red-600"
                    >
                      {clientValidation.error}
                    </p>
                  ) : (
                    <p
                      id="profile-full-name-hint"
                      className="text-xs text-[#64607D]"
                    >
                      Visible on your registration entries, attendance rosters,
                      and greeting. Minimum {PROFILE_NAME_MIN_LENGTH} characters.
                    </p>
                  )}
                </div>

                {/* Character Companion Selection */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="block text-xs sm:text-sm font-bold text-[#242136]">
                      3D Student Companion
                    </span>
                    <span className="text-[11px] font-semibold text-[#173C91]">
                      {profile.character_variant
                        ? `${activeCharacter.shortLabel} selected`
                        : "Default fallback"}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {CHARACTER_LIST.map((option) => {
                      const isSelected = characterInput === option.variant;
                      return (
                        <button
                          key={option.variant}
                          type="button"
                          disabled={isSaving}
                          onClick={() => setCharacterInput(option.variant)}
                          aria-pressed={isSelected}
                          className={`relative flex items-center gap-3 p-3 rounded-2xl text-left transition-all cursor-pointer disabled:opacity-60 ${
                            isSelected
                              ? "bg-[#F2F6FF] border-2 border-[#173C91] ring-2 ring-[#2563EB]/15 shadow-xs"
                              : "bg-[#FAF8FE] border-2 border-purple-100 hover:border-[#2563EB]/40"
                          }`}
                        >
                          <div className="relative w-12 h-12 rounded-xl overflow-hidden bg-[#FFF1DF] border border-[#173C91]/15 shrink-0">
                            <Image
                              src={option.imageSrc}
                              alt={option.alt}
                              fill
                              sizes="48px"
                              className="object-cover object-top"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs sm:text-sm font-bold text-[#101B3C]">
                              {option.shortLabel} Character
                            </p>
                            <p className="text-[11px] text-[#64607D] truncate">
                              {option.accentLabel}
                            </p>
                          </div>
                          {isSelected && (
                            <span className="w-6 h-6 rounded-full bg-[#173C91] text-white flex items-center justify-center shrink-0">
                              <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Read-Only Email Address */}
                <div className="space-y-2">
                  <label
                    htmlFor="profile-email"
                    className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#242136]"
                  >
                    <span>Email Address</span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#FAF8FE] text-[#64607D] border border-purple-100">
                      <Lock className="w-2.5 h-2.5" />
                      <span>Read-only</span>
                    </span>
                  </label>

                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#64607D] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="profile-email"
                      type="email"
                      value={profile.email || "No email associated"}
                      readOnly
                      aria-readonly="true"
                      className="w-full pl-10 pr-4 py-3 rounded-2xl text-sm bg-[#FAF8FE] text-[#64607D] border border-purple-100 cursor-not-allowed focus:outline-none"
                    />
                  </div>

                  <p className="text-xs text-[#64607D]">
                    Your email is bound to your authenticated login identity and
                    cannot be changed here.
                  </p>
                </div>

                {/* Read-Only Community Role */}
                <div className="space-y-2">
                  <span className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#242136]">
                    <span>Account Role</span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#FAF8FE] text-[#64607D] border border-purple-100">
                      <Lock className="w-2.5 h-2.5" />
                      <span>Protected</span>
                    </span>
                  </span>

                  <div className="p-3.5 rounded-2xl bg-[#FAF8FE] border border-purple-100 flex flex-wrap items-center gap-2">
                    {roles.map((role) => (
                      <span
                        key={role}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold capitalize bg-white text-[#302063] border border-purple-200"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 text-[#7543DF]" />
                        <span>{role}</span>
                      </span>
                    ))}
                  </div>

                  <p className="text-xs text-[#64607D]">
                    Role permissions are enforced server-side and managed by
                    platform administrators.
                  </p>
                </div>

                {/* Submit & Reset Actions */}
                <div className="pt-4 border-t border-purple-50 flex flex-wrap items-center justify-end gap-3">
                  <button
                    type="button"
                    disabled={!hasChanges || isSaving}
                    onClick={handleReset}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs sm:text-sm font-semibold text-[#64607D] bg-[#FAF8FE] hover:bg-[#F4F0FF] hover:text-[#242136] border border-purple-100 transition-colors cursor-pointer disabled:opacity-50 disabled:pointer-events-none"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>

                  <button
                    type="submit"
                    disabled={isSaving || !hasChanges || !clientValidation.valid}
                    className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full text-xs sm:text-sm font-bold text-white bg-[#7543DF] hover:bg-[#6332C9] shadow-sm shadow-[#7543DF]/25 transition-all active:scale-[0.98] cursor-pointer disabled:opacity-50 disabled:pointer-events-none"
                  >
                    {isSaving ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Saving Changes...</span>
                      </>
                    ) : (
                      <>
                        <Save className="w-4 h-4" />
                        <span>Save Changes</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
