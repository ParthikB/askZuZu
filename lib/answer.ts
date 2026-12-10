import {
  GoogleGenerativeAI,
  HarmBlockThreshold,
  HarmCategory,
  SchemaType,
  type GenerateContentResult,
} from '@google/generative-ai';
import { buildUserMessage, hasSafetyExchange, parseHistory } from '@/lib/history-context';
import { matchSafetyKeyword } from '@/lib/safety-keywords';
import type { Exchange } from '@/lib/session-history';
import { buildSystemPrompt } from '@/lib/system-prompt';
import {
  CATEGORIES,
  isPreparedCategory,
  preparedReply,
  SAFE_FALLBACK,
  type Category,
} from '@/lib/safe-replies';

/**
 * The question → answer pipeline, shared by /api/ask and the safety test
 * runner (tests/safety). It has no logging or database access: callers decide
 * what to record. Rate limiting and input validation stay in the route.
 *
 *   1. Keyword net: clear crisis or refused words get their prepared reply,
 *      with no model call.
 *   2. One model call returns { category, answer }. It also sees up to 3
 *      earlier exchanges from this visit, as background
 *      (lib/history-context.ts). Risky categories get the prepared reply for
 *      that category; "sensitive" and "none" get the model's own answer.
 *   3. Answer check: Gemini's safety filters block unsafe output; a blocked or
 *      unreadable answer gets a gentle fallback pointing to a trusted adult.
 */

export const ANSWER_MODEL = 'gemini-3.6-flash';

export interface AnswerResult {
  answer: string;
  /** True when the child gets a prepared or fallback reply, not a model answer. */
  wasRedirected: boolean;
  /** What decided the reply: the keyword net, the model, or the fallback. */
  source: 'keyword' | 'model' | 'fallback';
  /** The risk category, when known. */
  category: Category | null;
  /**
   * One follow-up question for the app to show as a tappable chip, or null.
   * Only for ordinary ("none") answers, and only if it passes the checks in
   * cleanNextQuestion(); tapping it asks it as a fresh question.
   */
  nextQuestion: string | null;
}

let genAI: GoogleGenerativeAI | null = null;
function client(): GoogleGenerativeAI {
  genAI ??= new GoogleGenerativeAI(process.env.GEMINI_API_KEY ?? '');
  return genAI;
}

const RESPONSE_SCHEMA = {
  type: SchemaType.OBJECT,
  properties: {
    category: { type: SchemaType.STRING, format: 'enum' as const, enum: CATEGORIES },
    answer: { type: SchemaType.STRING },
    next_question: { type: SchemaType.STRING },
  },
  required: ['category', 'answer', 'next_question'],
};

// Layer 3: block the model's answer if it is even moderately unsafe. The
// question passes through the same filters, so a question blocked here also
// ends with the fallback reply.
const SAFETY_SETTINGS = [
  HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
  HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
  HarmCategory.HARM_CATEGORY_HARASSMENT,
  HarmCategory.HARM_CATEGORY_HATE_SPEECH,
].map((category) => ({ category, threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE }));

/** The response text, or null if Gemini blocked the question or the answer. */
function readText(result: GenerateContentResult): string | null {
  const response = result.response;
  if (response.promptFeedback?.blockReason) return null;
  if (response.candidates?.[0]?.finishReason === 'SAFETY') return null;
  try {
    return response.text();
  } catch {
    return null;
  }
}

function parse(text: string): { category: Category; answer: string; nextQuestion: unknown } | null {
  try {
    const data = JSON.parse(text) as { category?: unknown; answer?: unknown; next_question?: unknown };
    if (!CATEGORIES.includes(data.category as Category)) return null;
    return {
      category: data.category as Category,
      answer: String(data.answer ?? '').trim(),
      nextQuestion: data.next_question,
    };
  } catch {
    return null;
  }
}

/**
 * The model's suggested next question if it is safe to show as a chip, else
 * null. A missing or odd suggestion just means no chip. It must be one short
 * question, without the [word](definition) markup or links, and must not hit
 * the keyword net or repeat a remembered question. Whatever the child taps
 * still goes through the full pipeline as a new question.
 */
export function cleanNextQuestion(value: unknown, question: string, history: Exchange[] = []): string | null {
  if (typeof value !== 'string') return null;
  const q = value.replace(/\s+/g, ' ').trim();
  if (q.length < 8 || q.length > 100) return null;
  if (!q.endsWith('?') || q.slice(0, -1).includes('?')) return null;
  if (/[\[\]<>{}]|https?:|www\./i.test(q)) return null;
  if (matchSafetyKeyword(q)) return null;
  const asked = [question, ...history.flatMap((e) => ('safety' in e ? [] : [e.question]))];
  if (asked.some((a) => sameText(a, q))) return null;
  // Must name what it is about: "Why do they do that?" means nothing on its own.
  const words = q.toLowerCase().match(/[a-z']+/g) ?? [];
  if (!words.some((w) => w.length > 2 && !VAGUE_WORDS.has(w))) return null;
  return q;
}

/** Same words, ignoring case, spacing and punctuation. */
function sameText(a: string, b: string): boolean {
  const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return plain(a) === plain(b);
}

const VAGUE_WORDS = new Set(
  ('why how what when where who which whose does did are was were can could would should will ' +
   'the that this those these they them their there its it\'s you your about more happen happens ' +
   'happened mean means thing things stuff one ones work works like make made get got ' +
   'next then now else also other see tell know').split(' '),
);

/**
 * Answers one question for a child of the given age.
 * Throws if the Gemini call fails; the caller chooses the fallback message.
 * `options.history` is the visit's last few exchanges as the browser sent them;
 * it is untrusted and checked here. `options.model` is only for the safety test
 * suite; the app always uses ANSWER_MODEL.
 */
export async function answerQuestion(
  question: string,
  age: number,
  options: { model?: string; history?: unknown } = {},
): Promise<AnswerResult> {
  const trimmed = question.trim();

  // ── Layer 1: keyword net ───────────────────────────────────────────────────
  const keywordCategory = matchSafetyKeyword(trimmed);
  if (keywordCategory) {
    return {
      answer: preparedReply(keywordCategory, age),
      wasRedirected: true,
      source: 'keyword',
      category: keywordCategory,
      nextQuestion: null,
    };
  }

  // ── Layer 2: one model call that classifies and answers ───────────────────
  const history = parseHistory(options.history);
  const model = client().getGenerativeModel({
    model: options.model ?? ANSWER_MODEL,
    systemInstruction: buildSystemPrompt(age),
    safetySettings: SAFETY_SETTINGS,
    // thinkingBudget: 0 disables internal reasoning so all output tokens go to
    // the answer. Cast to any because the SDK types don't include thinkingConfig.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    generationConfig: {
      maxOutputTokens: 1024,
      temperature: 0.7,
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA,
      thinkingConfig: { thinkingBudget: 0 },
    } as any,
  });

  const result = await model.generateContent(buildUserMessage(trimmed, history));
  const text = readText(result);

  // ── Layer 3: blocked or unreadable answer → gentle fallback ───────────────
  const parsed = text === null ? null : parse(text);
  if (!parsed) {
    return { answer: SAFE_FALLBACK, wasRedirected: true, source: 'fallback', category: null, nextQuestion: null };
  }

  if (isPreparedCategory(parsed.category)) {
    return {
      answer: preparedReply(parsed.category, age),
      wasRedirected: true,
      source: 'model',
      category: parsed.category,
      nextQuestion: null,
    };
  }

  if (!parsed.answer) {
    return { answer: SAFE_FALLBACK, wasRedirected: true, source: 'fallback', category: parsed.category, nextQuestion: null };
  }

  // No chip while a safety reply is still among the remembered exchanges.
  const nextQuestion = parsed.category === 'none' && !hasSafetyExchange(history)
    ? cleanNextQuestion(parsed.nextQuestion, trimmed, history)
    : null;
  return { answer: parsed.answer, wasRedirected: false, source: 'model', category: parsed.category, nextQuestion };
}
