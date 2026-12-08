'use client';

import { useId } from 'react';
import { AnimatePresence, motion, useReducedMotion, type TargetAndTransition } from 'motion/react';

export type ZuZuExpression =
  | 'idle'       // calm: head floats, eyes blink
  | 'listening'  // child is typing: head tilts, eyes look down at the text box, ears perk up
  | 'thinking'   // waiting for the answer: dots, wiggling antenna, scanning chest light
  | 'happy'      // answer arrived: one happy hop
  | 'celebrate'  // thumbs up: double hop, treads roll, star eyes, sparkles
  | 'gentle';    // prepared safety reply: calm and warm, never bouncy

interface ZuZuProps {
  expression: ZuZuExpression;
  size?: 'large' | 'small';
  className?: string;
}

/**
 * ZuZu — the robot character, drawn after docs/design/zuzu-reference.webp
 * and animated with Motion.
 *
 * Robot coordinates (the viewBox adds room around it for hops and sparkles):
 *   Antenna ball  (110, 16)
 *   Head shell    x=24..196,  y=52..182  (ear cups at x≈19 and x≈201)
 *   Screen        x=41..179,  y=69..165  ← expressions live here (centre 110, 117)
 *   Body          x=68..152,  y=170..226 (orange chest light at y≈186..200)
 *   Treads        x=12..82 and x=138..208, y=194..262
 *
 * Layers: reaction (hops) → base (treads, body) + head (bob, tilt) → face.
 * With "reduce motion" on, everything holds still and only the face changes.
 */

const VIEW = { x: -20, y: -30, w: 260, h: 315 };
const GLOW = '#D9F6FF';
const SCREEN_DARK = '#0A0E16';

const svgOrigin = (x: string, y: string) => ({ transformBox: 'fill-box' as const, originX: x, originY: y });

export default function ZuZu({ expression, size = 'large', className = '' }: ZuZuProps) {
  const reduce = useReducedMotion() ?? false;
  // SVG ids must be unique on the page; useId gives ":r0:", which url(#…) dislikes.
  const uid = useId().replace(/:/g, '');
  const id = (name: string) => `zuzu-${uid}-${name}`;
  const url = (name: string) => `url(#${id(name)})`;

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
      <defs>
        <linearGradient id={id('shell')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="0.7" stopColor="#F7F1EC" />
          <stop offset="1" stopColor="#E9DED6" />
        </linearGradient>
        <linearGradient id={id('orange')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFB45C" />
          <stop offset="1" stopColor="#F08519" />
        </linearGradient>
        <radialGradient id={id('ball')} cx="0.35" cy="0.35" r="0.7">
          <stop offset="0" stopColor="#FFD9A6" />
          <stop offset="0.45" stopColor="#FFA23A" />
          <stop offset="1" stopColor="#E37812" />
        </radialGradient>
        <linearGradient id={id('tread')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#1A1D21" />
          <stop offset="0.5" stopColor="#34383F" />
          <stop offset="1" stopColor="#1A1D21" />
        </linearGradient>
        <linearGradient id={id('screen')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#151A26" />
          <stop offset="1" stopColor="#05070C" />
        </linearGradient>
        {/* Soft blue glow around everything drawn on the screen */}
        <filter id={id('glow')} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur in="SourceGraphic" stdDeviation="2.4" result="b" />
          <feColorMatrix in="b" type="matrix" values="0 0 0 0 0.45  0 0 0 0 0.8  0 0 0 0 1  0 0 0 1.4 0" result="c" />
          <feMerge><feMergeNode in="c" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
        <clipPath id={id('treadL')}><rect x="12" y="194" width="70" height="68" rx="24" /></clipPath>
        <clipPath id={id('treadR')}><rect x="138" y="194" width="70" height="68" rx="24" /></clipPath>
      </defs>

      {/* Ground shadow: shrinks when ZuZu hops */}
      <motion.ellipse
        cx="110" cy="270" rx="100" ry="8" fill="#000000" opacity={0.1}
        style={svgOrigin('50%', '50%')}
        animate={still(shadowFor(expression))}
      />

      {/* Reaction layer (hops) */}
      <motion.g style={svgOrigin('50%', '100%')} animate={still(reactionFor(expression))}>

        {/* ── Base: treads, chassis, body ─────────────────────────────── */}
        <Tread x={12} clip={url('treadL')} fill={url('tread')} roll={treadFor(expression)} reduce={reduce} />
        <Tread x={138} clip={url('treadR')} fill={url('tread')} roll={treadFor(expression)} reduce={reduce} />
        <Hub cx={47} orange={url('orange')} />
        <Hub cx={173} orange={url('orange')} />

        <rect x="70" y="222" width="80" height="34" rx="10" fill="#202328" />
        <rect x="68" y="170" width="84" height="56" rx="16" fill={url('shell')} stroke="#E2D6CC" strokeWidth="1.5" />
        <rect x="91" y="186" width="38" height="14" rx="7" fill={url('orange')} />
        <ChestLight thinking={expression === 'thinking'} reduce={reduce} />

        {/* ── Head (bobs and tilts from the neck) ─────────────────────── */}
        <motion.g style={svgOrigin('50%', '100%')} animate={still(headFor(expression))}>
          <Antenna expression={expression} reduce={reduce} ball={url('ball')} orange={url('orange')} />

          {/* Ear cups, behind the shell */}
          <motion.g style={svgOrigin('50%', '50%')} animate={still(earsFor(expression, 0))}>
            <ellipse cx="24" cy="118" rx="16" ry="32" fill="#2A2D33" />
            <ellipse cx="19" cy="118" rx="12" ry="27" fill={url('orange')} />
            <ellipse cx="15" cy="108" rx="4" ry="10" fill="#FFD7A3" opacity="0.7" />
          </motion.g>
          <motion.g style={svgOrigin('50%', '50%')} animate={still(earsFor(expression, 0.15))}>
            <ellipse cx="196" cy="118" rx="16" ry="32" fill="#2A2D33" />
            <ellipse cx="201" cy="118" rx="12" ry="27" fill={url('orange')} />
            <ellipse cx="197" cy="108" rx="4" ry="10" fill="#FFD7A3" opacity="0.7" />
          </motion.g>

          {/* Shell and screen */}
          <rect x="24" y="52" width="172" height="130" rx="48" fill={url('shell')} stroke="#E2D6CC" strokeWidth="1.5" />
          <rect x="38" y="66" width="144" height="102" rx="34" fill="#2A2D33" />
          <rect x="41" y="69" width="138" height="96" rx="31" fill={url('screen')} />
          <path d="M 62 76 Q 110 70 158 76" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" opacity="0.08" fill="none" />

          <g filter={url('glow')}>
            {/* Crossfade (old face out while the new one pops in), so the screen is never blank. */}
            <AnimatePresence initial={false}>
              <motion.g
                key={faceKey(expression)}
                style={svgOrigin('50%', '50%')}
                initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.12 } }}
                transition={{ type: 'spring', stiffness: 500, damping: 26 }}
              >
                <FaceExpression expression={expression} reduce={reduce} />
              </motion.g>
            </AnimatePresence>
          </g>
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
const settle = { type: 'spring' as const, stiffness: 200, damping: 14 };

function reactionFor(e: ZuZuExpression): TargetAndTransition {
  if (e === 'happy') {
    return {
      y: [0, 4, -20, 0, -5, 0],
      scaleY: [1, 0.9, 1.06, 0.95, 1.02, 1],
      transition: { duration: 0.9, ease: 'easeOut' },
    };
  }
  if (e === 'celebrate') {
    return {
      y: [0, 5, -26, 0, 5, -26, 0],
      scaleY: [1, 0.88, 1.08, 0.92, 0.88, 1.08, 1],
      rotate: [0, 0, -5, 0, 0, 5, 0],
      transition: { duration: 1.3, ease: 'easeOut' },
    };
  }
  return { y: 0, scaleY: 1, rotate: 0 };
}

function shadowFor(e: ZuZuExpression): TargetAndTransition {
  if (e === 'happy') return { scaleX: [1, 1.05, 0.75, 1, 0.92, 1], transition: { duration: 0.9 } };
  if (e === 'celebrate') return { scaleX: [1, 1.05, 0.7, 1, 1.05, 0.7, 1], transition: { duration: 1.3 } };
  return { scaleX: 1 };
}

/** The head floats a little above the body; the treads stay on the ground. */
function headFor(e: ZuZuExpression): TargetAndTransition {
  switch (e) {
    case 'listening':
      return { rotate: -6, y: 0, transition: settle };
    case 'thinking':
      return { rotate: [-3, 3, -3], y: [0, -2, 0], transition: { rotate: loop(1.8), y: loop(0.9) } };
    case 'gentle':
      return { rotate: 4, y: [0, -1.5, 0], transition: { rotate: { type: 'spring', stiffness: 80, damping: 16 }, y: loop(4.5) } };
    case 'happy':
    case 'celebrate':
      return { rotate: 0, y: 0, transition: settle };
    default:
      return { rotate: 0, y: [0, -3, 0], transition: { rotate: settle, y: loop(3.2) } };
  }
}

/** Ears perk up while the child types and bounce when celebrating. */
function earsFor(e: ZuZuExpression, delay: number): TargetAndTransition {
  if (e === 'listening') return { scale: [1, 1.08, 1], transition: loop(1.2, delay) };
  if (e === 'celebrate') return { scaleY: [1, 1.15, 0.9, 1.15, 1], transition: { duration: 1.2, delay } };
  return { scale: 1, scaleY: 1 };
}

/** Tread ridges slide to look like rolling. */
function treadFor(e: ZuZuExpression): TargetAndTransition {
  if (e === 'celebrate') return { y: [0, 10, 20, 10, 0, -10, 0], transition: { duration: 1.3, ease: 'easeInOut' } };
  if (e === 'happy') return { y: [0, 10, 0], transition: { duration: 0.9, ease: 'easeInOut' } };
  return { y: 0 };
}

// ── Parts ───────────────────────────────────────────────────────────────────

function Tread({ x, clip, fill, roll, reduce }: {
  x: number; clip: string; fill: string; roll: TargetAndTransition; reduce: boolean;
}) {
  // Extra ridges above and below so the pattern never shows a gap while it slides.
  const ridges = Array.from({ length: 12 }, (_, i) => 174 + i * 10);
  return (
    <g>
      <rect x={x} y="194" width="70" height="68" rx="24" fill={fill} />
      <g clipPath={clip}>
        <motion.g animate={reduce ? {} : roll}>
          {ridges.map(y => (
            <line key={y} x1={x} y1={y} x2={x + 70} y2={y} stroke="#0E1013" strokeWidth="3" opacity="0.8" />
          ))}
        </motion.g>
      </g>
    </g>
  );
}

function Hub({ cx, orange }: { cx: number; orange: string }) {
  return (
    <g>
      <circle cx={cx} cy="229" r="15" fill="#1A1D21" />
      <circle cx={cx} cy="229" r="12" fill={orange} />
      <circle cx={cx} cy="229" r="7" fill="none" stroke="#D96F0C" strokeWidth="2" />
    </g>
  );
}

/** The chest slot: a steady light, or a small light scanning side to side while thinking. */
function ChestLight({ thinking, reduce }: { thinking: boolean; reduce: boolean }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      {/* Plain rects inside motion.g: on a motion.rect, x would mean "move", not position. */}
      {thinking ? (
        <motion.g
          key="scan"
          initial={{ opacity: 0 }}
          animate={reduce ? { opacity: 1 } : { opacity: 1, x: [-9, 9, -9], transition: { x: loop(1.2) } }}
          exit={{ opacity: 0 }}
        >
          <rect x="105" y="191" width="10" height="4" rx="2" fill="#FFF4E5" />
        </motion.g>
      ) : (
        <motion.g key="steady" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <rect x="99" y="191" width="22" height="4" rx="2" fill="#FFE4C4" />
        </motion.g>
      )}
    </AnimatePresence>
  );
}

function Antenna({ expression, reduce, ball, orange }: {
  expression: ZuZuExpression; reduce: boolean; ball: string; orange: string;
}) {
  const thinking = expression === 'thinking';
  const party = expression === 'celebrate';
  return (
    <g>
      <motion.g
        style={svgOrigin('50%', '100%')}
        animate={reduce ? {} : thinking
          ? { rotate: [-10, 10, -10], transition: loop(0.9) }
          : party
            ? { rotate: [0, -20, 20, -20, 20, 0], transition: { duration: 1.2 } }
            : { rotate: [-2, 2, -2], transition: loop(3.2) }}
      >
        <rect x="107.5" y="22" width="5" height="30" rx="2.5" fill="#2A2D33" />
        {/* Glow behind the ball while thinking / celebrating */}
        <motion.circle
          cx="110" cy="16" r="19" fill="#FFA23A"
          style={svgOrigin('50%', '50%')}
          initial={{ opacity: 0 }}
          animate={thinking || party
            ? (reduce ? { opacity: 0.3 } : { opacity: [0.1, 0.45, 0.1], scale: [0.8, 1.15, 0.8], transition: loop(1.2) })
            : { opacity: 0, scale: 0.8 }}
        />
        <circle cx="110" cy="16" r="11" fill={ball} />
      </motion.g>
      <rect x="88" y="46" width="44" height="12" rx="6" fill={orange} />
    </g>
  );
}

function Sparkles() {
  const sparks = [
    { x: -6, y: 40, c: '#FBBF24', d: 0 },
    { x: 226, y: 30, c: '#FB7185', d: 0.1 },
    { x: 2, y: 160, c: '#38BDF8', d: 0.25 },
    { x: 218, y: 150, c: '#A78BFA', d: 0.15 },
    { x: 140, y: -20, c: '#34D399', d: 0.3 },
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

// ── Faces (glowing, on the screen) ──────────────────────────────────────────
// Screen area: x=41..179, y=69..165. Eyes at (82, 111) and (138, 111).

function faceKey(e: ZuZuExpression) {
  // idle and listening share eyes (they glance down while listening).
  return e === 'listening' ? 'idle' : e;
}

function FaceExpression({ expression, reduce }: { expression: ZuZuExpression; reduce: boolean }) {
  switch (expression) {
    case 'thinking':  return <ThinkingFace />;
    case 'happy':     return <HappyFace />;
    case 'celebrate': return <CelebrateFace />;
    case 'gentle':    return <GentleFace reduce={reduce} />;
    default:          return <IdleFace looking={expression === 'listening'} reduce={reduce} />;
  }
}

function RingEye({ cx, cy, r = 17, stroke = 6 }: { cx: number; cy: number; r?: number; stroke?: number }) {
  return (
    <g style={{ transformBox: 'fill-box', transformOrigin: 'center' }} className="animate-blink-eye">
      <circle cx={cx} cy={cy} r={r} fill={SCREEN_DARK} stroke={GLOW} strokeWidth={stroke} />
      <circle cx={cx - r * 0.35} cy={cy - r * 0.35} r={r * 0.32} fill="#E9FBFF" />
    </g>
  );
}

function IdleFace({ looking, reduce }: { looking: boolean; reduce: boolean }) {
  return (
    <g>
      {/* While listening, the eyes glance down toward the text box. */}
      <motion.g
        animate={looking ? { x: -3, y: 5 } : { x: 0, y: 0 }}
        transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 300, damping: 20 }}
      >
        <RingEye cx={82} cy={111} />
        <RingEye cx={138} cy={111} />
      </motion.g>
      <path d="M 96 134 L 124 134 Q 124 154 110 154 Q 96 154 96 134 Z" fill={GLOW} />
    </g>
  );
}

function ThinkingFace() {
  return (
    <g>
      <circle cx="84" cy="117" r="8" fill={GLOW} className="animate-think-dot-1" />
      <circle cx="110" cy="117" r="8" fill={GLOW} className="animate-think-dot-2" />
      <circle cx="136" cy="117" r="8" fill={GLOW} className="animate-think-dot-3" />
    </g>
  );
}

function HappyFace() {
  return (
    <g>
      <path d="M 68 116 Q 82 98 96 116" stroke={GLOW} strokeWidth="6" strokeLinecap="round" fill="none" />
      <path d="M 124 116 Q 138 98 152 116" stroke={GLOW} strokeWidth="6" strokeLinecap="round" fill="none" />
      <path d="M 92 132 L 128 132 Q 128 156 110 156 Q 92 156 92 132 Z" fill={GLOW} />
      <Cheeks />
    </g>
  );
}

function Star({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const rr = i % 2 === 0 ? r : r * 0.45;
    return `${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`;
  });
  return <polygon points={pts.join(' ')} fill={GLOW} strokeLinejoin="round" stroke={GLOW} strokeWidth="2" />;
}

function CelebrateFace() {
  return (
    <g>
      <Star cx={82} cy={110} r={18} />
      <Star cx={138} cy={110} r={18} />
      <path d="M 90 132 L 130 132 Q 130 160 110 160 Q 90 160 90 132 Z" fill={GLOW} />
      <Cheeks />
    </g>
  );
}

function Cheeks() {
  return (
    <g opacity="0.55">
      <ellipse cx="60" cy="136" rx="8" ry="5" fill="#FF9EC4" />
      <ellipse cx="160" cy="136" rx="8" ry="5" fill="#FF9EC4" />
    </g>
  );
}

function GentleFace({ reduce }: { reduce: boolean }) {
  // Softer, smaller eyes and a small smile, with a slow "breathing" glow.
  return (
    <motion.g animate={reduce ? {} : { opacity: [0.8, 1, 0.8], transition: loop(4.5) }}>
      <RingEye cx={84} cy={113} r={14} stroke={5} />
      <RingEye cx={136} cy={113} r={14} stroke={5} />
      <path d="M 100 140 Q 110 148 120 140" stroke={GLOW} strokeWidth="5" strokeLinecap="round" fill="none" />
    </motion.g>
  );
}
