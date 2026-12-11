/**
 * Failed calls: why a question got no answer, and the one automatic retry.
 *
 * The server retries and records its own failures (app/api/ask/route.ts). The
 * browser reports the ones the server can't see, such as a lost connection
 * (lib/report-failure.ts). Both end up in the failed_calls table.
 */

/** Why a call failed. Shown with plain labels in analytics/index.html. */
export type ServerReason = 'overloaded' | 'gemini_limit' | 'timeout' | 'rejected' | 'gemini_error' | 'other';
export const BROWSER_REASONS = ['no_connection', 'no_reply', 'bad_reply', 'question_limit'] as const;
export type BrowserReason = (typeof BROWSER_REASONS)[number];

/**
 * What happened next:
 *   retry_worked  the automatic retry got an answer, so the child noticed nothing
 *   retry_failed  the automatic retry failed too (it has its own row)
 *   shown         the child saw a "nap" or "rest" message
 */
export type FailureOutcome = 'retry_worked' | 'retry_failed' | 'shown';

export interface CallFailure {
  reason: ServerReason;
  /** The error text, for finding the cause later. */
  detail: string;
  durationMs: number;
}

/** Longest wait for one answer. Normal answers take 2 to 8 seconds. */
const CALL_TIMEOUT_MS = 20_000;
const RETRY_DELAY_MS = 1_000;

class TimeoutError extends Error {}

/** Runs call(), and once more if it fails. value is missing when both failed. */
export async function withOneRetry<T>(call: () => Promise<T>): Promise<{ value?: T; failures: CallFailure[] }> {
  const failures: CallFailure[] = [];
  for (let attempt = 1; attempt <= 2; attempt++) {
    if (attempt > 1) await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
    const startedAt = Date.now();
    try {
      return { value: await withTimeout(call()), failures };
    } catch (error) {
      console.error(`Gemini API error (attempt ${attempt}):`, error);
      failures.push({ ...explain(error), durationMs: Date.now() - startedAt });
    }
  }
  return { failures };
}

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TimeoutError(`No answer within ${CALL_TIMEOUT_MS / 1000} seconds`)), CALL_TIMEOUT_MS);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function explain(error: unknown): Pick<CallFailure, 'reason' | 'detail'> {
  const status = (error as { status?: number })?.status;
  const message = String((error as Error)?.message ?? error);
  // Never store anything that looks like an API key.
  const detail = message.replace(/AIza[\w-]+/g, '[key]').slice(0, 500);

  if (error instanceof TimeoutError) return { reason: 'timeout', detail };
  if (status === 503) return { reason: 'overloaded', detail };
  if (status === 429) return { reason: 'gemini_limit', detail };
  if (status && status >= 400 && status < 500) return { reason: 'rejected', detail };
  if (status || message.includes('[GoogleGenerativeAI Error]')) return { reason: 'gemini_error', detail };
  return { reason: 'other', detail };
}
