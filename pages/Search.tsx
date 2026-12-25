import React, { useMemo, useState } from 'react';
import { useStore } from '../context/StoreContext.tsx';
import { Search as SearchIcon, Play, ListMusic, User, ArrowLeft, Music2, Check, Clock } from '../components/Icons.tsx';
import { TrackRow } from '../components/TrackRow.tsx';
import { extractReleaseDateParts } from '../utils/dateUtils.ts';
import { formatCompactNumber } from '../utils/formatters.ts';
import { SmartImage } from '../components/SmartImage.tsx';
import { EditorialPlaylistCover } from '../components/EditorialPlaylistCover.tsx';
import { useInfinitePagination } from '../hooks/useInfinitePagination.ts';

const formatPlays = (plays: number) => {
    return new Intl.NumberFormat('en-US').format(plays);
};

export const Search = () => {
  const {
    tracks,
    playlists,
    editorialPlaylists,
    dailyChart,
    weeklyChart,
    playTrack,
    setView,
    existingArtists,
    artistAccounts,
    goToArtist,
    getArtistStats,
    view,
    albums,
    goBack,
    appSettings,
    getTrackCover,
    getAlbumCover,
    getArtistAvatar,
    releaseRequests,
    isTrackBlocked,
    t,
    trackPlaysStatus
  } = useStore();
  const isEn = appSettings?.language === 'English';
  const isLiquidGlass = appSettings?.liquidGlassNav !== false;
  const [query, setQuery] = useState("");
  const [selectedGenreYear, setSelectedGenreYear] = useState<string>("all");

  const previewCharts = dailyChart.slice(0, 3);
  const previewWeeklyCharts = weeklyChart.slice(0, 3);

  // Top 10 artists by monthly plays (moved from Home)
  const topArtists = useMemo(() => {
    const artistNamesMap = new Map<string, string>();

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

    const list = Array.from(artistNamesMap.values()).map(name => {
      const clean = name.toLowerCase();
      const artistTracks = tracks.filter(t => {
        const matchesArtist = (t.artist || '').trim().toLowerCase() === clean;
        const matchesMain = Array.isArray(t.mainArtists) && t.mainArtists.some(m => (m || '').trim().toLowerCase() === clean);
        return matchesArtist || matchesMain;
      });
      const stats = getArtistStats(name);
      const acc =
        artistAccounts.find(a => (a.artistName || '').trim().toLowerCase() === clean && a.status === 'APPROVED' && a.avatar) ||
        artistAccounts.find(a => (a.artistName || '').trim().toLowerCase() === clean && a.avatar);
      const photo = acc?.avatar || getArtistAvatar(name) || (artistTracks[0] ? getTrackCover(artistTracks[0]) : '');

      return {
        name,
        photo,
        monthlyPlays: stats.monthlyPlays,
        monthlyStatsStatus: stats.status
      };
    });

    return list.sort((a, b) => b.monthlyPlays - a.monthlyPlays).slice(0, 10);
  }, [existingArtists, artistAccounts, albums, tracks, getArtistStats, getArtistAvatar, getTrackCover]);

  const formatArtistMonthlyPlays = (plays: number, status?: 'loading' | 'ready' | 'error'): string => {
    if (status === 'loading') return `... ${t('monthlyPlays')}`;
    if (status === 'error') return `— ${t('monthlyPlays')}`;
    return `${formatCompactNumber(plays, isEn)} ${t('monthlyPlays')}`;
  };

  const filteredTracks = useMemo(() => {
    const q = query.toLowerCase();
    return tracks.filter(t => {
      const matchesQuery = t.title.toLowerCase().includes(q) || 
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q) ||
        (t.mainArtists && t.mainArtists.some(a => a.toLowerCase().includes(q))) ||
        (t.feat && t.feat.toLowerCase().includes(q));
      
      if (!appSettings.allowExplicitContent && t.explicit) return false;
      
      return matchesQuery;
    });
  }, [tracks, query, appSettings.allowExplicitContent]);

  // Filter Public Playlists
  const filteredPlaylists = useMemo(() => playlists.filter(p => 
    !p.isSystem && 
    p.isPublic &&
    p.name.toLowerCase().includes(query.toLowerCase())
  ), [playlists, query]);

  // Filter Artists
  const filteredArtists = useMemo(() => existingArtists.filter(a => a.toLowerCase().includes(query.toLowerCase())), [existingArtists, query]);

  // Filter Albums
  const filteredAlbums = useMemo(() => albums.filter(a => {
    const q = query.toLowerCase();
    const allAlbumArtists = [a.artist, ...(a.mainArtists || [])];
    const matchesTitle = a.title.toLowerCase().includes(q);
    const matchesArtist = allAlbumArtists.some(artist => artist.toLowerCase().includes(q));
    const matchesRecordLabel = a.recordLabel ? a.recordLabel.toLowerCase().includes(q) : false;

    if (!matchesTitle && !matchesArtist && !matchesRecordLabel) return false;

    if (!appSettings.allowExplicitContent) {
      const albumTracks = tracks.filter(t => a.trackIds.includes(t.id));
      const hasOnlyExplicit = albumTracks.length > 0 && albumTracks.every(t => t.explicit);
      if (hasOnlyExplicit) return false;
    }

    return true;
  }), [albums, tracks, query, appSettings.allowExplicitContent]);

  // Restricted Genres with translation keys
  const genres = [
    { id: 'Pop', key: 'genre_Pop', color: 'bg-pink-600' },
    { id: 'Rap/Hip-Hop', key: 'genre_RapHipHop', color: 'bg-orange-600' },
    { id: 'R&B', key: 'genre_RnB', color: 'bg-purple-600' },
    { id: 'Electronic/Dance', key: 'genre_ElectronicDance', color: 'bg-teal-600' }
  ];

  const getArtistImage = (name: string) => {
      return getArtistAvatar(name) || null;
  };

  const normalizeGenre = (g?: string): string => {
      if (!g) return '';
      const s = g.trim().toLowerCase();
      if (s === 'r&b' || s === 'rnb' || s === 'рнб') return 'r&b';
      if (s === 'pop' || s === 'поп') return 'pop';
      if (s === 'rap/hip-hop' || s === 'rap' || s === 'hip-hop' || s === 'рэп/хип-хоп' || s === 'рэп' || s === 'хип-хоп') return 'rap/hip-hop';
      if (s === 'electronic/dance' || s === 'electronic' || s === 'dance' || s === 'электроника') return 'electronic/dance';
      return s;
  };

  const getAlbumPlays = (album: any): number => {
      return (album.trackIds || []).reduce((sum: number, tid: string) => {
          const tr = tracks.find(t => t.id === tid);
          return sum + (tr?.plays || 0);
      }, 0);
  };

  const areAlbumPlaysResolved = (album: any): boolean => {
      const albumTracks = (album.trackIds || [])
          .map((tid: string) => tracks.find(t => t.id === tid))
          .filter(Boolean);
      return albumTracks.every((tr: any) => Boolean(tr?.playsConfirmed) || (tr?.plays || 0) > 0) || trackPlaysStatus === 'ready';
  };

  const getAlbumMainGenre = (album: any): string => {
      if (album.genre) return album.genre;
      
      const req = releaseRequests?.find(r => 
          r.id === album.id || 
          `dist_alb_${r.id}` === album.id || 
          (r.title && album.title && r.title.trim().toLowerCase() === album.title.trim().toLowerCase() && 
           r.artistName && album.artist && r.artistName.trim().toLowerCase() === album.artist.trim().toLowerCase())
      );
      if (req?.genre) return req.genre;

      const albumTracks = tracks.filter(t => album.trackIds?.includes(t.id));
      if (albumTracks.length > 0) {
          const genreCounts: Record<string, number> = {};
          for (const tr of albumTracks) {
              const g = tr.genre;
              if (g) genreCounts[g] = (genreCounts[g] || 0) + 1;
          }
          let bestGenre = '';
          let maxCount = 0;
          for (const [g, count] of Object.entries(genreCounts)) {
              if (count > maxCount) {
                  maxCount = count;
                  bestGenre = g;
              }
          }
          if (bestGenre) return bestGenre;
          if (albumTracks[0]?.genre) return albumTracks[0].genre;
      }
      return '';
  };

  const getGenreMedia = (genreName: string): { src: string | null; thumb?: string } => {
      const targetKey = normalizeGenre(genreName);

      const genreAlbums = albums
          .filter(a => {
              if (a.isUpcoming || a.isAnnouncement) return false;
              if (a.type === 'Single') return false;
              const mainGenre = getAlbumMainGenre(a);
              if (!mainGenre) return false;
              return normalizeGenre(mainGenre) === targetKey;
          })
          .sort((a, b) => getAlbumPlays(b) - getAlbumPlays(a));

      if (genreAlbums.length > 0) {
          const topAlbum = genreAlbums[0];
          const cover = getAlbumCover ? getAlbumCover(topAlbum.id) : (topAlbum.covers?.[0] || null);
          const thumb = topAlbum.coverThumbs?.[0];
          if (cover) return { src: cover, thumb };
      }

      const anyGenreReleases = albums
          .filter(a => {
              if (a.isUpcoming || a.isAnnouncement) return false;
              const mainGenre = getAlbumMainGenre(a);
              return mainGenre && normalizeGenre(mainGenre) === targetKey;
          })
          .sort((a, b) => getAlbumPlays(b) - getAlbumPlays(a));

      if (anyGenreReleases.length > 0) {
          const topRelease = anyGenreReleases[0];
          const cover = getAlbumCover ? getAlbumCover(topRelease.id) : (topRelease.covers?.[0] || null);
          const thumb = topRelease.coverThumbs?.[0];
          if (cover) return { src: cover, thumb };
      }

      const genreTracks = tracks.filter(t => !t.isUnreleased && (normalizeGenre(t.genre) === targetKey || t.genre === genreName || (t.genre && t.genre.includes(genreName))));
      if (genreTracks.length === 0) return { src: null };
      const topTrack = [...genreTracks].sort((a, b) => (b.plays || 0) - (a.plays || 0))[0];
      return { src: getTrackCover(topTrack), thumb: topTrack.coverThumb };
  };

  const genreComputed = useMemo(() => {
    if (view.type !== 'GENRE') return null;
    const genreId = view.id;
    const genreObj = genres.find(g => g.id === genreId);
    const genreDisplayName = genreObj ? t(genreObj.key) : genreId;
    const targetGenreKey = normalizeGenre(genreId);

    const genreTracks = tracks
        .filter(t => {
            if (t.isUnreleased) return false;
            const match = normalizeGenre(t.genre) === targetGenreKey || t.genre === genreId || (t.genre && t.genre.includes(genreId));
            if (!appSettings.allowExplicitContent && t.explicit) return false;
            return match;
        })
        .sort((a, b) => (b.plays || 0) - (a.plays || 0));

    const genreAlbums = albums
        .filter(a => {
            if (a.isUpcoming || a.isAnnouncement) return false;
            if (a.type === 'Single') return false; 
            const mainGenre = getAlbumMainGenre(a);
            if (!mainGenre) return false;
            if (normalizeGenre(mainGenre) !== targetGenreKey) return false;

            const albumTracks = tracks.filter(t => a.trackIds?.includes(t.id));
            if (albumTracks.length === 0) return false;
            if (!appSettings.allowExplicitContent && albumTracks.every(t => t.explicit)) return false;
            return true;
        })
        .sort((a, b) => {
            const diff = getAlbumPlays(b) - getAlbumPlays(a);
            if (diff !== 0) return diff;
            return (b.year || 0) - (a.year || 0);
        });

    const getTrackYear = (track: any): number | null => {
        const alb = albums.find(a => a.trackIds && a.trackIds.includes(track.id));
        if (alb?.year) return alb.year;
        if (alb?.releaseDate) {
            const y = extractReleaseDateParts(alb.releaseDate)?.year;
            if (y !== undefined) return y;
        }

        if (track.id && typeof track.id === 'string' && track.id.startsWith('dist_trk_')) {
            const parts = track.id.split('_');
            const reqId = parts.slice(2, -1).join('_');
            const matchedReq = releaseRequests?.find(r => r.id === reqId);
            if (matchedReq?.releaseDate) {
                const y = extractReleaseDateParts(matchedReq.releaseDate)?.year;
                if (y !== undefined) return y;
            }
        }

        if (track.album) {
            const albByTitle = albums.find(a => a.title && a.title.trim().toLowerCase() === track.album.trim().toLowerCase());
            if (albByTitle?.year) return albByTitle.year;
            if (albByTitle?.releaseDate) {
                const y = extractReleaseDateParts(albByTitle.releaseDate)?.year;
                if (y !== undefined) return y;
            }
        }

        const req = releaseRequests?.find(r => 
            r.tracks?.some(t => (t as any).id === track.id || (t.title && track.title && t.title.trim().toLowerCase() === track.title.trim().toLowerCase())) ||
            (r.title && track.album && r.title.trim().toLowerCase() === track.album.trim().toLowerCase())
        );
        if (req?.releaseDate) {
            const y = extractReleaseDateParts(req.releaseDate)?.year;
            if (y !== undefined) return y;
        }

        if (track.year && typeof track.year === 'number') {
            return track.year;
        }

        return null;
    };

    const yearMap: Record<string, typeof genreTracks> = {};
    for (const track of genreTracks) {
        const yr = getTrackYear(track);
        const key = yr ? String(yr) : 'other';
        if (!yearMap[key]) yearMap[key] = [];
        yearMap[key].push(track);
    }

    for (const key of Object.keys(yearMap)) {
        yearMap[key].sort((a, b) => (b.plays || 0) - (a.plays || 0));
    }

    const sortedYearKeys = Object.keys(yearMap).sort((a, b) => {
        if (a === 'other') return 1;
        if (b === 'other') return -1;
        return Number(b) - Number(a);
    });

    const tracksByYear = sortedYearKeys.map(k => ({
        yearKey: k,
        yearLabel: k === 'other' ? t('otherYears', isEn ? 'Other' : 'Другие') : k,
        tracks: yearMap[k]
    }));

    const activeYearKey = tracksByYear.some(g => g.yearKey === selectedGenreYear) ? selectedGenreYear : 'all';
    const displayYearGroups = activeYearKey === 'all'
        ? tracksByYear
        : tracksByYear.filter(g => g.yearKey === activeYearKey);

    const flatGenreEntries = displayYearGroups.flatMap(g =>
      g.tracks.map(track => ({ yearKey: g.yearKey, yearLabel: g.yearLabel, track, fullGroupTracks: g.tracks }))
    );

    const genreColor = genreObj?.color || 'bg-gray-600';

    return {
      genreId,
      genreDisplayName,
      genreColor,
      genreTracks,
      genreAlbums,
      tracksByYear,
      activeYearKey,
      displayYearGroups,
      flatGenreEntries
    };
  }, [view, tracks, albums, releaseRequests, appSettings.allowExplicitContent, selectedGenreYear, t, isEn]);

  const paginatedGenreEntries = useInfinitePagination(
    genreComputed?.flatGenreEntries || [],
    25,
    genreComputed ? `genre:${genreComputed.genreId}:${genreComputed.activeYearKey}` : 'genre_idle'
  );

  const paginatedArtists = useInfinitePagination(filteredArtists, 25, `s_art:${query}`);
  const paginatedTracks = useInfinitePagination(filteredTracks, 25, `s_trk:${query}`);
  const paginatedAlbums = useInfinitePagination(filteredAlbums, 25, `s_alb:${query}`);
  const paginatedPlaylists = useInfinitePagination(filteredPlaylists, 25, `s_pls:${query}`);

  // --- GENRE VIEW ---
  if (view.type === 'GENRE' && genreComputed) {
      const { genreDisplayName, genreColor, genreTracks, genreAlbums, tracksByYear, activeYearKey, displayYearGroups } = genreComputed;

      const visibleByYearKey = new Map<string, typeof genreTracks>();
      paginatedGenreEntries.visibleItems.forEach(entry => {
        const list = visibleByYearKey.get(entry.yearKey) || [];
        list.push(entry.track);
        visibleByYearKey.set(entry.yearKey, list);
      });

      return (
          <div className="h-full overflow-y-auto pb-32 relative w-full page-enter">
              <div className={`p-8 ${genreColor} bg-gradient-to-b from-transparent to-background/90 animate-appear`}>
                   <div className="absolute top-4 left-4 z-20">
                      <button 
                        onClick={goBack} 
                        className={`w-9 h-9 rounded-full flex items-center justify-center text-white transition active:scale-90 ${
                          isLiquidGlass
                            ? 'max-md:bg-white/[0.16] max-md:backdrop-blur-xl max-md:border max-md:border-white/20 max-md:shadow-[0_4px_12px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.35)] md:bg-black/30'
                            : 'bg-black/30'
                        }`}
                      >
                        <ArrowLeft size={20}/>
                      </button>
                   </div>
                   <h1 className="text-4xl md:text-6xl font-bold mt-8 mb-4">{genreDisplayName}</h1>
                   <p className="text-white/80 font-bold">{t('discoverBest')} {genreDisplayName} {t('genreSuffix')}</p>
              </div>

              <div className="px-4 md:px-8 py-4 animate-slide-up">
                  {genreAlbums.length > 0 && (
                      <div className="mb-8">
                          <h2 className="text-2xl font-bold mb-4">{t('popularReleases')}</h2>
                          <div className="flex overflow-x-auto gap-4 pb-4 snap-x no-scrollbar">
                              {genreAlbums.map(album => (
                                  <div 
                                    key={album.id} 
                                    onClick={() => setView({ type: 'ALBUM', id: album.id })}
                                    className="w-[150px] md:w-[180px] p-3 md:p-4 bg-surface hover:bg-surface-highlight rounded-lg cursor-pointer group snap-start flex-shrink-0 hover-scale"
                                  >
                                      <div className="relative mb-3 md:mb-4 w-full aspect-square">
                                          <SmartImage src={getAlbumCover ? getAlbumCover(album.id) : (album.covers?.[0] || '')} thumbSrc={album.coverThumbs?.[0]} useThumb={true} className="w-full h-full object-cover rounded shadow-lg" alt={album.title} />
                                          <div className="absolute bottom-2 right-2 w-12 h-12 bg-primary rounded-full flex items-center justify-center shadow-primary-glow opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-300">
                                              <Play fill="black" size={24} className="text-black ml-1" />
                                          </div>
                                      </div>
                                      <div className="font-bold truncate text-sm md:text-base">{album.title}</div>
                                      <div className="text-xs md:text-sm text-secondary truncate">{album.artist}{album.year ? ` • ${album.year}` : ''}</div>
                                      <div className="text-[11px] text-secondary/70 truncate mt-0.5">{areAlbumPlaysResolved(album) ? formatPlays(getAlbumPlays(album)) : (trackPlaysStatus === 'error' ? '—' : '...')} {t('plays')}</div>
                                  </div>
                              ))}
                          </div>
                      </div>
                  )}

                  <div className="flex items-center justify-between mb-4">
                      <h2 className="text-2xl font-bold">{t('allTracks')}</h2>
                  </div>

                  {tracksByYear.length > 1 && (
                      <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-6 no-scrollbar">
                          <button
                              onClick={() => setSelectedGenreYear('all')}
                              className={`px-3.5 py-1.5 rounded-full text-xs md:text-sm font-semibold transition whitespace-nowrap active:scale-95 ${
                                  activeYearKey === 'all'
                                      ? isLiquidGlass
                                          ? 'max-md:bg-white/90 max-md:text-black max-md:shadow-[0_4px_12px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.8)] md:bg-white md:text-black md:shadow-md'
                                          : 'bg-white text-black shadow-md'
                                      : isLiquidGlass
                                          ? 'max-md:bg-white/[0.08] max-md:backdrop-blur-xl max-md:border max-md:border-white/15 max-md:text-white max-md:shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] md:bg-surface md:hover:bg-surface-highlight text-white'
                                          : 'bg-surface hover:bg-surface-highlight text-white'
                              }`}
                          >
                              {t('allReleases', isEn ? 'All' : 'Все')}
                          </button>
                          {tracksByYear.map(g => (
                              <button
                                  key={g.yearKey}
                                  onClick={() => setSelectedGenreYear(g.yearKey)}
                                  className={`px-3.5 py-1.5 rounded-full text-xs md:text-sm font-semibold transition whitespace-nowrap active:scale-95 ${
                                      activeYearKey === g.yearKey
                                          ? isLiquidGlass
                                              ? 'max-md:bg-white/90 max-md:text-black max-md:shadow-[0_4px_12px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.8)] md:bg-white md:text-black md:shadow-md'
                                              : 'bg-white text-black shadow-md'
                                          : isLiquidGlass
                                              ? 'max-md:bg-white/[0.08] max-md:backdrop-blur-xl max-md:border max-md:border-white/15 max-md:text-white max-md:shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] md:bg-surface md:hover:bg-surface-highlight text-white'
                                              : 'bg-surface hover:bg-surface-highlight text-white'
                                  }`}
                              >
                                  {g.yearLabel}
                              </button>
                          ))}
                      </div>
                  )}

                  {genreTracks.length === 0 ? (
                      <div className="text-secondary">No tracks found in this genre.</div>
                  ) : (
                      <div className="flex flex-col gap-8">
                          {displayYearGroups.map(group => {
                              const visibleGroupTracks = visibleByYearKey.get(group.yearKey);
                              if (!visibleGroupTracks || visibleGroupTracks.length === 0) return null;
                              return (
                                  <div key={group.yearKey} className="flex flex-col">
                                      <div className="flex items-baseline justify-between border-b border-surface-highlight/30 pb-2 mb-3">
                                          <div className="flex items-baseline gap-2.5">
                                              <h3 className="text-xl md:text-2xl font-bold text-white tracking-tight">{group.yearLabel}</h3>
                                              <span className="text-xs text-secondary font-medium">
                                                  {group.tracks.length} {group.tracks.length === 1 ? t('trackOne') : t('tracksCount')}
                                              </span>
                                          </div>
                                      </div>

                                      <div className="flex flex-col gap-1">
                                          {visibleGroupTracks.map((track, idx) => (
                                              <TrackRow
                                                  key={track.id}
                                                  track={track}
                                                  index={idx}
                                                  queue={group.tracks}
                                              />
                                          ))}
                                      </div>
                                  </div>
                              );
                          })}
                          {paginatedGenreEntries.hasMore && (
                              <div ref={paginatedGenreEntries.sentinelRef} className="py-4 text-center text-xs text-secondary">
                                  {isEn ? 'Loading tracks...' : 'Загрузка треков...'}
                              </div>
                          )}
                      </div>
                  )}
              </div>
          </div>
      );
  }

  // --- SEARCH VIEW ---
  return (
    <div className="p-4 md:p-8 pb-64 bg-background flex-1 overflow-y-auto h-full page-enter">
      <div className="mb-8 relative">
        <SearchIcon 
          className={`absolute left-4 top-3.5 transition-colors ${
            isLiquidGlass ? 'max-md:text-white/70 md:text-black' : 'text-black'
          }`} 
          size={24} 
        />
        <input 
          type="text" 
          placeholder={t('searchPlaceholder')} 
          className={`w-full md:w-96 py-3 pl-12 pr-4 rounded-full font-semibold focus:outline-none transition-all ${
            isLiquidGlass
              ? 'max-md:bg-white/[0.12] max-md:backdrop-blur-2xl max-md:border max-md:border-white/20 max-md:text-white max-md:placeholder-white/50 max-md:shadow-[0_8px_24px_-4px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.3)] max-md:focus:border-white/40 md:bg-white md:text-black md:focus:ring-2 md:focus:ring-white'
              : 'bg-white text-black focus:ring-2 focus:ring-white'
          }`}
          value={query}
          onChange={e => setQuery(e.target.value)}
          autoFocus
        />
      </div>

      {query ? (
        <div className="flex flex-col gap-8 animate-in fade-in">
           {/* Artists Section */}
           {filteredArtists.length > 0 && (
               <div>
                   <h2 className="text-xl font-bold mb-4">{t('artists')}</h2>
                   <div className="flex gap-4 overflow-x-auto pb-2 items-center">
                       {paginatedArtists.visibleItems.map(artist => {
                           const img = getArtistImage(artist);
                           const targetName = artist.trim().toLowerCase();
                           const matchingAccounts = artistAccounts.filter(
                             a => (a.artistName || '').trim().toLowerCase() === targetName
                           );
                           const acc =
                             matchingAccounts.find(a => a.status === 'APPROVED' && a.isVerified) ||
                             matchingAccounts.find(a => a.isVerified) ||
                             matchingAccounts.find(a => a.status === 'APPROVED') ||
                             matchingAccounts[0];
                           const isVerified = Boolean(acc && acc.isVerified);
                           const isRegistered = Boolean(acc);
                           return (
                               <div key={artist} onClick={() => goToArtist(artist)} className="flex flex-col items-center gap-2 cursor-pointer hover:bg-surface-highlight p-4 rounded-lg transition min-w-[140px]">
                                   <div className="w-24 h-24 rounded-full overflow-hidden bg-zinc-800 shadow-lg">
                                       {img ? (
                                           <SmartImage src={img} useThumb={true} alt={artist} className="w-full h-full object-cover" />
                                       ) : (
                                           <User size={48} className="text-secondary m-auto h-full p-4"/>
                                       )}
                                   </div>
                                   <div className="flex items-center justify-center gap-1.5 max-w-full">
                                       <span className="font-bold text-center truncate">{artist}</span>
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
                                   <div className="text-xs text-secondary bg-surface-highlight px-2 py-1 rounded-full">{t('artist')}</div>
                               </div>
                           );
                       })}
                       {paginatedArtists.hasMore && (
                           <div ref={paginatedArtists.sentinelRef} className="min-w-[40px] h-10 shrink-0" />
                       )}
                   </div>
               </div>
           )}

           {/* Songs Section */}
           {filteredTracks.length > 0 && (
             <div>
                <h2 className="text-xl font-bold mb-4">{t('songs')}</h2>
                <div className="flex flex-col gap-1">
                 {paginatedTracks.visibleItems.map((track, idx) => (
                   <TrackRow
                     key={track.id}
                     track={track}
                     index={idx}
                     queue={filteredTracks}
                   />
                 ))}
                 {paginatedTracks.hasMore && (
                     <div ref={paginatedTracks.sentinelRef} className="py-3 text-center text-xs text-secondary">
                         {isEn ? 'Loading tracks...' : 'Загрузка треков...'}
                     </div>
                 )}
                </div>
             </div>
           )}

           {/* Albums Section */}
           {filteredAlbums.length > 0 && (
               <div>
                   <h2 className="text-xl font-bold mb-4">{t('albums')}</h2>
                   <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                       {paginatedAlbums.visibleItems.map(album => {
                           const cover = album.covers?.[0];
                           const coverThumb = album.coverThumbs?.[0];
                           const allAlbumArtists = Array.from(new Set([album.artist, ...(album.mainArtists || [])]));
                           const albumTracks = tracks.filter(t => album.trackIds.includes(t.id));

                           return (
                               <div 
                                   key={album.id} 
                                   onClick={() => setView({ type: 'ALBUM', id: album.id })}
                                   className="p-4 bg-surface hover:bg-surface-highlight rounded-lg cursor-pointer transition group hover-scale"
                               >
                                   <div className="aspect-square mb-4 shadow-lg flex items-center justify-center rounded-md overflow-hidden bg-surface-highlight relative">
                                       {cover ? (
                                           <SmartImage src={cover} thumbSrc={coverThumb} useThumb={true} alt={album.title} className="w-full h-full object-cover" />
                                       ) : (
                                           <Music2 size={32} className="text-secondary" />
                                       )}
                                       <div 
                                           onClick={(e) => {
                                               e.stopPropagation();
                                               const unblocked = albumTracks.filter(tr => !tr.isUnreleased && Boolean(tr.url) && !isTrackBlocked(tr));
                                               if (unblocked.length > 0) {
                                                   playTrack(unblocked[0], unblocked, album.id);
                                               }
                                           }}
                                           className="absolute bottom-2 right-2 w-10 h-10 bg-primary rounded-full flex items-center justify-center shadow-xl opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-300"
                                       >
                                           <Play fill="black" size={20} className="text-black ml-1" />
                                       </div>
                                   </div>
                                   <h3 className="font-bold truncate text-white">{album.title}</h3>
                                   <p className="text-sm text-secondary truncate">
                                       {album.year ? `${album.year} • ` : ''}{album.type || t('album')} • {allAlbumArtists.join(', ')}
                                   </p>
                               </div>
                           );
                       })}
                   </div>
                   {paginatedAlbums.hasMore && (
                       <div ref={paginatedAlbums.sentinelRef} className="py-3 text-center text-xs text-secondary">
                           {isEn ? 'Loading albums...' : 'Загрузка альбомов...'}
                       </div>
                   )}
               </div>
           )}

           {/* Public Playlists Section */}
           {filteredPlaylists.length > 0 && (
               <div>
                   <h2 className="text-xl font-bold mb-4">{t('publicPlaylists')}</h2>
                   <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-4">
                       {paginatedPlaylists.visibleItems.map(pl => {
                            let cover = pl.customCover;
                            let coverThumb: string | undefined = undefined;
                            if (!cover && pl.tracks.length > 0) {
                                const firstTr = tracks.find(tr => tr.id === pl.tracks[0]);
                                if (firstTr) {
                                    cover = getTrackCover(firstTr);
                                    coverThumb = firstTr.coverThumb;
                                }
                            }
                            return (
                                <div 
                                    key={pl.id} 
                                    onClick={() => setView({ type: 'PLAYLIST', id: pl.id })}
                                    className="p-4 bg-surface hover:bg-surface-highlight rounded-lg cursor-pointer transition group hover-scale"
                                >
                                    <div className="aspect-square mb-4 shadow-lg flex items-center justify-center rounded-md overflow-hidden bg-surface-highlight relative">
                                        {cover ? (
                                            <SmartImage src={cover} thumbSrc={coverThumb} useThumb={true} alt={pl.name} className="w-full h-full object-cover" />
                                        ) : (
                                            <ListMusic size={32} className="text-secondary" />
                                        )}
                                        <div
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                const plTracks = (pl.tracks || [])
                                                  .map((tid: string) => tracks.find(tr => tr.id === tid))
                                                  .filter((tr): tr is NonNullable<typeof tr> => Boolean(tr && !tr.isUnreleased && tr.url && !isTrackBlocked(tr)));
                                                if (plTracks.length > 0) {
                                                    playTrack(plTracks[0], plTracks, undefined, pl.id);
                                                }
                                            }}
                                            className="absolute bottom-2 right-2 w-10 h-10 bg-primary rounded-full flex items-center justify-center shadow-xl opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-300"
                                        >
                                            <Play fill="black" size={20} className="text-black ml-1" />
                                        </div>
                                    </div>
                                    <h3 className="font-bold truncate text-white">{pl.name}</h3>
                                    <p className="text-sm text-secondary truncate">{t('by')} {pl.creatorName}</p>
                                </div>
                            );
                       })}
                   </div>
                   {paginatedPlaylists.hasMore && (
                       <div ref={paginatedPlaylists.sentinelRef} className="py-3 text-center text-xs text-secondary">
                           {isEn ? 'Loading playlists...' : 'Загрузка плейлистов...'}
                       </div>
                   )}
               </div>
           )}

           {filteredTracks.length === 0 && filteredPlaylists.length === 0 && filteredArtists.length === 0 && filteredAlbums.length === 0 && (
                <div className="text-secondary text-lg text-center mt-10">{t('noResults')} "{query}"</div>
           )}
        </div>
      ) : (
        <div className="flex flex-col gap-10 animate-appear">
          {/* 1. Плейлисты Huevify */}
          {editorialPlaylists.length > 0 && (
            <section>
              <h3 className="text-xl md:text-2xl font-bold mb-4">
                {isEn ? 'Huevify Playlists' : 'Плейлисты Huevify'}
              </h3>
              <div className="flex overflow-x-auto gap-4 pb-4 md:grid md:grid-cols-4 md:overflow-visible lg:grid-cols-5 md:pb-0 snap-x no-scrollbar">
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
                          ? 'max-md:bg-white/[0.06] max-md:backdrop-blur-2xl max-md:border max-md:border-white/15 max-md:rounded-2xl max-md:shadow-[0_8px_20px_-4px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.2)] md:bg-surface md:hover:bg-surface-highlight md:rounded-2xl'
                          : 'bg-surface hover:bg-surface-highlight rounded-2xl'
                      }`}
                    >
                      <div className="relative mb-3 w-full aspect-square rounded-lg overflow-hidden shadow-lg bg-[#070709]">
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
                              const unblocked = plTracks.filter(tr => !isTrackBlocked(tr));
                              if (unblocked.length > 0) {
                                playTrack(unblocked[0], unblocked, undefined, edPl.id);
                              } else {
                                setView({ type: 'PLAYLIST', id: edPl.id });
                              }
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
            </section>
          )}

          {/* 2. Плитки с жанрами */}
          <section>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 gap-6">
              {genres.map(genre => {
                const genreMedia = getGenreMedia(genre.id);
                return (
                  <div 
                    key={genre.id} 
                    onClick={() => setView({ type: 'GENRE', id: genre.id })}
                    className={`aspect-[2/1] ${genre.color} p-6 font-bold text-3xl md:text-4xl relative overflow-hidden cursor-pointer hover:scale-[1.02] transition shadow-lg group ${
                      isLiquidGlass
                        ? 'max-md:rounded-2xl max-md:border max-md:border-white/20 max-md:shadow-[0_10px_28px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.25)] md:rounded-lg'
                        : 'rounded-lg'
                    }`}
                  >
                    <span className="relative z-10">{t(genre.key)}</span>
                    {genreMedia.src && (
                      <div className="absolute -bottom-4 -right-8 w-32 h-32 rotate-[25deg] rounded-lg group-hover:rotate-[30deg] group-hover:scale-110 transition shadow-2xl overflow-hidden">
                        <SmartImage src={genreMedia.src} thumbSrc={genreMedia.thumb} useThumb={true} alt={t(genre.key)} className="w-full h-full object-cover" />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* 3. Оба чарта: Huevify Daily Top 25 & Weekly Top 25 */}
          <section className="flex flex-col gap-8">
            <div>
              <div className="flex items-end justify-between mb-4">
                <h3 className="text-xl md:text-2xl font-bold">{t('dailyTop')}</h3>
                <button 
                  onClick={() => setView({ type: 'CHARTS' })}
                  className="text-xs font-bold text-secondary hover:text-white uppercase tracking-wider mb-1"
                >
                  {t('showAll')}
                </button>
              </div>
              <div className="flex flex-col gap-1">
                {previewCharts.length === 0 ? (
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
            </div>

            <div>
              <div className="flex items-end justify-between mb-4">
                <h3 className="text-xl md:text-2xl font-bold">{t('weeklyTop')}</h3>
                <button 
                  onClick={() => setView({ type: 'WEEKLY_CHARTS' })}
                  className="text-xs font-bold text-secondary hover:text-white uppercase tracking-wider mb-1"
                >
                  {t('showAll')}
                </button>
              </div>
              <div className="flex flex-col gap-1">
                {previewWeeklyCharts.length === 0 ? (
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
            </div>
          </section>

          {/* 4. Топ артистов */}
          <section>
            <h3 className="text-xl md:text-2xl font-bold mb-4">
              {t('topArtists', isEn ? 'Top Artists' : 'Топ артистов')}
            </h3>
            <div className="flex overflow-x-auto gap-4 md:grid md:grid-cols-4 md:overflow-visible lg:grid-cols-5 pb-4 md:pb-0 snap-x no-scrollbar">
              {topArtists.length === 0 ? (
                <div className="text-secondary text-sm p-4 bg-surface/40 rounded-lg col-span-full">
                  {t('noResults', isEn ? 'No artists' : 'Нет артистов')}
                </div>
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
                      <div className="w-28 h-28 sm:w-32 sm:h-32 aspect-square rounded-full overflow-hidden bg-zinc-800 shadow-xl mb-3 flex-shrink-0">
                        {artist.photo ? (
                          <img 
                            src={artist.photo} 
                            alt={artist.name} 
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105" 
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-zinc-800 text-secondary">
                            <User size={44} />
                          </div>
                        )}
                      </div>

                      <div className="text-2xl md:text-3xl font-black text-white tracking-tight leading-none mb-1.5">
                        №{idx + 1}
                      </div>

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

                      <p className="text-xs text-secondary truncate max-w-full font-medium">
                        {formatArtistMonthlyPlays(artist.monthlyPlays, artist.monthlyStatsStatus)}
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
