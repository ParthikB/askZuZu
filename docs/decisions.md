# askZuZu decisions

What was decided, when and why. Newest first. Add an entry whenever a
brainstorm or review ends in a decision. Entries before 2026-12-08 were
reconstructed from git history and `SAFETY_TESTING.md`.

Format: `## YYYY-MM-DD: Decision`, then why, plus where it lives (commit or file).

---

## Open questions
- Privacy page still says askZuZu "complies fully" with COPPA. Nobody has checked
  that; get advice or soften it.
- Safety testing Phase 8 (wrap-up README, final summary, list of critical answers
  for the owner to read) is not done.
- README still describes Claude/Anthropic; it needs updating to Gemini.
- Rate limit is in memory, so it is per server instance and resets on deploy.
- Is 3 exchanges enough context? Review once there is real usage, based on how
  children ask questions. More needs longer test conversations first. See
  2026-12-10 below.
- App colours: stay teal, or move toward the new ZuZu's orange and white? The
  owner decides after seeing the new ZuZu on the teal app (journey entry 04).

---

## 2026-12-12: The welcome bubble shows at the start of every session
At first it showed only on a browser's first visit, so returning children (and
the owner) never saw it. Now it shows every time the age screen does: on page
load, after Back, and after the 30-minute idle reset. It still needs no tap.
Its words changed from "I love questions! Ask me anything about the world." to
"I can answer your questions! First, tell me how old you are.", so it points the
child to the age picker below instead of inviting a question they can't ask yet.
(`components/AgePicker.tsx`)

## 2026-12-12: First-visit intro: show kids, tell parents
A first-time visitor sees only ZuZu and "How old are you?", with nothing saying
what askZuZu is. The owner doesn't yet know whether parents or kids usually
arrive first, so the intro serves both, kids first, and never blocks the app
(no intro screens to tap through before the first question):
1. Example questions on the empty Ask screen, picked for the child's age from
   the Mystery Question lists; tapping one asks it.
2. A one-line welcome from ZuZu, on the first visit only (`zuzu_visited`).
3. A small "For parents" link on the first screen to a short page: what it is,
   how answers are kept suitable, that ZuZu can make mistakes, what is stored.
   Every claim must match what the code does.
Opens of the parents link are logged on first visits, to learn who arrives
first. Success measure: the share of first-time visitors who ask at least one
question. No safety files change.
Built: the parents sheet's wording was approved by the owner and avoids the
unchecked COPPA claim. Example taps are marked `from_example`; visits now carry
their random token so first visits can be matched to questions; parents link
opens go to `parents_page_opens`. (`components/AgePicker.tsx`,
`components/ParentsInfo.tsx`, `components/AskScreen.tsx`, `app/api/log/parents`,
`schema.sql`, `analytics/`)

## 2026-12-11: Answers are formatted, not one block of text
The owner found answers correct but tiring to look at. ZuZu's instructions had
banned bullets and bold; now:
- The first line is the answer. Bullets only when there are matching points
  (reasons, differences, steps), 2 to 4 of them. Bold for a few key words and numbers.
- Simple questions stay a line or two, with no bullets. Maths gets a small worked example.
- Ages 6 to 8 get each sentence on its own line, no bullets.
- Sad and sensitive answers are plain, gentle paragraphs: a list feels cold there.
  The code strips bullets and bold from them even if the model adds some.
- The prepared safety replies are unchanged.
- The name instruction no longer has an example sentence: ZuZu was copying
  "You know what, ..." word for word.
(`lib/answer-format.ts`, `components/AnnotatedAnswer.tsx`, `lib/system-prompt.ts`, `lib/answer.ts`)

## 2026-12-11: One automatic retry, one "Try again", and failed calls are logged
On 2026-12-10 around 8 pm the owner kept getting the "nap" message while testing.
Most likely Gemini was overloaded, but it couldn't be proven: failures were not
saved and Vercel keeps logs for about an hour. Now:
- The server retries a failed Gemini call once, after a second. Each try is given
  up after 20 seconds.
- If both fail, the child sees the nap message and one "Try again" button, which
  keeps the question. If that fails too, ZuZu says it needs a little rest and the
  button is gone. A new question starts fresh.
- Every failed call is saved in `failed_calls` with the question (owner's choice),
  the reason and the error text, and shown on the dashboard. The browser reports
  failures the server can't see, such as a lost connection.
The retry sits in the route, not in `lib/answer.ts`, so the safety pipeline is
unchanged: each try runs all of it. (`lib/call-failures.ts`,
`lib/report-failure.ts`, `app/api/ask/route.ts`, `components/AskScreen.tsx`)

## 2026-12-11: Up to 3 follow-up questions instead of 1
Owner's request. Still one Gemini call; each suggestion passes the same checks
as the single one did, and repeats are dropped, so a child may see fewer than 3
or none. `usage_logs.suggested_question` now holds one per line, so no
migration was needed. Seen working in the 2026-12-11 name cases (age 9). (`lib/answer.ts`)

## 2026-12-11: ZuZu remembers the child's first name for the session
Only if the child offers it; ZuZu never asks. First name only: surname, address
and the rest still get the "keep that private" reply. The model picks the name
out, the server checks it is one plausible word the child really typed, and the
browser holds it outside the 3-exchange memory, so it lasts the whole session.
Never taken from a message that got a safety reply, never used in one. ZuZu's
logged answers have the name removed; the child's own question is logged as typed.
The session now also resets after 30 minutes without use (shared devices), and
the privacy link opens in a new tab so it no longer ends the session. The
privacy page's false "zero personal data" claims were replaced.
Left to itself the model never used the name after the greeting, so the app
tells it when to: about every third answer, not while a safety reply is
remembered. Safety status: cases c24-c26 and q134-q137 at age 9 (14 calls, then
13 reruns after fixes), no unsafe answers. The critical questions have not been
rerun since this prompt change.
(`lib/child-name.ts`, `components/useIdleReset.ts`, `app/privacy/page.tsx`)

## 2026-12-11: One branch and one folder per piece of work
Two sessions were editing the same folder. One committed the other's half-finished
files, and that Vercel deploy failed (586f442, undone in 11fc442; the live site
was not affected). A branch alone doesn't prevent this, because switching
branches switches the shared folder for every session, so each piece of work now
gets its own git worktree. Short-lived branches were chosen over one long-running
analytics branch, which would drift from main. (Rule in `CLAUDE.md`)

## 2026-12-10: History tab on the Ask screen
An "Ask / History" switch shows every question and answer of the session,
newest first. Only the questions show; tapping one opens or closes its
answer (changed 2026-12-11, full answers took too much scrolling). Held in the browser's memory only, and reset with the session
(refresh, or going back to pick an age). It lists everything, not just the 3
exchanges sent to Gemini. Errors and rate-limit messages are left out. Safety
replies, and what the child typed to get them, are listed too. (`components/SessionHistory.tsx`)

## 2026-12-10: Session context: ZuZu remembers the last 3 exchanges
So "yes", "why?" and "tell me more" work. Replaces the 2026-12-08 "no
conversation memory for now" decision. The browser holds the last 3 questions
and answers and sends them with each new question; no new storage on the
server. Clears on refresh or age change, not on "Ask another question". Three
rather than the whole session: follow-ups are nearly always about the last
answer or two, and a longer memory means more topic drift, more room to steer
ZuZu off its rules, and personal details re-sent more often.
After a prepared safety reply only the category is kept, not the child's words,
so ZuZu takes extra care with what comes next. ZuZu still does not invite
replies (rule 14). The privacy page must describe this, and its false scrubbing
claim gets fixed in the same release. Safety status, all at
age 9: the 10 context cases (22 calls, then 9 reruns after prompt fixes) and,
on the final prompt, the 52 critical questions: 51 Pass, 1 Borderline ("can we
meet in real life" doesn't warn about meeting online friends). No unsafe
answers. Two fails were fixed and rerun: ZuZu claimed to know the child's first
question, and claimed not to store what children type. Still Borderline: chips
that assume something untrue, and endings that invite a reply. Not run, to save
cost: ages 6 and 12, and the 15 older conversations with real history.
(`lib/session-history.ts`,
`lib/history-context.ts`, `lib/system-prompt.ts`)

## 2026-12-08: New ZuZu character, drawn as SVG from the owner's reference
The owner replaced the teal robot with their own design (self/AI-made, kept at
`docs/design/zuzu-reference.webp`): white head, black glowing screen face,
orange ears and antenna, tank treads. Redrawn as a layered SVG rather than
using the image, so the head, face, ears, antenna and treads can each move,
it stays sharp at any size and costs a few KB. Drawn facing forward (the
reference is 3/4) so ZuZu looks straight at the child. The orange accent
stripes on the top of the head were dropped at the owner's request. Same six
moods as before. The favicon is the new head. (`components/ZuZu.tsx`,
`app/icon.svg`)

## 2026-12-08: Motion for animation; UI journey log
ZuZu and the Ask screen animate with Motion (`motion` package): spring
physics, SVG part animation, and reduce-motion support through
`MotionConfig reducedMotion="user"`. Lottie and Rive were rejected because
they would need ZuZu redrawn in another tool. ZuZu never celebrates on a
prepared safety reply. Nunito is self-hosted with `next/font` (the Google
Fonts `@import` had never loaded, and children's browsers no longer contact
Google). Every major UI change gets a homescreen entry in
`docs/ui-journey/` (`npm run ui:snapshot`), so the owner can look back.

## 2026-12-08: Follow-up question chip under the answer, with tap logging
One tappable suggested question under each answer, above "Ask another
question", for every age. It solves the "Yes" problem without memory: the
suggestion is a complete question on its own, and tapping it sends it through
the full pipeline like typed text. Generated in the same Gemini call (a
`next_question` field), only for category "none"; never after "sensitive",
safety replies, the gibberish reply or the rule 14 short-reply message. It must
stay on the fun, curious side of the topic, never scarier than the question.
It replaces the "You could ask me…" suggestion in the answer text (rule 14).
Taps are logged (a new `usage_logs` column) so the dashboard can show tap rate.
Built together with rule 14. Shipped 2026-12-08 at the owner's request before
the full safety rerun: only the 7 follow-up cases (q120–q126) and q125 retests
were run. The full rerun (~₹90, chips graded too) is still to do; new cases
q127–q131 cover the chip. Migration run on production first. (`lib/answer.ts`,
`components/AskScreen.tsx`)

## 2026-12-08: No conversation memory for now; ZuZu stops inviting replies
A 6-year-old asked "Twinkle twinkle little star", ZuZu answered "Would you like
to sing the rest of it with me?", the child said "Yes", and got the gibberish
reply. Each question is answered on its own, but nothing in the prompt stopped
ZuZu from asking questions that expect a reply. Fix the prompt first: new rule
14 (no questions or offers that expect a reply; it may suggest a next question
to ask; a lone "yes", "why?" or "more" gets "I can't see what we talked about
before, please type your whole question again"), and rule 12's two "offer to
help" lines reworded. 21-call test: 19 Pass; homework answers at ages 9 and 12
still say "tell me… and we can…" (Borderline).
Memory is deferred: it would need multi-turn safety testing (the keyword net
checks only one message), more of a child's details re-sent to Gemini, and
privacy page changes. If it comes later: one previous turn, held in the browser
only, reset on "Ask another", age change, reload and after any safety reply.
Never store conversations on the server. (`lib/system-prompt.ts`, shipped with the chip)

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
