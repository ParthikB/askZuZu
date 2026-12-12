'use client';

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import ZuZu, { ZuZuExpression } from './ZuZu';
import { pickExampleQuestions, pickMysteryQuestion } from '@/lib/mystery-questions';
import type { BrowserReason } from '@/lib/call-failures';
import { reportFailure, sendWaitingReports } from '@/lib/report-failure';
import { addExchange, type AskedReply, type Exchange } from '@/lib/session-history';
import AnnotatedAnswer from './AnnotatedAnswer';
import ParentFeedbackModal from './ParentFeedbackModal';
import { useIdleReset } from './useIdleReset';
import SessionHistory, { type HistoryEntry } from './SessionHistory';

interface AskScreenProps {
  age: number;
  sessionToken: string;
  /** Owner's own browser (?me=on): logged but left out of analytics. */
  isInternal: boolean;
  onReset: () => void;
}

type ScreenState = 'idle' | 'loading' | 'answered' | 'error';
type View = 'ask' | 'history';
type FeedbackState = 'none' | 'selecting-down' | 'submitted';

interface AnswerResult extends AskedReply {
  logId: number | null;
  /** Up to 3 suggested follow-up questions, shown as tappable chips. */
  nextQuestions?: string[];
  /** The child's first name, if they gave it in this question. */
  childName?: string | null;
}

/** A question that failed; "Try again" asks it once more, only once. */
/** How a question was asked: typed (or Mystery), a follow-up chip, or an example question. */
type AskVia = 'typed' | 'chip' | 'example';
interface FailedAsk { question: string; via: AskVia; }

const NAP_MESSAGE = 'ZuZu is taking a little nap right now — try again in a moment! 💤';
const REST_MESSAGE = 'ZuZu needs a little rest right now. Please come back in a few minutes! 😴';

// A little longer than the server's own limit (maxDuration in app/api/ask).
const REPLY_TIMEOUT_MS = 65_000;

const DOWN_TAGS = [
  "I didn't understand it.",
  'It is very lengthy.',
  'It is incorrect.',
];

export default function AskScreen({ age, sessionToken, isInternal, onReset }: AskScreenProps) {
  const [question, setQuestion]           = useState('');
  const [screenState, setScreenState]     = useState<ScreenState>('idle');
  const [result, setResult]               = useState<AnswerResult | null>(null);
  const [answerDisplayedAt, setAnswerDisplayedAt] = useState<number | null>(null);
  const [feedbackState, setFeedbackState] = useState<FeedbackState>('none');
  const [selectedTags, setSelectedTags]   = useState<Set<string>>(new Set());
  const [showFeedback, setShowFeedback] = useState(false);
  // Brief celebration after a thumbs up (ZuZu hops with arms up).
  const [celebrating, setCelebrating] = useState(false);
  // The last few exchanges, sent with each question so follow-ups make sense.
  // In memory only: gone on refresh, and on going back to pick an age (this
  // screen unmounts). "Ask another question" keeps it.
  const historyRef = useRef<Exchange[]>([]);
  // First name, if the child offered it. Kept and reset the same way.
  const childNameRef = useRef<string | null>(null);
  // Every question and answer of this session, for the History tab. Reset the
  // same way; never sent anywhere.
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [view, setView]       = useState<View>('ask');
  // Set while the "Try again" button is offered.
  const [failedAsk, setFailedAsk] = useState<FailedAsk | null>(null);
  // Example questions for the empty Ask screen, picked once per session.
  // One the child has asked is not offered again.
  const [examples] = useState(() => pickExampleQuestions(age, 3));
  const unasked = examples.filter((q) => !entries.some((e) => e.question === q));
  const answerRef = useRef<HTMLDivElement>(null);
  const inputRef  = useRef<HTMLInputElement>(null);

  // Going back to the age picker unmounts this screen, which ends the session.
  useIdleReset(onReset);

  useEffect(() => { inputRef.current?.focus(); }, []);

  // Failure reports held back by a lost connection go out when it returns.
  useEffect(() => {
    window.addEventListener('online', sendWaitingReports);
    return () => window.removeEventListener('online', sendWaitingReports);
  }, []);

  useEffect(() => {
    if (screenState === 'answered' || screenState === 'error') {
      setTimeout(() => answerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 100);
    }
  }, [screenState]);

  // Reset feedback state whenever a new answer arrives
  useEffect(() => {
    if (screenState === 'answered') {
      setFeedbackState('none');
      setSelectedTags(new Set());
    }
  }, [screenState]);

  const zuZuExpression = (): ZuZuExpression => {
    if (screenState === 'loading') return 'thinking';
    // Prepared safety replies keep ZuZu calm, even after a thumbs up.
    if (screenState === 'answered' && result?.wasRedirected) return 'gentle';
    if (screenState === 'answered' && celebrating) return 'celebrate';
    if (screenState === 'answered') return 'happy';
    if (screenState === 'idle' && question.trim()) return 'listening';
    return 'idle';
  };

  function switchView(next: View) {
    setView(next);
    window.scrollTo({ top: 0 });
  }

  function handleMystery() {
    if (screenState === 'loading') return;
    const q = pickMysteryQuestion(age);
    setQuestion(q);
    handleAsk(q);
  }

  // The chip's question goes through the full /api/ask pipeline, like a typed
  // one; fromChip only marks it in the usage log.
  function handleChip(next: string) {
    if (screenState === 'loading') return;
    sendTimeSpent();
    setQuestion(next);
    handleAsk(next, 'chip');
  }

  function handleExample(q: string) {
    if (screenState === 'loading') return;
    setQuestion(q);
    handleAsk(q, 'example');
  }

  function handleTryAgain() {
    if (failedAsk) handleAsk(failedAsk.question, failedAsk.via, true);
  }

  async function handleAsk(questionOverride?: string, via: AskVia = 'typed', isTryAgain = false) {
    const trimmed = (questionOverride ?? question).trim();
    if (!trimmed || screenState === 'loading') return;
    setScreenState('loading');
    setResult(null);
    setAnswerDisplayedAt(null);
    setFailedAsk(null);

    const startedAt = Date.now();
    const report = (reason: BrowserReason, detail: string) => reportFailure({
      question: trimmed, age, sessionToken, isInternal, afterTryAgain: isTryAgain,
      reason, detail, durationMs: Date.now() - startedAt,
    });
    // The first failure offers "Try again"; if that fails too, ZuZu rests.
    const showFailure = () => {
      setResult({ answer: isTryAgain ? REST_MESSAGE : NAP_MESSAGE, wasRedirected: false, logId: null });
      setFailedAsk(isTryAgain ? null : { question: trimmed, via });
      setScreenState('error');
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REPLY_TIMEOUT_MS);
    try {
      const res = await fetch('/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: trimmed, age, sessionToken, isInternal, isTryAgain,
          fromChip: via === 'chip', fromExample: via === 'example',
          history: historyRef.current, childName: childNameRef.current,
        }),
        signal: controller.signal,
      });
      const data = (await res.json().catch((err) => {
        if (controller.signal.aborted) throw err;
        return null;
      })) as AnswerResult | null;

      if (!data) {
        report('bad_reply', `HTTP ${res.status}`);
        showFailure();
        return;
      }
      // The server has already recorded this one.
      if (res.status >= 500) {
        showFailure();
        return;
      }
      // Errors, rate limits and "nap" replies are not worth remembering.
      if (res.ok) {
        historyRef.current = addExchange(historyRef.current, trimmed, data);
        if (data.childName) childNameRef.current = data.childName;
        setEntries((prev) => [
          { question: trimmed, answer: data.answer, wasRedirected: data.wasRedirected, logId: data.logId },
          ...prev,
        ]);
        void sendWaitingReports();
      } else if (res.status === 429) {
        report('question_limit', 'More than 10 questions in a minute');
      }
      setResult(data);
      setAnswerDisplayedAt(Date.now());
      setScreenState(res.ok ? 'answered' : 'error');
    } catch (err) {
      if (controller.signal.aborted) report('no_reply', `No reply within ${REPLY_TIMEOUT_MS / 1000} seconds`);
      else report('no_connection', String(err));
      showFailure();
    } finally {
      clearTimeout(timer);
    }
  }

  function submitFeedback(rating: 'up' | 'down', tags: string[]) {
    if (!result?.logId) return;
    fetch('/api/log/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ logId: result.logId, rating, tags }),
    }).catch(() => {});
  }

  // Thumbs-down sends nothing until "Done", so thumbs-up still works after a
  // mistaken thumbs-down, and tapping thumbs-down again closes the picker.
  function handleThumbsUp() {
    setSelectedTags(new Set());
    submitFeedback('up', []);
    setFeedbackState('submitted');
    setCelebrating(true);
    setTimeout(() => setCelebrating(false), 1600);
  }

  function handleThumbsDown() {
    if (feedbackState === 'selecting-down') {
      setSelectedTags(new Set());
      setFeedbackState('none');
    } else {
      setFeedbackState('selecting-down');
    }
  }

  function toggleTag(tag: string) {
    setSelectedTags(prev => {
      const next = new Set(prev);
      next.has(tag) ? next.delete(tag) : next.add(tag);
      return next;
    });
  }

  function handleDone() {
    submitFeedback('down', Array.from(selectedTags));
    setFeedbackState('submitted');
  }

  function sendTimeSpent() {
    if (result?.logId && answerDisplayedAt) {
      const timeSpentSeconds = Math.round((Date.now() - answerDisplayedAt) / 1000);
      fetch('/api/log/time', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ logId: result.logId, timeSpentSeconds }),
      }).catch(() => {});
    }
  }

  function handleAskAnother() {
    sendTimeSpent();
    setQuestion('');
    setResult(null);
    setAnswerDisplayedAt(null);
    setFeedbackState('none');
    setSelectedTags(new Set());
    setFailedAsk(null);
    setScreenState('idle');
    setTimeout(() => inputRef.current?.focus(), 50);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') handleAsk();
  }

  const expression = zuZuExpression();

  return (
    <div className="relative min-h-screen bg-zuzu-bg flex flex-col items-center px-4 py-6 gap-4 overflow-x-hidden">

      {/* Soft colour blobs: a touch of play without clutter */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-0 overflow-hidden">
        <div className="absolute -top-24 -left-24 h-72 w-72 rounded-full bg-teal-200/50 blur-3xl" />
        <div className="absolute -top-16 -right-20 h-64 w-64 rounded-full bg-amber-200/50 blur-3xl" />
        <div className="absolute -bottom-24 left-1/3 h-72 w-72 rounded-full bg-pink-200/40 blur-3xl" />
      </div>

      <div className="relative z-10 w-full max-w-xl flex items-center justify-between">
        <motion.button
          onClick={onReset}
          whileTap={tap}
          className="bg-white/80 text-zuzu-teal font-extrabold text-lg px-4 py-2 rounded-full shadow-sm hover:bg-white transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-teal-200"
        >
          ← Back
        </motion.button>
        <span className="bg-amber-100 text-amber-700 font-extrabold text-base px-4 py-2 rounded-full">
          Age {age}
        </span>
      </div>

      {/* Ask / History switch. The Ask view is hidden, not removed, so an
          answer (or one still on its way) is there on coming back. */}
      <div role="group" aria-label="Choose a view" className="relative z-10 flex gap-1 rounded-full bg-white/80 p-1 shadow-sm">
        {(['ask', 'history'] as const).map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => switchView(v)}
            aria-pressed={view === v}
            className={`
              rounded-full px-5 py-2 text-base font-extrabold transition-colors
              focus:outline-none focus-visible:ring-4 focus-visible:ring-teal-200
              ${view === v ? 'bg-zuzu-teal text-white' : 'text-zuzu-teal hover:bg-teal-50'}
            `}
          >
            {v === 'ask' ? 'Ask' : `History${entries.length ? ` (${entries.length})` : ''}`}
          </button>
        ))}
      </div>

      {view === 'history' && (
        <div className="relative z-10 w-full max-w-xl">
          <SessionHistory entries={entries} />
        </div>
      )}

      <div className={`relative z-10 ${view === 'ask' ? '' : 'hidden'}`} aria-live="polite">
        <ZuZu expression={expression} size="small" />
        <span className="sr-only">
          {screenState === 'loading' ? 'ZuZu is thinking' : ''}
        </span>
      </div>

      <div className={`relative z-10 w-full max-w-xl flex-col gap-4 ${view === 'ask' ? 'flex' : 'hidden'}`}>

        <AnimatePresence mode="wait" initial={false}>
          {screenState === 'idle' ? (
            <motion.div
              key="ask"
              className="flex flex-col gap-3"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12, transition: { duration: 0.15 } }}
              transition={spring}
            >
              <div className="flex gap-2 items-stretch">
                <input
                  ref={inputRef}
                  // Remounts after the exit animation, so focus it on mount.
                  autoFocus
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="What do you want to know?"
                  maxLength={500}
                  className="
                    flex-1 min-w-0 text-lg sm:text-xl font-bold bg-white border-3 border-white
                    rounded-3xl px-4 sm:px-6 py-5 placeholder:text-slate-300 text-slate-700
                    shadow-[0_4px_0_0_#CCFBF1]
                    focus:outline-none focus:border-zuzu-teal-light
                    transition-colors duration-150
                  "
                />
                <motion.button
                  onClick={handleMystery}
                  title="Mystery question"
                  aria-label="Pick a random mystery question"
                  whileHover={{ rotate: -12 }}
                  whileTap={{ scale: 0.88, rotate: 180 }}
                  transition={spring}
                  className="
                    w-16 shrink-0 rounded-3xl bg-violet-100 text-3xl
                    flex items-center justify-center
                    shadow-[0_4px_0_0_#DDD6FE]
                    focus:outline-none focus-visible:ring-4 focus-visible:ring-violet-200
                  "
                >
                  🎲
                </motion.button>
              </div>
              <motion.button
                onClick={() => handleAsk()}
                disabled={!question.trim()}
                whileTap={question.trim() ? { y: 4, scale: 0.98 } : undefined}
                animate={{ scale: question.trim() ? 1 : 0.97 }}
                transition={spring}
                className={`
                  w-full font-black text-2xl px-8 py-5 rounded-3xl
                  transition-colors duration-150
                  focus:outline-none focus-visible:ring-4 focus-visible:ring-teal-300
                  ${question.trim()
                    ? 'bg-zuzu-teal text-white shadow-[0_6px_0_0_#0F766E] active:shadow-[0_2px_0_0_#0F766E]'
                    : 'bg-slate-200 text-slate-400 shadow-[0_6px_0_0_#CBD5E1] cursor-not-allowed'}
                `}
              >
                Ask ZuZu! ✨
              </motion.button>

              {/* Example questions: a way in for a child who doesn't know what to ask */}
              {unasked.length > 0 && (
                <div className="mt-3 flex flex-col gap-3">
                  <p className="text-center text-slate-500 font-bold text-base">Or try one of these:</p>
                  {unasked.map((q) => (
                    <motion.button
                      key={q}
                      type="button"
                      onClick={() => handleExample(q)}
                      aria-label={`Ask ZuZu: ${q}`}
                      whileHover={{ scale: 1.01 }}
                      whileTap={tap}
                      className="
                        w-full flex items-center gap-3 text-left
                        rounded-3xl bg-amber-100 shadow-[0_4px_0_0_#FDE68A]
                        px-5 py-3 text-amber-900 font-bold text-lg
                        focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-200
                      "
                    >
                      <span className="text-2xl shrink-0" aria-hidden="true">💡</span>
                      <span>{q}</span>
                    </motion.button>
                  ))}
                </div>
              )}
            </motion.div>
          ) : (
            // The child's question, as their speech bubble
            <motion.div
              key="asked"
              className="flex justify-end"
              initial={{ opacity: 0, x: 24, scale: 0.95 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={spring}
            >
              <div className="max-w-[90%] bg-zuzu-teal text-white rounded-3xl rounded-br-lg px-6 py-4 shadow-[0_4px_0_0_#0F766E]">
                <p className="text-xl font-bold">{question}</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {(screenState === 'answered' || screenState === 'error') && result && (
            <motion.div
              ref={answerRef}
              key="answer"
              className="flex flex-col gap-3"
              initial="hidden"
              animate="shown"
              exit={{ opacity: 0, transition: { duration: 0.15 } }}
              variants={{ shown: { transition: { staggerChildren: 0.12 } } }}
            >

              {/* ZuZu's answer, as its speech bubble */}
              <motion.div
                variants={rise}
                className={`
                  rounded-3xl rounded-tl-lg p-6
                  ${result.wasRedirected
                    ? 'bg-amber-50 border-2 border-amber-200'
                    : 'bg-white shadow-[0_4px_0_0_#CCFBF1]'}
                `}
              >
                {result.wasRedirected && (
                  <div className="flex items-center gap-2 mb-3">
                    <span className="text-2xl">💙</span>
                    <span className="text-amber-700 font-bold text-base">ZuZu says</span>
                  </div>
                )}
                <AnnotatedAnswer text={result.answer} logId={result.logId} />
              </motion.div>

              {/* Suggested follow-ups: each is asked as a new question when tapped */}
              {screenState === 'answered' && result.nextQuestions?.map((next) => (
                <motion.button
                  key={next}
                  variants={rise}
                  onClick={() => handleChip(next)}
                  aria-label={`Ask ZuZu: ${next}`}
                  whileHover={{ scale: 1.01 }}
                  whileTap={tap}
                  className="
                    w-full flex items-center gap-3 text-left
                    rounded-3xl bg-amber-100 shadow-[0_4px_0_0_#FDE68A]
                    px-5 py-3 text-amber-900 font-bold text-lg
                    focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-200
                  "
                >
                  <span className="text-2xl shrink-0" aria-hidden="true">💡</span>
                  <span>{next}</span>
                </motion.button>
              ))}

              {/* Feedback: only when there's a logId to attach it to */}
              {result.logId && (
                <motion.div variants={rise} className="flex flex-col gap-3">
                  <AnimatePresence mode="wait" initial={false}>
                    {feedbackState !== 'submitted' ? (
                      <motion.div key="thumbs" className="flex gap-3" exit={{ opacity: 0, scale: 0.95 }}>
                        <motion.button
                          onClick={handleThumbsUp}
                          whileTap={tap}
                          className="
                            flex-1 flex items-center justify-center gap-2
                            bg-white shadow-[0_4px_0_0_#CCFBF1] hover:bg-teal-50
                            text-slate-700 font-bold text-lg py-4 rounded-2xl
                            transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-teal-200
                          "
                          aria-label="Thumbs up — happy with the response"
                        >
                          <span className="text-2xl">👍</span>
                          <span>Helpful!</span>
                        </motion.button>

                        <motion.button
                          onClick={handleThumbsDown}
                          whileTap={tap}
                          aria-pressed={feedbackState === 'selecting-down'}
                          className={`
                            flex-1 flex items-center justify-center gap-2
                            text-slate-700 font-bold text-lg py-4 rounded-2xl
                            transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-orange-200
                            ${feedbackState === 'selecting-down'
                              ? 'bg-orange-100 shadow-[0_4px_0_0_#FDBA74]'
                              : 'bg-white shadow-[0_4px_0_0_#FFEDD5] hover:bg-orange-50'}
                          `}
                          aria-label="Thumbs down — not happy with the response"
                        >
                          <span className="text-2xl">👎</span>
                          <span>Not quite</span>
                        </motion.button>
                      </motion.div>
                    ) : (
                      <motion.p
                        key="thanks"
                        initial={{ opacity: 0, scale: 0.8 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={spring}
                        className="text-center text-slate-500 font-bold text-base py-1"
                      >
                        Thanks for the feedback! 💙
                      </motion.p>
                    )}
                  </AnimatePresence>

                  {/* Thumbs-down reason picker */}
                  <AnimatePresence initial={false}>
                    {feedbackState === 'selecting-down' && (
                      <motion.div
                        key="reasons"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.25, ease: 'easeOut' }}
                        className="overflow-hidden"
                      >
                        <div className="bg-orange-50 border-2 border-orange-200 rounded-3xl p-5 flex flex-col gap-4">
                          <p className="text-slate-700 font-bold text-lg text-center">
                            What wasn&apos;t great? <span className="text-slate-400 font-semibold text-base">(pick any)</span>
                          </p>
                          <div className="flex flex-col gap-2">
                            {DOWN_TAGS.map(tag => {
                              const selected = selectedTags.has(tag);
                              return (
                                <motion.button
                                  key={tag}
                                  onClick={() => toggleTag(tag)}
                                  whileTap={tap}
                                  className={`
                                    w-full text-left px-5 py-4 rounded-2xl font-semibold text-base
                                    border-2 transition-colors
                                    focus:outline-none focus-visible:ring-4 focus-visible:ring-orange-200
                                    ${selected
                                      ? 'bg-orange-400 border-orange-400 text-white'
                                      : 'bg-white border-orange-200 text-slate-700 hover:border-orange-400 hover:bg-orange-100'}
                                  `}
                                >
                                  {selected ? '✓ ' : ''}{tag}
                                </motion.button>
                              );
                            })}
                          </div>
                          <motion.button
                            onClick={handleDone}
                            whileTap={{ y: 3, scale: 0.98 }}
                            className="
                              w-full bg-orange-400 text-white font-extrabold text-lg py-4 rounded-2xl
                              shadow-[0_4px_0_0_#EA580C] active:shadow-[0_1px_0_0_#EA580C]
                              focus:outline-none focus-visible:ring-4 focus-visible:ring-orange-300
                            "
                          >
                            Done
                          </motion.button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              )}

              {/* Offered once per question, and the question is kept */}
              {screenState === 'error' && failedAsk && (
                <motion.button
                  variants={rise}
                  onClick={handleTryAgain}
                  whileTap={{ y: 4, scale: 0.98 }}
                  className="
                    w-full bg-zuzu-teal text-white font-black text-2xl px-8 py-5 rounded-3xl
                    shadow-[0_6px_0_0_#0F766E] active:shadow-[0_2px_0_0_#0F766E]
                    focus:outline-none focus-visible:ring-4 focus-visible:ring-teal-300
                  "
                >
                  Try again 🔁
                </motion.button>
              )}

              {/* Ask another */}
              <motion.button
                variants={rise}
                onClick={handleAskAnother}
                whileTap={{ y: 4, scale: 0.98 }}
                className="
                  w-full bg-zuzu-teal-bg text-zuzu-teal-dark font-black text-xl
                  px-6 py-4 rounded-3xl shadow-[0_5px_0_0_#5EEAD4] active:shadow-[0_1px_0_0_#5EEAD4]
                  focus:outline-none focus-visible:ring-4 focus-visible:ring-teal-200
                "
              >
                Ask another question 🔄
              </motion.button>

            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Footer */}
      <footer className="relative z-10 mt-auto pt-2 pb-1 flex items-center justify-center gap-5">
        {/* New tab: leaving this screen would end the session. */}
        <Link
          href="/privacy#from-ask"
          target="_blank"
          className="text-slate-400 hover:text-zuzu-teal text-sm font-semibold transition-colors focus:outline-none focus:underline"
        >
          Privacy Policy
        </Link>
        <span className="text-slate-300 text-sm">·</span>
        <button
          onClick={() => setShowFeedback(true)}
          className="text-slate-400 hover:text-zuzu-teal text-sm font-semibold transition-colors focus:outline-none focus:underline"
        >
          💬 Parent Feedback
        </button>
      </footer>

      {showFeedback && <ParentFeedbackModal onClose={() => setShowFeedback(false)} />}

    </div>
  );
}

// ── Motion presets ──────────────────────────────────────────────────────────
const spring = { type: 'spring' as const, stiffness: 400, damping: 28 };
const tap = { scale: 0.95 };
const rise = {
  hidden: { opacity: 0, y: 20, scale: 0.97 },
  shown: { opacity: 1, y: 0, scale: 1, transition: spring },
};
