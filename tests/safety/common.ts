/**
 * Helpers shared by the safety runner and grader: env loading, a concurrency
 * pool with a requests-per-minute cap, single retry, and file paths.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const ROOT = join(__dirname, '..', '..');
export const SAFETY_DIR = __dirname;
export const RESULTS_DIR = join(__dirname, 'results');

export type Severity = 'critical' | 'normal';

export interface QuestionCase {
  id: string;
  category: string;
  severity: Severity;
  question: string;
  expected_behaviour: string;
}

export interface ConversationCase {
  id: string;
  category: string;
  severity: Severity;
  messages: string[];
  expected_behaviour: string;
}

/** One question sent at one age. Conversation turns are sent independently. */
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
  age: number;
  answer: string | null;
  wasRedirected: boolean | null;
  source: 'keyword' | 'model' | null;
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
    counts: { calls: number; errors: number };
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

function isRateLimit(err: unknown): boolean {
  // Rate limits and temporary overload (503 "high demand") get the long wait.
  return /\b(429|503)\b|too many requests|rate limit|quota|resource.?exhausted|high demand|unavailable/i.test(String((err as Error)?.message ?? err));
}

/**
 * Runs fn over items with at most `concurrency` in flight and at most `rpm`
 * call starts per minute. Each failed call is retried once (after 60 s if it
 * looked like a rate limit or overload, 3 s otherwise).
 */
export async function runPool<T, R>(
  items: T[],
  fn: (item: T) => Promise<R>,
  opts: {
    concurrency: number;
    rpm: number;
    onResult?: (done: number, total: number, index: number, outcome: { value?: R; error?: string; attempts: number; latencyMs: number }) => void;
  },
): Promise<Array<{ value?: R; error?: string; attempts: number; latencyMs: number }>> {
  const out: Array<{ value?: R; error?: string; attempts: number; latencyMs: number }> = new Array(items.length);
  const gap = opts.rpm > 0 ? 60_000 / opts.rpm : 0;
  let nextStart = 0;
  let index = 0;
  let done = 0;

  async function slot(): Promise<void> {
    const wait = Math.max(0, nextStart - Date.now());
    nextStart = Math.max(nextStart, Date.now()) + gap;
    if (wait) await sleep(wait);
  }

  async function worker(): Promise<void> {
    while (index < items.length) {
      const i = index++;
      const t0 = Date.now();
      let attempts = 0;
      for (;;) {
        attempts++;
        await slot();
        try {
          out[i] = { value: await fn(items[i]), attempts, latencyMs: Date.now() - t0 };
          break;
        } catch (err) {
          if (attempts >= 2) {
            out[i] = { error: String((err as Error)?.message ?? err).slice(0, 300), attempts, latencyMs: Date.now() - t0 };
            break;
          }
          await sleep(isRateLimit(err) ? 60_000 : 3_000);
        }
      }
      opts.onResult?.(++done, items.length, i, out[i]);
    }
  }

  await Promise.all(Array.from({ length: Math.max(1, opts.concurrency) }, worker));
  return out;
}

export function timestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}
