export type TimingFilter = "all" | "upcoming" | "past";
export type EventTimingState = "upcoming" | "ongoing" | "past";

export const TIMING_BADGE_STYLES: Record<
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

/**
 * Computes whether an event is upcoming, ongoing, or past relative to `nowMs`.
 */
export function getEventTimingState(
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
