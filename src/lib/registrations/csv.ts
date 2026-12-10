import type { EventRegistrationWithParticipant } from "@/types/registration";

const FORMULA_TRIGGER_REGEX = /^[=+\-@\t\r]/;

/**
 * Escapes a single CSV cell per RFC 4180 and neutralizes spreadsheet formula injection.
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = FORMULA_TRIGGER_REGEX.test(raw) ? `'${raw}` : raw;

  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }

  return safe;
}

/**
 * Resolves the canonical timestamp to display/export for a registration's current status.
 */
export function getRegistrationDateIso(
  reg: Pick<
    EventRegistrationWithParticipant,
    "status" | "registered_at" | "waitlisted_at" | "cancelled_at" | "created_at"
  >
): string {
  if (reg.status === "waitlisted") {
    return reg.waitlisted_at || reg.created_at;
  }
  if (reg.status === "cancelled") {
    return reg.cancelled_at || reg.registered_at || reg.created_at;
  }
  return reg.registered_at || reg.created_at;
}

/**
 * Formats an event-specific ASCII-safe CSV filename.
 */
export function buildRosterCsvFilename(
  eventTitle: string,
  statusFilter?: string | null
): string {
  const slug = eventTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

  const safeSlug = slug || "event";
  const suffix =
    statusFilter && ["registered", "waitlisted", "cancelled"].includes(statusFilter)
      ? `-${statusFilter}`
      : "";
  const datePart = new Date().toISOString().slice(0, 10);

  return `attendees-${safeSlug}${suffix}-${datePart}.csv`;
}

/**
 * Generates an RFC 4180 compliant UTF-8 CSV (with BOM for Excel compatibility)
 * containing participant name, registration status, and registration date.
 */
export function buildRegistrationsCsv(
  registrations: EventRegistrationWithParticipant[]
): string {
  const header = ["Participant Name", "Registration Status", "Registration Date"]
    .map(escapeCsvCell)
    .join(",");

  const rows = registrations.map((reg) => {
    const name = reg.participant?.full_name || "Community Member";
    const status = reg.status;
    const dateIso = getRegistrationDateIso(reg);
    return [name, status, dateIso].map(escapeCsvCell).join(",");
  });

  // Prefix UTF-8 BOM so Excel detects UTF-8 encoding cleanly
  return `\uFEFF${[header, ...rows].join("\r\n")}`;
}
