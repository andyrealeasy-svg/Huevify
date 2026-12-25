import React, { useState, useEffect } from 'react';
import { useStore } from '../context/StoreContext.tsx';
import { 
  ChevronDown, Play, Pause, SkipBack, SkipForward, Repeat, Shuffle, 
  Heart, Plus, ListMusic, Volume, Volume1, Volume2, VolumeX,
  MoreVertical, Mic2, Maximize2
} from './Icons.tsx';
import { ExplicitBadge } from './ExplicitBadge.tsx';
import { PlayMode, Track } from '../types.ts';
import { extractColorFromImage, getCachedColor, getHashPalette, ExtractedColors } from '../utils/colorExtractor.ts';
import { TrackMenuModal } from './TrackMenuModal.tsx';
import { SmartImage } from './SmartImage.tsx';
import { SnowfallOverlay } from './SnowfallOverlay.tsx';
import { useSmoothPlaybackProgress } from '../hooks/useSmoothPlaybackProgress.ts';
import { AboutArtistCard } from './AboutArtistCard.tsx';

const formatTime = (seconds: number) => {
    if (!seconds) return "0:00";
    const min = Math.floor(seconds / 60);
    const sec = Math.floor(seconds % 60);
    return `${min}:${sec.toString().padStart(2, '0')}`;
};

export const FullScreenPlayer = () => {
  const { 
    isMobilePlayerOpen, setMobilePlayerOpen, currentTrack, isPlaying, 
    togglePlay, nextTrack, prevTrack, progress, duration, seek, getPlaybackSnapshot,
    playMode, toggleRepeat, isLiked, toggleLike, openAddToPlaylist,
    isShuffle, toggleShuffle, volume, setVolume, goToArtist, getTrackCover,
    albums, playlists, removeFromPlaylist, playNext, setView, view,
    currentUser, showNotification, tracks, appSettings, setFullScreenLyricsOpen
  } = useStore();

  const isEn = appSettings?.language === 'English';
  const isLiquidGlass = appSettings?.liquidGlassNav !== false;
  const isNewYearEnabled = appSettings?.newYearThemeEnabled !== false;

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [menuView, setMenuView] = useState<'main' | 'artists' | 'remove_playlist'>('main');
  const [isSeeking, setIsSeeking] = useState(false);

  const {
    fillScaleRef,
    fillMaskRef,
    fillCounterRef,
    thumbTrackRef,
    setSeeking,
    notifySeekTarget,
  } = useSmoothPlaybackProgress({
    getPlaybackSnapshot,
    isPlaying,
    trackId: currentTrack?.id,
    fallbackProgress: progress,
    duration,
    active: isMobilePlayerOpen && Boolean(currentTrack),
    variantKey: isNewYearEnabled,
  });

  const cover = currentTrack ? getTrackCover(currentTrack) : '';
  const prevVolumeRef = React.useRef(volume > 0 ? volume : 1);

  const toggleMute = () => {
    if (volume > 0) {
      prevVolumeRef.current = volume;
      setVolume(0);
    } else {
      setVolume(prevVolumeRef.current || 1);
    }
  };

  const [palette, setPalette] = useState<ExtractedColors>(() => {
    if (cover) {
      const cached = getCachedColor(cover);
      if (cached) return cached;
    }
    return currentTrack ? getHashPalette(currentTrack.id || currentTrack.title) : {
      primary: 'rgb(55, 65, 81)',
      dark: 'rgb(15, 18, 25)',
      gradient: 'linear-gradient(180deg, #2b3040 0%, #171b24 45%, #0f1117 75%, #08090c 100%)',
      glow: 'radial-gradient(circle at 50% 32%, rgba(65, 75, 95, 0.45) 0%, transparent 68%)',
      rgb: [43, 48, 64]
    };
  });

  useEffect(() => {
    if (!isMobilePlayerOpen) {
      setIsMenuOpen(false);
      setMenuView('main');
    }
  }, [isMobilePlayerOpen, currentTrack?.id]);

  useEffect(() => {
    if (!cover) return;
    let isCancelled = false;

    const cached = getCachedColor(cover);
    if (cached) {
      setPalette(cached);
      return;
    }

    extractColorFromImage(cover, currentTrack?.id || currentTrack?.title || '').then(colors => {
      if (!isCancelled) {
        setPalette(colors);
      }
    });

    return () => {
      isCancelled = true;
    };
  }, [cover, currentTrack?.id]);

  // Active lyrics calculations
  const syncedLyrics = currentTrack?.syncedLyrics || [];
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

  // Smooth sliding preview refs & state (Hooks MUST be before any return statement)
  const previewContainerRef = React.useRef<HTMLDivElement | null>(null);
  const lineRefs = React.useRef<(HTMLParagraphElement | null)[]>([]);
  const [previewTranslateY, setPreviewTranslateY] = useState(0);

  useEffect(() => {
    lineRefs.current = [];
    setPreviewTranslateY(0);
  }, [currentTrack?.id]);

  useEffect(() => {
    if (!hasSyncedLyrics) return;
    if (activeIndex >= 0 && lineRefs.current[activeIndex] && previewContainerRef.current) {
      const activeEl = lineRefs.current[activeIndex];
      const container = previewContainerRef.current;
      if (activeEl && container) {
        const targetOffset = activeEl.offsetTop - (container.clientHeight / 2) + (activeEl.clientHeight / 2);
        setPreviewTranslateY(Math.max(0, targetOffset));
      }
    } else if (activeIndex < 0) {
      setPreviewTranslateY(0);
    }
  }, [activeIndex, hasSyncedLyrics]);

  if (!currentTrack) return null;

  const getTrackArtists = (track: Track): string[] => {
    const result: string[] = [];
    const seen = new Set<string>();

    const add = (name?: string) => {
      if (!name) return;
      const parts = name.split(/\s*,\s*|\s+&\s+|\s+feat\.?\s+|\s+ft\.?\s+|\s+with\s+/i).map(s => s.trim()).filter(Boolean);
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
    return result.length > 0 ? result : (track.artist ? [track.artist] : []);
  };

  const allArtists = getTrackArtists(currentTrack);

  const handleToggleLike = () => {
    if (!currentTrack) return;
    const liked = isLiked(currentTrack.id);
    toggleLike(currentTrack.id);
    showNotification(liked ? (isEn ? 'Removed from liked songs' : 'Удалено из любимых треков') : (isEn ? 'Added to liked songs' : 'Добавлено в любимые треки'), 'success');
    setIsMenuOpen(false);
  };

  const handleAddToPlaylist = () => {
    if (!currentTrack) return;
    setIsMenuOpen(false);
    openAddToPlaylist(currentTrack.id);
  };

  const handleRemoveFromPlaylist = () => {
    if (!currentTrack) return;
    const userPlaylistsWithTrack = playlists.filter(p => {
      if (p.isSystem || p.id.startsWith('liked') || p.id === 'liked') return false;
      const isOwner = currentUser ? p.ownerId === currentUser.id : (!p.ownerId || p.ownerId === 'guest');
      return isOwner && p.tracks && p.tracks.includes(currentTrack.id);
    });

    if (view.type === 'PLAYLIST' && (view as any).id) {
      const curPl = userPlaylistsWithTrack.find(p => p.id === (view as any).id);
      if (curPl) {
        removeFromPlaylist(curPl.id, currentTrack.id);
        showNotification(isEn ? `Track removed from "${curPl.name}"` : `Трек удален из плейлиста "${curPl.name}"`, 'success');
        setIsMenuOpen(false);
        return;
      }
    }

    if (userPlaylistsWithTrack.length === 0) {
      showNotification(isEn ? 'Track not found in your playlists' : 'Трек не найден в ваших плейлистах', 'info');
      setIsMenuOpen(false);
    } else if (userPlaylistsWithTrack.length === 1) {
      removeFromPlaylist(userPlaylistsWithTrack[0].id, currentTrack.id);
      showNotification(isEn ? `Track removed from "${userPlaylistsWithTrack[0].name}"` : `Трек удален из плейлиста "${userPlaylistsWithTrack[0].name}"`, 'success');
      setIsMenuOpen(false);
    } else {
      setMenuView('remove_playlist');
    }
  };

  const handlePlayNext = () => {
    if (!currentTrack) return;
    playNext(currentTrack);
    showNotification(isEn ? 'Track will play next' : 'Трек будет включен следующим', 'success');
    setIsMenuOpen(false);
  };

  const handleOpenAlbum = () => {
    if (!currentTrack) return;
    const album = albums.find(a => a.trackIds && a.trackIds.includes(currentTrack.id));
    if (album) {
      setIsMenuOpen(false);
      setMobilePlayerOpen(false);
      setView({ type: 'ALBUM', id: album.id });
      return;
    }
    const fallbackAlbum = albums.find(a => 
      (currentTrack.album && a.title.toLowerCase() === currentTrack.album.toLowerCase()) ||
      (a.title.toLowerCase() === currentTrack.title.toLowerCase())
    );
    if (fallbackAlbum) {
      setIsMenuOpen(false);
      setMobilePlayerOpen(false);
      setView({ type: 'ALBUM', id: fallbackAlbum.id });
    } else {
      showNotification(isEn ? 'Album not found for this track' : 'Альбом для этого трека не найден', 'info');
    }
  };

  const handleGoToArtistClick = () => {
    if (!currentTrack) return;
    const trackArtists = getTrackArtists(currentTrack);
    if (trackArtists.length > 1) {
      setMenuView('artists');
    } else {
      const target = trackArtists[0] || currentTrack.artist;
      setIsMenuOpen(false);
      setMobilePlayerOpen(false);
      goToArtist(target);
    }
  };

  const handleSelectArtist = (artistName: string) => {
    setIsMenuOpen(false);
    setMobilePlayerOpen(false);
    goToArtist(artistName);
  };

  return (
    <div 
        id="fullscreen-player"
        className={`fixed inset-0 z-[60] flex flex-col p-5 sm:p-6 transition-transform duration-300 ease-in-out md:hidden overflow-y-auto overflow-x-hidden overscroll-y-contain overscroll-x-none ${isMobilePlayerOpen ? 'translate-y-0' : 'translate-y-[100%]'}`}
        style={{
          background: palette.gradient,
          transition: 'background 0.6s cubic-bezier(0.2, 0.8, 0.2, 1), transform 0.3s ease-in-out'
        }}
    >
      {/* Ambient Radial Glow matching the cover art */}
      <div 
        className="fixed inset-0 pointer-events-none transition-all duration-700 opacity-60"
        style={{
          background: palette.glow
        }}
      />

      {/* Gentle falling snow on the fullscreen player background */}
      {isMobilePlayerOpen && isNewYearEnabled && <SnowfallOverlay mode="fullscreen" />}

      <div className="relative z-10 flex flex-col min-h-[calc(100vh-48px)] justify-between max-w-md mx-auto w-full min-w-0">
        {/* Header */}
        <div className="flex justify-between items-center mb-4">
          <button 
            onClick={() => setMobilePlayerOpen(false)} 
            className={`transition active:scale-90 ${
              isLiquidGlass 
                ? 'w-10 h-10 rounded-full bg-white/[0.12] backdrop-blur-xl border border-white/20 flex items-center justify-center text-white shadow-[0_4px_12px_rgba(0,0,0,0.25),inset_0_1px_0_rgba(255,255,255,0.3)]' 
                : 'text-white hover:opacity-80'
            }`} 
            aria-label="Close player"
          >
            <ChevronDown size={28} />
          </button>
          
          <span className={`text-[11px] font-bold tracking-widest uppercase transition-all ${
            isLiquidGlass
              ? 'px-3.5 py-1 rounded-full bg-white/[0.08] backdrop-blur-md border border-white/15 text-white/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
              : 'text-white/90'
          }`}>
            Now Playing
          </span>

          <button 
            className={`transition active:scale-90 ${
              isLiquidGlass 
                ? 'w-10 h-10 rounded-full bg-white/[0.12] backdrop-blur-xl border border-white/20 flex items-center justify-center text-white shadow-[0_4px_12px_rgba(0,0,0,0.25),inset_0_1px_0_rgba(255,255,255,0.3)]' 
                : 'text-white hover:opacity-80 p-1.5 -mr-1.5 rounded-full hover:bg-white/10 active:bg-white/20'
            }`} 
            onClick={() => { setMenuView('main'); setIsMenuOpen(true); }} 
            aria-label="Track options"
          >
            <MoreVertical size={20} />
          </button>
        </div>

        {/* Cover Art */}
        <div className="flex-1 flex items-center justify-center my-auto min-h-0 py-2 sm:py-3 w-full">
          <div 
            className="w-full aspect-square rounded-2xl overflow-hidden transition-all duration-500"
            style={{
              boxShadow: `0 24px 50px -12px rgba(0,0,0,0.8), 0 10px 32px -8px ${palette.primary}`
            }}
          >
            <SmartImage 
              src={cover}
              useThumb={false}
              priority={true}
              alt={currentTrack.title} 
              className="w-full h-full object-cover" 
              onLoad={() => {
                if (!getCachedColor(cover)) {
                  extractColorFromImage(cover, currentTrack?.id || currentTrack?.title || '').then(setPalette);
                }
              }}
            />
          </div>
        </div>

        {/* Track Info */}
        <div className="flex justify-between items-center mt-4 mb-4">
          <div className="flex flex-col overflow-hidden mr-4 min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-2xl font-bold text-white truncate marquee">{currentTrack.title}</h2>
              {currentTrack.explicit && <ExplicitBadge size="md" />}
            </div>
            <div className="text-lg text-white/80 truncate">
                {allArtists.map((a, i) => (
                    <span key={a}>
                        {i > 0 && ", "}
                        <span 
                          onClick={() => { setMobilePlayerOpen(false); goToArtist(a); }} 
                          className="underline decoration-transparent hover:decoration-white/60 cursor-pointer transition"
                        >
                            {a}
                        </span>
                    </span>
                ))}
            </div>
          </div>
          <button 
              onClick={() => toggleLike(currentTrack.id)}
              className={`${isLiked(currentTrack.id) ? 'text-primary' : 'text-white'} hover:scale-105 transition`}
              aria-label="Like track"
          >
              <Heart size={32} fill={isLiked(currentTrack.id) ? 'currentColor' : 'none'} />
          </button>
        </div>

        {/* Progress */}
        <div className="mb-4 -mx-5 px-5 sm:-mx-6 sm:px-6 overflow-x-clip">
          <div className={`w-full rounded-full relative group ${
            isNewYearEnabled ? 'h-2 bg-white/20 border border-white/10 mb-2.5' : 'h-1 bg-white/20 mb-2'
          }`}>
            <input
              type="range"
              min={0}
              max={duration || 100}
              step={0.01}
              value={progress}
              onPointerDown={() => {
                setIsSeeking(true);
                setSeeking(true);
              }}
              onPointerUp={() => {
                setIsSeeking(false);
                setSeeking(false);
              }}
              onPointerCancel={() => {
                setIsSeeking(false);
                setSeeking(false);
              }}
              onTouchStart={() => {
                setIsSeeking(true);
                setSeeking(true);
              }}
              onTouchEnd={() => {
                setIsSeeking(false);
                setSeeking(false);
              }}
              onChange={(e) => {
                const nextTime = Number(e.target.value);
                notifySeekTarget(nextTime);
                seek(nextTime);
              }}
              className={`absolute left-0 w-full opacity-0 cursor-pointer z-20 ${
                isNewYearEnabled ? '-top-3 -bottom-3' : '-top-2 -bottom-2'
              }`}
            />
            {isNewYearEnabled ? (
              <>
                <div className="relative h-full w-full rounded-full overflow-hidden">
                  <div
                    ref={fillMaskRef}
                    className="h-full w-full overflow-hidden rounded-r-full will-change-transform"
                  >
                    <div
                      ref={fillCounterRef}
                      className="h-full w-full will-change-transform"
                      style={{
                        backgroundImage:
                          'repeating-linear-gradient(135deg, #dc2626 0px, #dc2626 6px, #ffffff 6px, #ffffff 12px)',
                      }}
                    />
                  </div>
                </div>
                {/* Red-and-white striped candy cane thumb driven by GPU translate3d */}
                <div className="pointer-events-none absolute -inset-y-6 -inset-x-4 z-10 overflow-hidden">
                  <div className="relative w-full h-full px-4">
                    <div
                      ref={thumbTrackRef}
                      className="relative w-full h-full will-change-transform"
                    >
                      <div
                        className={`absolute left-0 top-1/2 -translate-x-1/2 -translate-y-[58%] w-7 h-8 transition-transform duration-150 ease-out ${
                          isSeeking ? 'scale-125 -rotate-6' : 'scale-100 rotate-0'
                        }`}
                      >
                    <svg viewBox="0 0 28 36" className="w-full h-full overflow-visible" aria-hidden="true">
                      <defs>
                        <pattern
                          id="fsp-thumb-cane-stripes"
                          width="8"
                          height="8"
                          patternUnits="userSpaceOnUse"
                          patternTransform="rotate(38)"
                        >
                          <rect width="8" height="8" fill="#ffffff" />
                          <rect x="0" y="0" width="4" height="8" fill="#dc2626" />
                        </pattern>
                      </defs>
                      <g transform="rotate(-10 14 20)">
                        {/* Crisp crimson contour for readability over any cover */}
                        <path
                          d="M11,32 L11,13 C11,6.5 21,6.5 21,12.5 L21,15"
                          fill="none"
                          stroke="#7f1d1d"
                          strokeWidth="7.4"
                          strokeLinecap="round"
                        />
                        {/* Red-and-white striped candy cane body */}
                        <path
                          d="M11,32 L11,13 C11,6.5 21,6.5 21,12.5 L21,15"
                          fill="none"
                          stroke="url(#fsp-thumb-cane-stripes)"
                          strokeWidth="5.4"
                          strokeLinecap="round"
                        />
                        {/* Glossy candy shine highlight */}
                        <path
                          d="M9.6,29 L9.6,13 C9.6,8.5 16.5,7.6 19.2,10.5"
                          fill="none"
                          stroke="#ffffff"
                          strokeWidth="1.15"
                          strokeLinecap="round"
                          opacity="0.7"
                        />
                      </g>
                    </svg>
                      </div>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="h-full w-full rounded-full overflow-hidden">
                  <div
                    ref={fillScaleRef}
                    className="h-full w-full bg-white rounded-full will-change-transform"
                  />
                </div>
                <div className="pointer-events-none absolute -inset-y-4 -inset-x-3 z-10 overflow-hidden">
                  <div className="relative w-full h-full px-3">
                    <div
                      ref={thumbTrackRef}
                      className="relative w-full h-full will-change-transform"
                    >
                      <div
                        className={`absolute left-0 h-3 w-3 bg-white rounded-full top-1/2 -translate-x-1/2 -translate-y-1/2 shadow-md transition-transform duration-150 ${
                          isSeeking ? 'scale-125' : 'scale-100'
                        }`}
                      />
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
          <div className="flex justify-between text-xs text-white/70 font-medium tabular-nums">
            <span>{formatTime(progress)}</span>
            <span>{formatTime(duration)}</span>
          </div>
        </div>

        {/* Controls */}
        <div className="flex justify-between items-center mb-6">
          <button 
              onClick={toggleShuffle}
              className={`${isShuffle ? 'text-primary' : 'text-white/70 hover:text-white'} transition`}
              aria-label="Shuffle"
          >
            <Shuffle size={24} />
          </button>
          
          <button onClick={prevTrack} className="text-white hover:scale-110 active:scale-95 transition" aria-label="Previous track">
            <SkipBack size={36} fill="currentColor" />
          </button>
          
          <button 
            onClick={togglePlay} 
            className={`relative w-16 h-16 rounded-full flex items-center justify-center overflow-visible transition active:scale-90 ${
              isLiquidGlass
                ? 'bg-white/90 text-black shadow-[0_10px_28px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.8)] border border-white/50 backdrop-blur-md'
                : 'bg-white text-black shadow-lg hover:scale-105 active:scale-95'
            }`}
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <Pause size={30} fill="currentColor" /> : <Play size={30} fill="currentColor" className="ml-1" />}

            {isNewYearEnabled && (
              <>
                {/* Snow cap anchored inside the button, hugging the top curve of the 64x64 circle */}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 64 64"
                  className="pointer-events-none absolute -inset-[1px] w-[calc(100%+2px)] h-[calc(100%+2px)] overflow-visible z-10"
                >
                  <path
                    d="M6.5,16 C8.5,7 19,-3 32.5,-3 C42,-3 49.5,2 53.5,9.5 C50,12 46.5,10 42.5,10 C38.5,10 36,12 31.5,10.5 C27,9 23.5,12.5 19,11.5 C14.5,10.5 11.5,15.5 6.5,16 Z"
                    fill="#cde2f8"
                  />
                  <path
                    d="M8.5,14 C10.5,6 20,-1.8 32.5,-1.8 C41.5,-1.8 48.5,2.6 52,8.8 C48.8,10.6 46,8.8 42.2,8.8 C38.2,8.8 35.8,10.5 31.5,9.2 C27.2,7.8 23.5,10.8 19.2,10 C15,9.2 12,13.2 8.5,14 Z"
                    fill="#ffffff"
                  />
                </svg>

                {/* Holly & pine sprig with red berries anchored inside the button at top-right */}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 36 36"
                  className="pointer-events-none absolute -top-2.5 -right-3 w-9 h-9 z-20"
                >
                  <path d="M18,19 L30,11 M20,21 L32,19 M16,17 L21,5" stroke="#166534" strokeWidth="2.4" strokeLinecap="round" />
                  <path d="M18,19 L27,13 M20,20.5 L29,19 M16.5,16.5 L20,8" stroke="#22c55e" strokeWidth="1.2" strokeLinecap="round" opacity="0.85" />
                  <path d="M17,18 C11,16 7,11 8,7 C12,8 17,11 18,17 Z" fill="#15803d" stroke="#052e16" strokeWidth="0.8" />
                  <path d="M19,19 C23,24 23,30 19,33 C16,29 15,24 18,19 Z" fill="#16a34a" stroke="#052e16" strokeWidth="0.8" />
                  <path d="M12,11 L16.5,16" stroke="#86efac" strokeWidth="0.8" strokeLinecap="round" opacity="0.7" />
                  <circle cx="17.5" cy="17.5" r="3.4" fill="#dc2626" stroke="#7f1d1d" strokeWidth="0.7" />
                  <circle cx="22.3" cy="19.5" r="3.1" fill="#ef4444" stroke="#7f1d1d" strokeWidth="0.7" />
                  <circle cx="19.2" cy="13.8" r="2.9" fill="#b91c1c" stroke="#7f1d1d" strokeWidth="0.7" />
                  <circle cx="16.5" cy="16.4" r="1" fill="#fecaca" />
                  <circle cx="21.4" cy="18.5" r="0.9" fill="#fecaca" />
                  <circle cx="18.3" cy="12.9" r="0.8" fill="#fecaca" />
                </svg>

                {/* Small golden sparkle star anchored inside the button at bottom-left */}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 20 20"
                  className="pointer-events-none absolute -bottom-1 -left-1.5 w-4 h-4 z-10"
                >
                  <path d="M10,1 L12,8 L19,10 L12,12 L10,19 L8,12 L1,10 L8,8 Z" fill="#fde047" />
                  <circle cx="10" cy="10" r="1.8" fill="#ffffff" />
                </svg>
              </>
            )}
          </button>

          <button onClick={nextTrack} className="text-white hover:scale-110 active:scale-95 transition" aria-label="Next track">
            <SkipForward size={36} fill="currentColor" />
          </button>
          
          <button 
              onClick={toggleRepeat} 
              className={`${playMode !== PlayMode.OFF ? 'text-primary' : 'text-white/70 hover:text-white'} transition relative`}
              aria-label="Repeat mode"
          >
            <Repeat size={24} />
            {playMode === PlayMode.ONE && <span className="absolute text-[8px] font-bold top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-primary">1</span>}
            {playMode === PlayMode.CONTEXT && <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 w-1 h-1 bg-primary rounded-full"></div>}
          </button>
        </div>

        {/* Mobile Volume Control */}
        <div className="flex items-center gap-3 pb-1">
           <button 
             type="button"
             onClick={toggleMute}
             className="text-white/70 hover:text-white transition focus:outline-none p-1 rounded"
             title={volume === 0 ? (isEn ? 'Unmute' : 'Включить звук') : (isEn ? `Mute (${Math.round(volume * 100)}%)` : `Выключить звук (${Math.round(volume * 100)}%)`)}
             aria-label={isEn ? 'Volume' : 'Громкость'}
           >
             {volume === 0 ? (
               <VolumeX size={20} />
             ) : volume < 0.5 ? (
               <Volume1 size={20} />
             ) : (
               <Volume2 size={20} />
             )}
           </button>
           <div 
             className="flex-1 h-1 bg-white/20 rounded-full relative group cursor-pointer"
             title={isEn ? `Volume: ${Math.round(volume * 100)}%` : `Громкость: ${Math.round(volume * 100)}%`}
           >
              <input 
                type="range" 
                min={0} 
                max={1} 
                step={0.01} 
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                aria-label={isEn ? 'Volume slider' : 'Регулятор громкости'}
                className="absolute w-full h-full opacity-0 cursor-pointer z-10"
              />
              <div 
                className="h-full bg-white rounded-full"
                style={{ width: `${volume * 100}%` }}
              />
           </div>
        </div>
      </div>

      {/* SPOTIFY-STYLE LYRICS PREVIEW CARD (When user scrolls down) */}
      <div className="relative z-10 max-w-md mx-auto w-full mt-6 mb-6">
        <div 
          onClick={() => setFullScreenLyricsOpen(true)}
          className={`p-5 rounded-2xl border transition-all duration-200 relative overflow-hidden cursor-pointer group ${
            isLiquidGlass
              ? 'bg-black/30 backdrop-blur-2xl border-white/15 hover:border-white/25'
              : 'bg-black/50 backdrop-blur-xl border-white/10 hover:border-white/20'
          }`}
        >
          {/* Header of lyrics card */}
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2 text-white font-bold text-sm">
              <Mic2 size={16} className="text-zinc-300" />
              <span>{isEn ? 'Lyrics' : 'Текст песни'}</span>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setFullScreenLyricsOpen(true);
              }}
              className="p-1.5 rounded-full bg-white/10 hover:bg-white/15 active:scale-95 transition text-white"
              title={isEn ? 'Open full screen' : 'Открыть на весь экран'}
              aria-label={isEn ? 'Open full screen' : 'Открыть на весь экран'}
            >
              <Maximize2 size={16} />
            </button>
          </div>

          {/* Real-time moving lyrics fragment */}
          <div 
            ref={previewContainerRef}
            className="relative h-[115px] overflow-hidden select-none"
            style={{
              maskImage: 'linear-gradient(to bottom, transparent 0%, black 18%, black 82%, transparent 100%)',
              WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 18%, black 82%, transparent 100%)'
            }}
          >
            {hasSyncedLyrics ? (
              <div 
                className="flex flex-col gap-2.5 transition-transform duration-500 ease-[cubic-bezier(0.25,1,0.5,1)] will-change-transform py-8"
                style={{ transform: `translateY(-${previewTranslateY}px)` }}
              >
                {syncedLyrics.map((line, idx) => {
                  const isCurrent = idx === activeIndex;
                  const isPast = activeIndex !== -1 && idx < activeIndex;
                  return (
                    <p
                      key={`${line.time}_${idx}`}
                      ref={el => { lineRefs.current[idx] = el; }}
                      className={`transition-all duration-300 leading-snug line-clamp-2 ${
                        isCurrent
                          ? 'text-base sm:text-lg font-bold text-white scale-[1.02] origin-left opacity-100'
                          : isPast
                            ? 'text-xs sm:text-sm font-medium text-white/50 opacity-60'
                            : 'text-xs sm:text-sm font-medium text-white/30 opacity-40'
                      }`}
                    >
                      {line.text}
                    </p>
                  );
                })}
              </div>
            ) : currentTrack.lyrics ? (
              <p className="text-xs sm:text-sm font-medium text-white/80 line-clamp-4 leading-relaxed py-2">
                {currentTrack.lyrics.split('\n').filter(Boolean).slice(0, 4).join('\n')}
              </p>
            ) : (
              <div className="text-xs text-zinc-400 py-6">
                {isEn ? 'Lyrics have not been added yet. Tap to open the lyrics view.' : 'Текст песни пока не добавлен. Нажмите, чтобы открыть окно текста.'}
              </div>
            )}
          </div>

          {/* Tap hint footer */}
          <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between text-[11px] text-zinc-400">
            <span>{isEn ? 'Tap to open full screen' : 'Нажмите для перехода в полноэкранный режим'}</span>
            <Maximize2 size={12} className="text-zinc-400" />
          </div>
        </div>
      </div>

      {/* About the Artist Card */}
      {allArtists[0] && (
        <AboutArtistCard
          artistName={allArtists[0]}
          fallbackCover={cover}
          onNavigate={() => setMobilePlayerOpen(false)}
        />
      )}

      {/* Options Menu Bottom Sheet Modal */}
      <TrackMenuModal
        track={currentTrack}
        isOpen={isMenuOpen}
        onClose={() => setIsMenuOpen(false)}
      />

    </div>
  );
};
