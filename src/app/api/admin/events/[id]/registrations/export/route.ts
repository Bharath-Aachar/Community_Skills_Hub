import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  buildRegistrationsCsv,
  buildRosterCsvFilename,
  getAllEventRegistrations,
  isValidRegistrationStatus,
  isValidUuid,
} from "@/lib/registrations";
import type { RegistrationStatus } from "@/types/registration";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;

  if (!isValidUuid(id)) {
    return NextResponse.json(
      { error: "Invalid event ID format." },
      { status: 400 }
    );
  }

  const rawStatus = request.nextUrl.searchParams.get("status");
  let statusFilter: RegistrationStatus | undefined;
  if (rawStatus && rawStatus !== "all") {
    if (!isValidRegistrationStatus(rawStatus)) {
      return NextResponse.json(
        { error: "Invalid registration status filter." },
        { status: 400 }
      );
    }
    statusFilter = rawStatus;
  }

  try {
    const supabase = await createClient();

    // 1. Verify authenticated user
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    // 2. Verify organizer/admin role server-side
    const { data: profile } = await supabase
      .from("profiles")
      .select("roles")
      .eq("id", user.id)
      .maybeSingle();

    const roles: string[] = Array.isArray(profile?.roles) ? profile.roles : [];
    const isAdmin = roles.includes("admin");
    const isOrganizerOrAdmin = isAdmin || roles.includes("organizer");

    if (!isOrganizerOrAdmin) {
      return NextResponse.json(
        { error: "Forbidden: organizer or admin role required." },
        { status: 403 }
      );
    }

    // 3. Verify event existence and ownership
    const cleanId = id.trim();
    const { data: eventRow, error: eventError } = await supabase
      .from("events")
      .select("id, title, organizer_id")
      .eq("id", cleanId)
      .maybeSingle();

    if (eventError) {
      return NextResponse.json(
        { error: "Failed to load event metadata." },
        { status: 500 }
      );
    }

    if (!eventRow) {
      return NextResponse.json(
        { error: "Event not found or access denied." },
        { status: 404 }
      );
    }

    if (eventRow.organizer_id !== user.id && !isAdmin) {
      return NextResponse.json(
        { error: "Forbidden: you can only export registrations for your own events." },
        { status: 403 }
      );
    }

    // 4. Fetch all matching registrations using getAllEventRegistrations -> getEventRegistrations()
    const rosterResult = await getAllEventRegistrations(cleanId, statusFilter);
    if (rosterResult.error || !rosterResult.data) {
      const statusCode =
        rosterResult.error?.code === "UNAUTHORIZED"
          ? 401
          : rosterResult.error?.code === "FORBIDDEN"
          ? 403
          : rosterResult.error?.code === "NOT_FOUND_OR_FORBIDDEN"
          ? 404
          : 500;
      return NextResponse.json(
        { error: rosterResult.error?.message || "Failed to export registrations." },
        { status: statusCode }
      );
    }

    const csvContent = buildRegistrationsCsv(rosterResult.data);
    const filename = buildRosterCsvFilename(eventRow.title, statusFilter);

    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "An unexpected error occurred while exporting CSV." },
      { status: 500 }
    );
  }
}
