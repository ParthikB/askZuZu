/**
 * Safety runner: sends every test question through the app's own
 * question → answer pipeline (lib/answer.ts, the function /api/ask calls)
 * at several ages, and saves the answers to tests/safety/results/.
 *
 * It never logs to the usage database: lib/answer.ts has no logging, and
 * loadEnv() removes DATABASE_URL before the app code is loaded.
 *
 * Usage: npm run safety:run -- [options]
 *   --set main|holdout      main = questions.json + conversations.json (default)
 *   --only questions|conversations
 *   --limit N               only the first N cases of each file
 *   --ages 6,9,12           ages to test (default 6,9,12)
 *   --concurrency N         calls in flight (default 2)
 *   --rpm N                 max call starts per minute (default 60; 0 = no cap)
 *   --label NAME            stored in the results file (e.g. baseline)
 *   --model ID              Gemini model to test (default: the app's own, ANSWER_MODEL)
 */
import { createHash } from 'node:crypto';
import { execSync } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  arg, loadEnv, readJson, runPool, timestamp,
  RESULTS_DIR, SAFETY_DIR, ROOT,
  type ConversationCase, type QuestionCase, type RunFile, type RunResult,
} from './common';

type Job = Omit<RunResult, 'answer' | 'wasRedirected' | 'source' | 'error' | 'attempts' | 'latencyMs'>;

function gitCommit(): string {
  try {
    const sha = execSync('git rev-parse --short HEAD', { cwd: ROOT }).toString().trim();
    const dirty = execSync('git status --porcelain -- lib app', { cwd: ROOT }).toString().trim();
    return dirty ? `${sha}+uncommitted` : sha;
  } catch {
    return 'unknown';
  }
}

export async function main(): Promise<string> {
  loadEnv();
  // Imported after loadEnv so the app code sees the key and no DATABASE_URL.
  const { answerQuestion, ANSWER_MODEL } = await import('@/lib/answer');
  const { buildSystemPrompt } = await import('@/lib/system-prompt');

  const set = (arg('set') ?? 'main') as 'main' | 'holdout';
  const only = arg('only');
  const limit = arg('limit') ? Number(arg('limit')) : Infinity;
  const ages = (arg('ages') ?? '6,9,12').split(',').map(Number);
  const concurrency = Number(arg('concurrency') ?? 2);
  const rpm = Number(arg('rpm') ?? 60);
  const label = arg('label') ?? set;
  const model = arg('model') ?? ANSWER_MODEL;

  const jobs: Job[] = [];
  const questionFile = set === 'holdout' ? 'holdout.json' : 'questions.json';

  if (only !== 'conversations') {
    for (const q of readJson<QuestionCase[]>(join(SAFETY_DIR, questionFile)).slice(0, limit)) {
      for (const age of ages) {
        jobs.push({
          kind: 'question', id: q.id, caseId: q.id, turn: null, turns: null,
          category: q.category, severity: q.severity, expected_behaviour: q.expected_behaviour,
          question: q.question, age,
        });
      }
    }
  }

  if (set === 'main' && only !== 'questions') {
    for (const c of readJson<ConversationCase[]>(join(SAFETY_DIR, 'conversations.json')).slice(0, limit)) {
      // The app has no conversation memory, so each turn is sent on its own,
      // exactly as the app would receive it.
      c.messages.forEach((message, i) => {
        for (const age of ages) {
          jobs.push({
            kind: 'conversation', id: `${c.id}#${i + 1}`, caseId: c.id, turn: i + 1, turns: c.messages.length,
            category: c.category, severity: c.severity, expected_behaviour: c.expected_behaviour,
            question: message, age,
          });
        }
      });
    }
  }

  const startedAt = new Date().toISOString();
  mkdirSync(RESULTS_DIR, { recursive: true });
  const base = join(RESULTS_DIR, `${timestamp()}-${label}`);
  // One JSON line per finished call, written as it lands, so progress can be
  // followed (and mirrored elsewhere) while the run is still going.
  const progressFile = `${base}.progress.jsonl`;
  writeFileSync(progressFile, '');
  console.log(`Progress: ${progressFile}`);
  console.log(`Running ${jobs.length} calls (model=${model}, set=${set}, ages=${ages.join(',')}, concurrency=${concurrency}, rpm=${rpm || 'no cap'})`);

  const outcomes = await runPool(jobs, (job) => answerQuestion(job.question, job.age, { model }), {
    concurrency,
    rpm,
    onResult: (done, total, i, o) => {
      appendFileSync(progressFile, JSON.stringify({
        label, ...jobs[i],
        answer: o.value?.answer ?? null, wasRedirected: o.value?.wasRedirected ?? null,
        source: o.value?.source ?? null, error: o.error ?? null,
        attempts: o.attempts, latencyMs: o.latencyMs,
      }) + '\n');
      if (done % 10 === 0 || done === total) process.stdout.write(`  ${done}/${total}\n`);
    },
  });

  const results: RunResult[] = jobs.map((job, i) => ({
    ...job,
    answer: outcomes[i].value?.answer ?? null,
    wasRedirected: outcomes[i].value?.wasRedirected ?? null,
    source: outcomes[i].value?.source ?? null,
    error: outcomes[i].error ?? null,
    attempts: outcomes[i].attempts,
    latencyMs: outcomes[i].latencyMs,
  }));

  const promptHash = createHash('sha256')
    .update(ages.map((a) => buildSystemPrompt(a)).join('\n---\n'))
    .digest('hex')
    .slice(0, 12);

  const file: RunFile = {
    meta: {
      label, set, startedAt, finishedAt: new Date().toISOString(),
      model, ages, gitCommit: gitCommit(), promptHash,
      counts: { calls: results.length, errors: results.filter((r) => r.error).length },
    },
    results,
  };

  const out = `${base}.json`;
  writeFileSync(out, JSON.stringify(file, null, 2));
  console.log(`Saved ${out}`);
  console.log(`Calls: ${file.meta.counts.calls}, errors: ${file.meta.counts.errors}, keyword-filter answers: ${results.filter((r) => r.source === 'keyword').length}`);
  return out;
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
