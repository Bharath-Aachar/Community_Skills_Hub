"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarDays,
  Code2,
  Compass,
  Link2,
  Sparkles,
  Ticket,
} from "lucide-react";
import {
  CHARACTER_LIST,
  resolveCharacterOption,
  type CharacterVariant,
} from "@/lib/characters";

interface DashboardHeroSectionProps {
  firstName: string;
  userEmail: string | null;
  characterVariant: CharacterVariant;
  onSwitchCharacter: (variant: CharacterVariant) => void;
}

const HERO_FLOATING_ELEMENTS = [
  {
    label: "Coding",
    icon: Code2,
    position: "top-2 -left-2 sm:top-6 sm:-left-6",
    animation: "animate-float-tilt-1",
    badgeClass: "bg-[#2563EB] text-[#FFFCF7]",
  },
  {
    label: "Events",
    icon: CalendarDays,
    position: "top-8 -right-2 sm:top-10 sm:-right-5",
    animation: "animate-float-tilt-2",
    badgeClass: "bg-[#173C91] text-[#FFFCF7]",
  },
  {
    label: "Learning",
    icon: BookOpen,
    position: "bottom-20 -left-3 sm:bottom-24 sm:-left-8",
    animation: "animate-float-tilt-3",
    badgeClass: "bg-[#737B45] text-[#FFFCF7]",
  },
  {
    label: "Achievements",
    icon: Award,
    position: "bottom-8 -right-2 sm:bottom-12 sm:-right-5",
    animation: "animate-float-tilt-1",
    badgeClass: "bg-[#101B3C] text-[#FFFCF7]",
  },
] as const;

/**
 * Open-canvas editorial hero directly integrated into the Cream backdrop
 * with sculpted organic Cobalt & Olive shapes behind a large 3D student character.
 */
export default function DashboardHeroSection({
  firstName,
  userEmail,
  characterVariant,
  onSwitchCharacter,
}: DashboardHeroSectionProps) {
  const [parallax, setParallax] = useState({ x: 0, y: 0 });
  const activeCharacter = resolveCharacterOption(characterVariant);

  return (
    <section
      aria-label="Participant welcome hero"
      className="relative pt-2 pb-4 sm:pt-4 sm:pb-6"
    >
      <div
        className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center"
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const nx = (e.clientX - rect.left) / rect.width - 0.5;
          const ny = (e.clientY - rect.top) / rect.height - 0.5;
          setParallax({ x: nx * 14, y: ny * 14 });
        }}
        onMouseLeave={() => setParallax({ x: 0, y: 0 })}
      >
        {/* Left Side: Open Editorial Typography & Clean Action Hierarchy */}
        <div className="lg:col-span-6 space-y-6 text-center lg:text-left">
          <div className="inline-flex items-center gap-2.5 px-4 py-1.5 rounded-full bg-[#FFFCF7]/90 backdrop-blur-md border border-[#173C91]/12 shadow-xs">
            <span className="w-2 h-2 rounded-full bg-[#737B45]" />
            <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#173C91]">
              Your Community Space
            </span>
          </div>

          <h1 className="text-4xl sm:text-5xl lg:text-[3.75rem] xl:text-[4.1rem] font-bold tracking-tight text-[#101B3C] leading-[1.03]">
            Your next big{" "}
            <span className="text-[#173C91]">skill starts here.</span>
          </h1>

          <div className="space-y-2 max-w-xl mx-auto lg:mx-0">
            <p className="text-base sm:text-lg font-semibold text-[#101B3C]">
              Welcome back, {firstName}
              {userEmail ? (
                <span className="text-sm font-normal text-[#4C5673]">
                  {" "}
                  • {userEmail}
                </span>
              ) : null}
            </p>
            <p className="text-sm sm:text-base text-[#4C5673] leading-relaxed">
              Explore upcoming community gatherings, stay synced with organizer
              updates and deadlines, and keep every event in motion.
            </p>
          </div>

          {/* Primary & Secondary Editorial CTAs */}
          <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-3.5 pt-1">
            <Link
              href="/explore"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-full text-sm sm:text-base font-semibold text-[#FFFCF7] bg-[#173C91] hover:bg-[#2563EB] shadow-[0_18px_36px_-10px_rgba(23,60,145,0.48)] hover:shadow-[0_22px_42px_-10px_rgba(37,99,235,0.52)] transition-all duration-200 active:scale-[0.98]"
            >
              <Compass className="w-4 h-4" />
              <span>Explore Events</span>
              <ArrowRight className="w-4 h-4" />
            </Link>

            <Link
              href="/participant/my-registrations"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-full text-sm sm:text-base font-semibold text-[#101B3C] bg-[#FFFCF7]/90 hover:bg-[#FFFCF7] backdrop-blur-xl border border-[#173C91]/15 shadow-sm hover:shadow-md transition-all duration-200 active:scale-[0.98]"
            >
              <Ticket className="w-4 h-4 text-[#173C91]" />
              <span>View Registrations</span>
            </Link>
          </div>

          {/* Subtle Editorial Quick Shortcuts */}
          <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2.5 pt-1 text-xs font-semibold">
            <Link
              href="/participant/submit-event"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#FFFCF7]/75 hover:bg-[#FFFCF7] text-[#173C91] border border-white transition-colors"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>AI Event Extractor</span>
            </Link>
            <Link
              href="/participant/tracked"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#737B45]/12 hover:bg-[#737B45]/20 text-[#5B6334] border border-[#737B45]/20 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Event Tracker AI</span>
            </Link>
          </div>
        </div>

        {/* Right Side: Prominent 3D Student Focal Point + Organic Shapes + Floating 3D Icons */}
        <div className="lg:col-span-6 flex flex-col items-center">
          <div className="relative w-full max-w-[390px] sm:max-w-[440px] mx-auto px-4 sm:px-0">
            {/* Oversized Organic Cobalt Blue & Olive Sculptural Backdrop */}
            <svg
              aria-hidden="true"
              className="absolute -inset-6 sm:-inset-10 w-[calc(100%+3rem)] sm:w-[calc(100%+5rem)] h-[calc(100%+3rem)] sm:h-[calc(100%+5rem)] pointer-events-none select-none"
              viewBox="0 0 500 500"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              style={{
                transform: `translate3d(${parallax.x * -0.45}px, ${
                  parallax.y * -0.45
                }px, 0)`,
              }}
            >
              <path
                d="M398 74C456 124 476 226 446 312C416 398 336 468 244 474C152 480 48 422 24 334C0 246 56 128 134 72C212 16 340 24 398 74Z"
                fill="#173C91"
                fillOpacity="0.16"
              />
              <circle cx="110" cy="390" r="68" fill="#737B45" fillOpacity="0.18" />
              <circle cx="408" cy="112" r="46" fill="#2563EB" fillOpacity="0.18" />
            </svg>

            {/* Layered Glass & Cream Portrait Stage */}
            <div className="relative rounded-[2.75rem] bg-[#FFFCF7]/75 backdrop-blur-2xl border border-white/95 p-3 sm:p-4 shadow-[0_32px_80px_-24px_rgba(23,60,145,0.28)]">
              <div
                className="relative aspect-square w-full overflow-hidden rounded-[2.1rem] bg-[#FFF1DF] transition-transform duration-300 ease-out"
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
                  sizes="(max-width: 768px) 88vw, 440px"
                  className="object-cover object-top animate-float-soft transition-opacity duration-300"
                />
              </div>
            </div>

            {/* Floating 3D Glass Badges */}
            {HERO_FLOATING_ELEMENTS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className={`absolute ${item.position} ${item.animation} z-20 hidden sm:flex items-center gap-2 rounded-2xl bg-[#FFFCF7]/92 backdrop-blur-xl border border-white px-3 py-2 shadow-[0_14px_32px_-8px_rgba(16,27,60,0.18)]`}
                  style={{
                    transform: `translate3d(${parallax.x * -0.55}px, ${
                      parallax.y * -0.55
                    }px, 0)`,
                  }}
                >
                  <span
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shadow-xs ${item.badgeClass}`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="text-xs font-semibold text-[#101B3C] pr-1">
                    {item.label}
                  </span>
                </div>
              );
            })}

            {/* Companion Preference Selector */}
            <div className="mt-4 flex justify-center">
              <div className="inline-flex items-center gap-2 rounded-full bg-[#FFFCF7]/92 backdrop-blur-xl border border-white px-3 py-1.5 shadow-sm">
                <span className="text-[11px] font-semibold text-[#4C5673] pl-1">
                  Companion:
                </span>
                <div
                  role="group"
                  aria-label="Choose your companion character"
                  className="inline-flex items-center gap-1"
                >
                  {CHARACTER_LIST.map((opt) => {
                    const active = opt.variant === characterVariant;
                    return (
                      <button
                        key={opt.variant}
                        type="button"
                        onClick={() => onSwitchCharacter(opt.variant)}
                        aria-pressed={active}
                        className={`px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                          active
                            ? "bg-[#173C91] text-[#FFFCF7] shadow-xs"
                            : "text-[#101B3C]/70 hover:text-[#173C91]"
                        }`}
                      >
                        {opt.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
