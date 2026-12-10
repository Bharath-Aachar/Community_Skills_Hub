"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import {
  Calendar,
  Clock,
  ExternalLink,
  Globe,
  Laptop,
  MapPin,
  Search,
  Sparkles,
  Ticket,
  Users,
  Video,
  X,
} from "lucide-react";
import type { EventType, EventWithOrganizer } from "@/types/event";

type FormatFilter = "all" | EventType;
type TimingFilter = "all" | "upcoming" | "past";
type EventTimingState = "upcoming" | "ongoing" | "past";

interface ParticipantEventsCatalogProps {
  events: EventWithOrganizer[];
}

const EVENT_TYPE_META: Record<
  EventType,
  { label: string; icon: typeof Globe }
> = {
  online: { label: "Online", icon: Laptop },
  offline: { label: "In-Person", icon: MapPin },
  hybrid: { label: "Hybrid", icon: Globe },
};

const TIMING_BADGE_STYLES: Record<
  EventTimingState,
  { label: string; className: string; dotClassName?: string }
> = {
  upcoming: {
    label: "Upcoming",
    className:
      "bg-emerald-50/95 text-emerald-700 border border-emerald-200 shadow-xs",
    dotClassName: "bg-emerald-500",
  },
  ongoing: {
    label: "Live Now",
    className:
      "bg-purple-50/95 text-[#7543DF] border border-purple-200 shadow-xs",
    dotClassName: "bg-[#7543DF] animate-pulse",
  },
  past: {
    label: "Past",
    className: "bg-gray-100/95 text-[#64607D] border border-gray-200 shadow-xs",
  },
};

function formatEventDateRange(startAt: string, endAt: string): string {
  try {
    const start = new Date(startAt);
    const end = new Date(endAt);
    const dateFormatter = new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    const timeFormatter = new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      minute: "2-digit",
    });

    if (start.toDateString() === end.toDateString()) {
      return `${dateFormatter.format(start)} • ${timeFormatter.format(start)} – ${timeFormatter.format(end)}`;
    }
    return `${dateFormatter.format(start)} – ${dateFormatter.format(end)}`;
  } catch {
    return startAt;
  }
}

function getSafeHttpUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function getEventTimingState(
  startAt: string,
  endAt: string,
  nowMs: number
): EventTimingState {
  const startMs = Date.parse(startAt);
  const endMs = Date.parse(endAt);
  if (!Number.isNaN(endMs) && endMs < nowMs) {
    return "past";
  }
  if (!Number.isNaN(startMs) && startMs <= nowMs) {
    return "ongoing";
  }
  return "upcoming";
}

function EventTimingBadge({ timing }: { timing: EventTimingState }) {
  const meta = TIMING_BADGE_STYLES[timing];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold backdrop-blur-xs ${meta.className}`}
    >
      {meta.dotClassName && (
        <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClassName}`} />
      )}
      <span>{meta.label}</span>
    </span>
  );
}

function ParticipantEventCard({
  event,
  nowMs,
}: {
  event: EventWithOrganizer;
  nowMs: number;
}) {
  const externalRegUrl =
    event.registration_type === "external"
      ? getSafeHttpUrl(event.registration_url)
      : null;
  const safeMeetingUrl =
    event.event_type !== "offline"
      ? getSafeHttpUrl(event.online_meeting_url)
      : null;
  const timing = getEventTimingState(event.start_at, event.end_at, nowMs);
  const formatMeta = EVENT_TYPE_META[event.event_type];
  const FormatIcon = formatMeta.icon;

  return (
    <article className="group bg-white rounded-3xl border border-purple-100/90 shadow-sm hover:shadow-xl hover:shadow-purple-950/5 hover:border-[#7543DF]/40 transition-all duration-200 overflow-hidden flex flex-col justify-between">
      <div>
        {/* Event Poster Banner */}
        <div className="relative aspect-video w-full bg-[#F4F0FF] overflow-hidden border-b border-purple-50">
          {event.image_url ? (
            <Image
              src={event.image_url}
              alt={event.title}
              fill
              unoptimized
              sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
              className="object-cover transition-transform duration-300 group-hover:scale-105"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[#F4F0FF] via-[#FAF8FE] to-purple-100/60 flex flex-col items-center justify-center p-4 text-center">
              <div className="w-11 h-11 rounded-2xl bg-white shadow-xs text-[#7543DF] flex items-center justify-center mb-2">
                <Calendar className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-semibold text-[#64607D]">
                Community Event
              </span>
            </div>
          )}

          {/* Overlaid Category & Timing Badges */}
          <div className="absolute top-3 left-3 z-10">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/95 backdrop-blur-xs text-[#7543DF] border border-purple-100 shadow-xs">
              {event.category}
            </span>
          </div>
          <div className="absolute top-3 right-3 z-10">
            <EventTimingBadge timing={timing} />
          </div>
        </div>

        {/* Event Body */}
        <div className="p-6">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#FAF8FE] text-[#4E4A67] border border-purple-100">
              <FormatIcon className="w-3 h-3 text-[#7543DF]" />
              <span>{formatMeta.label}</span>
            </span>
            {event.capacity && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#FAF8FE] text-[#64607D] border border-purple-100">
                <Users className="w-3 h-3 text-[#7543DF]" />
                <span>{event.capacity} seats</span>
              </span>
            )}
          </div>

          <h3 className="text-lg font-bold text-[#242136] group-hover:text-[#7543DF] transition-colors line-clamp-2 leading-snug">
            {event.title}
          </h3>

          {event.description && (
            <p className="mt-2 text-sm text-[#64607D] line-clamp-3 leading-relaxed">
              {event.description}
            </p>
          )}

          <div className="mt-4 pt-3 border-t border-purple-50 space-y-2 text-xs text-[#4E4A67]">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#7543DF] shrink-0" />
              <span suppressHydrationWarning>
                {formatEventDateRange(event.start_at, event.end_at)}
              </span>
            </div>

            {event.location && (
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#7543DF] shrink-0" />
                <span className="truncate">{event.location}</span>
              </div>
            )}

            {safeMeetingUrl && (
              <div className="flex items-center gap-2">
                <Video className="w-4 h-4 text-[#7543DF] shrink-0" />
                <a
                  href={safeMeetingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#7543DF] font-semibold hover:underline inline-flex items-center gap-1 truncate"
                >
                  <span>Online Session Link</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              </div>
            )}

            {event.organizer?.full_name && (
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#7543DF] shrink-0" />
                <span className="truncate">
                  Hosted by {event.organizer.full_name}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Card Footer */}
      <div className="px-6 py-4 bg-[#FAF8FE] border-t border-purple-50 flex items-center justify-between gap-3">
        {event.registration_type === "external" ? (
          externalRegUrl ? (
            <a
              href={externalRegUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#7543DF] hover:bg-[#6332C9] rounded-xl shadow-xs transition-colors"
            >
              <span>Register Externally</span>
              <ExternalLink className="w-4 h-4" />
            </a>
          ) : (
            <div className="w-full py-2 px-3 rounded-xl text-xs text-center font-medium bg-white text-[#64607D] border border-purple-100">
              External registration link pending
            </div>
          )
        ) : (
          <div className="w-full flex items-center justify-between text-xs font-medium text-[#64607D]">
            <span className="inline-flex items-center gap-1.5 text-[#7543DF] font-semibold">
              <Ticket className="w-3.5 h-3.5" />
              <span>Community RSVP</span>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-[#F4F0FF] text-[#7543DF] font-semibold">
              {event.capacity ? `${event.capacity} max` : "Open"}
            </span>
          </div>
        )}
      </div>
    </article>
  );
}

/**
 * Interactive participant catalog displaying all published community events
 * as responsive cards with keyword search, format, timing, and category filters.
 */
export default function ParticipantEventsCatalog({
  events,
}: ParticipantEventsCatalogProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [formatFilter, setFormatFilter] = useState<FormatFilter>("all");
  const [timingFilter, setTimingFilter] = useState<TimingFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [nowMs] = useState<number>(() => Date.now());

  const categories = useMemo(() => {
    return Array.from(
      new Set(events.map((e) => e.category.trim()).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b));
  }, [events]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return events.filter((event) => {
      if (formatFilter !== "all" && event.event_type !== formatFilter) {
        return false;
      }

      if (categoryFilter !== "all" && event.category !== categoryFilter) {
        return false;
      }

      if (timingFilter !== "all") {
        const timing = getEventTimingState(
          event.start_at,
          event.end_at,
          nowMs
        );
        if (timingFilter === "upcoming" && timing === "past") {
          return false;
        }
        if (timingFilter === "past" && timing !== "past") {
          return false;
        }
      }

      if (q) {
        const haystack = [
          event.title,
          event.description,
          event.category,
          event.location,
          event.organizer?.full_name,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();

        if (!haystack.includes(q)) {
          return false;
        }
      }

      return true;
    });
  }, [events, searchQuery, formatFilter, timingFilter, categoryFilter, nowMs]);

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    formatFilter !== "all" ||
    timingFilter !== "all" ||
    categoryFilter !== "all";

  const clearFilters = () => {
    setSearchQuery("");
    setFormatFilter("all");
    setTimingFilter("all");
    setCategoryFilter("all");
  };

  return (
    <section aria-labelledby="published-events-heading" className="space-y-6">
      {/* Section Heading & Count */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h2
              id="published-events-heading"
              className="text-xl sm:text-2xl font-bold text-[#242136]"
            >
              Organized Events
            </h2>
            <span className="px-3 py-1 rounded-full text-xs font-semibold bg-[#F4F0FF] text-[#7543DF] border border-purple-100">
              {hasActiveFilters
                ? `${filteredEvents.length} of ${events.length}`
                : `${events.length} ${events.length === 1 ? "Event" : "Events"}`}
            </span>
          </div>
          <p className="text-sm text-[#64607D] mt-0.5">
            Browse all published workshops, hackathons, and community sessions.
          </p>
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={clearFilters}
            className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold text-[#7543DF] bg-[#F4F0FF] hover:bg-purple-100 border border-purple-100 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Clear Filters</span>
          </button>
        )}
      </div>

      {/* Search & Filter Toolbar */}
      {events.length > 0 && (
        <div className="bg-white rounded-2xl border border-purple-100/90 p-4 shadow-xs space-y-3">
          <div className="flex flex-col md:flex-row md:items-center gap-3">
            {/* Search Input */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#64607D] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by title, category, location, or organizer..."
                aria-label="Search organized events"
                className="w-full pl-10 pr-9 py-2.5 text-sm rounded-xl bg-[#FAF8FE] border border-purple-100 text-[#242136] placeholder-[#64607D]/70 focus:outline-none focus:ring-2 focus:ring-[#7543DF] focus:bg-white transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search query"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#64607D] hover:text-[#242136] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Category Filter */}
            {categories.length > 0 && (
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by category"
                className="px-3.5 py-2.5 text-sm font-medium rounded-xl bg-[#FAF8FE] border border-purple-100 text-[#242136] focus:outline-none focus:ring-2 focus:ring-[#7543DF] cursor-pointer"
              >
                <option value="all">All Categories</option>
                {categories.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Format & Timing Pills */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            {/* Format Pills */}
            <div
              className="flex items-center gap-2 overflow-x-auto pb-0.5"
              role="group"
              aria-label="Filter by event format"
            >
              {(
                [
                  { value: "all", label: "All Formats" },
                  { value: "online", label: "Online" },
                  { value: "offline", label: "In-Person" },
                  { value: "hybrid", label: "Hybrid" },
                ] as const
              ).map((option) => {
                const isActive = formatFilter === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setFormatFilter(option.value)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                      isActive
                        ? "bg-[#302063] text-white shadow-xs"
                        : "bg-[#FAF8FE] text-[#64607D] border border-purple-100 hover:border-purple-300 hover:text-[#242136]"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>

            {/* Timing Pills */}
            <div
              className="flex items-center gap-2 overflow-x-auto pb-0.5"
              role="group"
              aria-label="Filter by event timing"
            >
              {(
                [
                  { value: "all", label: "All Dates" },
                  { value: "upcoming", label: "Upcoming" },
                  { value: "past", label: "Past" },
                ] as const
              ).map((option) => {
                const isActive = timingFilter === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setTimingFilter(option.value)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                      isActive
                        ? "bg-[#7543DF] text-white shadow-xs"
                        : "bg-[#FAF8FE] text-[#64607D] border border-purple-100 hover:border-purple-300 hover:text-[#242136]"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Cards Grid or Empty States */}
      {events.length === 0 ? (
        <div className="bg-white rounded-3xl border border-purple-100 p-12 text-center shadow-xs">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-[#F4F0FF] text-[#7543DF] flex items-center justify-center mb-4">
            <Sparkles className="w-7 h-7" />
          </div>
          <h3 className="text-lg font-bold text-[#242136]">
            No published events yet
          </h3>
          <p className="mt-1.5 text-sm text-[#64607D] max-w-md mx-auto">
            Organizers haven&apos;t published any workshops or hackathons yet.
            Check back soon for new community opportunities!
          </p>
        </div>
      ) : filteredEvents.length === 0 ? (
        <div className="bg-white rounded-3xl border border-purple-100 p-10 text-center shadow-xs">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-[#F4F0FF] text-[#7543DF] flex items-center justify-center mb-3">
            <Search className="w-5 h-5" />
          </div>
          <h3 className="text-base font-bold text-[#242136]">
            No matching events found
          </h3>
          <p className="mt-1 text-xs sm:text-sm text-[#64607D]">
            Try adjusting your search query or selected filters to see more
            events.
          </p>
          <div className="mt-4">
            <button
              type="button"
              onClick={clearFilters}
              className="px-4 py-2 rounded-full text-xs font-semibold text-[#7543DF] bg-[#F4F0FF] hover:bg-purple-100 transition-colors cursor-pointer"
            >
              Clear Filters
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredEvents.map((event) => (
            <ParticipantEventCard
              key={event.id}
              event={event}
              nowMs={nowMs}
            />
          ))}
        </div>
      )}
    </section>
  );
}
