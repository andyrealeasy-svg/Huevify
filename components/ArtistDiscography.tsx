import React, { useState, useMemo } from 'react';
import { useStore } from '../context/StoreContext.tsx';
import { ArrowLeft, Play, ChevronRight, Music2 } from './Icons.tsx';
import { Album, Track } from '../types.ts';
import { SmartImage } from './SmartImage.tsx';
import { useInfinitePagination } from '../hooks/useInfinitePagination.ts';

interface ArtistDiscographyProps {
  artistName: string;
}

type TabType = 'all' | 'albums' | 'singles' | 'appears_on';

export const ArtistDiscography: React.FC<ArtistDiscographyProps> = ({ artistName }) => {
  const { 
    albums, 
    tracks, 
    getAlbumCover, 
    setView, 
    goBack, 
    playTrack, 
    t, 
    artistAccounts,
    appSettings
  } = useStore();

  const isLiquidGlass = appSettings?.liquidGlassNav !== false;
  const isEn = appSettings?.language === 'English';

  const [activeTab, setActiveTab] = useState<TabType>('all');

  const getAlbumReleaseTime = (album: Album): number => {
    if (album.releaseDate) {
      const t = new Date(album.releaseDate).getTime();
      if (!isNaN(t)) return t;
    }
    if (album.year) {
      return new Date(`${album.year}-01-01`).getTime();
    }
    return 0;
  };

  // Собственные релизы артиста
  const ownAlbums = useMemo(() => {
    return albums.filter(a => a.artist === artistName || a.mainArtists?.includes(artistName));
  }, [albums, artistName]);

  // Сортировка собственных релизов по дате (новые -> старые)
  const sortedOwnAlbums = useMemo(() => {
    return [...ownAlbums].sort((a, b) => {
      const diff = getAlbumReleaseTime(b) - getAlbumReleaseTime(a);
      if (diff !== 0) return diff;
      return (b.year || 0) - (a.year || 0);
    });
  }, [ownAlbums]);

  // 1. Последний релиз
  const latestRelease = sortedOwnAlbums[0] || null;

  // 2. Альбомы (включая микстейпы)
  const albumReleases = useMemo(() => {
    return sortedOwnAlbums.filter(a => a.type === 'Album' || a.type === 'Mixtape' || (!a.type && a.trackIds.length > 1));
  }, [sortedOwnAlbums]);

  // 3. Синглы и EP
  const singleReleases = useMemo(() => {
    return sortedOwnAlbums.filter(a => a.type === 'Single' || a.type === 'EP' || (!a.type && a.trackIds.length === 1));
  }, [sortedOwnAlbums]);

  // 4. Участие в релизах (где артист есть на фите)
  const appearsOnData = useMemo(() => {
    const artistLower = artistName.toLowerCase();

    return albums
      .filter(album => {
        // Релиз не должен принадлежать этому артисту как основной
        if (album.artist === artistName || album.mainArtists?.includes(artistName)) {
          return false;
        }

        const albumTracks = (album.trackIds || [])
          .map(tid => tracks.find(t => t.id === tid))
          .filter((t): t is Track => !!t);

        return albumTracks.some(track => {
          if (track.feat) {
            const featLower = track.feat.toLowerCase();
            const parts = featLower.split(/[,&/]/).map(p => p.trim());
            if (parts.includes(artistLower) || featLower.includes(artistLower)) return true;
          }
          if (track.mainArtists && track.mainArtists.some(ma => ma.toLowerCase() === artistLower)) {
            return true;
          }
          if (track.artist?.toLowerCase() === artistLower) {
            return true;
          }
          return false;
        });
      })
      .map(album => {
        return {
          album,
          releaseTime: getAlbumReleaseTime(album)
        };
      })
      .sort((a, b) => b.releaseTime - a.releaseTime);
  }, [albums, tracks, artistName]);

  const artistAccount = artistAccounts.find(a => a.artistName === artistName && a.status === 'APPROVED');

  const paginatedAlbums = useInfinitePagination(albumReleases, 25, `disc_alb:${artistName}:${activeTab}`);
  const paginatedSingles = useInfinitePagination(singleReleases, 25, `disc_sgl:${artistName}:${activeTab}`);
  const paginatedAppearsOn = useInfinitePagination(appearsOnData, 25, `disc_app:${artistName}:${activeTab}`);

  const handlePlayAlbum = (e: React.MouseEvent, album: Album) => {
    e.stopPropagation();
    const albumTracks = (album.trackIds || []).map(tid => tracks.find(t => t.id === tid)).filter((t): t is Track => !!t);
    if (albumTracks.length > 0) {
      playTrack(albumTracks[0], albumTracks, album.id);
    }
  };

  const tabs: { id: TabType; label: string; count: number }[] = [
    { id: 'all', label: isEn ? 'All' : t('allReleases', 'Все'), count: ownAlbums.length + appearsOnData.length },
    { id: 'albums', label: isEn ? 'Albums' : t('albums', 'Альбомы'), count: albumReleases.length },
    { id: 'singles', label: isEn ? 'Singles & EPs' : t('singlesAndEPs', 'Синглы и EP'), count: singleReleases.length },
    { id: 'appears_on', label: isEn ? 'Appears On' : t('appearsOn', 'Участие в релизах'), count: appearsOnData.length },
  ];

  const showAlbumsBlock = (activeTab === 'all' || activeTab === 'albums') && albumReleases.length > 0;
  const showSinglesBlock = (activeTab === 'all' || activeTab === 'singles') && singleReleases.length > 0;
  const showAppearsOnBlock = (activeTab === 'all' || activeTab === 'appears_on') && appearsOnData.length > 0;

  const hasAnyContent = ownAlbums.length > 0 || appearsOnData.length > 0;

  return (
    <div className="h-full overflow-y-auto pb-32 relative w-full page-enter">
      {/* Top Bar / Header */}
      <div className="sticky top-0 z-30 px-4 md:px-8 py-4 border-b border-white/5 flex items-center justify-between gap-4 bg-background">
        <div className="flex items-center gap-4">
          <button 
            onClick={goBack} 
            className={`w-9 h-9 rounded-full flex items-center justify-center text-white transition active:scale-90 ${
              isLiquidGlass
                ? 'max-md:bg-white/[0.16] max-md:backdrop-blur-xl max-md:border max-md:border-white/20 max-md:shadow-[0_4px_12px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.35)] md:bg-black/50 md:hover:bg-black/80'
                : 'bg-black/50 hover:bg-black/80'
            }`}
            title={isEn ? 'Back' : t('returnHome', 'Назад')}
          >
            <ArrowLeft size={20} />
          </button>
          <div>
            <span className="text-xs font-semibold text-secondary uppercase tracking-wider block">
              {artistName}
            </span>
            <h1 className="text-xl md:text-2xl font-bold text-white tracking-tight">
              {isEn ? 'Discography' : t('discography', 'Дискография')}
            </h1>
          </div>
        </div>

        {artistAccount?.avatar && (
          <SmartImage 
            src={artistAccount.avatar} 
            thumbSrc={artistAccount.avatarThumb}
            useThumb={true}
            alt={artistName}
            className="w-10 h-10 rounded-full object-cover border border-white/10 hidden sm:block" 
          />
        )}
      </div>

      <div className="px-4 md:px-8 py-6 max-w-7xl mx-auto">
        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-3 mb-8 scrollbar-none">
          {tabs.map(tab => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-2 rounded-full text-sm font-semibold whitespace-nowrap transition flex items-center gap-2 ${
                  isLiquidGlass
                    ? isActive
                      ? 'max-md:bg-white/95 max-md:text-black max-md:shadow-[0_4px_16px_rgba(255,255,255,0.25),inset_0_1px_0_rgba(255,255,255,0.8)] md:bg-white md:text-black md:shadow-md'
                      : 'max-md:bg-white/[0.08] max-md:backdrop-blur-xl max-md:border max-md:border-white/15 max-md:text-white/90 max-md:shadow-[0_4px_12px_rgba(0,0,0,0.25)] max-md:active:scale-95 md:bg-surface md:hover:bg-surface-highlight md:text-white/90'
                    : isActive
                      ? 'bg-white text-black shadow-md'
                      : 'bg-surface hover:bg-surface-highlight text-white/90'
                }`}
              >
                <span>{tab.label}</span>
                <span className={`text-xs px-1.5 py-0.2 rounded-full ${
                  isActive ? 'bg-black/15 text-black' : 'bg-white/10 text-secondary'
                }`}>
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {!hasAnyContent && (
          <div className="py-20 text-center text-secondary">
            <Music2 size={48} className="mx-auto mb-4 opacity-40" />
            <p className="text-lg font-medium text-white">{isEn ? 'No releases yet' : t('noReleases', 'Релизов пока нет')}</p>
          </div>
        )}

        {/* 1. БЛОК: ПОСЛЕДНИЙ РЕЛИЗ */}
        {activeTab === 'all' && latestRelease && (
          <div className="mb-8">
            <h2 className="text-xl md:text-2xl font-bold text-white mb-3">
              {isEn ? 'Latest release' : t('latestRelease', 'Последний релиз')}
            </h2>
            <div 
              onClick={() => setView({ type: 'ALBUM', id: latestRelease.id })}
              className={`flex items-center justify-between p-2.5 transition group cursor-pointer ${
                isLiquidGlass
                  ? 'max-md:bg-white/[0.06] max-md:backdrop-blur-xl max-md:border max-md:border-white/10 max-md:rounded-2xl max-md:shadow-[0_6px_20px_-4px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.18)] max-md:active:scale-[0.98] md:p-2 md:rounded-lg md:hover:bg-white/5'
                  : 'p-2 rounded-lg hover:bg-white/5'
              }`}
            >
              <div className="flex items-center gap-3.5 overflow-hidden min-w-0">
                <div className="relative w-14 h-14 md:w-16 md:h-16 shrink-0 rounded-xl overflow-hidden shadow-md">
                  <SmartImage 
                    src={getAlbumCover(latestRelease.id)} 
                    thumbSrc={latestRelease.coverThumbs?.[0]}
                    useThumb={true}
                    alt={latestRelease.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" 
                  />
                  {!latestRelease.isUpcoming && (
                    <div 
                      onClick={(e) => handlePlayAlbum(e, latestRelease)}
                      className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition"
                      title="Play"
                    >
                      <Play size={20} fill="white" className="text-white ml-0.5" />
                    </div>
                  )}
                </div>
                <div className="flex flex-col overflow-hidden min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-white truncate text-base group-hover:underline">
                      {latestRelease.title}
                    </span>
                    {latestRelease.isUpcoming && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] md:text-[11px] font-normal text-secondary bg-white/5 border border-white/10 shrink-0">
                        {isEn ? 'Upcoming release' : t('expectedRelease', 'Ожидаемый релиз')}
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-secondary truncate mt-0.5">
                    {latestRelease.year} • {latestRelease.type === 'Mixtape' ? (isEn ? 'Mixtape' : 'Микстейп') : latestRelease.type === 'EP' ? 'EP' : latestRelease.type === 'Single' ? (isEn ? 'Single' : t('single', 'Сингл')) : (isEn ? 'Album' : t('album', 'Альбом'))} • {latestRelease.trackIds.length} {latestRelease.trackIds.length === 1 ? (isEn ? 'track' : t('trackOne', 'трек')) : (isEn ? 'tracks' : t('tracksCount', 'треков'))}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-3 text-secondary group-hover:text-white shrink-0 pl-2">
                <ChevronRight size={18} className="opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 transition" />
              </div>
            </div>
          </div>
        )}

        {/* 2. БЛОК: АЛЬБОМЫ */}
        {showAlbumsBlock && (
          <div className="mb-8">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xl md:text-2xl font-bold text-white flex items-center gap-2">
                <span>{isEn ? 'Albums' : t('albums', 'Альбомы')}</span>
                <span className="text-sm font-normal text-secondary">({albumReleases.length})</span>
              </h2>
            </div>

            <div className="flex flex-col gap-2">
              {paginatedAlbums.visibleItems.map(album => {
                return (
                  <div 
                    key={album.id}
                    onClick={() => setView({ type: 'ALBUM', id: album.id })}
                    className={`flex items-center justify-between p-2.5 transition group cursor-pointer ${
                      isLiquidGlass
                        ? 'max-md:bg-white/[0.06] max-md:backdrop-blur-xl max-md:border max-md:border-white/10 max-md:rounded-2xl max-md:shadow-[0_6px_20px_-4px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.18)] max-md:active:scale-[0.98] md:p-2 md:rounded-lg md:hover:bg-white/5'
                        : 'p-2 rounded-lg hover:bg-white/5'
                    }`}
                  >
                    <div className="flex items-center gap-3.5 overflow-hidden min-w-0">
                      <div className="relative w-14 h-14 md:w-16 md:h-16 shrink-0 rounded-xl overflow-hidden shadow-md">
                        <SmartImage 
                          src={getAlbumCover(album.id)} 
                          thumbSrc={album.coverThumbs?.[0]}
                          useThumb={true}
                          alt={album.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" 
                        />
                        {!album.isUpcoming && (
                          <div 
                            onClick={(e) => handlePlayAlbum(e, album)}
                            className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition"
                            title="Play"
                          >
                            <Play size={20} fill="white" className="text-white ml-0.5" />
                          </div>
                        )}
                      </div>
                      <div className="flex flex-col overflow-hidden min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-white truncate text-base group-hover:underline">
                            {album.title}
                          </span>
                          {album.isUpcoming && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] md:text-[11px] font-normal text-secondary bg-white/5 border border-white/10 shrink-0">
                              {isEn ? 'Upcoming release' : t('expectedRelease', 'Ожидаемый релиз')}
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-secondary truncate mt-0.5">
                          {album.year} • {album.type === 'Mixtape' ? (isEn ? 'Mixtape' : 'Микстейп') : album.type === 'EP' ? 'EP' : album.type === 'Single' ? (isEn ? 'Single' : t('single', 'Сингл')) : (isEn ? 'Album' : t('album', 'Альбом'))} • {album.trackIds.length} {album.trackIds.length === 1 ? (isEn ? 'track' : t('trackOne', 'трек')) : (isEn ? 'tracks' : t('tracksCount', 'треков'))}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 text-secondary group-hover:text-white shrink-0 pl-2">
                      <ChevronRight size={18} className="opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 transition" />
                    </div>
                  </div>
                );
              })}
              {paginatedAlbums.hasMore && (
                <div ref={paginatedAlbums.sentinelRef} className="py-3 text-center text-xs text-secondary">
                  {isEn ? 'Loading albums...' : 'Загрузка альбомов...'}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 3. БЛОК: СИНГЛЫ И EP */}
        {showSinglesBlock && (
          <div className="mb-8">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xl md:text-2xl font-bold text-white flex items-center gap-2">
                <span>{isEn ? 'Singles & EPs' : t('singlesAndEPs', 'Синглы и мини-альбомы')}</span>
                <span className="text-sm font-normal text-secondary">({singleReleases.length})</span>
              </h2>
            </div>

            <div className="flex flex-col gap-2">
              {paginatedSingles.visibleItems.map(single => {
                const releaseType = single.type === 'EP' ? 'EP' : (isEn ? 'Single' : t('single', 'Сингл'));
                return (
                  <div 
                    key={single.id}
                    onClick={() => setView({ type: 'ALBUM', id: single.id })}
                    className={`flex items-center justify-between p-2.5 transition group cursor-pointer ${
                      isLiquidGlass
                        ? 'max-md:bg-white/[0.06] max-md:backdrop-blur-xl max-md:border max-md:border-white/10 max-md:rounded-2xl max-md:shadow-[0_6px_20px_-4px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.18)] max-md:active:scale-[0.98] md:p-2 md:rounded-lg md:hover:bg-white/5'
                        : 'p-2 rounded-lg hover:bg-white/5'
                    }`}
                  >
                    <div className="flex items-center gap-3.5 overflow-hidden min-w-0">
                      <div className="relative w-14 h-14 md:w-16 md:h-16 shrink-0 rounded-xl overflow-hidden shadow-md">
                        <SmartImage 
                          src={getAlbumCover(single.id)} 
                          thumbSrc={single.coverThumbs?.[0]}
                          useThumb={true}
                          alt={single.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" 
                        />
                        {!single.isUpcoming && (
                          <div 
                            onClick={(e) => handlePlayAlbum(e, single)}
                            className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition"
                            title="Play"
                          >
                            <Play size={20} fill="white" className="text-white ml-0.5" />
                          </div>
                        )}
                      </div>
                      <div className="flex flex-col overflow-hidden min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-white truncate text-base group-hover:underline">
                            {single.title}
                          </span>
                          {single.isUpcoming && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] md:text-[11px] font-normal text-secondary bg-white/5 border border-white/10 shrink-0">
                              {isEn ? 'Upcoming release' : t('expectedRelease', 'Ожидаемый релиз')}
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-secondary truncate mt-0.5">
                          {single.year} • {releaseType} • {single.trackIds.length} {single.trackIds.length === 1 ? (isEn ? 'track' : t('trackOne', 'трек')) : (isEn ? 'tracks' : t('tracksCount', 'треков'))}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 text-secondary group-hover:text-white shrink-0 pl-2">
                      <ChevronRight size={18} className="opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 transition" />
                    </div>
                  </div>
                );
              })}
              {paginatedSingles.hasMore && (
                <div ref={paginatedSingles.sentinelRef} className="py-3 text-center text-xs text-secondary">
                  {isEn ? 'Loading singles...' : 'Загрузка синглов...'}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 4. БЛОК: УЧАСТИЕ В РЕЛИЗАХ (где артист есть на фите) */}
        {showAppearsOnBlock && (
          <div className="mb-8">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xl md:text-2xl font-bold text-white flex items-center gap-2">
                <span>{isEn ? 'Appears On' : t('appearsOn', 'Участие в релизах')}</span>
                <span className="text-sm font-normal text-secondary">({appearsOnData.length})</span>
              </h2>
            </div>

            <div className="flex flex-col gap-2">
              {paginatedAppearsOn.visibleItems.map(({ album }) => {
                const releaseType = album.type === 'Mixtape' ? (isEn ? 'Mixtape' : 'Микстейп') : album.type === 'EP' ? 'EP' : album.type === 'Single' ? (isEn ? 'Single' : t('single', 'Сингл')) : (isEn ? 'Album' : t('album', 'Альбом'));
                return (
                  <div 
                    key={album.id}
                    onClick={() => setView({ type: 'ALBUM', id: album.id })}
                    className={`flex items-center justify-between p-2.5 transition group cursor-pointer ${
                      isLiquidGlass
                        ? 'max-md:bg-white/[0.06] max-md:backdrop-blur-xl max-md:border max-md:border-white/10 max-md:rounded-2xl max-md:shadow-[0_6px_20px_-4px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.18)] max-md:active:scale-[0.98] md:p-2 md:rounded-lg md:hover:bg-white/5'
                        : 'p-2 rounded-lg hover:bg-white/5'
                    }`}
                  >
                    <div className="flex items-center gap-3.5 overflow-hidden min-w-0">
                      <div className="relative w-14 h-14 md:w-16 md:h-16 shrink-0 rounded-xl overflow-hidden shadow-md">
                        <SmartImage 
                          src={getAlbumCover(album.id)} 
                          thumbSrc={album.coverThumbs?.[0]}
                          useThumb={true}
                          alt={album.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" 
                        />
                        {!album.isUpcoming && (
                          <div 
                            onClick={(e) => handlePlayAlbum(e, album)}
                            className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition"
                            title="Play"
                          >
                            <Play size={20} fill="white" className="text-white ml-0.5" />
                          </div>
                        )}
                      </div>
                      <div className="flex flex-col overflow-hidden min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-white truncate text-base group-hover:underline">
                            {album.title}
                          </span>
                          {album.isUpcoming && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] md:text-[11px] font-normal text-secondary bg-white/5 border border-white/10 shrink-0">
                              {isEn ? 'Upcoming release' : t('expectedRelease', 'Ожидаемый релиз')}
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-secondary truncate mt-0.5">
                          {album.artist} • {album.year} • {releaseType}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 text-secondary group-hover:text-white shrink-0 pl-2">
                      <ChevronRight size={18} className="opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 transition" />
                    </div>
                  </div>
                );
              })}
              {paginatedAppearsOn.hasMore && (
                <div ref={paginatedAppearsOn.sentinelRef} className="py-3 text-center text-xs text-secondary">
                  {isEn ? 'Loading releases...' : 'Загрузка релизов...'}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Если выбран конкретный пустой таб */}
        {activeTab === 'albums' && albumReleases.length === 0 && (
          <div className="py-16 text-center text-secondary">
            <p className="text-base text-white">{isEn ? 'No albums yet' : t('noReleases', 'Альбомов пока нет')}</p>
          </div>
        )}
        {activeTab === 'singles' && singleReleases.length === 0 && (
          <div className="py-16 text-center text-secondary">
            <p className="text-base text-white">{isEn ? 'No singles yet' : t('noReleases', 'Синглов пока нет')}</p>
          </div>
        )}
        {activeTab === 'appears_on' && appearsOnData.length === 0 && (
          <div className="py-16 text-center text-secondary">
            <p className="text-base text-white">{isEn ? 'No appearances yet' : t('noAppearsOn', 'Участий в релизах пока нет')}</p>
          </div>
        )}
      </div>
    </div>
  );
};
