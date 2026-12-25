import React, { useState, useEffect, useRef } from 'react';
import { useStore } from '../context/StoreContext.tsx';
import { Play, Pause, SkipBack, SkipForward, Repeat, Shuffle, Volume1, Volume2, VolumeX, Heart, Plus, ListMusic, MoreHorizontal, Mic2, PanelRight } from './Icons.tsx';
import { PlayMode } from '../types.ts';
import { extractColorFromImage } from '../utils/colorExtractor.ts';
import { ExplicitBadge } from './ExplicitBadge.tsx';
import { TrackMenuModal } from './TrackMenuModal.tsx';
import { SmartImage } from './SmartImage.tsx';
import { PlayerSnowCap } from './PlayerSnowCap.tsx';
import { useSmoothPlaybackProgress } from '../hooks/useSmoothPlaybackProgress.ts';

/**
 * Crisp static Christmas wreath SVG (zero blur filters, zero animations -> zero lag).
 */
const ChristmasWreath: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg viewBox="0 0 48 48" className={`pointer-events-none select-none ${className}`} aria-hidden="true">
    {/* Evergreen pine ring */}
    <circle cx="24" cy="24" r="14" fill="none" stroke="#14532d" strokeWidth="9" />
    <circle cx="24" cy="24" r="14" fill="none" stroke="#166534" strokeWidth="6" strokeDasharray="5 3" strokeLinecap="round" />
    <circle cx="24" cy="24" r="15.5" fill="none" stroke="#22c55e" strokeWidth="1.8" strokeDasharray="3 5" strokeLinecap="round" opacity="0.65" />
    {/* Holly berries */}
    <circle cx="13" cy="18" r="2" fill="#e11d48" />
    <circle cx="15" cy="15.5" r="1.7" fill="#fb7185" />
    <circle cx="34.5" cy="21" r="2" fill="#e11d48" />
    <circle cx="32" cy="18.5" r="1.6" fill="#fb7185" />
    <circle cx="24" cy="37.5" r="1.9" fill="#e11d48" />
    {/* Mini gold baubles */}
    <circle cx="18" cy="34" r="2.2" fill="#eab308" />
    <circle cx="17.2" cy="33.2" r="0.7" fill="#fef9c3" />
    <circle cx="31" cy="32" r="2.1" fill="#eab308" />
    <circle cx="30.2" cy="31.2" r="0.7" fill="#fef9c3" />
    {/* Crisp red ribbon bow at top */}
    <path d="M24 10 C19 4 12 6 14 12 C16 15 21 12 24 11 Z" fill="#dc2626" />
    <path d="M24 10 C29 4 36 6 34 12 C32 15 27 12 24 11 Z" fill="#b91c1c" />
    <path d="M22 11 L19 18 L22 16 L24 12 Z" fill="#b91c1c" />
    <path d="M26 11 L29 18 L26 16 L24 12 Z" fill="#991b1b" />
    <circle cx="24" cy="10.5" r="2.4" fill="#ef4444" />
  </svg>
);

/**
 * Crisp static corner pine sprig with berries & tiny golden bell.
 */
const PineSprigCorner: React.FC<{ flip?: boolean; className?: string }> = ({ flip = false, className = '' }) => (
  <svg
    viewBox="0 0 64 26"
    className={`pointer-events-none select-none ${flip ? '-scale-x-100' : ''} ${className}`}
    aria-hidden="true"
  >
    <path d="M2 3 Q26 4 58 14" fill="none" stroke="#15803d" strokeWidth="2.4" strokeLinecap="round" />
    <path d="M10 4 L4 14 M16 4 L12 16 M24 5 L18 17 M32 7 L26 19 M40 9 L35 20 M48 11 L44 21" stroke="#16a34a" strokeWidth="2" strokeLinecap="round" />
    <path d="M14 4 L19 1 M24 5 L30 2 M36 8 L42 5" stroke="#22c55e" strokeWidth="1.5" strokeLinecap="round" opacity="0.7" />
    {/* Tiny red holly berries */}
    <circle cx="21" cy="7" r="2.3" fill="#e11d48" />
    <circle cx="25" cy="9.5" r="2.1" fill="#dc2626" />
    <circle cx="20.2" cy="6.2" r="0.7" fill="#fecdd3" />
    {/* Small gold ornament hanging */}
    <line x1="42" y1="10" x2="42" y2="16" stroke="#eab308" strokeWidth="0.9" />
    <circle cx="42" cy="19.5" r="3.6" fill="#eab308" />
    <circle cx="40.8" cy="18.2" r="1.1" fill="#fef9c3" />
  </svg>
);

const PlayerHolidayDecor: React.FC = () => (
  <>
    {/* Desktop accumulating & melting snow cap */}
    <div className="hidden md:block">
      <PlayerSnowCap variant="desktop" />
    </div>
    {/* Mobile accumulating & melting snow cap */}
    <div className="md:hidden">
      <PlayerSnowCap variant="mobile" />
    </div>

    {/* Desktop corner pine sprigs & festive wreaths (positioned neatly on top edge so controls stay unobstructed) */}
    <PineSprigCorner className="hidden md:block absolute -top-[4px] left-1 w-16 h-6 z-30 opacity-95" />
    <ChristmasWreath className="hidden md:block absolute -top-[17px] left-[22%] w-8 h-8 z-30" />
    <ChristmasWreath className="hidden md:block absolute -top-[17px] right-[22%] w-8 h-8 z-30" />
    <PineSprigCorner flip className="hidden md:block absolute -top-[4px] right-1 w-16 h-6 z-30 opacity-95" />

    {/* Compact single mini-wreath accent on mobile floating player corner */}
    <ChristmasWreath className="md:hidden absolute -top-[10px] -left-[6px] w-6 h-6 z-30" />
  </>
);

const formatTime = (seconds: number) => {
  if (!seconds) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

interface PlayerProps {
  isNowPlayingOpen?: boolean;
  onToggleNowPlaying?: () => void;
}

export const Player: React.FC<PlayerProps> = ({ isNowPlayingOpen = true, onToggleNowPlaying }) => {
  const { 
    currentTrack, isPlaying, togglePlay, nextTrack, prevTrack, 
    progress, duration, seek, getPlaybackSnapshot, volume, setVolume, playMode, toggleRepeat,
    isLiked, toggleLike, setMobilePlayerOpen, isShuffle, toggleShuffle,
    openAddToPlaylist, goToArtist, getTrackCover, t, appSettings, tracks, playTrack,
    isFullScreenLyricsOpen, toggleFullScreenLyrics
  } = useStore();

  const isEn = appSettings?.language === 'English';
  const isLiquidGlass = appSettings?.liquidGlassNav !== false;
  const isNewYearEnabled = appSettings?.newYearThemeEnabled !== false;
  const cover = currentTrack ? getTrackCover(currentTrack) : '';
  const prevVolumeRef = useRef(volume > 0 ? volume : 1);
  const [isTrackMenuOpen, setIsTrackMenuOpen] = useState(false);
  const [isSeeking, setIsSeeking] = useState(false);

  const {
    fillScaleRef,
    secondaryFillScaleRef,
    thumbTrackRef,
    setSeeking,
    notifySeekTarget,
  } = useSmoothPlaybackProgress({
    getPlaybackSnapshot,
    isPlaying,
    trackId: currentTrack?.id,
    fallbackProgress: progress,
    duration,
    active: Boolean(currentTrack),
  });

  const toggleMute = () => {
    if (volume > 0) {
      prevVolumeRef.current = volume;
      setVolume(0);
    } else {
      setVolume(prevVolumeRef.current || 1);
    }
  };

  useEffect(() => {
    if (cover && currentTrack) {
      extractColorFromImage(cover, currentTrack.id || currentTrack.title || '');
    }
  }, [cover, currentTrack?.id]);

  // Idle state: original Huevify look + accumulating snow & holiday wreaths
  if (!currentTrack) {
    return (
      <div 
        id="mini-player-idle-bar"
        className="hidden md:flex relative w-full h-20 md:h-[84px] shrink-0 bg-surface border-t border-surface-highlight px-4 items-center justify-between z-40 select-none overflow-visible"
      >
        {isNewYearEnabled && <PlayerHolidayDecor />}

        {/* Left Side: Idle info */}
        <div className="flex items-center w-1/4 min-w-[180px] overflow-hidden">
          <div className="w-12 h-12 rounded bg-surface-highlight/70 border border-white/5 flex items-center justify-center shrink-0 mr-3 text-secondary">
            <ListMusic size={22} />
          </div>
          <div className="flex flex-col overflow-hidden min-w-0">
            <span className="text-xs font-bold text-white/90 truncate">Huevify</span>
            <span className="text-[11px] text-secondary truncate mt-0.5">
              {t('selectTrackToPlay', isEn ? 'Select a track to play' : 'Выберите трек для прослушивания')}
            </span>
          </div>
        </div>

        {/* Controls Center */}
        <div className="flex flex-col items-center w-2/4 max-w-2xl">
          <div className="flex items-center gap-6 mb-2">
            <button disabled className="text-secondary/40 cursor-not-allowed" title={t('shuffle')}>
              <Shuffle size={18} />
            </button>
            <button disabled className="text-secondary/40 cursor-not-allowed" title={t('prevTrack')}>
              <SkipBack size={22} fill="currentColor" />
            </button>
            <button 
              onClick={() => {
                const playable = tracks.filter(t => !t.isUnreleased && Boolean(t.url));
                if (playable.length > 0) {
                  playTrack(playable[0], playable);
                }
              }}
              className="w-8 h-8 bg-white/90 hover:bg-white rounded-full flex items-center justify-center hover:scale-105 transition text-black shadow-md"
              title={t('play')}
            >
              <Play size={18} fill="currentColor" className="ml-0.5" />
            </button>
            <button disabled className="text-secondary/40 cursor-not-allowed" title={t('nextTrack')}>
              <SkipForward size={22} fill="currentColor" />
            </button>
            <button disabled className="text-secondary/40 cursor-not-allowed" title={t('repeat')}>
              <Repeat size={18} />
            </button>
          </div>

          <div className="flex items-center w-full gap-2 text-xs text-secondary/40">
            <span>0:00</span>
            <div className="flex-1 h-1 bg-surface-highlight/50 rounded-full" />
            <span>0:00</span>
          </div>
        </div>

        {/* Volume Right */}
        <div className="flex items-center justify-end w-1/4 min-w-[150px] gap-2">
          <button 
            type="button"
            onClick={toggleMute}
            className="text-secondary hover:text-white transition focus:outline-none p-1 rounded hover:bg-white/5"
            title={volume === 0 ? (isEn ? 'Unmute' : 'Включить звук') : (isEn ? `Mute (${Math.round(volume * 100)}%)` : `Выключить звук (${Math.round(volume * 100)}%)`)}
            aria-label={isEn ? 'Volume' : 'Громкость'}
          >
            {volume === 0 ? (
              <VolumeX size={18} />
            ) : volume < 0.5 ? (
              <Volume1 size={18} />
            ) : (
              <Volume2 size={18} />
            )}
          </button>
          <div 
            className="w-24 h-1 bg-surface-highlight rounded-full relative group cursor-pointer"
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
                className="h-full bg-white rounded-full group-hover:bg-primary transition-colors"
                style={{ width: `${volume * 100}%` }}
              />
          </div>
        </div>
      </div>
    );
  }

  const allArtists = Array.from(new Set([currentTrack.artist, ...(currentTrack.mainArtists || [])]));

  return (
    // Original Huevify look restored (floating glass on mobile, docked bg-surface bar on desktop) + snow cap & holiday wreaths
    <div 
      id="mini-player-bar"
      className={`max-md:fixed ${
        isLiquidGlass 
          ? 'max-md:bottom-[calc(env(safe-area-inset-bottom)+76px)] max-md:rounded-2xl max-md:bg-zinc-900/75 max-md:backdrop-blur-xl max-md:border max-md:border-white/15 max-md:shadow-[0_12px_32px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.25)]' 
          : 'max-md:bottom-[68px] max-md:rounded-lg max-md:bg-[#212124]/95 max-md:backdrop-blur-xl max-md:border max-md:border-white/10 max-md:shadow-[0_8px_24px_rgba(0,0,0,0.85)]'
      } max-md:left-2 max-md:right-2 max-md:h-14 max-md:z-50 md:relative md:w-full md:h-[84px] md:shrink-0 md:bg-surface md:border-t md:border-surface-highlight md:z-40 px-2.5 md:px-4 flex items-center justify-between transition-all select-none overflow-visible`}
    >
      {isNewYearEnabled && <PlayerHolidayDecor />}
      
      {/* Track Info - Clickable on mobile to open full player */}
      <div 
        className="flex items-center flex-1 min-w-0 mr-2 md:mr-0 md:w-1/4 md:min-w-[180px] overflow-hidden cursor-pointer md:cursor-default"
        onClick={() => {
            if (window.innerWidth < 768) {
                setMobilePlayerOpen(true);
            }
        }}
      >
        <SmartImage 
          src={cover}
          thumbSrc={currentTrack.coverThumb}
          useThumb={true}
          priority={true}
          alt="Cover" 
          className="h-10 w-10 md:h-14 md:w-14 rounded md:rounded-md shadow-md mr-2.5 md:mr-4 flex-shrink-0 object-cover" 
        />
        <div className="flex flex-col overflow-hidden min-w-0 mr-2 md:mr-4 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs md:text-sm font-semibold text-white truncate hover:underline cursor-pointer leading-tight">
              {currentTrack.title}
            </span>
            {currentTrack.explicit && <ExplicitBadge />}
          </div>
          <div className="text-[11px] md:text-xs text-white/70 md:text-secondary truncate mt-0.5 leading-tight">
              {allArtists.map((a, i) => (
                  <span key={a}>
                      {i > 0 && ", "}
                      <span 
                        onClick={(e) => { e.stopPropagation(); goToArtist(a); }} 
                        className="hover:text-white hover:underline cursor-pointer"
                      >
                          {a}
                      </span>
                  </span>
              ))}
          </div>
        </div>
        <button 
          onClick={(e) => { e.stopPropagation(); toggleLike(currentTrack.id); }} 
          className={`hidden md:block hover:scale-105 transition mr-2 ${isLiked(currentTrack.id) ? 'text-primary' : 'text-secondary hover:text-white'}`}
          title={isLiked(currentTrack.id) ? (isEn ? 'Liked' : 'В любимых') : (isEn ? 'Add to liked' : 'Добавить в любимые')}
        >
          <Heart size={20} fill={isLiked(currentTrack.id) ? 'currentColor' : 'none'} />
        </button>
        <button 
          onClick={(e) => { e.stopPropagation(); openAddToPlaylist(currentTrack.id); }} 
          className="hidden md:block hover:scale-105 transition text-secondary hover:text-white"
          title={isEn ? 'Add to playlist' : 'Добавить в плейлист'}
        >
          <Plus size={20} />
        </button>
      </div>

      {/* Mobile Controls Right Side */}
      <div className="flex items-center gap-1.5 md:hidden shrink-0">
        <button 
          onClick={(e) => { e.stopPropagation(); toggleLike(currentTrack.id); }} 
          className={`p-2 transition active:scale-90 ${isLiked(currentTrack.id) ? 'text-primary' : 'text-white/70 hover:text-white'}`}
          title={isLiked(currentTrack.id) ? (isEn ? 'Liked' : 'В любимых') : (isEn ? 'Add to liked' : 'Добавить в любимые')}
        >
          <Heart size={20} fill={isLiked(currentTrack.id) ? 'currentColor' : 'none'} />
        </button>
        <button 
          onClick={(e) => { e.stopPropagation(); togglePlay(); }} 
          className="p-2 text-white hover:text-white/90 active:scale-90 transition flex items-center justify-center"
          title={isPlaying ? (isEn ? 'Pause' : 'Пауза') : (isEn ? 'Play' : 'Воспроизведение')}
        >
          {isPlaying ? (
            <Pause size={22} fill="currentColor" />
          ) : (
            <Play size={22} fill="currentColor" className="ml-0.5" />
          )}
        </button>
      </div>

      {/* Controls (Desktop Centered) */}
      <div className="hidden md:flex flex-col items-center w-auto md:w-2/4 max-w-2xl">
        <div className="flex items-center gap-4 md:gap-6 mb-0 md:mb-2">
          <button 
             onClick={toggleShuffle}
             className={`transition ${isShuffle ? 'text-primary' : 'text-secondary hover:text-white'}`}
             title={isEn ? 'Shuffle' : 'Перемешать'}
          >
            <Shuffle size={20} />
          </button>
          <button onClick={prevTrack} className="text-secondary hover:text-white transition" title={isEn ? 'Previous track' : 'Предыдущий трек'}>
            <SkipBack size={24} fill="currentColor" />
          </button>
          
          <button 
            onClick={(e) => { e.stopPropagation(); togglePlay(); }} 
            className="w-8 h-8 bg-white rounded-full flex items-center justify-center hover:scale-105 transition text-black shadow-md"
            title={isPlaying ? (isEn ? 'Pause' : 'Пауза') : (isEn ? 'Play' : 'Воспроизведение')}
          >
            {isPlaying ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" className="ml-0.5" />}
          </button>

          <button onClick={nextTrack} className="text-secondary hover:text-white transition" title={isEn ? 'Next track' : 'Следующий трек'}>
            <SkipForward size={24} fill="currentColor" />
          </button>
          <button 
            onClick={toggleRepeat} 
            className={`transition relative ${playMode !== PlayMode.OFF ? 'text-primary' : 'text-secondary hover:text-white'}`}
            title={isEn ? 'Repeat' : 'Повтор'}
          >
            <Repeat size={20} />
            {playMode === PlayMode.ONE && <span className="absolute text-[8px] font-bold top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-primary">1</span>}
            {playMode === PlayMode.CONTEXT && <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 w-1 h-1 bg-primary rounded-full"></div>}
          </button>
        </div>

        {/* Progress Bar (Desktop) */}
        <div className="flex items-center w-full gap-2 text-xs text-secondary tabular-nums">
          <span>{formatTime(progress)}</span>
          <div className="flex-1 h-1 bg-surface-highlight rounded-full relative group">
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
                className="absolute -top-2 -bottom-2 left-0 w-full opacity-0 cursor-pointer z-20"
              />
              <div className="w-full h-full rounded-full overflow-hidden">
                <div 
                  ref={fillScaleRef}
                  className="h-full w-full bg-white rounded-full group-hover:bg-primary transition-colors will-change-transform"
                />
              </div>
              <div
                ref={thumbTrackRef}
                className="pointer-events-none absolute inset-0 z-10 will-change-transform"
              >
                <div
                  className={`absolute left-0 top-1/2 -translate-x-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-white shadow-md transition-[opacity,transform] duration-150 ${
                    isSeeking ? 'opacity-100 scale-125' : 'opacity-0 group-hover:opacity-100 scale-100'
                  }`}
                />
              </div>
          </div>
          <span>{formatTime(duration)}</span>
        </div>
      </div>

      {/* Volume & More (Desktop) */}
      <div className="hidden md:flex items-center justify-end w-1/4 min-w-[150px] gap-2">
        <button 
          type="button"
          onClick={toggleMute}
          className="text-secondary hover:text-white transition focus:outline-none p-1 rounded hover:bg-white/5"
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
          className="w-24 h-1 bg-surface-highlight rounded-full relative group cursor-pointer mr-2"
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
              className="h-full bg-white rounded-full group-hover:bg-primary transition-colors"
              style={{ width: `${volume * 100}%` }}
            />
        </div>

        {/* Fullscreen Lyrics Toggle Button on Desktop */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggleFullScreenLyrics();
          }}
          className={`transition p-1.5 rounded-full hover:bg-white/10 active:scale-95 ${
            isFullScreenLyricsOpen ? 'text-primary' : 'text-secondary hover:text-white'
          }`}
          title={isFullScreenLyricsOpen ? (isEn ? 'Close lyrics' : 'Закрыть текст песни') : (isEn ? 'Lyrics' : 'Текст песни')}
          aria-label={isEn ? 'Lyrics' : 'Текст песни'}
        >
          <Mic2 size={20} />
        </button>

        {/* Now Playing Right Sidebar Toggle on Desktop */}
        {onToggleNowPlaying && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleNowPlaying();
            }}
            className={`hidden lg:inline-flex transition p-1.5 rounded-full hover:bg-white/10 active:scale-95 ${
              isNowPlayingOpen ? 'text-primary' : 'text-secondary hover:text-white'
            }`}
            title={isNowPlayingOpen ? (isEn ? 'Hide Now Playing' : 'Скрыть панель «Сейчас играет»') : (isEn ? 'Show Now Playing' : 'Показать панель «Сейчас играет»')}
            aria-label={isEn ? 'Toggle Now Playing sidebar' : 'Переключить панель «Сейчас играет»'}
          >
            <PanelRight size={20} />
          </button>
        )}

        {/* Three Dots Button for Current Track on Desktop */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIsTrackMenuOpen(true);
          }}
          className="text-secondary hover:text-white transition p-1.5 rounded-full hover:bg-white/10 active:scale-95"
          title={t('more', isEn ? 'More' : 'Ещё')}
          aria-label={isEn ? 'Track options' : 'Параметры трека'}
        >
          <MoreHorizontal size={20} />
        </button>
      </div>

      {/* Floating Mini Player Progress Bar (Tightly meets inner pill corners while keeping 0–100% legible) */}
      <div
        className={`md:hidden pointer-events-none absolute inset-0 overflow-hidden transform-gpu ${
          isLiquidGlass ? 'rounded-[15px]' : 'rounded-[7px]'
        }`}
      >
        <div
          className={`absolute bottom-0 h-[2.5px] bg-white/15 rounded-full overflow-hidden transform-gpu ${
            isLiquidGlass ? 'left-2 right-2' : 'left-1 right-1'
          }`}
        >
          <div
            ref={secondaryFillScaleRef}
            className="h-full w-full bg-white will-change-transform"
          />
        </div>
      </div>

      {/* Track Action Bottom Sheet Modal */}
      <TrackMenuModal
        track={currentTrack}
        isOpen={isTrackMenuOpen}
        onClose={() => setIsTrackMenuOpen(false)}
      />
    </div>
  );
};
