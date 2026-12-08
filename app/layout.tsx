import type { Metadata } from 'next';
import { Analytics } from '@vercel/analytics/next';
import { Nunito } from 'next/font/google';
import './globals.css';

// Downloaded at build time and served from our own domain, so children's
// browsers never contact Google Fonts.
const nunito = Nunito({
  subsets: ['latin'],
  weight: ['400', '600', '700', '800', '900'],
  display: 'swap',
  variable: '--font-nunito',
});

export const metadata: Metadata = {
  title: 'askZuZu — Ask your robo friend anything!',
  description:
    'ZuZu is a friendly robot who loves answering curious questions from kids aged 6–15. Safe, age-appropriate, and always kind.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={nunito.variable}>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
      </head>
      <body className="font-sans bg-zuzu-bg text-slate-800 antialiased">
        {children}
        <Analytics />
      </body>
    </html>
  );
}
