import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ASSISTANT_QUESTION_MAX_LENGTH,
  TRACKER_NOTE_MAX_LENGTH,
  isMissingTrackerSchemaError,
  mapTrackerDatabaseError,
  sanitizePersonalNote,
  validateAssistantRequest,
  validateTrackerEventId,
} from "../src/lib/tracker/validation";
import {
  answerTrackedEventQuestion,
  buildDeterministicGroundedReply,
} from "../src/lib/tracker/assistant";
import type { GroundedEventAssistantContext } from "../src/lib/tracker/operations";

const VALID_EVENT_ID = "11111111-2222-4333-8444-555555555555";
const VALID_ORG_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

function makeSampleContext(
  overrides: Partial<GroundedEventAssistantContext> = {}
): GroundedEventAssistantContext {
  return {
    event: {
      id: VALID_EVENT_ID,
      title: "Cloud Native & Rust Workshop",
      description: "Hands-on systems programming workshop for community builders.",
      category: "Engineering",
      event_type: "hybrid",
      start_at: "2026-12-20T14:00:00.000Z",
      end_at: "2026-12-20T17:00:00.000Z",
      registration_deadline_at: "2026-12-18T23:59:00.000Z",
      location: "Bengaluru Tech Hub, Hall B",
      online_meeting_url: null,
      registration_type: "internal",
      registration_url: null,
      capacity: 40,
      status: "published",
      organizer_id: VALID_ORG_ID,
      image_path: null,
      image_url: null,
      created_at: "2026-12-01T10:00:00.000Z",
      updated_at: "2026-12-05T10:00:00.000Z",
      published_at: "2026-12-02T10:00:00.000Z",
      organizer: { id: VALID_ORG_ID, full_name: "Ananya Rao" },
    },
    registrationStatus: "registered",
    personalNote: "Bring laptop with Docker installed",
    counts: {
      event_id: VALID_EVENT_ID,
      registered_count: 28,
      waitlisted_count: 2,
    },
    recentChanges: [],
    announcements: [],
    ...overrides,
  };
}

describe("Phase 14 — Tracker validation", () => {
  it("validates UUIDs strictly", () => {
    assert.equal(validateTrackerEventId(`  ${VALID_EVENT_ID}  `), VALID_EVENT_ID);
    assert.equal(validateTrackerEventId("not-a-uuid"), null);
    assert.equal(validateTrackerEventId("' OR 1=1 --"), null);
    assert.equal(validateTrackerEventId(12345), null);
  });

  it("sanitizes personal reminder notes and enforces max length", () => {
    assert.deepEqual(sanitizePersonalNote(null), { valid: true, value: null });
    assert.deepEqual(sanitizePersonalNote("   "), { valid: true, value: null });
    assert.deepEqual(sanitizePersonalNote("  Arrive\u0000 early  "), {
      valid: true,
      value: "Arrive early",
    });

    const tooLong = "x".repeat(TRACKER_NOTE_MAX_LENGTH + 1);
    const overRes = sanitizePersonalNote(tooLong);
    assert.equal(overRes.valid, false);
    assert.equal(sanitizePersonalNote({ bad: true }).valid, false);
  });

  it("validates assistant request payloads", () => {
    const presetRes = validateAssistantRequest({
      eventId: VALID_EVENT_ID,
      intent: "schedule_deadlines",
    });
    assert.equal(presetRes.valid, true);
    assert.equal(presetRes.intent, "schedule_deadlines");

    const emptyCustom = validateAssistantRequest({
      eventId: VALID_EVENT_ID,
      intent: "custom",
      question: "   ",
    });
    assert.equal(emptyCustom.valid, false);

    const invalidEvent = validateAssistantRequest({
      eventId: "bad-id",
      intent: "summary",
    });
    assert.equal(invalidEvent.valid, false);

    const longQ = validateAssistantRequest({
      eventId: VALID_EVENT_ID,
      intent: "custom",
      question: "q".repeat(ASSISTANT_QUESTION_MAX_LENGTH + 1),
    });
    assert.equal(longQ.valid, false);

    const unknownIntentEmptyQ = validateAssistantRequest({
      eventId: VALID_EVENT_ID,
      intent: "hallucinate",
      question: "",
    });
    assert.equal(unknownIntentEmptyQ.valid, false);
  });

  it("distinguishes missing schema errors from RLS and permission errors", () => {
    assert.equal(
      isMissingTrackerSchemaError(
        "42501",
        "permission denied for table tracked_events"
      ),
      false
    );
    assert.equal(
      isMissingTrackerSchemaError(
        "42501",
        'new row violates row-level security policy for table "tracked_events"'
      ),
      false
    );
    assert.equal(
      isMissingTrackerSchemaError(
        "PGRST205",
        "Could not find the table 'public.tracked_events' in the schema cache"
      ),
      true
    );
    assert.equal(
      isMissingTrackerSchemaError("42P01", 'relation "tracked_events" does not exist'),
      true
    );

    const rlsMapped = mapTrackerDatabaseError(
      {
        code: "42501",
        message: "permission denied for table tracked_events",
      },
      "Failed to track event."
    );
    assert.equal(rlsMapped.code, "PERMISSION_DENIED");
    assert.match(rlsMapped.message, /42501/);

    const missingMapped = mapTrackerDatabaseError(
      {
        code: "PGRST205",
        message: "Could not find the table 'public.tracked_events' in the schema cache",
      },
      "Failed to track event."
    );
    assert.equal(missingMapped.code, "MIGRATION_PENDING");
    assert.match(missingMapped.message, /PGRST205/);
  });
});

describe("Phase 14 — Grounded AI Event Assistant", () => {
  it("builds deterministic grounded summary strictly from DB context", () => {
    const ctx = makeSampleContext();
    const reply = buildDeterministicGroundedReply(ctx, "summary");

    assert.equal(reply.mode, "deterministic_grounded");
    assert.equal(reply.event_id, VALID_EVENT_ID);
    assert.match(reply.answer, /Cloud Native & Rust Workshop/);
    assert.match(reply.answer, /Ananya Rao/);
    assert.match(reply.answer, /Bengaluru Tech Hub, Hall B/);
    assert.ok(reply.highlights.length >= 3);
  });

  it("reports schedule, deadlines, and real capacity counts accurately", () => {
    const ctx = makeSampleContext();
    const reply = buildDeterministicGroundedReply(ctx, "schedule_deadlines");

    assert.match(reply.answer, /Seat limit is 40 \(28 confirmed, 2 waitlisted\)/);
    assert.match(reply.answer, /Explicit registration deadline/);
  });

  it("never invents deadline or updates when database values are empty/null", () => {
    const base = makeSampleContext();
    const sparseCtx = makeSampleContext({
      event: {
        ...base.event,
        registration_deadline_at: null,
        description: "",
      },
      recentChanges: [],
      announcements: [],
    });

    const deadlineReply = buildDeterministicGroundedReply(
      sparseCtx,
      "schedule_deadlines"
    );
    assert.match(
      deadlineReply.answer,
      /No separate registration cutoff timestamp is listed/
    );

    const updatesReply = buildDeterministicGroundedReply(
      sparseCtx,
      "recent_updates"
    );
    assert.match(
      updatesReply.answer,
      /No recorded updates, schedule edits, or organizer announcements/
    );
  });

  it("surfaces recorded changes, announcements, and cancellation alerts", () => {
    const base = makeSampleContext();
    const updatedCtx = makeSampleContext({
      event: { ...base.event, status: "cancelled" },
      recentChanges: [
        {
          id: "chg-1",
          event_id: VALID_EVENT_ID,
          changed_fields: ["status"],
          change_summary: "Event status changed from published to cancelled.",
          previous_values: { status: "published" },
          new_values: { status: "cancelled" },
          created_at: "2026-12-10T09:00:00.000Z",
        },
      ],
      announcements: [
        {
          id: "ann-1",
          event_id: VALID_EVENT_ID,
          organizer_id: VALID_ORG_ID,
          title: "Rescheduling Notice",
          message: "We will share new January dates soon.",
          created_at: "2026-12-10T09:05:00.000Z",
          updated_at: "2026-12-10T09:05:00.000Z",
        },
      ],
    });

    const reply = buildDeterministicGroundedReply(updatedCtx, "recent_updates");
    assert.match(reply.answer, /Event status changed from published to cancelled/);
    assert.match(reply.answer, /Rescheduling Notice/);
    assert.ok(
      reply.highlights.some((h) => h.includes("cancelled by the organizer"))
    );
  });

  it("falls back safely when Gemini API key is absent", async () => {
    const prevGemini = process.env.GEMINI_API_KEY;
    const prevGoogle = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;

    try {
      const reply = await answerTrackedEventQuestion({
        context: makeSampleContext(),
        intent: "custom",
        question: "What is the venue?",
      });
      assert.equal(reply.mode, "deterministic_grounded");
      assert.equal(reply.ai_provider, null);
      assert.match(reply.answer, /Bengaluru Tech Hub, Hall B/);
    } finally {
      if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
      if (prevGoogle !== undefined) {
        process.env.GOOGLE_GENERATIVE_AI_API_KEY = prevGoogle;
      }
    }
  });
});
