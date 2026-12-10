import AnnotatedAnswer from './AnnotatedAnswer';

/** One question and the answer ZuZu gave, as the child saw them. */
export interface HistoryEntry {
  question: string;
  answer: string;
  wasRedirected: boolean;
  logId: number | null;
}

/**
 * Everything asked since the child picked an age, newest first. The list is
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
    <ol className="flex flex-col gap-8">
      {entries.map((entry, i) => (
        // Entries are only added at the front, so count from the end for a stable key.
        <li key={entries.length - i} className="flex flex-col gap-3">
          <div className="flex justify-end">
            <p className="max-w-[90%] break-words bg-zuzu-teal text-white text-xl font-bold rounded-3xl rounded-br-lg px-6 py-4 shadow-[0_4px_0_0_#0F766E]">
              {entry.question}
            </p>
          </div>
          <div
            className={`rounded-3xl rounded-tl-lg p-6 ${
              entry.wasRedirected
                ? 'bg-amber-50 border-2 border-amber-200'
                : 'bg-white shadow-[0_4px_0_0_#CCFBF1]'
            }`}
          >
            <AnnotatedAnswer text={entry.answer} logId={entry.logId} />
          </div>
        </li>
      ))}
    </ol>
  );
}
