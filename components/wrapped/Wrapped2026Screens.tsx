import React, { useEffect, useState } from 'react';
import {
  Playlist,
  Wrapped2026Summary,
} from '../../types';
import {
  Check,
  CheckCircle,
  ChevronUp,
  Disc,
  Download,
  Heart,
  ListMusic,
  Play,
  Share2,
  Sparkles,
} from '../Icons.tsx';
import { WrappedPlaylistCover } from './WrappedPlaylistCover.tsx';
import { generateWrappedShareCardBlob, WrappedCardTheme } from '../../utils/wrappedShareCard.ts';
import {
  AlbumFlashlightScreen,
  ArtistsCloudScreen,
  AuraMorphScreen,
  FirstPlayEyeScreen,
  GiftTrackRevealScreen,
  SoundStatusRevealScreen,
  TopArtistPaparazziScreen,
} from './WrappedSpecialScreens.tsx';
import {
  CollabYearScreen,
  CommunityCompareScreen,
  DurationDistanceScreen,
  ExplicitIndexScreen,
  LyricYearScreen,
} from './WrappedExtraScreens.tsx';

export const WRAPPED_TOTAL_SCREENS = 28;

interface WrappedScreenRendererProps {
  screenIndex: number; // 0..27
  isActiveSlide?: boolean;
  summary: Wrapped2026Summary;
  top50Playlist: Playlist | undefined;
  isSavingPlaylist: boolean;
  onStartRewind: () => void;
  onNext: () => void;
  onSaveTop50Playlist: () => Promise<void>;
  onOpenTop50Playlist: () => void;
  onCompleteAndOpenGallery: () => Promise<void>;
  onOpenGalleryDirectly: () => void;
}

const useCountUp = (target: number, active: boolean, durationMs = 1750, delayMs = 1200): number => {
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

const formatDateRu = (dateKeyOrTs: string | number): string => {
  const d =
    typeof dateKeyOrTs === 'number'
      ? new Date(dateKeyOrTs)
      : (() => {
          const [y, m, day] = dateKeyOrTs.split('-').map(Number);
          return new Date(y, (m || 1) - 1, day || 1);
        })();
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
};

const formatTimeRu = (ts: number): string => {
  return new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
};

/* --- Banner-Matched Editorial Primitives --- */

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
}) => {
  return (
    <div className="wrapped-block flex items-center gap-3 mb-2 sm:mb-3 shrink-0" style={stagger(90)}>
      <SkewedTag variant={accent}>
        {num} / {WRAPPED_TOTAL_SCREENS}
      </SkewedTag>
      <span className="font-sans text-[10px] sm:text-xs font-bold uppercase tracking-[0.18em] text-zinc-300 truncate">
        {label}
      </span>
      <span className="hidden sm:block h-px flex-1 bg-white/15" />
    </div>
  );
};

const FramedArt: React.FC<{
  src?: string;
  alt: string;
  sizeClass?: string;
  offsetColor?: 'lime' | 'cobalt' | 'emerald';
  withStar?: boolean;
  delayMs?: number;
  roundedClass?: string;
  fallbackText?: string;
}> = ({
  src,
  alt,
  sizeClass = 'w-32 h-32 sm:w-44 sm:h-44',
  offsetColor = 'lime',
  withStar = true,
  delayMs = 1320,
  roundedClass = 'rounded-lg',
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
        className={`absolute inset-0 translate-x-2 translate-y-2 sm:translate-x-2.5 sm:translate-y-2.5 ${roundedClass} ${plateColor}`}
      />
      <div
        className={`relative w-full h-full ${roundedClass} p-[2px] bg-gradient-to-tr from-[#2563EB] via-white to-[#D9FF00] shadow-[0_18px_42px_rgba(0,0,0,0.85)]`}
      >
        {src ? (
          <img
            src={src}
            alt={alt}
            referrerPolicy="no-referrer"
            className={`w-full h-full ${roundedClass} object-cover bg-[#0B0C11]`}
          />
        ) : (
          <div className={`w-full h-full ${roundedClass} bg-[#0B0C11] flex items-center justify-center text-zinc-400`}>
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

const EmptyWrappedNotice: React.FC<{ message: string }> = ({ message }) => (
  <div
    className="wrapped-block mt-4 border-l-2 border-[#D9FF00] bg-[#0B0C11]/90 border-y border-r border-white/10 px-4 py-4 sm:px-5 sm:py-5 text-xs sm:text-sm text-zinc-300 max-w-md"
    style={stagger(950)}
  >
    {message}
  </div>
);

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

export const Wrapped2026ScreenView: React.FC<WrappedScreenRendererProps> = ({
  screenIndex,
  isActiveSlide = true,
  summary,
  top50Playlist,
  isSavingPlaylist,
  onStartRewind,
  onNext,
  onSaveTop50Playlist,
  onOpenTop50Playlist,
  onCompleteAndOpenGallery,
  onOpenGalleryDirectly,
}) => {
  const [cardTheme, setCardTheme] = useState<WrappedCardTheme>('acid-chrome');
  const [isExportingCard, setIsExportingCard] = useState(false);
  const [cardExportFeedback, setCardExportFeedback] = useState<string | null>(null);

  const animatedMinutes = useCountUp(summary.totalMinutes, screenIndex === 1, 1850, 1200);
  const animatedListens = useCountUp(summary.totalListens, screenIndex === 1, 1500, 1950);
  const animatedPeakMonthListens = useCountUp(summary.peakMonth?.listens || 0, screenIndex === 3, 1550, 1250);
  const animatedStreak = useCountUp(summary.longestStreakDays, screenIndex === 4, 1550, 1150);
  const animatedArtistsCount = useCountUp(summary.uniqueArtistsCount, screenIndex === 9, 1650, 1150);
  const animatedPeakDayCount = useCountUp(summary.obsession.peakTrackDay?.count || 0, screenIndex === 21, 1500, 1950);

  const handleDownloadHighlightCard = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isExportingCard) return;
    setIsExportingCard(true);
    setCardExportFeedback(null);
    try {
      const blob = await generateWrappedShareCardBlob(summary, cardTheme);
      if (!blob) {
        setCardExportFeedback('Не удалось сформировать изображение');
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `huevify-wrapped-2026-${summary.displayName.replace(/\s+/g, '_').toLowerCase()}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      setCardExportFeedback('Карточка сохранена в PNG');
    } catch {
      setCardExportFeedback('Ошибка экспорта карточки');
    } finally {
      setIsExportingCard(false);
    }
  };

  const handleNativeShareCard = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsExportingCard(true);
    setCardExportFeedback(null);
    try {
      const blob = await generateWrappedShareCardBlob(summary, cardTheme);
      const shareText = `Мой Huevify Wrapped 2026: ${summary.totalMinutes} мин., #1 артист — ${summary.topArtists[0]?.name || '—'}, #1 трек — ${summary.topTracks[0]?.title || '—'}`;
      if (blob && typeof navigator !== 'undefined' && (navigator as any).canShare) {
        const file = new File([blob], 'huevify-wrapped-2026.png', { type: 'image/png' });
        if ((navigator as any).canShare({ files: [file] })) {
          await navigator.share({
            title: 'Huevify Wrapped 2026',
            text: shareText,
            files: [file],
          });
          setCardExportFeedback('Отправлено');
          return;
        }
      }
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({
          title: 'Huevify Wrapped 2026',
          text: shareText,
          url: window.location.href,
        });
        setCardExportFeedback('Ссылка отправлена');
        return;
      }
      await navigator.clipboard?.writeText(shareText);
      setCardExportFeedback('Итоги скопированы в буфер обмена');
    } catch {
      // cancelled
    } finally {
      setIsExportingCard(false);
    }
  };

  const stopEvt = (e: React.MouseEvent | React.TouchEvent) => {
    e.stopPropagation();
  };

  const top3CoverItems = summary.topTracks.slice(0, 3).map(t => ({ url: t.cover, title: t.title }));

  // --- 01: INTRO (Directly styled after WrappedPromoBanner) ---
  if (screenIndex === 0) {
    return (
      <div className="relative flex flex-col justify-between h-full w-full max-w-4xl mx-auto py-1 sm:py-3">
        {/* Top Banner Hairline Index */}
        <div
          className="wrapped-block flex items-center justify-between gap-3 border-b border-white/10 pb-2.5 shrink-0"
          style={stagger(120)}
        >
          <div className="flex items-center gap-2 text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-300">
            <span className="text-[#D9FF00] font-sans font-extrabold">01</span>
            <span className="text-zinc-500">·</span>
            <span>HUEVIFY EDITION</span>
            <span className="hidden sm:inline text-zinc-500">·</span>
            <span className="hidden sm:inline text-zinc-400">10 СЕН — 14 ДЕК</span>
          </div>

          <div className="flex items-baseline gap-1.5">
            <span className="font-sans font-medium text-xs text-zinc-300">выпуск</span>
            <span className="font-display text-lg sm:text-xl font-black tracking-tight text-[#D9FF00]">2026</span>
          </div>
        </div>

        {/* Centerpiece Editorial Lockup directly over the 3D Chrome stage */}
        <div className="my-auto flex flex-col items-start max-w-2xl py-2">
          {/* Listener & #1 Track Strip */}
          <div
            className="wrapped-block flex flex-wrap items-center gap-3 sm:gap-4 mb-4 sm:mb-5"
            style={stagger(520)}
          >
            <div className="flex items-center gap-2.5 bg-[#0B0C11]/85 border border-white/15 px-3 py-1.5 rounded-md">
              {summary.avatar && (
                <img
                  src={summary.avatar}
                  alt={summary.displayName}
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 sm:w-8 sm:h-8 rounded-sm object-cover"
                />
              )}
              <div>
                <div className="text-[9px] uppercase tracking-[0.18em] text-[#D9FF00] font-bold">ПЕРСОНАЛЬНЫЙ ВЫПУСК</div>
                <div className="text-xs sm:text-sm font-bold text-white leading-tight">{summary.displayName}</div>
              </div>
            </div>
          </div>

          <div className="wrapped-block mb-2 sm:mb-2.5" style={stagger(960)}>
            <SkewedTag variant="cobalt">ИТОГИ ГОДА · 2026</SkewedTag>
          </div>

          <h1
            className="wrapped-block font-display font-black uppercase tracking-[-0.04em] leading-[0.9] text-white"
            style={{ ...stagger(1340), fontSize: 'clamp(2rem, 6vw, 4.1rem)' }}
          >
            <span className="block">HUEVIFY</span>
            <span className="inline-flex flex-wrap items-baseline gap-x-3">
              <span className={CHROME_TEXT_CLASS}>WRAPPED</span>
              <span className="font-display font-black lowercase text-[#1ED760] tracking-tight text-[0.72em]">
                &amp; mix
              </span>
            </span>
          </h1>

          <p
            className="wrapped-block mt-3 sm:mt-4 text-xs sm:text-sm text-zinc-200 max-w-xl leading-relaxed"
            style={stagger(1780)}
          >
            {summary.hasAnyData
              ? '28 экранов вашей музыкальной истории с 10 сентября по 14 декабря 2026: первые прослушивания, звуковой статус и личный плейлист.'
              : 'За период 10 сентября — 14 декабря 2026 прослушиваний пока немного — включайте музыку в Huevify, и статистика обновится.'}
          </p>

          <div className="wrapped-block mt-5 sm:mt-6 flex flex-wrap items-center gap-3.5" style={stagger(2200)} onClick={stopEvt}>
            <button
              type="button"
              onClick={onStartRewind}
              className="min-h-[44px] -rotate-2 hover:rotate-0 px-5 sm:px-6 py-2.5 bg-[#D9FF00] text-[#070709] shadow-[5px_5px_0_#2563EB] hover:shadow-[6px_6px_0_#2563EB] active:scale-[0.98] font-sans text-xs sm:text-sm font-black uppercase tracking-tight transition-all flex items-center gap-2"
            >
              <Play size={15} fill="#070709" />
              ОТКРЫТЬ ИТОГИ
            </button>

            <span className="hidden sm:inline-block font-sans font-medium text-sm text-zinc-200 border-b border-white/25 pb-0.5">
              твой год в звуке
            </span>

            {summary.completedAt && (
              <button
                type="button"
                onClick={onOpenGalleryDirectly}
                className="min-h-[44px] px-4 py-2.5 rounded-md bg-[#0B0C11]/90 border border-white/15 hover:border-[#D9FF00] text-white font-semibold text-xs sm:text-sm transition-all"
              >
                Галерея итогов
              </button>
            )}
          </div>
        </div>

        <div
          className="wrapped-block flex items-center justify-between pt-2 border-t border-white/10 text-[11px] text-zinc-400 shrink-0"
          style={stagger(2650)}
        >
          <span className="flex items-center gap-1.5 wrapped-float-hint text-zinc-200 font-medium">
            <ChevronUp size={15} className="text-[#D9FF00]" />
            Свайп вверх или колёсико мыши для перехода
          </span>
          <span className="tabular-nums font-sans font-semibold text-zinc-300">01 / {WRAPPED_TOTAL_SCREENS}</span>
        </div>
      </div>
    );
  }

  // --- 02: LISTENING OVERVIEW ---
  if (screenIndex === 1) {
    const avgPerActiveDay =
      summary.activeDaysCount > 0 ? Math.round(summary.totalMinutes / summary.activeDaysCount) : 0;
    return (
      <div className="flex flex-col justify-center h-full w-full max-w-4xl mx-auto">
        <ScreenKicker num="02" label="ОБЗОР СЕЗОНА (10 СЕН — 14 ДЕК)" accent="lime" />
        <h2
          className={`wrapped-block font-display font-black uppercase leading-tight ${CHROME_TEXT_CLASS}`}
          style={{ ...stagger(440), fontSize: 'clamp(1.35rem, 3.8vw, 2.4rem)' }}
        >
          Столько музыки звучало с вами
        </h2>

        {!summary.hasAnyData ? (
          <EmptyWrappedNotice message="За период 10 сентября — 14 декабря 2026 пока не зафиксировано ни одного прослушивания." />
        ) : (
          <div className="mt-5 space-y-4">
            {/* Open Banner-style Monumental Number Spread */}
            <div
              className="wrapped-block relative bg-[#0B0C11]/90 border border-white/12 rounded-lg p-5 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-5 shadow-[0_24px_60px_rgba(0,0,0,0.65)]"
              style={stagger(1020)}
            >
              <BannerStarburst className="hidden sm:block absolute -right-3 -top-3 w-7 h-7 text-[#D9FF00]" />
              <div>
                <div className="wrapped-block mb-2" style={stagger(1140)}>
                  <SkewedTag variant="cobalt">ОЦЕНОЧНОЕ ВРЕМЯ С ЛАУНЧА</SkewedTag>
                </div>
                <div
                  className={`font-display font-black tabular-nums tracking-[-0.04em] leading-none ${CHROME_TEXT_CLASS}`}
                  style={{ fontSize: 'clamp(2.6rem, 7.5vw, 4.6rem)' }}
                >
                  {animatedMinutes.toLocaleString('ru-RU')}
                  <span className="ml-2.5 text-xl sm:text-2xl font-display font-black lowercase text-[#1ED760]">
                    мин.
                  </span>
                </div>
                <p className="wrapped-block mt-2.5 text-xs sm:text-sm text-zinc-300 tabular-nums" style={stagger(1580)}>
                  Это около <span className="text-white font-bold">{summary.totalHours} ч.</span> чистого звучания за сезон 2026.
                </p>
              </div>
              <CoverFan covers={top3CoverItems} baseDelay={1350} stepMs={230} className="shrink-0 self-start sm:self-center" />
            </div>

            {/* Sharp Hairline 4-Column Editorial Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 border border-white/10 rounded-lg bg-[#0B0C11]/85 divide-y sm:divide-y-0 sm:divide-x divide-white/10 overflow-hidden">
              <div className="wrapped-block p-3.5 sm:p-4" style={stagger(1900)}>
                <div className="text-[10px] uppercase tracking-[0.14em] text-zinc-400 font-semibold">Прослушиваний</div>
                <div className="mt-1 font-display text-xl sm:text-2xl font-black text-white tabular-nums">
                  {animatedListens.toLocaleString('ru-RU')}
                </div>
              </div>
              <div className="wrapped-block p-3.5 sm:p-4 border-l border-white/10 sm:border-l-0" style={stagger(2220)}>
                <div className="text-[10px] uppercase tracking-[0.14em] text-zinc-400 font-semibold">Разных треков</div>
                <div className="mt-1 font-display text-xl sm:text-2xl font-black text-[#D9FF00] tabular-nums">
                  {summary.uniqueTracksCount.toLocaleString('ru-RU')}
                </div>
              </div>
              <div className="wrapped-block p-3.5 sm:p-4" style={stagger(2540)}>
                <div className="text-[10px] uppercase tracking-[0.14em] text-zinc-400 font-semibold">Активных дней</div>
                <div className="mt-1 font-display text-xl sm:text-2xl font-black text-[#1ED760] tabular-nums">
                  {summary.activeDaysCount}
                </div>
              </div>
              <div className="wrapped-block p-3.5 sm:p-4 border-l border-white/10 sm:border-l-0" style={stagger(2860)}>
                <div className="text-[10px] uppercase tracking-[0.14em] text-zinc-400 font-semibold">В активный день</div>
                <div className="mt-1 font-display text-xl sm:text-2xl font-black text-white tabular-nums">
                  ~{avgPerActiveDay} м.
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // --- 03: FIRST PLAY OF 2026 (Waking Eye Opening Under Blur) ---
  if (screenIndex === 2) {
    return <FirstPlayEyeScreen summary={summary} isActiveSlide={isActiveSlide} />;
  }

  // --- 04: PEAK MONTH & PEAK DAY (Launch Season: Sep - Dec 2026) ---
  if (screenIndex === 3) {
    const seasonMonths = summary.monthlyBreakdown.slice(8, 12);
    const maxMonthListens = Math.max(1, ...seasonMonths.map(m => m.listens));
    const peakCoverTrack = summary.topTracks[0];
    return (
      <div className="flex flex-col justify-center h-full w-full max-w-4xl mx-auto">
        <ScreenKicker num="04" label="ПИК СЕЗОНА" accent="lime" />
        <h2
          className={`wrapped-block font-display font-black uppercase leading-tight ${CHROME_TEXT_CLASS}`}
          style={{ ...stagger(440), fontSize: 'clamp(1.35rem, 3.8vw, 2.35rem)' }}
        >
          Месяц максимальной громкости
        </h2>

        {!summary.peakMonth ? (
          <EmptyWrappedNotice message="Недостаточно данных по месяцам с 10 сентября по 14 декабря." />
        ) : (
          <div className="mt-4 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div
                className="wrapped-block bg-[#0B0C11]/90 border border-[#D9FF00]/45 rounded-lg p-4 sm:p-5 flex items-center justify-between gap-3 shadow-[4px_4px_0_#2563EB]"
                style={stagger(1020)}
              >
                <div className="min-w-0">
                  <SkewedTag variant="lime">ГЛАВНЫЙ МЕСЯЦ</SkewedTag>
                  <div
                    className={`wrapped-block mt-2 font-display text-2xl sm:text-3xl font-black uppercase ${CHROME_TEXT_CLASS}`}
                    style={stagger(1250)}
                  >
                    {summary.peakMonth.labelRu}
                  </div>
                  <div className="mt-1 text-xs sm:text-sm text-zinc-300 tabular-nums">
                    <span className="text-white font-bold">{animatedPeakMonthListens}</span> просл. · {summary.peakMonth.minutes} мин.
                  </div>
                </div>
                {peakCoverTrack?.cover && (
                  <img
                    src={peakCoverTrack.cover}
                    alt={peakCoverTrack.title}
                    referrerPolicy="no-referrer"
                    className="wrapped-cover-pop w-14 h-14 rounded-md object-cover shrink-0 border border-white/20"
                    style={stagger(1420)}
                  />
                )}
              </div>

              {summary.peakDay && (
                <div
                  className="wrapped-block bg-[#0B0C11]/90 border border-white/12 rounded-lg p-4 sm:p-5"
                  style={stagger(1650)}
                >
                  <SkewedTag variant="emerald">РЕКОРДНЫЙ ДЕНЬ</SkewedTag>
                  <div className="mt-2 font-display text-lg sm:text-2xl font-black text-white">
                    {formatDateRu(summary.peakDay.dateKey)}
                  </div>
                  <div className="mt-1 text-xs sm:text-sm text-zinc-300 tabular-nums">
                    <span className="text-[#1ED760] font-bold">{summary.peakDay.listens}</span> прослушиваний (~{summary.peakDay.minutes} мин.)
                  </div>
                </div>
              )}
            </div>

            {/* 4-Month Launch Timeline */}
            <div
              className="wrapped-block bg-[#0B0C11]/90 border border-white/10 rounded-lg p-4 sm:p-5"
              style={stagger(2150)}
            >
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-400 mb-3">
                <span>АКТИВНОСТЬ ПО МЕСЯЦАМ</span>
                <span className="text-[#D9FF00]">СЕН — ДЕК 2026</span>
              </div>
              <div className="grid grid-cols-4 gap-3 sm:gap-5 items-end h-28 sm:h-36 border-b border-white/15 pb-2">
                {seasonMonths.map((m, idx) => {
                  const pct = Math.max(m.listens > 0 ? 12 : 4, Math.round((m.listens / maxMonthListens) * 100));
                  const isPeak = summary.peakMonth?.monthIndex === m.monthIndex;
                  return (
                    <div key={m.monthIndex} className="flex flex-col items-center justify-end h-full gap-1.5">
                      <span
                        className={`wrapped-block text-xs font-extrabold tabular-nums ${isPeak ? 'text-[#D9FF00]' : 'text-zinc-300'}`}
                        style={stagger(2500 + idx * 240)}
                      >
                        {m.listens}
                      </span>
                      <div
                        className={`wrapped-col-grow w-full max-w-[68px] rounded-t-sm ${
                          isPeak
                            ? 'bg-[#D9FF00] shadow-[4px_0_0_#2563EB]'
                            : m.listens > 0
                            ? 'bg-[#2563EB]'
                            : 'bg-white/10'
                        }`}
                        style={{ ...stagger(2380 + idx * 240), height: `${pct}%` }}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="grid grid-cols-4 gap-3 sm:gap-5 pt-2 text-center">
                {seasonMonths.map(m => {
                  const isPeak = summary.peakMonth?.monthIndex === m.monthIndex;
                  return (
                    <span
                      key={m.monthIndex}
                      className={`text-[11px] font-extrabold uppercase tracking-wider ${
                        isPeak ? 'text-[#D9FF00]' : 'text-zinc-400'
                      }`}
                    >
                      {m.shortRu}
                    </span>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // --- 05: RHYTHM & STREAKS ---
  if (screenIndex === 4) {
    const todTotal = Math.max(
      1,
      summary.timeOfDay.morning + summary.timeOfDay.afternoon + summary.timeOfDay.evening + summary.timeOfDay.night
    );
    const todItems = [
      { key: 'morning', label: 'Утро · 06–12', count: summary.timeOfDay.morning, color: 'bg-[#D9FF00]' },
      { key: 'afternoon', label: 'День · 12–18', count: summary.timeOfDay.afternoon, color: 'bg-[#1ED760]' },
      { key: 'evening', label: 'Вечер · 18–00', count: summary.timeOfDay.evening, color: 'bg-[#2563EB]' },
      { key: 'night', label: 'Ночь · 00–06', count: summary.timeOfDay.night, color: 'bg-zinc-200' },
    ];
    const domLabelMap: Record<string, string> = {
      morning: 'Утренний старт',
      afternoon: 'Дневной фокус',
      evening: 'Вечерний прайм-тайм',
      night: 'Полуночный режим',
    };
    const totalWeek = Math.max(1, summary.weekdayVsWeekend.weekday + summary.weekdayVsWeekend.weekend);
    const weekendPct = Math.round((summary.weekdayVsWeekend.weekend / totalWeek) * 100);
    const rhythmCoverTrack = summary.topTracks[1] || summary.topTracks[0];

    return (
      <div className="flex flex-col justify-center h-full w-full max-w-4xl mx-auto">
        <ScreenKicker num="05" label="РИТМ И СЕРИИ" accent="emerald" />
        <h2
          className={`wrapped-block font-display font-black uppercase leading-tight ${CHROME_TEXT_CLASS}`}
          style={{ ...stagger(440), fontSize: 'clamp(1.35rem, 3.8vw, 2.35rem)' }}
        >
          Ваш музыкальный пульс
        </h2>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="wrapped-block bg-[#0B0C11]/90 border border-white/12 rounded-lg p-4 sm:p-5" style={stagger(980)}>
            <SkewedTag variant="lime">ЛУЧШАЯ СЕРИЯ ДНЕЙ</SkewedTag>
            <div className="mt-2 font-display text-3xl sm:text-4xl font-black text-white tabular-nums">
              {animatedStreak}{' '}
              <span className="text-base sm:text-lg font-sans font-bold text-[#D9FF00]">дн. подряд</span>
            </div>
            {summary.longestStreakStartKey && summary.longestStreakEndKey && (
              <p className="mt-1.5 text-[11px] text-zinc-400 tabular-nums">
                {formatDateRu(summary.longestStreakStartKey)} — {formatDateRu(summary.longestStreakEndKey)}
              </p>
            )}
          </div>

          <div
            className="wrapped-block bg-[#0B0C11]/90 border border-white/12 rounded-lg p-4 sm:p-5 flex items-center justify-between gap-3"
            style={stagger(1520)}
          >
            <div className="min-w-0">
              <SkewedTag variant="emerald">ГЛАВНОЕ ВРЕМЯ СУТОК</SkewedTag>
              <div className="mt-2 font-display text-lg sm:text-xl font-black text-white">
                {domLabelMap[summary.timeOfDay.dominantBucket]}
              </div>
              <p className="mt-1 text-xs text-zinc-300 tabular-nums">
                Будни: <span className="text-white font-bold">{100 - weekendPct}%</span> · Выходные:{' '}
                <span className="text-[#D9FF00] font-bold">{weekendPct}%</span>
              </p>
            </div>
            {rhythmCoverTrack?.cover && (
              <img
                src={rhythmCoverTrack.cover}
                alt={rhythmCoverTrack.title}
                referrerPolicy="no-referrer"
                className="wrapped-cover-pop w-14 h-14 rounded-md object-cover shrink-0 border border-white/20"
                style={stagger(1820)}
              />
            )}
          </div>
        </div>

        <div className="wrapped-block mt-3.5 bg-[#0B0C11]/90 border border-white/10 rounded-lg p-4 sm:p-5 space-y-2.5" style={stagger(2080)}>
          {todItems.map((item, idx) => {
            const pct = Math.round((item.count / todTotal) * 100);
            return (
              <div key={item.key} className="wrapped-block space-y-1.5" style={stagger(2240 + idx * 240)}>
                <div className="flex justify-between text-[11px] sm:text-xs font-semibold">
                  <span className="text-zinc-200">{item.label}</span>
                  <span className="text-zinc-300 tabular-nums">
                    {item.count} <span className="text-zinc-500">({pct}%)</span>
                  </span>
                </div>
                <div className="h-2 bg-white/10 overflow-hidden">
                  <div
                    className={`wrapped-bar-grow h-full ${item.color}`}
                    style={{ ...stagger(2380 + idx * 240), width: `${Math.max(item.count > 0 ? 2 : 0, pct)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // --- 06: TOP GENRE #1 ---
  if (screenIndex === 5) {
    const g1 = summary.topGenres[0];
    return (
      <div className="flex flex-col justify-center h-full w-full max-w-4xl mx-auto">
        <ScreenKicker num="06" label="ГЛАВНЫЙ ЖАНР #1" accent="cobalt" />
        <h2
          className={`wrapped-block font-display font-black uppercase leading-tight ${CHROME_TEXT_CLASS}`}
          style={{ ...stagger(440), fontSize: 'clamp(1.25rem, 3.4vw, 2.05rem)' }}
        >
          Звук, который задал тон сезону...
        </h2>

        {!g1 ? (
          <EmptyWrappedNotice message="Жанры прослушанных треков пока не собраны." />
        ) : (
          <div
            className="wrapped-block relative mt-5 bg-[#0B0C11]/92 border border-white/14 rounded-lg p-5 sm:p-8 shadow-[6px_6px_0_#2563EB]"
            style={stagger(1080)}
          >
            <BannerStarburst className="hidden sm:block absolute right-6 top-6 w-8 h-8 text-[#D9FF00]" />
            <div className="flex items-start justify-between gap-4 mb-5">
              <div className="wrapped-block -rotate-2 inline-block bg-[#D9FF00] px-3.5 py-1 shadow-[4px_4px_0_#2563EB]" style={stagger(1300)}>
                <span className="font-sans text-xs font-black uppercase tracking-tight text-[#070709]">#1 В 2026</span>
              </div>
              <CoverFan covers={top3CoverItems} baseDelay={1380} stepMs={220} className="sm:mr-10" />
            </div>

            <h3
              className={`wrapped-block font-display font-black uppercase leading-[0.94] tracking-[-0.04em] ${CHROME_TEXT_CLASS}`}
              style={{ ...stagger(1780), fontSize: 'clamp(2.1rem, 6.2vw, 3.8rem)' }}
            >
              {g1.labelRu}
            </h3>

            <div className="mt-6 grid grid-cols-3 gap-4 pt-4 border-t border-white/12 tabular-nums">
              <div className="wrapped-block" style={stagger(2240)}>
                <div className="text-[10px] sm:text-[11px] uppercase tracking-[0.14em] text-zinc-400">Доля</div>
                <div className="font-display text-2xl sm:text-3xl font-black text-[#D9FF00]">{g1.percentage}%</div>
              </div>
              <div className="wrapped-block" style={stagger(2500)}>
                <div className="text-[10px] sm:text-[11px] uppercase tracking-[0.14em] text-zinc-400">Включений</div>
                <div className="font-display text-2xl sm:text-3xl font-black text-white">{g1.listens}</div>
              </div>
              <div className="wrapped-block" style={stagger(2760)}>
                <div className="text-[10px] sm:text-[11px] uppercase tracking-[0.14em] text-zinc-400">Минут</div>
                <div className="font-display text-2xl sm:text-3xl font-black text-[#1ED760]">{g1.minutes}</div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // --- 07: GENRE MIX BREAKDOWN ---
  if (screenIndex === 6) {
    return (
      <div className="flex flex-col justify-center h-full w-full max-w-4xl mx-auto">
        <ScreenKicker num="07" label="ЖАНРОВЫЙ МИКС" accent="lime" />
        <div className="flex items-center justify-between gap-4 mb-1">
          <div>
            <h2
              className={`wrapped-block font-display font-black uppercase leading-tight ${CHROME_TEXT_CLASS}`}
              style={{ ...stagger(440), fontSize: 'clamp(1.35rem, 3.8vw, 2.3rem)' }}
            >
              Палитра ваших вкусов
            </h2>
            <p className="wrapped-block mt-1 text-xs sm:text-sm text-zinc-300" style={stagger(760)}>
              Жанров в ротации: <span className="text-[#D9FF00] font-extrabold tabular-nums">{summary.uniqueGenresCount}</span>
            </p>
          </div>
          <CoverFan covers={top3CoverItems} baseDelay={980} stepMs={220} className="hidden sm:flex" />
        </div>

        {summary.topGenres.length === 0 ? (
          <EmptyWrappedNotice message="Жанровый баланс появится после нескольких прослушанных треков." />
        ) : (
          <div className="mt-4 bg-[#0B0C11]/90 border border-white/12 rounded-lg divide-y divide-white/10">
            {summary.topGenres.map((g, i) => (
              <div
                key={g.key}
                className="wrapped-block p-3.5 sm:p-4"
                style={stagger(1120 + i * 320)}
              >
                <div className="flex items-baseline justify-between gap-3 mb-2">
                  <div className="flex items-baseline gap-2.5">
                    <span className={`font-display text-sm font-black tabular-nums ${i === 0 ? 'text-[#D9FF00]' : 'text-zinc-500'}`}>
                      0{i + 1}
                    </span>
                    <span className="font-sans text-sm sm:text-base font-bold text-white">{g.labelRu}</span>
                  </div>
                  <span className="text-xs sm:text-sm font-bold text-zinc-200 tabular-nums">
                    {g.percentage}% <span className="text-zinc-500">·</span> {g.minutes} м.
                  </span>
                </div>
                <div className="h-2 bg-white/10 overflow-hidden">
                  <div
                    className={`wrapped-bar-grow h-full ${
                      i === 0 ? 'bg-[#D9FF00]' : i === 1 ? 'bg-[#1ED760]' : i === 2 ? 'bg-[#2563EB]' : 'bg-white/60'
                    }`}
                    style={{ ...stagger(1300 + i * 320), width: `${Math.max(4, g.percentage)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // --- 08: EXPLICIT INDEX ---
  if (screenIndex === 7) {
    return <ExplicitIndexScreen summary={summary} isActiveSlide={isActiveSlide} />;
  }

  // --- 09: HUEVIFY SOUND STATUS (Spinning Emblem + Flash + Reveal) ---
  if (screenIndex === 8) {
    return <SoundStatusRevealScreen summary={summary} isActiveSlide={isActiveSlide} />;
  }

  // --- 10: ARTISTS EXPLORED & DISCOVERY (Floating Cloud of ALL Artists, Zero Spoilers) ---
  if (screenIndex === 9) {
    return <ArtistsCloudScreen summary={summary} animatedArtistsCount={animatedArtistsCount} />;
  }

  // --- 11: TOP ARTIST #1 REVEAL (Cinema Intro -> Paparazzi Shoot -> Flash -> Card) ---
  if (screenIndex === 10) {
    return <TopArtistPaparazziScreen summary={summary} isActiveSlide={isActiveSlide} />;
  }

  // --- 12: TOP 5 ARTISTS ---
  if (screenIndex === 11) {
    return (
      <div className="flex flex-col justify-center h-full w-full max-w-4xl mx-auto">
        <ScreenKicker num="12" label="ТОП-5 АРТИСТОВ" accent="cobalt" />
        <h2
          className={`wrapped-block font-display font-black uppercase mb-4 ${CHROME_TEXT_CLASS}`}
          style={{ ...stagger(440), fontSize: 'clamp(1.35rem, 3.8vw, 2.2rem)' }}
        >
          Пять главных имён
        </h2>
        {summary.topArtists.length === 0 ? (
          <EmptyWrappedNotice message="Список топ-артистов пока пуст." />
        ) : (
          <div className="bg-[#0B0C11]/90 border border-white/12 rounded-lg divide-y divide-white/10 overflow-hidden">
            {summary.topArtists.map((art, i) => (
              <div
                key={art.name}
                className={`wrapped-block flex items-center gap-3.5 px-3.5 py-2.5 sm:px-5 sm:py-3 ${
                  i === 0 ? 'bg-[#D9FF00]/[0.08] border-l-4 border-l-[#D9FF00]' : ''
                }`}
                style={stagger(960 + i * 320)}
              >
                <span className={`font-display text-sm sm:text-base font-black w-7 tabular-nums ${i === 0 ? 'text-[#D9FF00]' : 'text-zinc-500'}`}>
                  {String(i + 1).padStart(2, '0')}
                </span>
                <div className="w-10 h-10 rounded-md overflow-hidden bg-zinc-900 border border-white/10 shrink-0">
                  {art.avatar && <img src={art.avatar} alt={art.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-sans text-sm sm:text-base font-bold text-white truncate">{art.name}</span>
                    {art.isVerified && <CheckCircle size={13} className="text-[#1ED760] shrink-0" />}
                  </div>
                  <div className="text-[11px] text-zinc-400 tabular-nums">
                    {art.uniqueTracksListened} треков · {art.minutes} мин.
                  </div>
                </div>
                <div className="text-right tabular-nums shrink-0">
                  <div className="font-display text-sm sm:text-base font-black text-white">{art.listens}</div>
                  <div className="text-[10px] uppercase text-[#1ED760] font-bold">{art.sharePercent}%</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // --- 13: COLLABORATION OF THE YEAR ---
  if (screenIndex === 12) {
    return <CollabYearScreen summary={summary} isActiveSlide={isActiveSlide} />;
  }

  // --- 14: TOP TRACK #1 REVEAL (Interactive Holiday Gift Unwrap) ---
  if (screenIndex === 13) {
    return <GiftTrackRevealScreen summary={summary} isActiveSlide={isActiveSlide} />;
  }

  // --- 15: LYRIC OF THE YEAR ---
  if (screenIndex === 14) {
    return <LyricYearScreen summary={summary} isActiveSlide={isActiveSlide} />;
  }

  // --- 16: TOP 5 SONGS ---
  if (screenIndex === 15) {
    return (
      <div className="flex flex-col justify-center h-full w-full max-w-4xl mx-auto">
        <ScreenKicker num="16" label="ТОП-5 ТРЕКОВ" accent="emerald" />
        <h2
          className={`wrapped-block font-display font-black uppercase mb-4 ${CHROME_TEXT_CLASS}`}
          style={{ ...stagger(440), fontSize: 'clamp(1.35rem, 3.8vw, 2.2rem)' }}
        >
          Пятёрка на главном репите
        </h2>
        {summary.topTracks.length === 0 ? (
          <EmptyWrappedNotice message="Топ-5 треков пока пуст." />
        ) : (
          <div className="bg-[#0B0C11]/90 border border-white/12 rounded-lg divide-y divide-white/10 overflow-hidden">
            {summary.topTracks.slice(0, 5).map((trk, i) => (
              <div
                key={trk.trackId}
                className={`wrapped-block flex items-center gap-3.5 px-3.5 py-2.5 sm:px-5 sm:py-3 ${
                  i === 0 ? 'bg-[#D9FF00]/[0.08] border-l-4 border-l-[#D9FF00]' : ''
                }`}
                style={stagger(960 + i * 320)}
              >
                <span className={`font-display text-sm sm:text-base font-black w-7 tabular-nums ${i === 0 ? 'text-[#D9FF00]' : 'text-zinc-500'}`}>
                  {String(i + 1).padStart(2, '0')}
                </span>
                <div className="w-10 h-10 rounded-md overflow-hidden bg-zinc-900 border border-white/10 shrink-0">
                  {trk.cover && <img src={trk.cover} alt={trk.title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-xs sm:text-sm text-white truncate">{trk.title}</div>
                  <div className="text-[11px] text-zinc-400 truncate">{trk.artist}</div>
                </div>
                <div className="text-right tabular-nums shrink-0">
                  <div className="font-display text-sm sm:text-base font-black text-white">{trk.listens}×</div>
                  <div className="text-[10px] text-[#1ED760] font-bold">{trk.minutes} м.</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // --- 17: PERSONAL PLAYLIST — YOUR YEAR IN 50 TRACKS ---
  if (screenIndex === 16) {
    const count = summary.topTracks.length;
    const isSaved = Boolean(top50Playlist && top50Playlist.tracks.length > 0);
    return (
      <div className="flex flex-col justify-center h-full w-full max-w-4xl mx-auto">
        <ScreenKicker num="17" label="ПЕРСОНАЛЬНЫЙ ПЛЕЙЛИСТ" accent="lime" />
        <h2
          className={`wrapped-block font-display font-black uppercase leading-tight mb-4 ${CHROME_TEXT_CLASS}`}
          style={{ ...stagger(440), fontSize: 'clamp(1.25rem, 3.4vw, 2rem)' }}
        >
          Весь ваш саундтрек в одном месте
        </h2>
        <div
          className="wrapped-block bg-[#0B0C11]/92 border border-white/14 rounded-lg p-5 sm:p-7 shadow-[6px_6px_0_#2563EB]"
          style={stagger(980)}
        >
          <div className="flex flex-col sm:flex-row items-center gap-6 sm:gap-7">
            <div
              className="wrapped-cover-pop w-36 h-36 sm:w-44 sm:h-44 shrink-0 rounded-lg overflow-hidden border border-white/20 shadow-[0_20px_50px_rgba(0,0,0,0.8)] group"
              style={stagger(1320)}
            >
              <WrappedPlaylistCover
                size="lg"
                topCoverUrl={summary.topTracks[0]?.cover}
                topArtistName={summary.topArtists[0]?.name}
                trackCount={count || 50}
                className="w-full h-full"
              />
            </div>
            <div className="min-w-0 flex-1 text-center sm:text-left">
              <div className="wrapped-block mb-2 flex justify-center sm:justify-start" style={stagger(1620)}>
                <SkewedTag variant="emerald">ПОДБОРКА С ОСОБОЙ ОБЛОЖКОЙ</SkewedTag>
              </div>
              <h3
                className={`wrapped-block font-display font-black uppercase leading-tight ${CHROME_TEXT_CLASS}`}
                style={{ ...stagger(1900), fontSize: 'clamp(1.35rem, 3.6vw, 2.2rem)' }}
              >
                YOUR YEAR IN {count || 50} TRACKS
              </h3>
              <p className="wrapped-block mt-2 text-xs sm:text-sm text-zinc-300 leading-relaxed" style={stagger(2240)}>
                {count > 0
                  ? `Ваши ${count} главных композиций (${summary.top50SharePercent}% всех прослушиваний). Внутри плейлиста указано количество ваших прослушиваний каждого трека.`
                  : 'Пока недостаточно прослушанных треков для сборки персонального плейлиста.'}
              </p>

              {count > 0 && (
                <div className="wrapped-block mt-4 flex flex-wrap justify-center sm:justify-start gap-3" style={stagger(2620)} onClick={stopEvt}>
                  <button
                    type="button"
                    disabled={isSavingPlaylist}
                    onClick={() => onSaveTop50Playlist()}
                    className="min-h-[44px] -rotate-1 hover:rotate-0 px-5 py-2 bg-[#D9FF00] text-[#070709] shadow-[4px_4px_0_#2563EB] font-sans text-xs font-black uppercase tracking-tight transition-all flex items-center gap-2 disabled:opacity-60"
                  >
                    {isSaved ? <Check size={15} /> : <ListMusic size={15} />}
                    {isSavingPlaylist
                      ? 'Сохраняем...'
                      : isSaved
                      ? 'Обновить в медиатеке'
                      : 'Сохранить в медиатеку'}
                  </button>

                  {isSaved && (
                    <button
                      type="button"
                      onClick={onOpenTop50Playlist}
                      className="min-h-[44px] px-4 py-2 rounded-md bg-[#070709] border border-white/20 hover:border-[#1ED760] text-white font-semibold text-xs transition-all"
                    >
                      Открыть плейлист
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // --- 18: TOP 50 BREAKDOWN ---
  if (screenIndex === 17) {
    return (
      <div className="flex flex-col justify-center h-full w-full max-w-4xl mx-auto">
        <ScreenKicker num="18" label="РАЗБОР TOP 50" accent="cobalt" />
        <div className="wrapped-block flex flex-wrap items-baseline justify-between gap-2 mb-3 shrink-0" style={stagger(440)}>
          <h2
            className={`font-display font-black uppercase ${CHROME_TEXT_CLASS}`}
            style={{ fontSize: 'clamp(1.25rem, 3.4vw, 2rem)' }}
          >
            Топ-{summary.topTracks.length} треков
          </h2>
          <SkewedTag variant="lime">{summary.top50SharePercent}% ПРОСЛУШИВАНИЙ</SkewedTag>
        </div>

        {summary.topTracks.length === 0 ? (
          <EmptyWrappedNotice message="Треки появятся здесь после прослушиваний." />
        ) : (
          <div
            data-wrapped-scroll="true"
            onClick={stopEvt}
            className="wrapped-block h-[46dvh] sm:h-[52dvh] overflow-y-auto custom-scrollbar bg-[#0B0C11]/92 border border-white/12 rounded-lg divide-y divide-white/[0.06]"
            style={stagger(1020)}
          >
            {summary.topTracks.map((trk, i) => (
              <div
                key={trk.trackId}
                className="wrapped-block flex items-center gap-3 px-3.5 py-2.5 hover:bg-white/[0.04] transition-colors"
                style={stagger(Math.min(2600, 1200 + i * 110))}
              >
                <span className={`font-display text-xs font-black w-7 tabular-nums ${i < 3 ? 'text-[#D9FF00]' : 'text-zinc-500'}`}>
                  {String(i + 1).padStart(2, '0')}
                </span>
                <div className="w-8 h-8 rounded-sm overflow-hidden bg-zinc-900 border border-white/10 shrink-0">
                  {trk.cover && <img src={trk.cover} alt={trk.title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs sm:text-sm font-bold text-white truncate">{trk.title}</div>
                  <div className="text-[11px] text-zinc-400 truncate">{trk.artist}</div>
                </div>
                <span className="text-xs font-bold text-[#D9FF00] tabular-nums shrink-0">{trk.listens} просл.</span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // --- 19: TOP ALBUM #1 REVEAL (Fullscreen Dark Cover + Flashlight + Flash) ---
  if (screenIndex === 18) {
    return <AlbumFlashlightScreen summary={summary} isActiveSlide={isActiveSlide} />;
  }

  // --- 20: TOP 5 ALBUMS ---
  if (screenIndex === 19) {
    return (
      <div className="flex flex-col justify-center h-full w-full max-w-4xl mx-auto">
        <ScreenKicker num="20" label="ТОП-5 РЕЛИЗОВ" accent="cobalt" />
        <h2
          className={`wrapped-block font-display font-black uppercase mb-4 ${CHROME_TEXT_CLASS}`}
          style={{ ...stagger(440), fontSize: 'clamp(1.35rem, 3.8vw, 2.2rem)' }}
        >
          Главные релизы 2026
        </h2>
        {summary.topAlbums.length === 0 ? (
          <EmptyWrappedNotice message="Топ-5 релизов пока пуст." />
        ) : (
          <div className="bg-[#0B0C11]/90 border border-white/12 rounded-lg divide-y divide-white/10 overflow-hidden">
            {summary.topAlbums.map((alb, i) => (
              <div
                key={alb.albumId}
                className={`wrapped-block flex items-center gap-3.5 px-3.5 py-2.5 sm:px-5 sm:py-3 ${
                  i === 0 ? 'bg-[#D9FF00]/[0.08] border-l-4 border-l-[#D9FF00]' : ''
                }`}
                style={stagger(960 + i * 320)}
              >
                <span className={`font-display text-sm sm:text-base font-black w-7 tabular-nums ${i === 0 ? 'text-[#D9FF00]' : 'text-zinc-500'}`}>
                  {String(i + 1).padStart(2, '0')}
                </span>
                <div className="w-10 h-10 rounded-md overflow-hidden bg-zinc-900 border border-white/10 shrink-0">
                  {alb.cover && <img src={alb.cover} alt={alb.title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-xs sm:text-sm text-white truncate">{alb.title}</div>
                  <div className="text-[11px] text-zinc-400 truncate">
                    {alb.artist} · {alb.uniqueTracksListened} тр.
                  </div>
                </div>
                <div className="text-right tabular-nums shrink-0">
                  <div className="font-display text-sm sm:text-base font-black text-white">{alb.listens}×</div>
                  <div className="text-[10px] text-[#1ED760] font-bold">{alb.minutes} м.</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // --- 21: DURATION DISTANCE ("Коротыши против эпосов") ---
  if (screenIndex === 20) {
    return <DurationDistanceScreen summary={summary} />;
  }

  // --- 22: OBSESSION & REPLAY BEHAVIOR ---
  if (screenIndex === 21) {
    const ptd = summary.obsession.peakTrackDay;
    const replayCover = summary.topTracks[0]?.cover;
    return (
      <div className="flex flex-col justify-center h-full w-full max-w-4xl mx-auto">
        <ScreenKicker num="22" label="ЭФФЕКТ РЕПИТА" accent="lime" />
        <h2
          className={`wrapped-block font-display font-black uppercase leading-tight ${CHROME_TEXT_CLASS}`}
          style={{ ...stagger(440), fontSize: 'clamp(1.35rem, 3.8vw, 2.35rem)' }}
        >
          Когда один трек не отпускает
        </h2>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div
            className="wrapped-block bg-[#0B0C11]/90 border border-white/12 rounded-lg p-5 flex items-center justify-between gap-3"
            style={stagger(1020)}
          >
            <div>
              <SkewedTag variant="lime">ДОЛЯ ПОВТОРОВ</SkewedTag>
              <div className={`mt-2.5 font-display text-4xl sm:text-5xl font-black tabular-nums ${CHROME_TEXT_CLASS}`}>
                {summary.obsession.repeatRatePercent}%
              </div>
              <p className="mt-2 text-xs sm:text-sm text-zinc-300 tabular-nums">
                {summary.obsession.repeatListens} повторов против {summary.obsession.firstTimeListens} первых
              </p>
            </div>
            {replayCover && (
              <img
                src={replayCover}
                alt=""
                referrerPolicy="no-referrer"
                className="wrapped-cover-pop w-14 h-14 rounded-md object-cover shrink-0 border border-white/20"
                style={stagger(1380)}
              />
            )}
          </div>

          {ptd && (
            <div
              className="wrapped-block bg-[#0B0C11]/90 border border-[#1ED760]/40 rounded-lg p-5 flex items-center gap-4 shadow-[4px_4px_0_#2563EB]"
              style={stagger(1720)}
            >
              {ptd.cover && (
                <img
                  src={ptd.cover}
                  alt={ptd.title}
                  referrerPolicy="no-referrer"
                  className="wrapped-cover-pop w-16 h-16 sm:w-20 sm:h-20 rounded-md object-cover shrink-0 border border-white/20"
                  style={stagger(2040)}
                />
              )}
              <div className="min-w-0">
                <SkewedTag variant="emerald">МАКСИМУМ ЗА ДЕНЬ</SkewedTag>
                <div className="mt-2 font-display text-2xl sm:text-3xl font-black text-white tabular-nums">
                  {animatedPeakDayCount}×
                </div>
                <div className="wrapped-block text-xs sm:text-sm font-bold text-[#D9FF00] truncate" style={stagger(2380)}>
                  {ptd.title}
                </div>
                <div className="wrapped-block text-[11px] text-zinc-300 truncate" style={stagger(2640)}>
                  {formatDateRu(ptd.dateKey)}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- 23: CURATOR & LIBRARY ACTIVITY ---
  if (screenIndex === 22) {
    const cs = summary.curatorStats;
    const curatedCovers = summary.topTracks.filter(t => t.cover).slice(0, 5);
    return (
      <div className="flex flex-col justify-center h-full w-full max-w-4xl mx-auto">
        <ScreenKicker num="23" label="МЕДИАТЕКА И КУРАТОРСТВО" accent="emerald" />
        <h2
          className={`wrapped-block font-display font-black uppercase leading-tight ${CHROME_TEXT_CLASS}`}
          style={{ ...stagger(440), fontSize: 'clamp(1.35rem, 3.8vw, 2.35rem)' }}
        >
          Что вы сохранили в коллекцию
        </h2>

        <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 border border-white/12 rounded-lg bg-[#0B0C11]/90 divide-y sm:divide-y-0 sm:divide-x divide-white/10 overflow-hidden">
          <div className="wrapped-block p-4" style={stagger(960)}>
            <Heart size={16} className="text-[#1ED760] mb-2" />
            <div className="font-display text-2xl sm:text-3xl font-black text-white tabular-nums">{cs.likedTracksCount}</div>
            <div className="mt-0.5 text-[11px] text-zinc-400">Любимых треков</div>
          </div>
          <div className="wrapped-block p-4 border-l border-white/10 sm:border-l-0" style={stagger(1260)}>
            <Disc size={16} className="text-[#D9FF00] mb-2" />
            <div className="font-display text-2xl sm:text-3xl font-black text-[#D9FF00] tabular-nums">{cs.likedAlbumsCount}</div>
            <div className="mt-0.5 text-[11px] text-zinc-400">Альбомов</div>
          </div>
          <div className="wrapped-block p-4" style={stagger(1560)}>
            <Sparkles size={16} className="text-[#60A5FA] mb-2" />
            <div className="font-display text-2xl sm:text-3xl font-black text-white tabular-nums">{cs.followedArtistsCount}</div>
            <div className="mt-0.5 text-[11px] text-zinc-400">Подписок</div>
          </div>
          <div className="wrapped-block p-4 border-l border-white/10 sm:border-l-0" style={stagger(1860)}>
            <ListMusic size={16} className="text-white mb-2" />
            <div className="font-display text-2xl sm:text-3xl font-black text-white tabular-nums">{cs.createdPlaylistsCount}</div>
            <div className="mt-0.5 text-[11px] text-zinc-400">Плейлистов</div>
          </div>
        </div>

        <div
          className="wrapped-block mt-3.5 bg-[#0B0C11]/90 border border-white/12 rounded-lg p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5"
          style={stagger(2250)}
        >
          <p className="text-xs sm:text-sm text-zinc-200 tabular-nums">
            Из ваших главных треков сезона <span className="text-[#D9FF00] font-extrabold">{cs.topTracksLikedCount}</span> добавлены в «Любимые треки».
          </p>
          {curatedCovers.length > 0 && (
            <div className="flex items-center gap-1.5 shrink-0">
              {curatedCovers.map((trk, i) => (
                <img
                  key={trk.trackId}
                  src={trk.cover}
                  alt={trk.title}
                  referrerPolicy="no-referrer"
                  className="wrapped-cover-pop w-9 h-9 rounded-sm object-cover border border-white/15"
                  style={stagger(2480 + i * 160)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- 24: LISTENING ERA & RELEASE YEAR TASTE ---
  if (screenIndex === 23) {
    const et = summary.eraTaste;
    const findDropCover = (drop: { title: string; artist: string; albumTitle: string; cover?: string }): string | undefined => {
      if (drop.cover) return drop.cover;
      const tMatch = summary.topTracks.find(t => t.title.toLowerCase() === drop.title.toLowerCase());
      if (tMatch?.cover) return tMatch.cover;
      const aMatch = summary.topAlbums.find(a => a.title.toLowerCase() === drop.albumTitle.toLowerCase());
      return aMatch?.cover;
    };
    return (
      <div className="flex flex-col justify-center h-full w-full max-w-4xl mx-auto">
        <ScreenKicker num="24" label="ЭПОХА И СВЕЖИЕ РЕЛИЗЫ" accent="cobalt" />
        <h2
          className={`wrapped-block font-display font-black uppercase leading-tight ${CHROME_TEXT_CLASS}`}
          style={{ ...stagger(440), fontSize: 'clamp(1.35rem, 3.8vw, 2.35rem)' }}
        >
          Новые дропы или проверенный каталог
        </h2>

        <div className="mt-4 space-y-3.5">
          <div className="wrapped-block bg-[#0B0C11]/90 border border-white/12 rounded-lg p-4 sm:p-5" style={stagger(1020)}>
            <div className="flex justify-between text-[11px] font-extrabold uppercase tracking-[0.12em] mb-2.5 tabular-nums">
              <span className="text-[#D9FF00]">Релизы 2026 · {et.releaseYear2026Share}%</span>
              <span className="text-[#60A5FA]">Каталог до 2026 · {et.catalogBefore2026Share}%</span>
            </div>
            <div className="h-3 bg-white/10 overflow-hidden flex">
              <div className="wrapped-bar-grow bg-[#D9FF00] h-full" style={{ ...stagger(1380), width: `${et.releaseYear2026Share}%` }} />
              <div className="wrapped-bar-grow bg-[#2563EB] h-full" style={{ ...stagger(1620), width: `${et.catalogBefore2026Share}%` }} />
            </div>
            {et.topReleaseYear && (
              <p className="wrapped-block mt-3 text-xs sm:text-sm text-zinc-200" style={stagger(1840)}>
                Самый частый год релиза:{' '}
                <span className="font-display text-sm sm:text-base font-black text-white tabular-nums">{et.topReleaseYear}</span>
              </p>
            )}
          </div>

          <div className="wrapped-block bg-[#0B0C11]/90 border border-white/12 rounded-lg p-4 sm:p-5" style={stagger(2040)}>
            <SkewedTag variant="emerald">В ПЕРВЫЕ 48 ЧАСОВ ПОСЛЕ РЕЛИЗА</SkewedTag>
            <div className="mt-2 font-display text-2xl sm:text-3xl font-black text-white tabular-nums">
              {et.freshDropCount}{' '}
              <span className="text-xs sm:text-sm font-sans font-normal text-zinc-300">треков 2026 года</span>
            </div>
            {et.dayOneDrops.length > 0 ? (
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                {et.dayOneDrops.map((d, idx) => {
                  const dropCover = findDropCover(d);
                  return (
                    <div
                      key={idx}
                      className="wrapped-block flex items-center gap-2.5 bg-[#070709] border border-white/10 p-2 rounded-md"
                      style={stagger(2380 + idx * 220)}
                    >
                      <div className="w-9 h-9 rounded-sm overflow-hidden bg-zinc-900 shrink-0">
                        {dropCover ? (
                          <img src={dropCover} alt={d.title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-zinc-500">
                            <Disc size={16} />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">{d.title}</div>
                        <div className="text-[10px] text-zinc-400 truncate">{d.artist}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="mt-3 flex items-center gap-2">
                <CoverFan covers={top3CoverItems} baseDelay={2400} stepMs={200} />
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // --- 25: SUPERLATIVES & AUDIO AURA (Fullscreen Aura Wash -> Orb Morph) ---
  if (screenIndex === 24) {
    return <AuraMorphScreen summary={summary} isActiveSlide={isActiveSlide} />;
  }

  // --- 26: YOU VS. HUEVIFY COMMUNITY ---
  if (screenIndex === 25) {
    return <CommunityCompareScreen summary={summary} isActiveSlide={isActiveSlide} />;
  }

  // --- 27: YOUR 2026 STORY SUMMARY ---
  if (screenIndex === 26) {
    const a1 = summary.topArtists[0];
    const t1 = summary.topTracks[0];
    const alb1 = summary.topAlbums[0];
    return (
      <div className="flex flex-col justify-center h-full w-full max-w-4xl mx-auto">
        <ScreenKicker num="27" label="СВОДКА (10 СЕН — 14 ДЕК 2026)" accent="emerald" />
        <h2
          className={`wrapped-block font-display font-black uppercase mb-4 ${CHROME_TEXT_CLASS}`}
          style={{ ...stagger(440), fontSize: 'clamp(1.35rem, 3.8vw, 2.25rem)' }}
        >
          Весь сезон на одном экране
        </h2>

        <div className="grid grid-cols-2 sm:grid-cols-3 border border-white/12 rounded-lg bg-[#0B0C11]/92 divide-x divide-y divide-white/10 overflow-hidden">
          <div className="wrapped-block p-4 flex items-center gap-3" style={stagger(940)}>
            {a1?.avatar && (
              <img src={a1.avatar} alt={a1.name} referrerPolicy="no-referrer" className="w-11 h-11 rounded-md object-cover shrink-0 border border-white/15" />
            )}
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-[0.14em] text-[#D9FF00] font-extrabold">Артист #1</div>
              <div className="mt-0.5 font-sans text-sm sm:text-base font-bold text-white truncate">
                {a1?.name || '—'}
              </div>
              <div className="text-[11px] text-zinc-400 tabular-nums">{a1?.listens || 0} просл.</div>
            </div>
          </div>

          <div className="wrapped-block p-4 flex items-center gap-3" style={stagger(1260)}>
            {t1?.cover && (
              <img src={t1.cover} alt={t1.title} referrerPolicy="no-referrer" className="w-11 h-11 rounded-md object-cover shrink-0 border border-white/15" />
            )}
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-[0.14em] text-[#1ED760] font-extrabold">Трек #1</div>
              <div className="mt-0.5 font-sans text-sm sm:text-base font-bold text-white truncate">
                {t1?.title || '—'}
              </div>
              <div className="text-[11px] text-zinc-400 truncate">{t1?.artist || ''}</div>
            </div>
          </div>

          <div className="wrapped-block p-4 flex items-center gap-3" style={stagger(1580)}>
            {alb1?.cover && (
              <img src={alb1.cover} alt={alb1.title} referrerPolicy="no-referrer" className="w-11 h-11 rounded-md object-cover shrink-0 border border-white/15" />
            )}
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-[0.14em] text-[#60A5FA] font-extrabold">Релиз #1</div>
              <div className="mt-0.5 font-sans text-sm sm:text-base font-bold text-white truncate">
                {alb1?.title || '—'}
              </div>
              <div className="text-[11px] text-zinc-400 truncate">{alb1?.artist || ''}</div>
            </div>
          </div>

          <div className="wrapped-block p-4" style={stagger(1900)}>
            <div className="text-[10px] uppercase tracking-[0.14em] text-zinc-400 font-bold">Всего минут</div>
            <div className="mt-1 font-display text-xl sm:text-2xl font-black text-white tabular-nums">
              {summary.totalMinutes.toLocaleString('ru-RU')}
            </div>
          </div>

          <div className="wrapped-block p-4" style={stagger(2220)}>
            <div className="text-[10px] uppercase tracking-[0.14em] text-zinc-400 font-bold">Главный жанр</div>
            <div className="mt-1 font-sans text-sm sm:text-base font-bold text-white truncate">
              {summary.topGenres[0]?.labelRu || 'Разное'}
            </div>
          </div>

          <div className="wrapped-block p-4" style={stagger(2540)}>
            <div className="text-[10px] uppercase tracking-[0.14em] text-zinc-400 font-bold">Звуковой статус</div>
            <div className="mt-1 font-sans text-sm sm:text-base font-bold text-[#D9FF00] truncate">
              {summary.soundStatus.primary?.titleRu || 'Формируется'}
            </div>
          </div>
        </div>

        <div className="wrapped-block mt-5 flex justify-end" style={stagger(2920)} onClick={stopEvt}>
          <button
            type="button"
            onClick={onNext}
            className="min-h-[44px] -rotate-1 hover:rotate-0 px-5 py-2 bg-[#D9FF00] text-[#070709] shadow-[4px_4px_0_#2563EB] font-sans text-xs font-black uppercase transition-all"
          >
            К финальной карточке ↓
          </button>
        </div>
      </div>
    );
  }

  // --- 28: COLLECTIBLE SHAREABLE HIGHLIGHTS CARD ---
  const themeStyleMap: Record<WrappedCardTheme, { bg: string; border: string; accent: string }> = {
    'acid-chrome': {
      bg: 'from-[#070709] via-[#0E111A] to-[#070709]',
      border: 'border-white/20 shadow-[6px_6px_0_#2563EB]',
      accent: 'text-[#D9FF00]',
    },
    'cobalt-night': {
      bg: 'from-[#050816] via-[#101D47] to-[#070A18]',
      border: 'border-[#60A5FA]/35 shadow-[6px_6px_0_#D9FF00]',
      accent: 'text-[#60A5FA]',
    },
    'neon-emerald': {
      bg: 'from-[#050D09] via-[#0D2618] to-[#060E0A]',
      border: 'border-[#1ED760]/35 shadow-[6px_6px_0_#D9FF00]',
      accent: 'text-[#1ED760]',
    },
  };
  const cardCfg = themeStyleMap[cardTheme];

  return (
    <div className="flex flex-col justify-center h-full w-full max-w-4xl mx-auto">
      <ScreenKicker num="28" label="ФИНАЛЬНАЯ КАРТОЧКА ИТОГОВ" accent="lime" />
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
        {/* Live Collectible Card Preview matching Banner */}
        <div
          onClick={stopEvt}
          className={`wrapped-cover-pop relative md:col-span-6 rounded-lg border bg-gradient-to-br ${cardCfg.bg} ${cardCfg.border} p-5`}
          style={stagger(760)}
        >
          <BannerStarburst className="absolute right-4 top-4 w-5 h-5 text-[#D9FF00]" />
          <div className="flex items-center justify-between gap-2 mb-3.5 pr-6">
            <SkewedTag variant="cobalt">HUEVIFY WRAPPED · 2026</SkewedTag>
            <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-300 truncate max-w-[120px]">
              {summary.displayName}
            </span>
          </div>

          <div className="flex items-center gap-4 mb-4">
            <div className="w-16 h-16 rounded-md overflow-hidden bg-zinc-900 shrink-0 p-[2px] bg-gradient-to-tr from-[#2563EB] via-white to-[#D9FF00]">
              {(summary.topTracks[0]?.cover || summary.topArtists[0]?.avatar) && (
                <img
                  src={summary.topTracks[0]?.cover || summary.topArtists[0]?.avatar}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-full h-full rounded-[4px] object-cover"
                />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-[0.14em] text-zinc-400">Минут за сезон</div>
              <div className={`font-display text-2xl sm:text-3xl font-black tabular-nums ${CHROME_TEXT_CLASS}`}>
                {summary.totalMinutes.toLocaleString('ru-RU')}
              </div>
              {summary.soundStatus.primary && (
                <div className={`mt-0.5 text-xs font-bold truncate ${cardCfg.accent}`}>
                  {summary.soundStatus.primary.titleRu}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-[11px] border-t border-white/12 pt-3">
            <div>
              <div className="text-[10px] uppercase text-zinc-400 font-bold mb-1">Топ артисты</div>
              <ol className="space-y-0.5 text-white font-semibold">
                {summary.topArtists.slice(0, 5).map((a, idx) => (
                  <li key={a.name} className="truncate tabular-nums">
                    <span className="text-[#D9FF00] mr-1">{idx + 1}.</span>
                    {a.name}
                  </li>
                ))}
              </ol>
            </div>
            <div>
              <div className="text-[10px] uppercase text-zinc-400 font-bold mb-1">Топ треки</div>
              <ol className="space-y-0.5 text-white font-semibold">
                {summary.topTracks.slice(0, 5).map((t, idx) => (
                  <li key={t.trackId} className="truncate tabular-nums">
                    <span className="text-[#1ED760] mr-1">{idx + 1}.</span>
                    {t.title}
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>

        {/* Actions & Theme Switcher */}
        <div className="md:col-span-6 space-y-3.5" onClick={stopEvt}>
          <h2
            className={`wrapped-block font-display text-xl sm:text-2xl font-black uppercase leading-tight ${CHROME_TEXT_CLASS}`}
            style={stagger(440)}
          >
            Ваш 2026 год готов
          </h2>
          <p className="wrapped-block text-xs sm:text-sm text-zinc-300" style={stagger(1150)}>
            Выберите тему карточки, скачайте её в PNG или перейдите в полную галерею результатов.
          </p>

          <div className="wrapped-block flex flex-wrap gap-2" style={stagger(1550)}>
            {(
              [
                { id: 'acid-chrome', label: 'Acid Chrome' },
                { id: 'cobalt-night', label: 'Cobalt Night' },
                { id: 'neon-emerald', label: 'Neon Emerald' },
              ] as const
            ).map(th => (
              <button
                key={th.id}
                type="button"
                onClick={() => setCardTheme(th.id)}
                className={`min-h-[38px] px-3.5 py-1 rounded-md text-xs font-bold border transition-all ${
                  cardTheme === th.id
                    ? 'bg-white text-[#070709] border-white shadow-[3px_3px_0_#2563EB]'
                    : 'bg-[#0B0C11] text-zinc-200 border-white/15 hover:border-white/40'
                }`}
              >
                {th.label}
              </button>
            ))}
          </div>

          <div className="wrapped-block flex flex-wrap gap-2.5" style={stagger(1900)}>
            <button
              type="button"
              disabled={isExportingCard}
              onClick={handleDownloadHighlightCard}
              className="min-h-[44px] px-4 py-2 rounded-md bg-white text-[#070709] font-extrabold text-xs sm:text-sm hover:bg-[#D9FF00] transition-all flex items-center gap-2 disabled:opacity-60"
            >
              <Download size={15} />
              Скачать PNG
            </button>
            <button
              type="button"
              disabled={isExportingCard}
              onClick={handleNativeShareCard}
              className="min-h-[44px] px-4 py-2 rounded-md bg-[#0B0C11] border border-white/15 hover:border-[#D9FF00] text-white font-bold text-xs sm:text-sm transition-all flex items-center gap-2 disabled:opacity-60"
            >
              <Share2 size={15} />
              Поделиться
            </button>
          </div>

          {cardExportFeedback && <p className="text-xs font-semibold text-[#1ED760]">{cardExportFeedback}</p>}

          <button
            type="button"
            onClick={onCompleteAndOpenGallery}
            className="wrapped-block w-full min-h-[46px] -rotate-1 hover:rotate-0 px-5 py-2.5 bg-[#D9FF00] text-[#070709] font-sans text-xs sm:text-sm font-black uppercase tracking-tight shadow-[5px_5px_0_#2563EB] transition-all"
            style={stagger(2320)}
          >
            Завершить и открыть галерею итогов
          </button>
        </div>
      </div>
    </div>
  );
};
