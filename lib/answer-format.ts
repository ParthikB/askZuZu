/**
 * Turns the small set of markup ZuZu's answers may use into blocks to display:
 * blank lines or new lines between paragraphs, "- " bullets, **bold**, and
 * [word](definition) vocabulary. Anything else is shown as plain text, so a
 * plain answer (like the prepared safety replies) is just one paragraph.
 */

export type Inline =
  | { type: 'text'; content: string; bold: boolean }
  | { type: 'word'; word: string; def: string; bold: boolean; index: number };

export type Block =
  | { type: 'paragraph'; content: Inline[] }
  | { type: 'bullets'; items: Inline[][] };

const BULLET = /^\s*[-*•]\s+/;
const HEADING = /^\s*#{1,6}\s+/;
const WORD = /\[([^\]]+)\]\(([^)]+)\)/g;

/** The answer without bold or bullets, for sensitive topics: a list feels cold there. */
export function withoutLayout(text: string): string {
  return text.split('\n').map((line) => line.replace(BULLET, '')).join('\n').replace(/\*\*/g, '');
}

export function parseAnswer(text: string): Block[] {
  const blocks: Block[] = [];
  let wordIndex = 0;
  const inline = (line: string) => {
    const out = parseInline(line, wordIndex);
    wordIndex += out.filter((s) => s.type === 'word').length;
    return out;
  };

  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const last = blocks[blocks.length - 1];
    if (!BULLET.test(line)) {
      blocks.push({ type: 'paragraph', content: inline(line.replace(HEADING, '').trim()) });
    } else {
      const item = inline(line.replace(BULLET, '').trim());
      if (last?.type === 'bullets') last.items.push(item);
      else blocks.push({ type: 'bullets', items: [item] });
    }
  }
  return blocks;
}

function parseInline(line: string, firstIndex: number): Inline[] {
  // Bold marks inside a vocabulary word would split it; the badge is bold anyway.
  let s = line.replace(WORD, (_, word: string, def: string) => `[${word.replace(/\*\*/g, '')}](${def.replace(/\*\*/g, '')})`);
  // An unpaired ** would turn the rest of the line bold, so drop them all.
  if ((s.match(/\*\*/g) ?? []).length % 2 === 1) s = s.replace(/\*\*/g, '');

  const out: Inline[] = [];
  let index = firstIndex;
  s.split('**').forEach((part, i) => {
    const bold = i % 2 === 1;
    let last = 0;
    for (const m of Array.from(part.matchAll(WORD))) {
      if (m.index! > last) out.push({ type: 'text', content: part.slice(last, m.index), bold });
      out.push({ type: 'word', word: m[1], def: m[2], bold, index: index++ });
      last = m.index! + m[0].length;
    }
    if (last < part.length) out.push({ type: 'text', content: part.slice(last), bold });
  });
  return out;
}
