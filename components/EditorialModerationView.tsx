import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../context/StoreContext.tsx';
import {
  ArrowLeft, ListMusic, CheckCircle, XCircle, Clock, Play, Pause,
  Plus, Trash2, ChevronUp, ChevronDown, ChevronRight, Search, X, Loader2
} from './Icons.tsx';
import { EditorialPlaylistCover } from './EditorialPlaylistCover.tsx';
import { SmartImage } from './SmartImage.tsx';
import { ExplicitBadge } from './ExplicitBadge.tsx';
import { SupabaseService, isSupabaseConfigured } from '../services/supabase.ts';
import { StorageService } from '../services/storage.ts';
import {
  formatNumericReleaseDate,
  getCurrentQuarterHourSlotMs,
  getReleaseTimestamp,
} from '../utils/dateUtils.ts';
import { Track } from '../types.ts';

interface EditorialModerationViewProps {
  onBack: () => void;
}

interface ReplacementState {
  playlistId: string;
  incomingTrackId: string;
  incomingTrackTitle: string;
  incomingArtistName: string;
  submissionId?: string;
}

const formatDuration = (seconds: number): string => {
  const min = Math.floor(seconds / 60);
  const sec = Math.floor(seconds % 60);
  return `${min}:${sec.toString().padStart(2, '0')}`;
};

const PLAYS_14D_CACHE_KEY = 'huevify_home_plays_14d_v1';
const TWO_WEEKS_MS = 14 * 24 * 60 * 60 * 1000;

const getGenreFlags = (rawGenre?: string) => {
  const lower = (rawGenre || '').trim().toLowerCase();
  const isRnb = lower.includes('r&b') || lower.includes('rnb') || lower.includes('рнб');
  const isRap =
    lower.includes('rap') ||
    lower.includes('hip') ||
    lower.includes('рэп') ||
    lower.includes('хип') ||
    lower.includes('trap') ||
    lower.includes('трэп') ||
    lower.includes('drill');
  const isPop = lower.includes('pop') || lower.includes('поп');
  return { isRnb, isRap, isPop };
};

export const EditorialModerationView: React.FC<EditorialModerationViewProps> = ({ onBack }) => {
  const {
    editorialPlaylists,
    editorialSubmissions,
    tracks,
    albums,
    releaseRequests,
    getTrackCover,
    getArtistAvatar,
    approveEditorialSubmission,
    rejectEditorialSubmission,
    updateEditorialPlaylistTracks,
    playTrack,
    togglePlay,
    currentTrack,
    isPlaying,
    showNotification,
    appSettings,
  } = useStore();

  const isLiquidGlass = appSettings?.liquidGlassNav !== false;

  const pendingSubmissions = useMemo(
    () =>
      editorialSubmissions
        .filter(s => s.status === 'PENDING')
        .sort((a, b) => new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime()),
    [editorialSubmissions]
  );

  const historySubmissions = useMemo(
    () =>
      editorialSubmissions
        .filter(s => s.status !== 'PENDING')
        .sort((a, b) => new Date(b.reviewedAt || b.submittedAt).getTime() - new Date(a.reviewedAt || a.submittedAt).getTime())
        .slice(0, 15),
    [editorialSubmissions]
  );

  // Open Submissions Review automatically if there is >= 1 pending submission, otherwise Playlist Management
  const [activeTab, setActiveTab] = useState<'PLAYLISTS' | 'SUBMISSIONS'>(() =>
    editorialSubmissions.some(s => s.status === 'PENDING') ? 'SUBMISSIONS' : 'PLAYLISTS'
  );
  const [editingPlaylistId, setEditingPlaylistId] = useState<string | null>(null);
  const [isAddPanelOpen, setIsAddPanelOpen] = useState(false);
  const [trackSearchQuery, setTrackSearchQuery] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  const [rejectModalSubId, setRejectModalSubId] = useState<string | null>(null);
  const [rejectReasonInput, setRejectReasonInput] = useState('');
  const [replacementModal, setReplacementModal] = useState<ReplacementState | null>(null);
  const [remotePlays14d, setRemotePlays14d] = useState<Record<string, number>>(() => {
    const cached = StorageService.load<{ cachedAt: number; plays: Record<string, number> } | null>(
      PLAYS_14D_CACHE_KEY,
      null
    );
    return cached?.plays || {};
  });

  useEffect(() => {
    let isMounted = true;
    const loadPlays14d = async () => {
      if (!isSupabaseConfigured()) return;
      const currentSlot = getCurrentQuarterHourSlotMs();
      const cached = StorageService.load<{ cachedAt: number; plays: Record<string, number> } | null>(
        PLAYS_14D_CACHE_KEY,
        null
      );
      if (cached && cached.cachedAt >= currentSlot) {
        if (isMounted) setRemotePlays14d(cached.plays || {});
        return;
      }
      try {
        const twoWeeksAgoISO = new Date(Date.now() - TWO_WEEKS_MS).toISOString();
        const res = await SupabaseService.fetchDailyPlaysSince(twoWeeksAgoISO);
        if (isMounted && res) {
          setRemotePlays14d(res);
          StorageService.save(PLAYS_14D_CACHE_KEY, { cachedAt: Date.now(), plays: res });
        }
      } catch (err) {
        console.warn('Editorial 14d plays fetch error:', err);
      }
    };
    loadPlays14d();
    return () => {
      isMounted = false;
    };
  }, [isAddPanelOpen]);

  const editingPlaylist = useMemo(
    () => editorialPlaylists.find(p => p.id === editingPlaylistId) || null,
    [editorialPlaylists, editingPlaylistId]
  );

  const editingPlaylistTracks = useMemo(() => {
    if (!editingPlaylist) return [] as Track[];
    return editingPlaylist.trackIds
      .map(tid => tracks.find(t => t.id === tid))
      .filter((t): t is Track => Boolean(t));
  }, [editingPlaylist, tracks]);

  const catalogSortMode = useMemo(() => {
    if (!editingPlaylist) return 'top_hits' as const;
    if (editingPlaylist.id === 'editorial_the_fresh' || editingPlaylist.accentTheme === 'fresh') {
      return 'fresh' as const;
    }
    if (editingPlaylist.id === 'editorial_rap_hits' || editingPlaylist.accentTheme === 'rap') {
      return 'rap' as const;
    }
    if (editingPlaylist.id === 'editorial_pop_hits' || editingPlaylist.accentTheme === 'pop') {
      return 'pop' as const;
    }
    if (
      editingPlaylist.id === 'editorial_late_night_vibes' ||
      editingPlaylist.accentTheme === 'late_night'
    ) {
      return 'late_night' as const;
    }
    return 'top_hits' as const;
  }, [editingPlaylist]);

  const sortHintLabel = useMemo(() => {
    switch (catalogSortMode) {
      case 'fresh':
        return 'Сортировка: сначала недавние релизы';
      case 'rap':
        return 'Сортировка: популярные рэп-треки за 2 недели';
      case 'pop':
        return 'Сортировка: популярные поп-треки за 2 недели';
      case 'late_night':
        return 'Сортировка: сначала РнБ и Поп (без учёта популярности)';
      case 'top_hits':
      default:
        return 'Сортировка: популярные за последние 2 недели';
    }
  }, [catalogSortMode]);

  const searchableCatalogTracks = useMemo(() => {
    const q = trackSearchQuery.trim().toLowerCase();
    const nowMs = Date.now();
    const twoWeeksAgo = nowMs - TWO_WEEKS_MS;
    const localLogs = StorageService.load<Array<{ trackId: string; plays: number; timestamp: number }>>(
      'huevify_play_logs',
      []
    );
    const local14dMap: Record<string, number> = {};
    localLogs.forEach(log => {
      if (log && log.trackId && log.timestamp >= twoWeeksAgo) {
        local14dMap[log.trackId] = (local14dMap[log.trackId] || 0) + (Number(log.plays) || 1);
      }
    });

    const albumByTrackId = new Map<string, (typeof albums)[number]>();
    const albumByKey = new Map<string, (typeof albums)[number]>();
    albums.forEach(alb => {
      if (!alb) return;
      (alb.trackIds || []).forEach(tid => {
        if (tid && !albumByTrackId.has(tid)) albumByTrackId.set(tid, alb);
      });
      const key = `${(alb.title || '').trim().toLowerCase()}::${(alb.artist || '').trim().toLowerCase()}`;
      if (key !== '::' && !albumByKey.has(key)) albumByKey.set(key, alb);
    });

    const releaseByKey = new Map<string, (typeof releaseRequests)[number]>();
    releaseRequests.forEach(rel => {
      if (!rel || rel.status !== 'LIVE') return;
      const key = `${(rel.title || '').trim().toLowerCase()}::${(rel.artistName || '').trim().toLowerCase()}`;
      if (key !== '::' && !releaseByKey.has(key)) releaseByKey.set(key, rel);
    });

    const live = tracks.filter(t => !t.isUnreleased && Boolean(t.url));
    const filtered = !q
      ? live
      : live.filter(
          t =>
            (t.title || '').toLowerCase().includes(q) ||
            (t.artist || '').toLowerCase().includes(q) ||
            (t.album || '').toLowerCase().includes(q) ||
            (t.hueq || '').toLowerCase().includes(q) ||
            (t.genre || '').toLowerCase().includes(q)
        );

    const enriched = filtered.map(track => {
      const lookupKey = `${(track.album || '').trim().toLowerCase()}::${(track.artist || '').trim().toLowerCase()}`;
      const matchedAlbum = albumByTrackId.get(track.id) || albumByKey.get(lookupKey);
      const matchedRelease = matchedAlbum ? undefined : releaseByKey.get(lookupKey);

      let releaseTs = 0;
      let releaseDateStr = '';
      if (matchedAlbum) {
        releaseDateStr = matchedAlbum.releaseDate || '';
        const parsedTs = matchedAlbum.releaseDate
          ? getReleaseTimestamp(matchedAlbum.releaseDate, matchedAlbum.releaseTime)
          : NaN;
        if (Number.isFinite(parsedTs)) {
          releaseTs = parsedTs;
        } else if (matchedAlbum.year) {
          releaseTs = new Date(matchedAlbum.year, 0, 1).getTime();
        }
      } else if (matchedRelease) {
        releaseDateStr = matchedRelease.releaseDate || '';
        const parsedTs = matchedRelease.releaseDate
          ? getReleaseTimestamp(matchedRelease.releaseDate, matchedRelease.releaseTime)
          : NaN;
        if (Number.isFinite(parsedTs)) {
          releaseTs = parsedTs;
        }
      }

      const effectiveGenre = (
        track.genre ||
        matchedAlbum?.genre ||
        matchedRelease?.genre ||
        ''
      ).trim();
      const genreFlags = getGenreFlags(effectiveGenre);

      const identifiers = new Set(
        [track.id, ...(track.legacyIds || []), track.hueq].filter((id): id is string => Boolean(id))
      );
      let logsSum = 0;
      identifiers.forEach(id => {
        logsSum += Math.max(remotePlays14d[id] || 0, local14dMap[id] || 0);
      });
      const plays14d =
        logsSum > 0
          ? logsSum
          : releaseTs >= twoWeeksAgo
            ? track.plays || 0
            : 0;

      return {
        track,
        effectiveGenre,
        genreFlags,
        releaseTs,
        releaseDateDisplay: releaseDateStr
          ? formatNumericReleaseDate(releaseDateStr)
          : matchedAlbum?.year
            ? String(matchedAlbum.year)
            : '',
        plays14d,
      };
    });

    enriched.sort((a, b) => {
      if (catalogSortMode === 'fresh') {
        if (b.releaseTs !== a.releaseTs) return b.releaseTs - a.releaseTs;
        if (b.plays14d !== a.plays14d) return b.plays14d - a.plays14d;
        return (b.track.plays || 0) - (a.track.plays || 0);
      }

      if (catalogSortMode === 'rap') {
        const genreDiff = Number(b.genreFlags.isRap) - Number(a.genreFlags.isRap);
        if (genreDiff !== 0) return genreDiff;
        if (b.plays14d !== a.plays14d) return b.plays14d - a.plays14d;
        if ((b.track.plays || 0) !== (a.track.plays || 0)) {
          return (b.track.plays || 0) - (a.track.plays || 0);
        }
        return b.releaseTs - a.releaseTs;
      }

      if (catalogSortMode === 'pop') {
        const genreDiff = Number(b.genreFlags.isPop) - Number(a.genreFlags.isPop);
        if (genreDiff !== 0) return genreDiff;
        if (b.plays14d !== a.plays14d) return b.plays14d - a.plays14d;
        if ((b.track.plays || 0) !== (a.track.plays || 0)) {
          return (b.track.plays || 0) - (a.track.plays || 0);
        }
        return b.releaseTs - a.releaseTs;
      }

      if (catalogSortMode === 'late_night') {
        const tierA = a.genreFlags.isRnb ? 2 : a.genreFlags.isPop ? 1 : 0;
        const tierB = b.genreFlags.isRnb ? 2 : b.genreFlags.isPop ? 1 : 0;
        if (tierB !== tierA) return tierB - tierA;
        if (b.releaseTs !== a.releaseTs) return b.releaseTs - a.releaseTs;
        return (a.track.title || '').localeCompare(b.track.title || '');
      }

      // Default: 'top_hits' (популярные за последние 2 недели)
      if (b.plays14d !== a.plays14d) return b.plays14d - a.plays14d;
      if ((b.track.plays || 0) !== (a.track.plays || 0)) {
        return (b.track.plays || 0) - (a.track.plays || 0);
      }
      return b.releaseTs - a.releaseTs;
    });

    return enriched.slice(0, 80);
  }, [tracks, albums, releaseRequests, trackSearchQuery, remotePlays14d, catalogSortMode]);

  const replacementTargetPlaylist = useMemo(
    () => (replacementModal ? editorialPlaylists.find(p => p.id === replacementModal.playlistId) || null : null),
    [replacementModal, editorialPlaylists]
  );

  const handleApproveSubmissionClick = async (subId: string) => {
    const sub = editorialSubmissions.find(s => s.id === subId);
    if (!sub || isBusy) return;
    setIsBusy(true);
    try {
      const res = await approveEditorialSubmission(sub.id);
      if (res.needsReplacement) {
        setReplacementModal({
          playlistId: sub.playlistId,
          incomingTrackId: sub.trackId,
          incomingTrackTitle: sub.trackTitle,
          incomingArtistName: sub.artistName,
          submissionId: sub.id,
        });
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectModalSubId || isBusy) return;
    setIsBusy(true);
    try {
      const ok = await rejectEditorialSubmission(rejectModalSubId, rejectReasonInput);
      if (ok) {
        setRejectModalSubId(null);
        setRejectReasonInput('');
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleMoveTrack = async (index: number, direction: 'UP' | 'DOWN' | 'TOP') => {
    if (!editingPlaylist || isBusy) return;
    const ids = [...editingPlaylist.trackIds];
    if (direction === 'UP' && index > 0) {
      [ids[index - 1], ids[index]] = [ids[index], ids[index - 1]];
    } else if (direction === 'DOWN' && index < ids.length - 1) {
      [ids[index], ids[index + 1]] = [ids[index + 1], ids[index]];
    } else if (direction === 'TOP' && index > 0) {
      const [moved] = ids.splice(index, 1);
      ids.unshift(moved);
    } else {
      return;
    }

    setIsBusy(true);
    try {
      await updateEditorialPlaylistTracks(editingPlaylist.id, ids);
    } finally {
      setIsBusy(false);
    }
  };

  const handleRemoveTrackFromPlaylist = async (trackId: string) => {
    if (!editingPlaylist || isBusy) return;
    const nextIds = editingPlaylist.trackIds.filter(id => id !== trackId);
    setIsBusy(true);
    try {
      const ok = await updateEditorialPlaylistTracks(editingPlaylist.id, nextIds);
      if (ok) showNotification('Трек удалён из плейлиста', 'info');
    } finally {
      setIsBusy(false);
    }
  };

  const handleAddTrackToPlaylist = async (track: Track) => {
    if (!editingPlaylist || isBusy) return;
    if (editingPlaylist.trackIds.includes(track.id)) {
      showNotification('Этот трек уже есть в плейлисте', 'info');
      return;
    }
    if (editingPlaylist.trackIds.length >= editingPlaylist.maxTracks) {
      setReplacementModal({
        playlistId: editingPlaylist.id,
        incomingTrackId: track.id,
        incomingTrackTitle: track.title,
        incomingArtistName: track.artist,
      });
      return;
    }

    setIsBusy(true);
    try {
      const ok = await updateEditorialPlaylistTracks(editingPlaylist.id, [
        ...editingPlaylist.trackIds,
        track.id,
      ]);
      if (ok) {
        showNotification(`Трек «${track.title}» добавлен в ${editingPlaylist.name}`, 'success');
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleConfirmReplacement = async (replaceTrackId: string) => {
    if (!replacementModal || isBusy) return;
    setIsBusy(true);
    try {
      if (replacementModal.submissionId) {
        const res = await approveEditorialSubmission(replacementModal.submissionId, replaceTrackId);
        if (res.ok) setReplacementModal(null);
      } else {
        const pl = editorialPlaylists.find(p => p.id === replacementModal.playlistId);
        if (!pl) return;
        const nextIds = [...pl.trackIds];
        const idx = nextIds.indexOf(replaceTrackId);
        if (idx !== -1) {
          nextIds[idx] = replacementModal.incomingTrackId;
        } else {
          nextIds.splice(nextIds.length - 1, 1, replacementModal.incomingTrackId);
        }
        const ok = await updateEditorialPlaylistTracks(pl.id, nextIds);
        if (ok) {
          showNotification(`Трек «${replacementModal.incomingTrackTitle}» добавлен в ${pl.name}`, 'success');
          setReplacementModal(null);
        }
      }
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="w-full h-full flex flex-col p-4 sm:p-6 relative overflow-y-auto animate-fade-in pb-16">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              if (editingPlaylistId) {
                setEditingPlaylistId(null);
                setIsAddPanelOpen(false);
                setTrackSearchQuery('');
              } else {
                onBack();
              }
            }}
            className={`text-secondary hover:text-white transition shrink-0 ${
              isLiquidGlass
                ? 'w-9 h-9 rounded-full bg-white/[0.12] backdrop-blur-xl border border-white/15 flex items-center justify-center'
                : 'p-1.5 rounded-full hover:bg-surface-highlight'
            }`}
            title="Назад"
          >
            <ArrowLeft size={20} />
          </button>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl md:text-3xl font-bold flex items-center gap-2.5 text-white truncate">
              <ListMusic className="text-primary shrink-0" />
              <span className="truncate">
                {editingPlaylist ? editingPlaylist.name : 'Редакционные плейлисты'}
              </span>
            </h1>
            {editingPlaylist && (
              <p className="text-xs text-secondary truncate mt-0.5 tabular-nums">
                {editingPlaylist.description} · {editingPlaylist.trackIds.length} / {editingPlaylist.maxTracks} треков
              </p>
            )}
          </div>
        </div>

        {/* Mode Tabs (visible when not inside a specific playlist editor) */}
        {!editingPlaylist && (
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-surface border border-surface-highlight shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('PLAYLISTS')}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold transition whitespace-nowrap ${
                activeTab === 'PLAYLISTS'
                  ? 'bg-primary text-black shadow-sm'
                  : 'text-secondary hover:text-white'
              }`}
            >
              Управление плейлистами
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('SUBMISSIONS')}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold transition flex items-center gap-2 whitespace-nowrap ${
                activeTab === 'SUBMISSIONS'
                  ? 'bg-primary text-black shadow-sm'
                  : 'text-secondary hover:text-white'
              }`}
            >
              <span>Рассмотрение заявок</span>
              {pendingSubmissions.length > 0 && (
                <span className={`px-1.5 py-0.5 rounded-full text-[11px] font-mono tabular-nums leading-none ${
                  activeTab === 'SUBMISSIONS'
                    ? 'bg-black text-primary'
                    : 'bg-primary/20 text-primary'
                }`}>
                  {pendingSubmissions.length}
                </span>
              )}
            </button>
          </div>
        )}
      </div>

      {/* TAB: SUBMISSIONS REVIEW */}
      {!editingPlaylist && activeTab === 'SUBMISSIONS' && (
        <div className="space-y-6">
          {pendingSubmissions.length === 0 ? (
            <div className="rounded-2xl border border-surface-highlight bg-surface p-8 sm:p-12 text-center flex flex-col items-center gap-3">
              <div className="w-12 h-12 rounded-full bg-white/[0.06] flex items-center justify-center text-secondary">
                <Clock size={24} />
              </div>
              <h3 className="text-lg font-bold text-white">Нет заявок на рассмотрении</h3>
              <p className="text-sm text-secondary max-w-md">
                Новые заявки артистов появятся здесь автоматически. Вы можете вручную наполнять плейлисты во вкладке управления.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('PLAYLISTS')}
                className="mt-1 px-5 py-2.5 rounded-full bg-primary text-black font-bold text-sm hover:scale-105 transition"
              >
                Перейти к плейлистам
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {pendingSubmissions.map(sub => {
                const trackObj = tracks.find(t => t.id === sub.trackId);
                const targetPl = editorialPlaylists.find(p => p.id === sub.playlistId);
                const isCurrentPlaying = trackObj && currentTrack?.id === trackObj.id && isPlaying;
                const isPlaylistFull = targetPl ? targetPl.trackIds.length >= targetPl.maxTracks : false;

                return (
                  <div
                    key={sub.id}
                    className={`rounded-2xl p-4 border flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                      isLiquidGlass
                        ? 'max-md:bg-white/[0.06] max-md:backdrop-blur-xl max-md:border-white/15 md:bg-surface md:border-surface-highlight'
                        : 'bg-surface border-surface-highlight'
                    }`}
                  >
                    <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                      <div className="relative w-14 h-14 rounded-xl overflow-hidden bg-zinc-900 shrink-0">
                        <SmartImage
                          src={trackObj ? getTrackCover(trackObj) : ''}
                          thumbSrc={trackObj?.coverThumb}
                          useThumb={true}
                          alt={sub.trackTitle}
                          className="w-full h-full object-cover"
                        />
                        {trackObj && (
                          <button
                            type="button"
                            onClick={() => {
                              if (currentTrack?.id === trackObj.id) {
                                togglePlay();
                              } else {
                                playTrack(trackObj, [trackObj]);
                              }
                            }}
                            className="absolute inset-0 bg-black/50 flex items-center justify-center text-white opacity-90 hover:opacity-100 transition"
                            title="Прослушать трек"
                          >
                            {isCurrentPlaying ? <Pause size={18} fill="white" /> : <Play size={18} fill="white" className="ml-0.5" />}
                          </button>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-base text-white truncate">{sub.trackTitle}</span>
                          {trackObj?.explicit && <ExplicitBadge />}
                        </div>
                        <div className="text-xs sm:text-sm text-zinc-300 truncate mt-0.5">
                          Артист: <span className="font-semibold text-white">{sub.artistName}</span>
                          <span className="text-zinc-500"> · </span>
                          Релиз: {sub.releaseTitle}
                        </div>
                        <div className="text-xs text-secondary mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                          <span>
                            Плейлист: <strong className="text-primary">{targetPl?.name || sub.playlistId}</strong>
                            {targetPl ? ` (${targetPl.trackIds.length} / ${targetPl.maxTracks})` : ''}
                          </span>
                          {isPlaylistFull && (
                            <span className="text-amber-400 font-semibold">· Плейлист заполнен (доступна замена)</span>
                          )}
                          <span className="text-zinc-500">
                            · {new Date(sub.submittedAt).toLocaleDateString()} {new Date(sub.submittedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleApproveSubmissionClick(sub.id)}
                        className="flex-1 md:flex-none min-h-[44px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition disabled:opacity-50 whitespace-nowrap"
                      >
                        <CheckCircle size={16} />
                        <span>Принять</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setRejectModalSubId(sub.id);
                          setRejectReasonInput('');
                        }}
                        className="flex-1 md:flex-none min-h-[44px] px-4 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition disabled:opacity-50 whitespace-nowrap"
                      >
                        <XCircle size={16} />
                        <span>Отклонить</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {historySubmissions.length > 0 && (
            <div className="pt-4 border-t border-white/10">
              <h3 className="text-sm font-bold uppercase tracking-wider text-secondary mb-3">
                Недавние решения
              </h3>
              <div className="space-y-2">
                {historySubmissions.map(sub => {
                  const targetPl = editorialPlaylists.find(p => p.id === sub.playlistId);
                  return (
                    <div
                      key={sub.id}
                      className="rounded-xl px-4 py-3 bg-surface/60 border border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-white">{sub.trackTitle}</span>
                        <span className="text-secondary"> — {sub.artistName} · {targetPl?.name || sub.playlistId}</span>
                      </div>
                      <span className={`font-bold shrink-0 ${
                        sub.status === 'APPROVED' ? 'text-emerald-400' : 'text-rose-400'
                      }`}>
                        {sub.status === 'APPROVED' ? 'Принято' : 'Отклонено'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB: PLAYLISTS LIST */}
      {!editingPlaylist && activeTab === 'PLAYLISTS' && (
        <div className="flex flex-col gap-2.5">
          {editorialPlaylists.map(edPl => {
            const leadTrack = edPl.trackIds[0] ? tracks.find(t => t.id === edPl.trackIds[0]) : undefined;
            const leadArtist = leadTrack?.artist || '';
            const leadAvatar = (leadArtist ? getArtistAvatar(leadArtist) : undefined) || (leadTrack ? getTrackCover(leadTrack) : '');
            const pendingCount = pendingSubmissions.filter(s => s.playlistId === edPl.id).length;

            return (
              <div
                key={edPl.id}
                onClick={() => {
                  setEditingPlaylistId(edPl.id);
                  setIsAddPanelOpen(false);
                  setTrackSearchQuery('');
                }}
                className={`w-full p-3.5 sm:p-4 rounded-2xl border cursor-pointer transition hover:scale-[1.005] group flex items-center gap-3.5 sm:gap-4 ${
                  isLiquidGlass
                    ? 'max-md:bg-white/[0.07] max-md:backdrop-blur-xl max-md:border-white/15 md:bg-surface md:border-surface-highlight md:hover:border-primary/50'
                    : 'bg-surface border-surface-highlight hover:border-primary/50'
                }`}
              >
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden shrink-0 shadow-lg bg-[#070709]">
                  <EditorialPlaylistCover
                    size="sm"
                    name={edPl.name}
                    theme={edPl.accentTheme}
                    displayOrder={edPl.displayOrder}
                    artistName={leadArtist}
                    artistAvatarUrl={leadAvatar}
                    className="w-full h-full"
                  />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-bold text-base sm:text-lg text-white truncate group-hover:text-primary transition">
                      {edPl.name}
                    </h3>
                    {pendingCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                        Заявок: {pendingCount}
                      </span>
                    )}
                  </div>
                  <p className="text-xs sm:text-sm text-secondary truncate mt-0.5">
                    {edPl.description}
                  </p>
                  {leadArtist && (
                    <p className="text-[11px] text-zinc-400 truncate mt-1">
                      Лидер (#1): {leadArtist}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-xs sm:text-sm font-mono tabular-nums text-secondary">
                    {edPl.trackIds.length} / {edPl.maxTracks}
                  </span>
                  <ChevronRight
                    size={18}
                    className="text-secondary group-hover:text-white group-hover:translate-x-0.5 transition"
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* SPECIFIC PLAYLIST EDITOR */}
      {editingPlaylist && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left column: Cover Preview & Add Toggle */}
          <div className="lg:col-span-4 rounded-2xl bg-surface border border-surface-highlight p-5 flex flex-col items-center text-center gap-4">
            {(() => {
              const firstTr = editingPlaylistTracks[0];
              const leadArtist = firstTr?.artist || '';
              const leadAvatar = (leadArtist ? getArtistAvatar(leadArtist) : undefined) || (firstTr ? getTrackCover(firstTr) : '');
              return (
                <div className="w-48 h-48 sm:w-56 sm:h-56 rounded-xl overflow-hidden shadow-2xl bg-[#070709]">
                  <EditorialPlaylistCover
                    size="lg"
                    name={editingPlaylist.name}
                    theme={editingPlaylist.accentTheme}
                    displayOrder={editingPlaylist.displayOrder}
                    artistName={leadArtist}
                    artistAvatarUrl={leadAvatar}
                    className="w-full h-full"
                  />
                </div>
              );
            })()}

            <div>
              <h2 className="text-xl font-bold text-white">{editingPlaylist.name}</h2>
              <p className="text-xs text-secondary mt-1">{editingPlaylist.description}</p>
              <p className="text-xs font-mono tabular-nums text-primary mt-2">
                {editingPlaylist.trackIds.length} из {editingPlaylist.maxTracks} треков
              </p>
              {editingPlaylistTracks[0] && (
                <p className="text-[11px] text-zinc-400 mt-1">
                  На обложке (#1): {editingPlaylistTracks[0].artist}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => setIsAddPanelOpen(prev => !prev)}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-primary text-black font-bold text-sm flex items-center justify-center gap-2 hover:brightness-110 transition"
            >
              {isAddPanelOpen ? <X size={18} /> : <Plus size={18} />}
              <span>{isAddPanelOpen ? 'Скрыть поиск треков' : 'Добавить трек'}</span>
            </button>
          </div>

          {/* Right column: Add Search Panel + Tracklist Editor */}
          <div className="lg:col-span-8 space-y-5">
            {isAddPanelOpen && (
              <div className="rounded-2xl bg-surface border border-primary/35 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-white/[0.07]">
                  <span className="text-[11px] font-semibold text-primary">
                    {sortHintLabel}
                  </span>
                  <span className="text-[11px] text-secondary tabular-nums">
                    Показано: {searchableCatalogTracks.length}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Search size={18} className="text-secondary shrink-0" />
                  <input
                    type="text"
                    value={trackSearchQuery}
                    onChange={e => setTrackSearchQuery(e.target.value)}
                    placeholder="Поиск трека по названию, артисту, альбому, жанру или HUEQ..."
                    className="flex-1 bg-transparent text-sm text-white placeholder:text-zinc-500 focus:outline-none"
                    autoFocus
                  />
                </div>

                <div className="max-h-80 overflow-y-auto divide-y divide-white/[0.06] border-t border-white/10 pt-1 scrollbar-thin">
                  {searchableCatalogTracks.length === 0 ? (
                    <div className="py-6 text-center text-xs text-secondary">
                      Подходящие треки не найдены
                    </div>
                  ) : (
                    searchableCatalogTracks.map(item => {
                      const tr = item.track;
                      const alreadyIn = editingPlaylist.trackIds.includes(tr.id);
                      const isFull = editingPlaylist.trackIds.length >= editingPlaylist.maxTracks;
                      const isTargetGenre =
                        (catalogSortMode === 'rap' && item.genreFlags.isRap) ||
                        (catalogSortMode === 'pop' && item.genreFlags.isPop) ||
                        (catalogSortMode === 'late_night' && (item.genreFlags.isRnb || item.genreFlags.isPop));

                      return (
                        <div key={tr.id} className="flex items-center justify-between gap-3 py-2.5 px-1">
                          <div className="flex items-center gap-3 min-w-0">
                            <SmartImage
                              src={getTrackCover(tr)}
                              thumbSrc={tr.coverThumb}
                              useThumb={true}
                              alt={tr.title}
                              className="w-10 h-10 rounded-lg object-cover shrink-0 bg-zinc-900"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="font-semibold text-sm text-white truncate">{tr.title}</span>
                                {tr.explicit && <ExplicitBadge />}
                              </div>
                              <div className="text-xs text-secondary truncate flex items-center gap-1.5 flex-wrap">
                                <span className="truncate">{tr.artist} · {tr.album}</span>
                                {item.effectiveGenre && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold leading-none ${
                                      isTargetGenre
                                        ? 'bg-primary/20 text-primary'
                                        : 'bg-white/[0.07] text-zinc-400'
                                    }`}
                                  >
                                    {item.effectiveGenre}
                                  </span>
                                )}
                                {(catalogSortMode === 'top_hits' || catalogSortMode === 'rap' || catalogSortMode === 'pop') && (
                                  <span className="text-[11px] text-zinc-400 tabular-nums">
                                    · {item.plays14d > 0 ? `${item.plays14d} за 2 нед.` : `${tr.plays || 0} просл.`}
                                  </span>
                                )}
                                {(catalogSortMode === 'fresh' || catalogSortMode === 'late_night') && item.releaseDateDisplay && (
                                  <span className="text-[11px] text-zinc-400 tabular-nums">
                                    · {item.releaseDateDisplay}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={alreadyIn || isBusy}
                            onClick={() => handleAddTrackToPlaylist(tr)}
                            className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 transition whitespace-nowrap ${
                              alreadyIn
                                ? 'bg-white/5 text-zinc-500 cursor-not-allowed'
                                : isFull
                                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/35 hover:bg-amber-500/30'
                                  : 'bg-primary text-black hover:brightness-110'
                            }`}
                          >
                            {alreadyIn ? 'В плейлисте' : isFull ? 'Заменить...' : '+ Добавить'}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            <div className="rounded-2xl bg-surface border border-surface-highlight overflow-hidden">
              <div className="px-4 py-3 border-b border-surface-highlight flex items-center justify-between">
                <h3 className="font-bold text-sm text-white">Порядок треков в плейлисте</h3>
                <span className="text-xs text-secondary">1-е место формирует обложку</span>
              </div>

              {editingPlaylistTracks.length === 0 ? (
                <div className="p-8 text-center text-sm text-secondary">
                  Плейлист пока пуст. Добавьте треки вручную или примите заявки артистов.
                </div>
              ) : (
                <div className="divide-y divide-white/[0.06]">
                  {editingPlaylistTracks.map((tr, idx) => {
                    const isCurrent = currentTrack?.id === tr.id && isPlaying;
                    return (
                      <div
                        key={tr.id}
                        className="flex items-center gap-3 px-3.5 sm:px-4 py-3 hover:bg-white/[0.03] transition"
                      >
                        <span className={`w-6 text-center font-mono tabular-nums text-xs font-bold shrink-0 ${
                          idx === 0 ? 'text-primary' : 'text-secondary'
                        }`}>
                          {idx + 1}
                        </span>

                        <div className="relative w-11 h-11 rounded-lg overflow-hidden shrink-0 bg-zinc-900">
                          <SmartImage
                            src={getTrackCover(tr)}
                            thumbSrc={tr.coverThumb}
                            useThumb={true}
                            alt={tr.title}
                            className="w-full h-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (currentTrack?.id === tr.id) {
                                togglePlay();
                              } else {
                                playTrack(tr, editingPlaylistTracks, undefined, editingPlaylist.id);
                              }
                            }}
                            className="absolute inset-0 bg-black/45 opacity-0 hover:opacity-100 flex items-center justify-center text-white transition"
                            title="Прослушать"
                          >
                            {isCurrent ? <Pause size={15} fill="white" /> : <Play size={15} fill="white" className="ml-0.5" />}
                          </button>
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-semibold text-sm text-white truncate">{tr.title}</span>
                            {tr.explicit && <ExplicitBadge />}
                          </div>
                          <div className="text-xs text-secondary truncate tabular-nums">
                            {tr.artist} · {formatDuration(tr.duration)}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {idx > 0 && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleMoveTrack(idx, 'TOP')}
                              className="hidden sm:inline-flex px-2 py-1.5 rounded-lg text-[11px] font-bold bg-white/[0.06] hover:bg-white/15 text-zinc-200 transition whitespace-nowrap"
                              title="Поставить на 1 место"
                            >
                              На #1
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={idx === 0 || isBusy}
                            onClick={() => handleMoveTrack(idx, 'UP')}
                            className="w-9 h-9 rounded-lg hover:bg-white/10 flex items-center justify-center text-secondary hover:text-white disabled:opacity-25 transition"
                            title="Выше"
                          >
                            <ChevronUp size={18} />
                          </button>
                          <button
                            type="button"
                            disabled={idx === editingPlaylistTracks.length - 1 || isBusy}
                            onClick={() => handleMoveTrack(idx, 'DOWN')}
                            className="w-9 h-9 rounded-lg hover:bg-white/10 flex items-center justify-center text-secondary hover:text-white disabled:opacity-25 transition"
                            title="Ниже"
                          >
                            <ChevronDown size={18} />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleRemoveTrackFromPlaylist(tr.id)}
                            className="w-9 h-9 rounded-lg hover:bg-rose-500/20 flex items-center justify-center text-secondary hover:text-rose-400 transition"
                            title="Удалить из плейлиста"
                          >
                            <Trash2 size={17} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* REJECT REASON MODAL */}
      {rejectModalSubId && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 bg-black/85 backdrop-blur-md z-[350] flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setRejectModalSubId(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-zinc-950 border border-white/15 p-5 sm:p-6 space-y-4 shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">Отклонить заявку</h3>
              <button
                type="button"
                onClick={() => setRejectModalSubId(null)}
                className="text-zinc-400 hover:text-white p-1"
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-xs text-secondary">
              Вы можете указать причину отклонения (необязательно) — артист увидит решение при следующем входе.
            </p>
            <textarea
              value={rejectReasonInput}
              onChange={e => setRejectReasonInput(e.target.value)}
              rows={3}
              placeholder="Например: трек не подходит под настроение этого плейлиста..."
              className="w-full rounded-xl bg-white/[0.06] border border-white/10 p-3 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-primary resize-none"
            />
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setRejectModalSubId(null)}
                className="px-4 py-2 rounded-xl bg-white/[0.08] text-white text-sm font-semibold hover:bg-white/15 transition"
              >
                Отмена
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={handleConfirmReject}
                className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-sm font-bold flex items-center gap-2 transition disabled:opacity-50"
              >
                {isBusy && <Loader2 size={14} className="animate-spin" />}
                <span>Отклонить</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* FULL PLAYLIST TRACK REPLACEMENT MODAL */}
      {replacementModal && replacementTargetPlaylist && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 bg-black/85 backdrop-blur-md z-[360] flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
          onClick={() => setReplacementModal(null)}
        >
          <div
            className="w-full max-w-xl max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-zinc-950 border border-white/15 shadow-2xl overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 className="text-lg font-bold text-white truncate">
                  Заменить трек в {replacementTargetPlaylist.name}
                </h3>
                <p className="text-xs text-secondary mt-0.5 tabular-nums">
                  Плейлист заполнен ({replacementTargetPlaylist.trackIds.length} / {replacementTargetPlaylist.maxTracks}). Выберите трек, который будет заменён на «{replacementModal.incomingTrackTitle}» ({replacementModal.incomingArtistName}):
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReplacementModal(null)}
                className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06] p-2 sm:p-3 scrollbar-thin">
              {replacementTargetPlaylist.trackIds.map((tid, idx) => {
                const tr = tracks.find(t => t.id === tid);
                return (
                  <div
                    key={tid}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-xl hover:bg-white/[0.05] transition"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-6 text-center font-mono tabular-nums text-xs text-secondary shrink-0">
                        {idx + 1}
                      </span>
                      <SmartImage
                        src={tr ? getTrackCover(tr) : ''}
                        thumbSrc={tr?.coverThumb}
                        useThumb={true}
                        alt={tr?.title || tid}
                        className="w-10 h-10 rounded-lg object-cover shrink-0 bg-zinc-900"
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-white truncate">
                          {tr?.title || tid}
                        </div>
                        <div className="text-xs text-secondary truncate">
                          {tr?.artist || 'Неизвестный артист'}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleConfirmReplacement(tid)}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-bold text-xs transition shrink-0 whitespace-nowrap disabled:opacity-50"
                    >
                      Заменить
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
