import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Wrapped2026Summary, WrappedArtistRankItem } from '../../types';
import { CheckCircle, Disc, Gift } from '../Icons.tsx';
import { SoundStatusEmblem } from './SoundStatusEmblem.tsx';
import { useStore } from '../../context/StoreContext.tsx';

export const useWrappedCountUp = (target: number, active: boolean, durationMs = 1750, delayMs = 1200): number => {
  const [val, setVal] = useState(active ? 0 : target);
  useEffect(() => {
    if (!active) {
      setVal(target);
      return;
    }
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setVal(target);
      return;
    }
    setVal(0);
    let rafId = 0;
    const timerId = window.setTimeout(() => {
      const startTs = performance.now();
      const tick = (now: number) => {
        const p = Math.min(1, (now - startTs) / durationMs);
        const eased = 1 - Math.pow(1 - p, 4);
        setVal(Math.round(target * eased));
        if (p < 1) rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    }, delayMs);
    return () => {
      window.clearTimeout(timerId);
      cancelAnimationFrame(rafId);
    };
  }, [target, active, durationMs, delayMs]);
  return val;
};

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
    <SkewedTag variant={accent}>{num} / 28</SkewedTag>
    <span className="font-sans text-[10px] sm:text-xs font-bold uppercase tracking-[0.18em] text-zinc-300 truncate">
      {label}
    </span>
    <span className="hidden sm:block h-px flex-1 bg-white/15" />
  </div>
);

const FramedArt: React.FC<{
  src?: string;
  alt: string;
  sizeClass?: string;
  offsetColor?: 'lime' | 'cobalt' | 'emerald';
  withStar?: boolean;
  delayMs?: number;
  fallbackText?: string;
}> = ({
  src,
  alt,
  sizeClass = 'w-32 h-32 sm:w-44 sm:h-44',
  offsetColor = 'lime',
  withStar = true,
  delayMs = 1320,
  fallbackText,
}) => {
  const plateColor =
    offsetColor === 'lime'
      ? 'bg-[#D9FF00]'
      : offsetColor === 'cobalt'
      ? 'bg-[#2563EB]'
      : 'bg-[#1ED760]';

  return (
    <div className={`wrapped-cover-pop relative shrink-0 ${sizeClass} -rotate-2`} style={stagger(delayMs)}>
      <div
        aria-hidden="true"
        className={`absolute inset-0 translate-x-2 translate-y-2 sm:translate-x-2.5 sm:translate-y-2.5 rounded-lg ${plateColor}`}
      />
      <div className="relative w-full h-full rounded-lg p-[2px] bg-gradient-to-tr from-[#2563EB] via-white to-[#D9FF00] shadow-[0_18px_42px_rgba(0,0,0,0.85)]">
        {src ? (
          <img
            src={src}
            alt={alt}
            referrerPolicy="no-referrer"
            className="w-full h-full rounded-lg object-cover bg-[#0B0C11]"
          />
        ) : (
          <div className="w-full h-full rounded-lg bg-[#0B0C11] flex items-center justify-center text-zinc-400">
            {fallbackText ? (
              <span className="font-display text-2xl sm:text-3xl font-black text-zinc-300">{fallbackText}</span>
            ) : (
              <Disc size={38} />
            )}
          </div>
        )}
      </div>
      {withStar && (
        <BannerStarburst className="absolute -right-3 -top-3 w-6 h-6 sm:w-7 sm:h-7 text-[#D9FF00] drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]" />
      )}
    </div>
  );
};

const CoverFan: React.FC<{
  covers: Array<{ url?: string; title: string }>;
  baseDelay?: number;
  stepMs?: number;
  className?: string;
}> = ({ covers, baseDelay = 1150, stepMs = 240, className = '' }) => {
  const valid = covers.filter(c => Boolean(c.url)).slice(0, 3);
  if (valid.length === 0) return null;
  return (
    <div className={`flex items-center -space-x-3 ${className}`}>
      {valid.map((c, idx) => (
        <div
          key={`${c.title}-${idx}`}
          className={`wrapped-cover-pop w-12 h-12 sm:w-14 sm:h-14 rounded-md overflow-hidden bg-[#0B0C11] border ${
            idx === 0 ? 'border-[#D9FF00] -rotate-3' : idx === 1 ? 'border-white/50 rotate-1' : 'border-[#2563EB] rotate-3'
          } shadow-[0_12px_28px_rgba(0,0,0,0.85)] shrink-0`}
          style={{
            ...stagger(baseDelay + idx * stepMs),
            zIndex: 3 - idx,
          }}
        >
          <img src={c.url} alt={c.title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
        </div>
      ))}
    </div>
  );
};

const EmptyWrappedNotice: React.FC<{ message: string }> = ({ message }) => (
  <div
    className="wrapped-block mt-4 border-l-2 border-[#D9FF00] bg-[#0B0C11]/90 border-y border-r border-white/10 px-4 py-4 sm:px-5 sm:py-5 text-xs sm:text-sm text-zinc-300 max-w-md"
    style={stagger(950)}
  >
    {message}
  </div>
);

const formatDateLocale = (dateKeyOrTs: string | number, isEn = false): string => {
  const d =
    typeof dateKeyOrTs === 'number'
      ? new Date(dateKeyOrTs)
      : (() => {
          const [y, m, day] = dateKeyOrTs.split('-').map(Number);
          return new Date(y, (m || 1) - 1, day || 1);
        })();
  return d.toLocaleDateString(isEn ? 'en-US' : 'ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
};

const formatTimeLocale = (ts: number, isEn = false): string =>
  new Date(ts).toLocaleTimeString(isEn ? 'en-US' : 'ru-RU', { hour: '2-digit', minute: '2-digit' });

const hashString = (str: string): number => {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
};

const stopTouchAndMouse = (e: React.SyntheticEvent) => {
  e.stopPropagation();
};

/* ==========================================================================
 * 1. SCREEN 03: FIRST PLAY — Waking Eye Opening From Sleep Under Blur
 * ========================================================================== */
export const FirstPlayEyeScreen: React.FC<{
  summary: Wrapped2026Summary;
  isActiveSlide: boolean;
}> = ({ summary, isActiveSlide }) => {
  const { appSettings } = useStore();
  const isEn = appSettings?.language === 'English';
  const fp = summary.firstPlay;
  const [eyelidsDone, setEyelidsDone] = useState(!isActiveSlide);

  useEffect(() => {
    if (!isActiveSlide) {
      setEyelidsDone(true);
      return;
    }
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setEyelidsDone(true);
      return;
    }
    setEyelidsDone(false);
    const t = window.setTimeout(() => setEyelidsDone(true), 2550);
    return () => window.clearTimeout(t);
  }, [isActiveSlide]);

  const eyelidPortal =
    isActiveSlide && !eyelidsDone && typeof document !== 'undefined'
      ? createPortal(
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-[185] overflow-hidden"
            style={{ animation: 'wrappedPortalFadeIn 200ms ease-out forwards' }}
          >
            {/* Upper eyelid */}
            <div
              className="wrapped-eyelid-top absolute top-0 left-[-10%] right-[-10%] h-[58%] bg-[#030305]"
              style={{
                borderBottomLeftRadius: '50% clamp(42px, 8vh, 88px)',
                borderBottomRightRadius: '50% clamp(42px, 8vh, 88px)',
                boxShadow: '0 24px 54px rgba(0, 0, 0, 0.98)',
              }}
            />
            {/* Lower eyelid */}
            <div
              className="wrapped-eyelid-bottom absolute bottom-0 left-[-10%] right-[-10%] h-[58%] bg-[#030305]"
              style={{
                borderTopLeftRadius: '50% clamp(42px, 8vh, 88px)',
                borderTopRightRadius: '50% clamp(42px, 8vh, 88px)',
                boxShadow: '0 -24px 54px rgba(0, 0, 0, 0.98)',
              }}
            />
          </div>,
          document.body
        )
      : null;

  return (
    <div className="relative flex flex-col justify-center h-full w-full max-w-4xl mx-auto">
      {eyelidPortal}

      {/* Blurry waking-up wrapper over all Screen 03 contents */}
      <div className={isActiveSlide ? 'wrapped-eye-content' : ''}>
        <ScreenKicker num="03" label={isEn ? 'FIRST TRACK OF SEASON' : 'ПЕРВЫЙ ТРЕК СЕЗОНА'} accent="cobalt" />
        <h2
          className={`wrapped-block font-display font-black uppercase leading-tight ${CHROME_TEXT_CLASS}`}
          style={{ ...stagger(750), fontSize: 'clamp(1.35rem, 3.8vw, 2.4rem)' }}
        >
          {isEn ? 'Remember where it all began?' : 'Помните, с чего всё началось?'}
        </h2>

        {!fp ? (
          <EmptyWrappedNotice message={isEn ? 'First track from Sep 10 — Dec 14 has not been determined yet.' : 'Первый трек периода 10 сен — 14 дек ещё не определён.'} />
        ) : (
          <div
            className="wrapped-block mt-5 sm:mt-6 bg-[#0B0C11]/90 border border-white/12 rounded-lg p-5 sm:p-7 flex flex-col sm:flex-row items-center gap-6 sm:gap-8 shadow-[0_24px_60px_rgba(0,0,0,0.7)]"
            style={stagger(1350)}
          >
            <FramedArt
              src={fp.cover}
              alt={fp.title}
              sizeClass="w-36 h-36 sm:w-48 sm:h-48"
              offsetColor="lime"
              withStar
              delayMs={1750}
            />

            <div className="min-w-0 flex-1 text-center sm:text-left">
              <div className="wrapped-block mb-3 flex justify-center sm:justify-start" style={stagger(1550)}>
                <SkewedTag variant="cobalt">
                  {formatDateLocale(fp.timestamp, isEn)} · {formatTimeLocale(fp.timestamp, isEn)}
                </SkewedTag>
              </div>
              <h3
                className={`wrapped-block font-display font-black leading-[1.02] break-words ${CHROME_TEXT_CLASS}`}
                style={{ ...stagger(2150), fontSize: 'clamp(1.45rem, 4vw, 2.45rem)' }}
              >
                {fp.title}
              </h3>
              <p className="wrapped-block mt-1.5 font-sans text-sm sm:text-base font-bold text-[#1ED760]" style={stagger(2450)}>
                {fp.artist}
              </p>
              {fp.album && (
                <p className="wrapped-block mt-0.5 text-xs sm:text-sm text-zinc-400 font-sans" style={stagger(2700)}>
                  {isEn ? `from "${fp.album}"` : `из релиза «${fp.album}»`}
                </p>
              )}
              <div className="wrapped-block mt-4 pt-3 border-t border-white/12 text-xs sm:text-sm text-zinc-300" style={stagger(2950)}>
                {isEn ? 'This track opened your story on Huevify.' : 'Именно эта композиция открыла вашу историю в Huevify.'}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/* ==========================================================================
 * 2. SCREEN 09: SOUND STATUS — Giant Spinning Glowing Emblem -> Flash -> Card
 * ========================================================================== */
export const SoundStatusRevealScreen: React.FC<{
  summary: Wrapped2026Summary;
  isActiveSlide: boolean;
}> = ({ summary, isActiveSlide }) => {
  const { appSettings } = useStore();
  const isEn = appSettings?.language === 'English';
  const ss = summary.soundStatus;
  const top3CoverItems = summary.topTracks.slice(0, 3).map(t => ({ url: t.cover, title: t.title }));
  const rarityLabelMap = {
    COMMON: isEn ? 'Common status' : 'Частый статус',
    UNCOMMON: isEn ? 'Uncommon status' : 'Нечастый статус',
    RARE: isEn ? 'Rare status' : 'Редкий статус',
  };

  const qualified = Boolean(ss.qualified && ss.primary);
  const [phase, setPhase] = useState<'spin' | 'flash' | 'revealed'>(() =>
    !isActiveSlide || !qualified ? 'revealed' : 'spin'
  );

  useEffect(() => {
    if (!isActiveSlide || !qualified) {
      setPhase('revealed');
      return;
    }
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setPhase('revealed');
      return;
    }
    setPhase('spin');
    const tFlash = window.setTimeout(() => setPhase('flash'), 2150);
    const tReveal = window.setTimeout(() => setPhase('revealed'), 3020);
    return () => {
      window.clearTimeout(tFlash);
      window.clearTimeout(tReveal);
    };
  }, [isActiveSlide, qualified]);

  const statusPortal =
    isActiveSlide && qualified && ss.primary && phase !== 'revealed' && typeof document !== 'undefined'
      ? createPortal(
          <div
            aria-hidden="true"
            className="wrapped-portal-fade-in pointer-events-none fixed inset-0 z-[185] overflow-hidden"
          >
            {/* Phase 1: Massive center-stage spinning glowing emblem */}
            {phase === 'spin' && (
              <div className="absolute inset-0 bg-[#050507] flex flex-col items-center justify-center text-center px-6">
                <div className="relative flex items-center justify-center">
                  <div
                    className="absolute w-80 h-80 sm:w-[440px] sm:h-[440px] rounded-full opacity-70"
                    style={{
                      background:
                        'radial-gradient(circle, rgba(217,255,0,0.42) 0%, rgba(37,99,235,0.3) 48%, transparent 72%)',
                    }}
                  />
                  <div className="wrapped-emblem-hero-spin relative">
                    <SoundStatusEmblem statusId={ss.primary.id} className="w-52 h-52 sm:w-72 sm:h-72" />
                  </div>
                </div>
                <p className="mt-6 font-sans text-xs sm:text-sm font-bold uppercase tracking-[0.26em] text-[#D9FF00]">
                  {isEn ? 'Decoding your sound code...' : 'Определяем ваш звуковой код...'}
                </p>
              </div>
            )}

            {/* Phase 2: Fullscreen camera flash overlay bridging spin -> revealed */}
            {phase === 'flash' && (
              <div
                key="status-flash-overlay"
                className="wrapped-flash-burst absolute inset-0"
                style={{
                  background:
                    'radial-gradient(circle at 50% 48%, rgba(255,255,255,0.98) 0%, rgba(217,255,0,0.75) 45%, rgba(7,7,9,0) 85%)',
                }}
              />
            )}
          </div>,
          document.body
        )
      : null;

  return (
    <div className="relative flex flex-col justify-center h-full w-full max-w-4xl mx-auto">
      {statusPortal}

      {/* Main Content Card (appears smoothly behind the fullscreen flash) */}
      <div className={phase === 'spin' ? 'opacity-0 pointer-events-none' : 'opacity-100 transition-opacity duration-300'}>
        <ScreenKicker num="09" label={isEn ? 'SOUND STATUS' : 'ЗВУКОВОЙ СТАТУС'} accent="lime" />
        <h2
          className={`wrapped-block font-display font-black uppercase leading-tight mb-4 ${CHROME_TEXT_CLASS}`}
          style={{ ...stagger(180), fontSize: 'clamp(1.25rem, 3.4vw, 2.05rem)' }}
        >
          {isEn ? 'Based on your habits, we found your type...' : 'По вашим привычкам мы определили тип...'}
        </h2>

        {!qualified || !ss.primary ? (
          <div className="wrapped-block bg-[#0B0C11]/90 border border-white/12 rounded-lg p-5 sm:p-7" style={stagger(450)}>
            <h3 className="font-display text-xl sm:text-3xl font-black uppercase text-white">
              {isEn ? 'Status still forming' : 'Статус ещё формируется'}
            </h3>
            <p className="mt-2.5 text-xs sm:text-sm text-zinc-300 leading-relaxed">
              {isEn
                ? 'To determine your exact Huevify Sound Status, you need at least 10 plays and 3 different tracks. Right now you have: '
                : 'Чтобы определить ваш точный Huevify Sound Status, нужно минимум 10 прослушиваний и 3 разных трека. Сейчас у вас: '}
              <span className="text-[#D9FF00] font-bold tabular-nums">
                {summary.totalListens} {isEn ? 'plays' : 'просл.'} / {summary.uniqueTracksCount} {isEn ? 'tracks' : 'треков'}
              </span>.
            </p>
          </div>
        ) : (
          <div
            className="wrapped-block bg-[#0B0C11]/92 border border-white/14 rounded-lg overflow-hidden shadow-[6px_6px_0_#2563EB]"
            style={stagger(260)}
          >
            <div className="p-5 sm:p-7 flex flex-col sm:flex-row items-center gap-5 sm:gap-6">
              <div className="wrapped-cover-pop shrink-0 p-2 rounded-lg bg-[#070709] border border-[#D9FF00]/45 shadow-[0_0_28px_rgba(217,255,0,0.22)]" style={stagger(360)}>
                <SoundStatusEmblem statusId={ss.primary.id} className="w-20 h-20 sm:w-24 sm:h-24" />
              </div>
              <div className="min-w-0 flex-1 text-center sm:text-left">
                <div
                  className="wrapped-block flex flex-wrap items-center justify-center sm:justify-start gap-2.5 mb-2"
                  style={stagger(480)}
                >
                  <SkewedTag variant="cobalt">{ss.primary.codeName}</SkewedTag>
                  {ss.cohortRarity && (
                    <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#1ED760]">
                      {rarityLabelMap[ss.cohortRarity.tier]} ({ss.cohortRarity.percent}%)
                    </span>
                  )}
                </div>
                <h3
                  className={`wrapped-block font-display font-black uppercase leading-none ${CHROME_TEXT_CLASS}`}
                  style={{ ...stagger(650), fontSize: 'clamp(1.45rem, 4.2vw, 2.55rem)' }}
                >
                  {isEn ? ss.primary.titleEn : ss.primary.titleRu}
                </h3>
                <p className="wrapped-block mt-2.5 text-xs sm:text-sm text-zinc-200 leading-relaxed" style={stagger(880)}>
                  {isEn ? ss.primary.descriptionEn : ss.primary.descriptionRu}
                </p>
                <div className="wrapped-block mt-3 flex flex-wrap items-center justify-center sm:justify-between gap-3" style={stagger(1100)}>
                  <p className="text-[11px] text-zinc-400">
                    {isEn ? `Criteria: ${ss.primary.criteriaEn}` : `Критерий: ${ss.primary.criteriaRu}`}
                  </p>
                  <CoverFan covers={top3CoverItems.slice(0, 2)} baseDelay={1200} stepMs={180} />
                </div>
              </div>
            </div>

            {ss.secondary && (
              <div
                className="wrapped-block border-t border-white/10 bg-white/[0.02] px-5 py-3.5 sm:px-7 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
                style={stagger(1380)}
              >
                <div>
                  <span className="text-[10px] uppercase tracking-[0.16em] text-[#D9FF00] font-extrabold">
                    {isEn ? `SECONDARY TYPE · ${ss.secondary.codeName}` : `ВТОРОЙ ТИП · ${ss.secondary.codeName}`}
                  </span>
                  <div className="font-sans text-sm sm:text-base font-bold text-white">
                    {isEn ? ss.secondary.titleEn : ss.secondary.titleRu}
                  </div>
                </div>
                <p className="text-xs text-zinc-300 sm:max-w-md">
                  {isEn ? ss.secondary.descriptionEn : ss.secondary.descriptionRu}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

/* ==========================================================================
 * 3. SCREEN 10: ARTISTS DISCOVERED — Floating Cloud of ALL Listened Artists (No Spoilers!)
 * ========================================================================== */
export const ArtistsCloudScreen: React.FC<{
  summary: Wrapped2026Summary;
  animatedArtistsCount: number;
}> = ({ summary, animatedArtistsCount }) => {
  const { appSettings } = useStore();
  const isEn = appSettings?.language === 'English';
  // Use full allArtists list if available; deterministically shuffle so #1 is NEVER spoiled!
  const unrankedFloatingArtists = useMemo<WrappedArtistRankItem[]>(() => {
    const pool = (summary.allArtists && summary.allArtists.length > 0 ? summary.allArtists : summary.topArtists).slice();
    return pool.sort((a, b) => hashString(a.name) - hashString(b.name));
  }, [summary.allArtists, summary.topArtists]);

  const lanes = useMemo(() => {
    if (unrankedFloatingArtists.length === 0) return [];
    const laneCount = unrankedFloatingArtists.length >= 9 ? 3 : 2;
    const buckets: WrappedArtistRankItem[][] = Array.from({ length: laneCount }, () => []);
    unrankedFloatingArtists.forEach((art, idx) => {
      buckets[idx % laneCount].push(art);
    });
    // Ensure every lane has enough items to loop smoothly across mobile & wide screens
    return buckets
      .filter(b => b.length > 0)
      .map(b => {
        const padded = [...b];
        while (padded.length < 12) {
          padded.push(...b);
        }
        return padded;
      });
  }, [unrankedFloatingArtists]);

  return (
    <div className="flex flex-col justify-center h-full w-full max-w-4xl mx-auto">
      <ScreenKicker num="10" label={isEn ? 'ARTIST DISCOVERY' : 'ОТКРЫТИЕ АРТИСТОВ'} accent="cobalt" />
      <h2
        className={`wrapped-block font-display font-black uppercase leading-tight ${CHROME_TEXT_CLASS}`}
        style={{ ...stagger(440), fontSize: 'clamp(1.35rem, 3.8vw, 2.35rem)' }}
      >
        {isEn ? 'How many voices played for you' : 'Сколько голосов звучало для вас'}
      </h2>

      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div className="wrapped-block bg-[#0B0C11]/90 border border-white/12 rounded-lg p-4 sm:p-5" style={stagger(980)}>
          <SkewedTag variant="lime">{isEn ? 'TOTAL ARTISTS' : 'ВСЕГО АРТИСТОВ'}</SkewedTag>
          <div className={`mt-2 font-display text-4xl sm:text-5xl font-black tabular-nums ${CHROME_TEXT_CLASS}`}>
            {animatedArtistsCount}
          </div>
          <p className="mt-1.5 text-xs sm:text-sm text-zinc-300">
            {isEn ? 'different artists from Sep 10 — Dec 14, 2026' : 'разных исполнителей за 10 сен — 14 дек 2026'}
          </p>
        </div>

        <div className="wrapped-block bg-[#0B0C11]/90 border border-white/12 rounded-lg p-4 sm:p-5" style={stagger(1520)}>
          <SkewedTag variant="emerald">{isEn ? 'RANGE OF TASTE' : 'ШИРОТА ВЫБОРА'}</SkewedTag>
          <div className="mt-2 font-display text-4xl sm:text-5xl font-black text-white tabular-nums">
            {summary.discoveredArtistsCount}
          </div>
          <p className="mt-1.5 text-xs sm:text-sm text-zinc-300">
            {isEn ? 'artists in your seasonal universe' : 'артистов в вашей сезонной вселенной'}
          </p>
        </div>
      </div>

      {/* Unranked Floating All-Artists Constellation */}
      {lanes.length > 0 && (
        <div
          className="wrapped-block mt-4 relative overflow-hidden py-2 space-y-2.5"
          style={{
            ...stagger(2050),
            maskImage: 'linear-gradient(90deg, transparent 0%, black 8%, black 92%, transparent 100%)',
            WebkitMaskImage: 'linear-gradient(90deg, transparent 0%, black 8%, black 92%, transparent 100%)',
          }}
        >
          {lanes.map((lane, laneIdx) => (
            <div key={laneIdx} className="overflow-hidden">
              <div
                className={`flex items-center gap-3 w-max ${
                  laneIdx % 2 === 0 ? 'wrapped-marquee-left' : 'wrapped-marquee-right'
                }`}
                style={{ '--dur': `${32 + laneIdx * 9}s` } as React.CSSProperties}
              >
                {[...lane, ...lane].map((art, idx) => (
                  <div
                    key={`${art.name}-${laneIdx}-${idx}`}
                    className="wrapped-artist-bob flex items-center gap-2.5 bg-[#0B0C11]/92 border border-white/12 px-2.5 py-1.5 rounded-md shadow-[0_8px_20px_rgba(0,0,0,0.5)]"
                    style={
                      {
                        '--bob': `${3.4 + ((idx + laneIdx) % 4) * 0.55}s`,
                        '--bobd': `${((idx * 270) % 1600)}ms`,
                      } as React.CSSProperties
                    }
                  >
                    <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-sm overflow-hidden bg-zinc-900 border border-white/15 shrink-0 flex items-center justify-center">
                      {art.avatar ? (
                        <img
                          src={art.avatar}
                          alt={art.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="font-display text-[10px] font-black text-zinc-400">
                          {art.name.slice(0, 2).toUpperCase()}
                        </span>
                      )}
                    </div>
                    <span className="font-sans text-xs font-bold text-white whitespace-nowrap">
                      {art.name}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/* ==========================================================================
 * 4. SCREEN 14: TOP TRACK #1 — Interactive Holiday Gift Unwrap ("бант за бантом")
 * ========================================================================== */
export const GiftTrackRevealScreen: React.FC<{
  summary: Wrapped2026Summary;
  isActiveSlide: boolean;
}> = ({ summary, isActiveSlide }) => {
  const { appSettings } = useStore();
  const isEn = appSettings?.language === 'English';
  const t1 = summary.topTracks[0];
  // 0: top bow, 1: cobalt ribbon, 2: emerald ribbon, 3: gift opening smoothly, 4: card settled
  const [unwrapStep, setUnwrapStep] = useState<number>(isActiveSlide ? 0 : 4);
  const [pullOffset, setPullOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const didSwipeRef = useRef(false);

  useEffect(() => {
    if (!isActiveSlide) {
      setUnwrapStep(4);
      return;
    }
  }, [isActiveSlide]);

  // Smooth bridge between final ribbon release (step 3) and settled card (step 4)
  useEffect(() => {
    if (unwrapStep !== 3) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setUnwrapStep(4);
      return;
    }
    const timer = window.setTimeout(() => {
      setUnwrapStep(4);
    }, 640);
    return () => window.clearTimeout(timer);
  }, [unwrapStep]);

  const isUnwrapped = unwrapStep >= 3;
  const isSettled = unwrapStep >= 4;
  const animatedTopTrackListens = useWrappedCountUp(t1?.listens || 0, isSettled && isActiveSlide, 1450, 320);

  const advanceUnwrap = () => {
    setPullOffset({ x: 0, y: 0 });
    setUnwrapStep(prev => (prev < 3 ? prev + 1 : prev));
  };

  const handleGiftPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (unwrapStep >= 3) return;
    e.stopPropagation();
    dragStartRef.current = { x: e.clientX, y: e.clientY };
    didSwipeRef.current = false;
  };

  const handleGiftPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current || unwrapStep >= 3) return;
    e.stopPropagation();
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPullOffset({
      x: Math.max(-44, Math.min(44, dx * 0.45)),
      y: Math.max(-36, Math.min(36, dy * 0.45)),
    });
    if (Math.hypot(dx, dy) > 26) {
      didSwipeRef.current = true;
      dragStartRef.current = null;
      advanceUnwrap();
    }
  };

  const handleGiftPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (unwrapStep >= 3) return;
    e.stopPropagation();
    setPullOffset({ x: 0, y: 0 });
    if (dragStartRef.current && !didSwipeRef.current) {
      advanceUnwrap();
    }
    dragStartRef.current = null;
  };

  const stepMeta = [
    {
      label: isEn ? 'LAYER 1 / 3 · UNTIE THE BOW' : 'СЛОЙ 1 / 3 · РАЗВЯЖИТЕ БАНТ',
      hint: isEn ? 'Swipe across the bow or tap' : 'Проведите пальцем по банту или нажмите',
    },
    {
      label: isEn ? 'LAYER 2 / 3 · REMOVE RIBBON' : 'СЛОЙ 2 / 3 · СНИМИТЕ ЛЕНТУ',
      hint: isEn ? 'Swipe or tap the blue ribbon' : 'Смахните или нажмите на синюю ленту',
    },
    {
      label: isEn ? 'LAYER 3 / 3 · OPEN THE GIFT' : 'СЛОЙ 3 / 3 · ОТКРОЙТЕ ПОДАРОК',
      hint: isEn ? 'One last tap — reveal your top track!' : 'Последнее касание — и главный трек ваш!',
    },
  ];

  const activeStepMeta = stepMeta[Math.min(unwrapStep, 2)];

  return (
    <div className="flex flex-col justify-center h-full w-full max-w-4xl mx-auto">
      <ScreenKicker num="14" label={isEn ? 'TRACK OF THE YEAR #1' : 'ТРЕК ГОДА #1'} accent="lime" />
      <h2
        className={`wrapped-block font-display font-black uppercase leading-tight mb-4 ${CHROME_TEXT_CLASS}`}
        style={{ ...stagger(440), fontSize: 'clamp(1.25rem, 3.4vw, 2rem)' }}
      >
        {isEn ? 'The track you played on repeat...' : 'Трек, который вы включали снова и снова...'}
      </h2>

      {!t1 ? (
        <EmptyWrappedNotice message={isEn ? 'Top track of the season has not been determined yet.' : 'Главный трек сезона ещё не определён.'} />
      ) : (
        <div className="relative min-h-[300px] sm:min-h-[330px]">
          {/* Soft celebratory radial glow bridging box opening -> track reveal */}
          {isUnwrapped && isActiveSlide && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-x-6 -inset-y-6 z-20 transition-opacity duration-1000 ease-out"
              style={{
                opacity: isSettled ? 0 : 0.72,
                background:
                  'radial-gradient(circle at 50% 50%, rgba(217,255,0,0.42) 0%, rgba(30,215,96,0.18) 44%, transparent 70%)',
              }}
            />
          )}

          {/* Revealed Track Card — glides smoothly in from underneath the parting gift box */}
          <div
            className={`transition-all duration-[850ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isSettled
                ? 'opacity-100 scale-100 translate-y-0 blur-0 pointer-events-auto'
                : 'opacity-0 scale-[0.94] translate-y-3 blur-[6px] pointer-events-none'
            } ${!isUnwrapped ? 'absolute inset-0' : 'relative'}`}
          >
            <div className="bg-[#0B0C11]/92 border border-white/14 rounded-lg p-5 sm:p-7 flex flex-col sm:flex-row items-center gap-6 sm:gap-8 shadow-[6px_6px_0_#D9FF00]">
              <FramedArt
                src={t1.cover}
                alt={t1.title}
                sizeClass="w-32 h-32 sm:w-44 sm:h-44"
                offsetColor="cobalt"
                withStar
                delayMs={180}
              />

              <div className="min-w-0 flex-1 text-center sm:text-left">
                <div className="mb-2 flex justify-center sm:justify-start">
                  <SkewedTag variant="lime">{isEn ? 'SONG OF THE SEASON' : 'ГЛАВНАЯ ПЕСНЯ СЕЗОНА'}</SkewedTag>
                </div>
                <h3
                  className={`font-display font-black leading-tight break-words ${CHROME_TEXT_CLASS}`}
                  style={{ fontSize: 'clamp(1.45rem, 4vw, 2.35rem)' }}
                >
                  {t1.title}
                </h3>
                <p className="mt-1 text-sm sm:text-base font-bold text-[#1ED760]">
                  {t1.artist}
                </p>

                <div className="mt-4 grid grid-cols-3 gap-3 pt-3 border-t border-white/12 tabular-nums">
                  <div>
                    <div className="text-[10px] uppercase text-zinc-400">{isEn ? 'Plays' : 'Включений'}</div>
                    <div className="font-display text-xl sm:text-2xl font-black text-[#D9FF00]">
                      {animatedTopTrackListens}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-zinc-400">{isEn ? 'Minutes' : 'Минут'}</div>
                    <div className="font-display text-xl sm:text-2xl font-black text-white">{t1.minutes}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-zinc-400">{isEn ? 'Peak day' : 'Пик дня'}</div>
                    <div className="font-display text-xl sm:text-2xl font-black text-[#1ED760]">{t1.peakDayCount}×</div>
                  </div>
                </div>
                <p className="mt-3 text-[11px] text-zinc-400">
                  {isEn ? `First played ${formatDateLocale(t1.firstListenedAt, true)}` : `Впервые прозвучал ${formatDateLocale(t1.firstListenedAt, false)}`}
                </p>
              </div>
            </div>
          </div>

          {/* Gift Box Overlay — outer wrapper handles entrance, inner box smoothly glides open on step 3 */}
          {!isSettled && (
            <div
              className={`wrapped-block ${
                isUnwrapped ? 'absolute inset-0 z-30 pointer-events-none' : 'relative z-30'
              }`}
              style={stagger(920)}
            >
              <div
                onClick={unwrapStep < 3 ? stopTouchAndMouse : undefined}
                onTouchStart={unwrapStep < 3 ? stopTouchAndMouse : undefined}
                onTouchMove={unwrapStep < 3 ? stopTouchAndMouse : undefined}
                onTouchEnd={unwrapStep < 3 ? stopTouchAndMouse : undefined}
                onPointerDown={handleGiftPointerDown}
                onPointerMove={handleGiftPointerMove}
                onPointerUp={handleGiftPointerUp}
                onPointerCancel={() => {
                  dragStartRef.current = null;
                  setPullOffset({ x: 0, y: 0 });
                }}
                role="button"
                tabIndex={unwrapStep < 3 ? 0 : -1}
                onKeyDown={e => {
                  if (unwrapStep < 3 && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    advanceUnwrap();
                  }
                }}
                aria-label={isEn ? 'Open gift with track of the year' : 'Открыть подарок с треком года'}
                className={`relative select-none bg-[#0B0C11] border border-white/15 rounded-lg p-6 sm:p-9 min-h-[300px] sm:min-h-[330px] flex flex-col items-center justify-center overflow-hidden shadow-[6px_6px_0_#2563EB] transition-all duration-[650ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  isUnwrapped
                    ? 'opacity-0 scale-[1.06] blur-[3px] pointer-events-none'
                    : 'opacity-100 scale-100 cursor-pointer touch-none active:scale-[0.99]'
                }`}
              >
              {/* Metallic wrapping paper sheen */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-35"
                style={{
                  background:
                    'radial-gradient(circle at 25% 20%, rgba(217,255,0,0.22), transparent 50%), radial-gradient(circle at 80% 80%, rgba(37,99,235,0.28), transparent 52%), repeating-linear-gradient(135deg, rgba(255,255,255,0.03) 0px, rgba(255,255,255,0.03) 14px, transparent 14px, transparent 28px)',
                }}
              />

              {/* Layer 3: Emerald horizontal ribbon (glides away smoothly when step reaches 3) */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute left-0 right-0 top-1/2 -translate-y-1/2 h-9 sm:h-11 bg-[#1ED760] shadow-[0_6px_24px_rgba(30,215,96,0.3)] flex items-center justify-center transition-all duration-[620ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  unwrapStep >= 3
                    ? 'translate-x-[115%] -rotate-3 opacity-0 scale-105'
                    : unwrapStep >= 2
                    ? 'opacity-95 scale-100'
                    : 'opacity-85'
                }`}
                style={
                  unwrapStep === 2 && (pullOffset.x !== 0 || pullOffset.y !== 0)
                    ? {
                        transform: `translate(${pullOffset.x}px, calc(-50% + ${pullOffset.y * 0.5}px)) scale(1.03)`,
                      }
                    : undefined
                }
              >
                <div className="w-full border-y border-[#070709]/30 h-5 flex items-center justify-center">
                  <span className="font-display text-[10px] font-black uppercase tracking-[0.25em] text-[#070709]">
                    HUEVIFY WRAPPED 2026
                  </span>
                </div>
              </div>

              {/* Layer 2: Cobalt vertical ribbon (peels off at step >= 2) */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-10 sm:w-12 bg-[#2563EB] border-x border-white/40 shadow-[0_0_24px_rgba(37,99,235,0.45)] transition-all duration-500 ease-out ${
                  unwrapStep >= 2 ? '-translate-y-[115%] opacity-0 rotate-6' : 'opacity-100'
                }`}
                style={
                  unwrapStep === 1 && (pullOffset.x !== 0 || pullOffset.y !== 0)
                    ? { transform: `translate(calc(-50% + ${pullOffset.x}px), ${pullOffset.y * 0.5}px)` }
                    : undefined
                }
              />

              {/* Layer 1: Acid Lime Holiday Bow Knot on top (unties & flies off at step >= 1) */}
              <div
                aria-hidden="true"
                className={`relative z-20 mb-4 transition-all duration-500 ease-out ${
                  unwrapStep >= 1 ? '-translate-y-24 translate-x-20 rotate-45 scale-50 opacity-0' : 'opacity-100 scale-100'
                }`}
                style={
                  unwrapStep === 0
                    ? { transform: `translate(${pullOffset.x}px, ${pullOffset.y}px)` }
                    : undefined
                }
              >
                <div className="relative flex items-center justify-center">
                  <div className="-rotate-12 w-16 h-11 sm:w-20 sm:h-12 bg-[#D9FF00] border-2 border-[#070709] shadow-[4px_4px_0_#2563EB] rounded-tl-2xl rounded-br-2xl" />
                  <div className="rotate-12 -ml-3 w-16 h-11 sm:w-20 sm:h-12 bg-[#D9FF00] border-2 border-[#070709] shadow-[4px_4px_0_#2563EB] rounded-tr-2xl rounded-bl-2xl" />
                  <div className="absolute w-9 h-9 sm:w-10 sm:h-10 rounded-md bg-white border-2 border-[#070709] shadow-lg flex items-center justify-center">
                    <Gift size={18} className="text-[#070709]" />
                  </div>
                </div>
              </div>

              {/* Interactive Prompt & Step Indicators */}
              <div
                className={`relative z-30 mt-14 sm:mt-16 flex flex-col items-center text-center bg-[#070709]/92 border border-white/15 px-4 py-3 rounded-md shadow-xl transition-opacity duration-300 ${
                  isUnwrapped ? 'opacity-0' : 'opacity-100'
                }`}
              >
                <SkewedTag variant={unwrapStep === 0 ? 'lime' : unwrapStep === 1 ? 'cobalt' : 'emerald'}>
                  {activeStepMeta.label}
                </SkewedTag>
                <p className="mt-2 font-sans text-xs sm:text-sm font-bold text-white">
                  {activeStepMeta.hint}
                </p>
                <div className="mt-2.5 flex items-center gap-1.5">
                  {[0, 1, 2].map(dot => (
                    <span
                      key={dot}
                      className={`h-1.5 transition-all duration-300 ${
                        dot < unwrapStep
                          ? 'w-6 bg-[#1ED760]'
                          : dot === unwrapStep
                          ? 'w-8 bg-[#D9FF00]'
                          : 'w-4 bg-white/25'
                      }`}
                    />
                  ))}
                </div>
              </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/* ==========================================================================
 * 5. SCREEN 19: TOP ALBUM #1 — Fullscreen Dark Cover + Flashlight Sweep + Explosion
 * ========================================================================== */
export const AlbumFlashlightScreen: React.FC<{
  summary: Wrapped2026Summary;
  isActiveSlide: boolean;
}> = ({ summary, isActiveSlide }) => {
  const { appSettings } = useStore();
  const isEn = appSettings?.language === 'English';
  const alb1 = summary.topAlbums[0];
  const hasAlbum = Boolean(alb1);
  const [phase, setPhase] = useState<'flashlight' | 'flash' | 'revealed'>(() =>
    !isActiveSlide || !hasAlbum ? 'revealed' : 'flashlight'
  );

  useEffect(() => {
    if (!isActiveSlide || !hasAlbum) {
      setPhase('revealed');
      return;
    }
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setPhase('revealed');
      return;
    }
    setPhase('flashlight');
    const tFlash = window.setTimeout(() => setPhase('flash'), 3550);
    const tReveal = window.setTimeout(() => setPhase('revealed'), 4420);
    return () => {
      window.clearTimeout(tFlash);
      window.clearTimeout(tReveal);
    };
  }, [isActiveSlide, hasAlbum]);

  const animatedTopAlbumListens = useWrappedCountUp(
    alb1?.listens || 0,
    phase !== 'flashlight' && isActiveSlide,
    1500,
    460
  );

  const albumFlashlightPortal =
    isActiveSlide && hasAlbum && alb1 && phase !== 'revealed' && typeof document !== 'undefined'
      ? createPortal(
          <div
            aria-hidden="true"
            className="wrapped-portal-fade-in pointer-events-none fixed inset-0 z-[185] overflow-hidden"
          >
            {/* Phase 1: Fullscreen dark cover swept by a moving flashlight */}
            {phase === 'flashlight' && (
              <div className="absolute inset-0 bg-[#020204]">
                {alb1.cover ? (
                  <img
                    src={alb1.cover}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="wrapped-album-brighten absolute inset-0 w-full h-full object-cover"
                  />
                ) : (
                  <div className="wrapped-album-brighten absolute inset-0 bg-gradient-to-br from-[#2563EB]/40 via-[#070709] to-[#1ED760]/40" />
                )}

                {/* Moving flashlight aperture punching a warm illuminated beam through darkness */}
                <div
                  className="wrapped-flashlight-beam absolute -inset-[85%] pointer-events-none"
                  style={{
                    background:
                      'radial-gradient(circle clamp(140px, 22vmin, 260px) at 50% 50%, rgba(255,255,255,0.16) 0%, rgba(217,255,0,0.09) 34%, rgba(5,5,8,0.68) 62%, rgba(3,3,5,0.97) 84%)',
                  }}
                />

                {/* Overall darkness lift veil */}
                <div className="wrapped-darkness-lift absolute inset-0 bg-[#050507] mix-blend-multiply" />

                <div className="absolute bottom-8 inset-x-0 flex justify-center">
                  <span className="font-sans text-[11px] font-extrabold uppercase tracking-[0.26em] text-[#D9FF00]/90 bg-[#070709]/80 px-3 py-1 border border-white/10">
                    {isEn ? 'RELEASE OF THE YEAR APPROACHING...' : 'РЕЛИЗ ГОДА ПРИБЛИЖАЕТСЯ...'}
                  </span>
                </div>
              </div>
            )}

            {/* Phase 2: Fullscreen explosion shockwave & white-lime flash */}
            {phase === 'flash' && (
              <div
                key="album-explosion-flash"
                className="absolute inset-0 flex items-center justify-center overflow-hidden"
              >
                <div className="wrapped-flash-burst absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(255,255,255,0.98)_0%,rgba(217,255,0,0.72)_42%,rgba(37,99,235,0.28)_72%,transparent_90%)]" />
                <div className="wrapped-shockwave-ring w-48 h-48 rounded-full border-4 border-[#D9FF00] shadow-[0_0_50px_#D9FF00]" />
              </div>
            )}
          </div>,
          document.body
        )
      : null;

  return (
    <div className="relative flex flex-col justify-center h-full w-full max-w-4xl mx-auto">
      {albumFlashlightPortal}

      {/* Phase 3: Settled Banner-styled Album Reveal */}
      <div className={phase === 'flashlight' ? 'opacity-0 pointer-events-none' : 'opacity-100 transition-opacity duration-300'}>
        <ScreenKicker num="19" label={isEn ? 'RELEASE OF SEASON #1' : 'РЕЛИЗ СЕЗОНА #1'} accent="lime" />
        <h2
          className={`wrapped-block font-display font-black uppercase leading-tight mb-4 ${CHROME_TEXT_CLASS}`}
          style={{ ...stagger(140), fontSize: 'clamp(1.25rem, 3.4vw, 2rem)' }}
        >
          {isEn ? 'The release you stayed in the longest...' : 'Релиз, в котором вы задержались дольше всего...'}
        </h2>

        {!alb1 ? (
          <EmptyWrappedNotice message={isEn ? 'Top album or EP has not been determined yet.' : 'Главный альбом или EP пока не сформирован.'} />
        ) : (
          <div
            className="wrapped-block bg-[#0B0C11]/92 border border-white/14 rounded-lg p-5 sm:p-7 flex flex-col sm:flex-row items-center gap-6 sm:gap-8 shadow-[6px_6px_0_#2563EB]"
            style={stagger(240)}
          >
            <FramedArt
              src={alb1.cover}
              alt={alb1.title}
              sizeClass="w-32 h-32 sm:w-44 sm:h-44"
              offsetColor="emerald"
              withStar
              delayMs={340}
            />

            <div className="min-w-0 flex-1 text-center sm:text-left">
              <div className="wrapped-block mb-2 flex justify-center sm:justify-start" style={stagger(440)}>
                <SkewedTag variant="cobalt">
                  {alb1.type.toUpperCase()} · {alb1.year}
                </SkewedTag>
              </div>
              <h3
                className={`wrapped-block font-display font-black leading-tight break-words ${CHROME_TEXT_CLASS}`}
                style={{ ...stagger(560), fontSize: 'clamp(1.45rem, 4vw, 2.35rem)' }}
              >
                {alb1.title}
              </h3>
              <p className="wrapped-block mt-1 text-sm sm:text-base font-bold text-[#1ED760]" style={stagger(680)}>
                {alb1.artist}
              </p>

              <div className="mt-4 grid grid-cols-3 gap-3 pt-3 border-t border-white/12 tabular-nums">
                <div className="wrapped-block" style={stagger(780)}>
                  <div className="text-[10px] uppercase text-zinc-400">{isEn ? 'Plays' : 'Включений'}</div>
                  <div className="font-display text-xl sm:text-2xl font-black text-white">{animatedTopAlbumListens}</div>
                </div>
                <div className="wrapped-block" style={stagger(900)}>
                  <div className="text-[10px] uppercase text-zinc-400">{isEn ? 'Minutes' : 'Минут'}</div>
                  <div className="font-display text-xl sm:text-2xl font-black text-[#1ED760]">{alb1.minutes}</div>
                </div>
                <div className="wrapped-block" style={stagger(1020)}>
                  <div className="text-[10px] uppercase text-zinc-400">{isEn ? 'Tracks' : 'Треков'}</div>
                  <div className="font-display text-xl sm:text-2xl font-black text-[#D9FF00]">{alb1.uniqueTracksListened}</div>
                </div>
              </div>
              {alb1.favoriteTrackTitle && (
                <p className="wrapped-block mt-3 text-xs text-zinc-300" style={stagger(1160)}>
                  {isEn ? 'Favorite track:' : 'Любимый трек с релиза:'}{' '}
                  <span className="text-white font-semibold">{isEn ? `"${alb1.favoriteTrackTitle}"` : `«${alb1.favoriteTrackTitle}»`}</span>
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/* ==========================================================================
 * 6. SCREEN 25: SOUND AURA & FACTS — Fullscreen Aura Wash -> 60fps Circle Orb Morph
 * ========================================================================== */
const AURA_BASE_DIAMETER = 256;

export const AuraMorphScreen: React.FC<{
  summary: Wrapped2026Summary;
  isActiveSlide: boolean;
}> = ({ summary, isActiveSlide }) => {
  const { appSettings } = useStore();
  const isEn = appSettings?.language === 'English';
  const [r1, g1, b1] = summary.auraPalette.primaryRgb;
  const [r2, g2, b2] = summary.auraPalette.secondaryRgb;

  const orbRef = useRef<HTMLDivElement | null>(null);
  // 'wash' -> 'morph' (pure transform+opacity shrink on pre-sized 256px circle) -> 'crossfade' -> 'settled'
  const [stage, setStage] = useState<'wash' | 'morph' | 'crossfade' | 'settled'>(
    isActiveSlide ? 'wash' : 'settled'
  );
  const [morphGeometry, setMorphGeometry] = useState<{
    left: number;
    top: number;
    washScale: number;
    dx: number;
    dy: number;
    targetScale: number;
  } | null>(null);

  useEffect(() => {
    if (!isActiveSlide) {
      setStage('settled');
      setMorphGeometry(null);
      return;
    }
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setStage('settled');
      setMorphGeometry(null);
      return;
    }

    const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 844;
    const washScale = (Math.hypot(vw, vh) * 1.28) / AURA_BASE_DIAMETER;

    setMorphGeometry({
      left: vw / 2 - AURA_BASE_DIAMETER / 2,
      top: vh / 2 - AURA_BASE_DIAMETER / 2,
      washScale,
      dx: 0,
      dy: 0,
      targetScale: 0.45,
    });
    setStage('wash');

    const tMorph = window.setTimeout(() => {
      const curVw = window.innerWidth;
      const curVh = window.innerHeight;
      const curWashScale = (Math.hypot(curVw, curVh) * 1.28) / AURA_BASE_DIAMETER;
      const rect = orbRef.current?.getBoundingClientRect();
      if (rect && rect.width > 0) {
        const targetCx = rect.left + rect.width / 2;
        const targetCy = rect.top + rect.height / 2;
        setMorphGeometry({
          left: curVw / 2 - AURA_BASE_DIAMETER / 2,
          top: curVh / 2 - AURA_BASE_DIAMETER / 2,
          washScale: curWashScale,
          dx: targetCx - curVw / 2,
          dy: targetCy - curVh / 2,
          targetScale: rect.width / AURA_BASE_DIAMETER,
        });
      }
      setStage('morph');
    }, 1450);

    const tCrossfade = window.setTimeout(() => setStage('crossfade'), 2270);
    const tSettled = window.setTimeout(() => setStage('settled'), 2630);

    return () => {
      window.clearTimeout(tMorph);
      window.clearTimeout(tCrossfade);
      window.clearTimeout(tSettled);
    };
  }, [isActiveSlide]);

  const showLayout = stage !== 'wash';
  const showRealOrb = stage === 'crossfade' || stage === 'settled';

  const portalOverlay =
    isActiveSlide && stage !== 'settled' && morphGeometry && typeof document !== 'undefined'
      ? createPortal(
          <div
            aria-hidden="true"
            className="wrapped-portal-fade-in pointer-events-none fixed inset-0 z-[185] overflow-hidden"
          >
            {/* Lightweight full-viewport background wash: only fades opacity on GPU */}
            <div
              className="absolute inset-0 transition-opacity duration-[520ms] ease-out"
              style={{
                opacity: stage === 'wash' ? 1 : 0,
                backgroundColor: `rgb(${r2},${g2},${b2})`,
                willChange: 'opacity',
              }}
            />

            {/* Pre-sized 256px circle (constant border-radius 50%, zero box-shadow blur) -> pure 60fps transform+opacity */}
            <div
              style={{
                position: 'fixed',
                left: `${morphGeometry.left}px`,
                top: `${morphGeometry.top}px`,
                width: `${AURA_BASE_DIAMETER}px`,
                height: `${AURA_BASE_DIAMETER}px`,
                borderRadius: '50%',
                transform:
                  stage === 'wash'
                    ? `translate3d(0px, 0px, 0px) scale(${morphGeometry.washScale})`
                    : `translate3d(${morphGeometry.dx}px, ${morphGeometry.dy}px, 0px) scale(${morphGeometry.targetScale})`,
                opacity: stage === 'crossfade' ? 0 : 1,
                background: `radial-gradient(circle at 38% 36%, rgb(${r1},${g1},${b1}) 0%, rgb(${r2},${g2},${b2}) 66%, rgba(${Math.round(
                  r2 * 0.65
                )},${Math.round(g2 * 0.65)},${Math.round(b2 * 0.65)},0.96) 100%)`,
                transition:
                  'transform 820ms cubic-bezier(0.22, 1, 0.36, 1), opacity 300ms ease-out',
                willChange: 'transform, opacity',
              }}
            />

            {/* Fullscreen Mood Title centered during wash */}
            <div
              className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 transition-opacity duration-300"
              style={{ opacity: stage === 'wash' ? 1 : 0 }}
            >
              <div className="wrapped-block" style={stagger(240)}>
                <div className="font-sans text-[11px] font-extrabold uppercase tracking-[0.28em] text-white/90 mb-2 drop-shadow">
                  {isEn ? 'YOUR SOUND AURA' : 'ВАША ЗВУКОВАЯ АУРА'}
                </div>
                <div
                  className="font-display font-black uppercase leading-tight text-white drop-shadow-[0_6px_24px_rgba(0,0,0,0.4)]"
                  style={{ fontSize: 'clamp(1.6rem, 5.2vw, 3rem)' }}
                >
                  {isEn ? summary.auraPalette.moodEn : summary.auraPalette.moodRu}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="relative flex flex-col justify-center h-full w-full max-w-4xl mx-auto">
      {portalOverlay}

      {/* Resting Screen 21 Layout — static coordinates for orbRef so morph lands pixel-accurate */}
      <div
        className={`relative z-10 transition-opacity duration-700 ease-out ${
          showLayout ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <ScreenKicker num="25" label={isEn ? 'SOUND AURA & FACTS' : 'АУРА ЗВУКА И ФАКТЫ'} accent="lime" />
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
          <div className="sm:col-span-5 relative overflow-hidden flex flex-col items-center justify-center bg-[#0B0C11]/92 border border-white/14 rounded-lg p-6 shadow-[5px_5px_0_#2563EB]">
            <BannerStarburst className="absolute right-3 top-3 w-6 h-6 text-[#D9FF00]" />
            <div
              ref={orbRef}
              className={`relative z-10 w-28 h-28 sm:w-36 sm:h-36 rounded-full border border-white/25 transition-opacity duration-350 ${
                showRealOrb ? 'opacity-100' : 'opacity-0'
              }`}
              style={{
                background: `radial-gradient(circle at 35% 35%, rgb(${r1},${g1},${b1}) 0%, rgb(${r2},${g2},${b2}) 62%, rgba(7,7,9,0.9) 100%)`,
                boxShadow: `0 0 58px rgba(${r1},${g1},${b1},0.48)`,
              }}
            />
            <div className="relative z-10 mt-3.5 text-[10px] font-bold uppercase tracking-[0.18em] text-[#D9FF00]">
              {isEn ? 'YOUR AURA 2026' : 'ВАША АУРА 2026'}
            </div>
            <div className="relative z-10 mt-0.5 font-sans text-sm sm:text-base font-bold text-white text-center">
              {isEn ? summary.auraPalette.moodEn : summary.auraPalette.moodRu}
            </div>
          </div>

          <div className="sm:col-span-7 space-y-2.5">
            <h2 className={`font-display text-xl sm:text-2xl font-black uppercase ${CHROME_TEXT_CLASS}`}>
              {isEn ? 'Standout facts' : 'Отличительные факты'}
            </h2>
            {summary.superlatives.length === 0 ? (
              <EmptyWrappedNotice message={isEn ? 'Special highlights will appear as your listening habits grow.' : 'Специальные отметки появятся по мере накопления привычек прослушивания.'} />
            ) : (
              <div className="bg-[#0B0C11]/90 border border-white/12 rounded-lg divide-y divide-white/10">
                {summary.superlatives.map(sup => (
                  <div
                    key={sup.id}
                    className="p-3.5 sm:p-4 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-sans text-xs sm:text-sm font-bold text-white">{isEn ? sup.titleEn : sup.titleRu}</div>
                      <div className="text-[11px] text-zinc-400 mt-0.5">{isEn ? sup.detailEn : sup.detailRu}</div>
                    </div>
                    <div className="font-display text-xl font-black text-[#D9FF00] tabular-nums shrink-0">
                      {sup.metric}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ==========================================================================
 * 7. SCREEN 11: TOP ARTIST #1 — Cinema Intro -> 3x 0.5s Paparazzi Shoot -> Flash -> Card
 * ========================================================================== */
export const TopArtistPaparazziScreen: React.FC<{
  summary: Wrapped2026Summary;
  isActiveSlide: boolean;
}> = ({ summary, isActiveSlide }) => {
  const { appSettings } = useStore();
  const isEn = appSettings?.language === 'English';
  const art1 = summary.topArtists[0];
  const hasArtist = Boolean(art1);

  const [phase, setPhase] = useState<'intro' | 'paparazzi' | 'flash' | 'revealed'>(() =>
    !isActiveSlide || !hasArtist ? 'revealed' : 'intro'
  );
  const [shotIndex, setShotIndex] = useState<0 | 1 | 2>(0);

  useEffect(() => {
    if (!isActiveSlide || !hasArtist) {
      setPhase('revealed');
      return;
    }
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setPhase('revealed');
      return;
    }

    setPhase('intro');
    setShotIndex(0);

    // 1.45s cinema text -> 3 rapid paparazzi camera shots every 0.5s -> final flash -> reveal card
    const tShot1 = window.setTimeout(() => {
      setShotIndex(0);
      setPhase('paparazzi');
    }, 1450);
    const tShot2 = window.setTimeout(() => setShotIndex(1), 1950);
    const tShot3 = window.setTimeout(() => setShotIndex(2), 2450);
    const tFlash = window.setTimeout(() => setPhase('flash'), 2950);
    const tReveal = window.setTimeout(() => setPhase('revealed'), 3820);

    return () => {
      window.clearTimeout(tShot1);
      window.clearTimeout(tShot2);
      window.clearTimeout(tShot3);
      window.clearTimeout(tFlash);
      window.clearTimeout(tReveal);
    };
  }, [isActiveSlide, hasArtist]);

  const animatedTopArtistListens = useWrappedCountUp(
    art1?.listens || 0,
    (phase === 'flash' || phase === 'revealed') && isActiveSlide,
    1500,
    420
  );

  const shots = [
    {
      imgTransform: 'scale(1.18) rotate(-4deg) translate3d(-3%, -2%, 0)',
      camLabel: 'CAM 01 · 85MM',
      telemetry: '1/1000 · f/1.4 · ISO 800',
      focusClass: 'top-[24%] left-[20%]',
      flareStyle: 'radial-gradient(circle at 18% 22%, rgba(255,255,255,0.94) 0%, rgba(217,255,0,0.48) 22%, transparent 56%)',
    },
    {
      imgTransform: 'scale(1.26) rotate(5deg) translate3d(4%, 3%, 0)',
      camLabel: 'CAM 02 · 50MM',
      telemetry: '1/800 · f/1.8 · ISO 1250',
      focusClass: 'top-[40%] right-[16%]',
      flareStyle: 'radial-gradient(circle at 84% 26%, rgba(255,255,255,0.95) 0%, rgba(37,99,235,0.52) 22%, transparent 58%)',
    },
    {
      imgTransform: 'scale(1.16) rotate(-2.5deg) translate3d(-1%, -4%, 0)',
      camLabel: 'CAM 03 · 35MM',
      telemetry: '1/1250 · f/2.0 · FLASH SYNC',
      focusClass: 'bottom-[26%] left-[36%]',
      flareStyle: 'radial-gradient(circle at 24% 78%, rgba(255,255,255,0.96) 0%, rgba(217,255,0,0.52) 24%, transparent 60%)',
    },
  ] as const;

  const activeShot = shots[shotIndex];
  const isCinemaPreReveal = hasArtist && (phase === 'intro' || phase === 'paparazzi');

  const fullscreenCinemaPortal =
    isActiveSlide && hasArtist && art1 && phase !== 'revealed' && typeof document !== 'undefined'
      ? createPortal(
          <div
            aria-hidden="true"
            className="wrapped-portal-fade-in pointer-events-none fixed inset-0 z-[185] overflow-hidden"
          >
            {/* Phase 1: Fullscreen Cinema Intro ("Но один голос......") */}
            {phase === 'intro' && (
              <div className="absolute inset-0 bg-[#050507] flex flex-col items-center justify-center px-6 text-center">
                <div className="absolute top-0 inset-x-0 h-12 sm:h-16 bg-black border-b border-white/10" />
                <div className="absolute bottom-0 inset-x-0 h-12 sm:h-16 bg-black border-t border-white/10" />
                <div
                  className="absolute w-72 h-72 sm:w-96 sm:h-96 rounded-full opacity-35"
                  style={{
                    background: 'radial-gradient(circle, rgba(217,255,0,0.28) 0%, rgba(37,99,235,0.22) 55%, transparent 78%)',
                  }}
                />
                <div className="wrapped-block relative z-10" style={stagger(80)}>
                  <div className="font-sans text-[10px] sm:text-xs font-extrabold uppercase tracking-[0.32em] text-[#D9FF00] mb-3">
                    {isEn ? 'STARRING ROLE OF SEASON' : 'ГЛАВНАЯ РОЛЬ СЕЗОНА'}
                  </div>
                  <h2
                    className={`font-display font-black uppercase leading-tight ${CHROME_TEXT_CLASS}`}
                    style={{ fontSize: 'clamp(1.75rem, 5.6vw, 3.3rem)' }}
                  >
                    {isEn ? 'But one voice......' : 'Но один голос......'}
                  </h2>
                </div>
              </div>
            )}

            {/* Phase 2: Fullscreen Paparazzi Shoot over Artist Avatar (3 angles x 0.5s) */}
            {phase === 'paparazzi' && (
              <div className="absolute inset-0 bg-black">
                {/* Fullscreen Avatar Photo shifting angles */}
                <div key={`shot-${shotIndex}`} className="wrapped-shot-snap absolute inset-0">
                  {art1.avatar ? (
                    <img
                      src={art1.avatar}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                      style={{ transform: activeShot.imgTransform }}
                    />
                  ) : (
                    <div
                      className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#2563EB]/55 via-[#070709] to-[#D9FF00]/35"
                      style={{ transform: activeShot.imgTransform }}
                    >
                      <span className="font-display text-8xl font-black text-white/90">
                        {art1.name.slice(0, 2).toUpperCase()}
                      </span>
                    </div>
                  )}
                </div>

                {/* Fullscreen dark cinema vignette for HUD legibility */}
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,transparent_42%,rgba(0,0,0,0.72)_100%)]" />

                {/* Fullscreen white + paparazzi bulb flashes */}
                <div
                  key={`inner-flash-${shotIndex}`}
                  className="wrapped-paparazzi-flash absolute inset-0 bg-white/65"
                />
                <div
                  key={`flare-${shotIndex}`}
                  className="wrapped-paparazzi-flash absolute inset-0"
                  style={{ background: activeShot.flareStyle }}
                />

                {/* Fullscreen cinema letterbox bars */}
                <div className="absolute top-0 inset-x-0 h-8 sm:h-11 bg-black/85 border-b border-white/15" />
                <div className="absolute bottom-0 inset-x-0 h-8 sm:h-11 bg-black/85 border-t border-white/15" />

                {/* Fullscreen Viewfinder Corner Brackets */}
                <div className="absolute top-12 sm:top-14 left-4 sm:left-8 w-7 h-7 border-t-2 border-l-2 border-white/85" />
                <div className="absolute top-12 sm:top-14 right-4 sm:right-8 w-7 h-7 border-t-2 border-r-2 border-white/85" />
                <div className="absolute bottom-12 sm:bottom-14 left-4 sm:left-8 w-7 h-7 border-b-2 border-l-2 border-white/85" />
                <div className="absolute bottom-12 sm:bottom-14 right-4 sm:right-8 w-7 h-7 border-b-2 border-r-2 border-white/85" />

                {/* Moving AF Focus Square across fullscreen portrait */}
                <div
                  className={`absolute w-16 h-16 sm:w-20 sm:h-20 border-2 border-[#D9FF00]/90 flex items-center justify-center transition-all duration-150 ${activeShot.focusClass}`}
                >
                  <span className="w-2.5 h-2.5 border border-[#D9FF00]" />
                </div>

                {/* Fullscreen Top HUD */}
                <div className="absolute top-14 sm:top-16 inset-x-6 sm:inset-x-10 flex items-center justify-between text-xs font-mono font-bold tracking-wider text-white drop-shadow">
                  <span className="flex items-center gap-2 bg-black/50 px-2 py-0.5 rounded-sm">
                    <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                    REC
                  </span>
                  <span className="text-[#D9FF00] bg-black/50 px-2 py-0.5 rounded-sm">{activeShot.camLabel}</span>
                </div>

                {/* Fullscreen Bottom HUD */}
                <div className="absolute bottom-14 sm:bottom-16 inset-x-6 sm:inset-x-10 flex items-center justify-between text-xs font-mono text-zinc-100 drop-shadow">
                  <span className="bg-black/50 px-2 py-0.5 rounded-sm">{activeShot.telemetry}</span>
                  <span className="text-white font-bold bg-black/50 px-2 py-0.5 rounded-sm">
                    0{shotIndex + 1} / 03
                  </span>
                </div>
              </div>
            )}

            {/* Phase 3: Fullscreen Final Camera Flash */}
            {phase === 'flash' && (
              <div
                key="artist-final-camera-flash"
                className="wrapped-flash-burst absolute inset-0"
                style={{
                  background:
                    'radial-gradient(circle at 50% 48%, rgba(255,255,255,0.98) 0%, rgba(217,255,0,0.68) 46%, rgba(7,7,9,0) 90%)',
                }}
              />
            )}
          </div>,
          document.body
        )
      : null;

  return (
    <div className="relative flex flex-col justify-center h-full w-full max-w-4xl mx-auto">
      {fullscreenCinemaPortal}

      {/* Phase 4: Normal Screen 10 Artist Card */}
      <div
        className={
          isCinemaPreReveal
            ? 'opacity-0 pointer-events-none'
            : 'opacity-100 transition-opacity duration-300'
        }
      >
        <ScreenKicker num="11" label={isEn ? 'ARTIST OF SEASON #1' : 'АРТИСТ СЕЗОНА #1'} accent="lime" />
        <h2
          className={`wrapped-block font-display font-black uppercase leading-tight mb-4 ${CHROME_TEXT_CLASS}`}
          style={{ ...stagger(140), fontSize: 'clamp(1.25rem, 3.4vw, 2rem)' }}
        >
          {isEn ? 'But one voice played more than anyone...' : 'Но один голос звучал чаще всех...'}
        </h2>

        {!art1 ? (
          <EmptyWrappedNotice message={isEn ? 'Top artist has not been determined yet.' : 'Топ-артист ещё не определён.'} />
        ) : (
          <div
            className="wrapped-block bg-[#0B0C11]/92 border border-white/14 rounded-lg p-5 sm:p-7 flex flex-col sm:flex-row items-center gap-6 sm:gap-8 shadow-[6px_6px_0_#2563EB]"
            style={stagger(240)}
          >
            <FramedArt
              src={art1.avatar}
              alt={art1.name}
              sizeClass="w-32 h-32 sm:w-44 sm:h-44"
              offsetColor="lime"
              withStar
              delayMs={340}
              fallbackText={art1.name.slice(0, 2).toUpperCase()}
            />

            <div className="min-w-0 flex-1 text-center sm:text-left">
              <div
                className="wrapped-block flex items-center justify-center sm:justify-start gap-2.5 mb-2"
                style={stagger(440)}
              >
                <SkewedTag variant="cobalt">{isEn ? 'YOUR #1 ARTIST' : 'ВАШ #1 АРТИСТ'}</SkewedTag>
                {art1.isVerified && <CheckCircle size={15} className="text-[#1ED760]" />}
              </div>
              <h3
                className={`wrapped-block font-display font-black uppercase leading-tight break-words ${CHROME_TEXT_CLASS}`}
                style={{ ...stagger(580), fontSize: 'clamp(1.6rem, 4.4vw, 2.75rem)' }}
              >
                {art1.name}
              </h3>

              <div className="mt-4 grid grid-cols-3 gap-3 pt-3 border-t border-white/12 tabular-nums">
                <div className="wrapped-block" style={stagger(720)}>
                  <div className="text-[10px] uppercase text-zinc-400">{isEn ? 'Plays' : 'Включений'}</div>
                  <div className="font-display text-xl sm:text-2xl font-black text-white">{animatedTopArtistListens}</div>
                </div>
                <div className="wrapped-block" style={stagger(860)}>
                  <div className="text-[10px] uppercase text-zinc-400">{isEn ? 'Minutes' : 'Минут'}</div>
                  <div className="font-display text-xl sm:text-2xl font-black text-[#1ED760]">{art1.minutes}</div>
                </div>
                <div className="wrapped-block" style={stagger(1000)}>
                  <div className="text-[10px] uppercase text-zinc-400">{isEn ? 'Share' : 'Доля'}</div>
                  <div className="font-display text-xl sm:text-2xl font-black text-[#D9FF00]">{art1.sharePercent}%</div>
                </div>
              </div>

              {art1.topTrackTitle && (
                <div
                  className="wrapped-block mt-3.5 inline-flex items-center gap-2.5 bg-[#070709] border border-white/12 px-3 py-1.5 rounded-md"
                  style={stagger(1160)}
                >
                  {art1.topTrackCover && (
                    <img
                      src={art1.topTrackCover}
                      alt={art1.topTrackTitle}
                      referrerPolicy="no-referrer"
                      className="w-6 h-6 rounded-sm object-cover"
                    />
                  )}
                  <span className="text-xs text-zinc-300">
                    {isEn ? 'Top track:' : 'Главный трек:'}{' '}
                    <span className="text-white font-semibold">{isEn ? `"${art1.topTrackTitle}"` : `«${art1.topTrackTitle}»`}</span>
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
