import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useStore } from '../context/StoreContext.tsx';
import { Mic2, X } from './Icons.tsx';
import { ExplicitBadge } from './ExplicitBadge.tsx';
import { Track } from '../types.ts';
import {
  extractColorFromImage,
  getCachedColor,
  getHashPalette,
  ExtractedColors,
} from '../utils/colorExtractor.ts';
import { SmartImage } from './SmartImage.tsx';
import { AboutArtistCard } from './AboutArtistCard.tsx';

interface NowPlayingSidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

const STORAGE_KEY = 'huevify_now_playing_width';
const MIN_WIDTH = 260;
const DEFAULT_WIDTH = 340;
const MAX_WIDTH_CAP = 520;
const EASE_CLASS = 'ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none';

const getMaxPanelWidth = () => {
  if (typeof window === 'undefined') return MAX_WIDTH_CAP;
  return Math.max(
    MIN_WIDTH,
    Math.min(MAX_WIDTH_CAP, Math.floor(window.innerWidth * 0.42))
  );
};

const clampPanelWidth = (raw: number): number => {
  const maxWidth = getMaxPanelWidth();
  return Math.round(Math.max(MIN_WIDTH, Math.min(maxWidth, raw)));
};

const loadInitialPanelWidth = (): number => {
  if (typeof window === 'undefined') return DEFAULT_WIDTH;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = Number(saved);
      if (Number.isFinite(parsed) && parsed > 0) {
        return clampPanelWidth(parsed);
      }
    }
  } catch {
    // ignore storage errors
  }
  return clampPanelWidth(window.innerWidth >= 1280 ? 360 : 320);
};

const DEFAULT_PALETTE: ExtractedColors = {
  primary: 'rgb(55, 65, 81)',
  dark: 'rgb(15, 18, 25)',
  gradient:
    'linear-gradient(180deg, #2b3040 0%, #171b24 45%, #0f1117 75%, #08090c 100%)',
  glow: 'radial-gradient(circle at 50% 32%, rgba(65, 75, 95, 0.45) 0%, transparent 68%)',
  rgb: [43, 48, 64],
};

const getTrackArtists = (track: Track): string[] => {
  const result: string[] = [];
  const seen = new Set<string>();

  const add = (name?: string) => {
    if (!name) return;
    const parts = name
      .split(/\s*,\s*|\s+&\s+|\s+feat\.?\s+|\s+ft\.?\s+|\s+with\s+/i)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const part of parts) {
      const lower = part.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        result.push(part);
      }
    }
  };

  if (track.artist) {
    add(track.artist);
  }
  if (track.mainArtists && track.mainArtists.length > 0) {
    track.mainArtists.forEach(add);
  }
  return result.length > 0 ? result : track.artist ? [track.artist] : [];
};

export const NowPlayingSidebar: React.FC<NowPlayingSidebarProps> = ({
  isOpen,
  onClose,
}) => {
  const {
    currentTrack,
    progress,
    goToArtist,
    getTrackCover,
    appSettings,
    setFullScreenLyricsOpen,
  } = useStore();

  const isEn = appSettings?.language === 'English';
  const isLiquidGlass = appSettings?.liquidGlassNav !== false;
  const isVisible = isOpen && Boolean(currentTrack);

  // Resizable width state (persisted in localStorage, mirroring Sidebar.tsx)
  const [panelWidth, setPanelWidth] = useState<number>(loadInitialPanelWidth);
  const [isResizing, setIsResizing] = useState(false);
  const [isSnapping, setIsSnapping] = useState(false);

  const asideRef = useRef<HTMLElement | null>(null);
  const lastWidthRef = useRef<number>(panelWidth);
  const snapTimerRef = useRef<number | null>(null);

  const triggerSnapTransition = useCallback(() => {
    if (snapTimerRef.current !== null) {
      window.clearTimeout(snapTimerRef.current);
    }
    setIsSnapping(true);
    snapTimerRef.current = window.setTimeout(() => {
      setIsSnapping(false);
      snapTimerRef.current = null;
    }, 340);
  }, []);

  useEffect(() => {
    return () => {
      if (snapTimerRef.current !== null) {
        window.clearTimeout(snapTimerRef.current);
      }
    };
  }, []);

  // Persist width to localStorage
  useEffect(() => {
    lastWidthRef.current = panelWidth;
    try {
      window.localStorage.setItem(STORAGE_KEY, String(panelWidth));
    } catch {
      // ignore storage errors
    }
  }, [panelWidth]);

  // Keep width responsive when browser window shrinks/expands
  useEffect(() => {
    const handleWindowResize = () => {
      setPanelWidth((prev) => clampPanelWidth(prev));
    };
    window.addEventListener('resize', handleWindowResize);
    return () => window.removeEventListener('resize', handleWindowResize);
  }, []);

  // Drag-to-resize handlers (dragging left widens, dragging right narrows)
  const handleResizePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (!isVisible) return;
      e.preventDefault();
      e.stopPropagation();

      const startRight = asideRef.current?.getBoundingClientRect().right ?? window.innerWidth;
      setIsResizing(true);

      const prevCursor = document.body.style.cursor;
      const prevUserSelect = document.body.style.userSelect;
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';

      const onPointerMove = (moveEvent: PointerEvent) => {
        const nextWidth = clampPanelWidth(startRight - moveEvent.clientX);
        if (nextWidth !== lastWidthRef.current) {
          lastWidthRef.current = nextWidth;
          setPanelWidth(nextWidth);
        }
      };

      const onPointerUp = () => {
        setIsResizing(false);
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevUserSelect;
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerUp);
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerUp);
    },
    [isVisible]
  );

  const handleResizeDoubleClick = useCallback(() => {
    if (!isVisible) return;
    triggerSnapTransition();
    setPanelWidth(clampPanelWidth(DEFAULT_WIDTH));
  }, [isVisible, triggerSnapTransition]);

  const handleResizeKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (!isVisible) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        triggerSnapTransition();
        setPanelWidth((prev) => clampPanelWidth(prev + 24));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        triggerSnapTransition();
        setPanelWidth((prev) => clampPanelWidth(prev - 24));
      } else if (e.key === 'Home') {
        e.preventDefault();
        triggerSnapTransition();
        setPanelWidth(MIN_WIDTH);
      } else if (e.key === 'End') {
        e.preventDefault();
        triggerSnapTransition();
        setPanelWidth(getMaxPanelWidth());
      }
    },
    [isVisible, triggerSnapTransition]
  );

  // Preserve the last played track so exit animations don't flash empty content
  const [renderedTrack, setRenderedTrack] = useState<Track | null>(currentTrack);
  useEffect(() => {
    if (currentTrack) {
      setRenderedTrack(currentTrack);
    }
  }, [currentTrack]);

  const activeTrack = currentTrack ?? renderedTrack;
  const cover = activeTrack ? getTrackCover(activeTrack) : '';

  const [palette, setPalette] = useState<ExtractedColors>(() => {
    if (cover) {
      const cached = getCachedColor(cover);
      if (cached) return cached;
    }
    return activeTrack
      ? getHashPalette(activeTrack.id || activeTrack.title)
      : DEFAULT_PALETTE;
  });

  useEffect(() => {
    if (!cover) return;
    let isCancelled = false;

    const cached = getCachedColor(cover);
    if (cached) {
      setPalette(cached);
      return;
    }

    extractColorFromImage(
      cover,
      activeTrack?.id || activeTrack?.title || ''
    ).then((colors) => {
      if (!isCancelled) {
        setPalette(colors);
      }
    });

    return () => {
      isCancelled = true;
    };
  }, [cover, activeTrack?.id, activeTrack?.title]);

  // Synced lyrics active line & smooth auto-scroll matching FullScreenPlayer
  const syncedLyrics = activeTrack?.syncedLyrics || [];
  const hasSyncedLyrics = syncedLyrics.length > 0;
  let activeIndex = -1;
  if (hasSyncedLyrics) {
    for (let i = 0; i < syncedLyrics.length; i++) {
      if (progress >= syncedLyrics[i].time) {
        activeIndex = i;
      } else {
        break;
      }
    }
  }

  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<(HTMLParagraphElement | null)[]>([]);
  const [previewTranslateY, setPreviewTranslateY] = useState(0);

  useEffect(() => {
    lineRefs.current = [];
    setPreviewTranslateY(0);
  }, [activeTrack?.id]);

  useEffect(() => {
    if (!hasSyncedLyrics) return;
    if (
      activeIndex >= 0 &&
      lineRefs.current[activeIndex] &&
      previewContainerRef.current
    ) {
      const activeEl = lineRefs.current[activeIndex];
      const container = previewContainerRef.current;
      if (activeEl && container) {
        const targetOffset =
          activeEl.offsetTop -
          container.clientHeight / 2 +
          activeEl.clientHeight / 2;
        setPreviewTranslateY(Math.max(0, targetOffset));
      }
    } else if (activeIndex < 0) {
      setPreviewTranslateY(0);
    }
  }, [activeIndex, hasSyncedLyrics, panelWidth]);

  const allArtists = activeTrack ? getTrackArtists(activeTrack) : [];

  const outerTransitionClass =
    isResizing && !isSnapping
      ? 'transition-none'
      : `transition-[width,opacity,border-color] duration-[380ms] ${EASE_CLASS}`;

  const innerTransitionClass =
    isResizing && !isSnapping
      ? 'transition-[background] duration-[600ms]'
      : `transition-[transform,opacity,background] duration-[380ms] ${EASE_CLASS}`;

  return (
    <aside
      ref={asideRef}
      aria-label={isEn ? 'Now Playing' : 'Сейчас играет'}
      aria-hidden={!isVisible}
      style={{ width: isVisible ? `${panelWidth}px` : '0px' }}
      className={`hidden lg:flex shrink-0 h-full relative select-none will-change-[width,opacity] ${outerTransitionClass} ${
        isVisible
          ? `opacity-100 border-l ${isResizing ? 'border-primary/40' : 'border-white/5'}`
          : 'opacity-0 border-l border-transparent pointer-events-none'
      }`}
    >
      {/* Drag-to-resize handle on left edge (matching Sidebar.tsx) */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={
          isEn
            ? 'Resize Now Playing panel'
            : 'Изменить ширину панели «Сейчас играет»'
        }
        aria-valuemin={MIN_WIDTH}
        aria-valuemax={getMaxPanelWidth()}
        aria-valuenow={panelWidth}
        tabIndex={isVisible ? 0 : -1}
        onPointerDown={handleResizePointerDown}
        onDoubleClick={handleResizeDoubleClick}
        onKeyDown={handleResizeKeyDown}
        title={
          isEn
            ? 'Drag to resize (double-click to reset)'
            : 'Потяните, чтобы изменить ширину (двойной клик — сброс)'
        }
        className={`group absolute top-0 bottom-0 -left-1.5 w-3 z-30 cursor-col-resize touch-none flex items-center justify-center focus:outline-none ${
          isVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div
          className={`w-[2px] h-full origin-center transition-all duration-200 ${EASE_CLASS} ${
            isResizing
              ? 'bg-primary opacity-100 scale-y-100 shadow-[0_0_12px_rgba(255,255,255,0.28)]'
              : 'bg-white/30 opacity-0 scale-y-75 group-hover:opacity-100 group-hover:scale-y-100 group-focus-visible:bg-primary group-focus-visible:opacity-100 group-focus-visible:scale-y-100'
          }`}
        />
        <div
          className={`pointer-events-none absolute top-1/2 -translate-y-1/2 w-1 rounded-full transition-all duration-200 ${EASE_CLASS} ${
            isResizing
              ? 'h-14 bg-primary opacity-100 shadow-[0_0_10px_rgba(255,255,255,0.35)]'
              : 'h-9 bg-white/70 opacity-0 scale-y-50 group-hover:opacity-100 group-hover:scale-y-100 group-focus-visible:bg-primary group-focus-visible:opacity-100 group-focus-visible:scale-y-100'
          }`}
        />
      </div>

      {/* Clipping container so inner panel slides smoothly without overflowing */}
      <div className="w-full h-full overflow-hidden relative">
        {/* Fixed-width inner wrapper prevents content squishing during open/close */}
        <div
          style={{
            width: `${panelWidth}px`,
            background: palette.gradient,
            ...(isResizing && !isSnapping
              ? {}
              : {
                  transitionProperty: 'transform, opacity, background',
                  transitionDuration: '380ms, 380ms, 600ms',
                  transitionTimingFunction:
                    'cubic-bezier(0.22, 1, 0.36, 1), cubic-bezier(0.22, 1, 0.36, 1), cubic-bezier(0.2, 0.8, 0.2, 1)',
                }),
          }}
          className={`shrink-0 h-full flex flex-col relative overflow-hidden will-change-[transform,opacity] ${innerTransitionClass} ${
            isVisible ? 'translate-x-0 opacity-100' : 'translate-x-6 opacity-0'
          }`}
        >
          {/* Ambient radial glow matching the cover art */}
          <div
            className="absolute inset-0 pointer-events-none transition-all duration-700 opacity-60"
            style={{ background: palette.glow }}
          />

          {activeTrack && (
            <div className="relative z-10 flex-1 min-h-0 overflow-y-auto overflow-x-hidden huevify-scroll p-5 flex flex-col gap-5">
              {/* Header */}
              <div className="flex items-center justify-between gap-3">
                <span
                  className={`text-[11px] font-bold tracking-widest uppercase transition-all ${
                    isLiquidGlass
                      ? 'px-3.5 py-1 rounded-full bg-white/[0.08] backdrop-blur-md border border-white/15 text-white/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                      : 'text-white/90'
                  }`}
                >
                  {isEn ? 'Now Playing' : 'Сейчас играет'}
                </span>

                <button
                  type="button"
                  tabIndex={isVisible ? 0 : -1}
                  onClick={onClose}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 active:scale-95 transition"
                  title={isEn ? 'Hide panel' : 'Скрыть панель'}
                  aria-label={isEn ? 'Hide Now Playing panel' : 'Скрыть панель'}
                >
                  <X size={16} />
                </button>
              </div>

              {/* Cover Art */}
              <div className="w-full">
                <div
                  className="w-full aspect-square rounded-2xl overflow-hidden transition-all duration-500"
                  style={{
                    boxShadow: `0 24px 50px -12px rgba(0,0,0,0.8), 0 10px 32px -8px ${palette.primary}`,
                  }}
                >
                  <SmartImage
                    src={cover}
                    useThumb={false}
                    priority={true}
                    alt={activeTrack.title}
                    className="w-full h-full object-cover"
                    onLoad={() => {
                      if (!getCachedColor(cover)) {
                        extractColorFromImage(
                          cover,
                          activeTrack.id || activeTrack.title || ''
                        ).then(setPalette);
                      }
                    }}
                  />
                </div>
              </div>

              {/* Track Title & Artists (no playback, volume, or action buttons) */}
              <div className="flex flex-col gap-1 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <h2 className="text-xl font-bold text-white leading-tight truncate">
                    {activeTrack.title}
                  </h2>
                  {activeTrack.explicit && <ExplicitBadge size="md" />}
                </div>
                <div className="text-base text-white/80 leading-snug line-clamp-2">
                  {allArtists.map((artistName, i) => (
                    <span key={artistName}>
                      {i > 0 && ', '}
                      <span
                        onClick={() => goToArtist(artistName)}
                        className="underline decoration-transparent hover:decoration-white/60 cursor-pointer transition"
                      >
                        {artistName}
                      </span>
                    </span>
                  ))}
                </div>
              </div>

              {/* Lyrics Preview Card (transferred from FullScreenPlayer) */}
              <div className="mt-auto pt-1">
                <div
                  onClick={() => setFullScreenLyricsOpen(true)}
                  className={`p-5 rounded-2xl border transition-all duration-200 relative overflow-hidden cursor-pointer group ${
                    isLiquidGlass
                      ? 'bg-black/30 backdrop-blur-2xl border-white/15 hover:border-white/25'
                      : 'bg-black/50 backdrop-blur-xl border-white/10 hover:border-white/20'
                  }`}
                >
                  {/* Header of lyrics card */}
                  <div className="flex items-center gap-2 text-white font-bold text-sm mb-3">
                    <Mic2 size={16} className="text-zinc-300" />
                    <span>{isEn ? 'Lyrics' : 'Текст песни'}</span>
                  </div>

                  {/* Real-time moving lyrics fragment */}
                  <div
                    ref={previewContainerRef}
                    className="relative h-[125px] overflow-hidden select-none"
                    style={{
                      maskImage:
                        'linear-gradient(to bottom, transparent 0%, black 18%, black 82%, transparent 100%)',
                      WebkitMaskImage:
                        'linear-gradient(to bottom, transparent 0%, black 18%, black 82%, transparent 100%)',
                    }}
                  >
                    {hasSyncedLyrics ? (
                      <div
                        className="flex flex-col gap-2.5 transition-transform duration-500 ease-[cubic-bezier(0.25,1,0.5,1)] will-change-transform py-8"
                        style={{
                          transform: `translateY(-${previewTranslateY}px)`,
                        }}
                      >
                        {syncedLyrics.map((line, idx) => {
                          const isCurrent = idx === activeIndex;
                          const isPast = activeIndex !== -1 && idx < activeIndex;
                          return (
                            <p
                              key={`${line.time}_${idx}`}
                              ref={(el) => {
                                lineRefs.current[idx] = el;
                              }}
                              className={`transition-all duration-300 leading-snug line-clamp-2 ${
                                isCurrent
                                  ? 'text-base font-bold text-white scale-[1.02] origin-left opacity-100'
                                  : isPast
                                    ? 'text-xs font-medium text-white/50 opacity-60'
                                    : 'text-xs font-medium text-white/30 opacity-40'
                              }`}
                            >
                              {line.text}
                            </p>
                          );
                        })}
                      </div>
                    ) : activeTrack.lyrics ? (
                      <p className="text-xs font-medium text-white/80 line-clamp-5 leading-relaxed whitespace-pre-line py-1">
                        {activeTrack.lyrics
                          .split('\n')
                          .filter(Boolean)
                          .slice(0, 5)
                          .join('\n')}
                      </p>
                    ) : (
                      <div className="text-xs text-zinc-400 py-6">
                        {isEn
                          ? 'Lyrics have not been added yet.'
                          : 'Текст песни пока не добавлен.'}
                      </div>
                    )}
                  </div>

                  {/* Subtle click hint footer */}
                  <div className="mt-3 pt-2.5 border-t border-white/10 text-[11px] text-zinc-400 group-hover:text-zinc-300 transition-colors">
                    {isEn
                      ? 'Click to open full screen'
                      : 'Нажмите для перехода в полноэкранный режим'}
                  </div>
                </div>
              </div>

              {/* About the Artist Card */}
              {allArtists[0] && (
                <AboutArtistCard
                  artistName={allArtists[0]}
                  fallbackCover={cover}
                  className="w-full pt-1 pb-2"
                  tabIndex={isVisible ? 0 : -1}
                />
              )}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
