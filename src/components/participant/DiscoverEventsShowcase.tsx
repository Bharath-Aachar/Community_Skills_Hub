"use client";

import Link from "next/link";
import Image from "next/image";
import { ArrowRight, Calendar, Compass } from "lucide-react";
import type { Event, EventWithOrganizer } from "@/types/event";
import type { EventRegistrationCounts } from "@/types/registration";

interface DiscoverEventsShowcaseProps {
  recommendedEvents: EventWithOrganizer[];
  countsByEvent: Record<string, EventRegistrationCounts>;
  formatSchedule: (startIso: string, endIso: string) => {
    dateStr: string;
    timeStr: string;
  };
  getVenueLabel: (event: Event) => string;
}

/**
 * Editorial Discover showcase highlighting live upcoming community events
 * from the real published catalog.
 */
export default function DiscoverEventsShowcase({
  recommendedEvents,
  countsByEvent,
  formatSchedule,
  getVenueLabel,
}: DiscoverEventsShowcaseProps) {
  return (
    <section
      aria-label="Discover upcoming events"
      className="glass-apple-card rounded-[2.25rem] p-6 sm:p-8 space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.15em] text-[#737B45]">
            <Compass className="w-3.5 h-3.5" />
            <span>Curated For You</span>
          </span>
          <h2 className="text-xl sm:text-2xl font-bold text-[#101B3C] tracking-tight mt-0.5">
            Discover Upcoming Events
          </h2>
        </div>

        <Link
          href="/explore"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold text-[#173C91] bg-[#FFF1DF] hover:bg-[#173C91] hover:text-[#FFFCF7] border border-[#173C91]/15 transition-all self-start sm:self-auto"
        >
          <span>Browse Full Catalog</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {recommendedEvents.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 sm:gap-5">
          {recommendedEvents.map((ev, index) => {
            const schedule = formatSchedule(ev.start_at, ev.end_at);
            const counts = countsByEvent[ev.id];
            const spanClass =
              recommendedEvents.length === 1
                ? "md:col-span-12"
                : index === 0
                ? "md:col-span-6 lg:col-span-5"
                : index === 1
                ? "md:col-span-6 lg:col-span-7"
                : "md:col-span-6 lg:col-span-6";

            return (
              <Link
                key={ev.id}
                href="/explore"
                className={`${spanClass} group rounded-[1.85rem] bg-[#FFFCF7] border border-[#173C91]/10 overflow-hidden shadow-xs hover:shadow-[0_22px_50px_-16px_rgba(23,60,145,0.22)] hover:-translate-y-1 transition-all duration-300 flex flex-col sm:flex-row`}
              >
                <div className="relative w-full sm:w-44 lg:w-48 h-44 sm:h-auto bg-[#FFF1DF] overflow-hidden shrink-0">
                  {ev.image_url ? (
                    <Image
                      src={ev.image_url}
                      alt={ev.title}
                      fill
                      unoptimized
                      className="object-cover group-hover:scale-[1.04] transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#FFF1DF] to-[#DBEAFE] text-[#173C91]/60">
                      <Calendar className="w-8 h-8" />
                    </div>
                  )}
                  <span className="absolute top-3 left-3 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#FFFCF7]/95 text-[#173C91]">
                    {ev.category}
                  </span>
                </div>

                <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <h3 className="text-base font-bold text-[#101B3C] group-hover:text-[#173C91] transition-colors line-clamp-2">
                      {ev.title}
                    </h3>
                    <p
                      suppressHydrationWarning
                      className="text-xs font-medium text-[#4C5673]"
                    >
                      {schedule.dateStr} • {schedule.timeStr}
                    </p>
                    <p className="text-xs text-[#4C5673] truncate">
                      {getVenueLabel(ev)}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[#173C91]/8 flex items-center justify-between text-xs font-semibold">
                    <span className="text-[#737B45]">
                      {counts ? `${counts.registered_count} joined` : "Open to join"}
                    </span>
                    <span className="text-[#173C91] inline-flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                      <span>Explore</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="p-6 rounded-2xl bg-[#FFF1DF]/50 border border-dashed border-[#173C91]/20 text-center space-y-2">
          <p className="text-xs font-bold text-[#101B3C]">
            No additional upcoming events published right now
          </p>
          <p className="text-xs text-[#4C5673]">
            Use AI Event Extractor above to import a public event URL or check
            back soon.
          </p>
        </div>
      )}
    </section>
  );
}
