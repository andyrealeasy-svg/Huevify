import React, { useEffect, useState, useMemo } from 'react';
import { useStore } from '../context/StoreContext.tsx';
import { Play, ListMusic, User as UserIcon, Sparkles } from '../components/Icons.tsx';
import { TrackRow } from '../components/TrackRow.tsx';
import { SkeletonBlock, SkeletonFeatureCards, SkeletonMediaCards, SkeletonTrackRows } from '../components/Skeleton.tsx';
import { WrappedPromoBanner } from '../components/WrappedPromoBanner.tsx';
import { NewYearCountdownBanner } from '../components/NewYearCountdownBanner.tsx';
import { DailyMixCover } from '../components/DailyMixCover.tsx';
import { EditorialPlaylistCover } from '../components/EditorialPlaylistCover.tsx';
import { SmartImage } from '../components/SmartImage.tsx';
import { Album, EditorialPlaylist, Track } from '../types.ts';
import { extractColorFromImage, getCachedColor, getHashPalette, ExtractedColors } from '../utils/colorExtractor.ts';
import { SupabaseService, isSupabaseConfigured } from '../services/supabase.ts';
import { StorageService } from '../services/storage.ts';

const isMultiTrackRelease = (album: Album): boolean => {
  if (album.type && album.type.toLowerCase() === 'single') return false;
  if (album.type && ['album', 'ep', 'mixtape'].includes(album.type.toLowerCase())) return true;
  return Array.isArray(album.trackIds) && album.trackIds.length > 1;
};

const normalizeArtist = (name?: string) => (name || '').trim().toLowerCase();
const normalizeGenre = (g?: string) => (g || '').trim().toLowerCase();

const hashString = (input: string): number => {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash = Math.imul(hash ^ input.charCodeAt(i), 16777619);
  }
  return hash >>> 0;
};

const pluralizeLikedTracks = (count: number, isEn: boolean) => {
  if (isEn) return `${count} liked ${count === 1 ? 'track' : 'tracks'}`;
  const mod100 = count % 100;
  const mod10 = count % 10;
  if (mod100 >= 11 && mod100 <= 14) return `${count} любимых треков`;
  if (mod10 === 1) return `${count} любимый трек`;
  if (mod10 >= 2 && mod10 <= 4) return `${count} любимых трека`;
  return `${count} любимых треков`;
};

interface SimilarMixItem {
  artistName: string;
  avatar: string;
  mix: Track[];
}

const SimilarArtistMiniBanner: React.FC<{
  item: SimilarMixItem;
  isEn: boolean;
  isLiquidGlass: boolean;
  onPlay: () => void;
  onOpenArtist: () => void;
}> = ({ item, isEn, isLiquidGlass, onPlay, onOpenArtist }) => {
  const [palette, setPalette] = useState<ExtractedColors>(() => {
    if (item.avatar) {
      return getCachedColor(item.avatar) || getHashPalette(item.artistName);
    }
    return getHashPalette(item.artistName);
  });

  useEffect(() => {
    let active = true;
    if (!item.avatar) {
      setPalette(getHashPalette(item.artistName));
      return;
    }
    const cached = getCachedColor(item.avatar);
    if (cached) {
      setPalette(cached);
      return;
    }
    extractColorFromImage(item.avatar, item.artistName).then((colors) => {
      if (active) setPalette(colors);
    });
    return () => {
      active = false;
    };
  }, [item.avatar, item.artistName]);

  const [r, g, b] = palette.rgb || [60, 70, 90];
  const bgStyle: React.CSSProperties = {
    backgroundImage: `linear-gradient(105deg, rgba(${r}, ${g}, ${b}, 0.62) 0%, rgba(${Math.round(r * 0.45)}, ${Math.round(g * 0.45)}, ${Math.round(b * 0.45)}, 0.78) 52%, rgba(16, 16, 20, 0.94) 100%)`,
    borderColor: isLiquidGlass ? `rgba(${r}, ${g}, ${b}, 0.42)` : `rgba(${r}, ${g}, ${b}, 0.3)`,
    boxShadow: `0 10px 28px -12px rgba(${r}, ${g}, ${b}, 0.55)`,
  };

  return (
    <div
      onClick={onPlay}
      style={bgStyle}
      className="mb-8 relative overflow-hidden rounded-2xl border cursor-pointer group transition-all duration-500 active:scale-[0.99]"
    >
      {item.avatar && (
        <img
          src={item.avatar}
          alt=""
          aria-hidden="true"
          className="absolute right-0 top-0 bottom-0 w-48 sm:w-64 h-full object-cover opacity-25 blur-lg scale-125 pointer-events-none"
        />
      )}
      <div
        className="absolute inset-0 pointer-events-none opacity-45"
        style={{
          background: `radial-gradient(circle at 12% 50%, rgba(${r}, ${g}, ${b}, 0.55) 0%, transparent 55%)`,
        }}
      />
      <div className="relative z-10 px-4 py-3.5 sm:px-5 sm:py-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div
            onClick={(e) => {
              e.stopPropagation();
              onOpenArtist();
            }}
            className="w-12 h-12 sm:w-14 sm:h-14 rounded-full overflow-hidden bg-zinc-800 shrink-0 shadow-lg ring-1 ring-white/25 hover:scale-105 transition-transform"
          >
            {item.avatar ? (
              <img src={item.avatar} alt={item.artistName} className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-secondary">
                <UserIcon size={22} />
              </div>
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-white/75">
              <Sparkles size={12} className="text-white/90 shrink-0" />
              <span>{isEn ? 'Similar to' : 'Похоже на'}</span>
            </div>
            <div className="text-base sm:text-lg font-extrabold text-white truncate leading-tight">
              {item.artistName}
            </div>
            <div className="text-xs text-white/65 truncate">
              {isEn
                ? `${item.mix.length} tracks • Personal mix`
                : `${item.mix.length} треков • Персональный микс`}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPlay();
          }}
          aria-label={isEn ? `Play mix similar to ${item.artistName}` : `Включить микс похожий на ${item.artistName}`}
          className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white text-black flex items-center justify-center shrink-0 shadow-lg group-hover:scale-105 active:scale-95 transition-transform"
        >
          <Play fill="black" size={18} className="ml-0.5" />
        </button>
      </div>
    </div>
  );
};

export const Home = () => {
  const {
    albums,
    setView,
    tracks,
    playlists,
    editorialPlaylists,
    playTrack,
    dailyMix,
    recentlyPlayed,
    recentContexts,
    followedArtists,
    blockedArtists,
    userListeningHistory,
    dailyDateKey,
    currentUser,
    setProfileModalOpen,
    appSettings,
    goToArtist,
    likedPlaylistId,
    getTrackCover,
    getAlbumCover,
    getArtistAvatar,
    artistAccounts,
    isTrackBlocked,
    isArtistBlocked,
    t,
  } = useStore();

  const isEn = appSettings?.language === 'English';
  const isLiquidGlass = appSettings?.liquidGlassNav !== false;
  const [isLoading, setIsLoading] = useState(true);
  const [allTimeCountsState, setAllTimeCountsState] = useState<{
    userId: string;
    fetchedAt: number;
    counts: Record<string, number>;
  } | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setIsLoading(false), 350);
    return () => clearTimeout(timer);
  }, []);

  // Load exact all-time personal track play counts from track_play_logs (no 180d/5000-row cap)
  useEffect(() => {
    if (!currentUser?.id) {
      setAllTimeCountsState(null);
      return;
    }
    const uid = currentUser.id;
    const cacheKey = `huevify_alltime_plays_${uid}`;
    const cached = StorageService.load<{ fetchedAt: number; counts: Record<string, number> } | null>(cacheKey, null);
    if (cached && cached.counts && typeof cached.counts === 'object') {
      setAllTimeCountsState({ userId: uid, fetchedAt: cached.fetchedAt || 0, counts: cached.counts });
    } else {
      setAllTimeCountsState(null);
    }

    if (!isSupabaseConfigured()) return;

    let active = true;
    // Skip cloud refetch only if synced very recently (< 5 min)
    if (cached && cached.fetchedAt && Date.now() - cached.fetchedAt < 5 * 60 * 1000 && Object.keys(cached.counts || {}).length > 0) {
      return;
    }

    SupabaseService.fetchUserAllTimeTrackPlayCounts(uid)
      .then((counts) => {
        if (!active || !counts) return;
        const payload = { fetchedAt: Date.now(), counts };
        StorageService.save(cacheKey, payload);
        setAllTimeCountsState({ userId: uid, fetchedAt: payload.fetchedAt, counts });
      })
      .catch((err) => {
        console.warn('Failed to load all-time play counts for Home:', err);
      });

    return () => {
      active = false;
    };
  }, [currentUser?.id]);

  const dayKey = dailyDateKey;

  // Pre-index canonical tracks and released albums
  const {
    tracksById,
    canonicalTrackId,
    releasedAlbums,
    multiTrackAlbums,
    likedTrackIds,
    likedIdSet,
    playCountByTrackId,
    historyTrackIds,
    artistPlayCounts,
    genrePlayCounts,
  } = useMemo(() => {
    const tMap = new Map<string, Track>();
    const canon = new Map<string, string>();
    tracks.forEach((tr) => {
      tMap.set(tr.id, tr);
      canon.set(tr.id, tr.id);
      (tr.legacyIds || []).forEach((lid) => canon.set(lid, tr.id));
    });

    const relAlbums = albums.filter((a) => !a.isUpcoming && !a.isAnnouncement);
    const mtAlbums = relAlbums.filter(isMultiTrackRelease);

    const likedPl = playlists.find(
      (p) => p.id === likedPlaylistId || (p.id.startsWith('liked') && currentUser && p.ownerId === currentUser.id)
    );
    const rawLiked = likedPl?.tracks || [];
    const lSet = new Set<string>();
    rawLiked.forEach((id) => lSet.add(canon.get(id) || id));

    const playCounts = new Map<string, number>();
    const histSet = new Set<string>();
    const artistCounts = new Map<string, { display: string; score: number }>();
    const genreCounts = new Map<string, number>();

    const bumpArtist = (rawName: string, weight: number) => {
      const key = normalizeArtist(rawName);
      if (!key) return;
      const existing = artistCounts.get(key);
      if (existing) {
        existing.score += weight;
      } else {
        artistCounts.set(key, { display: rawName.trim(), score: weight });
      }
    };

    const addTrackSignals = (tr: Track, weight: number, countDirect: boolean) => {
      if (countDirect) {
        playCounts.set(tr.id, (playCounts.get(tr.id) || 0) + 1);
      }
      histSet.add(tr.id);
      const seenArtists = new Set<string>();
      [tr.artist, ...(tr.mainArtists || [])].forEach((a) => {
        const key = normalizeArtist(a);
        if (key && !seenArtists.has(key)) {
          seenArtists.add(key);
          bumpArtist(a, weight);
        }
      });
      const g = normalizeGenre(tr.genre);
      if (g) genreCounts.set(g, (genreCounts.get(g) || 0) + weight);
    };

    const activeAllTime =
      currentUser?.id && allTimeCountsState?.userId === currentUser.id
        ? allTimeCountsState
        : null;

    if (activeAllTime && Object.keys(activeAllTime.counts).length > 0) {
      Object.entries(activeAllTime.counts).forEach(([rawTid, rawCount]) => {
        const count = Number(rawCount) || 0;
        if (count <= 0) return;
        const cid = canon.get(rawTid) || rawTid;
        const tr = tMap.get(cid);
        if (!tr) return;
        playCounts.set(tr.id, (playCounts.get(tr.id) || 0) + count);
        histSet.add(tr.id);
        const seenArtists = new Set<string>();
        [tr.artist, ...(tr.mainArtists || [])].forEach((a) => {
          const key = normalizeArtist(a);
          if (key && !seenArtists.has(key)) {
            seenArtists.add(key);
            bumpArtist(a, count);
          }
        });
        const g = normalizeGenre(tr.genre);
        if (g) genreCounts.set(g, (genreCounts.get(g) || 0) + count);
      });

      // Add any live listens recorded after the all-time snapshot was fetched
      userListeningHistory.forEach((entry) => {
        if (!Number.isFinite(entry.timestamp) || entry.timestamp <= activeAllTime.fetchedAt) return;
        const cid = canon.get(entry.trackId) || entry.trackId;
        const tr = tMap.get(cid);
        if (tr) addTrackSignals(tr, 1, true);
      });
    } else if (userListeningHistory.length > 0) {
      userListeningHistory.forEach((entry) => {
        const cid = canon.get(entry.trackId) || entry.trackId;
        const tr = tMap.get(cid);
        if (tr) addTrackSignals(tr, 1, true);
      });
    } else if (recentlyPlayed.length > 0) {
      recentlyPlayed.forEach((recentTr, idx) => {
        const cid = canon.get(recentTr.id) || recentTr.id;
        const tr = tMap.get(cid);
        if (tr) {
          histSet.add(tr.id);
          const weight = Math.max(0.5, 2 - idx * 0.12);
          addTrackSignals(tr, weight, false);
        }
      });
    }

    // Add softer signals from likes & follows for taste profiling
    lSet.forEach((tid) => {
      const tr = tMap.get(tid);
      if (!tr) return;
      [tr.artist, ...(tr.mainArtists || [])].forEach((a) => bumpArtist(a, 1.5));
      const g = normalizeGenre(tr.genre);
      if (g) genreCounts.set(g, (genreCounts.get(g) || 0) + 1.5);
    });

    followedArtists.forEach((name) => bumpArtist(name, 2));

    return {
      tracksById: tMap,
      canonicalTrackId: canon,
      releasedAlbums: relAlbums,
      multiTrackAlbums: mtAlbums,
      likedTrackIds: rawLiked,
      likedIdSet: lSet,
      playCountByTrackId: playCounts,
      historyTrackIds: histSet,
      artistPlayCounts: artistCounts,
      genrePlayCounts: genreCounts,
    };
  }, [tracks, albums, playlists, likedPlaylistId, currentUser, allTimeCountsState, userListeningHistory, recentlyPlayed, followedArtists]);

  const getAlbumTracks = (alb: Album): Track[] => {
    const out: Track[] = [];
    const seen = new Set<string>();
    (alb.trackIds || []).forEach((tid) => {
      const cid = canonicalTrackId.get(tid) || tid;
      if (seen.has(cid)) return;
      const tr = tracksById.get(cid);
      if (tr) {
        seen.add(cid);
        out.push(tr);
      }
    });
    if (out.length === 0) {
      tracks.forEach((tr) => {
        if (tr.album && alb.title && tr.album.trim().toLowerCase() === alb.title.trim().toLowerCase()) {
          if (!seen.has(tr.id)) {
            seen.add(tr.id);
            out.push(tr);
          }
        }
      });
    }
    return out;
  };

  const getAlbumPlayableTracks = (alb: Album): Track[] =>
    getAlbumTracks(alb).filter((tr) => !tr.isUnreleased && Boolean(tr.url));

  const getAlbumTotalPlays = (alb: Album): number =>
    getAlbumTracks(alb).reduce((sum, tr) => sum + (tr.plays || 0), 0);

  const isAlbumBlocked = (alb: Album): boolean => {
    if (alb.artist && isArtistBlocked(alb.artist)) return true;
    if (Array.isArray(alb.mainArtists) && alb.mainArtists.some((a) => isArtistBlocked(a))) return true;
    return false;
  };

  // --- 1. Quick Tiles (up to 3 recent played contexts) ---
  const recentQuickItems = useMemo(() => {
    const items: Array<{
      key: string;
      type: 'ALBUM' | 'PLAYLIST';
      id: string;
      title: string;
      subtitle: string;
      cover: string;
      playableTracks: Track[];
      editorialPlaylist?: EditorialPlaylist;
      editorialLeadArtist?: string;
    }> = [];

    for (const ctx of recentContexts) {
      if (items.length >= 3) break;
      if (ctx.type === 'ALBUM') {
        const alb = releasedAlbums.find((a) => a.id === ctx.id);
        if (!alb) continue;
        const albTracks = getAlbumPlayableTracks(alb);
        items.push({
          key: `ALBUM:${alb.id}`,
          type: 'ALBUM',
          id: alb.id,
          title: alb.title,
          subtitle: alb.artist || t('album'),
          cover: getAlbumCover ? getAlbumCover(alb.id) : (alb.covers?.[0] || ''),
          playableTracks: albTracks,
        });
      } else {
        const edPl = editorialPlaylists.find((p) => p.id === ctx.id);
        if (edPl) {
          const edTracks = (edPl.trackIds || [])
            .map((tid) => tracksById.get(canonicalTrackId.get(tid) || tid))
            .filter((tr): tr is Track => Boolean(tr && !tr.isUnreleased && tr.url));
          const leadTrack = edTracks[0] || (edPl.trackIds[0] ? tracksById.get(edPl.trackIds[0]) : undefined);
          const leadCover =
            (leadTrack?.artist ? getArtistAvatar(leadTrack.artist) : undefined) ||
            (leadTrack ? getTrackCover(leadTrack) : '');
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
        const pl = playlists.find((p) => p.id === ctx.id);
        if (!pl || pl.id === 'liked' || pl.id.startsWith('liked_')) continue;
        const plTracks = (pl.tracks || [])
          .map((tid) => tracksById.get(canonicalTrackId.get(tid) || tid))
          .filter((tr): tr is Track => Boolean(tr && !tr.isUnreleased && tr.url));
        const firstTrack = (pl.tracks || []).length > 0 ? tracksById.get(pl.tracks[0]) : undefined;
        const cover = pl.customCover || (firstTrack ? getTrackCover(firstTrack) : '');
        items.push({
          key: `PLAYLIST:${pl.id}`,
          type: 'PLAYLIST',
          id: pl.id,
          title: pl.name || t('playlist'),
          subtitle: pl.creatorName ? `${t('playlist')} • ${pl.creatorName}` : t('playlist'),
          cover,
          playableTracks: plTracks,
        });
      }
    }

    return items;
  }, [recentContexts, releasedAlbums, playlists, editorialPlaylists, tracksById, canonicalTrackId, getAlbumCover, getTrackCover, getArtistAvatar, t, isEn]);

  // --- 3. "Недавние" (playlists & releases played recently) ---
  const recentSectionItems = useMemo(() => {
    const seen = new Set<string>();
    const items: Array<{
      key: string;
      type: 'ALBUM' | 'PLAYLIST';
      id: string;
      title: string;
      subtitle: string;
      cover: string;
      playableTracks: Track[];
      editorialPlaylist?: EditorialPlaylist;
      editorialLeadArtist?: string;
    }> = [];

    for (const ctx of recentContexts) {
      if (items.length >= 5) break;
      const key = `${ctx.type}:${ctx.id}`;
      if (seen.has(key)) continue;

      if (ctx.type === 'ALBUM') {
        const alb = releasedAlbums.find((a) => a.id === ctx.id);
        if (!alb) continue;
        seen.add(key);
        items.push({
          key,
          type: 'ALBUM',
          id: alb.id,
          title: alb.title,
          subtitle: alb.artist || t('album'),
          cover: getAlbumCover ? getAlbumCover(alb.id) : (alb.covers?.[0] || ''),
          playableTracks: getAlbumPlayableTracks(alb),
        });
      } else {
        const edPl = editorialPlaylists.find((p) => p.id === ctx.id);
        if (edPl) {
          seen.add(key);
          const edTracks = (edPl.trackIds || [])
            .map((tid) => tracksById.get(canonicalTrackId.get(tid) || tid))
            .filter((tr): tr is Track => Boolean(tr && !tr.isUnreleased && tr.url));
          const leadTrack = edTracks[0] || (edPl.trackIds[0] ? tracksById.get(edPl.trackIds[0]) : undefined);
          items.push({
            key,
            type: 'PLAYLIST',
            id: edPl.id,
            title: edPl.name,
            subtitle: isEn ? 'Huevify Playlist' : 'Плейлист Huevify',
            cover:
              (leadTrack?.artist ? getArtistAvatar(leadTrack.artist) : undefined) ||
              (leadTrack ? getTrackCover(leadTrack) : ''),
            playableTracks: edTracks,
            editorialPlaylist: edPl,
            editorialLeadArtist: leadTrack?.artist,
          });
          continue;
        }
        const pl = playlists.find((p) => p.id === ctx.id);
        if (!pl || pl.id === 'liked' || pl.id.startsWith('liked_')) continue;
        seen.add(key);
        const plTracks = (pl.tracks || [])
          .map((tid) => tracksById.get(canonicalTrackId.get(tid) || tid))
          .filter((tr): tr is Track => Boolean(tr && !tr.isUnreleased && tr.url));
        const firstTrack = (pl.tracks || []).length > 0 ? tracksById.get(pl.tracks[0]) : undefined;
        items.push({
          key,
          type: 'PLAYLIST',
          id: pl.id,
          title: pl.name || t('playlist'),
          subtitle: pl.creatorName ? `${t('playlist')} • ${pl.creatorName}` : t('playlist'),
          cover: pl.customCover || (firstTrack ? getTrackCover(firstTrack) : ''),
          playableTracks: plTracks,
        });
      }
    }

    // Fallback from recentlyPlayed track albums if user has few saved contexts
    if (items.length < 5) {
      for (const tr of recentlyPlayed) {
        if (items.length >= 5) break;
        const matched = releasedAlbums.find(
          (a) =>
            (a.trackIds && a.trackIds.includes(tr.id)) ||
            (tr.album && a.title && a.title.trim().toLowerCase() === tr.album.trim().toLowerCase())
        );
        if (!matched) continue;
        const key = `ALBUM:${matched.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        items.push({
          key,
          type: 'ALBUM',
          id: matched.id,
          title: matched.title,
          subtitle: matched.artist || t('album'),
          cover: getAlbumCover ? getAlbumCover(matched.id) : (matched.covers?.[0] || ''),
          playableTracks: getAlbumPlayableTracks(matched),
        });
      }
    }

    return items;
  }, [recentContexts, releasedAlbums, editorialPlaylists, playlists, recentlyPlayed, tracksById, canonicalTrackId, getAlbumCover, getTrackCover, getArtistAvatar, t, isEn]);

  // --- 4. "Новые релизы" ---
  const latestReleases = useMemo(() => {
    return [...releasedAlbums]
      .filter((a) => !isAlbumBlocked(a))
      .sort((a, b) => {
        const dateA = a.releaseDate ? new Date(a.releaseDate).getTime() : new Date(a.year, 0, 1).getTime();
        const dateB = b.releaseDate ? new Date(b.releaseDate).getTime() : new Date(b.year, 0, 1).getTime();
        return dateB - dateA;
      })
      .slice(0, 5);
  }, [releasedAlbums, blockedArtists]);

  // --- 5. "Слушаем дальше?" (partially listened releases, distinct from "Недавние") ---
  const continueListeningReleases = useMemo(() => {
    const recentAlbumIds = new Set(
      recentSectionItems.filter((i) => i.type === 'ALBUM').map((i) => i.id)
    );
    const partial: Array<{ album: Album; listened: number; total: number; inRecent: boolean }> = [];

    for (const alb of multiTrackAlbums) {
      if (isAlbumBlocked(alb)) continue;
      const playable = getAlbumPlayableTracks(alb);
      if (playable.length < 2) continue;
      const listenedCount = playable.filter((tr) => historyTrackIds.has(tr.id)).length;
      if (listenedCount > 0 && listenedCount < playable.length) {
        partial.push({
          album: alb,
          listened: listenedCount,
          total: playable.length,
          inRecent: recentAlbumIds.has(alb.id),
        });
      }
    }

    // Strongly prefer releases NOT shown in "Недавние" so the two blocks never match 1:1
    const distinct = partial.filter((p) => !p.inRecent);
    const chosen = distinct.length >= 2 ? distinct : [
      ...distinct,
      ...partial.filter((p) => p.inRecent && !recentSectionItems.slice(0, 3).some((r) => r.type === 'ALBUM' && r.id === p.album.id)),
    ];

    return chosen
      .sort((a, b) => {
        // Put albums closer to halfway completion first
        const progA = a.listened / a.total;
        const progB = b.listened / b.total;
        return Math.abs(progA - 0.5) - Math.abs(progB - 0.5);
      })
      .slice(0, 5);
  }, [multiTrackAlbums, historyTrackIds, recentSectionItems, blockedArtists, tracksById, canonicalTrackId]);

  // --- 6. "Может, уже добавишь?" (frequently played tracks NOT in Liked Songs) ---
  const maybeAddTracks = useMemo(() => {
    const result: Track[] = [];
    const seenIds = new Set<string>();

    const ranked = Array.from(playCountByTrackId.entries())
      .map(([tid, count]) => ({ tid, count, track: tracksById.get(tid) }))
      .filter((item): item is { tid: string; count: number; track: Track } => {
        if (!item.track || likedIdSet.has(item.tid)) return false;
        if (item.track.isUnreleased || !item.track.url) return false;
        if (!appSettings.allowExplicitContent && item.track.explicit) return false;
        if (isTrackBlocked(item.track)) return false;
        return true;
      })
      .sort((a, b) => b.count - a.count || (b.track.plays || 0) - (a.track.plays || 0));

    for (const item of ranked) {
      if (result.length >= 5) break;
      if (seenIds.has(item.track.id)) continue;
      seenIds.add(item.track.id);
      result.push(item.track);
    }

    // Top up from recentlyPlayed if user has fewer than 5 unliked tracks in cloud history
    if (result.length < 5) {
      for (const rTr of recentlyPlayed) {
        if (result.length >= 5) break;
        const cid = canonicalTrackId.get(rTr.id) || rTr.id;
        if (seenIds.has(cid) || likedIdSet.has(cid)) continue;
        const live = tracksById.get(cid);
        if (!live || live.isUnreleased || !live.url) continue;
        if (!appSettings.allowExplicitContent && live.explicit) continue;
        if (isTrackBlocked(live)) continue;
        seenIds.add(cid);
        result.push(live);
      }
    }

    return result;
  }, [playCountByTrackId, likedIdSet, tracksById, canonicalTrackId, recentlyPlayed, appSettings.allowExplicitContent, blockedArtists, isTrackBlocked]);

  // --- 7. "Альбомы с твоими любимыми треками" (ANY albums/mixtapes/EPs containing liked tracks, refreshed daily at 00:00 local time) ---
  const albumsWithLikedTracks = useMemo(() => {
    if (likedIdSet.size === 0) return [];
    const list: Array<{ album: Album; likedCount: number; dailyOrder: number }> = [];

    for (const alb of multiTrackAlbums) {
      if (isAlbumBlocked(alb)) continue;
      const albTracks = getAlbumTracks(alb);
      const likedCount = albTracks.filter((tr) => likedIdSet.has(tr.id)).length;
      if (likedCount > 0) {
        list.push({
          album: alb,
          likedCount,
          dailyOrder: hashString(`liked_alb:${currentUser?.id || 'g'}:${dayKey}:${alb.id}`),
        });
      }
    }

    return list
      .sort((a, b) => a.dailyOrder - b.dailyOrder)
      .slice(0, 5)
      .map(({ album, likedCount }) => ({ album, likedCount }));
  }, [multiTrackAlbums, likedIdSet, currentUser?.id, dayKey, blockedArtists, tracksById, canonicalTrackId]);

  // --- 8. "Альбомы от любимых артистов" (ANY albums/mixtapes/EPs from followed artists, refreshed daily at 00:00 local time) ---
  const albumsFromFollowedArtists = useMemo(() => {
    if (followedArtists.length === 0) return [];
    const followedSet = new Set(followedArtists.map(normalizeArtist).filter(Boolean));

    return multiTrackAlbums
      .filter((alb) => {
        if (isAlbumBlocked(alb)) return false;
        const artists = [alb.artist, ...(alb.mainArtists || [])].map(normalizeArtist);
        return artists.some((a) => followedSet.has(a));
      })
      .sort((a, b) => {
        const orderA = hashString(`followed_alb:${currentUser?.id || 'g'}:${dayKey}:${a.id}`);
        const orderB = hashString(`followed_alb:${currentUser?.id || 'g'}:${dayKey}:${b.id}`);
        return orderA - orderB;
      })
      .slice(0, 5);
  }, [multiTrackAlbums, followedArtists, currentUser?.id, dayKey, blockedArtists]);

  // --- 9. "Послушай сегодня" (daily personalized release picks, refreshed at 00:00 local time, diversified across artists) ---
  const listenTodayReleases = useMemo(() => {
    const latestIds = new Set(latestReleases.slice(0, 3).map((a) => a.id));
    const scored = releasedAlbums
      .filter((alb) => !isAlbumBlocked(alb) && getAlbumPlayableTracks(alb).length > 0)
      .map((alb) => {
        const albTracks = getAlbumTracks(alb);
        const genres = new Set(albTracks.map((tr) => normalizeGenre(tr.genre)).filter(Boolean));
        const artists = [alb.artist, ...(alb.mainArtists || [])].map(normalizeArtist).filter(Boolean);
        let affinity = 0;
        genres.forEach((g) => { affinity += (genrePlayCounts.get(g) || 0) * 1.4; });
        artists.forEach((a) => { affinity += (artistPlayCounts.get(a)?.score || 0) * 1.5; });
        const freshPenalty = latestIds.has(alb.id) ? -2.0 : 0;
        const dailyRand = (hashString(`today:${currentUser?.id || 'g'}:${dayKey}:${alb.id}`) % 1000) / 180;
        return { alb, primaryArtist: normalizeArtist(alb.artist), score: Math.log1p(affinity) * 1.6 + freshPenalty + dailyRand };
      })
      .sort((a, b) => b.score - a.score);

    // Diversify: max 1 release per primary artist when catalog allows
    const picked: Album[] = [];
    const usedArtists = new Set<string>();
    for (const item of scored) {
      if (picked.length >= 5) break;
      if (item.primaryArtist && usedArtists.has(item.primaryArtist)) continue;
      if (item.primaryArtist) usedArtists.add(item.primaryArtist);
      picked.push(item.alb);
    }
    if (picked.length < 5) {
      const pickedIds = new Set(picked.map((p) => p.id));
      for (const item of scored) {
        if (picked.length >= 5) break;
        if (pickedIds.has(item.alb.id)) continue;
        pickedIds.add(item.alb.id);
        picked.push(item.alb);
      }
    }
    return picked;
  }, [releasedAlbums, latestReleases, genrePlayCounts, artistPlayCounts, currentUser?.id, dayKey, blockedArtists, tracksById, canonicalTrackId]);

  // --- 10. "Рекомендованные альбомы" (niche albums/mixtapes/EPs including unheard artists, refreshed daily at 00:00 local time) ---
  const nicheRecommendedAlbums = useMemo(() => {
    const withPlays = multiTrackAlbums
      .filter((alb) => !isAlbumBlocked(alb) && getAlbumPlayableTracks(alb).length > 0)
      .map((alb) => {
        const totalPlays = getAlbumTotalPlays(alb);
        const albTracks = getAlbumTracks(alb);
        const genres = new Set(albTracks.map((tr) => normalizeGenre(tr.genre)).filter(Boolean));
        const artists = [alb.artist, ...(alb.mainArtists || [])].map(normalizeArtist).filter(Boolean);
        const isUnheardArtist = artists.every((a) => !artistPlayCounts.has(a));
        let genreAffinity = 0;
        genres.forEach((g) => { genreAffinity += genrePlayCounts.get(g) || 0; });
        return {
          alb,
          primaryArtist: normalizeArtist(alb.artist),
          totalPlays,
          isUnheardArtist,
          genreAffinity,
        };
      })
      .sort((a, b) => a.totalPlays - b.totalPlays);

    if (withPlays.length === 0) return [];

    // Take bottom 65% by total plays so picks are genuinely niche (includes unheard artists)
    const cutoff = Math.max(5, Math.ceil(withPlays.length * 0.65));
    const nichePool = withPlays.slice(0, cutoff);

    const ranked = nichePool
      .map((item) => {
        const dailyRand = (hashString(`niche:${currentUser?.id || 'g'}:${dayKey}:${item.alb.id}`) % 1000) / 100;
        // Favor discovery: unheard artists get a meaningful boost alongside daily rotation
        const unheardBonus = item.isUnheardArtist ? 3.5 : 0;
        const gentleGenreBonus = Math.min(2.0, Math.log1p(item.genreAffinity) * 0.45);
        return {
          ...item,
          score: dailyRand + unheardBonus + gentleGenreBonus,
        };
      })
      .sort((a, b) => b.score - a.score);

    const picked: Album[] = [];
    const usedArtists = new Set<string>();
    for (const item of ranked) {
      if (picked.length >= 5) break;
      if (item.primaryArtist && usedArtists.has(item.primaryArtist)) continue;
      if (item.primaryArtist) usedArtists.add(item.primaryArtist);
      picked.push(item.alb);
    }
    if (picked.length < 5) {
      const pickedIds = new Set(picked.map((p) => p.id));
      for (const item of ranked) {
        if (picked.length >= 5) break;
        if (pickedIds.has(item.alb.id)) continue;
        pickedIds.add(item.alb.id);
        picked.push(item.alb);
      }
    }
    return picked;
  }, [multiTrackAlbums, artistPlayCounts, genrePlayCounts, currentUser?.id, dayKey, blockedArtists, tracksById, canonicalTrackId]);

  // --- Mini-banners: "Похоже на: <артист>" (max 3 tracks from the seed artist per mix) ---
  const similarArtistMixes = useMemo<SimilarMixItem[]>(() => {
    const rankedArtists = Array.from(artistPlayCounts.values())
      .filter((a) => !isArtistBlocked(a.display))
      .sort((a, b) => b.score - a.score);

    const seedNames = rankedArtists.slice(0, 3).map((a) => a.display);
    const playableTracks = tracks.filter((tr) => {
      if (tr.isUnreleased || !tr.url) return false;
      if (!appSettings.allowExplicitContent && tr.explicit) return false;
      if (isTrackBlocked(tr)) return false;
      return true;
    });

    if (playableTracks.length === 0 || seedNames.length === 0) return [];

    return seedNames
      .map((artistName, idx) => {
        const key = normalizeArtist(artistName);
        const seedTracks = playableTracks.filter((tr) => {
          const all = [tr.artist, ...(tr.mainArtists || [])].map(normalizeArtist);
          return all.includes(key);
        });
        const seedGenres = new Set(seedTracks.map((tr) => normalizeGenre(tr.genre)).filter(Boolean));
        const peers = new Set<string>();
        seedTracks.forEach((tr) => {
          [tr.artist, ...(tr.mainArtists || [])].forEach((a) => {
            const ak = normalizeArtist(a);
            if (ak && ak !== key) peers.add(ak);
          });
        });

        const similarPool: Track[] = [];
        const seedPool: Track[] = [];

        playableTracks
          .map((tr) => {
            const artists = [tr.artist, ...(tr.mainArtists || [])].map(normalizeArtist).filter(Boolean);
            const isSeed = artists.includes(key);
            const isCollabPeer = artists.some((a) => peers.has(a));
            const sameGenre = seedGenres.has(normalizeGenre(tr.genre));
            const jitter = (hashString(`sim:${artistName}:${dayKey}:${tr.id}:${idx}`) % 1000) / 1000;
            let score = jitter;
            if (isCollabPeer) score += 4.5;
            if (sameGenre) score += 3.5;
            if (isSeed) score -= 0.5;
            score += Math.log1p(Math.max(0, tr.plays || 0)) * 0.08;
            return { tr, isSeed, score };
          })
          .sort((a, b) => b.score - a.score)
          .forEach((entry) => {
            if (entry.isSeed) seedPool.push(entry.tr);
            else similarPool.push(entry.tr);
          });

        // Strictly cap seed artist tracks at max 3 per 20-track mix, spaced out organically
        const chosenSeed = seedPool.slice(0, 3);
        const chosenSimilar = similarPool.slice(0, 20 - chosenSeed.length);
        const mix: Track[] = [];
        let simIdx = 0;
        let seedIdx = 0;

        while (mix.length < 20 && (simIdx < chosenSimilar.length || seedIdx < chosenSeed.length)) {
          // Insert a seed track only every ~6 tracks so similar artists dominate
          if (seedIdx < chosenSeed.length && (mix.length === 4 || mix.length === 10 || mix.length === 16)) {
            mix.push(chosenSeed[seedIdx++]);
          } else if (simIdx < chosenSimilar.length) {
            mix.push(chosenSimilar[simIdx++]);
          } else if (seedIdx < chosenSeed.length) {
            mix.push(chosenSeed[seedIdx++]);
          }
        }

        if (mix.length < 3) return null;

        const acc =
          artistAccounts.find((a) => normalizeArtist(a.artistName) === key && a.status === 'APPROVED' && a.avatar) ||
          artistAccounts.find((a) => normalizeArtist(a.artistName) === key && a.avatar);
        const avatar = acc?.avatar || getArtistAvatar(artistName) || (seedTracks[0] ? getTrackCover(seedTracks[0]) : '');

        return {
          artistName,
          avatar,
          mix,
        };
      })
      .filter((item): item is SimilarMixItem => Boolean(item));
  }, [artistPlayCounts, tracks, appSettings.allowExplicitContent, blockedArtists, dayKey, artistAccounts, getArtistAvatar, getTrackCover, isArtistBlocked, isTrackBlocked]);

  const cardSurfaceClass = isLiquidGlass
    ? 'max-md:bg-white/[0.06] max-md:backdrop-blur-2xl max-md:border max-md:border-white/15 max-md:rounded-2xl max-md:shadow-[0_8px_20px_-4px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.2)] md:bg-surface md:hover:bg-surface-highlight md:rounded-2xl'
    : 'bg-surface hover:bg-surface-highlight rounded-2xl';

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return t('greeting_morning');
    if (hour < 18) return t('greeting_afternoon');
    return t('greeting_evening');
  };

  const renderAlbumCard = (
    album: Album,
    subtitle: string,
    extra?: { progress?: number }
  ) => {
    const cover = getAlbumCover ? getAlbumCover(album.id) : (album.covers?.[0] || '');
    const playTracks = getAlbumPlayableTracks(album).filter((tr) => !isTrackBlocked(tr));

    return (
      <div
        key={album.id}
        onClick={() => setView({ type: 'ALBUM', id: album.id })}
        className={`w-[155px] md:w-auto p-3 md:p-4 cursor-pointer group snap-start flex-shrink-0 hover-scale transition-all ${cardSurfaceClass}`}
      >
        <div className="relative mb-3 w-full aspect-square rounded-lg overflow-hidden shadow-lg bg-surface-highlight">
          {cover ? (
            <SmartImage
              src={cover}
              thumbSrc={album.coverThumbs?.[0]}
              useThumb={true}
              alt={album.title}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-secondary">
              <ListMusic size={28} />
            </div>
          )}
          {playTracks.length > 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                playTrack(playTracks[0], playTracks, album.id);
              }}
              aria-label={album.title}
              className="absolute bottom-2 right-2 w-10 h-10 bg-primary rounded-full flex items-center justify-center shadow-primary-glow opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-300"
            >
              <Play fill="black" size={20} className="text-black ml-0.5" />
            </button>
          )}
          {extra?.progress !== undefined && (
            <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/60">
              <div
                className="h-full bg-primary transition-all"
                style={{ width: `${Math.max(8, Math.min(100, Math.round(extra.progress * 100)))}%` }}
              />
            </div>
          )}
        </div>
        <h4 className="font-bold truncate text-sm md:text-base">{album.title}</h4>
        <p className="text-xs md:text-sm text-secondary truncate">{subtitle}</p>
      </div>
    );
  };

  const renderSimilarBanner = (idx: number) => {
    const item = similarArtistMixes[idx];
    if (!item) return null;

    return (
      <SimilarArtistMiniBanner
        item={item}
        isEn={isEn}
        isLiquidGlass={isLiquidGlass}
        onPlay={() => playTrack(item.mix[0], item.mix)}
        onOpenArtist={() => goToArtist(item.artistName)}
      />
    );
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

      {/* 1. Плитки (Quick Tiles) */}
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
                  const playableLiked = likedTrackIds
                    .map((tid) => tracksById.get(canonicalTrackId.get(tid) || tid))
                    .filter((tr): tr is Track => Boolean(tr && !tr.isUnreleased && tr.url && !isTrackBlocked(tr)));
                  if (playableLiked.length > 0) {
                    playTrack(playableLiked[0], playableLiked, undefined, likedPlaylistId);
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
                    const playable = recentlyPlayed.filter((tr) => !tr.isUnreleased && Boolean(tr.url) && !isTrackBlocked(tr));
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
            {recentQuickItems.map((item) => (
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
                    const unblocked = item.playableTracks.filter((tr) => !isTrackBlocked(tr));
                    if (unblocked.length > 0) {
                      playTrack(
                        unblocked[0],
                        unblocked,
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

      {/* 2. Баннеры */}
      {isLoading ? (
        <SkeletonBlock className="mt-6 mb-8 w-full aspect-[4/3] sm:aspect-auto sm:h-[260px] md:h-[280px] lg:h-[300px] rounded-2xl" />
      ) : (
        <div className="mt-6 mb-8 space-y-3.5 animate-appear">
          <WrappedPromoBanner />
          <NewYearCountdownBanner />
        </div>
      )}

      {/* 3. "Недавние" */}
      {isLoading ? (
        <div className="mb-8">
          <SkeletonBlock className="mb-4 h-7 w-44" />
          <SkeletonMediaCards count={5} />
        </div>
      ) : recentSectionItems.length > 0 && (
        <section className="mb-8 animate-appear">
          <h3 className="text-xl md:text-2xl font-bold mb-4">{isEn ? 'Recent' : 'Недавние'}</h3>
          <div className="flex overflow-x-auto gap-4 pb-4 md:grid md:grid-cols-4 md:overflow-visible lg:grid-cols-5 md:pb-0 snap-x no-scrollbar">
            {recentSectionItems.map((item) => (
              <div
                key={item.key}
                onClick={() => setView({ type: item.type, id: item.id })}
                className={`w-[155px] md:w-auto p-3 md:p-4 cursor-pointer group snap-start flex-shrink-0 hover-scale transition-all ${cardSurfaceClass}`}
              >
                <div className="relative mb-3 w-full aspect-square rounded-lg overflow-hidden shadow-lg bg-surface-highlight">
                  {item.editorialPlaylist ? (
                    <EditorialPlaylistCover
                      size="md"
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
                    <div className="w-full h-full flex items-center justify-center text-secondary">
                      <ListMusic size={28} />
                    </div>
                  )}
                  {item.playableTracks.length > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const unblocked = item.playableTracks.filter((tr) => !isTrackBlocked(tr));
                        if (unblocked.length > 0) {
                          playTrack(
                            unblocked[0],
                            unblocked,
                            item.type === 'ALBUM' ? item.id : undefined,
                            item.type === 'PLAYLIST' ? item.id : undefined
                          );
                        } else {
                          setView({ type: item.type, id: item.id });
                        }
                      }}
                      aria-label={item.title}
                      className="absolute bottom-2 right-2 w-10 h-10 bg-primary rounded-full flex items-center justify-center shadow-primary-glow opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-300"
                    >
                      <Play fill="black" size={20} className="text-black ml-0.5" />
                    </button>
                  )}
                </div>
                <h4 className="font-bold truncate text-sm md:text-base">{item.title}</h4>
                <p className="text-xs md:text-sm text-secondary truncate">{item.subtitle}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4. "Новые релизы" */}
      <h3 className="text-xl md:text-2xl font-bold mb-4 animate-appear">{t('latestReleases', isEn ? 'New Releases' : 'Новые релизы')}</h3>
      <div className={`${isLoading ? 'mb-8' : 'flex overflow-x-auto gap-4 pb-4 md:grid md:grid-cols-4 md:overflow-visible md:pb-0 lg:grid-cols-5 snap-x no-scrollbar mb-8'} animate-slide-up`}>
        {isLoading ? (
          <SkeletonMediaCards count={5} />
        ) : latestReleases.length === 0 ? (
          <div className="text-secondary text-sm p-4 bg-surface/40 rounded-lg col-span-full">{t('noReleases')}</div>
        ) : (
          latestReleases.map((album) => renderAlbumCard(album, album.artist))
        )}
      </div>

      {/* Mini-banner #1: "Похоже на: <артист>" */}
      {!isLoading && renderSimilarBanner(0)}

      {/* 5. "Слушаем дальше?" */}
      {!isLoading && continueListeningReleases.length > 0 && (
        <section className="mb-8 animate-appear">
          <h3 className="text-xl md:text-2xl font-bold mb-4">
            {isEn ? 'Continue listening?' : 'Слушаем дальше?'}
          </h3>
          <div className="flex overflow-x-auto gap-4 pb-4 md:grid md:grid-cols-4 md:overflow-visible lg:grid-cols-5 md:pb-0 snap-x no-scrollbar">
            {continueListeningReleases.map(({ album, listened, total }) =>
              renderAlbumCard(album, album.artist, {
                progress: listened / total,
              })
            )}
          </div>
        </section>
      )}

      {/* 6. "Может, уже добавишь?" */}
      {isLoading ? (
        <div className="mb-8">
          <SkeletonBlock className="mb-4 h-7 w-56" />
          <SkeletonTrackRows count={4} />
        </div>
      ) : maybeAddTracks.length > 0 && (
        <section className="mb-8 animate-appear">
          <h3 className="text-xl md:text-2xl font-bold mb-4">
            {isEn ? 'Maybe add these?' : 'Может, уже добавишь?'}
          </h3>
          <div className="flex flex-col gap-1">
            {maybeAddTracks.map((track, idx) => (
              <TrackRow
                key={track.id}
                track={track}
                index={idx}
                queue={maybeAddTracks}
              />
            ))}
          </div>
        </section>
      )}

      {/* Mini-banner #2: "Похоже на: <артист>" */}
      {!isLoading && renderSimilarBanner(1)}

      {/* 7. "Альбомы с твоими любимыми треками" */}
      {!isLoading && albumsWithLikedTracks.length > 0 && (
        <section className="mb-8 animate-appear">
          <h3 className="text-xl md:text-2xl font-bold mb-4">
            {isEn ? 'Albums with your liked tracks' : 'Альбомы с твоими любимыми треками'}
          </h3>
          <div className="flex overflow-x-auto gap-4 pb-4 md:grid md:grid-cols-4 md:overflow-visible lg:grid-cols-5 md:pb-0 snap-x no-scrollbar">
            {albumsWithLikedTracks.map(({ album, likedCount }) =>
              renderAlbumCard(album, `${album.artist} • ${pluralizeLikedTracks(likedCount, isEn)}`)
            )}
          </div>
        </section>
      )}

      {/* 8. "Альбомы от любимых артистов" */}
      {!isLoading && albumsFromFollowedArtists.length > 0 && (
        <section className="mb-8 animate-appear">
          <h3 className="text-xl md:text-2xl font-bold mb-4">
            {isEn ? 'Albums from favorite artists' : 'Альбомы от любимых артистов'}
          </h3>
          <div className="flex overflow-x-auto gap-4 pb-4 md:grid md:grid-cols-4 md:overflow-visible lg:grid-cols-5 md:pb-0 snap-x no-scrollbar">
            {albumsFromFollowedArtists.map((album) =>
              renderAlbumCard(album, `${album.artist}${album.year ? ` • ${album.year}` : ''}`)
            )}
          </div>
        </section>
      )}

      {/* Mini-banner #3: "Похоже на: <артист>" */}
      {!isLoading && renderSimilarBanner(2)}

      {/* 9. "Послушай сегодня" */}
      {isLoading ? (
        <div className="mb-8">
          <SkeletonBlock className="mb-4 h-7 w-48" />
          <SkeletonMediaCards count={5} />
        </div>
      ) : listenTodayReleases.length > 0 && (
        <section className="mb-8 animate-appear">
          <h3 className="text-xl md:text-2xl font-bold mb-4">
            {isEn ? 'Listen today' : 'Послушай сегодня'}
          </h3>
          <div className="flex overflow-x-auto gap-4 pb-4 md:grid md:grid-cols-4 md:overflow-visible lg:grid-cols-5 md:pb-0 snap-x no-scrollbar">
            {listenTodayReleases.map((album) =>
              renderAlbumCard(album, `${album.artist}${album.type ? ` • ${album.type}` : ''}`)
            )}
          </div>
        </section>
      )}

      {/* 10. "Рекомендованные альбомы" (нишевые альбомы / микстейпы / EP) */}
      {isLoading ? (
        <div className="mb-8">
          <SkeletonBlock className="mb-4 h-7 w-60" />
          <SkeletonMediaCards count={5} />
        </div>
      ) : nicheRecommendedAlbums.length > 0 && (
        <section className="mb-8 animate-appear">
          <h3 className="text-xl md:text-2xl font-bold mb-4">
            {isEn ? 'Recommended albums' : 'Рекомендованные альбомы'}
          </h3>
          <div className="flex overflow-x-auto gap-4 pb-4 md:grid md:grid-cols-4 md:overflow-visible lg:grid-cols-5 md:pb-0 snap-x no-scrollbar">
            {nicheRecommendedAlbums.map((album) =>
              renderAlbumCard(album, `${album.artist}${album.type ? ` • ${album.type}` : ''}`)
            )}
          </div>
        </section>
      )}
    </div>
  );
};
