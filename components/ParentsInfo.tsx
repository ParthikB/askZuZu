'use client';

import Link from 'next/link';
import { useEffect } from 'react';

/**
 * "For parents": what askZuZu is, how answers are kept suitable and what is
 * stored. Every sentence here must match what the code does; check it when
 * the safety pipeline or the logging changes. No legal claims (nobody has
 * checked COPPA compliance; see docs/decisions.md).
 */
export default function ParentsInfo({ onClose, onFeedback }: { onClose: () => void; onFeedback: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <>
      <div className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="parents-title"
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 pointer-events-none"
      >
        <div className="pointer-events-auto w-full max-w-md max-h-[90dvh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl p-6 flex flex-col gap-5 animate-fade-in text-slate-600 font-semibold text-base leading-relaxed">
          <div className="flex items-start justify-between gap-3">
            <h2 id="parents-title" className="text-2xl font-extrabold text-zuzu-teal-dark leading-tight">For parents</h2>
            <button
              onClick={onClose}
              aria-label="Close"
              className="shrink-0 text-slate-400 hover:text-slate-600 text-3xl leading-none focus:outline-none focus-visible:ring-4 focus-visible:ring-teal-200 rounded-full"
            >
              ×
            </button>
          </div>

          <Section title="What askZuZu is">
            <p>A place for children aged 6 to 15 to ask questions about the world. ZuZu, a friendly robot, answers them. There are no accounts and no ads.</p>
          </Section>

          <Section title="How answers are kept suitable">
            <ul className="flex flex-col gap-2">
              <Item>Answers are written for the age your child picks: simple words for younger children, more detail for older ones.</Item>
              <Item>Questions about risky or upsetting things, such as self-harm, abuse or danger, get a reply we wrote by hand, not one made up by the AI.</Item>
              <Item>When a child seems worried or unsafe, ZuZu tells them to talk to a grown-up they trust.</Item>
              <Item>The AI that writes the answers is Google&apos;s Gemini, and its safety filter checks every answer too.</Item>
            </ul>
          </Section>

          <Section title="ZuZu can make mistakes">
            <p>ZuZu is an AI and sometimes gets things wrong. It&apos;s a starting point for curiosity, not a replacement for you, a teacher or another grown-up.</p>
          </Section>

          <Section title="What we store">
            <p>
              We save each question as it was typed, ZuZu&apos;s answer, the age picked, and whether it&apos;s a phone or a computer, with no account or name attached. Questions are sent to Google&apos;s Gemini to be answered. Please remind your child not to type personal details.
            </p>
            {/* New tab, like the Ask screen's link, so this screen stays as it is. */}
            <Link href="/privacy#from-ask" target="_blank" className="self-start text-zuzu-teal font-extrabold underline underline-offset-4 focus:outline-none focus-visible:ring-4 focus-visible:ring-teal-200 rounded">
              Read our privacy policy
            </Link>
          </Section>

          <Section title="Tell us what you think">
            <button
              onClick={onFeedback}
              className="w-full bg-zuzu-teal hover:bg-zuzu-teal-dark text-white font-extrabold text-lg py-3 rounded-2xl shadow-md transition-colors focus:outline-none focus:ring-4 focus:ring-teal-300"
            >
              Send feedback
            </button>
          </Section>
        </div>
      </div>
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-lg font-extrabold text-slate-800">{title}</h3>
      {children}
    </section>
  );
}

function Item({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex gap-2.5">
      <span aria-hidden="true" className="mt-[0.6em] h-2 w-2 shrink-0 rounded-full bg-zuzu-teal" />
      <span>{children}</span>
    </li>
  );
}
