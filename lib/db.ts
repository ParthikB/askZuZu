import { neon } from '@neondatabase/serverless';
import type { BrowserReason, FailureOutcome, ServerReason } from '@/lib/call-failures';

// null when DATABASE_URL is not configured — all logging calls are silently skipped.
// This keeps the app functional even without a database connection.
const sql = process.env.DATABASE_URL ? neon(process.env.DATABASE_URL) : null;

export type DeviceType = 'mobile' | 'desktop';

interface LogUsageParams {
  sessionToken: string;
  userAge: number;
  deviceType: DeviceType;
  childQuestion: string;
  zuzuResponse: string;
  wasRedirected: boolean;
  /** True when the owner marked this browser with ?me=on (excluded from analytics). */
  isInternal: boolean;
  /** True when the child tapped the suggested follow-up chip instead of typing. */
  fromChip: boolean;
  /** True when the child tapped one of the example questions on the empty Ask screen. */
  fromExample: boolean;
  /** The follow-up chips shown under this answer; saved one per line. */
  suggestedQuestions: string[];
}

/**
 * Inserts a usage log row and returns the new row's id (used to update
 * time_spent_seconds later). Returns null if the DB is not configured or
 * if the insert fails.
 */
export async function logUsage(params: LogUsageParams): Promise<number | null> {
  if (!sql) return null;
  try {
    const rows = await sql`
      INSERT INTO usage_logs
        (session_token, user_age, device_type, child_question, zuzu_response, was_redirected, is_internal,
         from_chip, from_example, suggested_question)
      VALUES
        (${params.sessionToken}, ${params.userAge}, ${params.deviceType},
         ${params.childQuestion}, ${params.zuzuResponse}, ${params.wasRedirected}, ${params.isInternal},
         ${params.fromChip}, ${params.fromExample}, ${params.suggestedQuestions.join('\n') || null})
      RETURNING id
    `;
    return (rows[0] as { id: number }).id;
  } catch (err) {
    console.error('DB logUsage error:', err);
    return null;
  }
}

interface FailedQuestion {
  sessionToken: string;
  userAge: number;
  deviceType: DeviceType;
  childQuestion: string;
  isInternal: boolean;
  /** True when the child had tapped "Try again" after an earlier failure. */
  afterTryAgain: boolean;
}

interface FailedCall {
  reason: ServerReason | BrowserReason;
  detail: string;
  durationMs: number;
  /** 1 for the first call, 2 for the automatic retry. */
  attempt: number;
  outcome: FailureOutcome;
}

/**
 * Inserts one failed_calls row per failed call for a question. agoMs is how
 * long ago it failed, for reports the browser had to hold back.
 */
export async function logFailedCalls(question: FailedQuestion, calls: FailedCall[], agoMs = 0): Promise<void> {
  if (!sql) return;
  try {
    for (const call of calls) {
      await sql`
        INSERT INTO failed_calls
          (timestamp, session_token, user_age, device_type, child_question, is_internal, after_try_again,
           attempt, reason, detail, duration_ms, outcome)
        VALUES
          (${new Date(Date.now() - agoMs).toISOString()}, ${question.sessionToken}, ${question.userAge},
           ${question.deviceType}, ${question.childQuestion}, ${question.isInternal}, ${question.afterTryAgain},
           ${call.attempt}, ${call.reason}, ${call.detail}, ${call.durationMs}, ${call.outcome})
      `;
    }
  } catch (err) {
    console.error('DB logFailedCalls error:', err);
  }
}

/**
 * Updates the time_spent_seconds field for an existing log row.
 * Called when the user clicks "Ask another question".
 */
export async function updateTimeSpent(logId: number, timeSpentSeconds: number): Promise<void> {
  if (!sql) return;
  try {
    await sql`
      UPDATE usage_logs
      SET time_spent_seconds = ${timeSpentSeconds}
      WHERE id = ${logId}
    `;
  } catch (err) {
    console.error('DB updateTimeSpent error:', err);
  }
}

export type FeedbackRating = 'up' | 'down';

/**
 * Records thumbs-up / thumbs-down feedback and optional reason tags
 * for a given log row. Tags are only present on thumbs-down.
 */
export async function updateFeedback(
  logId: number,
  rating: FeedbackRating,
  tags: string[]
): Promise<void> {
  if (!sql) return;
  try {
    await sql`
      UPDATE usage_logs
      SET feedback_rating = ${rating},
          feedback_tags   = ${tags}
      WHERE id = ${logId}
    `;
  } catch (err) {
    console.error('DB updateFeedback error:', err);
  }
}

/**
 * Inserts a parent feedback submission into zuzu_feedback.
 */
export async function insertParentFeedback(rating: number, suggestions: string): Promise<void> {
  if (!sql) return;
  try {
    await sql`INSERT INTO zuzu_feedback (rating, suggestions) VALUES (${rating}, ${suggestions})`;
  } catch (err) {
    console.error('DB insertParentFeedback error:', err);
  }
}

/**
 * Appends a tapped vocabulary word to the word_clicks array for a log row.
 * Uses array_append so multiple clicks within one answer accumulate.
 */
export async function logWordClick(logId: number, word: string): Promise<void> {
  if (!sql) return;
  try {
    await sql`
      UPDATE usage_logs
      SET word_clicks = array_append(COALESCE(word_clicks, '{}'), ${word})
      WHERE id = ${logId}
    `;
  } catch (err) {
    console.error('DB logWordClick error:', err);
  }
}

/**
 * Records every session open (new and repeat).
 * is_repeat = false on first visit, true on every return visit. sessionToken is
 * the visit's random token (also on its questions), so the dashboard can tell
 * which visits asked something.
 */
export async function logSessionOpen(
  deviceType: DeviceType, isRepeat: boolean, isInternal: boolean, sessionToken: string | null,
): Promise<void> {
  if (!sql) return;
  try {
    await sql`INSERT INTO session_opens (device_type, is_repeat, is_internal, session_token)
              VALUES (${deviceType}, ${isRepeat}, ${isInternal}, ${sessionToken})`;
  } catch (err) {
    console.error('DB logSessionOpen error:', err);
  }
}

/**
 * Records a first-visit open. Called at most once per browser
 * (enforced client-side via the zuzu_visited localStorage key).
 * Stores only timestamp (auto-set by DB) + device type — no PII.
 */
export async function logUniqueOpen(deviceType: DeviceType, isInternal: boolean): Promise<void> {
  if (!sql) return;
  try {
    await sql`INSERT INTO unique_opens (device_type, is_internal) VALUES (${deviceType}, ${isInternal})`;
  } catch (err) {
    console.error('DB logUniqueOpen error:', err);
  }
}

/** Records an open of the "For parents" link on the age screen. No PII. */
export async function logParentsPageOpen(deviceType: DeviceType, isFirstVisit: boolean, isInternal: boolean): Promise<void> {
  if (!sql) return;
  try {
    await sql`INSERT INTO parents_page_opens (device_type, is_first_visit, is_internal)
              VALUES (${deviceType}, ${isFirstVisit}, ${isInternal})`;
  } catch (err) {
    console.error('DB logParentsPageOpen error:', err);
  }
}

/** Derives 'mobile' or 'desktop' from a User-Agent string. */
export function detectDeviceType(userAgent: string): DeviceType {
  return /mobile|android|iphone|ipad|tablet/i.test(userAgent) ? 'mobile' : 'desktop';
}
