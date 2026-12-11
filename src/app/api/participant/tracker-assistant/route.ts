import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { hasValidParticipantProfileRole } from "@/lib/registrations/validation";
import { checkExtractionRateLimit } from "@/lib/event-import/rate-limit";
import {
  answerTrackedEventQuestion,
  getTrackedEventContextForAssistant,
  validateAssistantRequest,
} from "@/lib/tracker";

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "You must be signed in to use Event Tracker AI." },
        { status: 401 }
      );
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("roles")
      .eq("id", user.id)
      .maybeSingle();

    const roles: string[] = Array.isArray(profile?.roles) ? profile.roles : [];
    if (profileError || !hasValidParticipantProfileRole(roles)) {
      return NextResponse.json(
        { error: "Permission denied. Valid participant profile required." },
        { status: 403 }
      );
    }

    const limitResult = checkExtractionRateLimit(`assistant:${user.id}`);
    if (!limitResult.allowed) {
      return NextResponse.json(
        {
          error: `Too many assistant questions. Please wait ${limitResult.retryAfterSeconds ?? 30} seconds before asking again.`,
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(limitResult.retryAfterSeconds ?? 30),
          },
        }
      );
    }

    const body = await request.json().catch(() => null);
    const validated = validateAssistantRequest(body);
    if (!validated.valid || !validated.eventId || !validated.intent) {
      return NextResponse.json(
        { error: validated.error || "Invalid assistant request." },
        { status: 400 }
      );
    }

    const ctxResult = await getTrackedEventContextForAssistant(validated.eventId);
    if (ctxResult.error || !ctxResult.data) {
      const status =
        ctxResult.error?.code === "UNAUTHORIZED"
          ? 401
          : ctxResult.error?.code === "FORBIDDEN"
            ? 403
            : ctxResult.error?.code === "NOT_FOUND"
              ? 404
              : 400;
      return NextResponse.json(
        { error: ctxResult.error?.message || "Unable to load event details." },
        { status }
      );
    }

    const reply = await answerTrackedEventQuestion({
      context: ctxResult.data,
      intent: validated.intent,
      question: validated.question,
    });

    return NextResponse.json(reply);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error generating event insight.",
      },
      { status: 500 }
    );
  }
}
