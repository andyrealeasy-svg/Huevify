import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../../context/StoreContext.tsx';
import { WrappedSoundtrackSnippet } from '../../types';
import { Disc, Volume2, VolumeX, X } from '../Icons.tsx';
import { useWrappedSoundtrack } from './useWrappedSoundtrack.ts';
import { WRAPPED_TOTAL_SCREENS, Wrapped2026ScreenView } from './Wrapped2026Screens.tsx';
import { Wrapped2026Gallery } from './Wrapped2026Gallery.tsx';
import wrappedChromeArt from '../../src/assets/images/wrapped_y2k_chrome_1796927074456.jpg';

const findScrollableParent = (target: EventTarget | null, stopAt: HTMLElement | null): HTMLElement | null => {
  let el = target as HTMLElement | null;
  while (el && el !== stopAt) {
    if (el.dataset?.wrappedScroll === 'true') return el;
    el = el.parentElement;
  }
  return null;
};

const SLIDE_TRANSITION_MS = 760;

export const Wrapped2026Experience: React.FC = () => {
  const {
    currentUser,
    playlists,
    wrapped2026Summary,
    isWrapped2026Loading,
    loadOrComputeWrapped2026,
    markWrapped2026Completed,
    saveWrapped2026PlaylistAction,
    pauseMainPlayerForOverlay,
    exitWrapped2026,
    setView,
    appSettings,
  } = useStore();
  const isEn = appSettings?.language === 'English';

  const [screenIndex, setScreenIndex] = useState(0);
  const [outgoingScreenIndex, setOutgoingScreenIndex] = useState<number | null>(null);
  const [navDirection, setNavDirection] = useState<'next' | 'prev'>('next');
  const [transitionSeq, setTransitionSeq] = useState(0);
  const [mode, setMode] = useState<'STORY' | 'GALLERY'>(() =>
    wrapped2026Summary?.completedAt ? 'GALLERY' : 'STORY'
  );
  const [modeSeq, setModeSeq] = useState(0);
  const [gallerySnippetIndex, setGallerySnippetIndex] = useState(0);
  const [isSavingPlaylist, setIsSavingPlaylist] = useState(false);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isExiting, setIsExiting] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const wheelAccumRef = useRef(0);
  const wheelResetTimerRef = useRef<number | null>(null);
  const navLockUntilRef = useRef(0);
  const transitionTimerRef = useRef<number | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const touchStartRef = useRef<{ y: number; x: number; time: number; scrollable: HTMLElement | null } | null>(null);

  useEffect(() => {
    pauseMainPlayerForOverlay();
    loadOrComputeWrapped2026();
    return () => {
      if (transitionTimerRef.current !== null) window.clearTimeout(transitionTimerRef.current);
      if (exitTimerRef.current !== null) window.clearTimeout(exitTimerRef.current);
      if (wheelResetTimerRef.current !== null) window.clearTimeout(wheelResetTimerRef.current);
    };
  }, []);

  const top50Playlist = currentUser
    ? playlists.find(p => p.id === `wrapped_2026_${currentUser.id}`)
    : undefined;

  // Ordered unique track snippets for sequential playback on Gallery screen
  const gallerySnippets = useMemo<WrappedSoundtrackSnippet[]>(() => {
    if (!wrapped2026Summary) return [];
    const byTrack = new Map<string, WrappedSoundtrackSnippet>();
    Object.values(wrapped2026Summary.soundtrackSnippets || {}).forEach(sn => {
      if (sn?.trackId && sn.url && !byTrack.has(sn.trackId)) {
        byTrack.set(sn.trackId, sn);
      }
    });

    const ordered: WrappedSoundtrackSnippet[] = [];
    const seen = new Set<string>();

    wrapped2026Summary.topTracks.slice(0, 15).forEach((trk, idx) => {
      if (!trk.url || seen.has(trk.trackId)) return;
      seen.add(trk.trackId);
      const existing = byTrack.get(trk.trackId);
      if (existing) {
        ordered.push({ ...existing, screen: 100 + idx });
        return;
      }
      const dur = Math.max(0, Number(trk.duration) || 0);
      const snippetLen = dur >= 14 ? 12 : Math.max(8, Math.min(12, Math.floor(dur) || 10));
      const startSec =
        dur <= 12
          ? 0
          : Math.round(Math.min(dur * 0.62, Math.max(dur * 0.25, dur * (0.28 + ((idx * 17) % 30) / 100))) * 10) / 10;
      ordered.push({
        screen: 100 + idx,
        trackId: trk.trackId,
        title: trk.title,
        artist: trk.artist,
        cover: trk.cover,
        url: trk.url,
        startSec,
        durationSec: snippetLen,
      });
    });

    byTrack.forEach((sn, tid) => {
      if (!seen.has(tid)) {
        seen.add(tid);
        ordered.push({ ...sn, screen: 200 + ordered.length });
      }
    });

    return ordered;
  }, [wrapped2026Summary]);

  const activeScreenNum = screenIndex + 1;
  const safeGalleryIdx = gallerySnippets.length > 0 ? gallerySnippetIndex % gallerySnippets.length : 0;
  const activeSnippet =
    mode === 'GALLERY'
      ? gallerySnippets[safeGalleryIdx] || null
      : wrapped2026Summary?.soundtrackSnippets?.[String(activeScreenNum)] || null;

  const handleGallerySnippetEnd = useCallback(() => {
    setGallerySnippetIndex(prev => (gallerySnippets.length > 0 ? (prev + 1) % gallerySnippets.length : 0));
  }, [gallerySnippets.length]);

  const {
    isUnlocked,
    isMuted,
    isPlayingSnippet,
    volume,
    unlockAndPlay,
    toggleMute,
    setVolume,
    stopSoundtrack,
  } = useWrappedSoundtrack(activeSnippet, Boolean(wrapped2026Summary && activeSnippet), {
    loopSnippet: mode === 'STORY' || gallerySnippets.length <= 1,
    onSnippetEnd: mode === 'GALLERY' && gallerySnippets.length > 1 ? handleGallerySnippetEnd : undefined,
  });

  // Auto-start sequential snippets when entering Gallery mode
  useEffect(() => {
    if (mode === 'GALLERY' && gallerySnippets.length > 0 && !isUnlocked) {
      unlockAndPlay(gallerySnippets[safeGalleryIdx]);
    }
  }, [gallerySnippets, isUnlocked, mode, safeGalleryIdx, unlockAndPlay]);

  const navigateToScreen = useCallback(
    (targetIdx: number, direction: 'next' | 'prev') => {
      const clamped = Math.max(0, Math.min(WRAPPED_TOTAL_SCREENS - 1, targetIdx));
      if (clamped === screenIndex) return;
      navLockUntilRef.current = performance.now() + SLIDE_TRANSITION_MS;
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
      }
      setOutgoingScreenIndex(screenIndex);
      setNavDirection(direction);
      setScreenIndex(clamped);
      setTransitionSeq(s => s + 1);
      transitionTimerRef.current = window.setTimeout(() => {
        setOutgoingScreenIndex(null);
      }, SLIDE_TRANSITION_MS + 30);
    },
    [screenIndex]
  );

  const switchModeSmooth = useCallback((nextMode: 'STORY' | 'GALLERY') => {
    setMode(nextMode);
    setModeSeq(s => s + 1);
  }, []);

  const handleExit = useCallback(() => {
    if (isExiting) return;
    stopSoundtrack();
    setIsExiting(true);
    exitTimerRef.current = window.setTimeout(() => {
      exitWrapped2026();
    }, 320);
  }, [exitWrapped2026, isExiting, stopSoundtrack]);

  const handleStartRewind = useCallback(() => {
    const nextSnippet = wrapped2026Summary?.soundtrackSnippets?.['2'] || activeSnippet;
    unlockAndPlay(nextSnippet);
    navigateToScreen(1, 'next');
  }, [activeSnippet, navigateToScreen, unlockAndPlay, wrapped2026Summary?.soundtrackSnippets]);

  const handleNext = useCallback(() => {
    const now = performance.now();
    if (now < navLockUntilRef.current) return;
    if (screenIndex === 0) {
      handleStartRewind();
      return;
    }
    if (screenIndex < WRAPPED_TOTAL_SCREENS - 1) {
      navigateToScreen(screenIndex + 1, 'next');
    }
  }, [handleStartRewind, navigateToScreen, screenIndex]);

  const handlePrev = useCallback(() => {
    const now = performance.now();
    if (now < navLockUntilRef.current) return;
    if (screenIndex > 0) {
      navigateToScreen(screenIndex - 1, 'prev');
    }
  }, [navigateToScreen, screenIndex]);

  const handleSkip = useCallback(() => {
    if (wrapped2026Summary?.completedAt) {
      setGallerySnippetIndex(0);
      switchModeSmooth('GALLERY');
      if (gallerySnippets[0]) unlockAndPlay(gallerySnippets[0]);
      return;
    }
    navigateToScreen(WRAPPED_TOTAL_SCREENS - 1, 'next');
  }, [gallerySnippets, navigateToScreen, switchModeSmooth, unlockAndPlay, wrapped2026Summary?.completedAt]);

  const handleCompleteAndOpenGallery = useCallback(async () => {
    await markWrapped2026Completed();
    setGallerySnippetIndex(0);
    switchModeSmooth('GALLERY');
    if (gallerySnippets[0]) unlockAndPlay(gallerySnippets[0]);
  }, [gallerySnippets, markWrapped2026Completed, switchModeSmooth, unlockAndPlay]);

  const handleSaveTop50 = useCallback(async () => {
    if (isSavingPlaylist) return;
    setIsSavingPlaylist(true);
    try {
      await saveWrapped2026PlaylistAction();
    } finally {
      setIsSavingPlaylist(false);
    }
  }, [isSavingPlaylist, saveWrapped2026PlaylistAction]);

  const handleOpenTop50 = useCallback(() => {
    if (!currentUser || isExiting) return;
    stopSoundtrack();
    setIsExiting(true);
    const playlistId = `wrapped_2026_${currentUser.id}`;
    exitTimerRef.current = window.setTimeout(() => {
      setView({ type: 'PLAYLIST', id: playlistId });
    }, 300);
  }, [currentUser, isExiting, setView, stopSoundtrack]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleExit();
      } else if (e.key.toLowerCase() === 'm') {
        toggleMute();
      } else if (mode === 'STORY') {
        if (e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === ' ') {
          e.preventDefault();
          handleNext();
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
          e.preventDefault();
          handlePrev();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleExit, handleNext, handlePrev, mode, toggleMute]);

  // Mouse Wheel Vertical Navigation
  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (mode !== 'STORY') return;
      if (Math.abs(e.deltaY) < 4) return;

      const scrollable = findScrollableParent(e.target, stageRef.current);
      if (scrollable) {
        const atTop = scrollable.scrollTop <= 1;
        const atBottom = scrollable.scrollTop + scrollable.clientHeight >= scrollable.scrollHeight - 2;
        if ((e.deltaY < 0 && !atTop) || (e.deltaY > 0 && !atBottom)) {
          wheelAccumRef.current = 0;
          return;
        }
      }

      const now = performance.now();
      if (now < navLockUntilRef.current) {
        wheelAccumRef.current = 0;
        return;
      }

      wheelAccumRef.current += e.deltaY;
      if (wheelResetTimerRef.current !== null) {
        window.clearTimeout(wheelResetTimerRef.current);
      }
      wheelResetTimerRef.current = window.setTimeout(() => {
        wheelAccumRef.current = 0;
      }, 160);

      if (wheelAccumRef.current > 40) {
        wheelAccumRef.current = 0;
        handleNext();
      } else if (wheelAccumRef.current < -40) {
        wheelAccumRef.current = 0;
        handlePrev();
      }
    },
    [handleNext, handlePrev, mode]
  );

  // Touch Swipe Up / Down Navigation with TikTok-style live vertical pull & adjacent peek
  const handleTouchStart = useCallback((e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    const scrollable = findScrollableParent(e.target, stageRef.current);
    touchStartRef.current = { y: t.clientY, x: t.clientX, time: performance.now(), scrollable };
    setIsDragging(true);
  }, []);

  const handleTouchMove = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (!touchStartRef.current || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dy = t.clientY - touchStartRef.current.y;
      const dx = t.clientX - touchStartRef.current.x;
      if (Math.abs(dx) > Math.abs(dy) * 1.25) return;

      const sc = touchStartRef.current.scrollable;
      if (sc) {
        const atTop = sc.scrollTop <= 1;
        const atBottom = sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 2;
        if ((dy > 0 && !atTop) || (dy < 0 && !atBottom)) {
          setDragOffsetY(0);
          return;
        }
      }

      const atBounds = (screenIndex === 0 && dy > 0) || (screenIndex === WRAPPED_TOTAL_SCREENS - 1 && dy < 0);
      const factor = atBounds ? 0.24 : 0.72;
      const maxPull = atBounds ? 72 : 220;
      const offset = Math.max(-maxPull, Math.min(maxPull, dy * factor));
      setDragOffsetY(offset);
    },
    [screenIndex]
  );

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      setIsDragging(false);
      setDragOffsetY(0);
      const start = touchStartRef.current;
      touchStartRef.current = null;
      if (!start || e.changedTouches.length === 0) return;

      const t = e.changedTouches[0];
      const dy = t.clientY - start.y;
      const dx = t.clientX - start.x;
      if (Math.abs(dx) > Math.abs(dy) * 1.15) return;

      if (start.scrollable) {
        const atTop = start.scrollable.scrollTop <= 1;
        const atBottom =
          start.scrollable.scrollTop + start.scrollable.clientHeight >= start.scrollable.scrollHeight - 2;
        if ((dy > 0 && !atTop) || (dy < 0 && !atBottom)) return;
      }

      const elapsed = Math.max(16, performance.now() - start.time);
      const velocity = Math.abs(dy) / elapsed;
      if (dy < -42 || (dy < -22 && velocity > 0.32)) {
        handleNext();
      } else if (dy > 42 || (dy > 22 && velocity > 0.32)) {
        handlePrev();
      }
    },
    [handleNext, handlePrev]
  );

  const overlayAnimClass = isExiting ? 'wrapped-overlay-exit' : 'wrapped-overlay-enter';

  if (!wrapped2026Summary) {
    return (
      <div className={`fixed inset-0 z-[180] h-[100dvh] bg-[#070709] text-white flex flex-col items-center justify-center p-6 overflow-hidden ${overlayAnimClass}`}>
        <img
          src={wrappedChromeArt}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full object-cover object-right opacity-25"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,transparent_0%,#070709_78%)]"
        />
        <div className="relative z-10 flex flex-col items-center">
          <div className="w-16 h-16 rounded-md bg-[#0C0D12] flex items-center justify-center mb-5 relative shadow-[5px_5px_0_#2563EB]">
            <div className="absolute inset-1 rounded-full border-2 border-transparent border-t-[#D9FF00] animate-spin" />
            <Disc size={24} className="text-[#D9FF00]" />
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-black uppercase tracking-[-0.03em] text-center bg-gradient-to-b from-white via-zinc-100 to-zinc-400 bg-clip-text text-transparent">
            {isEn ? 'Building your Huevify Wrapped 2026' : 'Собираем ваш Huevify Wrapped 2026'}
          </h2>
          <p className="mt-2.5 text-sm text-zinc-300 text-center max-w-sm">
            {isWrapped2026Loading
              ? (isEn
                  ? 'Analyzing your plays from Sep 10 — Dec 14, 2026 and crafting soundtrack chapters...'
                  : 'Анализируем прослушивания за 10 сен — 14 дек 2026 и подбираем главы саундтрека...')
              : (isEn ? 'Preparing your season recap...' : 'Подготавливаем итоги сезона...')}
          </p>
          <button
            type="button"
            onClick={handleExit}
            className="mt-6 min-h-[44px] px-5 py-2 -rotate-1 hover:rotate-0 bg-[#D9FF00] text-[#070709] shadow-[4px_4px_0_#2563EB] text-xs font-extrabold uppercase tracking-wider transition"
          >
            {isEn ? 'Back to Huevify' : 'Вернуться в Huevify'}
          </button>
        </div>
      </div>
    );
  }

  if (mode === 'GALLERY') {
    return (
      <div className={`fixed inset-0 z-[180] h-[100dvh] bg-[#070709] ${overlayAnimClass}`}>
        <div key={`gallery-${modeSeq}`} className={`w-full h-full ${modeSeq > 0 ? 'wrapped-mode-reveal' : ''}`}>
          <Wrapped2026Gallery
            summary={wrapped2026Summary}
            top50Playlist={top50Playlist}
            isSavingPlaylist={isSavingPlaylist}
            isEn={isEn}
            activeSnippet={activeSnippet}
            snippetIndex={safeGalleryIdx}
            totalSnippets={gallerySnippets.length}
            isPlayingSnippet={isPlayingSnippet}
            isMuted={isMuted}
            volume={volume}
            onToggleMute={() => {
              if (!isPlayingSnippet && activeSnippet) {
                unlockAndPlay(activeSnippet);
              } else {
                toggleMute();
              }
            }}
            onNextSnippet={() => {
              if (gallerySnippets.length === 0) return;
              const nextIdx = (safeGalleryIdx + 1) % gallerySnippets.length;
              setGallerySnippetIndex(nextIdx);
              unlockAndPlay(gallerySnippets[nextIdx]);
            }}
            onSetVolume={setVolume}
            onRewatchStory={() => {
              setOutgoingScreenIndex(null);
              setTransitionSeq(0);
              setNavDirection('next');
              setScreenIndex(0);
              switchModeSmooth('STORY');
            }}
            onSaveTop50Playlist={handleSaveTop50}
            onOpenTop50Playlist={handleOpenTop50}
            onExit={handleExit}
          />
        </div>
      </div>
    );
  }

  const peekIndex =
    dragOffsetY < -10 && screenIndex < WRAPPED_TOTAL_SCREENS - 1
      ? screenIndex + 1
      : dragOffsetY > 10 && screenIndex > 0
      ? screenIndex - 1
      : null;

  const dragScale = isDragging && dragOffsetY !== 0 ? Math.max(0.955, 1 - Math.abs(dragOffsetY) * 0.00022) : 1;

  // Keep slide entrance class invariant once transitionSeq > 0 so clearing outgoingScreenIndex never replays animation
  const activeSlideAnimClass =
    transitionSeq > 0
      ? navDirection === 'next'
        ? 'wrapped-slide-in-next'
        : 'wrapped-slide-in-prev'
      : modeSeq > 0
      ? 'wrapped-mode-reveal'
      : '';

  return (
    <div
      ref={stageRef}
      onWheel={handleWheel}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className={`fixed inset-0 z-[180] h-[100dvh] w-full bg-[#070709] text-white flex flex-col overflow-hidden select-none touch-pan-x ${overlayAnimClass}`}
    >
      {/* Signature 3D Liquid Chrome + Holographic CD Artwork Backdrop (matching Banner) */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <img
          src={wrappedChromeArt}
          alt=""
          className={`h-full w-full object-cover transition-all duration-1000 ease-out ${
            screenIndex === 0
              ? 'object-right md:object-[74%_44%] opacity-70 sm:opacity-80'
              : 'object-right opacity-[0.22] sm:opacity-[0.28]'
          }`}
        />
        {/* Directional obsidian scrims matching banner contrast */}
        <div
          className="absolute inset-0"
          style={{
            background:
              screenIndex === 0
                ? 'linear-gradient(90deg, #070709 0%, rgba(7,7,9,0.88) 46%, rgba(7,7,9,0.28) 100%)'
                : 'linear-gradient(90deg, #070709 0%, rgba(7,7,9,0.88) 58%, rgba(7,7,9,0.62) 100%)',
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#070709] via-transparent to-[#070709]/80" />

        {/* Subtle Cobalt / Acid / Emerald atmospheric tint */}
        <div
          className="absolute inset-0 transition-opacity duration-1000"
          style={{
            background:
              screenIndex % 3 === 0
                ? 'radial-gradient(circle at 82% 28%, rgba(37,99,235,0.24), transparent 46%), radial-gradient(circle at 18% 82%, rgba(217,255,0,0.12), transparent 42%)'
                : screenIndex % 3 === 1
                ? 'radial-gradient(circle at 80% 72%, rgba(217,255,0,0.15), transparent 45%), radial-gradient(circle at 16% 24%, rgba(37,99,235,0.2), transparent 45%)'
                : 'radial-gradient(circle at 76% 30%, rgba(30,215,96,0.16), transparent 46%), radial-gradient(circle at 22% 76%, rgba(37,99,235,0.2), transparent 46%)',
          }}
        />

        {/* Banner chrome diagonal beam */}
        <div className="absolute -top-12 right-[18%] h-[140%] w-px rotate-[18deg] bg-gradient-to-b from-transparent via-white/15 to-transparent" />

        {/* Subtle blurred track cover accent only at far corner */}
        {activeSnippet?.cover && screenIndex > 0 && (
          <img
            src={activeSnippet.cover}
            alt=""
            className="absolute -left-24 -bottom-24 w-80 h-80 rounded-full object-cover opacity-[0.14] blur-[80px] transition-opacity duration-1000"
          />
        )}

        {/* Signature right-edge Y2K wireframe numeral & 4-point acid starburst */}
        <div
          className="hidden sm:block absolute right-7 bottom-8 font-display font-black leading-none tracking-[-0.06em] text-[6.5rem] md:text-[8.5rem] text-transparent opacity-[0.12]"
          style={{ WebkitTextStroke: '1.5px rgba(255,255,255,0.42)' }}
        >
          {String(screenIndex + 1).padStart(2, '0')}
        </div>
        <svg
          viewBox="0 0 80 80"
          className="hidden sm:block absolute right-7 bottom-10 w-8 h-8 text-[#D9FF00] opacity-70"
        >
          <path fill="currentColor" d="M40 0 L45 35 L80 40 L45 45 L40 80 L35 45 L0 40 L35 35 Z" />
        </svg>
      </div>

      {/* Top 23-Segment Sharp Progress Bar & Editorial Controls */}
      <header className="relative z-20 px-3 sm:px-6 pt-2.5 sm:pt-3.5 pb-1.5 space-y-2 shrink-0">
        <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${WRAPPED_TOTAL_SCREENS}, minmax(0, 1fr))` }}>
          {Array.from({ length: WRAPPED_TOTAL_SCREENS }, (_, idx) => (
            <button
              key={idx}
              type="button"
              aria-label={isEn ? `Screen ${idx + 1}` : `Экран ${idx + 1}`}
              onClick={() => {
                if (idx === screenIndex) return;
                if (idx > 0) unlockAndPlay(wrapped2026Summary.soundtrackSnippets?.[String(idx + 1)] || activeSnippet);
                navigateToScreen(idx, idx > screenIndex ? 'next' : 'prev');
              }}
              className="py-1 group cursor-pointer"
            >
              <span
                className={`block h-[3px] transition-all duration-300 ${
                  idx < screenIndex
                    ? 'bg-white/85'
                    : idx === screenIndex
                    ? 'bg-[#D9FF00] shadow-[0_0_10px_rgba(217,255,0,0.85)]'
                    : 'bg-white/20 group-hover:bg-white/40'
                }`}
              />
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2.5">
          {/* Active Soundtrack Chapter / Editorial Index */}
          <div className="flex items-center gap-2.5 min-w-0">
            {activeSnippet ? (
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-7 h-7 rounded-sm overflow-hidden bg-zinc-900 shrink-0 shadow-md transition-all duration-300 ${
                    isPlayingSnippet && !isMuted ? 'ring-1 ring-[#D9FF00] shadow-[2px_2px_0_#2563EB]' : ''
                  }`}
                >
                  {activeSnippet.cover && (
                    <img src={activeSnippet.cover} alt="" className="w-full h-full object-cover" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-white truncate max-w-[140px] sm:max-w-[240px]">
                    {activeSnippet.title}
                  </div>
                  <div className="text-[10px] text-zinc-400 truncate max-w-[140px] sm:max-w-[240px]">
                    {activeSnippet.artist}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-300">
                <span className="text-[#D9FF00] font-extrabold">01</span>
                <span className="text-zinc-500">·</span>
                <span>HUEVIFY EDITION</span>
                <span className="hidden sm:inline text-zinc-500">·</span>
                <span className="hidden sm:inline text-zinc-400">WRAPPED 2026</span>
              </div>
            )}
          </div>

          {/* Crisp Editorial Controls matching Banner aesthetics */}
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="hidden sm:inline font-sans font-semibold text-[11px] text-zinc-300 tabular-nums mr-1.5">
              <span className="text-[#D9FF00]">{String(screenIndex + 1).padStart(2, '0')}</span>
              <span className="text-zinc-600 mx-0.5">/</span>
              {WRAPPED_TOTAL_SCREENS}
            </span>

            <div className="hidden md:flex items-center gap-2 mr-0.5 px-2.5 py-1.5 bg-[#0D0F14]/90 border border-white/10 rounded-md">
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={e => setVolume(Number(e.target.value))}
                aria-label={isEn ? 'Wrapped soundtrack volume' : 'Громкость саундтрека Wrapped'}
                className="w-16 accent-[#D9FF00] cursor-pointer"
              />
            </div>

            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? (isEn ? 'Unmute' : 'Включить звук') : (isEn ? 'Mute' : 'Выключить звук')}
              className="min-h-[38px] min-w-[38px] px-2 bg-[#0D0F14]/90 hover:bg-[#171B24] border border-white/12 rounded-md flex items-center justify-center transition"
            >
              {isMuted ? <VolumeX size={16} className="text-zinc-400" /> : <Volume2 size={16} className="text-[#D9FF00]" />}
            </button>

            {screenIndex < WRAPPED_TOTAL_SCREENS - 1 && (
              <button
                type="button"
                onClick={handleSkip}
                className="min-h-[38px] px-3 bg-[#0D0F14]/90 hover:bg-[#D9FF00] hover:text-[#070709] border border-white/12 hover:border-[#D9FF00] rounded-md text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider transition"
              >
                {wrapped2026Summary.completedAt
                  ? (isEn ? 'Gallery' : 'Галерея')
                  : (isEn ? 'Skip to recap' : 'К итогам')}
              </button>
            )}

            <button
              type="button"
              onClick={handleExit}
              aria-label={isEn ? 'Exit Wrapped' : 'Выйти из Wrapped'}
              className="min-h-[38px] min-w-[38px] bg-[#0D0F14]/90 hover:bg-white hover:text-[#070709] border border-white/12 rounded-md flex items-center justify-center transition"
            >
              <X size={17} />
            </button>
          </div>
        </div>
      </header>

      {/* TikTok-style Vertical Dual-Slide Stage (single-trigger incoming + outgoing push) */}
      <main className="relative z-10 flex-1 min-h-0 overflow-hidden">
        {/* Outgoing Slide Layer */}
        {outgoingScreenIndex !== null && (
          <div
            key={`out-${transitionSeq}-${outgoingScreenIndex}`}
            className={`absolute inset-0 px-4 sm:px-8 pb-4 pt-1 flex flex-col justify-center ${
              navDirection === 'next' ? 'wrapped-slide-out-next' : 'wrapped-slide-out-prev'
            }`}
          >
            <Wrapped2026ScreenView
              screenIndex={outgoingScreenIndex}
              isActiveSlide={false}
              summary={wrapped2026Summary}
              top50Playlist={top50Playlist}
              isSavingPlaylist={isSavingPlaylist}
              onStartRewind={handleStartRewind}
              onNext={handleNext}
              onSaveTop50Playlist={handleSaveTop50}
              onOpenTop50Playlist={handleOpenTop50}
              onCompleteAndOpenGallery={handleCompleteAndOpenGallery}
              onOpenGalleryDirectly={() => {
                setGallerySnippetIndex(0);
                switchModeSmooth('GALLERY');
                if (gallerySnippets[0]) unlockAndPlay(gallerySnippets[0]);
              }}
            />
          </div>
        )}

        {/* Active / Incoming Slide Layer */}
        <div
          className={`absolute inset-0 ${
            isDragging ? 'transition-none' : 'transition-transform duration-300 ease-out'
          }`}
          style={
            dragOffsetY !== 0
              ? { transform: `translate3d(0, ${dragOffsetY}px, 0) scale(${dragScale})` }
              : undefined
          }
        >
          <div
            key={`in-${transitionSeq}-${screenIndex}`}
            className={`w-full h-full px-4 sm:px-8 pb-4 pt-1 flex flex-col justify-center ${activeSlideAnimClass}`}
          >
            <Wrapped2026ScreenView
              screenIndex={screenIndex}
              isActiveSlide={true}
              summary={wrapped2026Summary}
              top50Playlist={top50Playlist}
              isSavingPlaylist={isSavingPlaylist}
              onStartRewind={handleStartRewind}
              onNext={handleNext}
              onSaveTop50Playlist={handleSaveTop50}
              onOpenTop50Playlist={handleOpenTop50}
              onCompleteAndOpenGallery={handleCompleteAndOpenGallery}
              onOpenGalleryDirectly={() => {
                setGallerySnippetIndex(0);
                switchModeSmooth('GALLERY');
                if (gallerySnippets[0]) unlockAndPlay(gallerySnippets[0]);
              }}
            />
          </div>
        </div>

        {/* Adjacent Touch Drag Peek Layer */}
        {peekIndex !== null && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 px-4 sm:px-8 pb-4 pt-1 flex flex-col justify-center opacity-80"
            style={{
              transform:
                dragOffsetY < 0
                  ? `translate3d(0, calc(100% + ${dragOffsetY}px), 0)`
                  : `translate3d(0, calc(-100% + ${dragOffsetY}px), 0)`,
            }}
          >
            <Wrapped2026ScreenView
              screenIndex={peekIndex}
              isActiveSlide={false}
              summary={wrapped2026Summary}
              top50Playlist={top50Playlist}
              isSavingPlaylist={isSavingPlaylist}
              onStartRewind={handleStartRewind}
              onNext={handleNext}
              onSaveTop50Playlist={handleSaveTop50}
              onOpenTop50Playlist={handleOpenTop50}
              onCompleteAndOpenGallery={handleCompleteAndOpenGallery}
              onOpenGalleryDirectly={() => {}}
            />
          </div>
        )}
      </main>
    </div>
  );
};
