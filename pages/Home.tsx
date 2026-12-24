import React, { useEffect, useState, useMemo } from 'react';
import { useStore } from '../context/StoreContext.tsx';
import { Play, ListMusic, User as UserIcon, Clock, Check } from '../components/Icons.tsx';
import { ExplicitBadge } from '../components/ExplicitBadge.tsx';
import { PlayingVisualizer } from '../components/PlayingVisualizer.tsx';
import { TrackRow } from '../components/TrackRow.tsx';
import { StorageService } from '../services/storage.ts';
import { SupabaseService, isSupabaseConfigured } from '../services/supabase.ts';
import { formatCompactNumber } from '../utils/formatters.ts';
import { getCurrentQuarterHourSlotMs, getNextQuarterHourSlotMs } from '../utils/dateUtils.ts';
import { SkeletonBlock, SkeletonFeatureCards, SkeletonMediaCards, SkeletonTrackRows } from '../components/Skeleton.tsx';
import { WrappedPromoBanner } from '../components/WrappedPromoBanner.tsx';
import { NewYearCountdownBanner } from '../components/NewYearCountdownBanner.tsx';
import { DailyMixCover } from '../components/DailyMixCover.tsx';
import { EditorialPlaylistCover } from '../components/EditorialPlaylistCover.tsx';
import { EditorialPlaylist } from '../types.ts';

const formatDuration = (seconds: number) => {
    const min = Math.floor(seconds / 60);
    const sec = Math.floor(seconds % 60);
    return `${min}:${sec.toString().padStart(2, '0')}`;
};

export const Home = () => {
  const { albums, setView, tracks, playlists, editorialPlaylists, playTrack, recommendations, dailyMix, recentlyPlayed, recentContexts, currentUser, setProfileModalOpen, appSettings, dailyChart, weeklyChart, goToArtist, likedPlaylistId, getTrackCover, getAlbumCover, getArtistAvatar, getArtistStats, existingArtists, artistAccounts, currentTrack, isPlaying, t } = useStore();
  const isEn = appSettings?.language === 'English';
  const isLiquidGlass = appSettings?.liquidGlassNav !== false;

  const HOME_14D_CACHE_KEY = 'huevify_home_plays_14d_v1';

  const [isLoading, setIsLoading] = useState(true);
  const [remotePlays14d, setRemotePlays14d] = useState<Record<string, number>>(() => {
    const cached = StorageService.load<{ cachedAt: number; plays: Record<string, number> } | null>(HOME_14D_CACHE_KEY, null);
    return cached?.plays || {};
  });

  useEffect(() => {
    let isMounted = true;
    let slotTimer: number | null = null;
    const timer = setTimeout(() => {
      if (isMounted) setIsLoading(false);
    }, 400);

    const refreshHomePlays = async () => {
      if (!isMounted || !isSupabaseConfigured()) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const currentSlot = getCurrentQuarterHourSlotMs();
      const cached = StorageService.load<{ cachedAt: number; plays: Record<string, number> } | null>(HOME_14D_CACHE_KEY, null);
      if (cached && cached.cachedAt >= currentSlot) return;

      const twoWeeksAgoISO = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
      try {
        const res = await SupabaseService.fetchDailyPlaysSince(twoWeeksAgoISO);
        if (isMounted && res) {
          setRemotePlays14d(res);
          StorageService.save(HOME_14D_CACHE_KEY, { cachedAt: Date.now(), plays: res });
        }
      } catch (err) {
        console.warn('Home 14d plays fetch error:', err);
      }
    };

    const scheduleNextSlot = () => {
      if (!isMounted || !isSupabaseConfigured()) return;
      const delay = Math.max(1000, getNextQuarterHourSlotMs() - Date.now() + 250);
      slotTimer = window.setTimeout(async () => {
        await refreshHomePlays();
        scheduleNextSlot();
      }, delay);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshHomePlays();
      }
    };

    refreshHomePlays();
    scheduleNextSlot();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => { 
      isMounted = false; 
      clearTimeout(timer);
      if (slotTimer !== null) window.clearTimeout(slotTimer);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, []);

  const previewCharts = dailyChart.slice(0, 3);
  const previewWeeklyCharts = weeklyChart.slice(0, 3);
  
  const latestReleases = useMemo(() => {
    return [...albums]
      .filter(a => !a.isUpcoming && !a.isAnnouncement)
      .sort((a, b) => {
        const dateA = a.releaseDate ? new Date(a.releaseDate).getTime() : new Date(a.year, 0, 1).getTime();
        const dateB = b.releaseDate ? new Date(b.releaseDate).getTime() : new Date(b.year, 0, 1).getTime();
        return dateB - dateA;
      }).slice(0, 5);
  }, [albums]);

  // Top 5 most listened releases in the last 2 weeks (14 days)
  const popularAlbums = useMemo(() => {
    const twoWeeksAgo = Date.now() - 14 * 24 * 60 * 60 * 1000;
    const localLogs = StorageService.load<Array<{ trackId: string; plays: number; timestamp: number }>>('huevify_play_logs', []);
    const recentLogs = localLogs.filter(l => l.timestamp >= twoWeeksAgo);
    const localMap: Record<string, number> = {};
    recentLogs.forEach(l => {
      localMap[l.trackId] = (localMap[l.trackId] || 0) + (l.plays || 0);
    });

    const getAlbum14DayPlays = (album: typeof albums[0]): number => {
      const albumTracks = tracks.filter(t => (album.trackIds && album.trackIds.includes(t.id)) || t.album === album.title);
      
      // Sum plays from logs (Supabase remote logs + local logs)
      const logsSum = albumTracks.reduce((sum, t) => {
        const pRemote = remotePlays14d[t.id] || 0;
        const pLocal = localMap[t.id] || 0;
        return sum + Math.max(pRemote, pLocal);
      }, 0);

      if (logsSum > 0) return logsSum;

      // If release was published in the last 14 days, count all its track plays
      const relDate = album.releaseDate ? new Date(album.releaseDate).getTime() : 0;
      if (relDate >= twoWeeksAgo) {
        return albumTracks.reduce((sum, t) => sum + (t.plays || 0), 0);
      }

      // Proportional or baseline fallback based on release track plays
      return albumTracks.reduce((sum, t) => sum + (t.plays || 0), 0);
    };

    return [...albums]
      .filter(a => !a.isUpcoming && !a.isAnnouncement)
      .sort((a, b) => {
        const playsA = getAlbum14DayPlays(a);
        const playsB = getAlbum14DayPlays(b);
        if (playsB !== playsA) return playsB - playsA;
        const dateA = a.releaseDate ? new Date(a.releaseDate).getTime() : new Date(a.year, 0, 1).getTime();
        const dateB = b.releaseDate ? new Date(b.releaseDate).getTime() : new Date(b.year, 0, 1).getTime();
        return dateB - dateA;
      })
      .slice(0, 5);
  }, [albums, tracks, remotePlays14d]);

  // Top 10 artists by monthly plays (taken directly from artist stats / artist card)
  const topArtists = useMemo(() => {
    // 1. Gather all unique artist names across tracks, albums, artist accounts, and existingArtists list
    const artistNamesMap = new Map<string, string>(); // lowercase clean -> original display name

    existingArtists.forEach(name => {
      if (name && name.trim()) {
        const clean = name.trim().toLowerCase();
        if (!artistNamesMap.has(clean)) artistNamesMap.set(clean, name.trim());
      }
    });

    artistAccounts.forEach(acc => {
      if (acc.artistName && acc.artistName.trim()) {
        const clean = acc.artistName.trim().toLowerCase();
        if (!artistNamesMap.has(clean)) artistNamesMap.set(clean, acc.artistName.trim());
      }
    });

    albums.forEach(alb => {
      if (alb.artist && alb.artist.trim()) {
        const clean = alb.artist.trim().toLowerCase();
        if (!artistNamesMap.has(clean)) artistNamesMap.set(clean, alb.artist.trim());
      }
    });

    tracks.forEach(tr => {
      if (tr.artist && tr.artist.trim()) {
        const clean = tr.artist.trim().toLowerCase();
        if (!artistNamesMap.has(clean)) artistNamesMap.set(clean, tr.artist.trim());
      }
      if (Array.isArray(tr.mainArtists)) {
        tr.mainArtists.forEach(ma => {
          if (ma && ma.trim()) {
            const clean = ma.trim().toLowerCase();
            if (!artistNamesMap.has(clean)) artistNamesMap.set(clean, ma.trim());
          }
        });
      }
    });

    // 2. Build list with exact monthly plays from getArtistStats (same as on artist card)
    const list = Array.from(artistNamesMap.values()).map(name => {
      const clean = name.toLowerCase();

      // Find all tracks involving this artist
      const artistTracks = tracks.filter(t => {
        const matchesArtist = (t.artist || '').trim().toLowerCase() === clean;
        const matchesMain = Array.isArray(t.mainArtists) && t.mainArtists.some(m => (m || '').trim().toLowerCase() === clean);
        return matchesArtist || matchesMain;
      });

      // Monthly plays taken directly from the artist card stats (e.g. 12M for SiCk)
      const stats = getArtistStats(name);
      const monthlyPlays = stats.monthlyPlays;

      // Resolve artist photo
      const acc = artistAccounts.find(a => (a.artistName || '').trim().toLowerCase() === clean && a.status === 'APPROVED' && a.avatar) ||
                  artistAccounts.find(a => (a.artistName || '').trim().toLowerCase() === clean && a.avatar);
      const photo = acc?.avatar || getArtistAvatar(name) || (artistTracks[0] ? getTrackCover(artistTracks[0]) : '');

      return {
        name,
        photo,
        monthlyPlays,
        monthlyStatsStatus: stats.status
      };
    });

    // Sort descending by monthly plays and take top 10
    return list
      .sort((a, b) => b.monthlyPlays - a.monthlyPlays)
      .slice(0, 10);
  }, [existingArtists, artistAccounts, albums, tracks, getArtistStats, getArtistAvatar, getTrackCover]);

  const recentQuickItems = useMemo(() => {
    const items: Array<{
      key: string;
      type: 'ALBUM' | 'PLAYLIST';
      id: string;
      title: string;
      subtitle: string;
      cover: string;
      playableTracks: typeof tracks;
      editorialPlaylist?: EditorialPlaylist;
      editorialLeadArtist?: string;
    }> = [];

    for (const ctx of recentContexts) {
      if (items.length >= 3) break;
      if (ctx.type === 'ALBUM') {
        const alb = albums.find(a => a.id === ctx.id);
        if (!alb || alb.isUpcoming || alb.isAnnouncement) continue;
        const albTracks = (alb.trackIds || [])
          .map(tid => tracks.find(tr => tr.id === tid))
          .filter((tr): tr is typeof tracks[0] => Boolean(tr && !tr.isUnreleased && tr.url));
        items.push({
          key: `ALBUM:${alb.id}`,
          type: 'ALBUM',
          id: alb.id,
          title: alb.title,
          subtitle: alb.artist || t('album'),
          cover: getAlbumCover ? getAlbumCover(alb.id) : (alb.covers?.[0] || ''),
          playableTracks: albTracks
        });
      } else {
        const edPl = editorialPlaylists.find(p => p.id === ctx.id);
        if (edPl) {
          const edTracks = (edPl.trackIds || [])
            .map(tid => tracks.find(tr => tr.id === tid))
            .filter((tr): tr is typeof tracks[0] => Boolean(tr && !tr.isUnreleased && tr.url));
          const leadTrack = edTracks[0] || (edPl.trackIds[0] ? tracks.find(tr => tr.id === edPl.trackIds[0]) : undefined);
          const leadCover = (leadTrack?.artist ? getArtistAvatar(leadTrack.artist) : undefined) || (leadTrack ? getTrackCover(leadTrack) : '');
          items.push({
            key: `PLAYLIST:${edPl.id}`,
            type: 'PLAYLIST',
            id: edPl.id,
            title: edPl.name,
            subtitle: isEn ? 'Huevify Editorial' : 'Редакция Huevify',
            cover: leadCover,
            playableTracks: edTracks,
            editorialPlaylist: edPl,
            editorialLeadArtist: leadTrack?.artist,
          });
          continue;
        }
        const pl = playlists.find(p => p.id === ctx.id);
        if (!pl || pl.id === 'liked' || pl.id.startsWith('liked_')) continue;
        const plTracks = (pl.tracks || [])
          .map(tid => tracks.find(tr => tr.id === tid))
          .filter((tr): tr is typeof tracks[0] => Boolean(tr && !tr.isUnreleased && tr.url));
        const firstTrack = (pl.tracks || []).length > 0 ? tracks.find(tr => tr.id === pl.tracks[0]) : undefined;
        const cover = pl.customCover || (firstTrack ? getTrackCover(firstTrack) : '');
        items.push({
          key: `PLAYLIST:${pl.id}`,
          type: 'PLAYLIST',
          id: pl.id,
          title: pl.name || t('playlist'),
          subtitle: pl.creatorName ? `${t('playlist')} • ${pl.creatorName}` : t('playlist'),
          cover,
          playableTracks: plTracks
        });
      }
    }

    return items;
  }, [recentContexts, albums, playlists, editorialPlaylists, tracks, getAlbumCover, getTrackCover, getArtistAvatar, t, isEn]);

  const formatArtistMonthlyPlays = (plays: number, status?: 'loading' | 'ready' | 'error'): string => {
    const isEn = appSettings?.language === 'English';
    if (status === 'loading') return `... ${t('monthlyPlays')}`;
    if (status === 'error') return `— ${t('monthlyPlays')}`;
    return `${formatCompactNumber(plays, isEn)} ${t('monthlyPlays')}`;
  };

  const getGreeting = () => {
      const hour = new Date().getHours();
      
      if (hour < 12) return t('greeting_morning');
      if (hour < 18) return t('greeting_afternoon');
      return t('greeting_evening');
  };

  return (
    <div className="p-4 md:p-8 pb-64 w-full h-full overflow-y-auto page-enter">
      {/* Mobile Header with Avatar */}
      <div className="flex items-center gap-3 mb-6 animate-appear">
          <div 
             onClick={() => setProfileModalOpen(true)}
             className={`w-9 h-9 md:hidden rounded-full overflow-hidden flex items-center justify-center cursor-pointer flex-shrink-0 transition-transform active:scale-90 ${
               isLiquidGlass
                 ? 'ring-1.5 ring-white/30 shadow-[0_2px_12px_rgba(0,0,0,0.35)] bg-white/10 backdrop-blur-xl'
                 : 'bg-zinc-700'
             }`}
          >
              {currentUser?.avatar ? (
                  <img src={currentUser.avatar} className="w-full h-full object-cover" alt="Me" />
              ) : (
                  <UserIcon size={18} className="text-secondary" />
              )}
          </div>
          <h2 className="text-2xl md:text-3xl font-bold">{getGreeting()}</h2>
      </div>

      <div className={`${isLoading ? 'mb-8' : 'grid grid-cols-2 gap-2.5 md:grid-cols-2 lg:grid-cols-3 md:gap-4'} animate-appear`}>
        {isLoading ? (
          <SkeletonFeatureCards count={6} />
        ) : (
          <>
        {/* Liked Songs */}
        <div 
          onClick={() => setView({ type: 'PLAYLIST', id: likedPlaylistId })}
          className={`overflow-hidden flex items-center cursor-pointer group hover-scale transition-all ${
            isLiquidGlass
              ? 'max-md:bg-white/[0.08] max-md:backdrop-blur-2xl max-md:border max-md:border-white/15 max-md:rounded-xl max-md:shadow-[0_8px_24px_-4px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.25)] md:bg-surface/50 md:hover:bg-surface md:rounded'
              : 'bg-surface/50 hover:bg-surface rounded'
          }`}
        >
          <div className="w-14 h-14 md:w-20 md:h-20 bg-gradient-to-br from-indigo-700 to-blue-300 flex items-center justify-center shrink-0">
            <span className="text-xl md:text-2xl font-bold">♥</span>
          </div>
          <div className="flex flex-col ml-2.5 md:ml-4 min-w-0 flex-1 pr-2">
            <span className="font-bold text-xs sm:text-sm md:text-base leading-tight line-clamp-2 md:truncate">{t('likedSongs')}</span>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              const likedPl = playlists.find(p => p.id === likedPlaylistId);
              const likedTracks = (likedPl?.tracks || [])
                .map(tid => tracks.find(tr => tr.id === tid))
                .filter((tr): tr is typeof tracks[0] => Boolean(tr && !tr.isUnreleased && tr.url));
              if (likedTracks.length > 0) {
                playTrack(likedTracks[0], likedTracks, undefined, likedPlaylistId);
              } else {
                setView({ type: 'PLAYLIST', id: likedPlaylistId });
              }
            }}
            className="hidden md:flex ml-auto mr-4 w-10 h-10 bg-primary rounded-full items-center justify-center shadow-primary-glow opacity-0 group-hover:opacity-100 transition-opacity translate-y-2 group-hover:translate-y-0 duration-300 shrink-0"
            aria-label={t('likedSongs')}
          >
            <Play fill="black" className="text-black ml-1" />
          </button>
        </div>

        {/* Recently Played */}
        {recentlyPlayed.length > 0 && (
            <div 
                onClick={() => setView({ type: 'PLAYLIST', id: 'history' })}
                className={`overflow-hidden flex items-center cursor-pointer group hover-scale transition-all ${
                  isLiquidGlass
                    ? 'max-md:bg-white/[0.08] max-md:backdrop-blur-2xl max-md:border max-md:border-white/15 max-md:rounded-xl max-md:shadow-[0_8px_24px_-4px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.25)] md:bg-surface/50 md:hover:bg-surface md:rounded'
                    : 'bg-surface/50 hover:bg-surface rounded'
                }`}
            >
                <div className="w-14 h-14 md:w-20 md:h-20 bg-surface-highlight flex items-center justify-center shrink-0">
                    <ListMusic size={24} className="text-secondary md:w-8 md:h-8" />
                </div>
                <div className="flex flex-col ml-2.5 md:ml-4 min-w-0 flex-1 pr-2">
                    <span className="font-bold text-xs sm:text-sm md:text-base leading-tight line-clamp-2 md:truncate">{t('recentlyPlayed')}</span>
                    <span className="hidden md:block text-xs text-secondary truncate">{recentlyPlayed.length} {t('tracksLower')}</span>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const playable = recentlyPlayed.filter(tr => !tr.isUnreleased && Boolean(tr.url));
                    if (playable.length > 0) {
                      playTrack(playable[0], playable);
                    } else {
                      setView({ type: 'PLAYLIST', id: 'history' });
                    }
                  }}
                  className="hidden md:flex ml-auto mr-4 w-10 h-10 bg-primary rounded-full items-center justify-center shadow-primary-glow opacity-0 group-hover:opacity-100 transition-opacity translate-y-2 group-hover:translate-y-0 duration-300 shrink-0"
                  aria-label={t('recentlyPlayed')}
                >
                    <Play fill="black" className="text-black ml-1" />
                </button>
            </div>
        )}

        {/* Daily Mix */}
        {dailyMix.length > 0 && (
          <div
            onClick={() => setView({ type: 'PLAYLIST', id: 'daily_mix' })}
            className={`overflow-hidden flex items-center cursor-pointer group hover-scale transition-all ${
              isLiquidGlass
                ? 'max-md:bg-white/[0.08] max-md:backdrop-blur-2xl max-md:border max-md:border-white/15 max-md:rounded-xl max-md:shadow-[0_8px_24px_-4px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.25)] md:bg-surface/50 md:hover:bg-surface md:rounded'
                : 'bg-surface/50 hover:bg-surface rounded'
            }`}
          >
            <DailyMixCover
              size="sm"
              title={t('dailyMix')}
              artistName={dailyMix[0]?.artist}
              avatarUrl={(dailyMix[0]?.artist ? getArtistAvatar(dailyMix[0].artist) : undefined) || (dailyMix[0] ? getTrackCover(dailyMix[0]) : '')}
              className="w-14 h-14 md:w-20 md:h-20 shrink-0"
            />
            <div className="flex flex-col ml-2.5 md:ml-4 min-w-0 flex-1 pr-2">
              <span className="font-bold text-xs sm:text-sm md:text-base leading-tight line-clamp-2 md:truncate">{t('dailyMix')}</span>
              <span className="hidden md:block text-xs text-secondary truncate">{dailyMix.length} {t('tracksLower')}</span>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                playTrack(dailyMix[0], dailyMix, undefined, 'daily_mix');
              }}
              className="hidden md:flex ml-auto mr-4 w-10 h-10 bg-primary rounded-full items-center justify-center shadow-primary-glow opacity-0 group-hover:opacity-100 transition-opacity translate-y-2 group-hover:translate-y-0 duration-300 shrink-0"
              aria-label={t('dailyMix')}
            >
              <Play fill="black" className="text-black ml-1" />
            </button>
          </div>
        )}

        {/* Up to 3 recent played releases & playlists */}
        {recentQuickItems.map(item => (
          <div
            key={item.key}
            onClick={() => setView({ type: item.type, id: item.id })}
            className={`overflow-hidden flex items-center cursor-pointer group hover-scale transition-all ${
              isLiquidGlass
                ? 'max-md:bg-white/[0.08] max-md:backdrop-blur-2xl max-md:border max-md:border-white/15 max-md:rounded-xl max-md:shadow-[0_8px_24px_-4px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.25)] md:bg-surface/50 md:hover:bg-surface md:rounded'
                : 'bg-surface/50 hover:bg-surface rounded'
            }`}
          >
            <div className="w-14 h-14 md:w-20 md:h-20 bg-surface-highlight flex items-center justify-center shrink-0 overflow-hidden">
              {item.editorialPlaylist ? (
                <EditorialPlaylistCover
                  size="sm"
                  name={item.editorialPlaylist.name}
                  theme={item.editorialPlaylist.accentTheme}
                  displayOrder={item.editorialPlaylist.displayOrder}
                  artistName={item.editorialLeadArtist}
                  artistAvatarUrl={item.cover}
                  className="w-full h-full"
                />
              ) : item.cover ? (
                <img src={item.cover} alt={item.title} className="w-full h-full object-cover" />
              ) : (
                <ListMusic size={24} className="text-secondary md:w-8 md:h-8" />
              )}
            </div>
            <div className="flex flex-col ml-2.5 md:ml-4 min-w-0 flex-1 pr-2">
              <span className="font-bold text-xs sm:text-sm md:text-base leading-tight line-clamp-2 md:truncate">{item.title}</span>
              <span className="hidden md:block text-xs text-secondary truncate">{item.subtitle}</span>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (item.playableTracks.length > 0) {
                  playTrack(
                    item.playableTracks[0],
                    item.playableTracks,
                    item.type === 'ALBUM' ? item.id : undefined,
                    item.type === 'PLAYLIST' ? item.id : undefined
                  );
                } else {
                  setView({ type: item.type, id: item.id });
                }
              }}
              className="hidden md:flex ml-auto mr-4 w-10 h-10 bg-primary rounded-full items-center justify-center shadow-primary-glow opacity-0 group-hover:opacity-100 transition-opacity translate-y-2 group-hover:translate-y-0 duration-300 shrink-0"
              aria-label={item.title}
            >
              <Play fill="black" className="text-black ml-1" />
            </button>
          </div>
        ))}
          </>
        )}
      </div>

      {isLoading ? (
        <SkeletonBlock className="mb-8 w-full aspect-[4/3] sm:aspect-auto sm:h-[260px] md:h-[280px] lg:h-[300px] rounded-2xl" />
      ) : (
        <div className="mt-6 mb-8 space-y-3.5 animate-appear">
          <WrappedPromoBanner />
          <NewYearCountdownBanner />
        </div>
      )}
      
      {isLoading ? (
        <div className="mb-8">
          <SkeletonBlock className="mb-4 h-7 w-56" />
          <SkeletonMediaCards count={6} />
        </div>
      ) : recommendations.length > 0 && (
        <div className="mb-8 animate-appear">
          <h3 className="text-xl md:text-2xl font-bold mb-4">{t('recForYou')}</h3>
          <div className="flex overflow-x-auto gap-4 md:grid md:grid-cols-4 md:overflow-visible lg:grid-cols-6 pb-4 md:pb-0 snap-x no-scrollbar">
             {recommendations.map(track => {
               const allArtists = Array.from(new Set([track.artist, ...(track.mainArtists || [])]));
               const isCurrent = currentTrack?.id === track.id;
               return (
               <div 
                 key={track.id} 
                 onClick={() => playTrack(track, recommendations)}
                 className={`w-[140px] md:w-auto p-3 md:p-4 cursor-pointer group snap-start flex-col flex-shrink-0 hover-scale transition-all ${
                   isLiquidGlass
                     ? 'max-md:bg-white/[0.06] max-md:backdrop-blur-2xl max-md:border max-md:border-white/15 max-md:rounded-2xl max-md:shadow-[0_8px_20px_-4px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.2)] md:bg-surface md:hover:bg-surface-highlight md:rounded-lg'
                     : 'bg-surface hover:bg-surface-highlight rounded-lg'
                 }`}
               >
                 <div className="relative mb-3 md:mb-4 w-full aspect-square">
                   <img src={getTrackCover(track)} alt={track.title} className="w-full h-full object-cover rounded shadow-lg" />
                   <div className="absolute bottom-2 right-2 w-10 h-10 bg-primary rounded-full flex items-center justify-center shadow-primary-glow opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-300">
                     <Play fill="black" size={20} className="text-black ml-1" />
                   </div>
                 </div>
                 <div className="flex items-center gap-1.5 min-w-0">
                     {isCurrent && (
                         <PlayingVisualizer size="xs" isPlaying={isPlaying} className="mr-1 inline-flex" />
                     )}
                     <h4 className={`font-bold truncate text-sm ${isCurrent ? 'text-primary' : 'text-white'}`}>
                         {track.title}
                     </h4>
                     {track.explicit && <ExplicitBadge />}
                 </div>
                 <p className="text-xs text-secondary truncate">
                     {allArtists.join(", ")}
                 </p>
               </div>
             )})}
          </div>
        </div>
      )}

      {/* Плейлисты Huevify (Editorial Playlists) */}
      {isLoading ? (
        <div className="mb-8">
          <SkeletonBlock className="mb-4 h-7 w-52" />
          <SkeletonMediaCards count={5} />
        </div>
      ) : editorialPlaylists.length > 0 && (
        <div className="mb-8 animate-appear">
          <h3 className="text-xl md:text-2xl font-bold mb-4">{isEn ? 'Huevify Playlists' : 'Плейлисты Huevify'}</h3>
          <div className="flex overflow-x-auto gap-4 pb-4 md:grid md:grid-cols-3 md:overflow-visible lg:grid-cols-5 md:pb-0 snap-x no-scrollbar">
            {editorialPlaylists.map(edPl => {
              const plTracks = (edPl.trackIds || [])
                .map(tid => tracks.find(tr => tr.id === tid))
                .filter((tr): tr is typeof tracks[0] => Boolean(tr && !tr.isUnreleased && tr.url));
              const leadTrack = plTracks[0] || (edPl.trackIds[0] ? tracks.find(tr => tr.id === edPl.trackIds[0]) : undefined);
              const leadArtistName = leadTrack?.artist || '';
              const leadAvatarUrl = (leadArtistName ? getArtistAvatar(leadArtistName) : undefined) || (leadTrack ? getTrackCover(leadTrack) : '');

              return (
                <div
                  key={edPl.id}
                  onClick={() => setView({ type: 'PLAYLIST', id: edPl.id })}
                  className={`w-[155px] md:w-auto p-3 md:p-4 cursor-pointer group snap-start flex flex-col flex-shrink-0 hover-scale transition-all ${
                    isLiquidGlass
                      ? 'max-md:bg-white/[0.06] max-md:backdrop-blur-2xl max-md:border max-md:border-white/15 max-md:rounded-2xl max-md:shadow-[0_8px_20px_-4px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.2)] md:bg-surface md:hover:bg-surface-highlight md:rounded-lg'
                      : 'bg-surface hover:bg-surface-highlight rounded-lg'
                  }`}
                >
                  <div className="relative mb-3 md:mb-4 w-full aspect-square rounded-md overflow-hidden shadow-lg bg-[#070709]">
                    <EditorialPlaylistCover
                      size="md"
                      name={edPl.name}
                      theme={edPl.accentTheme}
                      displayOrder={edPl.displayOrder}
                      artistName={leadArtistName}
                      artistAvatarUrl={leadAvatarUrl}
                      className="w-full h-full"
                    />
                    {plTracks.length > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          playTrack(plTracks[0], plTracks, undefined, edPl.id);
                        }}
                        aria-label={isEn ? `Play ${edPl.name}` : `Слушать ${edPl.name}`}
                        className="absolute bottom-2 right-2 z-20 w-10 h-10 bg-primary rounded-full flex items-center justify-center shadow-primary-glow opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-300"
                      >
                        <Play fill="black" size={20} className="text-black ml-1" />
                      </button>
                    )}
                  </div>
                  <h4 className="font-bold text-[13px] md:text-sm leading-snug line-clamp-2 text-white group-hover:text-primary transition-colors">
                    {edPl.name}
                  </h4>
                  <p className="text-xs text-secondary truncate mt-0.5 tabular-nums">
                    {edPl.description}
                    {plTracks.length > 0 ? ` · ${plTracks.length}` : ''}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex items-end justify-between mb-4 animate-appear">
          <h3 className="text-xl md:text-2xl font-bold">{t('dailyTop')}</h3>
          <button 
            onClick={() => setView({ type: 'CHARTS' })}
            className="text-xs font-bold text-secondary hover:text-white uppercase tracking-wider mb-1"
          >
            {t('showAll')}
          </button>
      </div>
      
      <div className="flex flex-col gap-1 mb-8 animate-slide-up">
        {isLoading ? (
          <SkeletonTrackRows count={3} />
        ) : previewCharts.length === 0 ? (
            <div className="text-secondary text-sm p-4 bg-surface/30 rounded-lg flex items-center gap-2">
                <Clock size={16} className="text-primary" />
                <span>{t('chartCyclePendingDesc', isEn ? 'Daily tracking is in progress. The chart updates daily at 21:00 UTC+3.' : 'Суточный учёт в процессе. Обновление чарта ежедневно в 21:00 UTC+3.')}</span>
            </div>
        ) : (
            previewCharts.map((track, idx) => (
                <TrackRow 
                    key={track.id} 
                    track={track} 
                    index={idx} 
                    queue={previewCharts} 
                    showDailyPlays={true} 
                />
            ))
        )}
      </div>

      <div className="flex items-end justify-between mb-4 animate-appear">
          <h3 className="text-xl md:text-2xl font-bold">{t('weeklyTop')}</h3>
          <button 
            onClick={() => setView({ type: 'WEEKLY_CHARTS' })}
            className="text-xs font-bold text-secondary hover:text-white uppercase tracking-wider mb-1"
          >
            {t('showAll')}
          </button>
      </div>
      
      <div className="flex flex-col gap-1 mb-8 animate-slide-up">
        {isLoading ? (
          <SkeletonTrackRows count={3} />
        ) : previewWeeklyCharts.length === 0 ? (
            <div className="text-secondary text-sm p-4 bg-surface/30 rounded-lg flex items-center gap-2">
                <Clock size={16} className="text-cyan-400" />
                <span>{t('weeklyChartCyclePendingDesc', isEn ? 'Weekly tracking is in progress. The chart updates every Thursday at 21:00 UTC+3.' : 'Недельный учёт в процессе. Обновление чарта каждый четверг в 21:00 UTC+3.')}</span>
            </div>
        ) : (
            previewWeeklyCharts.map((track, idx) => (
                <TrackRow 
                    key={track.id} 
                    track={track} 
                    index={idx} 
                    queue={previewWeeklyCharts} 
                    showWeeklyPlays={true} 
                />
            ))
        )}
      </div>

      <h3 className="text-xl md:text-2xl font-bold mb-4 animate-appear">{t('latestReleases')}</h3>
      <div className={`${isLoading ? 'mb-8' : 'flex overflow-x-auto gap-4 pb-4 md:grid md:grid-cols-4 md:overflow-visible md:pb-0 lg:grid-cols-5 snap-x no-scrollbar mb-8'} animate-slide-up`}>
        {isLoading ? (
          <SkeletonMediaCards count={5} />
        ) : latestReleases.length === 0 ? (
          <div className="text-secondary text-sm p-4 bg-surface/40 rounded-lg col-span-full">{t('noReleases')}</div>
        ) : (
          latestReleases.map(album => (
            <div 
              key={album.id} 
              onClick={() => setView({ type: 'ALBUM', id: album.id })}
              className={`w-[150px] md:w-auto p-3 md:p-4 cursor-pointer group snap-start flex-shrink-0 hover-scale transition-all ${
                isLiquidGlass
                  ? 'max-md:bg-white/[0.06] max-md:backdrop-blur-2xl max-md:border max-md:border-white/15 max-md:rounded-2xl max-md:shadow-[0_8px_20px_-4px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.2)] md:bg-surface md:hover:bg-surface-highlight md:rounded-lg'
                  : 'bg-surface hover:bg-surface-highlight rounded-lg'
              }`}
            >
              <div className="relative mb-3 md:mb-4 w-full aspect-square">
                <img src={album.covers[0]} alt={album.title} className="w-full h-full object-cover rounded shadow-lg" />
                <div className="absolute bottom-2 right-2 w-12 h-12 bg-primary rounded-full flex items-center justify-center shadow-primary-glow opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-300">
                  <Play fill="black" size={24} className="text-black ml-1" />
                </div>
              </div>
              <h4 className="font-bold truncate text-sm md:text-base">{album.title}</h4>
              <p className="text-xs md:text-sm text-secondary truncate">{album.artist}</p>
            </div>
          ))
        )}
      </div>

      <h3 className="text-xl md:text-2xl font-bold mb-4 animate-appear">{t('popularAlbums')}</h3>
      <div className={`${isLoading ? 'mb-8' : 'flex overflow-x-auto gap-4 pb-4 md:grid md:grid-cols-4 md:overflow-visible md:pb-0 lg:grid-cols-5 snap-x no-scrollbar mb-8'} animate-slide-up`}>
        {isLoading ? (
          <SkeletonMediaCards count={5} />
        ) : popularAlbums.length === 0 ? (
          <div className="text-secondary text-sm p-4 bg-surface/40 rounded-lg col-span-full">{t('noReleases')}</div>
        ) : (
          popularAlbums.map(album => (
            <div 
              key={album.id} 
              onClick={() => setView({ type: 'ALBUM', id: album.id })}
              className={`w-[150px] md:w-auto p-3 md:p-4 cursor-pointer group snap-start flex-shrink-0 hover-scale transition-all ${
                isLiquidGlass
                  ? 'max-md:bg-white/[0.06] max-md:backdrop-blur-2xl max-md:border max-md:border-white/15 max-md:rounded-2xl max-md:shadow-[0_8px_20px_-4px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.2)] md:bg-surface md:hover:bg-surface-highlight md:rounded-lg'
                  : 'bg-surface hover:bg-surface-highlight rounded-lg'
              }`}
            >
              <div className="relative mb-3 md:mb-4 w-full aspect-square">
                <img src={getAlbumCover ? getAlbumCover(album.id) : (album.covers[0] || '')} alt={album.title} className="w-full h-full object-cover rounded shadow-lg" />
                <div className="absolute bottom-2 right-2 w-12 h-12 bg-primary rounded-full flex items-center justify-center shadow-primary-glow opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-300">
                  <Play fill="black" size={24} className="text-black ml-1" />
                </div>
              </div>
              <h4 className="font-bold truncate text-sm md:text-base">{album.title}</h4>
              <p className="text-xs md:text-sm text-secondary truncate">{album.artist} • {album.year}</p>
            </div>
          ))
        )}
      </div>

      {/* Top 10 Artists Section */}
      <h3 className="text-xl md:text-2xl font-bold mb-4 animate-appear">{t('topArtists', isEn ? 'Top Artists' : 'Топ артистов')}</h3>
      <div className="flex overflow-x-auto gap-4 md:grid md:grid-cols-4 md:overflow-visible lg:grid-cols-5 pb-4 md:pb-0 snap-x no-scrollbar animate-slide-up">
        {isLoading ? (
          Array.from({ length: 5 }).map((_, i) => (
            <div 
              key={i}
              className={`w-[155px] md:w-auto p-4 snap-start flex-shrink-0 flex flex-col items-center text-center skeleton-pulse ${
                isLiquidGlass
                  ? 'max-md:bg-white/[0.04] max-md:backdrop-blur-xl max-md:border max-md:border-white/10 max-md:rounded-2xl md:bg-surface/60 md:rounded-2xl'
                  : 'bg-surface/60 rounded-2xl'
              }`}
            >
              <div className="w-28 h-28 sm:w-32 sm:h-32 aspect-square rounded-full bg-zinc-800 mb-3" />
              <div className="w-10 h-6 bg-zinc-800 rounded mb-2" />
              <div className="w-24 h-5 bg-zinc-800 rounded mb-1.5" />
              <div className="w-16 h-3.5 bg-zinc-800 rounded" />
            </div>
          ))
        ) : topArtists.length === 0 ? (
          <div className="text-secondary text-sm p-4 bg-surface/40 rounded-lg col-span-full">{t('noResults', isEn ? 'No artists' : 'Нет артистов')}</div>
        ) : (
          topArtists.map((artist, idx) => {
            const targetName = (artist.name || '').trim().toLowerCase();
            const matchingAccounts = artistAccounts.filter(
              a => (a.artistName || '').trim().toLowerCase() === targetName
            );
            const acc =
              matchingAccounts.find(a => a.status === 'APPROVED' && a.isVerified) ||
              matchingAccounts.find(a => a.isVerified) ||
              matchingAccounts.find(a => a.status === 'APPROVED') ||
              matchingAccounts[0];
            const isRegistered = Boolean(acc);
            const isVerified = Boolean(acc && acc.isVerified);

            return (
              <div 
                key={artist.name} 
                onClick={() => goToArtist(artist.name)}
                className={`w-[155px] md:w-auto p-4 cursor-pointer group snap-start flex-shrink-0 hover-scale transition-all flex flex-col items-center text-center ${
                  isLiquidGlass
                    ? 'max-md:bg-white/[0.06] max-md:backdrop-blur-2xl max-md:border max-md:border-white/15 max-md:rounded-2xl max-md:shadow-[0_8px_20px_-4px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.2)] md:bg-surface md:hover:bg-surface-highlight md:rounded-2xl'
                    : 'bg-surface hover:bg-surface-highlight rounded-2xl'
                }`}
              >
                {/* фото артиста 1:1 круглое и без всяких бейджей */}
                <div className="w-28 h-28 sm:w-32 sm:h-32 aspect-square rounded-full overflow-hidden bg-zinc-800 shadow-xl mb-3 flex-shrink-0">
                  {artist.photo ? (
                    <img 
                      src={artist.photo} 
                      alt={artist.name} 
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105" 
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-zinc-800 text-secondary">
                      <UserIcon size={44} />
                    </div>
                  )}
                </div>

                {/* ниже №Х большое белое */}
                <div className="text-2xl md:text-3xl font-black text-white tracking-tight leading-none mb-1.5">
                  №{idx + 1}
                </div>

                {/* ниже ник артиста с галочкой статуса */}
                <div className="flex items-center justify-center gap-1.5 max-w-full px-1 mb-1">
                  <h4 className="text-base md:text-lg font-bold text-white truncate group-hover:text-primary transition-colors leading-snug">
                    {artist.name}
                  </h4>
                  {isVerified ? (
                    <span title={isEn ? 'Verified artist' : 'Подтвержденный артист'} className="w-4 h-4 rounded-full bg-blue-500 flex items-center justify-center text-white shrink-0 shadow-sm shadow-blue-500/30">
                      <Check size={9.5} strokeWidth={3.5} />
                    </span>
                  ) : isRegistered ? (
                    <span title={isEn ? 'Registered artist' : 'Зарегистрированный артист'} className="w-3.5 h-3.5 rounded-full bg-zinc-600 flex items-center justify-center text-zinc-200 shrink-0">
                      <Check size={8} strokeWidth={3} />
                    </span>
                  ) : null}
                </div>

                {/* ниже серым маленьким текстом количество прослушиваний */}
                <p className="text-xs text-secondary truncate max-w-full font-medium">
                  {formatArtistMonthlyPlays(artist.monthlyPlays, artist.monthlyStatsStatus)}
                </p>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
