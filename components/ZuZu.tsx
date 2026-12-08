'use client';

import { AnimatePresence, motion, useReducedMotion, type TargetAndTransition } from 'motion/react';

export type ZuZuExpression =
  | 'idle'       // calm, blinking, floating
  | 'listening'  // child is typing: head tilts, eyes look down at the text box
  | 'thinking'   // waiting for the answer: dots, wiggling antenna, twinkling chest
  | 'happy'      // answer arrived: one happy hop
  | 'celebrate'  // thumbs up: double hop, arms up, sparkles
  | 'gentle';    // prepared safety reply: calm and warm, never bouncy

interface ZuZuProps {
  expression: ZuZuExpression;
  size?: 'large' | 'small';
  className?: string;
}

/**
 * ZuZu — the robot character, animated with Motion.
 *
 * Robot anatomy (robot coordinates 200×285; the viewBox adds room around it
 * for hops and sparkles):
 *   Antenna ball  (100, 14)
 *   Head          x=22,  y=50,  w=156, h=100
 *   Screen face   x=36,  y=63,  w=128, h=74   ← expressions live here
 *   Body          x=32,  y=158, w=136, h=80
 *   Arms          x=2 / 170, y=165, w=28, h=62 (pivot at the shoulder)
 *   Legs          x=52 / 110, y=240, w=38, h=40
 *
 * Layers: float (always, gentle loop) → reaction (hops) → head / arms / face.
 * With "reduce motion" on, everything holds still and only the face changes.
 */

const VIEW = { x: -24, y: -28, w: 248, h: 336 };
const TEAL = '#0D9488';
const TEAL_DARK = '#0F766E';
const TEAL_LIGHT = '#2DD4BF';

const svgOrigin = (x: string, y: string) => ({ transformBox: 'fill-box' as const, originX: x, originY: y });

export default function ZuZu({ expression, size = 'large', className = '' }: ZuZuProps) {
  const reduce = useReducedMotion() ?? false;
  const height = size === 'large' ? 240 : 190;
  const width = Math.round(height * (VIEW.w / VIEW.h));
  const still = (t: TargetAndTransition): TargetAndTransition => (reduce ? {} : t);

  return (
    <svg
      width={width}
      height={height}
      viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`select-none overflow-visible ${className}`}
      aria-label={`ZuZu the robot, ${expression}`}
      role="img"
    >
      {/* Ground shadow: shrinks when ZuZu hops */}
      <motion.ellipse
        cx="100" cy="294" rx="70" ry="8" fill="#0F766E" opacity={0.12}
        style={svgOrigin('50%', '50%')}
        animate={still(shadowFor(expression))}
      />

      {/* Float layer */}
      <motion.g animate={still(floatFor(expression))}>
        {/* Reaction layer (hops) */}
        <motion.g
          style={svgOrigin('50%', '100%')}
          animate={still(reactionFor(expression))}
        >
          {/* ── Legs ─────────────────────────────────────────────── */}
          <rect x="55" y="243" width="38" height="40" rx="12" fill={TEAL_DARK} />
          <rect x="52" y="240" width="38" height="40" rx="12" fill={TEAL} />
          <rect x="48" y="272" width="46" height="13" rx="7" fill={TEAL_DARK} />
          <rect x="113" y="243" width="38" height="40" rx="12" fill={TEAL_DARK} />
          <rect x="110" y="240" width="38" height="40" rx="12" fill={TEAL} />
          <rect x="106" y="272" width="46" height="13" rx="7" fill={TEAL_DARK} />

          {/* ── Arms (rotate from the shoulder) ──────────────────── */}
          <motion.g style={svgOrigin('50%', '6%')} animate={still(armFor(expression, 'left'))}>
            <rect x="4" y="168" width="26" height="62" rx="12" fill={TEAL_DARK} />
            <rect x="2" y="165" width="26" height="62" rx="12" fill={TEAL} />
            <rect x="4" y="220" width="22" height="14" rx="7" fill={TEAL_DARK} />
          </motion.g>
          <motion.g style={svgOrigin('50%', '6%')} animate={still(armFor(expression, 'right'))}>
            <rect x="170" y="168" width="26" height="62" rx="12" fill={TEAL_DARK} />
            <rect x="172" y="165" width="26" height="62" rx="12" fill={TEAL} />
            <rect x="174" y="220" width="22" height="14" rx="7" fill={TEAL_DARK} />
          </motion.g>

          {/* ── Body ─────────────────────────────────────────────── */}
          <rect x="35" y="163" width="136" height="80" rx="20" fill={TEAL_DARK} />
          <rect x="32" y="158" width="136" height="80" rx="20" fill={TEAL} />
          <rect x="44" y="167" width="48" height="12" rx="6" fill={TEAL_LIGHT} opacity="0.4" />
          <ChestLights expression={expression} reduce={reduce} />

          {/* ── Head (tilts from the neck) ───────────────────────── */}
          <motion.g style={svgOrigin('50%', '100%')} animate={still(headFor(expression))}>
            <Antenna expression={expression} reduce={reduce} />
            <rect x="25" y="55" width="156" height="100" rx="22" fill={TEAL_DARK} />
            <rect x="22" y="50" width="156" height="100" rx="22" fill={TEAL} />
            <rect x="34" y="58" width="50" height="14" rx="7" fill={TEAL_LIGHT} opacity="0.45" />

            {/* Screen */}
            <rect x="36" y="63" width="128" height="74" rx="12" fill="#0F172A" />
            <rect x="36" y="63" width="128" height="6" rx="4" fill="#1E293B" opacity="0.8" />

            <AnimatePresence mode="wait" initial={false}>
              <motion.g
                key={faceKey(expression)}
                style={svgOrigin('50%', '50%')}
                initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
                transition={{ type: 'spring', stiffness: 500, damping: 26 }}
              >
                <FaceExpression expression={expression} reduce={reduce} />
              </motion.g>
            </AnimatePresence>

            {/* Ear bolts */}
            <circle cx="22" cy="100" r="8" fill={TEAL_DARK} />
            <circle cx="22" cy="100" r="4" fill="#5EEAD4" />
            <circle cx="178" cy="100" r="8" fill={TEAL_DARK} />
            <circle cx="178" cy="100" r="4" fill="#5EEAD4" />
          </motion.g>
        </motion.g>
      </motion.g>

      <AnimatePresence>
        {expression === 'celebrate' && !reduce && <Sparkles key="sparkles" />}
      </AnimatePresence>
    </svg>
  );
}

// ── Motion recipes per expression ───────────────────────────────────────────

const loop = (duration: number, delay = 0) => ({
  duration, delay, repeat: Infinity, ease: 'easeInOut' as const,
});

function floatFor(e: ZuZuExpression): TargetAndTransition {
  if (e === 'gentle') return { y: [0, -3, 0], transition: loop(4.5) };
  if (e === 'thinking') return { y: [0, -4, 0], transition: loop(1.6) };
  return { y: [0, -6, 0], transition: loop(3.2) };
}

function reactionFor(e: ZuZuExpression): TargetAndTransition {
  if (e === 'happy') {
    return {
      y: [0, 4, -22, 0, -6, 0],
      scaleY: [1, 0.9, 1.06, 0.95, 1.02, 1],
      transition: { duration: 0.9, ease: 'easeOut' },
    };
  }
  if (e === 'celebrate') {
    return {
      y: [0, 5, -28, 0, 5, -28, 0],
      scaleY: [1, 0.88, 1.08, 0.92, 0.88, 1.08, 1],
      rotate: [0, 0, -6, 0, 0, 6, 0],
      transition: { duration: 1.3, ease: 'easeOut' },
    };
  }
  return { y: 0, scaleY: 1, rotate: 0 };
}

function shadowFor(e: ZuZuExpression): TargetAndTransition {
  if (e === 'happy') return { scaleX: [1, 1.05, 0.7, 1, 0.9, 1], transition: { duration: 0.9 } };
  if (e === 'celebrate') return { scaleX: [1, 1.05, 0.65, 1, 1.05, 0.65, 1], transition: { duration: 1.3 } };
  if (e === 'gentle') return { scaleX: [1, 0.96, 1], transition: loop(4.5) };
  return { scaleX: [1, 0.92, 1], transition: loop(e === 'thinking' ? 1.6 : 3.2) };
}

function headFor(e: ZuZuExpression): TargetAndTransition {
  switch (e) {
    case 'listening': return { rotate: -6, transition: { type: 'spring', stiffness: 200, damping: 14 } };
    case 'thinking':  return { rotate: [-3, 3, -3], transition: loop(1.8) };
    case 'gentle':    return { rotate: 4, transition: { type: 'spring', stiffness: 80, damping: 16 } };
    default:          return { rotate: 0, transition: { type: 'spring', stiffness: 200, damping: 14 } };
  }
}

function armFor(e: ZuZuExpression, side: 'left' | 'right'): TargetAndTransition {
  const dir = side === 'left' ? 1 : -1;
  switch (e) {
    case 'celebrate':
      return { rotate: dir * 150, transition: { type: 'spring', stiffness: 220, damping: 12 } };
    case 'happy':
      // Right arm waves; left arm gives a small swing.
      return side === 'right'
        ? { rotate: [0, -140, -110, -140, -110, -140, 0], transition: { duration: 1.6, ease: 'easeInOut' } }
        : { rotate: [0, 12, 0], transition: { duration: 0.9 } };
    case 'thinking':
      // Arms out a little, tapping in time with the dots.
      return { rotate: [dir * 10, dir * 18, dir * 10], transition: loop(0.9, side === 'left' ? 0 : 0.45) };
    case 'gentle':
      return { rotate: dir * 8, transition: { type: 'spring', stiffness: 60, damping: 14 } };
    default:
      return { rotate: [0, dir * 4, 0], transition: loop(3.2, side === 'left' ? 0 : 0.4) };
  }
}

// ── Parts ───────────────────────────────────────────────────────────────────

function Antenna({ expression, reduce }: { expression: ZuZuExpression; reduce: boolean }) {
  const thinking = expression === 'thinking';
  const party = expression === 'celebrate';
  return (
    <motion.g
      style={svgOrigin('50%', '100%')}
      animate={reduce ? {} : thinking
        ? { rotate: [-10, 10, -10], transition: loop(0.9) }
        : party
          ? { rotate: [0, -15, 15, -15, 15, 0], transition: { duration: 1.2 } }
          : { rotate: [-2, 2, -2], transition: loop(3.2) }}
    >
      <line x1="100" y1="24" x2="100" y2="50" stroke={TEAL_DARK} strokeWidth="5" strokeLinecap="round" />
      {/* Glow behind the ball while thinking / celebrating */}
      <motion.circle
        cx="100" cy="14" r="18" fill="#FBBF24"
        style={svgOrigin('50%', '50%')}
        initial={{ opacity: 0 }}
        animate={thinking || party
          ? (reduce ? { opacity: 0.25 } : { opacity: [0.1, 0.4, 0.1], scale: [0.8, 1.15, 0.8], transition: loop(1.2) })
          : { opacity: 0, scale: 0.8 }}
      />
      <circle cx="100" cy="14" r="11" fill="#FBBF24" />
      <circle cx="100" cy="14" r="6" fill="#F59E0B" />
    </motion.g>
  );
}

function ChestLights({ expression, reduce }: { expression: ZuZuExpression; reduce: boolean }) {
  const lights = [
    { cx: 76, outer: '#FBBF24', inner: '#FDE68A' },
    { cx: 100, outer: '#5EEAD4', inner: '#CCFBF1' },
    { cx: 124, outer: '#FB7185', inner: '#FECDD3' },
  ];
  const busy = expression === 'thinking' || expression === 'celebrate';
  return (
    <g>
      {lights.map((l, i) => (
        <motion.g
          key={l.cx}
          animate={busy && !reduce
            ? { opacity: [0.35, 1, 0.35], transition: loop(expression === 'celebrate' ? 0.5 : 0.9, i * 0.2) }
            : { opacity: 1 }}
        >
          <circle cx={l.cx} cy="200" r="9" fill={l.outer} />
          <circle cx={l.cx} cy="200" r="5" fill={l.inner} />
        </motion.g>
      ))}
    </g>
  );
}

function Sparkles() {
  const sparks = [
    { x: -6, y: 40, c: '#FBBF24', d: 0 },
    { x: 206, y: 30, c: '#FB7185', d: 0.1 },
    { x: 12, y: 150, c: '#38BDF8', d: 0.25 },
    { x: 196, y: 140, c: '#A78BFA', d: 0.15 },
    { x: 100, y: -18, c: '#34D399', d: 0.3 },
  ];
  return (
    <g>
      {sparks.map((s, i) => (
        <motion.path
          key={i}
          d={`M ${s.x} ${s.y - 10} L ${s.x + 3} ${s.y - 3} L ${s.x + 10} ${s.y} L ${s.x + 3} ${s.y + 3} L ${s.x} ${s.y + 10} L ${s.x - 3} ${s.y + 3} L ${s.x - 10} ${s.y} L ${s.x - 3} ${s.y - 3} Z`}
          fill={s.c}
          style={svgOrigin('50%', '50%')}
          initial={{ opacity: 0, scale: 0, rotate: 0 }}
          animate={{ opacity: [0, 1, 1, 0], scale: [0, 1.3, 1, 0.6], rotate: 90 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 1.2, delay: s.d, ease: 'easeOut' }}
        />
      ))}
    </g>
  );
}

// ── Faces ───────────────────────────────────────────────────────────────────
// Screen area: x=36..164, y=63..137 (centre 100, 100)

function faceKey(e: ZuZuExpression) {
  // happy and celebrate share a face; idle and listening share eyes (pupils move).
  if (e === 'celebrate') return 'happy';
  if (e === 'listening') return 'idle';
  return e;
}

function FaceExpression({ expression, reduce }: { expression: ZuZuExpression; reduce: boolean }) {
  switch (expression) {
    case 'thinking':
      return <ThinkingFace />;
    case 'happy':
    case 'celebrate':
      return <HappyFace big={expression === 'celebrate'} />;
    case 'gentle':
      return <GentleFace />;
    default:
      return <IdleFace looking={expression === 'listening'} reduce={reduce} />;
  }
}

function IdleFace({ looking, reduce }: { looking: boolean; reduce: boolean }) {
  // While listening, pupils glance down toward the text box.
  const pupil = looking ? { x: -2, y: 4 } : { x: 0, y: 0 };
  const transition = reduce ? { duration: 0 } : { type: 'spring' as const, stiffness: 300, damping: 20 };
  return (
    <g>
      {[80, 120].map(cx => (
        <g key={cx} style={{ transformBox: 'fill-box', transformOrigin: 'center' }} className="animate-blink-eye">
          <ellipse cx={cx} cy="97" rx="14" ry="12" fill="white" />
          <motion.g animate={pupil} transition={transition}>
            <circle cx={cx + 3} cy="99" r="7" fill="#0F172A" />
            <circle cx={cx + 6} cy="95" r="3" fill="white" />
          </motion.g>
        </g>
      ))}
    </g>
  );
}

function ThinkingFace() {
  return (
    <g>
      <circle cx="76" cy="100" r="8" fill="#5EEAD4" className="animate-think-dot-1" />
      <circle cx="100" cy="100" r="8" fill="#5EEAD4" className="animate-think-dot-2" />
      <circle cx="124" cy="100" r="8" fill="#5EEAD4" className="animate-think-dot-3" />
    </g>
  );
}

function HappyFace({ big }: { big: boolean }) {
  return (
    <g>
      <path d="M 66 97 Q 80 84 94 97" stroke="white" strokeWidth="5" strokeLinecap="round" fill="none" />
      <path d="M 106 97 Q 120 84 134 97" stroke="white" strokeWidth="5" strokeLinecap="round" fill="none" />
      {big ? (
        // Open, delighted mouth
        <path d="M 84 110 Q 100 130 116 110 Z" fill="#5EEAD4" stroke="#5EEAD4" strokeWidth="3" strokeLinejoin="round" />
      ) : (
        <path d="M 84 113 Q 100 124 116 113" stroke="#5EEAD4" strokeWidth="4" strokeLinecap="round" fill="none" />
      )}
      {/* Rosy cheeks */}
      <circle cx="58" cy="112" r="6" fill="#FB7185" opacity="0.55" />
      <circle cx="142" cy="112" r="6" fill="#FB7185" opacity="0.55" />
    </g>
  );
}

function GentleFace() {
  return (
    <g>
      <ellipse cx="80" cy="97" rx="12" ry="9" fill="white" opacity="0.9" />
      <circle cx="82" cy="98" r="5" fill="#0F172A" />
      <circle cx="84" cy="95" r="2" fill="white" />
      <ellipse cx="120" cy="97" rx="12" ry="9" fill="white" opacity="0.9" />
      <circle cx="122" cy="98" r="5" fill="#0F172A" />
      <circle cx="124" cy="95" r="2" fill="white" />
      <path d="M 88 112 Q 100 119 112 112" stroke="#5EEAD4" strokeWidth="3.5" strokeLinecap="round" fill="none" opacity="0.85" />
    </g>
  );
}
