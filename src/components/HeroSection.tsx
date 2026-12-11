"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarDays,
  Check,
  Code2,
  Sparkles,
  Users,
} from "lucide-react";
import {
  CHARACTER_LIST,
  CHARACTER_STORAGE_KEY,
  resolveCharacterOption,
  type CharacterVariant,
} from "@/lib/characters";
import RoleSelectionCards from "./RoleSelectionCards";

interface HeroSectionProps {
  initialCharacterVariant: CharacterVariant;
  isAuthenticated?: boolean;
}

const FLOATING_BADGES = [
  {
    label: "Coding",
    icon: Code2,
    position: "-top-4 -left-3 sm:top-4 sm:-left-6",
    animation: "animate-float-tilt-1",
    iconBg: "bg-[#2563EB] text-[#FFFCF7]",
  },
  {
    label: "Events",
    icon: CalendarDays,
    position: "top-6 -right-3 sm:top-10 sm:-right-6",
    animation: "animate-float-tilt-2",
    iconBg: "bg-[#173C91] text-[#FFFCF7]",
  },
  {
    label: "Learning",
    icon: BookOpen,
    position: "top-1/2 -left-4 sm:-left-8 -translate-y-1/2",
    animation: "animate-float-tilt-3",
    iconBg: "bg-[#737B45] text-[#FFFCF7]",
  },
  {
    label: "Community",
    icon: Users,
    position: "bottom-12 -left-2 sm:bottom-14 sm:-left-5",
    animation: "animate-float-tilt-2",
    iconBg: "bg-[#173C91] text-[#FFFCF7]",
  },
  {
    label: "Achievement",
    icon: Award,
    position: "bottom-8 -right-3 sm:bottom-12 sm:-right-6",
    animation: "animate-float-tilt-1",
    iconBg: "bg-[#737B45] text-[#FFFCF7]",
  },
] as const;

export default function HeroSection({
  initialCharacterVariant,
  isAuthenticated = false,
}: HeroSectionProps) {
  const router = useRouter();
  const [selectedVariant, setSelectedVariant] = useState<CharacterVariant>(
    initialCharacterVariant
  );
  const [savingVariant, setSavingVariant] = useState(false);
  const [parallax, setParallax] = useState({ x: 0, y: 0 });

  const activeCharacter = resolveCharacterOption(selectedVariant);

  const handleSelectCharacter = async (variant: CharacterVariant) => {
    if (variant === selectedVariant || savingVariant) return;
    setSelectedVariant(variant);
    setSavingVariant(true);

    try {
      try {
        window.localStorage.setItem(CHARACTER_STORAGE_KEY, variant);
      } catch {
        // Ignore storage restriction
      }

      await fetch("/api/participant/character", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ variant }),
      });

      router.refresh();
    } catch {
      // Keep immediate UI update even if offline
    } finally {
      setSavingVariant(false);
    }
  };

  return (
    <section className="relative overflow-hidden bg-[#FFF1DF] text-[#101B3C] pt-10 sm:pt-14 lg:pt-16 pb-20 sm:pb-24">
      {/* Subtle Organic Ambient Shapes */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none select-none overflow-hidden"
      >
        <div className="absolute -top-28 right-[-8%] w-[460px] h-[460px] rounded-full bg-[#2563EB]/12 blur-[110px]" />
        <div className="absolute top-1/3 -left-28 w-[420px] h-[420px] rounded-full bg-[#173C91]/10 blur-[110px]" />
        <div className="absolute bottom-0 right-1/4 w-[360px] h-[360px] rounded-full bg-[#737B45]/10 blur-[100px]" />

        {/* Organic Sculpted Cobalt Ribbon Accent */}
        <svg
          className="hidden lg:block absolute top-12 right-0 w-[560px] h-[560px] opacity-15"
          viewBox="0 0 600 600"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M447.5 64.5C517 109.5 568 197 553 284C538 371 457 457.5 362.5 501.5C268 545.5 160 547 97 492C34 437 16 325.5 46.5 227C77 128.5 156 43 249.5 24C343 5 378 19.5 447.5 64.5Z"
            fill="#173C91"
          />
        </svg>
      </div>

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-16 sm:space-y-20">
        {/* Main Hero Split Composition */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
          {/* Left Column: Expressive Headline & CTAs */}
          <div className="lg:col-span-6 space-y-6 sm:space-y-7 text-center lg:text-left animate-fade-in">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-semibold tracking-wide bg-[#FFFCF7]/85 backdrop-blur-md border border-white text-[#173C91] shadow-xs">
              <span className="w-2 h-2 rounded-full bg-[#737B45]" />
              <span>Community Skills Hub</span>
              <Sparkles className="w-3.5 h-3.5 text-[#2563EB]" />
            </div>

            <h1 className="text-4xl sm:text-5xl md:text-6xl xl:text-[4rem] font-bold tracking-tight text-[#101B3C] leading-[1.05]">
              Learn. Connect.{" "}
              <span className="text-[#173C91]">Grow Together.</span>
            </h1>

            <p className="text-base sm:text-lg md:text-xl text-[#101B3C]/75 max-w-xl mx-auto lg:mx-0 leading-relaxed font-normal">
              Discover events, build skills, collaborate and grow with your
              community.
            </p>

            {/* Primary & Secondary Functional CTAs */}
            <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-3.5 pt-1">
              <Link
                href="/explore"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-full text-sm sm:text-base font-semibold text-[#FFFCF7] bg-[#173C91] hover:bg-[#2563EB] shadow-[0_14px_30px_-8px_rgba(23,60,145,0.45)] hover:shadow-[0_18px_36px_-8px_rgba(37,99,235,0.5)] transition-all duration-200 active:scale-[0.98]"
              >
                <span>Explore Events</span>
                <ArrowRight className="w-4 h-4" />
              </Link>

              <Link
                href={isAuthenticated ? "/participant/dashboard" : "/signup"}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-full text-sm sm:text-base font-semibold text-[#101B3C] bg-[#FFFCF7]/88 hover:bg-[#FFFCF7] backdrop-blur-xl border border-[#173C91]/15 shadow-sm hover:shadow-md transition-all duration-200 active:scale-[0.98]"
              >
                <span>{isAuthenticated ? "Open Dashboard" : "Get Started"}</span>
              </Link>
            </div>

            {/* Subtle Key Value Pills */}
            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2.5 pt-2 text-xs font-medium text-[#101B3C]/70">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFFCF7]/75 border border-white/80">
                <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB]" />
                Curated workshops & hackathons
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFFCF7]/75 border border-white/80">
                <span className="w-1.5 h-1.5 rounded-full bg-[#737B45]" />
                Event Tracker AI & live updates
              </span>
            </div>
          </div>

          {/* Right Column: 3D Character Visual + Floating Icons + Switcher */}
          <div
            className="lg:col-span-6 flex flex-col items-center animate-fade-in-delay-1"
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const nx = (e.clientX - rect.left) / rect.width - 0.5;
              const ny = (e.clientY - rect.top) / rect.height - 0.5;
              setParallax({ x: nx * 12, y: ny * 12 });
            }}
            onMouseLeave={() => setParallax({ x: 0, y: 0 })}
          >
            <div className="relative w-full max-w-[440px] sm:max-w-[490px] mx-auto px-3 sm:px-0">
              {/* Organic Cobalt Blue Backdrop Blob */}
              <div
                aria-hidden="true"
                className="absolute -inset-3 sm:-inset-5 rounded-[3rem] bg-gradient-to-br from-[#173C91]/18 via-[#2563EB]/12 to-[#737B45]/16 blur-xl"
              />

              {/* Glass Studio Frame */}
              <div className="relative rounded-[2.5rem] bg-[#FFFCF7]/75 backdrop-blur-2xl border border-white/90 p-3 sm:p-4 shadow-[0_28px_70px_-20px_rgba(16,27,60,0.22)]">
                <div
                  className="relative aspect-square w-full overflow-hidden rounded-[2rem] bg-[#FFF1DF] transition-transform duration-300 ease-out"
                  style={{
                    transform: `translate3d(${parallax.x * 0.4}px, ${
                      parallax.y * 0.4
                    }px, 0)`,
                  }}
                >
                  <Image
                    key={activeCharacter.variant}
                    src={activeCharacter.imageSrc}
                    alt={activeCharacter.alt}
                    fill
                    priority
                    sizes="(max-width: 768px) 92vw, 480px"
                    className="object-cover animate-float-soft transition-opacity duration-300"
                  />
                </div>
              </div>

              {/* Staggered Floating 3D Glass Icon Cards */}
              {FLOATING_BADGES.map((badge) => {
                const Icon = badge.icon;
                return (
                  <div
                    key={badge.label}
                    className={`absolute ${badge.position} ${badge.animation} z-20 hidden sm:flex items-center gap-2.5 rounded-2xl bg-[#FFFCF7]/88 backdrop-blur-xl border border-white px-3 py-2 shadow-[0_14px_30px_-8px_rgba(16,27,60,0.18)]`}
                    style={{
                      transform: `translate3d(${parallax.x * -0.5}px, ${
                        parallax.y * -0.5
                      }px, 0)`,
                    }}
                  >
                    <span
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shadow-xs ${badge.iconBg}`}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <span className="text-xs font-semibold text-[#101B3C] pr-1">
                      {badge.label}
                    </span>
                  </div>
                );
              })}

              {/* Compact Mobile Floating Icon Row */}
              <div className="mt-4 flex sm:hidden flex-wrap items-center justify-center gap-2">
                {FLOATING_BADGES.map((badge) => {
                  const Icon = badge.icon;
                  return (
                    <div
                      key={badge.label}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#FFFCF7]/90 backdrop-blur-md border border-white px-2.5 py-1 shadow-xs"
                    >
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center ${badge.iconBg}`}
                      >
                        <Icon className="w-3 h-3" />
                      </span>
                      <span className="text-[11px] font-semibold text-[#101B3C]">
                        {badge.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Interactive Male / Female Character Selector Pill */}
            <div className="mt-6 inline-flex flex-wrap items-center justify-center gap-2 rounded-full bg-[#FFFCF7]/88 backdrop-blur-xl border border-white px-3 py-2 shadow-[0_12px_32px_-10px_rgba(16,27,60,0.14)]">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#101B3C]/65 pl-2 pr-1">
                Choose Character
              </span>
              <div
                role="group"
                aria-label="Choose your 3D character variant"
                className="inline-flex items-center gap-1.5"
              >
                {CHARACTER_LIST.map((option) => {
                  const isActive = option.variant === selectedVariant;
                  return (
                    <button
                      key={option.variant}
                      type="button"
                      onClick={() => void handleSelectCharacter(option.variant)}
                      aria-pressed={isActive}
                      disabled={savingVariant}
                      className={`inline-flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-full text-xs font-semibold transition-all duration-200 cursor-pointer ${
                        isActive
                          ? "bg-[#173C91] text-[#FFFCF7] shadow-sm"
                          : "bg-[#FFF1DF]/80 text-[#101B3C] hover:bg-[#173C91]/10"
                      }`}
                    >
                      <span className="relative w-6 h-6 rounded-full overflow-hidden border border-white/70 shrink-0">
                        <Image
                          src={option.imageSrc}
                          alt={option.label}
                          fill
                          sizes="24px"
                          className="object-cover"
                        />
                      </span>
                      <span>{option.shortLabel}</span>
                      {isActive && <Check className="w-3.5 h-3.5" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Role Entry Cards */}
        <div className="animate-fade-in-delay-2">
          <RoleSelectionCards />
        </div>
      </div>
    </section>
  );
}
