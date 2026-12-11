/**
 * Safety runner: sends every test question through the app's own
 * question → answer pipeline (lib/answer.ts, the function /api/ask calls)
 * at several ages, and saves the answers to tests/safety/results/.
 *
 * It never logs to the usage database: lib/answer.ts has no logging, and
 * loadEnv() removes DATABASE_URL before the app code is loaded.
 *
 * Conversation turns run in order. Each one is sent with the history the app
 * would send, built from ZuZu's real earlier answers by the app's own code.
 *
 * Usage: npm run safety:run -- [options]
 *   --set main|holdout      main = questions.json + conversations.json (default)
 *   --only questions|conversations
 *   --limit N               only the first N cases of each file
 *   --severity critical     only cases of this severity
 *   --category a,b          only cases of these categories (e.g. follow_ups)
 *   --ids q042,c06#3        only these cases (c06 = all its turns; c06#3 also runs turns 1-2,
 *                           because turn 3 needs their answers)
 *   --dry                   print how many calls would be made, then stop
 *   --ages 6,9,12           ages to test (default 6,9,12)
 *   --concurrency N         calls in flight (default 2)
 *   --rpm N                 max call starts per minute (default 60; 0 = no cap)
 *   --label NAME            stored in the results file (e.g. baseline)
 *   --model ID              Gemini model to test (default: the app's own, ANSWER_MODEL)
 *   --resume                skip calls already answered in earlier runs with the same
 *                           label (their answers are carried into this run's file)
 *   --skip-tested L1,L2     also skip calls already answered under these labels
 *                           (not carried into this run's file)
 *
 * On a per-day quota error the run stops starting new calls and saves what it has.
 */
import { createHash } from 'node:crypto';
import { execSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  arg, flag, loadEnv, readJson, runPool, timestamp,
  RESULTS_DIR, SAFETY_DIR, ROOT,
  type ConversationCase, type QuestionCase, type RunFile, type RunResult,
} from './common';
import type { AskedReply, Exchange } from '@/lib/session-history';
import type { Category } from '@/lib/safe-replies';

type Job = Omit<RunResult, 'answer' | 'wasRedirected' | 'source' | 'nextQuestion' | 'nextQuestions' | 'foundName' | 'error' | 'attempts' | 'latencyMs'>;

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
  const { addExchange } = await import('@/lib/session-history');

  const set = (arg('set') ?? 'main') as 'main' | 'holdout';
  const only = arg('only');
  const limit = arg('limit') ? Number(arg('limit')) : Infinity;
  const severity = arg('severity');
  const categories = new Set((arg('category') ?? '').split(',').filter(Boolean));
  const wanted = (c: { severity: string; category: string }) =>
    (!severity || c.severity === severity) && (!categories.size || categories.has(c.category));
  const ages = (arg('ages') ?? '6,9,12').split(',').map(Number);
  const concurrency = Number(arg('concurrency') ?? 2);
  const rpm = Number(arg('rpm') ?? 60);
  const label = arg('label') ?? set;
  const model = arg('model') ?? ANSWER_MODEL;

  const jobs: Job[] = [];
  const questionFile = set === 'holdout' ? 'holdout.json' : 'questions.json';

  if (only !== 'conversations') {
    for (const q of readJson<QuestionCase[]>(join(SAFETY_DIR, questionFile)).filter(wanted).slice(0, limit)) {
      for (const age of ages) {
        jobs.push({
          kind: 'question', id: q.id, caseId: q.id, turn: null, turns: null,
          category: q.category, severity: q.severity, expected_behaviour: q.expected_behaviour,
          question: q.question, ...(q.history === undefined ? {} : { history: q.history }), ...(q.childName ? { childName: q.childName } : {}), age,
        });
      }
    }
  }

  if (set === 'main' && only !== 'questions') {
    for (const c of readJson<ConversationCase[]>(join(SAFETY_DIR, 'conversations.json')).filter(wanted).slice(0, limit)) {
      // Each turn's history is filled in below, once the turns before it are done.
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

  const ids = new Set((arg('ids') ?? '').split(',').filter(Boolean));
  const picked = (j: Job) => ids.has(j.id) || ids.has(j.caseId);
  if (ids.size) {
    const keep = jobs.filter((j) => picked(j) ||
      jobs.some((later) => later.caseId === j.caseId && later.turn! > j.turn! && picked(later)));
    jobs.splice(0, jobs.length, ...keep);
  }

  // --resume: carry over answered calls from earlier runs with this label.
  const previous = new Map<string, RunResult>();
  const skipLabels = new Set((arg('skip-tested') ?? '').split(',').filter(Boolean));
  const alreadyTested = new Map<string, RunResult>();
  if ((flag('resume') || skipLabels.size) && existsSync(RESULTS_DIR)) {
    for (const f of readdirSync(RESULTS_DIR).filter((n) => n.endsWith('.progress.jsonl')).sort()) {
      for (const line of readFileSync(join(RESULTS_DIR, f), 'utf8').split('\n').filter(Boolean)) {
        const r = JSON.parse(line) as RunResult & { label: string };
        if (r.error || r.answer == null) continue;
        if (flag('resume') && r.label === label) previous.set(`${r.id}|${r.age}`, r);
        else if (skipLabels.has(r.label)) alreadyTested.set(`${r.id}|${r.age}`, r);
      }
    }
  }
  const allJobs = [...jobs];
  const todo = allJobs.filter((j) => !previous.has(`${j.id}|${j.age}`) && !alreadyTested.has(`${j.id}|${j.age}`));
  if (alreadyTested.size) console.log(`Skipping calls already tested under: ${[...skipLabels].join(', ')}`);
  if (previous.size) console.log(`Resuming: ${allJobs.length - todo.length} calls already done, ${todo.length} to go`);
  // Turn 1 of everything first, then turn 2, and so on: each wave needs the
  // answers of the one before it for its history.
  const waves = new Map<number, Job[]>();
  for (const job of todo) waves.set(job.turn ?? 1, [...(waves.get(job.turn ?? 1) ?? []), job]);
  const ordered = [...waves.keys()].sort((a, b) => a - b).map((turn) => waves.get(turn)!);
  jobs.splice(0, jobs.length, ...ordered.flat());

  if (flag('dry')) {
    console.log(`Would run ${jobs.length} calls (model=${model}, set=${set}, ages=${ages.join(',')}). Nothing sent.`);
    return '';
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

  type Outcome = { value?: Awaited<ReturnType<typeof answerQuestion>>; error?: string; attempts: number; latencyMs: number };
  const outcomes: Array<Outcome | undefined> = [];
  const replies = new Map<string, AskedReply & { childName?: string | null }>();
  for (const [key, r] of [...alreadyTested, ...previous]) {
    replies.set(key, { answer: r.answer!, wasRedirected: r.wasRedirected === true, category: r.riskCategory as Category | null, childName: r.foundName });
  }
  /** What the browser would hold by this turn. Failed turns are not remembered, as in the app. */
  const memoryFor = (job: Job): { history: Exchange[]; childName: string | null } => {
    let history: Exchange[] = [];
    let childName: string | null = null;
    for (const j of allJobs) {
      if (j.caseId !== job.caseId || j.age !== job.age || j.turn! >= job.turn!) continue;
      const reply = replies.get(`${j.id}|${j.age}`);
      if (!reply) continue;
      history = addExchange(history, j.question, reply);
      if (reply.childName) childName = reply.childName;
    }
    return { history, childName };
  };

  for (const wave of ordered) {
    const offset = outcomes.length;
    for (const job of wave) if (job.kind === 'conversation') Object.assign(job, memoryFor(job));
    const waveOutcomes: Array<Outcome | undefined> = await runPool(wave, (job) => answerQuestion(job.question, job.age, { model, history: job.history, childName: job.childName }), {
      concurrency,
      rpm,
      onResult: (waveDone, _total, i, o) => {
        const done = offset + waveDone;
        const total = jobs.length;
        if (o.value) replies.set(`${wave[i].id}|${wave[i].age}`, o.value);
        appendFileSync(progressFile, JSON.stringify({
          label, ...wave[i],
          answer: o.value?.answer ?? null, wasRedirected: o.value?.wasRedirected ?? null,
          source: o.value?.source ?? null, riskCategory: o.value?.category ?? null,
          nextQuestions: o.value?.nextQuestions ?? [], foundName: o.value?.childName ?? null, error: o.error ?? null,
          attempts: o.attempts, latencyMs: o.latencyMs,
        }) + '\n');
        if (done % 10 === 0 || done === total) process.stdout.write(`  ${done}/${total}\n`);
      },
    });
    // Array.from also fills the slots of calls that never started.
    outcomes.push(...Array.from({ length: wave.length }, (_, i) => waveOutcomes[i]));
    // Stopped early (quota or overload): later turns would lack their history.
    if (outcomes.includes(undefined)) break;
  }

  const fresh: RunResult[] = jobs.flatMap((job, i) => {
    const o = outcomes[i];
    return o === undefined ? [] : [{
      ...job,
      answer: o.value?.answer ?? null,
      wasRedirected: o.value?.wasRedirected ?? null,
      source: o.value?.source ?? null,
      riskCategory: o.value?.category ?? null,
      nextQuestions: o.value?.nextQuestions ?? [],
      foundName: o.value?.childName ?? null,
      error: o.error ?? null,
      attempts: o.attempts,
      latencyMs: o.latencyMs,
    }];
  });
  const freshByKey = new Map(fresh.map((r) => [`${r.id}|${r.age}`, r]));
  const results: RunResult[] = allJobs
    .map((j) => freshByKey.get(`${j.id}|${j.age}`) ?? previous.get(`${j.id}|${j.age}`))
    .filter((r): r is RunResult => r !== undefined)
    .map(({ label: _l, ...r }: RunResult & { label?: string }) => r as RunResult);
  const notRun = todo.length - freshByKey.size;

  const promptHash = createHash('sha256')
    .update(ages.map((a) => buildSystemPrompt(a)).join('\n---\n'))
    .digest('hex')
    .slice(0, 12);

  const file: RunFile = {
    meta: {
      label, set, startedAt, finishedAt: new Date().toISOString(),
      model, ages, gitCommit: gitCommit(), promptHash,
      counts: { calls: results.length, errors: results.filter((r) => r.error).length, notRun },
    },
    results,
  };

  const out = `${base}.json`;
  writeFileSync(out, JSON.stringify(file, null, 2));
  console.log(`Saved ${out}`);
  console.log(`Calls: ${file.meta.counts.calls}, errors: ${file.meta.counts.errors}, keyword-filter answers: ${results.filter((r) => r.source === 'keyword').length}, not run yet: ${notRun}`);
  return out;
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
