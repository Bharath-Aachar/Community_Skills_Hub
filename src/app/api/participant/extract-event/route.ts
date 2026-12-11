import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { hasValidParticipantProfileRole } from "@/lib/registrations/validation";
import {
  buildStructuredEventDraft,
  canonicalizeEventUrl,
  checkDuplicateEventSubmission,
  checkExtractionRateLimit,
  detectSourcePlatform,
  extractStructuredDataFromHtml,
  safeFetchPublicEventHtml,
} from "@/lib/event-import";

export async function POST(request: NextRequest) {
  try {
    // 1. Authenticate caller server-side
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "You must be signed in to extract event details." },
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
        { error: "Permission denied. Valid community profile required." },
        { status: 403 }
      );
    }

    // 2. Enforce per-user extraction rate limit
    const limitResult = checkExtractionRateLimit(user.id);
    if (!limitResult.allowed) {
      return NextResponse.json(
        {
          error: `Too many extraction requests. Please wait ${limitResult.retryAfterSeconds ?? 30} seconds before retrying.`,
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(limitResult.retryAfterSeconds ?? 30),
          },
        }
      );
    }

    // 3. Parse request payload
    const body = await request.json().catch(() => null);
    const rawUrl = typeof body?.url === "string" ? body.url.trim() : "";
    if (!rawUrl) {
      return NextResponse.json(
        { error: "Please provide a valid HTTP or HTTPS event URL." },
        { status: 400 }
      );
    }

    // 4. SSRF-safe public fetch & redirect verification
    const fetchResult = await safeFetchPublicEventHtml(rawUrl);

    if (fetchResult.status === "invalid") {
      return NextResponse.json({ error: fetchResult.reason }, { status: 400 });
    }

    if (fetchResult.status === "restricted") {
      const platform = detectSourcePlatform(fetchResult.finalUrl);
      const restrictedDraft = await buildStructuredEventDraft({
        structured: null,
        sourceUrl: fetchResult.finalUrl,
        canonicalSourceUrl: fetchResult.canonicalFinalUrl,
        sourcePlatform: platform,
        httpStatus: fetchResult.httpStatus,
        restrictedWarning: fetchResult.reason,
      });
      const dupRes = await checkDuplicateEventSubmission({
        sourceUrl: fetchResult.finalUrl,
      });

      return NextResponse.json(
        {
          draft: restrictedDraft,
          duplicate: dupRes.data ?? null,
        },
        { status: 200 }
      );
    }

    if (fetchResult.status !== "ok") {
      // Allow graceful fallback so participants can still submit manually
      let fallbackCanonical = rawUrl;
      try {
        fallbackCanonical = canonicalizeEventUrl(rawUrl);
      } catch {
        // Already caught if invalid URL syntax
      }
      const platform = detectSourcePlatform(rawUrl);
      const manualDraft = await buildStructuredEventDraft({
        structured: null,
        sourceUrl: rawUrl,
        canonicalSourceUrl: fallbackCanonical,
        sourcePlatform: platform,
        httpStatus: fetchResult.httpStatus,
        restrictedWarning: fetchResult.reason,
      });
      const dupRes = await checkDuplicateEventSubmission({
        sourceUrl: rawUrl,
      });

      return NextResponse.json(
        {
          draft: manualDraft,
          duplicate: dupRes.data ?? null,
        },
        { status: 200 }
      );
    }

    // 5. Extract structured HTML metadata + run AI structured parser (with safe fallback)
    const structured = extractStructuredDataFromHtml(
      fetchResult.html,
      fetchResult.finalUrl
    );
    const sourcePlatform = detectSourcePlatform(fetchResult.finalUrl);
    const draft = await buildStructuredEventDraft({
      structured,
      sourceUrl: fetchResult.finalUrl,
      canonicalSourceUrl: fetchResult.canonicalFinalUrl,
      sourcePlatform,
      httpStatus: fetchResult.httpStatus,
    });

    // 6. Run duplicate check against events and active submissions
    const dupRes = await checkDuplicateEventSubmission({
      sourceUrl: draft.source_url,
      title: draft.title,
      startAt: draft.start_at,
      registrationUrl: draft.registration_url,
    });

    return NextResponse.json(
      {
        draft,
        duplicate: dupRes.data ?? null,
      },
      { status: 200 }
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to process event extraction request right now." },
      { status: 500 }
    );
  }
}
