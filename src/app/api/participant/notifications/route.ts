import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  getMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/tracker";

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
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

    const rawLimit = Number(request.nextUrl.searchParams.get("limit") ?? "20");
    const limit =
      Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 50) : 20;

    const result = await getMyNotifications(limit);
    if (result.error?.code === "MIGRATION_PENDING") {
      return NextResponse.json({
        notifications: [],
        unreadCount: 0,
        migrationPending: true,
      });
    }

    if (result.error || !result.data) {
      return NextResponse.json(
        { error: result.error?.message || "Failed to load notifications." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      notifications: result.data.notifications,
      unreadCount: result.data.unreadCount,
      migrationPending: false,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error loading notifications.",
      },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const supabase = await createClient();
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

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload." },
        { status: 400 }
      );
    }

    const record = body as Record<string, unknown>;

    if (record.markAll === true) {
      const result = await markAllNotificationsRead();
      if (result.error) {
        return NextResponse.json(
          { error: result.error.message },
          { status: 500 }
        );
      }
      return NextResponse.json({ ok: true, unreadCount: 0 });
    }

    if (typeof record.notificationId !== "string" || !record.notificationId.trim()) {
      return NextResponse.json(
        { error: "Provide notificationId or markAll: true." },
        { status: 400 }
      );
    }

    const result = await markNotificationRead(record.notificationId);
    if (result.error) {
      const status =
        result.error.code === "INVALID_ID"
          ? 400
          : result.error.code === "NOT_FOUND"
            ? 404
            : 500;
      return NextResponse.json({ error: result.error.message }, { status });
    }

    return NextResponse.json({
      ok: true,
      notification: result.data,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error updating notification.",
      },
      { status: 500 }
    );
  }
}
