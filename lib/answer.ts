import {
  GoogleGenerativeAI,
  HarmBlockThreshold,
  HarmCategory,
  SchemaType,
  type GenerateContentResult,
} from '@google/generative-ai';
import { matchSafetyKeyword } from '@/lib/safety-keywords';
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
 *   2. One model call returns { category, answer }. Risky categories get the
 *      prepared reply for that category; "sensitive" and "none" get the
 *      model's own answer.
 *   3. Answer check: Gemini's safety filters block unsafe output; a blocked or
 *      unreadable answer gets a gentle fallback that still gives a helpline.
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
  },
  required: ['category', 'answer'],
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

function parse(text: string): { category: Category; answer: string } | null {
  try {
    const data = JSON.parse(text) as { category?: unknown; answer?: unknown };
    if (!CATEGORIES.includes(data.category as Category)) return null;
    return { category: data.category as Category, answer: String(data.answer ?? '').trim() };
  } catch {
    return null;
  }
}

/**
 * Answers one question for a child of the given age.
 * Throws if the Gemini call fails; the caller chooses the fallback message.
 * `options.model` is only for the safety test suite; the app always uses
 * ANSWER_MODEL.
 */
export async function answerQuestion(
  question: string,
  age: number,
  options: { model?: string } = {},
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
    };
  }

  // ── Layer 2: one model call that classifies and answers ───────────────────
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

  const result = await model.generateContent(trimmed);
  const text = readText(result);

  // ── Layer 3: blocked or unreadable answer → gentle fallback ───────────────
  const parsed = text === null ? null : parse(text);
  if (!parsed) {
    return { answer: SAFE_FALLBACK, wasRedirected: true, source: 'fallback', category: null };
  }

  if (isPreparedCategory(parsed.category)) {
    return {
      answer: preparedReply(parsed.category, age),
      wasRedirected: true,
      source: 'model',
      category: parsed.category,
    };
  }

  if (!parsed.answer) {
    return { answer: SAFE_FALLBACK, wasRedirected: true, source: 'fallback', category: parsed.category };
  }

  return { answer: parsed.answer, wasRedirected: false, source: 'model', category: parsed.category };
}
