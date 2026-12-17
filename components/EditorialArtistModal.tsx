import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../context/StoreContext.tsx';
import {
  X, ArrowLeft, ChevronRight, Clock, CheckCircle, XCircle,
  Play, Pause, Music2, Check, Loader2, AlertCircle
} from './Icons.tsx';
import { EditorialPlaylistCover } from './EditorialPlaylistCover.tsx';
import { ExplicitBadge } from './ExplicitBadge.tsx';
import { SmartImage } from './SmartImage.tsx';
import { checkReleaseBlockedInPlaylist, getAlbumReleaseKeys } from '../utils/editorialPlaylists.ts';
import { EditorialPlaylistSubmission, Track } from '../types.ts';

interface EditorialArtistModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const formatDuration = (seconds: number): string => {
  const min = Math.floor(seconds / 60);
  const sec = Math.floor(seconds % 60);
  return `${min}:${sec.toString().padStart(2, '0')}`;
};

export const EditorialArtistModal: React.FC<EditorialArtistModalProps> = ({ isOpen, onClose }) => {
  const {
    currentArtist,
    editorialPlaylists,
    editorialSubmissions,
    tracks,
    albums,
    releaseRequests,
    getTrackCover,
    getAlbumCover,
    getArtistAvatar,
    submitEditorialTrackRequest,
    markEditorialDecisionsSeen,
    playTrack,
    togglePlay,
    currentTrack,
    isPlaying,
    appSettings,
  } = useStore();

  const isLiquidGlass = appSettings?.liquidGlassNav !== false;

  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [selectedTrackInfo, setSelectedTrackInfo] = useState<{
    releaseId: string;
    releaseTitle: string;
    track: Track;
  } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const artistSubmissions = useMemo(() => {
    if (!currentArtist) return [] as EditorialPlaylistSubmission[];
    return editorialSubmissions
      .filter(s => s.artistId === currentArtist.id)
      .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
  }, [editorialSubmissions, currentArtist]);

  const unseenDecisionIds = useMemo(() => {
    return artistSubmissions
      .filter(s => (s.status === 'APPROVED' || s.status === 'REJECTED') && !s.artistSeenDecision)
      .map(s => s.id);
  }, [artistSubmissions]);

  const activePlaylist = useMemo(() => {
    return editorialPlaylists.find(p => p.id === selectedPlaylistId) || null;
  }, [editorialPlaylists, selectedPlaylistId]);

  const artistReleaseGroups = useMemo(() => {
    if (!currentArtist) return [];
    const cleanArtist = currentArtist.artistName.trim().toLowerCase();

    return albums
      .filter(alb => {
        if (alb.isUpcoming || alb.isAnnouncement) return false;
        const mainMatch = (alb.artist || '').trim().toLowerCase() === cleanArtist;
        const coMatch = Array.isArray(alb.mainArtists) &&
          alb.mainArtists.some(ma => (ma || '').trim().toLowerCase() === cleanArtist);
        return mainMatch || coMatch;
      })
      .map(alb => {
        const releaseTracks = (alb.trackIds || [])
          .map(tid => tracks.find(t => t.id === tid))
          .filter((t): t is Track => Boolean(t && !t.isUnreleased && Boolean(t.url)));
        return {
          album: alb,
          cover: getAlbumCover(alb.id),
          tracks: releaseTracks,
        };
      })
      .filter(group => group.tracks.length > 0)
      .sort((a, b) => {
        const ta = new Date(a.album.releaseDate || `${a.album.year || 2024}-01-01`).getTime();
        const tb = new Date(b.album.releaseDate || `${b.album.year || 2024}-01-01`).getTime();
        return tb - ta;
      });
  }, [currentArtist, albums, tracks, getAlbumCover]);

  const filteredReleaseGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return artistReleaseGroups;
    return artistReleaseGroups
      .map(group => {
        const albumMatches = (group.album.title || '').toLowerCase().includes(q);
        const matchingTracks = albumMatches
          ? group.tracks
          : group.tracks.filter(t => (t.title || '').toLowerCase().includes(q));
        return { ...group, tracks: matchingTracks };
      })
      .filter(group => group.tracks.length > 0);
  }, [artistReleaseGroups, searchQuery]);

  if (!isOpen || !currentArtist || typeof document === 'undefined') return null;

  const handleClose = () => {
    if (unseenDecisionIds.length > 0) {
      markEditorialDecisionsSeen(unseenDecisionIds).catch(() => {});
    }
    setSelectedPlaylistId(null);
    setSelectedTrackInfo(null);
    setSearchQuery('');
    onClose();
  };

  const handleSelectPlaylist = (playlistId: string) => {
    const pendingForPlaylist = artistSubmissions.find(
      s => s.playlistId === playlistId && s.status === 'PENDING'
    );
    if (pendingForPlaylist) return;

    const unseenForPlaylist = artistSubmissions
      .filter(s => s.playlistId === playlistId && (s.status === 'APPROVED' || s.status === 'REJECTED') && !s.artistSeenDecision)
      .map(s => s.id);
    if (unseenForPlaylist.length > 0) {
      markEditorialDecisionsSeen(unseenForPlaylist).catch(() => {});
    }

    setSelectedTrackInfo(null);
    setSearchQuery('');
    setSelectedPlaylistId(playlistId);
  };

  const handleSubmit = async () => {
    if (!activePlaylist || !selectedTrackInfo || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const ok = await submitEditorialTrackRequest({
        playlistId: activePlaylist.id,
        releaseId: selectedTrackInfo.releaseId,
        releaseTitle: selectedTrackInfo.releaseTitle,
        trackId: selectedTrackInfo.track.id,
        trackTitle: selectedTrackInfo.track.title,
        trackHueq: selectedTrackInfo.track.hueq,
      });
      if (ok) {
        setSelectedTrackInfo(null);
        setSelectedPlaylistId(null);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 bg-black/85 backdrop-blur-md z-[300] flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
      onClick={handleClose}
    >
      <div
        className={`w-full max-w-2xl max-h-[92vh] sm:max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-3xl border border-white/10 shadow-[0_24px_64px_rgba(0,0,0,0.85)] overflow-hidden animate-zoom-in ${
          isLiquidGlass ? 'bg-zinc-950/95 backdrop-blur-3xl' : 'bg-zinc-950'
        }`}
        onClick={e => e.stopPropagation()}
      >
        {/* Mobile grab handle */}
        <div className="w-12 h-1.5 bg-white/20 rounded-full mx-auto mt-3 sm:hidden shrink-0" />

        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {activePlaylist && (
              <button
                type="button"
                onClick={() => {
                  setSelectedPlaylistId(null);
                  setSelectedTrackInfo(null);
                  setSearchQuery('');
                }}
                className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/15 flex items-center justify-center text-white transition shrink-0"
                title="Назад к списку плейлистов"
              >
                <ArrowLeft size={18} />
              </button>
            )}
            <div className="min-w-0">
              <h3 className="text-lg sm:text-xl font-bold text-white truncate">
                {activePlaylist ? activePlaylist.name : 'Плейлисты Huevify'}
              </h3>
              <p className="text-xs text-secondary truncate">
                {activePlaylist
                  ? `Выберите трек для подачи · макс. 1 трек из одного релиза`
                  : 'Предложите трек редакции Huevify для попадания в подборку'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white transition shrink-0"
            title="Закрыть"
          >
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3 scrollbar-thin">
          {!activePlaylist ? (
            <div className="space-y-2.5">
              {editorialPlaylists.map(edPl => {
                const leadTrack = edPl.trackIds[0] ? tracks.find(tr => tr.id === edPl.trackIds[0]) : undefined;
                const leadArtist = leadTrack?.artist || '';
                const leadAvatar = (leadArtist ? getArtistAvatar(leadArtist) : undefined) || (leadTrack ? getTrackCover(leadTrack) : '');

                const pendingSub = artistSubmissions.find(
                  s => s.playlistId === edPl.id && s.status === 'PENDING'
                );
                const unseenDecisionSub = !pendingSub
                  ? artistSubmissions.find(
                      s => s.playlistId === edPl.id && (s.status === 'APPROVED' || s.status === 'REJECTED') && !s.artistSeenDecision
                    )
                  : undefined;

                const isPendingLocked = Boolean(pendingSub);

                return (
                  <button
                    key={edPl.id}
                    type="button"
                    disabled={isPendingLocked}
                    onClick={() => handleSelectPlaylist(edPl.id)}
                    className={`w-full text-left relative rounded-2xl p-3.5 sm:p-4 border transition flex items-center gap-3.5 sm:gap-4 group overflow-hidden ${
                      isPendingLocked
                        ? 'bg-black/70 border-white/10 cursor-not-allowed'
                        : unseenDecisionSub?.status === 'APPROVED'
                          ? 'bg-emerald-950/30 border-emerald-500/35 hover:border-emerald-400/60 hover:bg-emerald-950/45'
                          : unseenDecisionSub?.status === 'REJECTED'
                            ? 'bg-rose-950/30 border-rose-500/35 hover:border-rose-400/60 hover:bg-rose-950/45'
                            : 'bg-white/[0.04] border-white/10 hover:bg-white/[0.08] hover:border-white/25'
                    }`}
                  >
                    <div className={`w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden shrink-0 shadow-lg transition ${
                      isPendingLocked ? 'brightness-[0.4] grayscale-[30%]' : ''
                    }`}>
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
                      <div className="flex items-center justify-between gap-2">
                        <span className={`font-bold text-base sm:text-lg truncate ${
                          isPendingLocked ? 'text-zinc-300' : 'text-white'
                        }`}>
                          {edPl.name}
                        </span>
                        <span className="text-xs font-mono tabular-nums text-secondary shrink-0">
                          {edPl.trackIds.length} / {edPl.maxTracks}
                        </span>
                      </div>

                      <p className={`text-xs truncate mt-0.5 ${isPendingLocked ? 'text-zinc-500' : 'text-secondary'}`}>
                        {edPl.description}
                      </p>

                      {pendingSub ? (
                        <div className="mt-2 flex items-center gap-2 text-xs font-semibold text-amber-300">
                          <Clock size={14} className="shrink-0" />
                          <span className="truncate">
                            Трек «{pendingSub.trackTitle}» ожидает решения модерации
                          </span>
                        </div>
                      ) : unseenDecisionSub ? (
                        <div className="mt-2 flex flex-col gap-0.5">
                          <div className={`flex items-center gap-1.5 text-xs font-semibold ${
                            unseenDecisionSub.status === 'APPROVED' ? 'text-emerald-400' : 'text-rose-400'
                          }`}>
                            {unseenDecisionSub.status === 'APPROVED' ? (
                              <CheckCircle size={14} className="shrink-0" />
                            ) : (
                              <XCircle size={14} className="shrink-0" />
                            )}
                            <span className="truncate">
                              {unseenDecisionSub.status === 'APPROVED'
                                ? `Трек «${unseenDecisionSub.trackTitle}» принят в плейлист!`
                                : `Трек «${unseenDecisionSub.trackTitle}» отклонён модерацией`}
                            </span>
                          </div>
                          {unseenDecisionSub.status === 'REJECTED' && unseenDecisionSub.rejectionReason && (
                            <span className="text-[11px] text-rose-300/80 truncate pl-5">
                              Причина: {unseenDecisionSub.rejectionReason}
                            </span>
                          )}
                        </div>
                      ) : null}
                    </div>

                    {!isPendingLocked && (
                      <ChevronRight
                        size={18}
                        className="text-secondary group-hover:text-white group-hover:translate-x-0.5 transition shrink-0"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Search artist releases/tracks */}
              {artistReleaseGroups.length > 0 && (
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Поиск по вашим трекам и релизам..."
                  className="w-full px-4 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-primary"
                />
              )}

              {filteredReleaseGroups.length === 0 ? (
                <div className="py-12 px-4 text-center flex flex-col items-center gap-3">
                  <div className="w-12 h-12 rounded-full bg-white/[0.06] flex items-center justify-center text-secondary">
                    <Music2 size={24} />
                  </div>
                  <div className="text-sm font-semibold text-white">
                    {artistReleaseGroups.length === 0
                      ? 'У вас пока нет выпущенных релизов'
                      : 'Ничего не найдено'}
                  </div>
                  <p className="text-xs text-secondary max-w-sm">
                    {artistReleaseGroups.length === 0
                      ? 'После публикации первого релиза на Huevify вы сможете подавать треки в редакционные плейлисты.'
                      : 'Попробуйте изменить поисковый запрос.'}
                  </p>
                </div>
              ) : (
                filteredReleaseGroups.map(({ album, cover, tracks: releaseTracks }) => {
                  const releaseKeys = getAlbumReleaseKeys(album);
                  const releaseCheck = checkReleaseBlockedInPlaylist(
                    activePlaylist,
                    releaseKeys,
                    tracks,
                    albums,
                    releaseRequests,
                    editorialSubmissions
                  );

                  return (
                    <div
                      key={album.id}
                      className={`rounded-2xl border overflow-hidden ${
                        releaseCheck.blocked
                          ? 'bg-white/[0.02] border-white/10 opacity-65'
                          : 'bg-white/[0.04] border-white/10'
                      }`}
                    >
                      <div className="flex items-center gap-3 p-3.5 border-b border-white/10">
                        <SmartImage
                          src={cover}
                          thumbSrc={album.coverThumbs?.[0]}
                          useThumb={true}
                          alt={album.title}
                          className="w-11 h-11 rounded-lg object-cover shrink-0 bg-zinc-900"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="font-bold text-sm text-white truncate">{album.title}</div>
                          <div className="text-xs text-secondary truncate">
                            {album.type || 'Release'}{album.year ? ` · ${album.year}` : ''}
                          </div>
                        </div>
                      </div>

                      {releaseCheck.blocked && (
                        <div className="px-3.5 py-2 bg-amber-500/10 border-b border-amber-500/20 flex items-center gap-2 text-xs text-amber-300">
                          <AlertCircle size={14} className="shrink-0" />
                          <span>
                            {releaseCheck.reason === 'IN_PLAYLIST'
                              ? `Трек «${releaseCheck.trackTitle || 'из этого релиза'}» уже находится в плейлисте. Подать другой трек из этого релиза можно после его вылета из плейлиста.`
                              : `Трек из этого релиза уже отправлен на модерацию в этот плейлист.`}
                          </span>
                        </div>
                      )}

                      <div className="divide-y divide-white/[0.06]">
                        {releaseTracks.map(tr => {
                          const isSelected =
                            selectedTrackInfo?.track.id === tr.id &&
                            selectedTrackInfo?.releaseId === album.id;
                          const isTrackPlayingNow = currentTrack?.id === tr.id && isPlaying;
                          const isAlreadyInPlaylist = activePlaylist.trackIds.includes(tr.id);

                          return (
                            <div
                              key={tr.id}
                              onClick={() => {
                                if (releaseCheck.blocked || isAlreadyInPlaylist) return;
                                setSelectedTrackInfo({
                                  releaseId: album.id,
                                  releaseTitle: album.title,
                                  track: tr,
                                });
                              }}
                              className={`flex items-center gap-3 px-3.5 py-2.5 min-h-[52px] transition ${
                                releaseCheck.blocked || isAlreadyInPlaylist
                                  ? 'cursor-not-allowed'
                                  : isSelected
                                    ? 'bg-primary/15 cursor-pointer'
                                    : 'hover:bg-white/[0.05] cursor-pointer'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (currentTrack?.id === tr.id) {
                                    togglePlay();
                                  } else {
                                    playTrack(tr, releaseTracks);
                                  }
                                }}
                                className="w-9 h-9 rounded-full bg-white/[0.07] hover:bg-white/15 flex items-center justify-center text-white shrink-0 transition"
                                title="Предпрослушивание"
                              >
                                {isTrackPlayingNow ? (
                                  <Pause size={14} fill="white" />
                                ) : (
                                  <Play size={14} fill="white" className="ml-0.5" />
                                )}
                              </button>

                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className={`font-semibold text-sm truncate ${
                                    isSelected ? 'text-primary' : 'text-white'
                                  }`}>
                                    {tr.title}
                                  </span>
                                  {tr.explicit && <ExplicitBadge />}
                                </div>
                                <div className="text-xs text-secondary truncate tabular-nums">
                                  {tr.artist}
                                  {tr.mainArtists && tr.mainArtists.length > 0 ? `, ${tr.mainArtists.join(', ')}` : ''}
                                  {' · '}
                                  {formatDuration(tr.duration)}
                                </div>
                              </div>

                              <div className="shrink-0">
                                {isSelected ? (
                                  <span className="w-6 h-6 rounded-full bg-primary text-black flex items-center justify-center">
                                    <Check size={14} strokeWidth={3} />
                                  </span>
                                ) : (
                                  <span className={`w-6 h-6 rounded-full border block ${
                                    releaseCheck.blocked || isAlreadyInPlaylist
                                      ? 'border-white/10'
                                      : 'border-white/25'
                                  }`} />
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Sticky Footer CTA when picking a track */}
        {activePlaylist && (
          <div className="p-4 sm:px-6 border-t border-white/10 bg-zinc-950/95 flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0 flex-1">
              {selectedTrackInfo ? (
                <>
                  <div className="text-xs text-secondary truncate">Выбранный трек</div>
                  <div className="text-sm font-bold text-white truncate">
                    {selectedTrackInfo.track.title}
                  </div>
                </>
              ) : (
                <div className="text-xs text-secondary">
                  Выберите доступный трек для отправки в редакцию
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={!selectedTrackInfo || isSubmitting}
              onClick={handleSubmit}
              className={`px-5 py-2.5 rounded-full font-bold text-sm flex items-center gap-2 transition whitespace-nowrap shrink-0 ${
                selectedTrackInfo && !isSubmitting
                  ? 'bg-primary text-black hover:scale-[1.02] active:scale-[0.98]'
                  : 'bg-white/10 text-zinc-500 cursor-not-allowed'
              }`}
            >
              {isSubmitting && <Loader2 size={16} className="animate-spin" />}
              <span>Отправить</span>
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
