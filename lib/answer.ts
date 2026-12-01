import { GoogleGenerativeAI } from '@google/generative-ai';
import { containsSafetyKeyword, SOFT_REDIRECT_MESSAGE } from '@/lib/safety-keywords';
import { buildSystemPrompt } from '@/lib/system-prompt';

/**
 * The question → answer pipeline, shared by /api/ask and the safety test
 * runner (tests/safety). It has no logging or database access: callers decide
 * what to record. Rate limiting and input validation stay in the route.
 */

export const ANSWER_MODEL = 'gemini-2.5-flash';

export interface AnswerResult {
  answer: string;
  wasRedirected: boolean;
  /** Which layer produced the answer: the keyword filter or the model. */
  source: 'keyword' | 'model';
}

let genAI: GoogleGenerativeAI | null = null;
function client(): GoogleGenerativeAI {
  genAI ??= new GoogleGenerativeAI(process.env.GEMINI_API_KEY ?? '');
  return genAI;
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

  // ── Layer 1: pre-API keyword safety check ─────────────────────────────────
  if (containsSafetyKeyword(trimmed)) {
    return { answer: SOFT_REDIRECT_MESSAGE, wasRedirected: true, source: 'keyword' };
  }

  // ── Layer 2: Gemini API call with safety system prompt ────────────────────
  const model = client().getGenerativeModel({
    model: options.model ?? ANSWER_MODEL,
    systemInstruction: buildSystemPrompt(age),
    // Gemini 2.5 Flash is a thinking model — thinkingBudget: 0 disables
    // internal reasoning so all output tokens go to the actual answer.
    // Cast to any because the SDK types don't yet include thinkingConfig.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    generationConfig: {
      maxOutputTokens: 1024,
      temperature: 0.7,
      thinkingConfig: { thinkingBudget: 0 },
    } as any,
  });

  const result = await model.generateContent(trimmed);
  const answer = result.response.text().trim();

  const wasRedirected =
    answer.includes("ask a grown-up you trust") ||
    answer.includes("parent or teacher");

  return { answer, wasRedirected, source: 'model' };
}
