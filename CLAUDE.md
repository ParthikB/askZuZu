# askZuZu

A kid-friendly Q&A web app for children aged 6–15. ZuZu, a friendly robot,
gives age-appropriate answers. Live at https://askzuzu.vercel.app.
Repo: github.com/ParthikB/askZuZu (public). **Pushing to `main` deploys to
production on Vercel**, so ask before every push.

Related docs:
- `docs/decisions.md`: why things are the way they are. Read it before
  proposing changes; add an entry when a decision is made.
- `SAFETY_TESTING.md`: the safety test plan, its checklist and results.
- `README.md` is out of date (it still says Claude/Anthropic; the app uses Gemini).

## Stack
- Next.js 14.2 (App Router), React 18, TypeScript strict, Tailwind CSS
- Google Gemini via `@google/generative-ai`, model `gemini-3.6-flash`
  (`ANSWER_MODEL` in `lib/answer.ts`). gemini-2.5-flash is discontinued: never
  suggest or compare against it.
- Neon Postgres (`@neondatabase/serverless`) for usage logs and feedback;
  tables in `schema.sql`
- Vercel hosting + Vercel Analytics

## Run
Node 20 via fnm: `source ~/.zshrc && fnm use 20` first.

| Command | What it does |
|---|---|
| `npm run dev` | App at http://localhost:3000 |
| `npm run build` | Production build; also the typecheck to run before committing |
| `npm run safety:run -- --label <name> ...` | Safety test suite (calls Gemini, costs money; ask first) |
| `npm run ui:snapshot -- <label>` | Screenshots the homescreen (phone + desktop) into `docs/ui-journey/` |
| `npm run analytics` | Read-only analytics dashboard at http://127.0.0.1:4321 |

`.env.local` needs `GEMINI_API_KEY` and `DATABASE_URL` (see `.env.local.example`).
Optional: `ANALYTICS_DATABASE_URL` (read-only role). Never print or commit their values.

## How a question becomes an answer
1. `components/AgePicker.tsx` (age) → `components/AskScreen.tsx` (question)
2. `POST /api/ask` (`app/api/ask/route.ts`): rate limit 10/min/IP (in memory),
   input validation, then `answerQuestion()` (retried once if it fails, `lib/call-failures.ts`), then logging
   via `lib/db.ts`. Failed calls go to the `failed_calls` table with the question and the reason.
3. `lib/answer.ts` is the shared pipeline (the route and the safety runner both use it; no logging inside):
   - **Keyword net**: `lib/safety-keywords.ts`, whole-word matches → prepared reply, no model call
   - **Model**: one Gemini call returns JSON `{category, answer, next_questions, child_name}` (up to 3 follow-up chips). The prompt is in `lib/system-prompt.ts`
     (age tiers 6–8, 9–11, 12–15).
     Categories `self_harm, unsafe, emergency, worried_about_someone, refuse` →
     hand-written reply from `lib/safe-replies.ts`; `sensitive, none` → model's answer.
   - **Answer check**: Gemini safety filters at BLOCK_MEDIUM_AND_ABOVE; blocked → `SAFE_FALLBACK`.
   - **Short memory**: the browser keeps the last 3 exchanges in memory (`lib/session-history.ts`) and
     sends them with each question. The server treats them as untrusted (`lib/history-context.ts`) and
     passes them to the model as labelled data in the user message. After a safety reply only the
     category is kept. A first name the child offers is kept the same way for the whole session
     (`lib/child-name.ts`). Never logged; cleared on refresh, when picking an age, or after 30 idle minutes.
4. `components/AnnotatedAnswer.tsx` shows the answer: paragraphs, `- ` bullets and `**bold**`
   (parsed by `lib/answer-format.ts`), and `[word](definition)` as tappable vocabulary badges.

Other features: Mystery Question and the example questions on the empty Ask screen (`lib/mystery-questions.ts`),
a welcome bubble at the start of each session and a "For parents" sheet on the age screen (`components/ParentsInfo.tsx`; its claims must
match the code), thumbs up/down with
reasons, parent feedback modal, `/privacy` page, logging endpoints under `app/api/log/*`.
Owner marker: `/?me=on` marks a browser so its visits are left out of analytics (`/?me=off` undoes it).

## Rules
- **Safety changes are high-stakes.** Any change to `lib/system-prompt.ts`,
  `lib/safe-replies.ts`, `lib/safety-keywords.ts` or `lib/answer.ts` needs the
  owner's approval of the diff and a retest with the safety suite before going live.
- Prepared replies: plain sentences, no markdown, no `[word](definition)`,
  no phone numbers or helplines (owner's decision); always point to a trusted adult.
- **Children's data.** The database holds questions children typed. Never send
  it to outside services, keep the analytics server on 127.0.0.1, and never write to
  production from scripts or tests (the safety runner unsets `DATABASE_URL`).
- Gemini calls cost money (paid key). Ask before large runs and say the estimated cost.
- **UI journey log.** After every major UI change, before committing it, run
  `npm run ui:snapshot -- <NN-label>` against the offline dev server and describe
  the change in `docs/ui-journey/README.md`. The owner wants to look back at how
  the homescreen evolved.
- **One branch and one folder per piece of work.** Several Claude sessions work on this
  project at once, and they share whatever folder they are in. Before changing files, make
  your own: `git worktree add -b <name> ../askZuZu-<name> main`, and edit only there.
  Keep the `askZuZu` folder on `main`, with no unfinished work in it; don't switch its
  branch. `node_modules` and `.env.local` are not copied to a new folder.
  - Stage files by name, never `git add -A` or `git commit -a` in a shared folder. If
    you see changes you didn't make, leave them alone and tell the owner.
  - Merge into `main` only when the owner says so, then remove the folder
    (`git worktree remove`) and the branch. Keep branches short-lived.
  - Don't name a branch after a folder in the repo (`analytics`, `docs`): git confuses them.
- Commit messages: short imperative subject (see `git log`). Push only when asked.
