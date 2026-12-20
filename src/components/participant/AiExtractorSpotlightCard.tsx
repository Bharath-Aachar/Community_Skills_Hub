"use client";

import Link from "next/link";
import Image from "next/image";
import { ArrowRight, Sparkles } from "lucide-react";

const SUPPORTED_PLATFORMS = ["Luma", "Meetup", "Eventbrite", "LinkedIn"] as const;

/**
 * Section C — Contrasting Deep Cobalt AI Event Extractor showcase featuring a
 * large 3D illustration and direct entry into the Phase 13 AI extraction pipeline.
 */
export default function AiExtractorSpotlightCard() {
  return (
    <section
      aria-label="AI Event Extractor"
      className="relative overflow-hidden rounded-[2.25rem] bg-gradient-to-br from-[#101B3C] via-[#173C91] to-[#1D4ED8] text-[#FFFCF7] p-6 sm:p-9 lg:p-11 shadow-[0_28px_72px_-20px_rgba(16,27,60,0.45)]"
    >
      {/* Dimensional Ambient Lighting & Sculptural Accents */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none select-none overflow-hidden"
      >
        <div className="absolute -top-24 -left-16 w-72 h-72 rounded-full bg-[#2563EB]/30 blur-3xl" />
        <div className="absolute -bottom-24 right-10 w-80 h-80 rounded-full bg-[#737B45]/25 blur-3xl" />
      </div>

      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
        {/* Left: Large 3D Calendar / Link Visual Showcase */}
        <div className="lg:col-span-5 flex justify-center">
          <div className="relative w-full max-w-[260px] sm:max-w-[300px]">
            <div
              aria-hidden="true"
              className="absolute -inset-3 rounded-[2.5rem] bg-gradient-to-tr from-[#FFF1DF]/25 via-[#2563EB]/35 to-[#737B45]/30 blur-lg animate-pulse-glow"
            />
            <div className="relative rounded-[2.25rem] bg-[#FFFCF7]/14 backdrop-blur-2xl border border-white/25 p-3 shadow-2xl">
              <div className="relative aspect-square w-full overflow-hidden rounded-[1.75rem] bg-[#FFF1DF]">
                <Image
                  src="/characters/ai-event-extractor.jpg"
                  alt="3D illustration of AI Event Extractor converting a URL into a community calendar pass"
                  fill
                  sizes="(max-width: 768px) 70vw, 300px"
                  className="object-cover animate-float-soft"
                />
              </div>
            </div>

            <div className="mt-3 flex justify-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFFCF7]/15 backdrop-blur-md border border-white/20 text-[11px] font-semibold text-[#FFF1DF]">
                <Sparkles className="w-3 h-3" />
                <span>Paste link → Structured event ready</span>
              </span>
            </div>
          </div>
        </div>

        {/* Right: Expressive Editorial Copy, Platform Chips & Prominent CTA */}
        <div className="lg:col-span-7 space-y-5 text-center lg:text-left">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/12 border border-white/20 text-[11px] font-bold uppercase tracking-[0.15em] text-[#FFF1DF]">
            <Sparkles className="w-3.5 h-3.5 text-[#FFF1DF]" />
            <span>AI Event Extractor</span>
          </div>

          <h2 className="text-3xl sm:text-4xl lg:text-[2.65rem] font-bold tracking-tight leading-[1.08]">
            Found an event? Let AI do the work.
          </h2>

          <p className="text-sm sm:text-base text-[#FFF1DF]/88 max-w-xl mx-auto lg:mx-0 leading-relaxed">
            Paste any public event link and let Gemini extract the schedule,
            venue, poster, and organizer details automatically. Review before
            submitting to moderation.
          </p>

          <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2 pt-1">
            {SUPPORTED_PLATFORMS.map((platform) => (
              <span
                key={platform}
                className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[#FFF1DF]/14 text-[#FFFCF7] border border-white/20 backdrop-blur-md"
              >
                {platform}
              </span>
            ))}
          </div>

          <div className="pt-2">
            <Link
              href="/participant/submit-event"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-full text-sm sm:text-base font-bold text-[#101B3C] bg-[#FFF1DF] hover:bg-[#FFFCF7] shadow-[0_18px_40px_-10px_rgba(0,0,0,0.35)] transition-all duration-200 active:scale-[0.98]"
            >
              <Sparkles className="w-4 h-4 text-[#173C91]" />
              <span>Extract Event</span>
              <ArrowRight className="w-4 h-4 text-[#173C91]" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
