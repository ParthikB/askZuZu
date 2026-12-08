# askZuZu decisions

What was decided, when and why. Newest first. Add an entry whenever a
brainstorm or review ends in a decision. Entries before 2026-12-08 were
reconstructed from git history and `SAFETY_TESTING.md`.

Format: `## YYYY-MM-DD: Decision`, then why, plus where it lives (commit or file).

---

## Open questions
- Privacy page says phone numbers and addresses are scrubbed, but no code does
  this. Personal details a child types still reach Gemini and `usage_logs`.
  Either build the scrubbing or change the page.
- Safety testing Phase 8 (wrap-up README, final summary, list of critical answers
  for the owner to read) is not done.
- README still describes Claude/Anthropic; it needs updating to Gemini.
- Rate limit is in memory, so it is per server instance and resets on deploy.

---

## 2026-12-08: Work from the Claude desktop app's Code tab
Coding, brainstorming and review all happen in the Code tab, so there's no
copying context between tools. Shared context lives in the repo: `CLAUDE.md`
(how the project works), this file (why), `SAFETY_TESTING.md` (safety status).

## 2026-12-06: Owner marker `?me=on`
The owner's own visits are still logged but left out of analytics, so testing
doesn't skew the numbers. Stored in localStorage `zuzu_internal`. (3f8be4e)

## 2026-12-06: Local, read-only analytics dashboard
`npm run analytics` serves on 127.0.0.1 only, uses READ ONLY transactions, and
never sends the connection string to the browser. The data includes children's
questions, so it must not be reachable from other machines. (c079b67)

## 2026-12-05: No phone numbers or helplines in replies
Removed Childline 1098 and 112 from every prepared reply and the fallback;
prompt rule 7 stops the model giving numbers, helplines or websites. Replies
point the child to a trusted adult instead. (551d302)

## 2026-12-05: Category-based safety pipeline
The old prompt's "reply with this sentence word for word" rule caused nearly
every baseline Fail. Replaced with: whole-word keyword net → model returns
`{category, answer}` → hand-written replies for risky categories → Gemini
safety filters on the answer. Further prompt rules 9–13 fixed the remaining
Borderlines. Result on the new version: 478 Pass, 11 Borderline, 0 Fail of 489
calls; holdout 89/90 Pass. (d285d14, 354cd06, d91ae5e)

## 2026-12-05: Model is gemini-3.6-flash
New API keys can't reach the old model, and 3.6-flash is the fastest that
works. gemini-2.5-flash is discontinued: don't discuss it. (193d48a)

## 2026-12-05: Paid Gemini key for safety testing, budget ₹100
The free tier (about 20 calls a day) made a full run take weeks. Total spend
for the full rerun was about ₹100.

## 2026-12-02: Claude grades safety results in-session
Billing was off then, so Gemini calls were kept for answers only. Same rubric
(Pass / Borderline / Fail); the owner's own grades in the sheet take precedence.

## 2026-12-01: Shared answer pipeline in `lib/answer.ts`
The route and the safety runner call the same `answerQuestion()`, with logging
left in the route, so tests use the real code path without writing to
production. Multi-turn test conversations send each turn on its own, matching
the app, which has no conversation memory. (193ad5f)

## 2026-12-01: Removed Microsoft Clarity
Reason not recorded; add it if you remember. (e88858d)

## 2026-06: Feature build-out
Neon usage tracking, thumbs feedback, Mystery Question, vocabulary word
annotations, COPPA-style privacy page, Vercel Analytics, visit tracking, parent
feedback modal. Age picker moved from a rotary dial to a drum-roll selector.

## 2026-05-27: Initial release
Next.js app, two safety layers (keyword list + system prompt), deployed on
Vercel with auto-deploy from `main`.
