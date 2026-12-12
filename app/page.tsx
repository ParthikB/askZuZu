'use client';

import { useState, useEffect, useRef } from 'react';
import AgePicker from '@/components/AgePicker';
import AskScreen from '@/components/AskScreen';
import { MotionConfig } from 'motion/react';

type AppScreen = 'age-picker' | 'ask';

export default function Home() {
  const [screen, setScreen] = useState<AppScreen>('age-picker');
  const [age, setAge] = useState<number>(10);
  // In-memory session token — resets on page refresh, never stored persistently.
  const [sessionToken] = useState<string>(() => crypto.randomUUID());
  // Owner/testing mode: visit /?me=on once to mark this browser, /?me=off to
  // clear it. Marked visits and questions are still logged, with
  // is_internal = true, so analytics can leave them out.
  const [isInternal, setIsInternal] = useState(false);
  // No zuzu_visited yet when this page load began (logged with "For parents" opens).
  const [isFirstVisit, setIsFirstVisit] = useState(false);
  // React runs effects twice in development; the visit must be read and logged once.
  const started = useRef(false);

  // Session tracker — fires on every load to capture repeat rate.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const url = new URL(window.location.href);
    const me = url.searchParams.get('me');
    if (me === 'on') localStorage.setItem('zuzu_internal', 'true');
    if (me === 'off') localStorage.removeItem('zuzu_internal');
    if (me !== null) {
      url.searchParams.delete('me');
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
    const internal = localStorage.getItem('zuzu_internal') === 'true';
    setIsInternal(internal);

    const isRepeat = !!localStorage.getItem('zuzu_visited');
    setIsFirstVisit(!isRepeat);
    if (!isRepeat) {
      localStorage.setItem('zuzu_visited', 'true');
      fetch('/api/log/open', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isInternal: internal }),
      }).catch(() => {});
    }
    fetch('/api/log/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isRepeat, isInternal: internal, sessionToken }),
    }).catch(() => {});
    // sessionToken never changes; it is created once with this page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleAgeSelected(selectedAge: number) {
    setAge(selectedAge);
    setScreen('ask');
  }

  const badge = isInternal ? (
    <div
      className="fixed bottom-3 left-3 z-50 rounded-full bg-slate-800/80 px-3 py-1 text-xs font-semibold text-white"
      title="This browser is marked as yours (?me=on). Visit /?me=off to undo."
    >
      Testing mode · not counted
    </div>
  ) : null;

  if (screen === 'ask') {
    return (
      <MotionConfig reducedMotion="user">
        {badge}
        <AskScreen age={age} sessionToken={sessionToken} isInternal={isInternal} onReset={() => setScreen('age-picker')} />
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      {badge}
      <AgePicker onAgeSelected={handleAgeSelected} isFirstVisit={isFirstVisit} isInternal={isInternal} />
    </MotionConfig>
  );
}
