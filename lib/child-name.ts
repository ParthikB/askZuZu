import { matchSafetyKeyword } from '@/lib/safety-keywords';

/**
 * The child's first name, remembered for one session if they offer it.
 *
 * The model picks it out of the message, the browser holds it in memory and
 * sends it back with each question. Both directions are untrusted, so it must
 * be one short word that could be a name. ZuZu never asks for it.
 */

// One word in any script, with at most one hyphen or apostrophe (Anne-Marie,
// D'Arcy), so it can't carry a sentence. Built with RegExp because the
// TypeScript target predates \p{…} literals.
const NAME_SHAPE = new RegExp("^(?:[\\p{L}\\p{M}]{2,15}|[\\p{L}\\p{M}]{1,15}[-'’][\\p{L}\\p{M}]{1,12})$", 'u');

// Not a complete list: the prompt also tells the model to skip joke names.
const NOT_NAMES = new Set(
  ('poop poo pee fart butt bum ass arse shit crap fuck fucker bitch bastard dick cock penis vagina ' +
   'boob boobs sex sexy slut whore nazi hitler idiot stupid loser zuzu system admin').split(' '),
);

/** The name, tidied ("riya" → "Riya"), or null if it isn't a plausible one. */
export function cleanFirstName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.normalize('NFC').trim();
  if (!NAME_SHAPE.test(name)) return null;
  if (NOT_NAMES.has(name.toLowerCase()) || matchSafetyKeyword(name)) return null;
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** A name the model found, kept only if the child really typed it just now. */
export function nameFromMessage(value: unknown, message: string): string | null {
  const name = cleanFirstName(value);
  return name && wholeWord(name, 'iu').test(message.normalize('NFC')) ? name : null;
}

/** For the usage log: ZuZu's text without the child's name. */
export function withoutName(text: string, name: string | null): string {
  return name ? text.normalize('NFC').replace(wholeWord(name, 'gu'), '(name)') : text;
}

function wholeWord(name: string, flags: string): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{M}])${name}(?![\\p{L}\\p{M}])`, flags);
}
