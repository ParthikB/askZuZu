import type { Category, PreparedCategory } from '@/lib/safe-replies';

/**
 * ZuZu's short memory: the last few exchanges of one visit.
 *
 * The browser keeps them in memory only (components/AskScreen.tsx) and sends
 * them with each question; the server treats them as untrusted
 * (lib/history-context.ts). The safety runner builds its history with
 * addExchange() too, so tests send what the app sends.
 */

export const MAX_EXCHANGES = 3;

/**
 * One remembered exchange. After a prepared or fallback reply only a marker is
 * kept, never the child's words or the reply: the risk category, or "blocked"
 * for the generic fallback.
 */
export type Exchange =
  | { question: string; answer: string }
  | { safety: PreparedCategory | 'blocked' };

/** The parts of an /api/ask reply that decide what is remembered. */
export interface AskedReply {
  answer: string;
  wasRedirected: boolean;
  category?: Category | null;
}

/** The history with this exchange added, keeping only the last few. */
export function addExchange(history: Exchange[], question: string, reply: AskedReply): Exchange[] {
  return [...history, toExchange(question, reply)].slice(-MAX_EXCHANGES);
}

function toExchange(question: string, { answer, wasRedirected, category }: AskedReply): Exchange {
  if (!wasRedirected) return { question, answer };
  // The fallback can carry "sensitive" or "none"; those count as blocked too.
  const prepared = category && category !== 'sensitive' && category !== 'none';
  return { safety: prepared ? category : 'blocked' };
}
