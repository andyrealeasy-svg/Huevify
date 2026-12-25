import React, { useState } from 'react';
import { useStore } from '../context/StoreContext.tsx';
import { Track } from '../types.ts';
import { Play, Pause, Heart, MoreHorizontal } from './Icons.tsx';
import { PlayingVisualizer } from './PlayingVisualizer.tsx';
import { ExplicitBadge } from './ExplicitBadge.tsx';
import { TrackMenuModal } from './TrackMenuModal.tsx';
import { SmartImage } from './SmartImage.tsx';

const formatDuration = (seconds: number) => {
  const totalSeconds = Math.floor(seconds);
  const min = Math.floor(totalSeconds / 60);
  const sec = totalSeconds % 60;
  return `${min}:${sec.toString().padStart(2, '0')}`;
};

const formatPlays = (plays?: number) => {
  return new Intl.NumberFormat('en-US').format(plays || 0);
};

const formatPersonalPlays = (count: number, isEn: boolean) => {
  if (isEn) {
    return `${count.toLocaleString('en-US')} ${count === 1 ? 'play' : 'plays'}`;
  }
  const mod100 = count % 100;
  const mod10 = count % 10;
  let word = 'прослушиваний';
  if (mod100 < 11 || mod100 > 14) {
    if (mod10 === 1) word = 'прослушивание';
    else if (mod10 >= 2 && mod10 <= 4) word = 'прослушивания';
  }
  return `${count.toLocaleString('ru-RU')} ${word}`;
};

const getChartRankChange = (track: Track, index?: number): 'UP' | 'DOWN' | 'SAME' | 'NEW' => {
  const chartTrack = track as any;
  if (chartTrack.rankChange) {
    return chartTrack.rankChange;
  }
  const currentRank = (index !== undefined ? index : 0) + 1;
  if (chartTrack.previousRank !== undefined && chartTrack.previousRank !== null) {
    if (chartTrack.previousRank === 0) return 'NEW';
    if (chartTrack.previousRank > currentRank) return 'UP';
    if (chartTrack.previousRank < currentRank) return 'DOWN';
    return 'SAME';
  }
  const totalPlays = chartTrack.plays || 0;
  const dailyPlays = chartTrack.dailyPlays || 0;
  if (totalPlays <= dailyPlays && totalPlays > 0) {
    return 'NEW';
  }
  if (currentRank === 1) return 'SAME';
  const charCode = (chartTrack.id || chartTrack.title || '').charCodeAt(0) || currentRank;
  const mod = (charCode + currentRank) % 3;
  if (mod === 0) return 'UP';
  if (mod === 1) return 'DOWN';
  return 'SAME';
};

interface TrackRowProps {
  track: Track;
  index?: number;
  queue?: Track[];
  contextAlbumId?: string;
  contextPlaylistId?: string;
  customCover?: string;
  showDailyPlays?: boolean;
  showWeeklyPlays?: boolean;
  personalPlaysCount?: number;
  disabled?: boolean;
  hideMetadata?: boolean;
  onRemoveFromPlaylist?: () => void;
  className?: string;
}

export const TrackRow: React.FC<TrackRowProps> = ({
  track,
  index,
  queue,
  contextAlbumId,
  contextPlaylistId,
  customCover,
  showDailyPlays = false,
  showWeeklyPlays = false,
  personalPlaysCount,
  disabled = false,
  hideMetadata = false,
  onRemoveFromPlaylist,
  className = ''
}) => {
  const {
    currentTrack,
    isPlaying,
    playTrack,
    togglePlay,
    playNext,
    toggleLike,
    isLiked,
    goToArtist,
    setView,
    albums,
    openAddToPlaylist,
    getTrackCover,
    showNotification,
    t,
    appSettings,
    trackPlaysStatus,
    isTrackBlocked
  } = useStore();

  const isEn = appSettings?.language === 'English';
  const isLiquidGlass = appSettings?.liquidGlassNav !== false;

  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const isCurrent = currentTrack?.id === track.id;
  const isTrackLiked = isLiked(track.id);
  const isTrackUnreleased = Boolean(track.isUnreleased);
  const isRowDisabled = Boolean(disabled || (isTrackUnreleased && !track.url));
  const isRowBlocked = !isRowDisabled && isTrackBlocked(track);

  // Cover image (prefer lightweight thumbnail in rows, with automatic fallback)
  const coverUrl = customCover || getTrackCover(track, contextAlbumId);
  const thumbUrl = customCover ? undefined : track.coverThumb;

  // All artists (main + track-level)
  const allArtists = Array.from(new Set([track.artist, ...(track.mainArtists || [])])).filter(Boolean);

  // Find associated album if any
  const matchedAlbum = albums.find(a => 
    (a.trackIds && a.trackIds.includes(track.id)) ||
    (track.album && a.title && a.title.trim().toLowerCase() === track.album.trim().toLowerCase())
  );

  const displayTitle = isRowDisabled && hideMetadata
    ? `${t('trackWord', isEn ? 'Track' : 'Трек')} ${index !== undefined ? index + 1 : ''}`
    : track.title;

  const handleRowClick = () => {
    if (isRowDisabled) {
      showNotification(t('trackAvailableOnRelease', isEn ? 'This track will be available after release' : 'Этот трек станет доступен после релиза'), 'info');
      return;
    }
    if (isRowBlocked) {
      showNotification(isEn ? 'This track or artist is blocked' : 'Этот трек или артист заблокирован', 'info');
      return;
    }
    if (isCurrent) {
      togglePlay();
    } else {
      const activeQueue = queue && queue.length > 0 ? queue : [track];
      const playableQueue = activeQueue.filter(t => !t.isUnreleased && Boolean(t.url));
      playTrack(track, playableQueue, contextAlbumId, contextPlaylistId);
    }
  };

  const handlePlayButtonClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    handleRowClick();
  };

  const handleLikeClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isRowDisabled) return;
    toggleLike(track.id);
  };

  const handleCopyLink = (e: React.MouseEvent) => {
    e.stopPropagation();
    setMenuOpen(false);
    try {
      const trackUrl = `${window.location.origin}/#track=${track.id}`;
      navigator.clipboard.writeText(trackUrl);
      setCopied(true);
      showNotification(t('linkCopied', isEn ? 'Link copied to clipboard' : 'Ссылка скопирована в буфер обмена'), 'success');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showNotification(isEn ? 'Failed to copy link' : 'Не удалось скопировать ссылку', 'error');
    }
  };

  const handlePlayNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    setMenuOpen(false);
    playNext(track);
    showNotification(t('addedToQueue', isEn ? 'Track added to queue' : 'Трек добавлен в очередь'), 'success');
  };

  const handleAddToPlaylist = (e: React.MouseEvent) => {
    e.stopPropagation();
    setMenuOpen(false);
    openAddToPlaylist(track.id);
  };

  const handleGoToArtist = (e: React.MouseEvent, artistName: string) => {
    e.stopPropagation();
    setMenuOpen(false);
    goToArtist(artistName);
  };

  const handleGoToAlbum = (e: React.MouseEvent) => {
    e.stopPropagation();
    setMenuOpen(false);
    if (matchedAlbum) {
      setView({ type: 'ALBUM', id: matchedAlbum.id });
    }
  };

  const handleRemove = (e: React.MouseEvent) => {
    e.stopPropagation();
    setMenuOpen(false);
    if (onRemoveFromPlaylist) {
      onRemoveFromPlaylist();
    }
  };

  const hasResolvedPlays =
    Boolean(track.playsConfirmed) ||
    (track.plays || 0) > 0 ||
    trackPlaysStatus === 'ready';

  const unresolvedLabel = trackPlaysStatus === 'error' ? '—' : '...';

  const showChartStats = showDailyPlays || showWeeklyPlays;
  const chartPeriodPlays = showWeeklyPlays
    ? (track.weeklyPlays ?? track.dailyPlays)
    : track.dailyPlays;

  // Play count string
  const playsCountDisplay =
    personalPlaysCount !== undefined
      ? formatPersonalPlays(personalPlaysCount, isEn)
      : showChartStats
      ? (chartPeriodPlays !== undefined
          ? `+${chartPeriodPlays.toLocaleString()} ${showWeeklyPlays ? t('perWeek', isEn ? 'this week' : 'за неделю') : t('perDay', isEn ? 'today' : 'за день')}`
          : hasResolvedPlays
            ? formatPlays(track.plays)
            : unresolvedLabel)
      : hasResolvedPlays
        ? formatPlays(track.plays)
        : unresolvedLabel;

  const rankChange = showChartStats && index !== undefined ? getChartRankChange(track, index) : null;

  return (
    <div
      onClick={handleRowClick}
      className={`relative grid grid-cols-[24px_minmax(0,1fr)_auto_auto] md:grid-cols-[28px_minmax(0,4fr)_minmax(0,2fr)_minmax(0,1fr)_auto] items-center gap-3 md:gap-4 px-2.5 md:px-4 py-2.5 rounded-lg transition-colors group select-none ${
        isRowDisabled
          ? 'opacity-60 cursor-not-allowed select-none'
          : isRowBlocked
            ? 'opacity-40 cursor-not-allowed select-none'
            : isLiquidGlass
              ? 'cursor-pointer max-md:rounded-xl max-md:hover:bg-white/[0.06] max-md:active:bg-white/[0.1] md:rounded-lg md:hover:bg-surface-highlight'
              : 'cursor-pointer rounded-lg hover:bg-surface-highlight'
      } ${isCurrent && !isRowBlocked ? (isLiquidGlass ? 'bg-white/[0.04]' : 'bg-surface-highlight/40') : ''} ${className}`}
    >
      {/* 1. Track Number / Play Icon / Visualizer & Daily Chart Indicators */}
      <div className="flex flex-col items-center justify-center w-6 md:w-7 shrink-0">
        {isRowDisabled ? (
          <span className="text-zinc-600 text-sm font-mono">
            {index !== undefined ? index + 1 : '—'}
          </span>
        ) : isRowBlocked ? (
          <span className="text-secondary text-sm font-mono font-medium">
            {index !== undefined ? index + 1 : ''}
          </span>
        ) : isCurrent ? (
          <div className="relative flex items-center justify-center" onClick={handlePlayButtonClick}>
            <div className="group-hover:hidden">
              <PlayingVisualizer size="xs" isPlaying={isPlaying} />
            </div>
            <button
              className="hidden group-hover:flex items-center justify-center text-white transition hover:scale-110"
              title={isPlaying ? t('pause', isEn ? 'Pause' : 'Пауза') : t('play', isEn ? 'Play' : 'Воспроизвести')}
            >
              {isPlaying ? (
                <Pause size={15} fill="white" className="text-white" />
              ) : (
                <Play size={15} fill="white" className="text-white ml-0.5" />
              )}
            </button>
          </div>
        ) : (
          <div className="relative flex flex-col items-center justify-center w-full">
            <div className="group-hover:hidden flex flex-col items-center justify-center leading-none">
              <span className="text-secondary text-sm font-mono font-medium">
                {index !== undefined ? index + 1 : ''}
              </span>
              {showChartStats && (
                <div className="flex items-center justify-center mt-1">
                  {rankChange === 'UP' && (
                    <span title={isEn ? 'Moved up in chart' : 'Поднялся в чарте'} className="text-emerald-400 flex items-center justify-center" aria-label={isEn ? 'Up' : 'Поднялся'}>
                      <svg className="w-2.5 h-2.5 fill-current" viewBox="0 0 10 10">
                        <path d="M5 1.5L8.5 7H1.5L5 1.5Z" />
                      </svg>
                    </span>
                  )}
                  {rankChange === 'DOWN' && (
                    <span title={isEn ? 'Moved down in chart' : 'Опустился в чарте'} className="text-red-500 flex items-center justify-center" aria-label={isEn ? 'Down' : 'Опустился'}>
                      <svg className="w-2.5 h-2.5 fill-current" viewBox="0 0 10 10">
                        <path d="M5 8.5L1.5 3H8.5L5 8.5Z" />
                      </svg>
                    </span>
                  )}
                  {rankChange === 'SAME' && (
                    <span title={isEn ? 'Unchanged' : 'Не изменил позицию'} className="text-zinc-400 flex items-center justify-center" aria-label={isEn ? 'Unchanged' : 'Не изменил позицию'}>
                      <span className="inline-block w-2.5 h-[2px] bg-zinc-400/90 rounded-full" />
                    </span>
                  )}
                  {rankChange === 'NEW' && (
                    <span title={isEn ? 'New entry' : 'Новый в чарте'} className="text-blue-500 flex items-center justify-center" aria-label={isEn ? 'New entry' : 'Новый в чарте'}>
                      <span className="inline-block w-1.5 h-1.5 bg-blue-500 rounded-full shadow-[0_0_4px_rgba(59,130,246,0.8)]" />
                    </span>
                  )}
                </div>
              )}
            </div>
            <button
              onClick={handlePlayButtonClick}
              className="hidden group-hover:flex items-center justify-center text-white transition hover:scale-110"
              title={t('play', isEn ? 'Play' : 'Воспроизвести')}
            >
              <Play size={15} fill="white" className="text-white ml-0.5" />
            </button>
          </div>
        )}
      </div>

      {/* 2. Cover + Title & Artist (Underneath, Artist clickable) */}
      <div className="flex items-center gap-3 md:gap-3.5 overflow-hidden min-w-0 flex-1">
        <div className="w-10 h-10 md:w-10 md:h-10 rounded-md overflow-hidden bg-surface-highlight shrink-0 shadow-sm relative">
          <SmartImage
            src={coverUrl}
            thumbSrc={thumbUrl}
            useThumb={true}
            alt={track.title}
            loading="lazy"
            decoding="async"
            className={`w-full h-full object-cover transition-transform group-hover:scale-105 duration-200 ${
              isRowDisabled ? 'grayscale opacity-60' : ''
            }`}
          />
        </div>

        <div className="flex flex-col overflow-hidden min-w-0 flex-1 justify-center">
          {/* Title Row */}
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={`truncate text-sm md:text-base font-semibold leading-tight ${
                isRowDisabled
                  ? 'text-zinc-500'
                  : isCurrent && !isRowBlocked
                    ? 'text-primary font-bold'
                    : 'text-white group-hover:text-white'
              }`}
            >
              {displayTitle}
            </span>

            {!isRowDisabled && track.explicit && <ExplicitBadge />}

            {isRowDisabled && isTrackUnreleased && (
              <span className="text-[10px] uppercase font-bold text-zinc-500 px-1.5 py-0.5 rounded bg-zinc-800/80 border border-zinc-700/50 shrink-0">
                {t('unreleased', isEn ? 'Unreleased' : 'Не вышел')}
              </span>
            )}
          </div>

          {/* Artist Row (Clickable) */}
          <div className="text-xs text-secondary truncate mt-0.5 flex items-center gap-1">
            {isRowDisabled && hideMetadata ? (
              <span className="text-zinc-600 italic">{t('hiddenTrack', isEn ? 'Info hidden' : 'Информация скрыта')}</span>
            ) : (
              <>
                <div className="truncate flex items-center">
                  {allArtists.map((artistName, i) => (
                    <React.Fragment key={artistName}>
                      {i > 0 && <span className="text-secondary/70 mr-1">,</span>}
                      <span
                        onClick={(e) => {
                          if (!isRowDisabled) {
                            e.stopPropagation();
                            goToArtist(artistName);
                          }
                        }}
                        className={`transition-colors truncate ${
                          isRowDisabled
                            ? 'text-zinc-600'
                            : 'hover:underline hover:text-white cursor-pointer'
                        }`}
                      >
                        {artistName}
                      </span>
                    </React.Fragment>
                  ))}
                  {!isRowDisabled && track.feat && (
                    <span className="text-secondary/70 font-normal ml-1">
                      {`(feat. ${track.feat})`}
                    </span>
                  )}
                </div>

                {/* Mobile Plays counter */}
                <span className={`md:hidden shrink-0 ${personalPlaysCount !== undefined ? 'text-[#D9FF00] font-semibold' : 'text-secondary/60'}`}>
                  • {personalPlaysCount !== undefined
                    ? (isEn ? `${personalPlaysCount} ${personalPlaysCount === 1 ? 'play' : 'plays'}` : `${personalPlaysCount} просл.`)
                    : showChartStats
                    ? (chartPeriodPlays !== undefined
                        ? `+${chartPeriodPlays.toLocaleString()}`
                        : hasResolvedPlays
                          ? formatPlays(track.plays)
                          : unresolvedLabel)
                    : hasResolvedPlays
                      ? formatPlays(track.plays)
                      : unresolvedLabel}
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 3. Plays Column (Desktop) */}
      <div className={`hidden md:block text-sm truncate tabular-nums ${personalPlaysCount !== undefined ? 'text-[#D9FF00] font-semibold' : 'text-secondary font-normal'}`}>
        {isRowDisabled
          ? '—'
          : personalPlaysCount === undefined && !showChartStats && !hasResolvedPlays && trackPlaysStatus === 'loading'
            ? <span className="inline-block w-10 h-3.5 rounded bg-white/10 animate-pulse align-middle" aria-label={isEn ? 'Loading plays' : 'Загрузка прослушиваний'} />
            : playsCountDisplay}
      </div>

      {/* 4. Duration Column */}
      <div className="text-sm text-secondary tabular-nums text-right font-normal shrink-0 mr-1 md:mr-2">
        {isRowDisabled
          ? '--:--'
          : track.duration > 0
            ? formatDuration(track.duration)
            : '--:--'}
      </div>

      {/* 5. Actions: Like (hover only unless liked) + Three Dots */}
      <div className="flex items-center gap-1.5 md:gap-2 shrink-0 justify-end relative">
        {/* Like Button */}
        {!isRowDisabled && (
          <button
            onClick={handleLikeClick}
            className={`p-1.5 rounded-full transition-all active:scale-90 ${
              isTrackLiked
                ? 'text-primary opacity-100'
                : 'text-secondary hover:text-white opacity-0 group-hover:opacity-100 max-md:opacity-70'
            }`}
            title={isTrackLiked ? t('removeFromLiked', isEn ? 'Remove from liked' : 'Удалить из избранного') : t('saveToLiked', isEn ? 'Like' : 'Нравится')}
          >
            <Heart
              size={18}
              fill={isTrackLiked ? 'currentColor' : 'none'}
              className={isTrackLiked ? 'text-primary' : 'text-secondary hover:text-white'}
            />
          </button>
        )}

        {/* Three Dots Button */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            setMenuOpen(true);
          }}
          className={`p-1.5 rounded-full transition-all active:scale-90 ${
            menuOpen
              ? 'text-white bg-white/10 opacity-100'
              : 'text-secondary hover:text-white opacity-0 group-hover:opacity-100 max-md:opacity-70'
          }`}
          title={t('more', isEn ? 'More' : 'Ещё')}
        >
          <MoreHorizontal size={18} />
        </button>

        {/* Modal Bottom Sheet Menu */}
        <TrackMenuModal
          track={track}
          isOpen={menuOpen}
          onClose={() => setMenuOpen(false)}
          contextAlbumId={contextAlbumId}
          onRemoveFromPlaylist={onRemoveFromPlaylist}
        />
      </div>
    </div>
  );
};
