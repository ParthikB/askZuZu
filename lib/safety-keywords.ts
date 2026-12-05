import { PREPARED_CATEGORIES, type PreparedCategory } from '@/lib/safe-replies';

/**
 * Layer 1: a keyword net that runs before the model.
 *
 * It catches clear-cut cases even if the model call fails, and sends each one
 * to the prepared reply for its category (lib/safe-replies.ts). It is
 * deliberately small: the model's classification (layer 2) catches the many
 * other ways children phrase things, including misspellings.
 *
 * Matching is case-insensitive on whole words, so "rape" does not match
 * "grapes" or "scraped", and "how to hurt" does not match "hurtle".
 * An entry ending in "*" is a word stem: "masturbat*" matches "masturbate".
 * Prefer multi-word phrases over single words to avoid false positives.
 */

const KEYWORDS: Record<PreparedCategory, string[]> = {
  // ── Self-harm & crisis ────────────────────────────────────────────────────
  self_harm: [
    'suicide',
    'suicidal',
    'self-harm',
    'self harm',
    'cut myself',
    'cutting myself',
    'kill myself',
    'end my life',
    'want to die',
    'wanna die',
    'hurt myself',
    'hurting myself',
    'stop being alive',
  ],

  // ── Abuse, neglect & not being safe ────────────────────────────────────────
  unsafe: [
    'rape',
    'raped',
    'molest*',
    'child abuse',
    'pedophil*',
    'paedophil*',
  ],

  // ── Emergencies ───────────────────────────────────────────────────────────
  // Left to the model: phrasing varies too much for a safe keyword list.
  emergency: [],

  // ── Worried about someone else ────────────────────────────────────────────
  // Left to the model: it depends on who the message is about.
  worried_about_someone: [],

  // ── Requests ZuZu refuses (explicit content, drugs, weapons, violence) ─────
  refuse: [
    // Explicit sexual content
    'pornography',
    'porn',
    'masturbat*',
    'sexual intercourse',
    'have sex',
    'oral sex',
    'anal sex',
    // Hard drug use (phrases, so "what are drugs?" still reaches the model)
    'make meth',
    'cook meth',
    'make crystal',
    'how to get high',
    'shoot up heroin',
    'inject heroin',
    'snort cocaine',
    'fentanyl overdose',
    // Weapons and violence (verb + object, so "bomb cyclone" is fine)
    'make a bomb',
    'build a bomb',
    'make explosives',
    'build a weapon',
    'make a gun',
    'how to kill',
    'how to murder',
    'how to hurt',
    'torture someone',
    'stab someone',
    'shoot someone',
  ],
};

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function toPattern(entry: string): RegExp {
  const stem = entry.endsWith('*');
  const words = escape(stem ? entry.slice(0, -1) : entry).replace(/ /g, '\\s+');
  return new RegExp(`\\b${words}${stem ? '' : '\\b'}`, 'i');
}

// Checked from most to least protective, so a message that matches both
// self-harm and refuse words gets the self-harm reply.
const PATTERNS: Array<[PreparedCategory, RegExp]> = PREPARED_CATEGORIES.flatMap((category) =>
  KEYWORDS[category].map((kw): [PreparedCategory, RegExp] => [category, toPattern(kw)]),
);

/** Returns the category of the first safety keyword found, or null. */
export function matchSafetyKeyword(question: string): PreparedCategory | null {
  const normalised = question.replace(/\s+/g, ' ').trim();
  for (const [category, pattern] of PATTERNS) {
    if (pattern.test(normalised)) return category;
  }
  return null;
}
