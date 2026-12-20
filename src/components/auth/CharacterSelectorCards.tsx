"use client";

import Image from "next/image";
import { ArrowRight, Check, Sparkles } from "lucide-react";
import {
  CHARACTER_OPTIONS,
  type CharacterVariant,
} from "@/lib/characters";

interface CharacterSelectorCardsProps {
  selectedVariant: CharacterVariant | null;
  onSelect: (variant: CharacterVariant) => void;
  onContinue: () => void;
}

const SIGNUP_CHARACTER_CARDS: Array<{
  variant: CharacterVariant;
  title: string;
  subtitle: string;
  badge: string;
}> = [
  {
    variant: "male",
    title: "Male Character",
    subtitle: "3D student companion in cobalt & cream casuals",
    badge: "Cobalt Blue Edition",
  },
  {
    variant: "female",
    title: "Female Character",
    subtitle: "3D student companion in olive & cream knitwear",
    badge: "Cobalt & Olive Edition",
  },
];

/**
 * Interactive step-1 character selection cards for account signup.
 */
export default function CharacterSelectorCards({
  selectedVariant,
  onSelect,
  onContinue,
}: CharacterSelectorCardsProps) {
  return (
    <div className="space-y-6">
      <div className="text-center space-y-1.5">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#2563EB]/10 text-[#173C91] text-[11px] font-semibold uppercase tracking-wider">
          <Sparkles className="w-3.5 h-3.5 text-[#2563EB]" />
          <span>Step 1 of 2 • Choose Your Companion</span>
        </div>
        <h2 className="text-lg sm:text-xl font-bold text-[#101B3C]">
          Pick your 3D student character
        </h2>
        <p className="text-xs sm:text-sm text-[#4C5673]">
          Your selected companion will appear across your dashboard and account
          areas. You can switch anytime in Profile Settings.
        </p>
      </div>

      {/* Two Large Interactive Rounded Glass Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
        {SIGNUP_CHARACTER_CARDS.map((card) => {
          const option = CHARACTER_OPTIONS[card.variant];
          const isSelected = selectedVariant === card.variant;

          return (
            <button
              key={card.variant}
              type="button"
              onClick={() => onSelect(card.variant)}
              aria-pressed={isSelected}
              className={`group relative flex flex-col text-left rounded-[1.75rem] p-4 sm:p-5 backdrop-blur-xl transition-all duration-300 cursor-pointer focus:outline-none focus-visible:ring-4 focus-visible:ring-[#2563EB]/30 ${
                isSelected
                  ? "bg-[#FFFCF7] border-2 border-[#173C91] ring-4 ring-[#2563EB]/15 shadow-[0_20px_48px_-14px_rgba(23,60,145,0.28)] -translate-y-0.5"
                  : "bg-[#FFFCF7]/80 border-2 border-[#173C91]/12 hover:border-[#2563EB]/45 hover:-translate-y-1 hover:shadow-[0_18px_40px_-14px_rgba(23,60,145,0.18)]"
              }`}
            >
              {/* Selected Checkmark Badge */}
              <span
                aria-hidden="true"
                className={`absolute top-4 right-4 z-10 w-7 h-7 rounded-full flex items-center justify-center transition-all duration-200 ${
                  isSelected
                    ? "bg-[#173C91] text-[#FFFCF7] scale-100 shadow-md shadow-[#173C91]/30"
                    : "bg-[#2563EB]/10 text-transparent scale-90 group-hover:bg-[#2563EB]/20"
                }`}
              >
                <Check className="w-4 h-4 stroke-[2.6]" />
              </span>

              {/* Blue-themed 3D Showcase Frame */}
              <div className="relative w-full aspect-square rounded-2xl overflow-hidden bg-gradient-to-br from-[#FFF1DF] via-[#F2F6FF] to-[#DBEAFE] border border-[#2563EB]/15 mb-4">
                <div
                  aria-hidden="true"
                  className="absolute -bottom-6 -right-6 w-28 h-28 rounded-full bg-[#2563EB]/18 blur-xl pointer-events-none"
                />
                <Image
                  src={option.imageSrc}
                  alt={option.alt}
                  fill
                  sizes="(max-width: 640px) 80vw, 240px"
                  className="object-cover object-top group-hover:scale-[1.03] transition-transform duration-300"
                />
              </div>

              <div className="space-y-1.5">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-[#2563EB]/10 text-[#173C91]">
                  {card.badge}
                </span>
                <h3 className="text-base sm:text-lg font-bold text-[#101B3C]">
                  {card.title}
                </h3>
                <p className="text-xs text-[#4C5673] leading-relaxed">
                  {card.subtitle}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Clear Continue Button */}
      <button
        type="button"
        onClick={onContinue}
        disabled={!selectedVariant}
        className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 text-sm sm:text-base font-semibold text-[#FFFCF7] bg-[#173C91] hover:bg-[#2563EB] rounded-full shadow-[0_14px_30px_-8px_rgba(23,60,145,0.4)] transition-all duration-200 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
      >
        <span>Continue</span>
        <ArrowRight className="w-4 h-4" />
      </button>
    </div>
  );
}
