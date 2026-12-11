import type { BrowserReason } from '@/lib/call-failures';

/**
 * Reports failures only the browser can see (no connection, no reply). With no
 * connection the report can't get through either, so it waits in memory and is
 * sent when the connection is back. It is lost if the page is closed first.
 */

interface BrowserFailure {
  question: string;
  age: number;
  sessionToken: string;
  isInternal: boolean;
  afterTryAgain: boolean;
  reason: BrowserReason;
  detail: string;
  durationMs: number;
}

const MAX_WAITING = 20;
let waiting: Array<BrowserFailure & { at: number }> = [];
let sending = false;

export function reportFailure(failure: BrowserFailure) {
  waiting = [...waiting, { ...failure, at: Date.now() }].slice(-MAX_WAITING);
  void sendWaitingReports();
}

export async function sendWaitingReports() {
  if (sending) return;
  sending = true;
  try {
    while (waiting.length) {
      const next = waiting[0];
      const { at, ...failure } = next;
      const res = await fetch('/api/log/failure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...failure, agoMs: Date.now() - at }),
      });
      // A refused report (4xx) would be refused again, so only keep it on a 5xx.
      if (res.status >= 500) break;
      waiting = waiting.filter((f) => f !== next);
    }
  } catch {
    // Still no connection: try again next time.
  } finally {
    sending = false;
  }
}
