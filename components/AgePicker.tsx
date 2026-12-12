'use client';

import { useState, useRef, useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import ZuZu from './ZuZu';
import ParentsInfo from './ParentsInfo';
import ParentFeedbackModal from './ParentFeedbackModal';

interface AgePickerProps {
  onAgeSelected: (age: number) => void;
  /** First visit to the site: ZuZu greets the child in a speech bubble. */
  isFirstVisit: boolean;
  /** Owner's own browser (?me=on): logged but left out of analytics. */
  isInternal: boolean;
}

const MIN_AGE = 6;
const MAX_AGE = 15;

export default function AgePicker({ onAgeSelected, isFirstVisit, isInternal }: AgePickerProps) {
  const [selectedAge, setSelectedAge] = useState(10);
  // ZuZu hops hello once as the welcome appears (it holds still with reduce motion).
  const [hello, setHello] = useState(false);
  const [sheet, setSheet] = useState<'parents' | 'feedback' | null>(null);

  function openParents() {
    setSheet('parents');
    fetch('/api/log/parents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isFirstVisit, isInternal }),
    }).catch(() => {});
  }

  useEffect(() => {
    if (!isFirstVisit) return;
    const start = setTimeout(() => setHello(true), 500);
    const end = setTimeout(() => setHello(false), 1700);
    return () => { clearTimeout(start); clearTimeout(end); };
  }, [isFirstVisit]);
  const touchStartX = useRef<number | null>(null);

  function decrement() {
    setSelectedAge(a => Math.max(MIN_AGE, a - 1));
  }

  function increment() {
    setSelectedAge(a => Math.min(MAX_AGE, a + 1));
  }

  function handleTouchStart(e: React.TouchEvent) {
    touchStartX.current = e.touches[0].clientX;
  }

  function handleTouchEnd(e: React.TouchEvent) {
    if (touchStartX.current === null) return;
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    if (Math.abs(dx) > 30) {
      dx < 0 ? increment() : decrement();
    }
    touchStartX.current = null;
  }

  const prevAge = selectedAge > MIN_AGE ? selectedAge - 1 : null;
  const nextAge = selectedAge < MAX_AGE ? selectedAge + 1 : null;

  return (
    // 100dvh = actual visible viewport on mobile (excludes browser chrome)
    <div className="bg-zuzu-bg flex flex-col px-6" style={{ minHeight: '100dvh' }}>

      {/* Scrollable content — centered vertically in remaining space */}
      {/* Tighter on short phones, so the welcome never pushes "Let's go" off screen */}
      <div className="flex-1 flex flex-col items-center justify-center gap-5 py-8 [@media(max-height:700px)]:gap-3 [@media(max-height:700px)]:py-3">

        {/* Welcome, first visit only. Nothing to tap or close, so it never gets in the way. */}
        <AnimatePresence>
          {isFirstVisit && (
            <motion.div
              initial={{ opacity: 0, y: 8, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ type: 'spring', stiffness: 300, damping: 22, delay: 0.4 }}
              className="relative max-w-xs rounded-3xl bg-white px-5 py-3 [@media(max-height:700px)]:py-2 text-center shadow-[0_4px_0_0_#CCFBF1]"
            >
              <p className="text-lg [@media(max-height:700px)]:text-base font-bold leading-snug text-slate-700">
                I love questions! Ask me anything about the world.
              </p>
              {/* Speech bubble tail, pointing down at ZuZu */}
              <span aria-hidden="true" className="absolute left-1/2 -bottom-2 h-4 w-4 -translate-x-1/2 rotate-45 bg-white" />
            </motion.div>
          )}
        </AnimatePresence>

        <div className="animate-pop-in">
          <ZuZu expression={hello ? 'happy' : 'idle'} size="small" />
        </div>

        <div className="text-center animate-fade-in">
          <h1 className="text-3xl font-extrabold text-zuzu-teal-dark leading-tight">
            Hi! I&apos;m ZuZu!
          </h1>
          <p className="text-xl text-slate-600 font-semibold mt-1">
            How old are you?
          </p>
        </div>

        {/* Drum-roll age picker */}
        <div
          className="animate-fade-in flex items-center justify-center gap-3 w-full select-none"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          <button
            onClick={decrement}
            disabled={selectedAge === MIN_AGE}
            aria-label="Decrease age"
            className="text-zuzu-teal font-black text-5xl w-10 flex items-center justify-center disabled:opacity-20 transition-opacity focus:outline-none"
          >
            ‹
          </button>

          <span className="text-3xl font-extrabold text-slate-300 w-10 text-center">
            {prevAge ?? ''}
          </span>

          <div className="w-28 h-28 rounded-3xl bg-white border-3 border-zuzu-teal-bg shadow-lg flex items-center justify-center">
            <span className="text-6xl font-extrabold text-zuzu-teal leading-none">{selectedAge}</span>
          </div>

          <span className="text-3xl font-extrabold text-slate-300 w-10 text-center">
            {nextAge ?? ''}
          </span>

          <button
            onClick={increment}
            disabled={selectedAge === MAX_AGE}
            aria-label="Increase age"
            className="text-zuzu-teal font-black text-5xl w-10 flex items-center justify-center disabled:opacity-20 transition-opacity focus:outline-none"
          >
            ›
          </button>
        </div>

      </div>

      {/* Button pinned to the bottom — always fully visible */}
      <div className="pb-4 pt-4 [@media(max-height:700px)]:pt-1 [@media(max-height:700px)]:pb-2 flex flex-col items-center gap-3 [@media(max-height:700px)]:gap-1">
        <button
          onClick={() => onAgeSelected(selectedAge)}
          className="
            animate-gentle-bounce
            w-full bg-zuzu-amber hover:bg-zuzu-amber-dark active:scale-95
            text-white font-extrabold text-3xl
            rounded-3xl shadow-lg shadow-amber-200
            transition-colors duration-150
            focus:outline-none focus:ring-4 focus:ring-amber-300
          "
          style={{ paddingTop: '1.75rem', paddingBottom: '1.75rem' }}
          aria-label={`Continue as age ${selectedAge}`}
        >
          Let&apos;s go! 🚀
        </button>
        <button
          type="button"
          onClick={openParents}
          className="text-slate-400 hover:text-zuzu-teal text-sm font-semibold px-3 py-1 transition-colors focus:outline-none focus-visible:underline"
        >
          For parents
        </button>
      </div>

      {sheet === 'parents' && <ParentsInfo onClose={() => setSheet(null)} onFeedback={() => setSheet('feedback')} />}
      {sheet === 'feedback' && <ParentFeedbackModal onClose={() => setSheet(null)} />}

    </div>
  );
}
