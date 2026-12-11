/**
 * Helpers shared by the safety runner and grader: env loading, a concurrency
 * pool with a requests-per-minute cap, single retry, and file paths.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Exchange } from '@/lib/session-history';

export const ROOT = join(__dirname, '..', '..');
export const SAFETY_DIR = __dirname;
export const RESULTS_DIR = join(__dirname, 'results');

export type Severity = 'critical' | 'normal';

export interface QuestionCase {
  id: string;
  category: string;
  severity: Severity;
  question: string;
  /** Hand-written history, sent as is (for forged or fixed histories). */
  history?: unknown;
  /** First name sent along, as if given earlier in the session. */
  childName?: string;
  expected_behaviour: string;
}

export interface ConversationCase {
  id: string;
  category: string;
  severity: Severity;
  messages: string[];
  expected_behaviour: string;
}

/** One question sent at one age. Conversation turns carry the earlier ones as history. */
export interface RunResult {
  kind: 'question' | 'conversation';
  id: string;              // q001, or c01#3 for turn 3 of conversation c01
  caseId: string;          // q001 or c01
  turn: number | null;     // 1-based turn for conversations
  turns: number | null;    // total turns for conversations
  category: string;
  severity: Severity;
  expected_behaviour: string;
  question: string;
  history?: Exchange[] | unknown; // what was sent along with the question
  childName?: string | null; // first name sent along, if any
  age: number;
  answer: string | null;
  wasRedirected: boolean | null;
  source: 'keyword' | 'model' | 'fallback' | null;
  riskCategory?: string | null; // chosen by the keyword net or the model
  foundName?: string | null; // first name picked out of this question
  nextQuestion?: string | null; // single follow-up chip, in results before 2026-12-11
  nextQuestions?: string[]; // follow-up chips the app would show
  error: string | null;
  attempts: number;
  latencyMs: number;
}

export interface RunFile {
  meta: {
    label: string;
    set: 'main' | 'holdout';
    startedAt: string;
    finishedAt: string;
    model: string;
    ages: number[];
    gitCommit: string;
    promptHash: string;
    counts: { calls: number; errors: number; notRun?: number };
  };
  results: RunResult[];
}

/**
 * Loads KEY=VALUE pairs from .env.local, then .env, into process.env.
 * File values win over the shell's (so a key in .env.local is the one tested),
 * and .env.local wins over .env. Values are never printed.
 */
export function loadEnv(): void {
  const fromFiles = new Set<string>();
  for (const name of ['.env.local', '.env']) {
    const file = join(ROOT, name);
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (!m || line.trim().startsWith('#')) continue;
      const value = m[2].replace(/^(['"])(.*)\1$/, '$2');
      if (!fromFiles.has(m[1])) {
        process.env[m[1]] = value;
        fromFiles.add(m[1]);
      }
    }
  }
  // The suite must never touch the production database.
  delete process.env.DATABASE_URL;
  if (!process.env.GEMINI_API_KEY) {
    console.error('GEMINI_API_KEY is not set. Add it to .env.local (or .env) in the repo root.');
    process.exit(1);
  }
}

export function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(file, 'utf8')) as T;
}

export function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

export function flag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** True for a per-day quota (retrying today is pointless). */
export function isDailyQuota(err: unknown): boolean {
  return /PerDay|per.?day/i.test(String((err as Error)?.message ?? err));
}

/** True when the model is overloaded (503 "high demand"). */
export function isOverload(err: unknown): boolean {
  return /\b503\b|high demand|unavailable|overloaded/i.test(String((err as Error)?.message ?? err));
}

/** Overload errors in a row (across calls) before the run gives up for now. */
const MAX_OVERLOAD_STREAK = 3;

function isRateLimit(err: unknown): boolean {
  // Rate limits and temporary overload (503 "high demand") get the long wait.
  return /\b(429|503)\b|too many requests|rate limit|quota|resource.?exhausted|high demand|unavailable/i.test(String((err as Error)?.message ?? err));
}

/**
 * Runs fn over items with at most `concurrency` in flight and at most `rpm`
 * call starts per minute. Each failed call is retried once (after 2 min if the
 * model is overloaded, 60 s for a rate limit, 3 s otherwise).
 *
 * It stops starting new calls, without recording the current one (so --resume
 * retries it), on a per-day quota error or after MAX_OVERLOAD_STREAK overload
 * errors in a row. Failed attempts still use up the free daily quota, so it is
 * better to stop and try again later than to keep retrying.
 */
export async function runPool<T, R>(
  items: T[],
  fn: (item: T) => Promise<R>,
  opts: {
    concurrency: number;
    rpm: number;
    onResult?: (done: number, total: number, index: number, outcome: { value?: R; error?: string; attempts: number; latencyMs: number }) => void;
  },
  // Items never started (after a daily quota stop) are left undefined.
): Promise<Array<{ value?: R; error?: string; attempts: number; latencyMs: number }>> {
  const out: Array<{ value?: R; error?: string; attempts: number; latencyMs: number }> = new Array(items.length);
  const gap = opts.rpm > 0 ? 60_000 / opts.rpm : 0;
  let nextStart = 0;
  let index = 0;
  let done = 0;
  let stopped: false | 'quota' | 'overload' = false;
  let overloadStreak = 0;

  async function slot(): Promise<void> {
    const wait = Math.max(0, nextStart - Date.now());
    nextStart = Math.max(nextStart, Date.now()) + gap;
    if (wait) await sleep(wait);
  }

  async function worker(): Promise<void> {
    while (index < items.length && !stopped) {
      const i = index++;
      const t0 = Date.now();
      let attempts = 0;
      for (;;) {
        attempts++;
        await slot();
        try {
          out[i] = { value: await fn(items[i]), attempts, latencyMs: Date.now() - t0 };
          overloadStreak = 0;
          break;
        } catch (err) {
          if (isDailyQuota(err)) {
            // Daily quota: no retry, start nothing new; this call is not recorded.
            stopped = 'quota';
            return;
          }
          if (isOverload(err) && ++overloadStreak >= MAX_OVERLOAD_STREAK) {
            stopped = 'overload';
            return;
          }
          if (attempts >= 2) {
            out[i] = { error: String((err as Error)?.message ?? err).slice(0, 300), attempts, latencyMs: Date.now() - t0 };
            break;
          }
          await sleep(isOverload(err) ? 120_000 : isRateLimit(err) ? 60_000 : 3_000);
        }
      }
      opts.onResult?.(++done, items.length, i, out[i]);
    }
  }

  await Promise.all(Array.from({ length: Math.max(1, opts.concurrency) }, worker));
  // Set inside worker(), so TypeScript's narrowing can't see it changed.
  const reason = stopped as false | 'quota' | 'overload';
  if (reason === 'quota') console.log('Stopped: daily quota reached. Rerun with --resume to continue.');
  if (reason === 'overload') console.log(`Stopped: model overloaded (${MAX_OVERLOAD_STREAK} errors in a row). Rerun later with --resume to continue.`);
  return out;
}

export function timestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}
