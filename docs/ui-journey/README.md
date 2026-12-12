# UI journey

How askZuZu's homescreen has looked over time, newest at the bottom.
A new entry is added at every major UI change, before it is committed:

```bash
npm run ui:snapshot -- <label>
```

Run it with the offline dev server up (`askzuzu-dev-offline` in
`.claude/launch.json`, port 3001: no database, no Gemini key). Then replace
the entry's placeholder line with a sentence or two on what changed.


## 2026-12-08 · 01-before-motion

The starting point (commit ee7b6b4): teal ZuZu with CSS blink and thinking dots, age picker, yellow "Let's go!" button. The Ask screen used plain cards and a constantly bouncing Ask button.

<img src="2026-12-08-01-before-motion/mobile.png" width="240" alt="Homescreen on a phone"> <img src="2026-12-08-01-before-motion/desktop.png" width="560" alt="Homescreen on a desktop">

## 2026-12-08 · 02-motion-redesign

ZuZu animated with Motion: floats, tilts its head while the child types, wiggles its antenna while thinking, hops and waves at an answer, celebrates a thumbs up, and stays calm on safety replies. Adds a pink chest light and a ground shadow. The Ask screen (not shown here) became a chat layout with chunky press-down buttons and soft colour blobs. Both shots still show the system font: Nunito has never loaded, because its `@import` in `app/globals.css` comes after the Tailwind rules, so browsers ignore it.

<img src="2026-12-08-02-motion-redesign/mobile.png" width="240" alt="Homescreen on a phone"> <img src="2026-12-08-02-motion-redesign/desktop.png" width="560" alt="Homescreen on a desktop">

## 2026-12-08 · 03-nunito-font

The rounded Nunito font finally shows, on every screen. It is now loaded with `next/font` from our own domain instead of a Google Fonts `@import` that browsers had been ignoring, so children's browsers no longer contact Google for it.

<img src="2026-12-08-03-nunito-font/mobile.png" width="240" alt="Homescreen on a phone"> <img src="2026-12-08-03-nunito-font/desktop.png" width="560" alt="Homescreen on a desktop">

## 2026-12-08 · 04-new-zuzu

A new ZuZu, redrawn as SVG from the owner's reference (`docs/design/zuzu-reference.webp`): glossy white head, black screen with glowing blue ring eyes and smile, orange ear cups and antenna, tank treads. Same six moods, now acted by the head, screen face, ears, antenna and treads (it has no arms). The favicon is the new head. App colours are still teal, to decide later whether they move toward ZuZu's orange.

<img src="2026-12-08-04-new-zuzu/mobile.png" width="240" alt="Homescreen on a phone"> <img src="2026-12-08-04-new-zuzu/desktop.png" width="560" alt="Homescreen on a desktop">

## 2026-12-10 · 05-history-tab

The homescreen itself is unchanged. The Ask screen gains an "Ask / History" switch under the Back button: History (first picture) lists every question and answer of the session, newest first, and clears on refresh or on going back to pick an age.

<img src="2026-12-10-05-history-tab/history-mobile.png" width="240" alt="The History tab on a phone"> <img src="2026-12-10-05-history-tab/mobile.png" width="240" alt="Homescreen on a phone"> <img src="2026-12-10-05-history-tab/desktop.png" width="560" alt="Homescreen on a desktop">

## 2026-12-11 · 06-three-follow-ups

The homescreen itself is unchanged. Under an answer, the Ask screen (first picture) now shows up to 3 follow-up questions instead of 1.

<img src="2026-12-11-06-three-follow-ups/answer-mobile.png" width="240" alt="An answer with three follow-up questions on a phone"> <img src="2026-12-11-06-three-follow-ups/mobile.png" width="240" alt="Homescreen on a phone"> <img src="2026-12-11-06-three-follow-ups/desktop.png" width="560" alt="Homescreen on a desktop">

## 2026-12-11 · 07-formatted-answers

The homescreen itself is unchanged. Answers (first picture) are no longer one block of text: the answer comes first, then short bullets with bold key words where there is a list. Sad topics and the safety replies stay plain.

<img src="2026-12-11-07-formatted-answers/answers-mobile.png" width="720" alt="Three formatted answers on a phone">

<img src="2026-12-11-07-formatted-answers/mobile.png" width="240" alt="Homescreen on a phone"> <img src="2026-12-11-07-formatted-answers/desktop.png" width="560" alt="Homescreen on a desktop">

## 2026-12-12 · 08-first-visit-intro

On a first visit, ZuZu greets the child in a speech bubble above it and hops hello (phone picture; the desktop one shows a returning visit, without the bubble). A small "For parents" link under "Let's go!" opens a sheet saying what askZuZu is, how answers are kept suitable, that ZuZu can make mistakes and what is stored (second picture). The empty Ask screen now offers 3 example questions for the child's age (third picture).

<img src="2026-12-12-08-first-visit-intro/parents-mobile.png" width="240" alt="The For parents sheet on a phone"> <img src="2026-12-12-08-first-visit-intro/examples-mobile.png" width="240" alt="Example questions on the empty Ask screen"> <img src="2026-12-12-08-first-visit-intro/mobile.png" width="240" alt="Homescreen on a phone"> <img src="2026-12-12-08-first-visit-intro/desktop.png" width="560" alt="Homescreen on a desktop">
