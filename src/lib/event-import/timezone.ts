/**
 * Timezone-preserving conversion helpers between ISO-8601 UTC timestamps
 * and `<input type="datetime-local">` values (`YYYY-MM-DDTHH:mm`).
 */

function isValidIanaTimeZone(timeZone: string | null | undefined): timeZone is string {
  if (!timeZone || typeof timeZone !== "string" || !timeZone.trim()) {
    return false;
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timeZone.trim() });
    return true;
  } catch {
    return false;
  }
}

function parseFixedUtcOffsetMinutes(tz: string | null | undefined): number | null {
  if (!tz) return null;
  const trimmed = tz.trim().toUpperCase();
  if (trimmed === "UTC" || trimmed === "GMT" || trimmed === "Z") return 0;
  const match = trimmed.match(/^(?:UTC|GMT)\s*([+-])(\d{1,2})(?::?(\d{2}))?$/);
  if (!match) return null;
  const sign = match[1] === "-" ? -1 : 1;
  const hours = Number.parseInt(match[2], 10);
  const mins = Number.parseInt(match[3] || "0", 10);
  if (hours > 14 || mins > 59) return null;
  return sign * (hours * 60 + mins);
}

function getDatePartsInTimeZone(
  date: Date,
  timeZone: string
): { year: number; month: number; day: number; hour: number; minute: number } {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

  const parts = formatter.formatToParts(date);
  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      map[part.type] = Number.parseInt(part.value, 10);
    }
  }

  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour === 24 ? 0 : map.hour,
    minute: map.minute,
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * Formats an ISO timestamp as `YYYY-MM-DDTHH:mm` in the specified event timezone
 * (falling back to fixed UTC offset or browser local timezone).
 */
export function isoToDateTimeInTimeZone(
  iso: string | null | undefined,
  timeZone?: string | null
): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";

  if (isValidIanaTimeZone(timeZone)) {
    const p = getDatePartsInTimeZone(date, timeZone.trim());
    return `${p.year}-${pad2(p.month)}-${pad2(p.day)}T${pad2(p.hour)}:${pad2(p.minute)}`;
  }

  const fixedOffsetMins = parseFixedUtcOffsetMinutes(timeZone);
  if (fixedOffsetMins !== null) {
    const shifted = new Date(date.getTime() + fixedOffsetMins * 60_000);
    return shifted.toISOString().slice(0, 16);
  }

  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

/**
 * Converts a `YYYY-MM-DDTHH:mm` wall-clock value + event timezone back into a
 * canonical UTC ISO-8601 timestamp without silently shifting timezones.
 */
export function dateTimeInTimeZoneToIso(
  localDateTime: string,
  timeZone?: string | null
): string {
  if (!localDateTime || typeof localDateTime !== "string") return "";
  const match = localDateTime
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!match) {
    const fallback = new Date(localDateTime);
    return Number.isNaN(fallback.getTime()) ? "" : fallback.toISOString();
  }

  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const hour = Number.parseInt(match[4], 10);
  const minute = Number.parseInt(match[5], 10);
  const wallUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);

  if (isValidIanaTimeZone(timeZone)) {
    const cleanTz = timeZone.trim();
    const parts0 = getDatePartsInTimeZone(new Date(wallUtcMs), cleanTz);
    const fmt0 = Date.UTC(
      parts0.year,
      parts0.month - 1,
      parts0.day,
      parts0.hour,
      parts0.minute,
      0,
      0
    );
    const approxUtc = wallUtcMs - (fmt0 - wallUtcMs);

    // Second pass corrects across DST boundaries
    const parts1 = getDatePartsInTimeZone(new Date(approxUtc), cleanTz);
    const fmt1 = Date.UTC(
      parts1.year,
      parts1.month - 1,
      parts1.day,
      parts1.hour,
      parts1.minute,
      0,
      0
    );
    const finalUtc = approxUtc - (fmt1 - wallUtcMs);
    return new Date(finalUtc).toISOString();
  }

  const fixedOffsetMins = parseFixedUtcOffsetMinutes(timeZone);
  if (fixedOffsetMins !== null) {
    return new Date(wallUtcMs - fixedOffsetMins * 60_000).toISOString();
  }

  const localDate = new Date(localDateTime);
  return Number.isNaN(localDate.getTime()) ? "" : localDate.toISOString();
}
