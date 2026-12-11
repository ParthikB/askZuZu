import { useState } from 'react';
import AnnotatedAnswer from './AnnotatedAnswer';

/** One question and the answer ZuZu gave, as the child saw them. */
export interface HistoryEntry {
  question: string;
  answer: string;
  wasRedirected: boolean;
  logId: number | null;
}

/**
 * Everything asked since the child picked an age, newest first. Only the
 * questions show; tapping one opens or closes its answer. The list is
 * held in memory by AskScreen, so it resets with the session.
 */
export default function SessionHistory({ entries }: { entries: HistoryEntry[] }) {
  if (entries.length === 0) {
    return (
      <div className="rounded-3xl bg-white shadow-[0_4px_0_0_#CCFBF1] p-8 text-center">
        <p className="text-4xl mb-3" aria-hidden="true">📖</p>
        <p className="text-slate-700 text-xl font-bold">Nothing here yet!</p>
        <p className="text-slate-500 text-lg font-semibold mt-1">
          Ask ZuZu something and it will show up here.
        </p>
      </div>
    );
  }

  return (
    <ol className="flex flex-col gap-4">
      {entries.map((entry, i) => (
        // Entries are only added at the front, so count from the end for a stable key.
        <HistoryItem key={entries.length - i} id={entries.length - i} entry={entry} />
      ))}
    </ol>
  );
}

function HistoryItem({ id, entry }: { id: number; entry: HistoryEntry }) {
  const [open, setOpen] = useState(false);
  const answerId = `history-answer-${id}`;

  return (
    <li className="flex flex-col gap-3">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={answerId}
        className="
          w-full flex items-center justify-between gap-3 text-left
          bg-zuzu-teal text-white text-lg font-bold rounded-3xl px-6 py-4
          shadow-[0_4px_0_0_#0F766E]
          focus:outline-none focus-visible:ring-4 focus-visible:ring-teal-300
        "
      >
        <span className="min-w-0 break-words">{entry.question}</span>
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className={`h-6 w-6 shrink-0 transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      <div
        id={answerId}
        hidden={!open}
        className={`rounded-3xl p-6 ${
          entry.wasRedirected
            ? 'bg-amber-50 border-2 border-amber-200'
            : 'bg-white shadow-[0_4px_0_0_#CCFBF1]'
        }`}
      >
        <AnnotatedAnswer text={entry.answer} logId={entry.logId} />
      </div>
    </li>
  );
}
