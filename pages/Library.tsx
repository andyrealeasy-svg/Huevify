import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../context/StoreContext.tsx';
import { Play, Heart, ListMusic, Trash2, ArrowLeft, PlusSquare, Plus, Edit, Mic2, User, Check, ChevronLeft, ChevronRight, X, CheckCircle, Clock, MoreHorizontal, MoreVertical, Share2, TrendingUp, Disc3, Sparkles, Music2, BarChart2, Ban } from '../components/Icons.tsx';
import { ArtistDiscography } from '../components/ArtistDiscography.tsx';
import { ArtistMenuModal } from '../components/ArtistMenuModal.tsx';
import { ExplicitBadge } from '../components/ExplicitBadge.tsx';
import { PlayingVisualizer } from '../components/PlayingVisualizer.tsx';
import { ReleaseCountdown } from '../components/ReleaseCountdown.tsx';
import { TrackRow } from '../components/TrackRow.tsx';
import { StorageService } from '../services/storage.ts';
import { extractReleaseDateParts, getReleaseTimestamp, getGlobalNowMs } from '../utils/dateUtils.ts';
import { SupabaseService, isSupabaseConfigured } from '../services/supabase.ts';
import { Track } from '../types.ts';
import { formatCompactNumber } from '../utils/formatters.ts';
import { extractColorFromImage, getCachedColor, ExtractedColors } from '../utils/colorExtractor.ts';
import { formatReleaseDateDisplay } from '../utils/dateUtils.ts';
import { SkeletonTrackRows } from '../components/Skeleton.tsx';
import { DailyMixCover } from '../components/DailyMixCover.tsx';
import { WrappedPlaylistCover } from '../components/wrapped/WrappedPlaylistCover.tsx';
import { EditorialPlaylistCover } from '../components/EditorialPlaylistCover.tsx';
import { WRAPPED_DATA_VERSION } from '../utils/wrapped2026.ts';
import { HUEVIFY_LOGO_URL } from '../utils/shareCardGenerator.ts';
import { EditorialPlaylist } from '../types.ts';

const ARTIST_LOG_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const artistLogRequests = new Map<string, Promise<Record<string, number> | null>>();

interface CachedArtistLogs {
  trackSignature: string;
  cachedAt: number;
  plays: Record<string, number>;
}

const formatDuration = (seconds: number) => {
    const min = Math.floor(seconds / 60);
    const sec = Math.floor(seconds % 60);
    return `${min}:${sec.toString().padStart(2, '0')}`;
};

const formatPlays = (plays: number) => {
    return new Intl.NumberFormat('en-US').format(plays);
};

interface ArtistViewProps {
  artistName: string;
}

const ArtistView: React.FC<ArtistViewProps> = ({ artistName }) => {
  const { 
    tracks, albums, playTrack, goBack, setView, 
    getArtistStats, toggleFollowArtist, isArtistFollowed, isArtistBlocked, isTrackBlocked,
    getAlbumCover, artistAccounts, getTrackCover, getArtistAvatar,
    t, appSettings, openShareModal,
    popularMode, setPopularMode, dailyChart, weeklyChart, editorialPlaylists
  } = useStore();
  const isEn = appSettings?.language === 'English';
  const isLiquidGlass = appSettings?.liquidGlassNav !== false;

  const [isAboutArtistModalOpen, setIsAboutArtistModalOpen] = useState(false);
  const [isArtistMenuOpen, setIsArtistMenuOpen] = useState(false);

  // Artist's tracks (as main artist or additional artist)
  const artistTracks = useMemo(() => {
    return tracks.filter(t => t.artist === artistName || t.mainArtists?.includes(artistName));
  }, [tracks, artistName]);
  const artistTrackIds = useMemo(() => {
    const allIds: string[] = [];
    artistTracks.forEach(track => {
      if (track.id) allIds.push(track.id);
      if (track.legacyIds) allIds.push(...track.legacyIds);
      if (track.hueq) allIds.push(track.hueq);
      if (track.title) allIds.push(track.title.trim());
    });
    return Array.from(new Set(allIds.filter(Boolean))).sort();
  }, [artistTracks]);
  const artistTrackSignature = JSON.stringify(artistTrackIds);
  const artistLogCacheKey = `huevify_artist_logs_v1_${encodeURIComponent(artistName.trim().toLowerCase())}`;

  // Two weeks window cutoff (14 days)
  const TWO_WEEKS_MS = 14 * 24 * 60 * 60 * 1000;

  // Calculate 2-week plays map from local logs immediately
  const getLocalTwoWeeksPlays = (): Record<string, number> => {
    const cutoff = Date.now() - TWO_WEEKS_MS;
    const localLogs = StorageService.load<Array<{ trackId: string; plays: number; timestamp: number }>>('huevify_play_logs', []);
    const recentLogs = localLogs.filter(l => l.timestamp >= cutoff);
    const map: Record<string, number> = {};
    recentLogs.forEach(l => {
      if (l.trackId) {
        map[l.trackId] = (map[l.trackId] || 0) + (Number(l.plays) || 1);
      }
    });
    return map;
  };

  const [twoWeeksPlaysMap, setTwoWeeksPlaysMap] = useState<Record<string, number>>(() => getLocalTwoWeeksPlays());
  const [isArtistLogLoading, setIsArtistLogLoading] = useState(false);

  // Keep the artist's play summary across visits and refresh stale data in the background.
  useEffect(() => {
    let isMounted = true;
    const localPlays = getLocalTwoWeeksPlays();
    const cached = StorageService.load<CachedArtistLogs | null>(artistLogCacheKey, null);
    const hasMatchingCache = Boolean(cached && cached.trackSignature === artistTrackSignature);
    const cachedIsFresh = Boolean(
      hasMatchingCache && cached && Date.now() - cached.cachedAt < ARTIST_LOG_CACHE_TTL_MS
    );

    setTwoWeeksPlaysMap(hasMatchingCache && cached ? cached.plays : localPlays);
    setIsArtistLogLoading(!hasMatchingCache && artistTrackIds.length > 0 && isSupabaseConfigured());
    if (!isSupabaseConfigured() || artistTrackIds.length === 0 || cachedIsFresh) {
      return () => {
        isMounted = false;
      };
    }

    const fetchArtistTwoWeeksLogs = async () => {
      try {
        const cutoffISO = new Date(Date.now() - TWO_WEEKS_MS).toISOString();
        const requestKey = `${artistLogCacheKey}:${artistTrackSignature}`;
        let request = artistLogRequests.get(requestKey);
        if (!request) {
          request = SupabaseService.fetchReleasePlayLogs(artistTrackIds, cutoffISO).then(remoteLogs => {
            if (!remoteLogs) return null;
            const map: Record<string, number> = {};
            remoteLogs.forEach(log => {
              if (log.track_id) {
                map[log.track_id] = (map[log.track_id] || 0) + (Number(log.plays) || 1);
              }
            });

            const localLogs = StorageService.load<Array<{ trackId: string; plays: number; timestamp: number }>>('huevify_play_logs', []);
            localLogs
              .filter(log => log.timestamp >= Date.now() - 120000)
              .forEach(log => {
                if (log.trackId && !map[log.trackId]) {
                  map[log.trackId] = (map[log.trackId] || 0) + (Number(log.plays) || 1);
                }
              });
            return map;
          }).catch(error => {
            console.warn('Failed to load artist 2-week play logs:', error);
            return null;
          });
          artistLogRequests.set(requestKey, request);
          request.finally(() => {
            if (artistLogRequests.get(requestKey) === request) artistLogRequests.delete(requestKey);
          });
        }

        const plays = await request;
        if (plays) {
          const entry: CachedArtistLogs = {
            trackSignature: artistTrackSignature,
            cachedAt: Date.now(),
            plays
          };
          StorageService.save(artistLogCacheKey, entry);
          if (isMounted) setTwoWeeksPlaysMap(plays);
        }
      } catch (e) {
        console.warn('Failed to load artist 2-week play logs:', e);
      } finally {
        if (isMounted) setIsArtistLogLoading(false);
      }
    };

    fetchArtistTwoWeeksLogs();

    return () => {
      isMounted = false;
    };
  }, [artistName, artistLogCacheKey, artistTrackSignature, artistTrackIds]);

  // Helper to get 2-week plays for a track
  const getTrackTwoWeekPlays = (t: Track): number => {
    const identifiers = new Set([
      t.id,
      ...(t.legacyIds || []),
      t.hueq,
      t.title?.trim()
    ].filter((id): id is string => Boolean(id)));
    return Array.from(identifiers).reduce((total, id) => total + (twoWeeksPlaysMap[id] || 0), 0);
  };

  // Top tracks (trending last 2 weeks or all-time descending)
  const topTracks = useMemo(() => {
    return [...artistTracks].sort((a, b) => {
      if (popularMode === 'trending') {
        const playsA = getTrackTwoWeekPlays(a);
        const playsB = getTrackTwoWeekPlays(b);
        if (playsB !== playsA) {
          return playsB - playsA;
        }
      }
      return (b.plays || 0) - (a.plays || 0);
    }).slice(0, 5);
  }, [artistTracks, twoWeeksPlaysMap, popularMode]);

  // Собственные релизы артиста
  const ownAlbums = albums.filter(a => a.artist === artistName || a.mainArtists?.includes(artistName));

  const getAlbumReleaseTime = (album: any): number => {
    if (album.releaseDate) {
      const time = new Date(album.releaseDate).getTime();
      if (!isNaN(time)) return time;
    }
    if (album.year) {
      return new Date(`${album.year}-01-01`).getTime();
    }
    return 0;
  };

  const getAlbumPlays = (album: any): number => {
    return (album.trackIds || []).reduce((sum: number, tid: string) => {
      const tr = tracks.find(t => t.id === tid);
      return sum + (tr?.plays || 0);
    }, 0);
  };

  // Find upcoming expected release for this artist
  const upcomingAlbums = ownAlbums.filter(a => a.isUpcoming);

  // Released albums sorted by date (newest first)
  const releasedAlbums = ownAlbums.filter(a => !a.isUpcoming);
  const sortedByDate = [...releasedAlbums].sort((a, b) => {
    const diff = getAlbumReleaseTime(b) - getAlbumReleaseTime(a);
    if (diff !== 0) return diff;
    return (b.year || 0) - (a.year || 0);
  });

  // 1-й релиз: последний
  const latestRelease = sortedByDate[0] || null;

  // Ещё 3 — самые прослушиваемые за месяц
  const otherReleasesByPlays = latestRelease
    ? sortedByDate.filter(a => a.id !== latestRelease.id).sort((a, b) => getAlbumPlays(b) - getAlbumPlays(a)).slice(0, 3)
    : [];

  const releasedPreview = latestRelease ? [latestRelease, ...otherReleasesByPlays] : [];
  const discographyPreview = [...upcomingAlbums, ...releasedPreview].slice(0, 5);

  const { monthlyPlays, globalRank, status: monthlyStatsStatus } = getArtistStats(artistName);
  const monthlyPlaysDisplay =
    monthlyStatsStatus === 'loading'
      ? '...'
      : monthlyStatsStatus === 'error'
        ? '—'
        : formatCompactNumber(monthlyPlays, isEn);
  const globalRankDisplay =
    monthlyStatsStatus === 'loading'
      ? '...'
      : monthlyStatsStatus === 'error'
        ? '—'
        : `#${globalRank}`;

  // Get Bio and Pick if available
  const cleanArtistName = artistName.trim().toLowerCase();
  const matchingArtistAccounts = artistAccounts.filter(
    a => (a.artistName || '').trim().toLowerCase() === cleanArtistName
  );
  const artistAccount =
    matchingArtistAccounts.find(a => a.status === 'APPROVED' && a.isVerified) ||
    matchingArtistAccounts.find(a => a.isVerified) ||
    matchingArtistAccounts.find(a => a.status === 'APPROVED') ||
    matchingArtistAccounts[0];
  const bio = artistAccount?.bio;
  const pick = artistAccount?.artistPick;

  // 1. Registered artist in Huevify For Artists
  const isRegistered = Boolean(artistAccount);
  // 2. Verified artist (through verification system)
  const isVerified = Boolean(artistAccount && artistAccount.isVerified);
  const artistPhoto = artistAccount?.avatar || getArtistAvatar(artistName) || (topTracks[0] ? getTrackCover(topTracks[0]) : '');

  const pluralizeRu = (count: number, one: string, few: string, many: string): string => {
    const abs = Math.abs(count) % 100;
    const last = abs % 10;
    if (abs > 10 && abs < 20) return many;
    if (last === 1) return one;
    if (last >= 2 && last <= 4) return few;
    return many;
  };

  const availableReleasesCount = releasedAlbums.length;
  const artistDebutYear = useMemo(() => {
    const years = releasedAlbums
      .map(album => {
        const parsedYear = Number(extractReleaseDateParts(album.releaseDate)?.year || album.year || 0);
        return Number.isFinite(parsedYear) && parsedYear > 1900 ? parsedYear : 0;
      })
      .filter(y => y > 0);
    return years.length > 0 ? Math.min(...years) : 0;
  }, [releasedAlbums]);

  const dailyTop25TracksCount = useMemo(() => {
    const idSet = new Set(artistTracks.map(tr => tr.id));
    return (dailyChart || []).slice(0, 25).filter(chartTrack => {
      if (idSet.has(chartTrack.id)) return true;
      if ((chartTrack.artist || '').trim().toLowerCase() === cleanArtistName) return true;
      return Array.isArray(chartTrack.mainArtists) &&
        chartTrack.mainArtists.some(ma => (ma || '').trim().toLowerCase() === cleanArtistName);
    }).length;
  }, [dailyChart, artistTracks, cleanArtistName]);

  const weeklyTop25TracksCount = useMemo(() => {
    const idSet = new Set(artistTracks.map(tr => tr.id));
    return (weeklyChart || []).slice(0, 25).filter(chartTrack => {
      if (idSet.has(chartTrack.id)) return true;
      if ((chartTrack.artist || '').trim().toLowerCase() === cleanArtistName) return true;
      return Array.isArray(chartTrack.mainArtists) &&
        chartTrack.mainArtists.some(ma => (ma || '').trim().toLowerCase() === cleanArtistName);
    }).length;
  }, [weeklyChart, artistTracks, cleanArtistName]);

  const featuredEditorialPlaylists = useMemo(() => {
    if (!editorialPlaylists || editorialPlaylists.length === 0) return [];
    const idSet = new Set(artistTracks.map(tr => tr.id));
    return editorialPlaylists.filter(edPl =>
      edPl.trackIds.some(tid => {
        if (idSet.has(tid)) return true;
        const tr = tracks.find(t => t.id === tid);
        if (!tr) return false;
        if ((tr.artist || '').trim().toLowerCase() === cleanArtistName) return true;
        return Array.isArray(tr.mainArtists) &&
          tr.mainArtists.some(ma => (ma || '').trim().toLowerCase() === cleanArtistName);
      })
    );
  }, [editorialPlaylists, artistTracks, tracks, cleanArtistName]);

  const hasArtistInfoFacts = isVerified || availableReleasesCount > 0 || dailyTop25TracksCount > 0 || weeklyTop25TracksCount > 0 || featuredEditorialPlaylists.length > 0 || isRegistered;

  const isFollowing = isArtistFollowed(artistName);
  const isBlocked = isArtistBlocked(artistName);

  return (
    <div className="h-full overflow-y-auto pb-32 relative w-full page-enter">
        {/* Artist Header */}
        <div 
            className="relative h-[44vh] sm:h-[48vh] md:h-[42vh] min-h-[310px] bg-cover bg-center flex items-end p-5 sm:p-6 md:p-8 animate-appear"
            style={{ backgroundImage: `linear-gradient(to bottom, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0.15) 35%, rgba(18,18,18,0.72) 72%, #121212 100%), url(${artistPhoto})` }}
        >
            <div className="absolute top-4 left-4 z-20">
                <button 
                  onClick={goBack} 
                  className={`w-9 h-9 rounded-full flex items-center justify-center text-white transition active:scale-90 ${
                    isLiquidGlass
                      ? 'max-md:bg-white/[0.16] max-md:backdrop-blur-xl max-md:border max-md:border-white/20 max-md:shadow-[0_4px_12px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.35)] md:w-8 md:h-8 md:bg-black/50'
                      : 'w-8 h-8 bg-black/50'
                  }`}
                >
                  <ArrowLeft size={20}/>
                </button>
            </div>
            <div className="absolute top-4 right-4 z-20">
                <button
                  type="button"
                  onClick={() => setIsArtistMenuOpen(true)}
                  aria-label={isEn ? 'Artist options' : 'Меню артиста'}
                  title={isEn ? 'More' : 'Ещё'}
                  className={`w-9 h-9 rounded-full flex items-center justify-center text-white transition active:scale-90 hover:bg-black/70 ${
                    isLiquidGlass
                      ? 'max-md:bg-white/[0.16] max-md:backdrop-blur-xl max-md:border max-md:border-white/20 max-md:shadow-[0_4px_12px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.35)] md:w-8 md:h-8 md:bg-black/50'
                      : 'w-8 h-8 bg-black/50'
                  }`}
                >
                  <MoreVertical size={18} />
                </button>
            </div>
            <div className="relative z-10 w-full">
                <h1 className="text-4xl sm:text-6xl md:text-8xl font-black tracking-tight mb-2 drop-shadow-2xl text-white leading-tight">{artistName}</h1>
                
                {isVerified ? (
                    <div className="mb-2">
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-500/15 backdrop-blur-md border border-blue-500/30 text-blue-400 shadow-sm">
                            <span className="w-3.5 h-3.5 rounded-full bg-blue-500 flex items-center justify-center text-white shrink-0 shadow-sm shadow-blue-500/30">
                                <Check size={8.5} strokeWidth={3.5} />
                            </span>
                            <span className="text-[10px] sm:text-[11px] font-semibold tracking-wide">
                                {t('verifiedArtist', isEn ? 'Verified artist' : 'Подтвержденный артист')}
                            </span>
                        </div>
                    </div>
                ) : isRegistered ? (
                    <div className="mb-2">
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-black/45 backdrop-blur-md border border-white/10 text-zinc-300 shadow-sm">
                            <span className="w-3.5 h-3.5 rounded-full bg-zinc-600 flex items-center justify-center text-zinc-200 shrink-0 shadow-sm">
                                <Check size={8.5} strokeWidth={3} />
                            </span>
                            <span className="text-[10px] sm:text-[11px] font-medium tracking-wide">
                                {t('registeredArtist', isEn ? 'Registered artist' : 'Зарегистрированный артист')}
                            </span>
                        </div>
                    </div>
                ) : null}

                {isBlocked && (
                    <div className="mb-2">
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-red-500/15 backdrop-blur-md border border-red-500/30 text-red-400 shadow-sm">
                            <Ban size={12} />
                            <span className="text-[10px] sm:text-[11px] font-semibold tracking-wide">
                                {isEn ? 'Blocked' : 'Заблокирован'}
                            </span>
                        </div>
                    </div>
                )}

                <p className="text-zinc-300 font-medium text-sm sm:text-base md:text-lg drop-shadow-md">{monthlyPlaysDisplay} {t('monthlyPlays')}</p>
            </div>
        </div>

        <div className="px-4 sm:px-6 md:px-8 py-5 md:py-6 animate-slide-up">
            <div className="flex items-center justify-between md:justify-start md:gap-5 mb-7">
                {/* Actions group: on mobile Follow + Share sit on the left, Play sits on the right */}
                <div className="flex items-center gap-3">
                    {/* Follow Button */}
                    <button 
                        onClick={() => toggleFollowArtist(artistName)}
                        className={`px-5 py-2 font-bold text-xs sm:text-sm rounded-full uppercase tracking-wider transition ${
                          isLiquidGlass
                            ? isFollowing 
                              ? 'max-md:bg-white/20 max-md:backdrop-blur-xl max-md:border max-md:border-white/30 max-md:text-white max-md:shadow-[0_4px_16px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.35)] max-md:active:scale-95 md:border md:border-white md:text-white md:hover:bg-white/10'
                              : 'max-md:bg-white/[0.08] max-md:backdrop-blur-xl max-md:border max-md:border-white/20 max-md:text-white max-md:shadow-[0_4px_16px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.2)] max-md:active:scale-95 md:border md:border-secondary md:text-white md:hover:border-white'
                            : isFollowing 
                              ? 'border border-white text-white hover:bg-white/10' 
                              : 'border border-secondary text-white hover:border-white'
                        }`}
                    >
                        {isFollowing ? t('following') : t('follow')}
                    </button>

                    {/* Share Artist Button */}
                    <button 
                        onClick={() => openShareModal({
                          type: 'ARTIST',
                          title: artistName,
                          subtitle: t('artist', isEn ? 'Artist' : 'Артист'),
                          cover: artistPhoto || '',
                          artistName: artistName
                        })}
                        className={`transition flex items-center justify-center ${
                          isLiquidGlass
                            ? 'w-10 h-10 rounded-full bg-white/[0.08] backdrop-blur-xl border border-white/20 text-white hover:bg-white/20 active:scale-90 shadow-[0_4px_16px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.2)]'
                            : 'w-10 h-10 rounded-full border border-secondary text-secondary hover:text-white hover:border-white hover:scale-105 active:scale-95'
                        }`}
                        title={isEn ? 'Share on Telegram' : 'Поделиться в Telegram'}
                    >
                        <Share2 size={18} />
                    </button>
                </div>

                {/* Big Play Button: right on mobile, left on desktop */}
                <button 
                    onClick={() => {
                      const playable = topTracks.filter(t => !isTrackBlocked(t));
                      if (playable.length > 0) {
                        playTrack(playable[0], topTracks);
                      } else if (topTracks.length > 0) {
                        playTrack(topTracks[0], topTracks);
                      }
                    }} 
                    className={`w-14 h-14 bg-primary rounded-full flex items-center justify-center transition shadow-primary-glow md:order-first ${
                      isBlocked ? 'opacity-50' : ''
                    } ${
                      isLiquidGlass
                        ? 'max-md:bg-primary/95 max-md:active:scale-95 md:hover:scale-105'
                        : 'hover:scale-105 active:scale-95'
                    }`}
                >
                    <Play size={28} fill="black" className="ml-1 text-black" />
                </button>
            </div>

            <div className="flex flex-col md:flex-row gap-8">
                {/* Main Content */}
                <div className="flex-1">
                    
                    {/* Artist Pick */}
                    {pick && (
                        <div className="mb-8">
                            <h2 className="text-2xl font-bold mb-4">{t('artistPick')}</h2>
                            
                            <div className="flex flex-col gap-2.5 max-w-xl">
                                {/* Refined comment speech bubble: keeps the avatar & bubble tail but blends seamlessly with the dark/glass UI */}
                                {pick.comment && (
                                    <div className="relative self-start animate-fade-in mb-1 max-w-full">
                                        <div className={`px-4 py-2.5 rounded-2xl flex items-center gap-3 relative z-10 transition shadow-lg ${
                                          isLiquidGlass
                                            ? 'bg-zinc-900/90 backdrop-blur-2xl border border-white/15 text-white shadow-[0_8px_24px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.2)]'
                                            : 'bg-zinc-800/95 backdrop-blur-md border border-white/15 text-white shadow-xl'
                                        }`}>
                                            <img 
                                                src={artistPhoto} 
                                                alt={artistName} 
                                                className="w-7 h-7 rounded-full object-cover shrink-0 ring-1 ring-white/25 shadow-sm"
                                            />
                                            <div className="text-xs sm:text-sm font-medium text-zinc-100 leading-snug break-words">
                                                {pick.comment}
                                            </div>
                                        </div>
                                        {/* Speech bubble pointer tail matching bubble glass aesthetic */}
                                        <div className={`w-2.5 h-2.5 rotate-45 ml-6 -mt-1.5 relative z-0 border-r border-b ${
                                          isLiquidGlass
                                            ? 'bg-zinc-900/90 border-white/15'
                                            : 'bg-zinc-800/95 border-white/15'
                                        }`} />
                                    </div>
                                )}

                                <div 
                                    className={`flex items-start gap-3.5 sm:gap-4 cursor-pointer p-3.5 sm:p-4 transition group ${
                                      isLiquidGlass
                                        ? 'max-md:bg-white/[0.08] max-md:backdrop-blur-2xl max-md:border max-md:border-white/15 max-md:rounded-2xl max-md:shadow-[0_8px_24px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.25)] max-md:active:scale-[0.98] md:rounded-2xl md:bg-surface md:hover:bg-surface-highlight'
                                        : 'rounded-2xl bg-surface hover:bg-surface-highlight active:scale-[0.98]'
                                    }`}
                                    onClick={() => {
                                        if (!pick.id) return;
                                        if (pick.type === 'TRACK') {
                                            const targetTrack = tracks.find(t => t.id === pick.id || (t.hueq && t.hueq.toUpperCase() === pick.id.toUpperCase()));
                                            if (targetTrack) {
                                                playTrack(targetTrack);
                                            } else {
                                                const byTitle = tracks.find(t => t.artist === artistName && t.title.toLowerCase() === pick.subtitle?.toLowerCase());
                                                if (byTitle) {
                                                    playTrack(byTitle);
                                                }
                                            }
                                        } else if (pick.type === 'ALBUM') {
                                            setView({ type: 'ALBUM', id: pick.id });
                                        } else if (pick.type === 'PLAYLIST') {
                                            setView({ type: 'PLAYLIST', id: pick.id });
                                        }
                                    }}
                                >
                                    <div className="relative w-20 h-20 shrink-0 group">
                                        <img src={pick.image} className="w-full h-full rounded-xl object-cover shadow-lg" alt={pick.subtitle || ''} />
                                        {pick.type === 'TRACK' && (
                                            <div className="absolute inset-0 bg-black/40 rounded-xl opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                                <Play size={24} fill="white" className="text-white ml-0.5" />
                                            </div>
                                        )}
                                    </div>
                                    <div className="flex flex-col justify-center min-w-0">
                                        <div className="flex items-center gap-2 mb-1">
                                            <div className="w-5 h-5 rounded-full overflow-hidden bg-zinc-800 shrink-0">
                                                <img src={artistPhoto} className="w-full h-full object-cover"/>
                                            </div>
                                            <span className="text-xs text-secondary font-bold truncate">{t('postedBy')} {artistName}</span>
                                        </div>
                                        <div className="font-bold group-hover:underline text-lg truncate">{pick.subtitle}</div>
                                        <div className="text-sm text-secondary">
                                            {pick.type === 'TRACK'
                                              ? (isEn ? 'Track' : 'Трек')
                                              : pick.type === 'PLAYLIST'
                                              ? (isEn ? 'Playlist' : 'Плейлист')
                                              : t('latestRelease', isEn ? 'Release' : 'Релиз')}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Популярное с переключателем Актуальное / За всё время */}
                    <div className="flex items-center justify-between mb-4">
                        <h2 className="text-2xl font-bold">{t('popular')}</h2>
                        <div className={`flex items-center p-0.5 rounded-full border ${
                          isLiquidGlass
                            ? 'bg-white/[0.06] backdrop-blur-xl border-white/15 shadow-inner'
                            : 'bg-zinc-900 border-zinc-800'
                        }`}>
                            <button
                                onClick={() => setPopularMode('trending')}
                                className={`p-1.5 rounded-full transition ${
                                    popularMode === 'trending'
                                        ? 'bg-primary text-black shadow-sm font-bold'
                                        : 'text-secondary hover:text-white'
                                }`}
                                title={isEn ? 'Trending (last 2 weeks)' : 'Актуальное (за 2 недели)'}
                            >
                                <TrendingUp size={16} />
                            </button>
                            <button
                                onClick={() => setPopularMode('alltime')}
                                className={`p-1.5 rounded-full transition ${
                                    popularMode === 'alltime'
                                        ? 'bg-primary text-black font-bold'
                                        : 'text-secondary hover:text-white'
                                }`}
                                title={isEn ? 'All time' : 'За всё время'}
                            >
                                <Disc3 size={16} />
                            </button>
                        </div>
                    </div>
                    <div className="flex flex-col gap-1 mb-8">
                        {isArtistLogLoading && popularMode === 'trending' ? (
                            <SkeletonTrackRows count={5} />
                        ) : topTracks.map((track, idx) => (
                            <TrackRow 
                                key={track.id} 
                                track={track} 
                                index={idx} 
                                queue={topTracks} 
                            />
                        ))}
                    </div>

                    {/* Дискография: вертикальный блок сверху вниз */}
                    <div className="mb-8">
                        <div className="flex items-center justify-between mb-4">
                            <h2 className="text-2xl font-bold">{t('discography')}</h2>
                            <button 
                                onClick={() => setView({ type: 'ARTIST_DISCOGRAPHY', id: artistName })}
                                className="text-xs md:text-sm font-bold text-secondary hover:text-white transition hover:underline"
                            >
                                {t('seeAllDiscography', isEn ? 'Show all' : 'Показать все')}
                            </button>
                        </div>

                        {discographyPreview.length === 0 ? (
                            <p className="text-secondary text-sm">{t('noReleases', isEn ? 'No releases yet' : 'Релизов пока нет')}</p>
                        ) : (
                            <div className="flex flex-col gap-2">
                                {discographyPreview.map((album, idx) => {
                                    const isUpcoming = !!album.isUpcoming;
                                    const isLatest = !isUpcoming && idx === 0 && latestRelease?.id === album.id;
                                    const playsCount = getAlbumPlays(album);
                                    const releaseType = album.type === 'EP' ? 'EP' : album.type === 'Single' ? t('single', isEn ? 'Single' : 'Сингл') : album.type === 'Mixtape' ? (isEn ? 'Mixtape' : 'Микстейп') : t('album', isEn ? 'Album' : 'Альбом');
                                    return (
                                        <div 
                                            key={album.id} 
                                            onClick={() => setView({ type: 'ALBUM', id: album.id })} 
                                            className={`flex items-center justify-between p-2.5 transition group cursor-pointer ${
                                              isLiquidGlass
                                                ? 'max-md:bg-white/[0.06] max-md:backdrop-blur-xl max-md:border max-md:border-white/10 max-md:rounded-2xl max-md:shadow-[0_6px_20px_-4px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.18)] max-md:active:scale-[0.98] md:rounded-lg md:hover:bg-surface-highlight md:bg-surface/40 md:border md:border-white/5'
                                                : 'rounded-lg hover:bg-surface-highlight bg-surface/40 border border-white/5'
                                            }`}
                                        >
                                            <div className="flex items-center gap-3.5 overflow-hidden min-w-0">
                                                <div className="relative w-14 h-14 md:w-16 md:h-16 shrink-0 rounded-xl overflow-hidden shadow-md">
                                                    <img 
                                                        src={getAlbumCover(album.id)} 
                                                        alt={album.title}
                                                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" 
                                                    />
                                                    {!isUpcoming && (
                                                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                                                            <Play size={20} fill="white" className="text-white ml-0.5" />
                                                        </div>
                                                    )}
                                                </div>
                                                <div className="flex flex-col overflow-hidden min-w-0">
                                                    <div className="flex items-center gap-2">
                                                        <span className="font-semibold text-white truncate text-base group-hover:underline">
                                                            {album.title}
                                                        </span>
                                                        {isUpcoming && (
                                                            <span className="px-1.5 py-0.5 rounded text-[10px] md:text-[11px] font-normal text-secondary bg-white/5 border border-white/10 shrink-0">
                                                                {t('expectedRelease', isEn ? 'Upcoming release' : 'Ожидаемый релиз')}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <span className="text-xs text-secondary truncate mt-0.5">
                                                        {album.year || extractReleaseDateParts(album.releaseDate)?.year || ''} • {releaseType} • {album.trackIds.length} {album.trackIds.length === 1 ? t('trackOne', isEn ? 'track' : 'трек') : t('tracksCount', isEn ? 'tracks' : 'треков')}
                                                    </span>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-3 text-secondary group-hover:text-white shrink-0 pl-2">
                                                <ChevronRight size={18} className="opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 transition" />
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>

                {/* About Column */}
                <div className="w-full md:w-1/3">
                    <h2 className="text-2xl font-bold mb-4">{t('about')}</h2>
                    <div 
                      role="button"
                      tabIndex={0}
                      onClick={() => setIsAboutArtistModalOpen(true)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setIsAboutArtistModalOpen(true);
                        }
                      }}
                      className={`overflow-hidden relative group cursor-pointer min-h-[300px] transition active:scale-[0.98] select-none touch-manipulation ${
                        isLiquidGlass
                          ? 'max-md:bg-white/[0.08] max-md:backdrop-blur-2xl max-md:border max-md:border-white/15 max-md:rounded-3xl max-md:shadow-[0_12px_36px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.25)] md:bg-surface md:rounded-2xl md:hover:scale-[1.02]'
                          : 'bg-surface rounded-2xl hover:scale-[1.02]'
                      }`}
                    >
                        {/* Use avatar or fallback to first track cover */}
                        <img 
                            src={artistPhoto} 
                            alt={artistName} 
                            className="w-full h-full object-cover opacity-60 group-hover:opacity-40 transition absolute inset-0 bg-zinc-800 pointer-events-none" 
                        />
                        
                        <div className="absolute inset-0 p-5 sm:p-6 flex flex-col justify-end z-10 pointer-events-none bg-gradient-to-t from-black/90 via-black/40 to-transparent">
                            <div className="flex items-center gap-4 mb-3">
                                <div>
                                    <div className="text-3xl font-black text-white leading-none">{globalRankDisplay}</div>
                                    <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-300 mt-1">{t('inTheWorld', isEn ? 'in the world' : 'в мире')}</div>
                                </div>
                                <div className="h-8 w-px bg-white/20" />
                                <div>
                                    <div className="text-2xl font-black text-white leading-none">{monthlyPlaysDisplay}</div>
                                    <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-300 mt-1">{t('monthlyPlays', isEn ? 'monthly plays' : 'прослушиваний за месяц')}</div>
                                </div>
                            </div>
                            <p className="text-zinc-200 font-medium line-clamp-3 sm:line-clamp-4 text-sm leading-relaxed drop-shadow-md">
                                {bio || (isEn ? `Listen to ${artistName} on Huevify.` : `Слушайте ${artistName} в Huevify.`)}
                            </p>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <ArtistMenuModal
          artistName={artistName}
          artistPhoto={artistPhoto}
          isVerified={isVerified}
          isRegistered={isRegistered}
          isOpen={isArtistMenuOpen}
          onClose={() => setIsArtistMenuOpen(false)}
        />

        {/* About Artist Modal / Window rendered at document root via createPortal to prevent scroll trapping */}
        {isAboutArtistModalOpen && typeof document !== 'undefined' && createPortal(
          <div 
            className="fixed inset-0 bg-black/85 backdrop-blur-md z-[9999] flex items-end sm:items-center justify-center p-0 sm:p-4 md:p-6 animate-fade-in"
            onClick={() => setIsAboutArtistModalOpen(false)}
          >
            <div 
              className={`w-full max-w-2xl max-h-[92vh] sm:max-h-[88vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 sm:p-8 flex flex-col gap-6 relative shadow-[0_24px_64px_rgba(0,0,0,0.85)] border border-white/10 animate-zoom-in scrollbar-thin ${
                isLiquidGlass
                  ? 'bg-zinc-950/95 backdrop-blur-3xl'
                  : 'bg-zinc-950'
              }`}
              onClick={e => e.stopPropagation()}
            >
              {/* Mobile drag handle */}
              <div className="w-12 h-1.5 bg-white/20 rounded-full mx-auto mb-1 sm:hidden shrink-0" />

              {/* Header with Title & Close Button */}
              <div className="flex items-center justify-between pb-2 border-b border-white/10 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <h3 className="text-lg sm:text-xl font-bold text-white tracking-tight truncate">
                    {t('about')} • {artistName}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAboutArtistModalOpen(false)}
                  className="text-zinc-400 hover:text-white p-2 rounded-full hover:bg-white/10 transition shrink-0"
                  title={isEn ? 'Close' : 'Закрыть'}
                >
                  <X size={20} />
                </button>
              </div>

              {/* 1:1 Aspect Ratio Artist Photo (at the very top) */}
              <div className="w-full max-w-[340px] sm:max-w-[380px] aspect-square mx-auto rounded-2xl sm:rounded-3xl overflow-hidden bg-zinc-900 border border-white/10 shadow-2xl shrink-0">
                <img
                  src={artistPhoto}
                  alt={artistName}
                  className="w-full h-full object-cover"
                />
              </div>

              {/* Desktop Layout (md and up): Left (Rank, Monthly plays), Right (Verified badge, Bio) */}
              <div className="hidden md:grid md:grid-cols-12 gap-8 items-start pt-2">
                {/* Left Column */}
                <div className="md:col-span-5 flex flex-col gap-5">
                  <div className="flex flex-col p-4 rounded-2xl bg-white/[0.04] border border-white/10">
                    <span className="text-3xl lg:text-4xl font-black text-white tracking-tight">
                      {globalRankDisplay}
                    </span>
                    <span className="text-xs font-semibold uppercase tracking-wider text-secondary mt-1">
                      {t('inTheWorld', isEn ? 'in the world' : 'в мире')}
                    </span>
                  </div>

                  <div className="flex flex-col p-4 rounded-2xl bg-white/[0.04] border border-white/10">
                    <span className="text-3xl lg:text-4xl font-black text-white tracking-tight">
                      {monthlyPlaysDisplay}
                    </span>
                    <span className="text-xs font-semibold uppercase tracking-wider text-secondary mt-1">
                      {t('monthlyPlays', isEn ? 'monthly plays' : 'прослушиваний за месяц')}
                    </span>
                  </div>
                </div>

                {/* Right Column */}
                <div className="md:col-span-7 flex flex-col gap-4">
                  {isVerified ? (
                    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-500/15 border border-blue-500/30 text-blue-400 self-start shadow-sm">
                      <span className="w-4 h-4 rounded-full bg-blue-500 flex items-center justify-center text-white shrink-0 shadow-sm shadow-blue-500/30">
                        <Check size={10} strokeWidth={3.5} />
                      </span>
                      <span className="text-xs font-bold tracking-wide">
                        {t('verifiedArtist', isEn ? 'Verified artist' : 'Подтвержденный артист')}
                      </span>
                    </div>
                  ) : isRegistered ? (
                    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/[0.06] border border-white/15 text-zinc-300 self-start">
                      <span className="w-4 h-4 rounded-full bg-zinc-600 flex items-center justify-center text-zinc-200 shrink-0 shadow-sm">
                        <Check size={10} strokeWidth={3} />
                      </span>
                      <span className="text-xs font-medium tracking-wide">
                        {t('registeredArtist', isEn ? 'Registered artist' : 'Зарегистрированный артист')}
                      </span>
                    </div>
                  ) : null}

                  <div className="text-zinc-200 text-sm sm:text-base leading-relaxed whitespace-pre-line">
                    {bio || (isEn ? `Listen to ${artistName} on Huevify.` : `Слушайте ${artistName} в Huevify.`)}
                  </div>
                </div>
              </div>

              {/* Phone / Mobile Layout (below md): 1. Галочка, 2. Место в мире, 3. Количество за месяц, 4. Био */}
              <div className="flex md:hidden flex-col gap-4 pt-1">
                {/* 1. Галочка */}
                {isVerified ? (
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-500/15 border border-blue-500/30 text-blue-400 self-start shadow-sm">
                    <span className="w-4 h-4 rounded-full bg-blue-500 flex items-center justify-center text-white shrink-0 shadow-sm shadow-blue-500/30">
                      <Check size={10} strokeWidth={3.5} />
                    </span>
                    <span className="text-xs font-bold tracking-wide">
                      {t('verifiedArtist', isEn ? 'Verified artist' : 'Подтвержденный артист')}
                    </span>
                  </div>
                ) : isRegistered ? (
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/[0.06] border border-white/15 text-zinc-300 self-start">
                    <span className="w-4 h-4 rounded-full bg-zinc-600 flex items-center justify-center text-zinc-200 shrink-0 shadow-sm">
                      <Check size={10} strokeWidth={3} />
                    </span>
                    <span className="text-xs font-medium tracking-wide">
                      {t('registeredArtist', isEn ? 'Registered artist' : 'Зарегистрированный артист')}
                    </span>
                  </div>
                ) : null}

                {/* 2. Место в мире */}
                <div className="flex flex-col p-3.5 rounded-2xl bg-white/[0.04] border border-white/10">
                  <span className="text-2xl font-black text-white tracking-tight">
                    {globalRankDisplay}
                  </span>
                  <span className="text-xs font-semibold uppercase tracking-wider text-secondary mt-0.5">
                    {t('inTheWorld', isEn ? 'in the world' : 'в мире')}
                  </span>
                </div>

                {/* 3. Количество прослушиваний за месяц */}
                <div className="flex flex-col p-3.5 rounded-2xl bg-white/[0.04] border border-white/10">
                  <span className="text-2xl font-black text-white tracking-tight">
                    {monthlyPlaysDisplay}
                  </span>
                  <span className="text-xs font-semibold uppercase tracking-wider text-secondary mt-0.5">
                    {t('monthlyPlays', isEn ? 'monthly plays' : 'прослушиваний за месяц')}
                  </span>
                </div>

                {/* 4. Био */}
                <div className="text-zinc-200 text-sm leading-relaxed whitespace-pre-line pt-2 border-t border-white/10">
                  {bio || (isEn ? `Listen to ${artistName} on Huevify.` : `Слушайте ${artistName} в Huevify.`)}
                </div>
              </div>

              {/* Automatic Artist Info Card (below biography) */}
              {hasArtistInfoFacts && (
                <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 sm:p-5 flex flex-col gap-4">
                  <h4 className="text-base sm:text-lg font-bold text-white tracking-tight">
                    {isEn ? 'Artist info' : 'Информация об исполнителе'}
                  </h4>

                  <div className="flex flex-col gap-3.5 text-xs sm:text-sm text-zinc-300 leading-relaxed">
                    {isVerified && (
                      <div className="flex items-start gap-3">
                        <span className="w-5 h-5 rounded-full bg-blue-500 flex items-center justify-center text-white shrink-0 mt-0.5 shadow-sm shadow-blue-500/30">
                          <Check size={11} strokeWidth={3.5} />
                        </span>
                        <span>
                          {isEn
                            ? `In accordance with Huevify requirements, ${artistName} has verified their profile and holds verified artist privileges.`
                            : `Согласно требованиям Huevify, ${artistName} прошёл(-ла) проверку своего профиля и имеет особые привилегии подтвержденного(-ой) артиста(-ки).`}
                        </span>
                      </div>
                    )}

                    {availableReleasesCount > 0 && (
                      <div className="flex items-start gap-3">
                        <span className="w-5 h-5 flex items-center justify-center text-zinc-300 shrink-0 mt-0.5">
                          <Music2 size={17} />
                        </span>
                        <span>
                          {isEn ? (
                            <>
                              {artistDebutYear > 0
                                ? `${artistName} has been releasing music since ${artistDebutYear}, with `
                                : `${artistName} has `}
                              {availableReleasesCount} {availableReleasesCount === 1 ? 'release' : 'releases'} available to stream on Huevify.
                            </>
                          ) : (
                            <>
                              {artistDebutYear > 0
                                ? `${artistName} выпускает музыку с ${artistDebutYear} года, всего есть `
                                : `У ${artistName} есть `}
                              {availableReleasesCount} {pluralizeRu(availableReleasesCount, 'релиз', 'релиза', 'релизов')},{' '}
                              {availableReleasesCount % 10 === 1 && availableReleasesCount % 100 !== 11
                                ? 'который доступен'
                                : 'которые доступны'} для прослушивания в Huevify.
                            </>
                          )}
                        </span>
                      </div>
                    )}

                    {dailyTop25TracksCount > 0 && (
                      <div className="flex items-start gap-3">
                        <span className="w-5 h-5 flex items-center justify-center text-zinc-300 shrink-0 mt-0.5">
                          <BarChart2 size={17} />
                        </span>
                        <span>
                          {isEn ? (
                            <>
                              Currently, {dailyTop25TracksCount} {dailyTop25TracksCount === 1 ? 'track is' : 'tracks are'} featured in Huevify Daily Top 25.
                            </>
                          ) : (
                            <>
                              На данный момент в Huevify Daily Top 25{' '}
                              {dailyTop25TracksCount % 10 >= 2 && dailyTop25TracksCount % 10 <= 4 && (dailyTop25TracksCount % 100 < 10 || dailyTop25TracksCount % 100 >= 20)
                                ? 'находятся'
                                : 'находится'}{' '}
                              {dailyTop25TracksCount} {pluralizeRu(dailyTop25TracksCount, 'трек', 'трека', 'треков')} артиста(-ки).
                            </>
                          )}
                        </span>
                      </div>
                    )}

                    {weeklyTop25TracksCount > 0 && (
                      <div className="flex items-start gap-3">
                        <span className="w-5 h-5 flex items-center justify-center text-zinc-300 shrink-0 mt-0.5">
                          <BarChart2 size={17} />
                        </span>
                        <span>
                          {isEn ? (
                            <>
                              Currently, {weeklyTop25TracksCount} {weeklyTop25TracksCount === 1 ? 'track is' : 'tracks are'} featured in Huevify Weekly Top 25.
                            </>
                          ) : (
                            <>
                              На данный момент в Huevify Weekly Top 25{' '}
                              {weeklyTop25TracksCount % 10 >= 2 && weeklyTop25TracksCount % 10 <= 4 && (weeklyTop25TracksCount % 100 < 10 || weeklyTop25TracksCount % 100 >= 20)
                                ? 'находятся'
                                : 'находится'}{' '}
                              {weeklyTop25TracksCount} {pluralizeRu(weeklyTop25TracksCount, 'трек', 'трека', 'треков')} артиста(-ки).
                            </>
                          )}
                        </span>
                      </div>
                    )}

                    {featuredEditorialPlaylists.length > 0 && (
                      <div className="flex items-start gap-3">
                        <span className="w-5 h-5 flex items-center justify-center text-zinc-300 shrink-0 mt-0.5">
                          <ListMusic size={17} />
                        </span>
                        <span>
                          {isEn ? (
                            <>
                              Featured in Huevify editorial {featuredEditorialPlaylists.length === 1 ? 'playlist' : 'playlists'}: {featuredEditorialPlaylists.map(p => p.name).join(', ')}.
                            </>
                          ) : (
                            <>
                              Музыка артиста(-ки) представлена{' '}
                              {featuredEditorialPlaylists.length === 1
                                ? 'в редакционном плейлисте Huevify'
                                : 'в редакционных плейлистах Huevify'}
                              : {featuredEditorialPlaylists.map(p => p.name).join(', ')}.
                            </>
                          )}
                        </span>
                      </div>
                    )}

                    {isRegistered && (
                      <div className="flex items-start gap-3">
                        <span className="w-5 h-5 rounded-full bg-zinc-600 flex items-center justify-center text-zinc-200 shrink-0 mt-0.5">
                          <Check size={11} strokeWidth={3} />
                        </span>
                        <span>
                          {isEn ? 'Profile verified in Huevify For Artists.' : 'Профиль подтвержден в Huevify For Artists.'}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

export const Library = () => {
  const { 
    view, playlists, editorialPlaylists, tracks, albums, isLiked, toggleLike, playTrack, 
    removeFromPlaylist, goBack, setCreatePlaylistOpen, setPlaylistIdToEdit, setView, 
    toggleAlbumLike, isAlbumLiked, deletePlaylist, openAddToPlaylist, recentlyPlayed, dailyMix,
    goToArtist, getArtistStats, followedArtists, toggleFollowArtist, isArtistFollowed, isTrackBlocked,
    currentUser, togglePlaylistSave, getAlbumCover, changeAlbumCover, dailyChart, weeklyChart, artistAccounts, getTrackCover, getArtistAvatar,
    currentTrack, isPlaying, t, appSettings, showNotification, completeAnnouncementTransition, openShareModal,
    wrapped2026Summary, loadOrComputeWrapped2026, trackPlaysStatus
  } = useStore();
  const isLiquidGlass = appSettings?.liquidGlassNav !== false;
  const isEn = appSettings?.language === 'English';

  useEffect(() => {
    if (
      view.type === 'PLAYLIST' &&
      typeof (view as any).id === 'string' &&
      (view as any).id.startsWith('wrapped_2026_') &&
      (!wrapped2026Summary || wrapped2026Summary.version !== WRAPPED_DATA_VERSION)
    ) {
      loadOrComputeWrapped2026();
    }
  }, [view, wrapped2026Summary?.version]);

  const [isCoverPickerOpen, setCoverPickerOpen] = useState(false);

  // Dynamic adaptive palette extracted from release/playlist cover
  const [adaptivePalette, setAdaptivePalette] = useState<ExtractedColors | null>(null);

  const currentDetailCover = useMemo(() => {
    if (view.type === 'ALBUM') {
      const albId = (view as any).id;
      const alb = albums.find(a => a && (a.id === albId || String(a.id) === String(albId) || (a.title && String(a.title).toLowerCase() === String(albId || '').toLowerCase())));
      if (alb) return getAlbumCover(alb.id);
    } else if (view.type === 'PLAYLIST') {
      const pid = (view as any).id;
      if (pid === 'history') {
        return recentlyPlayed.length > 0 ? getTrackCover(recentlyPlayed[0]) : '';
      }
      if (pid === 'daily_mix') {
        if (dailyMix.length === 0) return '';
        const leadArtist = dailyMix[0].artist;
        return (leadArtist ? getArtistAvatar(leadArtist) : undefined) || getTrackCover(dailyMix[0]);
      }
      const edPl = editorialPlaylists.find(p => p.id === pid);
      if (edPl) {
        if (edPl.trackIds.length === 0) return '';
        const first = tracks.find(t => t && t.id === edPl.trackIds[0]);
        if (!first) return '';
        return (first.artist ? getArtistAvatar(first.artist) : undefined) || getTrackCover(first);
      }
      const pl = playlists.find(p => p && (p.id === pid || String(p.id) === String(pid)));
      if (pl?.customCover) return pl.customCover;
      if (pl?.tracks && pl.tracks.length > 0) {
        const first = tracks.find(t => t && t.id === pl.tracks[0]);
        if (first) return getTrackCover(first);
      }
    }
    return '';
  }, [view, albums, playlists, tracks, recentlyPlayed, dailyMix, getAlbumCover, getTrackCover, getArtistAvatar, appSettings?.albumCoverIndexes]);

  useEffect(() => {
    if (!currentDetailCover) {
      setAdaptivePalette(null);
      return;
    }

    let isCancelled = false;
    const cached = getCachedColor(currentDetailCover);
    if (cached) {
      setAdaptivePalette(cached);
      return;
    }

    extractColorFromImage(currentDetailCover, (view as any).id || '').then(colors => {
      if (!isCancelled) {
        setAdaptivePalette(colors);
      }
    });

    return () => {
      isCancelled = true;
    };
  }, [currentDetailCover, (view as any).id]);

  const handleCreate = () => {
    setPlaylistIdToEdit(null);
    setCreatePlaylistOpen(true);
  };

  const handleEditPlaylist = (id: string, e: React.MouseEvent) => {
      e.stopPropagation();
      setPlaylistIdToEdit(id);
      setCreatePlaylistOpen(true);
  };

  // --- LIBRARY ROOT VIEW ---
  if (view.type === 'LIBRARY') {
      // System playlists OR Owned by me OR Saved by me
      // Always ensure current user's Liked Songs playlist is present as the first item
      const currentLikedId = currentUser ? `liked_${currentUser.id}` : 'liked';
      let userLikedPl = playlists.find(p => p.id === currentLikedId || (currentUser && p.id.startsWith('liked') && p.ownerId === currentUser.id));
      if (!userLikedPl) {
          const guestLiked = playlists.find(p => p.id === 'liked');
          userLikedPl = {
              id: currentLikedId,
              name: t('likedSongs'),
              tracks: guestLiked?.tracks || [],
              isSystem: true,
              description: 'Your favorite tracks',
              ownerId: currentUser?.id
          };
      }

      const otherPlaylists = playlists.filter(pl => {
          if (pl.id.startsWith('liked') || pl.id === 'liked') return false;
          return pl.isSystem || 
          (currentUser && pl.ownerId === currentUser.id) ||
          (currentUser && pl.savedBy?.includes(currentUser.id));
      }).sort((left, right) => {
          const ownerOrder = Number(left.ownerId !== currentUser?.id) - Number(right.ownerId !== currentUser?.id);
          return ownerOrder || left.name.localeCompare(right.name) || left.id.localeCompare(right.id);
      });
      
      const likedAlbums = albums.filter(a => isAlbumLiked(a.id));

      const likedTracksCount = userLikedPl.tracks.length;

      return (
          <div className="h-full overflow-y-auto pb-32 relative w-full page-enter px-4 md:px-8 py-8 space-y-9">
              <div>
                  <h1 className="text-3xl font-bold mb-6">{t('library')}</h1>

                  {/* 1. TOP BLOCK: Liked Songs (Плейлист Любимые треки) */}
                  <div 
                      onClick={() => setView({ type: 'PLAYLIST', id: userLikedPl.id })}
                      className={`group cursor-pointer p-4 md:p-5 flex items-center justify-between transition duration-200 hover-scale ${
                        isLiquidGlass
                          ? 'max-md:bg-white/[0.08] max-md:backdrop-blur-2xl max-md:border max-md:border-white/15 max-md:rounded-2xl max-md:shadow-[0_12px_28px_-6px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.25)] md:rounded-xl md:bg-gradient-to-r md:from-surface md:to-surface/60 md:hover:from-surface-highlight md:hover:to-surface'
                          : 'rounded-xl bg-gradient-to-r from-surface to-surface/60 hover:from-surface-highlight hover:to-surface'
                      }`}
                  >
                      <div className="flex items-center gap-4 md:gap-5 min-w-0">
                          <div className="w-16 h-16 md:w-20 md:h-20 rounded-lg bg-gradient-to-br from-indigo-700 to-blue-400 flex items-center justify-center shadow-lg shrink-0 group-hover:shadow-indigo-500/20 transition-all">
                              <Heart size={32} fill="white" className="text-white md:w-9 md:h-9" />
                          </div>
                          <div className="flex flex-col min-w-0">
                              <span className="text-xs uppercase tracking-wider text-secondary font-semibold">{t('playlist')}</span>
                              <h2 className="text-lg md:text-2xl font-bold text-white truncate group-hover:text-primary transition-colors">
                                  {userLikedPl.name}
                              </h2>
                              <p className="text-xs md:text-sm text-secondary truncate mt-0.5">
                                  {likedTracksCount} {likedTracksCount === 1 ? t('trackOne') : t('tracksCount')}
                              </p>
                          </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0 ml-4">
                          <div className="w-11 h-11 md:w-12 md:h-12 bg-primary rounded-full flex items-center justify-center shadow-primary-glow opacity-90 md:opacity-0 group-hover:opacity-100 group-hover:scale-105 transition-all duration-200">
                              <Play fill="black" size={20} className="text-black ml-0.5" />
                          </div>
                      </div>
                  </div>
              </div>

              {/* 2. BLOCK: Albums (Альбомы) */}
              {likedAlbums.length > 0 && (
                  <div>
                      <div className="flex items-center justify-between mb-3">
                          <div className="flex items-baseline gap-2">
                              <h2 className="text-lg md:text-xl font-bold text-white">{t('albums')}</h2>
                              <span className="text-xs text-secondary font-normal">{likedAlbums.length}</span>
                          </div>
                      </div>
                      <div className="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 md:gap-5">
                          {likedAlbums.map(album => (
                              <div 
                                  key={album.id} 
                                  onClick={() => setView({ type: 'ALBUM', id: album.id })}
                                  className={`p-3 md:p-4 rounded-lg cursor-pointer transition group hover-scale ${
                                    isLiquidGlass
                                      ? 'max-md:bg-white/[0.06] max-md:backdrop-blur-xl max-md:border max-md:border-white/10 max-md:rounded-2xl max-md:shadow-[0_8px_20px_-4px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.18)] max-md:active:scale-95 md:bg-surface md:hover:bg-surface-highlight'
                                      : 'bg-surface hover:bg-surface-highlight'
                                  }`}
                              >
                                  <div className="aspect-square mb-3 md:mb-4 shadow-lg rounded-md overflow-hidden bg-surface-highlight relative">
                                      <img src={getAlbumCover(album.id)} className="w-full h-full object-cover" alt="" />
                                      <div className="absolute bottom-2 right-2 w-8 h-8 md:w-10 md:h-10 bg-primary rounded-full flex items-center justify-center shadow-primary-glow opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-300">
                                          <Play fill="black" size={16} className="text-black ml-1 md:w-5 md:h-5" />
                                      </div>
                                  </div>
                                  <h3 className="font-bold truncate text-white text-sm md:text-base">{album.title}</h3>
                                  <p className="text-xs md:text-sm text-secondary truncate">{album.artist}</p>
                              </div>
                          ))}
                      </div>
                  </div>
              )}

              {/* 3. BLOCK: Artists (Артисты) */}
              {followedArtists.length > 0 && (
                  <div>
                      <div className="flex items-center justify-between mb-3">
                          <div className="flex items-baseline gap-2">
                              <h2 className="text-lg md:text-xl font-bold text-white">{t('artists')}</h2>
                              <span className="text-xs text-secondary font-normal">{followedArtists.length}</span>
                          </div>
                      </div>
                      <div className="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 md:gap-5">
                          {followedArtists.map(artistName => {
                              const acc = artistAccounts.find(a => a.artistName === artistName);
                              const artistTrack = tracks.find(t => t.artist === artistName);
                              const image = acc?.avatar || (artistTrack ? getTrackCover(artistTrack) : undefined);

                              return (
                                  <div 
                                      key={artistName} 
                                      onClick={() => goToArtist(artistName)}
                                      className={`p-3 md:p-4 rounded-lg cursor-pointer transition group hover-scale text-center ${
                                        isLiquidGlass
                                          ? 'max-md:bg-white/[0.06] max-md:backdrop-blur-xl max-md:border max-md:border-white/10 max-md:rounded-2xl max-md:shadow-[0_8px_20px_-4px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.18)] max-md:active:scale-95 md:bg-surface md:hover:bg-surface-highlight'
                                          : 'bg-surface hover:bg-surface-highlight'
                                      }`}
                                  >
                                      <div className="aspect-square mb-3 md:mb-4 shadow-lg flex items-center justify-center rounded-full overflow-hidden bg-surface-highlight relative mx-auto max-md:border max-md:border-white/15">
                                          {image ? (
                                              <img src={image} className="w-full h-full object-cover" alt="" />
                                          ) : (
                                              <User size={32} className="text-secondary md:w-10 md:h-10" />
                                          )}
                                      </div>
                                      <h3 className="font-bold truncate text-white text-sm md:text-base">{artistName}</h3>
                                      <p className="text-xs md:text-sm text-secondary truncate">{t('artist')}</p>
                                  </div>
                              );
                          })}
                      </div>
                  </div>
              )}

              {/* 4. BLOCK: Playlists (Плейлисты) */}
              <div>
                  <div className="flex items-center justify-between mb-3">
                      <div className="flex items-baseline gap-2">
                          <h2 className="text-lg md:text-xl font-bold text-white">{t('playlists')}</h2>
                          <span className="text-xs text-secondary font-normal">{otherPlaylists.length}</span>
                      </div>
                  </div>
                  <div className="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 md:gap-5">
                      {/* FIRST ITEM: Create Playlist Button Card */}
                      <div 
                          onClick={handleCreate}
                          className={`p-3 md:p-4 rounded-lg cursor-pointer transition group hover-scale border flex flex-col justify-between ${
                            isLiquidGlass
                              ? 'max-md:bg-white/[0.05] max-md:backdrop-blur-xl max-md:border-white/15 max-md:rounded-2xl max-md:shadow-[0_8px_20px_-4px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.15)] max-md:active:scale-95 md:bg-surface/50 md:hover:bg-surface-highlight md:border-dashed md:border-white/10 md:hover:border-primary/50'
                              : 'bg-surface/50 hover:bg-surface-highlight border-dashed border-white/10 hover:border-primary/50'
                          }`}
                      >
                          <div className={`aspect-square mb-3 md:mb-4 shadow-lg flex items-center justify-center rounded-md overflow-hidden relative transition-colors ${
                            isLiquidGlass
                              ? 'max-md:bg-white/[0.06] max-md:rounded-xl md:bg-surface-highlight/70 md:group-hover:bg-primary/20'
                              : 'bg-surface-highlight/70 group-hover:bg-primary/20'
                          }`}>
                              <div className="w-12 h-12 md:w-14 md:h-14 rounded-full bg-white/10 group-hover:bg-primary group-hover:text-black flex items-center justify-center text-white transition-all duration-300">
                                  <Plus size={28} className="transition-transform group-hover:scale-110" />
                              </div>
                          </div>
                          <div>
                              <h3 className="font-bold truncate text-white text-sm md:text-base group-hover:text-primary transition-colors">
                                  {t('createPlaylist')}
                              </h3>
                              <p className="text-xs md:text-sm text-secondary truncate">
                                  {t('playlist')}
                              </p>
                          </div>
                      </div>

                      {otherPlaylists.map(pl => {
                          let cover = pl.customCover;
                          if (!cover && pl.tracks.length > 0) {
                              const t = tracks.find(t => t.id === pl.tracks[0]);
                              if (t) cover = getTrackCover(t);
                          }
                          const subText = pl.isSystem ? t('system') : `${t('by')} ${pl.creatorName || t('you')}`;

                          return (
                              <div 
                                  key={pl.id} 
                                  onClick={() => setView({ type: 'PLAYLIST', id: pl.id })}
                                  className={`p-3 md:p-4 rounded-lg cursor-pointer transition group hover-scale ${
                                    isLiquidGlass
                                      ? 'max-md:bg-white/[0.06] max-md:backdrop-blur-xl max-md:border max-md:border-white/10 max-md:rounded-2xl max-md:shadow-[0_8px_20px_-4px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.18)] max-md:active:scale-95 md:bg-surface md:hover:bg-surface-highlight'
                                      : 'bg-surface hover:bg-surface-highlight'
                                  }`}
                              >
                                  <div className="aspect-square mb-3 md:mb-4 shadow-lg flex items-center justify-center rounded-md overflow-hidden bg-surface-highlight relative max-md:rounded-xl">
                                      {pl.id.startsWith('wrapped_2026_') ? (
                                          <WrappedPlaylistCover
                                            size="lg"
                                            topCoverUrl={cover}
                                            trackCount={pl.tracks?.length || 50}
                                            className="w-full h-full"
                                          />
                                      ) : cover ? (
                                          <img src={cover} className="w-full h-full object-cover" alt="" />
                                      ) : (
                                          <ListMusic size={32} className="text-secondary md:w-10 md:h-10" />
                                      )}
                                      <div
                                          onClick={(e) => {
                                              e.stopPropagation();
                                              const plTracks = (pl.tracks || [])
                                                .map((tid: string) => tracks.find(tr => tr.id === tid))
                                                .filter((tr): tr is NonNullable<typeof tr> => Boolean(tr && !tr.isUnreleased && tr.url));
                                              if (plTracks.length > 0) {
                                                  playTrack(plTracks[0], plTracks, undefined, pl.id);
                                              }
                                          }}
                                          className="absolute bottom-2 right-2 w-8 h-8 md:w-10 md:h-10 bg-primary rounded-full flex items-center justify-center shadow-primary-glow opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-300"
                                      >
                                          <Play fill="black" size={16} className="text-black ml-1 md:w-5 md:h-5" />
                                      </div>
                                  </div>
                                  <h3 className="font-bold truncate text-white text-sm md:text-base">{pl.name}</h3>
                                  <p className="text-xs md:text-sm text-secondary truncate">{subText}</p>
                              </div>
                          );
                      })}
                  </div>
              </div>
          </div>
      );
  }

  // --- CHARTS VIEW ---
  if (view.type === 'CHARTS') {
      return (
        <div className="h-full overflow-y-auto pb-32 relative w-full page-enter">
            <div className="p-8 bg-gradient-to-b from-purple-900 to-background animate-appear">
                 <div className="absolute top-4 left-4 z-20">
                    <button 
                      onClick={goBack} 
                      className={`w-9 h-9 rounded-full flex items-center justify-center text-white transition active:scale-90 ${
                        isLiquidGlass
                          ? 'max-md:bg-white/[0.16] max-md:backdrop-blur-xl max-md:border max-md:border-white/20 max-md:shadow-[0_4px_12px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.35)] md:w-8 md:h-8 md:bg-black/50'
                          : 'w-8 h-8 bg-black/50'
                      }`}
                    >
                      <ArrowLeft size={20}/>
                    </button>
                 </div>
                 <h1 className="text-3xl md:text-5xl font-bold mt-8 mb-4">Huevify Daily Top 25</h1>
                 <p className="text-white/70">{t('chartDesc')}</p>
            </div>
            <div className="px-4 md:px-8 py-4 animate-slide-up">
               {dailyChart.length === 0 ? (
                   <div className="text-center py-16 flex flex-col items-center justify-center gap-3">
                       <div className="w-12 h-12 rounded-full bg-surface-highlight flex items-center justify-center text-primary">
                           <Clock size={24} />
                       </div>
                       <h3 className="text-lg font-semibold text-white">{t('chartCyclePendingTitle', isEn ? 'Daily tracking in progress' : 'Суточный учёт в процессе')}</h3>
                       <p className="text-sm text-secondary max-w-md">
                           {t('chartCyclePendingDesc', isEn ? 'Plays for today are being recorded. Top 25 updates daily at 21:00 UTC+3.' : 'Прослушивания за текущие сутки фиксируются. Обновление и публикация Top 25 происходят каждый день ровно в 21:00 UTC+3.')}
                       </p>
                   </div>
               ) : (
                   <div className="flex flex-col gap-1">
                       {dailyChart.map((track, idx) => (
                           <TrackRow 
                               key={track.id} 
                               track={track} 
                               index={idx} 
                               queue={dailyChart} 
                               showDailyPlays={true} 
                           />
                       ))}
                   </div>
               )}
            </div>
        </div>
      );
  }

  // --- WEEKLY CHARTS VIEW ---
  if (view.type === 'WEEKLY_CHARTS') {
      return (
        <div className="h-full overflow-y-auto pb-32 relative w-full page-enter">
            <div className="p-8 bg-gradient-to-b from-cyan-900 via-teal-950/65 to-background animate-appear">
                 <div className="absolute top-4 left-4 z-20">
                    <button 
                      onClick={goBack} 
                      className={`w-9 h-9 rounded-full flex items-center justify-center text-white transition active:scale-90 ${
                        isLiquidGlass
                          ? 'max-md:bg-white/[0.16] max-md:backdrop-blur-xl max-md:border max-md:border-white/20 max-md:shadow-[0_4px_12px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.35)] md:w-8 md:h-8 md:bg-black/50'
                          : 'w-8 h-8 bg-black/50'
                      }`}
                    >
                      <ArrowLeft size={20}/>
                    </button>
                 </div>
                 <h1 className="text-3xl md:text-5xl font-bold mt-8 mb-4">Huevify Weekly Top 25</h1>
                 <p className="text-white/75">{t('weeklyChartDesc')}</p>
            </div>
            <div className="px-4 md:px-8 py-4 animate-slide-up">
               {weeklyChart.length === 0 ? (
                   <div className="text-center py-16 flex flex-col items-center justify-center gap-3">
                       <div className="w-12 h-12 rounded-full bg-surface-highlight flex items-center justify-center text-cyan-400">
                           <Clock size={24} />
                       </div>
                       <h3 className="text-lg font-semibold text-white">{t('weeklyChartCyclePendingTitle', isEn ? 'Weekly tracking in progress' : 'Недельный учёт в процессе')}</h3>
                       <p className="text-sm text-secondary max-w-md">
                           {t('weeklyChartCyclePendingDesc', isEn ? 'Plays for this week are being recorded. Huevify Weekly Top 25 updates every Thursday at 21:00 UTC+3.' : 'Прослушивания за текущую неделю фиксируются. Обновление Huevify Weekly Top 25 происходит каждый четверг в 21:00 UTC+3.')}
                       </p>
                   </div>
               ) : (
                   <div className="flex flex-col gap-1">
                       {weeklyChart.map((track, idx) => (
                           <TrackRow 
                               key={track.id} 
                               track={track} 
                               index={idx} 
                               queue={weeklyChart} 
                               showWeeklyPlays={true} 
                           />
                       ))}
                   </div>
               )}
            </div>
        </div>
      );
  }

  // --- ARTIST DISCOGRAPHY VIEW ---
  if (view.type === 'ARTIST_DISCOGRAPHY') {
      return <ArtistDiscography artistName={(view as any).id} />;
  }

  // --- ARTIST VIEW ---
  if (view.type === 'ARTIST') {
      return <ArtistView artistName={(view as any).id} />;
  }

  // --- Render Album or Playlist Detail ---
  if (view.type === 'PLAYLIST' || view.type === 'ALBUM') {
    let title = "", subtitle = "", cover = "", description = "", items: any[] = [];
    let expectedTrackCount = 0;
    let isTrackListLoading = false;
    let year: number | undefined = undefined;
    let fullReleaseDate: string | undefined = undefined;
    let label = "";
    let isPlaylist = view.type === 'PLAYLIST';
    let id = (view as any).id;
    let isLikedSongs = Boolean(id && typeof id === 'string' && id.startsWith('liked'));
    let isHistory = id === 'history';
    let isDailyMix = id === 'daily_mix';
    let isWrapped2026Playlist = Boolean(id && typeof id === 'string' && id.startsWith('wrapped_2026_'));
    let activeEditorialPlaylist: EditorialPlaylist | undefined = isPlaylist
      ? editorialPlaylists.find(p => p.id === id)
      : undefined;
    let isEditorialPlaylist = Boolean(activeEditorialPlaylist);
    let isSystem = false;
    let playlistOwnerId: string | undefined;
    let creatorName: string | undefined;
    let creatorAvatar: string | undefined;
    let releaseType = "Album"; // Default
    let hasMultipleCovers = false;
    let allAlbumArtists: string[] = [];
    let currentAlbumObj: any = null;
    let isSavedPlaylist = false;
    let isPublic = false;
    
    if (isPlaylist) {
      if (isHistory) {
         title = t('recentlyPlayed');
         subtitle = `${recentlyPlayed.length} ${t('songs')}`;
         isSystem = true;
         items = recentlyPlayed;
         if (recentlyPlayed.length > 0) cover = getTrackCover(recentlyPlayed[0]);
         releaseType = t('playlist');
      } else if (isDailyMix) {
         title = t('dailyMix');
         subtitle = `${dailyMix.length} ${t('songs')}`;
         description = t('dailyMixDesc');
         isSystem = true;
         items = dailyMix;
         if (dailyMix.length > 0) cover = getTrackCover(dailyMix[0]);
         releaseType = t('dailyMixLabel');
      } else if (activeEditorialPlaylist) {
         title = activeEditorialPlaylist.name;
         description = activeEditorialPlaylist.description;
         isSystem = true;
         creatorName = 'Huevify';
         creatorAvatar = HUEVIFY_LOGO_URL;
         releaseType = isEn ? 'Editorial Playlist' : 'Редакционный плейлист';
         expectedTrackCount = activeEditorialPlaylist.trackIds.length;
         items = activeEditorialPlaylist.trackIds
           .map((tid: string) => tracks.find(t => t && t.id === tid))
           .filter(Boolean);
         isTrackListLoading = expectedTrackCount > 0 && tracks.length === 0;
         if (items.length > 0) {
           cover = (items[0].artist ? getArtistAvatar(items[0].artist) : undefined) || getTrackCover(items[0]);
         }
         subtitle = `${isEn ? 'Huevify Editorial' : 'Редакция Huevify'} • ${items.length} ${t('songs')}`;
      } else {
          let pl: any = undefined;
          if (isLikedSongs) {
              const currentLikedId = currentUser ? `liked_${currentUser.id}` : 'liked';
              pl = playlists.find(p => p.id === currentLikedId || (currentUser && typeof p.id === 'string' && p.id.startsWith('liked') && p.ownerId === currentUser.id));
              if (!pl) {
                  pl = playlists.find(p => p.id === 'liked');
              }
              if (!pl) {
                  pl = {
                      id: currentLikedId,
                      name: t('likedSongs'),
                      tracks: [],
                      isSystem: true,
                      description: 'Your favorite tracks',
                      ownerId: currentUser?.id
                  };
              }
          } else {
              pl = playlists.find(p => p && (p.id === id || String(p.id) === String(id)));
          }
          if (!pl) {
             return (
                 <div className="flex flex-col items-center justify-center h-full pb-32">
                     <h2 className="text-2xl font-bold mb-4">{t('notFound')}</h2>
                     <button onClick={() => setView({type:'HOME'})} className="px-6 py-2 bg-white text-black rounded-full font-bold">{t('returnHome')}</button>
                 </div>
             );
          }
          title = pl.name || (isEn ? 'Playlist' : 'Плейлист');
          subtitle = `${t('playlist')} • ${(pl.tracks || []).length} ${t('songs')}`;
          description = pl.description || "";
          isSystem = !!pl.isSystem;
          label = "Huevify User Playlist";
          playlistOwnerId = pl.ownerId;
          creatorName = pl.creatorName;
          creatorAvatar = pl.creatorAvatar;
          releaseType = t('playlist');
          isPublic = !!pl.isPublic;
          isSavedPlaylist = Boolean(currentUser && pl.savedBy && Array.isArray(pl.savedBy) && pl.savedBy.includes(currentUser.id));
          
          if (isLikedSongs) {
              title = t('likedSongs');
          } else if (pl.customCover) {
              cover = pl.customCover;
          } else {
              const firstTrack = (pl.tracks || []).length > 0 ? tracks.find(t => t && t.id === pl.tracks[0]) : null;
              cover = firstTrack ? getTrackCover(firstTrack) : "";
          }
          expectedTrackCount = (pl.tracks || []).length;
          items = (pl.tracks || []).map((tid: string) => tracks.find(t => t && t.id === tid)).filter(Boolean);
          isTrackListLoading = expectedTrackCount > 0 && tracks.length === 0;
      }
    } else {
      const alb = albums.find(a => a && (a.id === id || String(a.id) === String(id) || (a.title && String(a.title).toLowerCase() === String(id || '').toLowerCase())));
      if (!alb) {
        return (
          <div className="flex flex-col items-center justify-center h-full pb-32">
            <h2 className="text-2xl font-bold mb-4">{t('notFound')}</h2>
            <button onClick={() => setView({type:'HOME'})} className="px-6 py-2 bg-white text-black rounded-full font-bold">{t('returnHome')}</button>
          </div>
        );
      }
      title = alb.title || (isEn ? 'Release' : 'Релиз');
      currentAlbumObj = alb;
      
      allAlbumArtists = [alb.artist, ...(alb.mainArtists || [])].filter(Boolean);
      
      subtitle = `${alb.type || 'Album'} • ${alb.artist || ''}`;
      if (alb.year) subtitle += ` • ${alb.year}`;
      cover = getAlbumCover(alb.id);
      expectedTrackCount = (alb.trackIds || []).length;
      items = (alb.trackIds || []).map(tid => tracks.find(t => t && t.id === tid)).filter(Boolean);
      isTrackListLoading = expectedTrackCount > 0 && tracks.length === 0;
      year = alb.year;
      fullReleaseDate = alb.releaseDate;
      label = alb.recordLabel || "Huevify Records";
      releaseType = alb.type || "Album";
      hasMultipleCovers = Boolean(alb.covers && Array.isArray(alb.covers) && alb.covers.length > 1);
    }

    const totalDurationSeconds = items.reduce((acc, t) => acc + (t?.duration || 0), 0);
    const totalMinutes = Math.floor(totalDurationSeconds / 60);
    const totalReleasePlays = items.reduce((acc, t) => acc + (t?.plays || 0), 0);
    const areReleasePlaysResolved =
      items.every(t => Boolean(t?.playsConfirmed) || (t?.plays || 0) > 0) ||
      trackPlaysStatus === 'ready';
    const isOwner = Boolean(currentUser && playlistOwnerId && playlistOwnerId === currentUser.id);

    // --- Empty Liked Songs View ---
    if (isLikedSongs && items.length === 0 && !isTrackListLoading) {
        return (
            <div className="h-full flex flex-col items-center justify-center pb-32 relative w-full page-enter p-4 text-center">
                 <div className="absolute top-4 left-4 md:top-6 md:left-6 z-20">
                    <button onClick={goBack} className="w-8 h-8 bg-black/50 hover:bg-black/80 rounded-full flex items-center justify-center text-white transition"><ArrowLeft size={20} /></button>
                 </div>
                 <div className="w-24 h-24 bg-gradient-to-br from-indigo-700 to-blue-300 rounded-full flex items-center justify-center mb-6 shadow-xl">
                    <Heart size={48} fill="white" className="text-white" />
                 </div>
                 <h2 className="text-2xl md:text-4xl font-bold mb-4">{t('emptyLiked')}</h2>
                 <p className="text-secondary mb-8">{t('saveSongsMsg')}</p>
                 <button 
                    onClick={() => setView({type:'HOME'})} 
                    className="px-8 py-3 bg-white text-black font-bold rounded-full hover:scale-105 transition"
                 >
                    {t('returnHome')}
                 </button>
            </div>
        );
    }

    return (
      <div className="h-full overflow-y-auto pb-64 relative w-full page-enter">
        {/* Dynamic Cover Ambient Backdrop */}
        <div 
          className="absolute top-0 left-0 right-0 h-[850px] md:h-[950px] pointer-events-none overflow-hidden transition-all duration-700 ease-out z-0"
          style={{
            maskImage: 'linear-gradient(to bottom, black 0%, black 65%, rgba(0,0,0,0.85) 78%, rgba(0,0,0,0.3) 90%, transparent 100%)',
            WebkitMaskImage: 'linear-gradient(to bottom, black 0%, black 65%, rgba(0,0,0,0.85) 78%, rgba(0,0,0,0.3) 90%, transparent 100%)'
          }}
        >
          {/* Layer 1: Adaptive Palette Gradient */}
          <div 
            className="absolute inset-0 transition-all duration-700 ease-out"
            style={{
              background: adaptivePalette?.backgroundGradient || (adaptivePalette
                ? `linear-gradient(180deg, ${adaptivePalette.backgroundColor || adaptivePalette.primary} 0%, rgba(${adaptivePalette.backgroundRgb ? adaptivePalette.backgroundRgb.join(',') : adaptivePalette.rgb.join(',')}, 0.58) 28%, rgba(${adaptivePalette.rgb.join(',')}, 0.25) 50%, rgba(18, 18, 18, 0.75) 75%, #121212 95%, #121212 100%)`
                : isLikedSongs
                  ? 'linear-gradient(180deg, #4338ca 0%, rgba(30, 58, 138, 0.55) 36%, rgba(18, 18, 18, 0.95) 75%, #121212 100%)'
                  : 'linear-gradient(180deg, #2b3040 0%, rgba(25, 30, 42, 0.55) 36%, rgba(18, 18, 18, 0.95) 75%, #121212 100%)')
            }}
          />

          {/* Layer 2: True Cover Blurred Ambient Art (100% matches the artwork vibe & background) */}
          {cover && !isLikedSongs && !isHistory && !isDailyMix && !isWrapped2026Playlist && (
            <div className="absolute inset-0 overflow-hidden pointer-events-none select-none">
              <img 
                src={cover} 
                alt="" 
                className="absolute -top-20 left-1/2 -translate-x-1/2 w-[150%] max-w-none md:w-[130%] h-[720px] md:h-[840px] object-cover blur-[90px] md:blur-[120px] scale-110 opacity-60 md:opacity-55 saturate-175 transform-gpu transition-all duration-700 ease-out" 
              />
              {/* Soft atmospheric gradient masks over the blurred cover to blend naturally into dark UI */}
              <div className="absolute inset-0 bg-gradient-to-b from-black/15 via-black/40 via-55% via-transparent to-[#121212] transition-colors duration-700" />
              <div className="absolute inset-0 bg-gradient-to-t from-[#121212] via-[#121212]/80 via-35% to-transparent" />
              <div className="absolute inset-0 bg-gradient-to-r from-black/40 via-transparent to-black/40" />
            </div>
          )}

          {/* Layer 3: Dynamic Ambient Glow behind cover art */}
          <div 
            className="absolute top-4 left-1/2 -translate-x-1/2 w-full max-w-3xl h-[420px] opacity-65 blur-3xl pointer-events-none transition-all duration-700"
            style={{
              background: adaptivePalette
                ? `radial-gradient(circle at 50% 32%, rgba(${adaptivePalette.backgroundRgb ? adaptivePalette.backgroundRgb.join(',') : adaptivePalette.rgb.join(',')}, 0.75) 0%, rgba(${adaptivePalette.rgb.join(',')}, 0.25) 50%, transparent 72%)`
                : 'radial-gradient(circle at 50% 32%, rgba(65, 80, 110, 0.4) 0%, transparent 70%)'
            }}
          />
        </div>

        {/* Header */}
        <div className="relative p-6 md:p-8 animate-appear z-10">
          {/* Back Button */}
          <div className="absolute top-4 left-4 md:top-6 md:left-6 z-20">
            <button 
              onClick={goBack} 
              className={`w-9 h-9 rounded-full flex items-center justify-center text-white transition active:scale-90 ${
                isLiquidGlass
                  ? 'max-md:bg-white/[0.16] max-md:backdrop-blur-xl max-md:border max-md:border-white/20 max-md:shadow-[0_4px_12px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.35)] md:w-8 md:h-8 md:bg-black/50 md:hover:bg-black/80'
                  : 'w-8 h-8 bg-black/50 hover:bg-black/80'
              }`}
            >
              <ArrowLeft size={20} />
            </button>
          </div>

          <div className="flex flex-col items-center text-center md:flex-row md:items-end md:text-left gap-6 mt-8 md:mt-8">
            {/* Cover Art */}
            <div className="flex flex-col items-center gap-3 shrink-0">
              <div 
                  className={`w-48 h-48 md:w-56 md:h-56 shadow-2xl shrink-0 flex items-center justify-center bg-surface-highlight overflow-hidden animate-appear relative group ${
                    isLiquidGlass
                      ? 'max-md:rounded-2xl max-md:border max-md:border-white/20 max-md:shadow-[0_16px_40px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.3)] md:rounded-md'
                      : 'rounded-md'
                  } ${
                    hasMultipleCovers || (isPlaylist && isOwner && !isSystem) ? 'cursor-pointer' : ''
                  }`}
                  style={adaptivePalette ? {
                    boxShadow: `0 24px 60px rgba(${adaptivePalette.backgroundRgb ? adaptivePalette.backgroundRgb.join(',') : adaptivePalette.rgb.join(',')}, 0.45), 0 10px 30px rgba(0,0,0,0.7)`
                  } : {
                    boxShadow: '0 20px 48px rgba(0,0,0,0.6)'
                  }}
                  onClick={(e) => { 
                    if (hasMultipleCovers) {
                      setCoverPickerOpen(true); 
                    } else if (isPlaylist && isOwner && !isSystem) {
                      handleEditPlaylist(id, e);
                    }
                  }}
              >
                  {isLikedSongs ? (
                      <div className="w-full h-full bg-gradient-to-br from-indigo-700 to-blue-300 flex items-center justify-center">
                          <Heart size={64} fill="white" className="text-white" />
                      </div>
                  ) : isDailyMix ? (
                      <DailyMixCover
                        size="lg"
                        title={t('dailyMix')}
                        artistName={dailyMix[0]?.artist}
                        avatarUrl={(dailyMix[0]?.artist ? getArtistAvatar(dailyMix[0].artist) : undefined) || (dailyMix[0] ? getTrackCover(dailyMix[0]) : '')}
                        className="w-full h-full"
                      />
                  ) : isWrapped2026Playlist ? (
                      <WrappedPlaylistCover
                        size="lg"
                        topCoverUrl={cover}
                        topArtistName={wrapped2026Summary?.topArtists[0]?.name}
                        trackCount={items.length || 50}
                        className="w-full h-full"
                      />
                  ) : activeEditorialPlaylist ? (
                      <EditorialPlaylistCover
                        size="lg"
                        name={activeEditorialPlaylist.name}
                        theme={activeEditorialPlaylist.accentTheme}
                        displayOrder={activeEditorialPlaylist.displayOrder}
                        artistName={items[0]?.artist}
                        artistAvatarUrl={(items[0]?.artist ? getArtistAvatar(items[0].artist) : undefined) || (items[0] ? getTrackCover(items[0]) : '')}
                        className="w-full h-full"
                      />
                  ) : isHistory ? (
                      <div className="w-full h-full bg-surface-highlight flex items-center justify-center">
                          <ListMusic size={64} className="text-secondary" />
                      </div>
                  ) : cover ? (
                      <>
                          <img src={cover} alt={title} className="w-full h-full object-cover" />
                          
                          {/* Overlay for multiple covers */}
                          {hasMultipleCovers && (
                               <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                                   <span className="text-xs font-bold border border-white px-2 py-1 rounded">{t('changeCover')}</span>
                               </div>
                          )}
                          {/* Overlay for owner playlist photo change */}
                          {isPlaylist && isOwner && !isSystem && (
                               <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center transition gap-1.5">
                                   <Edit size={28} className="text-white" />
                                   <span className="text-xs font-bold text-white bg-black/60 px-2 py-1 rounded">{t('choosePhoto')}</span>
                               </div>
                          )}
                      </>
                  ) : (
                      <>
                        <ListMusic size={64} className="text-secondary" />
                        {isPlaylist && isOwner && !isSystem && (
                           <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center transition gap-1.5">
                               <Edit size={28} className="text-white" />
                               <span className="text-xs font-bold text-white bg-black/60 px-2 py-1 rounded">{t('choosePhoto')}</span>
                           </div>
                        )}
                      </>
                  )}
              </div>
            </div>

            {currentAlbumObj?.isUpcoming ? (
              <div className="flex flex-col gap-2 w-full md:w-auto animate-appear items-center md:items-start">
                <span className="text-xs md:text-sm font-bold text-white/80 uppercase tracking-wider">
                  {currentAlbumObj.type === 'EP' ? (isEn ? 'EP' : 'Мини-альбом') : currentAlbumObj.type === 'Mixtape' ? (isEn ? 'Mixtape' : 'Микстейп') : t('album', isEn ? 'Album' : 'Альбом')}
                </span>
                <h1 className="text-3xl md:text-6xl lg:text-7xl font-black tracking-tight leading-tight line-clamp-2 text-white">
                  {title}
                </h1>
                {description && <p className="text-secondary/80 text-sm md:text-base font-medium">{description}</p>}

                {(() => {
                  const primaryArtistAccount = artistAccounts.find(a => (a.artistName || '').toLowerCase() === (currentAlbumObj.artist || '').toLowerCase());
                  const artistAvatarImg = primaryArtistAccount?.avatar;
                  return (
                    <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 text-sm font-semibold text-white mt-1">
                      <div className="w-6 h-6 rounded-full overflow-hidden bg-zinc-800 shrink-0">
                        {artistAvatarImg ? (
                          <img src={artistAvatarImg} alt={currentAlbumObj.artist} className="w-full h-full object-cover" />
                        ) : (
                          <User size={14} className="text-white m-1" />
                        )}
                      </div>
                      <span onClick={() => goToArtist(currentAlbumObj.artist)} className="font-bold hover:underline cursor-pointer">
                        {currentAlbumObj.artist}
                      </span>
                      <span className="text-secondary">•</span>
                      <span className="text-white/80">
                        {isEn ? 'Release date: ' : 'Дата релиза: '}{formatReleaseDateDisplay(currentAlbumObj.releaseDate)}
                      </span>
                    </div>
                  );
                })()}

                <div className="mt-3">
                  <ReleaseCountdown 
                    targetDate={currentAlbumObj.releaseDate || ''} 
                    targetTime={currentAlbumObj.releaseTime}
                    albumId={currentAlbumObj.id}
                    linkedAlbumId={currentAlbumObj.linkedAlbumId}
                  />
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-2 w-full md:w-auto animate-appear items-center md:items-start">
                <span className="text-xs md:text-sm font-bold text-white/80 uppercase tracking-wider">
                  {releaseType}
                </span>
                <h1 className="text-3xl md:text-6xl lg:text-7xl font-black tracking-tight leading-tight line-clamp-2 text-white">
                    {title}
                </h1>
                {description && <p className="text-secondary/80 text-sm md:text-base font-medium">{description}</p>}
                
                {!isPlaylist && (
                    (() => {
                      const primaryArtist = allAlbumArtists[0] || currentAlbumObj?.artist || '';
                      const primaryArtistAccount = artistAccounts.find(a => (a.artistName || '').toLowerCase() === primaryArtist.toLowerCase());
                      const artistAvatarImg = primaryArtistAccount?.avatar;
                      return (
                        <div className="flex flex-wrap justify-center md:justify-start items-center gap-2 font-semibold text-sm text-white mt-1">
                          {primaryArtist && (
                            <div className="w-6 h-6 rounded-full overflow-hidden bg-zinc-800 shrink-0">
                              {artistAvatarImg ? (
                                <img src={artistAvatarImg} alt={primaryArtist} className="w-full h-full object-cover" />
                              ) : (
                                <User size={14} className="text-white m-1" />
                              )}
                            </div>
                          )}
                          <div className="flex flex-wrap items-center gap-1">
                            {allAlbumArtists.map((art, idx) => (
                                <span key={art}>
                                    {idx > 0 && ", "}
                                    <span onClick={() => goToArtist(art)} className="font-bold hover:underline cursor-pointer">{art}</span>
                                </span>
                            ))}
                          </div>
                          {year && (
                            <>
                              <span className="text-secondary">•</span>
                              <span className="text-white/80">{year}</span>
                            </>
                          )}
                          {items.length > 0 && (
                            <>
                              <span className="text-secondary">•</span>
                              <span className="text-white/80">{items.length} {t('songs')}</span>
                            </>
                          )}
                        </div>
                      );
                    })()
                )}
                
                {isPlaylist && (
                    <div className="flex items-center gap-2 justify-center md:justify-start mt-1 text-sm font-semibold text-white">
                        <div className={`w-6 h-6 rounded-full overflow-hidden flex items-center justify-center shrink-0 ${isEditorialPlaylist ? 'bg-huevify border border-white/10 shadow-sm' : 'bg-zinc-800'}`}>
                            {creatorAvatar ? (
                              <img
                                src={creatorAvatar}
                                alt={creatorName || 'Huevify'}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <User size={14} className="text-white m-1" />
                            )}
                        </div>
                        <span className="font-bold hover:underline cursor-pointer">{creatorName || t('playlist')}</span>
                        {items.length > 0 && (
                          <>
                            <span className="text-secondary">•</span>
                            <span className="text-white/80">{items.length} {t('songs')}</span>
                          </>
                        )}
                    </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Action Bar */}
        {currentAlbumObj?.isUpcoming ? (
          (() => {
            const releaseTargetTimestamp = getReleaseTimestamp(currentAlbumObj.releaseDate, currentAlbumObj.releaseTime);
            const isReleaseDue = !isNaN(releaseTargetTimestamp) && releaseTargetTimestamp <= getGlobalNowMs();

            if (isReleaseDue) {
              return (
                <div className="px-6 md:px-8 py-4 md:py-6 flex items-center gap-4 animate-appear bg-transparent relative z-10">
                  <button 
                    onClick={() => completeAnnouncementTransition(currentAlbumObj.id, currentAlbumObj.linkedAlbumId)}
                    className="px-8 py-3 rounded-full bg-primary hover:bg-primary-highlight text-black font-extrabold text-base flex items-center gap-2.5 transition shadow-lg hover:scale-105 active:scale-95 shadow-primary/25 select-none"
                  >
                    <Play size={22} fill="currentColor" />
                    <span>{t('listen', isEn ? 'Listen' : 'Слушать')}</span>
                  </button>
                  <span className="text-sm font-semibold text-white/80">
                    {isEn ? 'Release is now available!' : 'Релиз доступен к прослушиванию!'}
                  </span>
                </div>
              );
            }

            return (
              <div className="px-6 md:px-8 py-4 md:py-6 flex items-center gap-3 animate-appear bg-transparent relative z-10">
                <button 
                  onClick={() => {
                    toggleAlbumLike(id);
                    showNotification(isAlbumLiked(id) ? (isEn ? 'Removed from library' : 'Удалено из медиатеки') : (isEn ? 'Release pre-saved to library' : 'Релиз предварительно сохранен в медиатеку'), 'success');
                  }}
                  className={`px-6 py-2.5 rounded-full font-bold text-sm flex items-center gap-2 transition select-none ${
                    isAlbumLiked(id)
                      ? 'bg-transparent text-white border border-white/40 hover:border-white'
                      : 'bg-white text-black hover:scale-105 active:scale-95 shadow-md'
                  }`}
                >
                  {isAlbumLiked(id) ? (
                    <>
                      <span>{isEn ? 'Pre-saved' : 'Предварительно сохранено'}</span>
                      <Check size={16} className="text-white stroke-[2.5]" />
                    </>
                  ) : (
                    <span>{isEn ? 'Pre-save' : 'Предварительно сохранить'}</span>
                  )}
                </button>

                {/* Share Upcoming Release Button */}
                <button 
                  onClick={() => openShareModal({
                    type: 'ALBUM',
                    title: title,
                    subtitle: currentAlbumObj.artist,
                    cover: cover,
                    album: currentAlbumObj
                  })}
                  className={`px-4 py-2.5 rounded-full font-bold text-sm flex items-center gap-2 transition select-none ${
                    isLiquidGlass
                      ? 'bg-white/[0.08] backdrop-blur-xl border border-white/20 text-white hover:bg-white/15 active:scale-95'
                      : 'border border-secondary text-white hover:border-white hover:scale-105 active:scale-95'
                  }`}
                  title={isEn ? 'Share on Telegram' : 'Поделиться в Telegram'}
                >
                  <Share2 size={16} />
                  <span>{isEn ? 'Share' : 'Поделиться'}</span>
                </button>
              </div>
            );
          })()
        ) : (
          <div className="px-6 md:px-8 py-4 md:py-6 flex items-center gap-4 md:gap-6 animate-appear bg-transparent relative z-10">
            {(() => {
              const playableTracks = items.filter(t => !t.isUnreleased && Boolean(t.url) && !isTrackBlocked(t));

              return (
                <button 
                   disabled={playableTracks.length === 0}
                   onClick={() => {
                     if (playableTracks.length > 0) {
                       playTrack(playableTracks[0], playableTracks, !isPlaylist ? (currentAlbumObj?.id || id) : undefined, isPlaylist ? id : undefined);
                     }
                   }}
                   className={`w-12 h-12 md:w-14 md:h-14 bg-primary rounded-full flex items-center justify-center transition shadow-primary-glow ${
                     playableTracks.length === 0 ? 'opacity-40 cursor-not-allowed' : 'hover:scale-105 active:scale-95'
                   } ${
                     isLiquidGlass
                       ? 'max-md:bg-primary/95 max-md:active:scale-90 md:hover:scale-105'
                       : 'hover:scale-105'
                   }`}
                   title={t('play')}
                >
                  <Play size={24} fill="black" className="ml-1 text-black md:w-7 md:h-7" />
                </button>
              );
            })()}
            
            {!isPlaylist && (
               <>
                 <button 
                    onClick={() => toggleAlbumLike(id)} 
                    className={`transition ${
                      isLiquidGlass
                        ? 'max-md:w-11 max-md:h-11 max-md:rounded-full max-md:bg-white/[0.08] max-md:backdrop-blur-xl max-md:border max-md:border-white/15 max-md:flex max-md:items-center max-md:justify-center max-md:active:scale-90 md:hover:scale-105'
                        : 'hover:scale-105'
                    }`} 
                    title={isAlbumLiked(id) ? (isEn ? 'Remove from library' : 'Удалить из медиатеки') : (isEn ? 'Save to library' : 'Сохранить в медиатеку')}
                 >
                    <Heart size={isLiquidGlass ? 24 : 32} fill={isAlbumLiked(id) ? 'currentColor' : 'none'} className={isAlbumLiked(id) ? 'text-primary' : 'text-secondary hover:text-white'} />
                 </button>

                 {/* Share Release Button */}
                 <button 
                    onClick={() => openShareModal({
                      type: 'ALBUM',
                      title: title,
                      subtitle: allAlbumArtists.join(', ') || currentAlbumObj?.artist || subtitle,
                      cover: cover,
                      album: currentAlbumObj || { id, title, artist: allAlbumArtists.join(', ') || subtitle }
                    })} 
                    className={`transition flex items-center justify-center ${
                      isLiquidGlass
                        ? 'max-md:w-11 max-md:h-11 max-md:rounded-full max-md:bg-white/[0.08] max-md:backdrop-blur-xl max-md:border max-md:border-white/15 max-md:text-secondary max-md:hover:text-white max-md:active:scale-90 md:hover:scale-105'
                        : 'text-secondary hover:text-white hover:scale-105'
                    }`} 
                    title={isEn ? 'Share on Telegram' : 'Поделиться в Telegram'}
                 >
                    <Share2 size={isLiquidGlass ? 22 : 28} />
                 </button>
               </>
            )}

            {isPlaylist && isOwner && !isSystem && (
                <>
                  <button 
                      onClick={(e) => handleEditPlaylist(id, e)} 
                      className={`transition ${
                        isLiquidGlass
                          ? 'max-md:w-11 max-md:h-11 max-md:rounded-full max-md:bg-white/[0.08] max-md:backdrop-blur-xl max-md:border max-md:border-white/15 max-md:flex max-md:items-center max-md:justify-center max-md:text-white max-md:active:scale-90 md:text-secondary md:hover:text-white md:hover:scale-105'
                          : 'text-secondary hover:text-white hover:scale-105'
                      }`} 
                      title={t('editPlaylist')}
                  >
                      <Edit size={isLiquidGlass ? 22 : 32} />
                  </button>
                  <button 
                      onClick={() => deletePlaylist(id)} 
                      className={`transition ${
                        isLiquidGlass
                          ? 'max-md:w-11 max-md:h-11 max-md:rounded-full max-md:bg-white/[0.08] max-md:backdrop-blur-xl max-md:border max-md:border-white/15 max-md:flex max-md:items-center max-md:justify-center max-md:text-secondary max-md:active:scale-90 md:text-secondary md:hover:text-red-500 md:hover:scale-105'
                          : 'text-secondary hover:text-red-500 hover:scale-105'
                      }`} 
                      title={t('deletePlaylist')}
                  >
                      <Trash2 size={isLiquidGlass ? 22 : 32} />
                  </button>
                </>
            )}

            {isPlaylist && !isOwner && !isSystem && isPublic && (
                <button 
                    onClick={() => togglePlaylistSave(id)} 
                    className={`transition ${
                      isLiquidGlass
                        ? 'max-md:w-11 max-md:h-11 max-md:rounded-full max-md:bg-white/[0.08] max-md:backdrop-blur-xl max-md:border max-md:border-white/15 max-md:flex max-md:items-center max-md:justify-center max-md:active:scale-90 md:hover:scale-105'
                        : 'hover:scale-105'
                    }`} 
                    title={isSavedPlaylist ? t('removeFromLibrary') : t('addToLibrary')}
                >
                    {isSavedPlaylist ? (
                        <CheckCircle size={isLiquidGlass ? 24 : 32} className="text-primary" />
                    ) : (
                        <PlusSquare size={isLiquidGlass ? 24 : 32} className="text-secondary hover:text-white" />
                    )}
                </button>
            )}
          </div>
        )}

        {/* List */}
        <div className="px-4 md:px-8 animate-slide-up relative z-10">
           {currentAlbumObj?.isUpcoming && (
              <h2 className="text-xl md:text-2xl font-bold mb-4 text-white">
                {t('tracklistPreview', isEn ? 'Tracklist preview' : 'Предпросмотр списка треков')}
              </h2>
           )}
           <div className="hidden md:grid grid-cols-[28px_minmax(0,4fr)_minmax(0,2fr)_minmax(0,1fr)_auto] gap-4 px-4 py-2 border-b border-surface-highlight text-secondary text-sm mb-3">
             <span className="text-center font-mono">#</span>
             <span>{t('trackTitle')}</span>
             <span>{isWrapped2026Playlist ? (isEn ? 'Your plays' : 'Ваши прослушивания') : t('plays')}</span>
             <span className="text-right">{t('duration', isEn ? 'Duration' : 'Длительность')}</span>
             <span className="w-16"></span>
           </div>
           
           <div className="flex flex-col gap-1">
             {isTrackListLoading ? (
               <SkeletonTrackRows count={Math.min(expectedTrackCount, 8)} />
             ) : items.map((track, idx) => {
               const isUpcomingAlbum = !!currentAlbumObj?.isUpcoming;
               const hideTrackMetadata = !!currentAlbumObj?.hideTrackMetadata;
               const isTrackReleased = !track.isUnreleased && Boolean(track.url);
               const isTrackDisabled = isUpcomingAlbum && !isTrackReleased;
               const albumCover = !isPlaylist ? cover : undefined;
               const wrappedTopEntry = isWrapped2026Playlist
                 ? wrapped2026Summary?.topTracks.find(
                     wt => wt.trackId === track.id || (track.legacyIds || []).includes(wt.trackId)
                   )
                 : undefined;

               return (
                 <TrackRow
                   key={track.id}
                   track={track}
                   index={idx}
                   queue={items}
                   contextAlbumId={!isPlaylist ? (currentAlbumObj?.id || (view as any).id) : undefined}
                   contextPlaylistId={isPlaylist ? id : undefined}
                   customCover={albumCover}
                   personalPlaysCount={wrappedTopEntry?.listens}
                   disabled={isTrackDisabled}
                   hideMetadata={hideTrackMetadata}
                   onRemoveFromPlaylist={isPlaylist && !isLikedSongs && !isHistory && !isDailyMix && isOwner ? () => removeFromPlaylist((view as any).id, track.id) : undefined}
                 />
               );
             })}
           </div>

           {items.length > 0 && (
             <div className="mt-8 pt-8 border-t border-surface-highlight text-secondary text-sm font-medium pb-8 flex flex-col gap-1">
                 {currentAlbumObj?.isUpcoming ? (
                     <>
                         {currentAlbumObj.releaseDate && <p>{formatReleaseDateDisplay(currentAlbumObj.releaseDate)}</p>}
                         <p>{items.length} {t('songs')}</p>
                         {label && <p className="mt-4 text-[10px] uppercase tracking-widest font-bold">© {label}</p>}
                     </>
                 ) : (
                     <>
                         {fullReleaseDate && <p>{t('released')} {formatReleaseDateDisplay(fullReleaseDate)}</p>}
                         {!fullReleaseDate && year && <p>{t('released')} {year}</p>}
                         <p>{items.length} {t('songs')}{totalMinutes > 0 ? `, ${totalMinutes} ${t('min')}` : ''}</p>
                         <p>{areReleasePlaysResolved ? formatPlays(totalReleasePlays) : (trackPlaysStatus === 'error' ? '—' : '...')} {t('plays')}</p>
                         {label && <p className="mt-4 text-[10px] uppercase tracking-widest font-bold">© {label}</p>}
                     </>
                 )}
             </div>
           )}
        </div>

        {/* Cover Picker Modal rendered via createPortal */}
        {isCoverPickerOpen && currentAlbumObj && typeof document !== 'undefined' && createPortal(
            <div 
              className="fixed inset-0 bg-black/85 backdrop-blur-md z-[9999] flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
              onClick={() => setCoverPickerOpen(false)}
            >
                <div 
                  className={`w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 rounded-t-3xl sm:rounded-2xl relative animate-zoom-in border border-white/10 shadow-[0_24px_64px_rgba(0,0,0,0.85)] ${
                    isLiquidGlass
                      ? 'bg-zinc-950/95 backdrop-blur-3xl'
                      : 'bg-zinc-950'
                  }`}
                  onClick={e => e.stopPropagation()}
                >
                    <button 
                      onClick={() => setCoverPickerOpen(false)} 
                      className="absolute top-4 right-4 text-zinc-400 hover:text-white p-2 rounded-full hover:bg-white/10 transition"
                      title={isEn ? 'Close' : 'Закрыть'}
                    >
                      <X size={20}/>
                    </button>
                    <h2 className="text-xl font-bold text-white mb-1 tracking-tight">{t('chooseCover')}</h2>
                    <p className="text-xs text-secondary mb-4">{isEn ? 'Choose your preferred alternate cover for this release.' : 'Выберите предпочитаемую альтернативную обложку для этого релиза.'}</p>
                    
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5 max-h-[60vh] overflow-y-auto pr-1 scrollbar-thin">
                        {(currentAlbumObj.covers || []).map((c: string, idx: number) => (
                            <div 
                                key={idx} 
                                onClick={() => { changeAlbumCover(currentAlbumObj.id, idx); setCoverPickerOpen(false); }}
                                className="cursor-pointer group relative rounded-xl overflow-hidden border border-white/10 aspect-square bg-zinc-900 shadow-md active:scale-95 transition"
                            >
                                <img src={c} alt={`Cover ${idx + 1}`} className="w-full h-full object-cover group-hover:scale-105 transition duration-300" />
                                <div className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                                    <span className="bg-primary text-black font-bold text-xs px-3 py-1 rounded-full shadow-md">{t('select')}</span>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>,
            document.body
        )}

      </div>
    );
  }

  // Fallback
  return null;
};
