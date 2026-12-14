import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Wrapped2026Summary } from '../../types';
import {
  Activity,
  Clock,
  Disc,
  Globe,
  Mic2,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  Users,
} from '../Icons.tsx';
import { useWrappedCountUp } from './WrappedSpecialScreens.tsx';

const WRAPPED_TOTAL = 28;
const stagger = (ms: number): React.CSSProperties => ({ '--d': `${ms}ms` } as React.CSSProperties);

const CHROME_TEXT_CLASS =
  'bg-gradient-to-b from-white via-zinc-100 to-zinc-400 bg-clip-text text-transparent drop-shadow-[0_4px_24px_rgba(255,255,255,0.16)]';

const BannerStarburst: React.FC<{ className?: string }> = ({ className = 'w-6 h-6 text-[#D9FF00]' }) => (
  <svg aria-hidden="true" viewBox="0 0 80 80" className={`pointer-events-none ${className}`}>
    <path fill="currentColor" d="M40 0 L45 35 L80 40 L45 45 L40 80 L35 45 L0 40 L35 35 Z" />
  </svg>
);

const SkewedTag: React.FC<{
  children: React.ReactNode;
  variant?: 'cobalt' | 'lime' | 'emerald';
  className?: string;
}> = ({ children, variant = 'cobalt', className = '' }) => {
  const styleMap = {
    cobalt: 'bg-[#2563EB] text-white shadow-[3px_3px_0_rgba(255,255,255,0.92)]',
    lime: 'bg-[#D9FF00] text-[#070709] shadow-[3px_3px_0_#2563EB]',
    emerald: 'bg-[#1ED760] text-[#070709] shadow-[3px_3px_0_rgba(255,255,255,0.85)]',
  };
  return (
    <div className={`inline-block -skew-x-12 px-2.5 py-0.5 ${styleMap[variant]} ${className}`}>
      <span className="block skew-x-12 font-sans text-[10px] sm:text-[11px] font-extrabold uppercase tracking-[0.16em]">
        {children}
      </span>
    </div>
  );
};

const ScreenKicker: React.FC<{ num: string; label: string; accent?: 'lime' | 'cobalt' | 'emerald' }> = ({
  num,
  label,
  accent = 'lime',
}) => (
  <div className="wrapped-block flex items-center gap-3 mb-2 sm:mb-3 shrink-0" style={stagger(90)}>
    <SkewedTag variant={accent}>
      {num} / {WRAPPED_TOTAL}
    </SkewedTag>
    <span className="font-sans text-[10px] sm:text-xs font-bold uppercase tracking-[0.18em] text-zinc-300 truncate">
      {label}
    </span>
    <span className="hidden sm:block h-px flex-1 bg-white/15" />
  </div>
);

const EmptyWrappedNotice: React.FC<{ message: string }> = ({ message }) => (
  <div
    className="wrapped-block mt-4 bg-[#0B0C11]/90 border border-white/12 shadow-[4px_4px_0_#D9FF00] rounded-lg px-4 py-4 sm:px-5 sm:py-5 text-xs sm:text-sm text-zinc-300 max-w-md"
    style={stagger(750)}
  >
    {message}
  </div>
);

const formatDurationClock = (seconds: number): string => {
  const safe = Math.max(0, Math.round(seconds || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
};

const EXPLICIT_BLURRED_WORDS = [
  { word: 'FUCK', top: '14%', left: '12%', fx0: '-28px', fy0: '36px', fx1: '32px', fy1: '-42px', fr0: '-12deg', fr1: '8deg', dur: '1.95s', del: '0ms', color: '#D9FF00', size: 'clamp(1.6rem, 5vw, 2.8rem)' },
  { word: 'SHIT', top: '22%', left: '66%', fx0: '30px', fy0: '26px', fx1: '-26px', fy1: '-38px', fr0: '10deg', fr1: '-9deg', dur: '2.05s', del: '90ms', color: '#FFFFFF', size: 'clamp(1.5rem, 4.4vw, 2.5rem)' },
  { word: 'BITCH', top: '36%', left: '18%', fx0: '-36px', fy0: '22px', fx1: '28px', fy1: '-36px', fr0: '-8deg', fr1: '11deg', dur: '1.9s', del: '160ms', color: '#60A5FA', size: 'clamp(1.4rem, 4.2vw, 2.3rem)' },
  { word: 'DAMN', top: '16%', left: '44%', fx0: '18px', fy0: '40px', fx1: '-18px', fy1: '-44px', fr0: '6deg', fr1: '-8deg', dur: '2.0s', del: '60ms', color: '#1ED760', size: 'clamp(1.35rem, 4vw, 2.2rem)' },
  { word: 'FUCKING', top: '62%', left: '10%', fx0: '-24px', fy0: '34px', fx1: '36px', fy1: '-28px', fr0: '-14deg', fr1: '6deg', dur: '2.05s', del: '120ms', color: '#FFFFFF', size: 'clamp(1.45rem, 4.6vw, 2.5rem)' },
  { word: 'BULLSHIT', top: '54%', left: '62%', fx0: '26px', fy0: '30px', fx1: '-30px', fy1: '-34px', fr0: '9deg', fr1: '-10deg', dur: '1.95s', del: '40ms', color: '#D9FF00', size: 'clamp(1.45rem, 4.5vw, 2.4rem)' },
  { word: 'ASS', top: '76%', left: '26%', fx0: '-20px', fy0: '26px', fx1: '24px', fy1: '-40px', fr0: '-10deg', fr1: '12deg', dur: '1.85s', del: '200ms', color: '#60A5FA', size: 'clamp(1.55rem, 4.8vw, 2.6rem)' },
  { word: 'HELL', top: '72%', left: '72%', fx0: '28px', fy0: '24px', fx1: '-24px', fy1: '-36px', fr0: '12deg', fr1: '-6deg', dur: '2.0s', del: '140ms', color: '#1ED760', size: 'clamp(1.4rem, 4.2vw, 2.25rem)' },
  { word: 'MOTHERFUCKER', top: '44%', left: '46%', fx0: '-30px', fy0: '28px', fx1: '30px', fy1: '-32px', fr0: '-6deg', fr1: '7deg', dur: '2.1s', del: '80ms', color: '#D9FF00', size: 'clamp(1.25rem, 3.8vw, 2.1rem)' },
  { word: 'BASTARD', top: '84%', left: '50%', fx0: '20px', fy0: '22px', fx1: '-28px', fy1: '-38px', fr0: '8deg', fr1: '-11deg', dur: '1.92s', del: '180ms', color: '#FFFFFF', size: 'clamp(1.35rem, 4vw, 2.15rem)' },
  { word: 'CRAP', top: '28%', left: '80%', fx0: '16px', fy0: '32px', fx1: '-26px', fy1: '-30px', fr0: '-11deg', fr1: '9deg', dur: '1.88s', del: '220ms', color: '#D9FF00', size: 'clamp(1.3rem, 3.8vw, 2rem)' },
  { word: 'DICK', top: '66%', left: '44%', fx0: '-22px', fy0: '30px', fx1: '26px', fy1: '-34px', fr0: '7deg', fr1: '-9deg', dur: '1.96s', del: '110ms', color: '#60A5FA', size: 'clamp(1.35rem, 4vw, 2.1rem)' },
] as const;

const CLEAN_FLOAT_PARTICLES = [
  { kind: 'butterfly', top: '16%', left: '14%', fx0: '-28px', fy0: '40px', fx1: '38px', fy1: '-46px', fr0: '-16deg', fr1: '14deg', dur: '2.05s', del: '0ms', color: '#D9FF00', size: 38 },
  { kind: 'star', top: '20%', left: '74%', fx0: '26px', fy0: '32px', fx1: '-30px', fy1: '-42px', fr0: '12deg', fr1: '-22deg', dur: '1.95s', del: '80ms', color: '#FFFFFF', size: 28 },
  { kind: 'butterfly', top: '34%', left: '78%', fx0: '32px', fy0: '28px', fx1: '-36px', fy1: '-44px', fr0: '14deg', fr1: '-14deg', dur: '2.05s', del: '140ms', color: '#1ED760', size: 42 },
  { kind: 'star', top: '14%', left: '46%', fx0: '-14px', fy0: '34px', fx1: '18px', fy1: '-46px', fr0: '-20deg', fr1: '24deg', dur: '1.9s', del: '50ms', color: '#D9FF00', size: 32 },
  { kind: 'butterfly', top: '64%', left: '16%', fx0: '-34px', fy0: '30px', fx1: '42px', fy1: '-48px', fr0: '-14deg', fr1: '18deg', dur: '2.05s', del: '110ms', color: '#60A5FA', size: 40 },
  { kind: 'star', top: '42%', left: '12%', fx0: '-22px', fy0: '34px', fx1: '28px', fy1: '-38px', fr0: '10deg', fr1: '-18deg', dur: '1.92s', del: '180ms', color: '#1ED760', size: 26 },
  { kind: 'butterfly', top: '68%', left: '72%', fx0: '30px', fy0: '34px', fx1: '-32px', fy1: '-46px', fr0: '18deg', fr1: '-16deg', dur: '2.0s', del: '60ms', color: '#D9FF00', size: 36 },
  { kind: 'star', top: '78%', left: '34%', fx0: '-18px', fy0: '26px', fx1: '24px', fy1: '-40px', fr0: '-12deg', fr1: '20deg', dur: '1.88s', del: '160ms', color: '#FFFFFF', size: 30 },
  { kind: 'butterfly', top: '26%', left: '34%', fx0: '-24px', fy0: '32px', fx1: '26px', fy1: '-42px', fr0: '-10deg', fr1: '16deg', dur: '2.02s', del: '90ms', color: '#FFFFFF', size: 34 },
  { kind: 'star', top: '54%', left: '82%', fx0: '24px', fy0: '24px', fx1: '-28px', fy1: '-38px', fr0: '16deg', fr1: '-14deg', dur: '1.94s', del: '200ms', color: '#60A5FA', size: 28 },
  { kind: 'butterfly', top: '80%', left: '58%', fx0: '20px', fy0: '24px', fx1: '-24px', fy1: '-42px', fr0: '12deg', fr1: '-18deg', dur: '1.98s', del: '120ms', color: '#1ED760', size: 36 },
  { kind: 'star', top: '56%', left: '48%', fx0: '-16px', fy0: '30px', fx1: '20px', fy1: '-40px', fr0: '-18deg', fr1: '18deg', dur: '1.9s', del: '150ms', color: '#D9FF00', size: 24 },
] as const;

const ButterflySvg: React.FC<{ color: string; size: number }> = ({ color, size }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 64 64" className="wrapped-butterfly-flap">
    <path
      fill={color}
      fillOpacity="0.92"
      d="M32 29 C24 14, 6 10, 8 25 C10 34, 21 35, 30 33 C20 36, 12 45, 17 53 C22 59, 30 49, 32 37 C34 49, 42 59, 47 53 C52 45, 44 36, 34 33 C43 35, 54 34, 56 25 C58 10, 40 14, 32 29 Z"
    />
    <rect x="30.5" y="21" width="3" height="22" rx="1.5" fill="#070709" fillOpacity="0.85" />
  </svg>
);

const CleanStarSvg: React.FC<{ color: string; size: number }> = ({ color, size }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 64 64">
    <path
      fill={color}
      d="M32 4 L38 25 L60 32 L38 39 L32 60 L26 39 L4 32 L26 25 Z"
    />
  </svg>
);

/* ==========================================================================
 * 1. SCREEN 08: EXPLICIT INDEX (No track spoiler!)
 * ========================================================================== */
export const ExplicitIndexScreen: React.FC<{
  summary: Wrapped2026Summary;
  isActiveSlide: boolean;
}> = ({ summary, isActiveSlide }) => {
  const ep = summary.explicitProfile;
  const hasExplicitData = Boolean(summary.hasAnyData && ep);
  const isExplicitHeavy = (ep?.explicitPercent ?? 0) >= 50;

  const [phase, setPhase] = useState<'intro' | 'fadeout' | 'revealed'>(() =>
    !isActiveSlide || !hasExplicitData ? 'revealed' : 'intro'
  );
  const [shutterOpen, setShutterOpen] = useState(!isActiveSlide);

  useEffect(() => {
    if (!isActiveSlide || !hasExplicitData) {
      setPhase('revealed');
      setShutterOpen(true);
      return;
    }
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setPhase('revealed');
      setShutterOpen(true);
      return;
    }
    setPhase('intro');
    setShutterOpen(false);
    const tFadeOut = window.setTimeout(() => setPhase('fadeout'), 1850);
    const tReveal = window.setTimeout(() => setPhase('revealed'), 2150);
    const tShutter = window.setTimeout(() => setShutterOpen(true), 2550);
    return () => {
      window.clearTimeout(tFadeOut);
      window.clearTimeout(tReveal);
      window.clearTimeout(tShutter);
    };
  }, [isActiveSlide, hasExplicitData]);

  const showContent = phase !== 'intro';
  const animatedExplicitPct = useWrappedCountUp(
    ep?.explicitPercent || 0,
    isActiveSlide && showContent,
    1400,
    420
  );

  const verdictText = !ep
    ? ''
    : ep.explicitPercent >= 70
    ? 'Фильтры отключены — вы выбираете самую прямую и честную подачу без купюр.'
    : ep.explicitPercent >= 35
    ? 'Уверенный баланс: в вашей ротации органично уживаются и острые [E]-релизы, и чистый звук.'
    : ep.explicitPercent > 0
    ? 'Аккуратный отбор — треки с пометкой [E] включаются лишь под особое настроение.'
    : 'Абсолютно чистая ротация — ни одного Explicit-трека за весь сезон 2026.';

  const introPortal =
    isActiveSlide && hasExplicitData && phase !== 'revealed' && typeof document !== 'undefined'
      ? createPortal(
          <div
            aria-hidden="true"
            className="wrapped-portal-fade-in pointer-events-none fixed inset-0 z-[185] overflow-hidden"
          >
            <div
              className="absolute inset-0 bg-[#050507] transition-opacity duration-300 ease-out"
              style={{ opacity: phase === 'fadeout' ? 0 : 1 }}
            >
              {/* Soft ambient radial wash matching mode */}
              <div
                className="absolute inset-0"
                style={{
                  background: isExplicitHeavy
                    ? 'radial-gradient(circle at 50% 48%, rgba(217,255,0,0.20) 0%, rgba(37,99,235,0.18) 48%, transparent 78%)'
                    : 'radial-gradient(circle at 50% 48%, rgba(30,215,96,0.20) 0%, rgba(217,255,0,0.14) 48%, transparent 78%)',
                }}
              />

              {/* Flying Blurred English Profanity OR Flying Stars & Butterflies */}
              {isExplicitHeavy
                ? EXPLICIT_BLURRED_WORDS.map((item, idx) => (
                    <div
                      key={`${item.word}-${idx}`}
                      className="wrapped-float-particle absolute select-none"
                      style={
                        {
                          top: item.top,
                          left: item.left,
                          '--fx0': item.fx0,
                          '--fy0': item.fy0,
                          '--fx1': item.fx1,
                          '--fy1': item.fy1,
                          '--fr0': item.fr0,
                          '--fr1': item.fr1,
                          '--fdur': item.dur,
                          '--fdel': item.del,
                          '--fop': '0.9',
                        } as React.CSSProperties
                      }
                    >
                      <span
                        className="inline-block font-display font-black uppercase tracking-tight"
                        style={{
                          fontSize: item.size,
                          color: item.color,
                          filter: 'blur(6px)',
                        }}
                      >
                        {item.word}
                      </span>
                    </div>
                  ))
                : CLEAN_FLOAT_PARTICLES.map((item, idx) => (
                    <div
                      key={`${item.kind}-${idx}`}
                      className="wrapped-float-particle absolute select-none"
                      style={
                        {
                          top: item.top,
                          left: item.left,
                          '--fx0': item.fx0,
                          '--fy0': item.fy0,
                          '--fx1': item.fx1,
                          '--fy1': item.fy1,
                          '--fr0': item.fr0,
                          '--fr1': item.fr1,
                          '--fdur': item.dur,
                          '--fdel': item.del,
                          '--fop': '0.95',
                        } as React.CSSProperties
                      }
                    >
                      {item.kind === 'butterfly' ? (
                        <ButterflySvg color={item.color} size={item.size} />
                      ) : (
                        <CleanStarSvg color={item.color} size={item.size} />
                      )}
                    </div>
                  ))}

              {/* Center Editorial Intro Caption */}
              <div className="relative z-10 h-full flex flex-col items-center justify-center text-center px-6">
                <div className="wrapped-block bg-[#070709]/85 border border-white/15 px-5 py-3.5 rounded-lg shadow-[4px_4px_0_#2563EB]" style={stagger(120)}>
                  <div className="font-sans text-[10px] sm:text-xs font-extrabold uppercase tracking-[0.26em] text-[#D9FF00]">
                    {isExplicitHeavy ? 'ОСТРЫЙ СИГНАЛ · 18+' : 'ЧИСТЫЙ СИГНАЛ'}
                  </div>
                  <div
                    className={`mt-1 font-display font-black uppercase leading-tight ${CHROME_TEXT_CLASS}`}
                    style={{ fontSize: 'clamp(1.2rem, 4vw, 2rem)' }}
                  >
                    {isExplicitHeavy ? 'Много текста без купюр...' : 'Лёгкое и чистое звучание...'}
                  </div>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="flex flex-col justify-center h-full w-full max-w-4xl mx-auto">
      {introPortal}

      <div
        key={showContent ? 'explicit-shown' : 'explicit-waiting'}
        className={showContent ? 'opacity-100 transition-opacity duration-300' : 'opacity-0 pointer-events-none'}
      >
        <ScreenKicker num="08" label="EXPLICIT-ИНДЕКС" accent="lime" />
        <h2
          className={`wrapped-block font-display font-black uppercase leading-tight ${CHROME_TEXT_CLASS}`}
          style={{ ...stagger(160), fontSize: 'clamp(1.35rem, 3.8vw, 2.35rem)' }}
        >
          Без цензуры или на чистом звуке?
        </h2>

        {!hasExplicitData || !ep ? (
          <EmptyWrappedNotice message="Баланс Explicit и чистых треков появится после нескольких прослушиваний." />
        ) : (
          <div className="mt-4 sm:mt-5 space-y-3.5">
            {/* Hero Explicit Meter with Sliding Censor Tape */}
            <div
              className="wrapped-block relative overflow-hidden bg-[#0B0C11]/92 border border-white/14 rounded-lg p-5 sm:p-7 shadow-[6px_6px_0_#2563EB]"
              style={stagger(360)}
            >
              <BannerStarburst className="hidden sm:block absolute right-5 top-5 w-7 h-7 text-[#D9FF00]" />

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4 sm:gap-5">
                  {/* Censored [ E ] Emblem */}
                  <div className="relative w-16 h-16 sm:w-20 sm:h-20 shrink-0 rounded-md bg-[#070709] border-2 border-[#D9FF00] flex items-center justify-center overflow-hidden shadow-[4px_4px_0_#2563EB]">
                    <span className="font-display text-3xl sm:text-4xl font-black text-[#D9FF00]">E</span>
                    {/* Sliding censor shutter */}
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-[#D9FF00] flex items-center justify-center transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
                      style={{
                        transform: shutterOpen ? 'translate3d(110%, -12%, 0) rotate(8deg)' : 'translate3d(0, 0, 0)',
                        opacity: shutterOpen ? 0 : 1,
                      }}
                    >
                      <ShieldAlert size={24} className="text-[#070709]" />
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5">
                      <SkewedTag variant={ep.explicitPercent >= 50 ? 'lime' : 'cobalt'}>
                        {ep.explicitPercent >= 50 ? 'EXPLICIT ПРЕОБЛАДАЕТ' : 'ЧИСТАЯ РОТАЦИЯ'}
                      </SkewedTag>
                    </div>
                    <div className={`font-display text-4xl sm:text-5xl font-black tabular-nums leading-none ${CHROME_TEXT_CLASS}`}>
                      {animatedExplicitPct}%
                    </div>
                    <div className="mt-1 text-xs sm:text-sm text-zinc-300">
                      прослушиваний с пометкой <span className="text-[#D9FF00] font-bold">[E]</span>
                    </div>
                  </div>
                </div>

                <div className="sm:max-w-xs text-xs sm:text-sm text-zinc-200 leading-relaxed bg-[#070709]/80 border border-white/10 rounded-md p-3.5">
                  {verdictText}
                </div>
              </div>

              {/* Dual Split Bar */}
              <div className="mt-5">
                <div className="flex justify-between text-[11px] font-extrabold uppercase tracking-[0.12em] mb-2 tabular-nums">
                  <span className="text-[#D9FF00]">Explicit · {ep.explicitPercent}%</span>
                  <span className="text-[#60A5FA]">Clean · {ep.cleanPercent}%</span>
                </div>
                <div className="h-3 bg-white/10 overflow-hidden flex rounded-sm">
                  <div
                    className="wrapped-bar-grow bg-[#D9FF00] h-full"
                    style={{ ...stagger(650), width: `${ep.explicitPercent}%` }}
                  />
                  <div
                    className="wrapped-bar-grow bg-[#2563EB] h-full"
                    style={{ ...stagger(880), width: `${ep.cleanPercent}%` }}
                  />
                </div>
              </div>
            </div>

            {/* 3-Column Real Stats Strip (Strictly NO top explicit track spoiler) */}
            <div className="grid grid-cols-3 border border-white/12 rounded-lg bg-[#0B0C11]/90 divide-x divide-white/10 overflow-hidden">
              <div className="wrapped-block p-3.5 sm:p-4" style={stagger(980)}>
                <div className="text-[10px] uppercase tracking-[0.12em] text-zinc-400 font-semibold">С пометкой [E]</div>
                <div className="mt-1 font-display text-xl sm:text-2xl font-black text-[#D9FF00] tabular-nums">
                  {ep.explicitListens}
                </div>
                <div className="text-[10px] text-zinc-400">прослушиваний</div>
              </div>
              <div className="wrapped-block p-3.5 sm:p-4" style={stagger(1200)}>
                <div className="text-[10px] uppercase tracking-[0.12em] text-zinc-400 font-semibold">Без цензуры-тега</div>
                <div className="mt-1 font-display text-xl sm:text-2xl font-black text-white tabular-nums">
                  {ep.cleanListens}
                </div>
                <div className="text-[10px] text-zinc-400">чистых просл.</div>
              </div>
              <div className="wrapped-block p-3.5 sm:p-4" style={stagger(1420)}>
                <div className="text-[10px] uppercase tracking-[0.12em] text-zinc-400 font-semibold">Разных [E]</div>
                <div className="mt-1 font-display text-xl sm:text-2xl font-black text-[#1ED760] tabular-nums">
                  {ep.uniqueExplicitTracks}
                </div>
                <div className="text-[10px] text-zinc-400">уникальных треков</div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/* ==========================================================================
 * 2. SCREEN 13: COLLABORATION OF THE YEAR (Yin-Yang Two-Dots Orbit -> Flash -> Card)
 * ========================================================================== */
export const CollabYearScreen: React.FC<{
  summary: Wrapped2026Summary;
  isActiveSlide: boolean;
}> = ({ summary, isActiveSlide }) => {
  const cp = summary.collabProfile;
  const topCollab = cp?.topCollabTrack;
  const hasCollabData = Boolean(summary.hasAnyData && cp);

  const [phase, setPhase] = useState<'orbit' | 'flash' | 'revealed'>(() =>
    !isActiveSlide || !hasCollabData ? 'revealed' : 'orbit'
  );
  const [merged, setMerged] = useState(!isActiveSlide);

  useEffect(() => {
    if (!isActiveSlide || !hasCollabData) {
      setPhase('revealed');
      setMerged(true);
      return;
    }
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setPhase('revealed');
      setMerged(true);
      return;
    }
    setPhase('orbit');
    setMerged(false);
    const tFlash = window.setTimeout(() => setPhase('flash'), 1880);
    const tReveal = window.setTimeout(() => setPhase('revealed'), 2760);
    const tMerge = window.setTimeout(() => setMerged(true), 2320);
    return () => {
      window.clearTimeout(tFlash);
      window.clearTimeout(tReveal);
      window.clearTimeout(tMerge);
    };
  }, [isActiveSlide, hasCollabData]);

  const showContent = phase !== 'orbit';
  const animatedCollabListens = useWrappedCountUp(
    topCollab?.listens || 0,
    isActiveSlide && showContent && Boolean(topCollab),
    1400,
    380
  );
  const soloPercent = cp ? Math.max(0, 100 - cp.collabPercent) : 100;

  const yinYangPortal =
    isActiveSlide && hasCollabData && phase !== 'revealed' && typeof document !== 'undefined'
      ? createPortal(
          <div
            aria-hidden="true"
            className="wrapped-portal-fade-in pointer-events-none fixed inset-0 z-[185] overflow-hidden"
          >
            {phase === 'orbit' && (
              <div className="absolute inset-0 bg-[#050507] flex flex-col items-center justify-center px-6 text-center">
                <div
                  className="absolute w-72 h-72 sm:w-96 sm:h-96 rounded-full opacity-40"
                  style={{
                    background:
                      'radial-gradient(circle, rgba(37,99,235,0.34) 0%, rgba(217,255,0,0.22) 52%, transparent 78%)',
                  }}
                />

                {/* Yin-Yang Two-Dots Orbiting Vortex */}
                <div className="wrapped-yinyang-vortex relative w-48 h-48 sm:w-56 sm:h-56 flex items-center justify-center">
                  {/* Subtle Yin-Yang S-curve ring emblem */}
                  <svg aria-hidden="true" viewBox="0 0 120 120" className="w-full h-full opacity-55">
                    <circle cx="60" cy="60" r="52" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1.5" strokeDasharray="6 5" />
                    <path
                      d="M60 8 A52 52 0 0 1 60 112 A26 26 0 0 1 60 60 A26 26 0 0 0 60 8 Z"
                      fill="rgba(37,99,235,0.22)"
                    />
                    <path
                      d="M60 8 A52 52 0 0 0 60 112 A26 26 0 0 0 60 60 A26 26 0 0 1 60 8 Z"
                      fill="rgba(217,255,0,0.18)"
                    />
                  </svg>

                  {/* Dot 1: Cobalt / Chrome White */}
                  <div className="absolute top-1 left-1/2 -translate-x-1/2">
                    <div className="wrapped-yinyang-counter w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-white border-4 border-[#2563EB] shadow-[0_0_28px_rgba(37,99,235,0.85)] flex items-center justify-center">
                      <span className="w-3.5 h-3.5 rounded-full bg-[#2563EB]" />
                    </div>
                  </div>

                  {/* Dot 2: Acid Lime / Obsidian */}
                  <div className="absolute bottom-1 left-1/2 -translate-x-1/2">
                    <div className="wrapped-yinyang-counter w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-[#D9FF00] border-4 border-[#070709] shadow-[0_0_28px_rgba(217,255,0,0.85)] flex items-center justify-center">
                      <span className="w-3.5 h-3.5 rounded-full bg-[#070709]" />
                    </div>
                  </div>
                </div>

                <div className="wrapped-block relative z-10 mt-6" style={stagger(120)}>
                  <div className="font-sans text-[10px] sm:text-xs font-extrabold uppercase tracking-[0.28em] text-[#D9FF00]">
                    ИНЬ И ЯН СЕЗОНА
                  </div>
                  <div
                    className={`mt-1.5 font-display font-black uppercase leading-tight ${CHROME_TEXT_CLASS}`}
                    style={{ fontSize: 'clamp(1.2rem, 4vw, 2rem)' }}
                  >
                    Два голоса сходятся в одной точке...
                  </div>
                </div>
              </div>
            )}

            {phase === 'flash' && (
              <div className="absolute inset-0 flex items-center justify-center">
                <div
                  key="collab-yinyang-flash"
                  className="wrapped-flash-burst absolute inset-0"
                  style={{
                    background:
                      'radial-gradient(circle at 50% 48%, rgba(255,255,255,0.98) 0%, rgba(217,255,0,0.72) 42%, rgba(37,99,235,0.34) 72%, rgba(7,7,9,0) 92%)',
                  }}
                />
                <div className="wrapped-shockwave-ring w-44 h-44 rounded-full border-4 border-[#D9FF00] shadow-[0_0_45px_#D9FF00]" />
              </div>
            )}
          </div>,
          document.body
        )
      : null;

  return (
    <div className="relative flex flex-col justify-center h-full w-full max-w-4xl mx-auto">
      {yinYangPortal}

      <div
        key={showContent ? 'collab-shown' : 'collab-waiting'}
        className={showContent ? 'opacity-100 transition-opacity duration-300' : 'opacity-0 pointer-events-none'}
      >
        <ScreenKicker num="13" label="КОЛЛАБ ГОДА" accent="cobalt" />
        <h2
          className={`wrapped-block font-display font-black uppercase leading-tight ${CHROME_TEXT_CLASS}`}
          style={{ ...stagger(160), fontSize: 'clamp(1.35rem, 3.8vw, 2.3rem)' }}
        >
          Когда голоса звучат вместе
        </h2>

        {!hasCollabData || !cp ? (
          <EmptyWrappedNotice message="Статистика совместных треков появится после нескольких прослушиваний." />
        ) : (
          <div className="mt-4 space-y-3.5">
            {topCollab ? (
              <div
                className="wrapped-block bg-[#0B0C11]/92 border border-white/14 rounded-lg p-5 sm:p-6 shadow-[6px_6px_0_#2563EB]"
                style={stagger(320)}
              >
                {/* Colliding Artist Name Plates */}
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 mb-4 py-0.5 pr-1">
                  <div
                    className="bg-[#2563EB] text-white px-3 py-1 -skew-x-12 shadow-[3px_3px_0_rgba(255,255,255,0.9)] transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    style={{
                      transform: merged ? 'skewX(-12deg) translate3d(0,0,0)' : 'skewX(-12deg) translate3d(-40px,0,0)',
                      opacity: merged ? 1 : 0,
                    }}
                  >
                    <span className="block skew-x-12 font-sans text-xs font-extrabold uppercase tracking-wider">
                      {topCollab.artists[0] || 'Артист 1'}
                    </span>
                  </div>

                  <span className="font-display text-sm font-black text-[#D9FF00]">×</span>

                  <div
                    className="bg-[#D9FF00] text-[#070709] px-3 py-1 -skew-x-12 shadow-[3px_3px_0_#2563EB] transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    style={{
                      transform: merged ? 'skewX(-12deg) translate3d(0,0,0)' : 'skewX(-12deg) translate3d(40px,0,0)',
                      opacity: merged ? 1 : 0,
                    }}
                  >
                    <span className="block skew-x-12 font-sans text-xs font-extrabold uppercase tracking-wider">
                      {topCollab.artists.slice(1).join(', ') || 'Фит'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-5 sm:gap-6">
                  <div className="wrapped-cover-pop relative shrink-0 w-28 h-28 sm:w-36 sm:h-36 -rotate-2" style={stagger(480)}>
                    <div aria-hidden="true" className="absolute inset-0 translate-x-2 translate-y-2 rounded-lg bg-[#1ED760]" />
                    <div className="relative w-full h-full rounded-lg p-[2px] bg-gradient-to-tr from-[#2563EB] via-white to-[#D9FF00] shadow-xl">
                      {topCollab.cover ? (
                        <img
                          src={topCollab.cover}
                          alt={topCollab.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full rounded-lg object-cover bg-[#0B0C11]"
                        />
                      ) : (
                        <div className="w-full h-full rounded-lg bg-[#0B0C11] flex items-center justify-center text-zinc-400">
                          <Disc size={32} />
                        </div>
                      )}
                    </div>
                    <BannerStarburst className="absolute -right-2.5 -top-2.5 w-6 h-6 text-[#D9FF00]" />
                  </div>

                  <div className="min-w-0 flex-1 text-center sm:text-left">
                    <div className="mb-1.5 flex justify-center sm:justify-start">
                      <SkewedTag variant="emerald">ГЛАВНЫЙ ДУЭТ СЕЗОНА</SkewedTag>
                    </div>
                    <h3
                      className={`font-display font-black leading-tight break-words ${CHROME_TEXT_CLASS}`}
                      style={{ fontSize: 'clamp(1.35rem, 3.6vw, 2.15rem)' }}
                    >
                      {topCollab.title}
                    </h3>
                    <p className="mt-1 text-xs sm:text-sm font-bold text-[#1ED760] truncate">{topCollab.artistLine}</p>

                    <div className="mt-3.5 flex flex-wrap items-center justify-center sm:justify-start gap-5 pt-3 border-t border-white/10 tabular-nums">
                      <div>
                        <div className="text-[10px] uppercase text-zinc-400">Включений</div>
                        <div className="font-display text-xl sm:text-2xl font-black text-[#D9FF00]">
                          {animatedCollabListens}×
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase text-zinc-400">Минут</div>
                        <div className="font-display text-xl sm:text-2xl font-black text-white">{topCollab.minutes}</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="wrapped-block bg-[#0B0C11]/90 border border-white/12 rounded-lg p-5 flex items-center gap-4" style={stagger(320)}>
                <div className="w-12 h-12 rounded-md bg-[#070709] border border-white/15 flex items-center justify-center text-[#2563EB] shrink-0">
                  <Users size={22} />
                </div>
                <div>
                  <div className="font-display text-base sm:text-lg font-black uppercase text-white">Сольный сезон</div>
                  <p className="mt-1 text-xs sm:text-sm text-zinc-300">
                    В вашей истории за этот период звучали исключительно сольные композиции без фитов.
                  </p>
                </div>
              </div>
            )}

            {/* Collab vs Solo Balance Strip */}
            <div className="wrapped-block bg-[#0B0C11]/90 border border-white/12 rounded-lg p-4 sm:p-5" style={stagger(780)}>
              <div className="flex justify-between items-baseline text-[11px] font-extrabold uppercase tracking-[0.12em] mb-2 tabular-nums">
                <span className="text-[#1ED760]">Фиты и дуэты · {cp.collabPercent}%</span>
                <span className="text-zinc-300">Соло-треки · {soloPercent}%</span>
              </div>
              <div className="h-2.5 bg-white/10 overflow-hidden flex rounded-sm">
                <div
                  className="wrapped-bar-grow bg-[#1ED760] h-full"
                  style={{ ...stagger(960), width: `${cp.collabPercent}%` }}
                />
                <div
                  className="wrapped-bar-grow bg-[#2563EB] h-full"
                  style={{ ...stagger(1160), width: `${soloPercent}%` }}
                />
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-300 tabular-nums">
                <span>
                  Совместных прослушиваний: <span className="text-white font-bold">{cp.collabListens}</span>
                </span>
                <span>
                  Уникальных коллабов: <span className="text-[#D9FF00] font-bold">{cp.uniqueCollabTracks}</span>
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/* ==========================================================================
 * 3. SCREEN 15: LYRIC OF THE YEAR (Karaoke Highlight during Top Track #1)
 * ========================================================================== */
export const LyricYearScreen: React.FC<{
  summary: Wrapped2026Summary;
  isActiveSlide: boolean;
}> = ({ summary, isActiveSlide }) => {
  const lh = summary.lyricHighlight;
  const fallbackTrack = summary.topTracks[0];
  const [spotlightOn, setSpotlightOn] = useState(!isActiveSlide);

  useEffect(() => {
    if (!isActiveSlide) {
      setSpotlightOn(true);
      return;
    }
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setSpotlightOn(true);
      return;
    }
    setSpotlightOn(false);
    const t = window.setTimeout(() => setSpotlightOn(true), 880);
    return () => window.clearTimeout(t);
  }, [isActiveSlide]);

  return (
    <div className="flex flex-col justify-center h-full w-full max-w-4xl mx-auto">
      <ScreenKicker num="15" label="СТРОЧКА ГОДА" accent="emerald" />
      <h2
        className={`wrapped-block font-display font-black uppercase leading-tight mb-4 ${CHROME_TEXT_CLASS}`}
        style={{ ...stagger(360), fontSize: 'clamp(1.3rem, 3.6vw, 2.25rem)' }}
      >
        Слова, которые звучали громче всего
      </h2>

      {lh ? (
        <div
          className="wrapped-block relative overflow-hidden bg-[#0B0C11]/94 border border-white/14 rounded-lg p-5 sm:p-8 shadow-[6px_6px_0_#D9FF00]"
          style={stagger(760)}
        >
          <BannerStarburst className="hidden sm:block absolute right-5 top-5 w-7 h-7 text-[#D9FF00]" />

          <div className="flex items-center justify-between gap-3 mb-5">
            <SkewedTag variant="emerald">
              {lh.isSynced ? 'СИНХРО-ФРАГМЕНТ' : 'СТРОЧКА ИЗ ТЕКСТА'}
            </SkewedTag>
            {/* Subtle pure-transform eq bars */}
            <div aria-hidden="true" className="flex items-end gap-1 h-4 sm:mr-8">
              {[0.55, 0.95, 0.65, 1].map((h, idx) => (
                <span
                  key={idx}
                  className="w-1 bg-[#D9FF00] origin-bottom transition-transform duration-700 ease-out"
                  style={{
                    height: `${Math.round(h * 16)}px`,
                    transform: spotlightOn ? 'scaleY(1)' : 'scaleY(0.25)',
                  }}
                />
              ))}
            </div>
          </div>

          {/* Karaoke Lyric Stage */}
          <div className="space-y-2.5 sm:space-y-3 py-2">
            {lh.prevLine && (
              <p
                className="wrapped-block font-sans text-sm sm:text-base font-medium text-zinc-500 leading-snug"
                style={stagger(960)}
              >
                {lh.prevLine}
              </p>
            )}

            <div className="wrapped-block relative py-2" style={stagger(1220)}>
              <div
                className="transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{
                  opacity: spotlightOn ? 1 : 0.45,
                  transform: spotlightOn ? 'translate3d(0,0,0) scale(1)' : 'translate3d(0,6px,0) scale(0.98)',
                }}
              >
                <blockquote
                  className={`font-display font-black leading-[1.14] break-words ${CHROME_TEXT_CLASS}`}
                  style={{ fontSize: 'clamp(1.35rem, 3.9vw, 2.3rem)' }}
                >
                  «{lh.mainLine}»
                </blockquote>
                <div className="mt-2.5 h-1 w-28 bg-[#D9FF00] wrapped-bar-grow" style={stagger(1420)} />
              </div>
            </div>

            {lh.nextLine && (
              <p
                className="wrapped-block font-sans text-sm sm:text-base font-medium text-zinc-500 leading-snug"
                style={stagger(1620)}
              >
                {lh.nextLine}
              </p>
            )}
          </div>

          {/* Bottom Track Attribution */}
          <div
            className="wrapped-block mt-5 pt-4 border-t border-white/12 flex items-center gap-3.5"
            style={stagger(1880)}
          >
            <div className="w-11 h-11 rounded-md overflow-hidden bg-zinc-900 border border-white/15 shrink-0">
              {lh.cover ? (
                <img src={lh.cover} alt={lh.title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-zinc-500">
                  <Mic2 size={18} />
                </div>
              )}
            </div>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-bold text-white truncate">{lh.title}</div>
              <div className="text-[11px] text-[#1ED760] font-semibold truncate">{lh.artist}</div>
            </div>
          </div>
        </div>
      ) : (
        <div
          className="wrapped-block bg-[#0B0C11]/92 border border-white/14 rounded-lg p-5 sm:p-7 shadow-[6px_6px_0_#2563EB]"
          style={stagger(760)}
        >
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-md overflow-hidden bg-[#070709] border border-white/15 shrink-0 flex items-center justify-center text-[#1ED760]">
              {fallbackTrack?.cover ? (
                <img
                  src={fallbackTrack.cover}
                  alt={fallbackTrack.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <Mic2 size={24} />
              )}
            </div>
            <div className="min-w-0">
              <SkewedTag variant="cobalt">ЧИСТЫЙ ИНСТРУМЕНТАЛ И ВАЙБ</SkewedTag>
              <div className="mt-2 font-display text-lg sm:text-xl font-black text-white truncate">
                {fallbackTrack?.title || 'Ваш главный звук'}
              </div>
              <p className="mt-1 text-xs sm:text-sm text-zinc-300">
                Для этого трека текст остался за кадром — эмоции передал сам бит.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ==========================================================================
 * 4. SCREEN 21: DURATION DISTANCE ("Коротыши против эпосов")
 * ========================================================================== */
export const DurationDistanceScreen: React.FC<{
  summary: Wrapped2026Summary;
}> = ({ summary }) => {
  const dp = summary.durationProfile;

  const avgClock = dp ? formatDurationClock(dp.avgDurationSec) : '0:00';
  const paceVerdict = !dp
    ? ''
    : dp.avgDurationSec < 155
    ? 'Режим спринта: вы любите динамичные короткие треки без лишних пауз.'
    : dp.avgDurationSec < 215
    ? 'Золотой стандарт хронометража — плотный ритм и чёткая структура.'
    : 'Любитель длинных полотен: вы даёте трекам раскрыться до последней секунды.';

  return (
    <div className="flex flex-col justify-center h-full w-full max-w-4xl mx-auto">
      <ScreenKicker num="21" label="ДИСТАНЦИЯ ЗВУКА" accent="lime" />
      <h2
        className={`wrapped-block font-display font-black uppercase leading-tight ${CHROME_TEXT_CLASS}`}
        style={{ ...stagger(360), fontSize: 'clamp(1.35rem, 3.8vw, 2.3rem)' }}
      >
        Коротыши против эпосов
      </h2>

      {!summary.hasAnyData || !dp || dp.avgDurationSec <= 0 ? (
        <EmptyWrappedNotice message="Средняя длительность треков появится после нескольких прослушиваний." />
      ) : (
        <div className="mt-4 space-y-3.5">
          {/* Average Duration + 3-Segment Distribution */}
          <div
            className="wrapped-block bg-[#0B0C11]/92 border border-white/14 rounded-lg p-4 sm:p-6 shadow-[5px_5px_0_#2563EB]"
            style={stagger(760)}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <SkewedTag variant="lime">СРЕДНЯЯ ДЛИНА ТРЕКА</SkewedTag>
                <div className="mt-2 flex items-baseline gap-2.5">
                  <span className={`font-display text-4xl sm:text-5xl font-black tabular-nums ${CHROME_TEXT_CLASS}`}>
                    {avgClock}
                  </span>
                  <Clock size={18} className="text-[#1ED760]" />
                </div>
              </div>
              <p className="text-xs sm:text-sm text-zinc-200 sm:max-w-sm leading-relaxed">{paceVerdict}</p>
            </div>

            <div className="mt-5">
              <div className="h-3 bg-white/10 overflow-hidden flex rounded-sm">
                <div
                  className="wrapped-bar-grow bg-[#D9FF00] h-full"
                  style={{ ...stagger(1100), width: `${dp.shortListensPercent}%` }}
                />
                <div
                  className="wrapped-bar-grow bg-[#2563EB] h-full"
                  style={{ ...stagger(1300), width: `${dp.midListensPercent}%` }}
                />
                <div
                  className="wrapped-bar-grow bg-[#1ED760] h-full"
                  style={{ ...stagger(1500), width: `${dp.longListensPercent}%` }}
                />
              </div>
              <div className="mt-2.5 grid grid-cols-3 gap-2 text-[10px] sm:text-xs font-bold tabular-nums">
                <div className="text-[#D9FF00]">До 2:30 · {dp.shortListensPercent}%</div>
                <div className="text-center text-[#60A5FA]">2:30–3:30 · {dp.midListensPercent}%</div>
                <div className="text-right text-[#1ED760]">3:30+ · {dp.longListensPercent}%</div>
              </div>
            </div>
          </div>

          {/* Shortest vs Longest Track Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {dp.shortestTrack && (
              <div
                className="wrapped-block bg-[#0B0C11]/90 border border-white/12 rounded-lg p-4 flex items-center gap-3.5"
                style={stagger(1650)}
              >
                <div className="w-12 h-12 rounded-md overflow-hidden bg-zinc-900 border border-white/15 shrink-0">
                  {dp.shortestTrack.cover ? (
                    <img
                      src={dp.shortestTrack.cover}
                      alt={dp.shortestTrack.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-zinc-500">
                      <Activity size={18} />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] uppercase tracking-[0.14em] text-[#D9FF00] font-extrabold">
                    Самый короткий
                  </div>
                  <div className="font-sans text-sm font-bold text-white truncate">{dp.shortestTrack.title}</div>
                  <div className="text-[11px] text-zinc-400 truncate">{dp.shortestTrack.artist}</div>
                </div>
                <div className="font-display text-lg sm:text-xl font-black text-[#D9FF00] tabular-nums shrink-0">
                  {formatDurationClock(dp.shortestTrack.duration)}
                </div>
              </div>
            )}

            {dp.longestTrack && (
              <div
                className="wrapped-block bg-[#0B0C11]/90 border border-white/12 rounded-lg p-4 flex items-center gap-3.5"
                style={stagger(1950)}
              >
                <div className="w-12 h-12 rounded-md overflow-hidden bg-zinc-900 border border-white/15 shrink-0">
                  {dp.longestTrack.cover ? (
                    <img
                      src={dp.longestTrack.cover}
                      alt={dp.longestTrack.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-zinc-500">
                      <Activity size={18} />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] uppercase tracking-[0.14em] text-[#1ED760] font-extrabold">
                    Самый длинный
                  </div>
                  <div className="font-sans text-sm font-bold text-white truncate">{dp.longestTrack.title}</div>
                  <div className="text-[11px] text-zinc-400 truncate">{dp.longestTrack.artist}</div>
                </div>
                <div className="font-display text-lg sm:text-xl font-black text-[#1ED760] tabular-nums shrink-0">
                  {formatDurationClock(dp.longestTrack.duration)}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

/* ==========================================================================
 * 5. SCREEN 26: YOU VS. HUEVIFY COMMUNITY (Spinning Earth Center -> Bottom Pole)
 * ========================================================================== */
const GLOBE_BASE_SIZE = 340;

const EarthContinentsLayer: React.FC = () => (
  <svg aria-hidden="true" viewBox="0 0 200 120" className="w-1/2 h-full shrink-0">
    {/* Primary continents in Wrapped Acid Lime + subtle Chrome/Cobalt topographic contours */}
    <path
      fill="#D9FF00"
      fillOpacity="0.92"
      d="M14 30 C26 20, 46 24, 54 35 C58 44, 47 54, 41 61 C39 72, 45 84, 34 92 C25 94, 18 81, 20 68 C13 57, 8 40, 14 30 Z"
    />
    <path
      fill="#FFFFFF"
      fillOpacity="0.28"
      d="M21 35 C28 30, 39 32, 43 39 C37 45, 27 45, 21 35 Z"
    />
    <path
      fill="#D9FF00"
      fillOpacity="0.9"
      d="M76 24 C95 17, 121 20, 137 29 C145 36, 138 47, 125 51 C119 60, 130 73, 119 85 C108 93, 95 88, 93 75 C90 64, 76 58, 72 45 C68 35, 70 28, 76 24 Z"
    />
    <path
      fill="#2563EB"
      fillOpacity="0.42"
      d="M88 32 C100 28, 116 30, 123 36 C117 42, 102 44, 91 40 Z"
    />
    <path
      fill="#D9FF00"
      fillOpacity="0.88"
      d="M148 32 C163 26, 184 30, 190 43 C192 54, 179 63, 167 61 C157 67, 167 80, 159 90 C150 94, 141 83, 143 70 C139 58, 137 40, 148 32 Z"
    />
    <path
      fill="#FFFFFF"
      fillOpacity="0.34"
      d="M168 74 C178 72, 187 79, 183 87 C174 91, 164 85, 168 74 Z"
    />
    {/* Polar northern islands */}
    <path
      fill="#D9FF00"
      fillOpacity="0.82"
      d="M52 14 C62 10, 74 12, 78 18 C71 22, 58 21, 52 14 Z"
    />
    <path
      fill="#FFFFFF"
      fillOpacity="0.45"
      d="M128 12 C140 9, 152 12, 156 17 C147 21, 134 19, 128 12 Z"
    />
  </svg>
);

const RotatingPolarEarth: React.FC = () => (
  <div className="relative w-full h-full select-none">
    {/* Outer Wrapped atmospheric halo (Cobalt + Acid Lime) */}
    <div
      aria-hidden="true"
      className="absolute -inset-4 rounded-full opacity-65"
      style={{
        background:
          'radial-gradient(circle, rgba(37,99,235,0.46) 46%, rgba(217,255,0,0.16) 66%, transparent 76%)',
      }}
    />

    {/* Tilted Rotating Sphere in Wrapped 2026 Obsidian + Electric Cobalt + Acid Lime */}
    <div
      className="relative w-full h-full rounded-full overflow-hidden border border-white/35 shadow-[0_18px_56px_rgba(0,0,0,0.92)]"
      style={{
        transform: 'rotate(-10deg)',
        background:
          'radial-gradient(circle at 38% 26%, #2563EB 0%, #14328A 40%, #091336 74%, #050507 100%)',
      }}
    >
      {/* Spinning seamless continent strip (pure 60fps translate3d) */}
      <div className="wrapped-globe-spin flex w-[200%] h-full">
        <EarthContinentsLayer />
        <EarthContinentsLayer />
      </div>

      {/* Crisp Chrome & Acid-Lime Polar Latitude / Longitude Grid */}
      <svg
        aria-hidden="true"
        viewBox="0 0 100 100"
        className="pointer-events-none absolute inset-0 w-full h-full opacity-45"
      >
        {/* Tight polar latitude circles showing the North Pole */}
        <ellipse cx="50" cy="11" rx="14" ry="4.5" fill="none" stroke="#D9FF00" strokeWidth="0.65" />
        <ellipse cx="50" cy="20" rx="26" ry="7.5" fill="none" stroke="#FFFFFF" strokeWidth="0.55" />
        <ellipse
          cx="50"
          cy="35"
          rx="40"
          ry="11"
          fill="none"
          stroke="#93C5FD"
          strokeWidth="0.5"
          strokeDasharray="2.5 2.5"
        />
        <ellipse cx="50" cy="54" rx="48" ry="13" fill="none" stroke="#FFFFFF" strokeWidth="0.55" />
        <ellipse
          cx="50"
          cy="74"
          rx="39"
          ry="10"
          fill="none"
          stroke="#93C5FD"
          strokeWidth="0.45"
          strokeDasharray="2.5 2.5"
        />
        {/* Meridians converging at the top pole */}
        <path d="M50 4 C31 32, 31 68, 50 96" fill="none" stroke="#FFFFFF" strokeWidth="0.5" />
        <path d="M50 4 C69 32, 69 68, 50 96" fill="none" stroke="#FFFFFF" strokeWidth="0.5" />
        <path d="M50 4 C16 30, 16 70, 50 96" fill="none" stroke="#93C5FD" strokeWidth="0.4" />
        <path d="M50 4 C84 30, 84 70, 50 96" fill="none" stroke="#93C5FD" strokeWidth="0.4" />
        <line x1="50" y1="4" x2="50" y2="96" stroke="#FFFFFF" strokeWidth="0.5" />
      </svg>

      {/* North Pole Chrome Ice Cap (no beacon or label) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-[4%] left-1/2 -translate-x-1/2 w-[58%] h-[27%] rounded-full"
        style={{
          background:
            'radial-gradient(ellipse at 50% 42%, rgba(255,255,255,0.96) 0%, rgba(228,228,231,0.86) 44%, rgba(217,255,0,0.28) 74%, transparent 100%)',
        }}
      />

      {/* 3D Spherical Rim Lighting & Terminator Shadow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-full"
        style={{
          background:
            'radial-gradient(circle at 32% 24%, rgba(255,255,255,0.24) 0%, transparent 45%, rgba(5,5,7,0.86) 100%)',
        }}
      />
    </div>
  </div>
);

export const CommunityCompareScreen: React.FC<{
  summary: Wrapped2026Summary;
  isActiveSlide: boolean;
}> = ({ summary, isActiveSlide }) => {
  const cs = summary.communityStats;
  const topTrack = summary.topTracks[0];
  const cohortRarity = summary.soundStatus.cohortRarity;
  const hasCommunityData = Boolean(summary.hasAnyData && cs);

  const globeDockRef = React.useRef<HTMLDivElement | null>(null);
  const [stage, setStage] = useState<'center' | 'glide' | 'crossfade' | 'settled'>(
    isActiveSlide && hasCommunityData ? 'center' : 'settled'
  );
  const [glideGeometry, setGlideGeometry] = useState<{
    left: number;
    top: number;
    centerScale: number;
    dx: number;
    dy: number;
    targetScale: number;
  } | null>(null);

  useEffect(() => {
    if (!isActiveSlide || !hasCommunityData) {
      setStage('settled');
      setGlideGeometry(null);
      return;
    }
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setStage('settled');
      setGlideGeometry(null);
      return;
    }

    const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 844;
    const centerDiameter = Math.min(vw * 0.88, vh * 0.58, 540);
    const centerScale = centerDiameter / GLOBE_BASE_SIZE;

    setGlideGeometry({
      left: vw / 2 - GLOBE_BASE_SIZE / 2,
      top: vh / 2 - GLOBE_BASE_SIZE / 2,
      centerScale,
      dx: 0,
      dy: 0,
      targetScale: 1,
    });
    setStage('center');

    const tGlide = window.setTimeout(() => {
      const curVw = window.innerWidth;
      const curVh = window.innerHeight;
      const curCenterDiameter = Math.min(curVw * 0.88, curVh * 0.58, 540);
      const curCenterScale = curCenterDiameter / GLOBE_BASE_SIZE;
      const rect = globeDockRef.current?.getBoundingClientRect();
      if (rect && rect.width > 0) {
        const targetCx = rect.left + rect.width / 2;
        const targetCy = rect.top + rect.height / 2;
        setGlideGeometry({
          left: curVw / 2 - GLOBE_BASE_SIZE / 2,
          top: curVh / 2 - GLOBE_BASE_SIZE / 2,
          centerScale: curCenterScale,
          dx: targetCx - curVw / 2,
          dy: targetCy - curVh / 2,
          targetScale: rect.width / GLOBE_BASE_SIZE,
        });
      }
      setStage('glide');
    }, 1550);

    const tCrossfade = window.setTimeout(() => setStage('crossfade'), 2380);
    const tSettled = window.setTimeout(() => setStage('settled'), 2700);

    return () => {
      window.clearTimeout(tGlide);
      window.clearTimeout(tCrossfade);
      window.clearTimeout(tSettled);
    };
  }, [isActiveSlide, hasCommunityData]);

  const showLayout = stage !== 'center';
  const showDockedGlobe = stage === 'crossfade' || stage === 'settled';

  const animatedUniqueness = useWrappedCountUp(
    cs?.tasteUniquenessPercent || 0,
    isActiveSlide && showLayout,
    1350,
    360
  );

  const globePortal =
    isActiveSlide && hasCommunityData && stage !== 'settled' && glideGeometry && typeof document !== 'undefined'
      ? createPortal(
          <div
            aria-hidden="true"
            className="wrapped-portal-fade-in pointer-events-none fixed inset-0 z-[185] overflow-hidden"
          >
            {/* Dark Backdrop that gently fades as Earth glides down into a bottom semicircle */}
            <div
              className="absolute inset-0 bg-[#050507] transition-opacity duration-[580ms] ease-out"
              style={{ opacity: stage === 'center' ? 1 : 0 }}
            />

            {/* Moving Rotating Polar Earth: Large Center -> Exact Bottom Semicircle Dock */}
            <div
              style={{
                position: 'fixed',
                left: `${glideGeometry.left}px`,
                top: `${glideGeometry.top}px`,
                width: `${GLOBE_BASE_SIZE}px`,
                height: `${GLOBE_BASE_SIZE}px`,
                transform:
                  stage === 'center'
                    ? `translate3d(0px, -24px, 0px) scale(${glideGeometry.centerScale})`
                    : `translate3d(${glideGeometry.dx}px, ${glideGeometry.dy}px, 0px) scale(${glideGeometry.targetScale})`,
                opacity: stage === 'crossfade' ? 0 : 1,
                transition: 'transform 820ms cubic-bezier(0.22, 1, 0.36, 1), opacity 280ms ease-out',
                willChange: 'transform, opacity',
              }}
            >
              <RotatingPolarEarth />
            </div>

            {/* Center Caption tucked cleanly below the giant Earth */}
            <div
              className="absolute inset-x-0 bottom-[7%] sm:bottom-[9%] flex flex-col items-center text-center px-6 transition-opacity duration-250"
              style={{ opacity: stage === 'center' ? 1 : 0 }}
            >
              <div className="wrapped-block" style={stagger(180)}>
                <div className="font-sans text-[10px] sm:text-xs font-extrabold uppercase tracking-[0.26em] text-[#D9FF00]">
                  КАРТА СЛУШАТЕЛЕЙ HUEVIFY
                </div>
                <div
                  className={`mt-1.5 font-display font-black uppercase leading-tight ${CHROME_TEXT_CLASS}`}
                  style={{ fontSize: 'clamp(1.15rem, 3.8vw, 1.9rem)' }}
                >
                  Определяем ваш полюс...
                </div>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="relative flex flex-col justify-start sm:justify-center h-full w-full max-w-4xl mx-auto">
      {globePortal}

      {/* Full-bleed Bottom Semicircle Dock (sits behind cards and clips cleanly at bottom edge of <main>) */}
      {hasCommunityData && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-x-4 sm:-inset-x-8 -bottom-4 top-0 overflow-hidden z-0"
        >
          <div
            ref={globeDockRef}
            className={`absolute left-1/2 -translate-x-1/2 -bottom-[162px] sm:-bottom-[232px] w-[324px] h-[324px] sm:w-[464px] sm:h-[464px] transition-opacity duration-300 ${
              showDockedGlobe ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <RotatingPolarEarth />
          </div>
        </div>
      )}

      {/* Resting Screen 26 Cards (positioned cleanly above the spinning bottom semicircle) */}
      <div
        key={showLayout ? 'community-shown' : 'community-waiting'}
        className={`relative z-10 pb-[155px] sm:pb-[clamp(165px,24vh,225px)] pt-1 transition-opacity duration-500 ease-out ${
          showLayout ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <ScreenKicker num="26" label="ВЫ VS. КОМЬЮНИТИ HUEVIFY" accent="cobalt" />
        <h2
          className={`wrapped-block font-display font-black uppercase leading-tight ${CHROME_TEXT_CLASS}`}
          style={{ ...stagger(120), fontSize: 'clamp(1.15rem, 3.3vw, 2.05rem)' }}
        >
          Вы на карте слушателей Huevify
        </h2>

        {!hasCommunityData || !cs ? (
          <EmptyWrappedNotice message="Сравнение с каталогом Huevify появится после первых прослушиваний." />
        ) : (
          <div className="mt-2.5 sm:mt-3 space-y-2 sm:space-y-3">
            {/* Hero Taste Uniqueness Card */}
            <div
              className="wrapped-block relative overflow-hidden bg-[#0B0C11]/92 border border-white/14 rounded-lg p-3.5 sm:p-5 shadow-[5px_5px_0_#D9FF00]"
              style={stagger(240)}
            >
              <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
                <div>
                  <div className="flex items-center gap-2 mb-1.5">
                    <SkewedTag variant="cobalt">НЕЗАВИСИМОСТЬ ВКУСА</SkewedTag>
                    <Globe size={14} className="text-[#60A5FA]" />
                  </div>
                  <div className={`font-display text-3xl sm:text-4xl font-black tabular-nums leading-none ${CHROME_TEXT_CLASS}`}>
                    {animatedUniqueness}%
                  </div>
                  <p className="mt-1.5 text-xs sm:text-sm text-zinc-200 max-w-md leading-snug">
                    прослушиваний прошли <span className="text-[#D9FF00] font-bold">вне глобального Топ-10</span> чарта Huevify.
                  </p>
                </div>

                <div className="bg-[#070709]/85 border border-white/12 rounded-md px-3.5 py-2 sm:py-2.5 sm:text-right shrink-0 flex sm:block items-center justify-between gap-3">
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.14em] text-[#1ED760] font-bold">
                      Скрытые находки
                    </div>
                    <div className="text-[10px] text-zinc-400 sm:hidden">треков вне мейнстрима</div>
                  </div>
                  <div className="font-display text-2xl sm:text-3xl font-black text-white tabular-nums">
                    {cs.hiddenGemsCount}
                  </div>
                  <div className="hidden sm:block text-[11px] text-zinc-400">треков вне мейнстрима</div>
                </div>
              </div>
            </div>

            {/* 2-Column Real Catalog Rank + Cohort Rarity */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3">
              <div
                className="wrapped-block bg-[#0B0C11]/90 border border-white/12 rounded-lg p-3 sm:p-4 flex items-center gap-3"
                style={stagger(480)}
              >
                <div className="w-11 h-11 rounded-md overflow-hidden bg-zinc-900 border border-white/15 shrink-0">
                  {topTrack?.cover ? (
                    <img
                      src={topTrack.cover}
                      alt={topTrack.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[#D9FF00]">
                      <TrendingUp size={18} />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] uppercase tracking-[0.14em] text-[#D9FF00] font-extrabold">
                    Ваш трек #1 в общем чарте
                  </div>
                  <div className="mt-0.5 font-display text-lg sm:text-xl font-black text-white tabular-nums">
                    {cs.topTrackGlobalRank ? `#${cs.topTrackGlobalRank}` : '—'}
                    <span className="ml-1.5 text-xs font-sans font-semibold text-zinc-400">
                      из {cs.totalCatalogTracks} треков
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-zinc-300 truncate tabular-nums">
                    Вклад: <span className="text-[#1ED760] font-bold">{cs.topTrackUserSharePercent}%</span> из{' '}
                    {cs.topTrackGlobalPlays} просл.
                  </div>
                </div>
              </div>

              <div
                className="wrapped-block bg-[#0B0C11]/90 border border-white/12 rounded-lg p-3 sm:p-4 flex items-center gap-3"
                style={stagger(680)}
              >
                <div className="w-11 h-11 rounded-md bg-[#070709] border border-[#2563EB]/50 flex items-center justify-center text-[#60A5FA] shrink-0">
                  <Sparkles size={18} />
                </div>
                <div className="min-w-0 flex-1">
                  {cohortRarity && summary.soundStatus.primary ? (
                    <>
                      <div className="text-[10px] uppercase tracking-[0.14em] text-[#60A5FA] font-extrabold">
                        Редкость вашего статуса
                      </div>
                      <div className="mt-0.5 font-display text-lg sm:text-xl font-black text-white tabular-nums">
                        {cohortRarity.percent}%
                        <span className="ml-1.5 text-xs font-sans font-semibold text-zinc-400">слушателей</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-zinc-300 truncate">
                        «{summary.soundStatus.primary.titleRu}» · {cohortRarity.sampleSize} чел.
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="text-[10px] uppercase tracking-[0.14em] text-[#60A5FA] font-extrabold">
                        Широта каталога
                      </div>
                      <div className="mt-0.5 font-display text-lg sm:text-xl font-black text-white tabular-nums">
                        {summary.uniqueTracksCount}
                        <span className="ml-1.5 text-xs font-sans font-semibold text-zinc-400">
                          из {cs.totalCatalogTracks} треков
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-zinc-300 truncate tabular-nums">
                        Охват каталога:{' '}
                        <span className="text-[#1ED760] font-bold">
                          {cs.totalCatalogTracks > 0
                            ? Math.min(100, Math.round((summary.uniqueTracksCount / cs.totalCatalogTracks) * 100))
                            : 0}
                          %
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
