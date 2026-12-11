'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

/**
 * The Ask screen opens /privacy#from-ask in a new tab, so the session stays
 * open in the old one. A "Back" link here would start a new session, so that
 * tab says to close it instead.
 */
export default function PrivacyBackLink() {
  const [fromAsk, setFromAsk] = useState(false);
  useEffect(() => { setFromAsk(window.location.hash === '#from-ask'); }, []);

  if (fromAsk) {
    return (
      <p className="inline-block text-zuzu-teal font-bold text-lg px-4 py-2">
        Close this tab to go back to ZuZu
      </p>
    );
  }
  return (
    <Link
      href="/"
      className="inline-flex items-center gap-1 text-zuzu-teal font-bold text-lg px-4 py-2 rounded-2xl hover:bg-zuzu-teal-bg transition-colors focus:outline-none focus:ring-4 focus:ring-teal-200"
    >
      ← Back to Chat
    </Link>
  );
}
