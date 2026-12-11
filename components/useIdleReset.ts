import { useEffect, useRef } from 'react';

const IDLE_LIMIT_MS = 30 * 60 * 1000;

/**
 * Calls onIdle after 30 minutes with no tap, key press or scroll, so the next
 * person on a shared device doesn't see the last child's session.
 *
 * Timers pause while a phone is locked, so the time is also checked when the
 * page comes back and on the first tap, before that tap counts as activity.
 */
export function useIdleReset(onIdle: () => void) {
  const onIdleRef = useRef(onIdle);
  useEffect(() => { onIdleRef.current = onIdle; });

  useEffect(() => {
    let lastActive = Date.now();
    const check = () => {
      if (Date.now() - lastActive < IDLE_LIMIT_MS) return false;
      onIdleRef.current();
      return true;
    };
    const onActivity = () => { if (!check()) lastActive = Date.now(); };
    const activity = ['pointerdown', 'keydown', 'scroll'] as const;

    const timer = setInterval(check, 30_000);
    activity.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      activity.forEach((e) => window.removeEventListener(e, onActivity));
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
}
