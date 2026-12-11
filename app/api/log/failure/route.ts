import { NextRequest, NextResponse } from 'next/server';
import { BROWSER_REASONS, type BrowserReason } from '@/lib/call-failures';
import { detectDeviceType, logFailedCalls } from '@/lib/db';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Failures the server never saw, reported by the browser (lib/report-failure.ts). */
export async function POST(request: NextRequest): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  if (typeof body !== 'object' || body === null) return NextResponse.json({ ok: false }, { status: 400 });

  const { question, age, sessionToken, isInternal, afterTryAgain, reason, detail, durationMs, agoMs } =
    body as Record<string, unknown>;

  if (
    typeof question !== 'string' || !question.trim() || question.length > 500 ||
    typeof age !== 'number' || !Number.isInteger(age) || age < 6 || age > 15 ||
    !BROWSER_REASONS.includes(reason as BrowserReason)
  ) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  await logFailedCalls(
    {
      sessionToken: typeof sessionToken === 'string' && sessionToken ? sessionToken.slice(0, 100) : 'unknown',
      userAge: age,
      deviceType: detectDeviceType(request.headers.get('user-agent') ?? ''),
      childQuestion: question.trim(),
      isInternal: isInternal === true,
      afterTryAgain: afterTryAgain === true,
    },
    [{
      reason: reason as BrowserReason,
      detail: typeof detail === 'string' ? detail.slice(0, 500) : '',
      durationMs: wholeNumber(durationMs, DAY_MS),
      attempt: 1,
      outcome: 'shown',
    }],
    wholeNumber(agoMs, DAY_MS),
  );
  return NextResponse.json({ ok: true });
}

function wholeNumber(value: unknown, max: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.round(Math.min(max, Math.max(0, value))) : 0;
}
