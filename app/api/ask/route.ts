import { NextRequest, NextResponse } from 'next/server';
import { answerQuestion } from '@/lib/answer';
import { cleanFirstName, withoutName } from '@/lib/child-name';
import { logUsage, detectDeviceType } from '@/lib/db';
import type { Category } from '@/lib/safe-replies';

// ── Types ─────────────────────────────────────────────────────────────────────

interface AskResponse {
  answer: string;
  wasRedirected: boolean;
  logId: number | null;
  nextQuestions?: string[];
  /** Lets the browser remember only the category after a safety reply. */
  category?: Category | null;
  /** First name given in this question; the browser sends it back as childName. */
  childName?: string | null;
}

// ── Rate limiter ──────────────────────────────────────────────────────────────
// In-memory, per-IP, resets every minute.
// Works correctly on single-instance deploys (local dev, Vercel hobby tier).
// Replace with Redis / Upstash for multi-instance production.

const rateLimitStore = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT_MAX = 10;
const RATE_LIMIT_WINDOW_MS = 60_000;

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = rateLimitStore.get(ip);

  if (!entry || now > entry.resetAt) {
    rateLimitStore.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return false;
  }

  if (entry.count >= RATE_LIMIT_MAX) return true;
  entry.count++;
  return false;
}

function getClientIp(request: NextRequest): string {
  return (
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    request.headers.get('x-real-ip') ??
    '127.0.0.1'
  );
}

// ── Route handler ─────────────────────────────────────────────────────────────

export async function POST(request: NextRequest): Promise<NextResponse<AskResponse>> {
  const ip = getClientIp(request);
  if (isRateLimited(ip)) {
    return NextResponse.json(
      { answer: "ZuZu needs a little rest after so many questions! Try again in a minute. 😊", wasRedirected: false, logId: null },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { answer: "Something went wrong. Please try again!", wasRedirected: false, logId: null },
      { status: 400 }
    );
  }

  if (
    typeof body !== 'object' || body === null ||
    !('question' in body) || !('age' in body)
  ) {
    return NextResponse.json(
      { answer: "Something went wrong. Please try again!", wasRedirected: false, logId: null },
      { status: 400 }
    );
  }

  const { question, age, sessionToken, isInternal, fromChip, history, childName } = body as Record<string, unknown>;

  if (typeof question !== 'string' || question.trim().length === 0 || question.length > 500) {
    return NextResponse.json(
      { answer: "Please ask ZuZu a question (up to 500 characters)!", wasRedirected: false, logId: null },
      { status: 400 }
    );
  }

  if (typeof age !== 'number' || !Number.isInteger(age) || age < 6 || age > 15) {
    return NextResponse.json(
      { answer: "Something went wrong with your age. Please refresh and try again!", wasRedirected: false, logId: null },
      { status: 400 }
    );
  }

  const token = typeof sessionToken === 'string' && sessionToken.length > 0
    ? sessionToken
    : 'unknown';

  const deviceType = detectDeviceType(request.headers.get('user-agent') ?? '');

  // Safety layers (keyword filter + Gemini) live in lib/answer.ts, shared
  // with the safety test suite. Logging stays here so tests never write to it.
  try {
    // history and childName are optional and untrusted: answerQuestion checks
    // them and ignores malformed ones. They are never logged, and the name is
    // taken out of ZuZu's logged text (the child's own question is logged as typed).
    const reply = await answerQuestion(question, age, { history, childName });
    const { answer, wasRedirected, nextQuestions, category } = reply;
    const name = reply.childName ?? cleanFirstName(childName);

    const logId = await logUsage({
      sessionToken: token,
      userAge: age,
      deviceType,
      childQuestion: question.trim(),
      zuzuResponse: withoutName(answer, name),
      wasRedirected,
      isInternal: isInternal === true,
      fromChip: fromChip === true,
      suggestedQuestions: nextQuestions,
    });

    return NextResponse.json({ answer, wasRedirected, logId, nextQuestions, category, childName: reply.childName });
  } catch (error) {
    console.error('Gemini API error:', error);
    return NextResponse.json(
      { answer: "ZuZu is taking a little nap right now — try again in a moment! 💤", wasRedirected: false, logId: null },
      { status: 503 }
    );
  }
}
