import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useStore } from '../context/StoreContext.tsx';
import { Home, Search, Library, Heart, ListMusic, Plus, User as UserIcon, Disc, Sparkles } from './Icons.tsx';
import { ViewState } from '../types.ts';
import { SmartImage } from './SmartImage.tsx';
import { WrappedPlaylistCover } from './wrapped/WrappedPlaylistCover.tsx';

const SIDEBAR_STORAGE_KEY = 'huevify_sidebar_width';
const COMPACT_WIDTH = 72;
const COLLAPSE_THRESHOLD = 148;
const MIN_EXPANDED_WIDTH = 216;
const DEFAULT_WIDTH = 288;
const MAX_WIDTH_CAP = 460;

const EASE_CLASS = 'ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none';

const getMaxSidebarWidth = () => {
  if (typeof window === 'undefined') return MAX_WIDTH_CAP;
  return Math.max(MIN_EXPANDED_WIDTH, Math.min(MAX_WIDTH_CAP, Math.floor(window.innerWidth * 0.42)));
};

const clampSidebarWidth = (raw: number): number => {
  const maxWidth = getMaxSidebarWidth();
  if (raw <= COLLAPSE_THRESHOLD) return COMPACT_WIDTH;
  return Math.round(Math.max(MIN_EXPANDED_WIDTH, Math.min(maxWidth, raw)));
};

const loadInitialSidebarWidth = (): number => {
  if (typeof window === 'undefined') return DEFAULT_WIDTH;
  try {
    const saved = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
    if (saved) {
      const parsed = Number(saved);
      if (Number.isFinite(parsed) && parsed > 0) {
        return clampSidebarWidth(parsed);
      }
    }
  } catch {
    // ignore storage errors
  }
  return clampSidebarWidth(window.innerWidth >= 1024 ? 304 : DEFAULT_WIDTH);
};

export const Sidebar = () => {
  const { 
    setView, playlists, view, setCreatePlaylistOpen, setPlaylistIdToEdit, 
    tracks, currentUser, setProfileModalOpen, likedPlaylistId, t, appSettings,
    albums, isAlbumLiked, getAlbumCover, followedArtists, goToArtist, getTrackCover, getArtistAvatar,
    openWrapped2026
  } = useStore();

  const [filter, setFilter] = useState<'ALL' | 'PLAYLISTS' | 'ALBUMS' | 'ARTISTS'>('ALL');
  const [sidebarWidth, setSidebarWidth] = useState<number>(loadInitialSidebarWidth);
  const [isResizing, setIsResizing] = useState(false);
  const [isSnapping, setIsSnapping] = useState(false);

  const sidebarRef = useRef<HTMLDivElement | null>(null);
  const lastExpandedWidthRef = useRef<number>(
    sidebarWidth === COMPACT_WIDTH ? DEFAULT_WIDTH : sidebarWidth
  );
  const lastWidthRef = useRef<number>(sidebarWidth);
  const snapTimerRef = useRef<number | null>(null);

  const isCompact = sidebarWidth <= 96;
  const isWide = sidebarWidth >= 348;
  const isEn = appSettings?.language === 'English';
  const isLiquidGlass = appSettings?.liquidGlassNav !== false;

  const triggerSnapTransition = useCallback(() => {
    if (snapTimerRef.current !== null) {
      window.clearTimeout(snapTimerRef.current);
    }
    setIsSnapping(true);
    snapTimerRef.current = window.setTimeout(() => {
      setIsSnapping(false);
      snapTimerRef.current = null;
    }, 340);
  }, []);

  useEffect(() => {
    return () => {
      if (snapTimerRef.current !== null) {
        window.clearTimeout(snapTimerRef.current);
      }
    };
  }, []);

  // Persist width to localStorage
  useEffect(() => {
    lastWidthRef.current = sidebarWidth;
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(sidebarWidth));
    } catch {
      // ignore storage errors
    }
    if (sidebarWidth > COLLAPSE_THRESHOLD) {
      lastExpandedWidthRef.current = sidebarWidth;
    }
  }, [sidebarWidth]);

  // Keep width responsive when browser window shrinks/expands
  useEffect(() => {
    const handleWindowResize = () => {
      setSidebarWidth(prev => (prev === COMPACT_WIDTH ? COMPACT_WIDTH : clampSidebarWidth(prev)));
    };
    window.addEventListener('resize', handleWindowResize);
    return () => window.removeEventListener('resize', handleWindowResize);
  }, []);

  // Drag-to-resize handlers (pointer events for mouse, trackpad, touch laptops)
  const handleResizePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();

    const startLeft = sidebarRef.current?.getBoundingClientRect().left ?? 0;
    setIsResizing(true);

    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onPointerMove = (moveEvent: PointerEvent) => {
      const nextWidth = clampSidebarWidth(moveEvent.clientX - startLeft);
      const prevWidth = lastWidthRef.current;
      const crossedCompact = (prevWidth === COMPACT_WIDTH) !== (nextWidth === COMPACT_WIDTH);
      if (crossedCompact) {
        // Animate smoothly whenever snapping between compact rail and expanded sidebar
        triggerSnapTransition();
      }
      if (nextWidth !== prevWidth) {
        lastWidthRef.current = nextWidth;
        setSidebarWidth(nextWidth);
      }
    };

    const onPointerUp = () => {
      setIsResizing(false);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevUserSelect;
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  }, [triggerSnapTransition]);

  const handleResizeDoubleClick = useCallback(() => {
    triggerSnapTransition();
    setSidebarWidth(prev => {
      if (prev === COMPACT_WIDTH) {
        return clampSidebarWidth(lastExpandedWidthRef.current || DEFAULT_WIDTH);
      }
      return clampSidebarWidth(DEFAULT_WIDTH);
    });
  }, [triggerSnapTransition]);

  const handleResizeKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      triggerSnapTransition();
      setSidebarWidth(prev => {
        if (prev <= MIN_EXPANDED_WIDTH) return COMPACT_WIDTH;
        return clampSidebarWidth(prev - 24);
      });
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      triggerSnapTransition();
      setSidebarWidth(prev => {
        if (prev === COMPACT_WIDTH) return clampSidebarWidth(MIN_EXPANDED_WIDTH);
        return clampSidebarWidth(prev + 24);
      });
    } else if (e.key === 'Home') {
      e.preventDefault();
      triggerSnapTransition();
      setSidebarWidth(COMPACT_WIDTH);
    } else if (e.key === 'End') {
      e.preventDefault();
      triggerSnapTransition();
      setSidebarWidth(getMaxSidebarWidth());
    }
  }, [triggerSnapTransition]);

  const isTabActive = (tab: 'HOME' | 'SEARCH' | 'LIBRARY') => {
    if (tab === 'HOME') return view.type === 'HOME';
    if (tab === 'SEARCH') return view.type === 'SEARCH';
    if (tab === 'LIBRARY') {
      return view.type === 'LIBRARY' || 
             view.type === 'PLAYLIST' || 
             view.type === 'ALBUM' || 
             view.type === 'ARTIST' || 
             view.type === 'ARTIST_DISCOGRAPHY' || 
             view.type === 'CHARTS' ||
             view.type === 'WEEKLY_CHARTS' ||
             view.type === 'GENRE';
    }
    return false;
  };

  const isActive = (type: ViewState['type'], id?: string) => {
    if (view.type !== type) return false;
    if (id && view.type === 'PLAYLIST' && (view as any).id !== id) return false;
    return true;
  };

  const isAlbumActive = (albumId: string) => {
    return view.type === 'ALBUM' && (view as any).id === albumId;
  };

  const isArtistActive = (artistName: string) => {
    return (view.type === 'ARTIST' || view.type === 'ARTIST_DISCOGRAPHY') && (view as any).artist === artistName;
  };

  // Smoothly animated label helper (keeps DOM mounted so fade + slide never pops)
  const labelTransitionClass = (gapClass: string) =>
    `overflow-hidden whitespace-nowrap truncate transition-all duration-300 ${EASE_CLASS} ${
      isCompact
        ? 'opacity-0 max-w-0 -translate-x-1.5 ml-0 pointer-events-none'
        : `opacity-100 max-w-[320px] translate-x-0 ${gapClass}`
    }`;

  const navClass = (active: boolean) => 
    isLiquidGlass
      ? `relative flex items-center overflow-hidden ${isCompact ? 'px-[18px] py-2.5 mx-2' : 'px-3 py-2 mx-1.5'} rounded-xl cursor-pointer transition-all duration-300 ${EASE_CLASS} font-medium text-xs select-none ${
          active 
            ? 'text-white bg-white/[0.13] backdrop-blur-xl border border-white/20 shadow-[0_4px_14px_rgba(0,0,0,0.25),inset_0_1px_0_rgba(255,255,255,0.35)]' 
            : 'text-secondary hover:text-white hover:bg-white/[0.06] border border-transparent'
        }`
      : `flex items-center overflow-hidden ${isCompact ? 'px-[18px] py-2 mx-2' : 'px-3 py-1.5 mx-1.5'} rounded-lg cursor-pointer transition-all duration-300 ${EASE_CLASS} font-semibold text-xs ${active ? 'text-white bg-white/10' : 'text-secondary hover:text-white hover:bg-white/5'}`;

  const handleCreate = () => {
    setPlaylistIdToEdit(null); 
    setCreatePlaylistOpen(true);
  };

  const visiblePlaylists = playlists
    .filter(pl => {
      if (pl.id.startsWith('liked') || pl.id === 'liked') return false;
      return pl.isSystem ||
             (currentUser && pl.ownerId === currentUser.id) ||
             (currentUser && pl.savedBy?.includes(currentUser.id));
    })
    .sort((left, right) => {
      const ownerOrder = Number(left.ownerId !== currentUser?.id) - Number(right.ownerId !== currentUser?.id);
      return ownerOrder || left.name.localeCompare(right.name) || left.id.localeCompare(right.id);
    });

  const likedAlbums = albums.filter(a => isAlbumLiked(a.id));

  const followedArtistList = followedArtists.map(artistName => {
    const image = getArtistAvatar(artistName);
    return {
      name: artistName,
      image
    };
  });

  const showPlaylists = filter === 'ALL' || filter === 'PLAYLISTS';
  const showAlbums = filter === 'ALL' || filter === 'ALBUMS';
  const showArtists = filter === 'ALL' || filter === 'ARTISTS';

  const hasAnyItems = (showPlaylists && visiblePlaylists.length > 0) || 
                      (showAlbums && likedAlbums.length > 0) || 
                      (showArtists && followedArtistList.length > 0);

  const mediaCoverSizeClass = isCompact
    ? 'w-10 h-10'
    : isWide
      ? 'w-10 h-10'
      : 'w-8 h-8';
  const mediaTitleClass = isWide ? 'text-[13px]' : 'text-xs';

  const rowContainerClass = (active: boolean) =>
    `flex items-center overflow-hidden ${isCompact ? 'px-2.5 py-1.5' : 'px-1.5 py-1.5'} rounded-md cursor-pointer group transition-all duration-300 ${EASE_CLASS} hover:bg-white/5 ${active ? 'bg-white/10' : ''}`;

  const shortcutRowClass = (extra: string = '') =>
    `flex items-center overflow-hidden ${isCompact ? 'px-2.5 py-1.5' : 'px-1 py-1'} rounded-md cursor-pointer group transition-all duration-300 ${EASE_CLASS} hover:bg-white/5 ${extra}`;

  const shortcutIconBoxClass = `${isCompact ? 'w-9 h-9' : 'w-7 h-7'} flex items-center justify-center rounded shrink-0 transition-all duration-300 ${EASE_CLASS}`;

  const widthTransitionClass = isResizing && !isSnapping
    ? 'transition-none'
    : `transition-[width,border-color] duration-300 ${EASE_CLASS}`;

  return (
    <div
      ref={sidebarRef}
      style={{ width: `${sidebarWidth}px` }}
      className={`relative bg-black h-full flex-col pt-2.5 hidden md:flex shrink-0 border-r select-none will-change-[width] ${widthTransitionClass} ${
        isResizing ? 'border-primary/40' : 'border-white/5'
      }`}
    >
      {/* Brand Header */}
      <div className={`${isCompact ? 'px-[24px]' : 'px-3.5'} mb-1.5 flex items-center overflow-hidden transition-all duration-300 ${EASE_CLASS}`}>
        <h1
          onClick={() => setView({ type: 'HOME' })}
          title="Huevify"
          className="text-lg font-bold text-white tracking-tight flex items-center cursor-pointer min-w-0"
        >
          <div className="w-6 h-6 rounded-full bg-huevify overflow-hidden flex items-center justify-center shrink-0 shadow-sm border border-white/10 transition-transform duration-300 ease-out group-hover:scale-105">
             <img 
               src="https://i.postimg.cc/Xv7wBHsW/IMG-20261011-153258-509.jpg" 
               alt="Huevify" 
               className="w-full h-full object-cover"
               onError={(e) => {
                 (e.currentTarget as HTMLElement).style.display = 'none';
               }}
             />
          </div>
          <span className={labelTransitionClass('ml-2')}>Huevify</span>
        </h1>
      </div>

      {/* User Profile Desktop */}
      {currentUser && (
        <div 
            onClick={() => setProfileModalOpen(true)}
            title={isCompact ? currentUser.displayName : undefined}
            className={`mx-1.5 mb-1 ${isCompact ? 'px-[14px] py-1.5' : 'p-1'} rounded-md hover:bg-white/5 cursor-pointer flex items-center overflow-hidden transition-all duration-300 ${EASE_CLASS} group`}
        >
            <div className={`${isCompact ? 'w-8 h-8' : 'w-6 h-6'} rounded-full bg-zinc-700 overflow-hidden flex items-center justify-center shrink-0 border border-transparent group-hover:border-white transition-all duration-300 ${EASE_CLASS}`}>
                {currentUser.avatar ? (
                    <SmartImage src={currentUser.avatar} thumbSrc={currentUser.avatarThumb} useThumb={true} className="w-full h-full object-cover" alt="Avatar" />
                ) : (
                    <UserIcon size={isCompact ? 14 : 12} className="text-secondary" />
                )}
            </div>
            <div className={`flex flex-col min-w-0 ${labelTransitionClass('ml-2')}`}>
                <span className="text-xs font-bold truncate text-white leading-tight">{currentUser.displayName}</span>
                <span className="text-[9px] font-bold text-secondary uppercase leading-tight mt-0.5 truncate">{t('viewProfile')}</span>
            </div>
        </div>
      )}

      {/* Primary Navigation */}
      <div className="flex flex-col gap-0.5 overflow-x-hidden">
        <div onClick={() => setView({ type: 'HOME' })} title={isCompact ? t('home') : undefined} className={navClass(isTabActive('HOME'))}>
          <Home size={16} className={`shrink-0 transition-transform duration-300 ${EASE_CLASS} ${isCompact ? 'scale-110' : 'scale-100'}`} />
          <span className={labelTransitionClass('ml-3')}>{t('home')}</span>
        </div>
        <div onClick={() => setView({ type: 'SEARCH' })} title={isCompact ? t('search') : undefined} className={navClass(isTabActive('SEARCH'))}>
          <Search size={16} className={`shrink-0 transition-transform duration-300 ${EASE_CLASS} ${isCompact ? 'scale-110' : 'scale-100'}`} />
          <span className={labelTransitionClass('ml-3')}>{t('search')}</span>
        </div>
        <div onClick={() => setView({ type: 'LIBRARY' })} title={isCompact ? t('library') : undefined} className={navClass(isTabActive('LIBRARY'))}>
          <Library size={16} className={`shrink-0 transition-transform duration-300 ${EASE_CLASS} ${isCompact ? 'scale-110' : 'scale-100'}`} />
          <span className={labelTransitionClass('ml-3')}>{t('library')}</span>
        </div>
      </div>

      <div className="my-1.5 border-t border-white/10 mx-2.5" />

      {/* Action shortcuts */}
      <div className="flex flex-col gap-0.5 px-1.5 overflow-x-hidden">
        <div 
            onClick={handleCreate}
            title={isCompact ? t('createPlaylist') : undefined}
            className={shortcutRowClass('text-secondary hover:text-white')}
        >
            <div className={`${shortcutIconBoxClass} bg-surface-highlight group-hover:bg-white`}>
               <Plus size={14} className={`text-secondary group-hover:text-black transition-transform duration-300 ${EASE_CLASS} ${isCompact ? 'scale-110' : 'scale-100'}`} />
            </div>
            <span className={`font-semibold text-xs ${labelTransitionClass('ml-2')}`}>{t('createPlaylist')}</span>
        </div>

        <div 
            onClick={() => setView({ type: 'PLAYLIST', id: likedPlaylistId })}
            title={isCompact ? t('likedSongs') : undefined}
            className={shortcutRowClass(isActive('PLAYLIST', likedPlaylistId) ? 'text-white bg-white/10' : 'text-secondary hover:text-white')}
        >
          <div className={`${shortcutIconBoxClass} bg-gradient-to-br from-indigo-700 to-blue-300 shadow-sm`}>
            <Heart size={14} fill="white" className={`text-white transition-transform duration-300 ${EASE_CLASS} ${isCompact ? 'scale-110' : 'scale-100'}`} />
          </div>
          <span className={`font-semibold text-xs ${labelTransitionClass('ml-2')}`}>{t('likedSongs')}</span>
        </div>

        <div 
            onClick={openWrapped2026}
            title={isCompact ? 'Wrapped 2026' : undefined}
            className={shortcutRowClass(view.type === 'WRAPPED_2026' ? 'text-[#D9FF00] bg-white/10' : 'text-secondary hover:text-white')}
        >
          <div className={`${shortcutIconBoxClass} bg-gradient-to-br from-[#D9FF00] to-[#2563EB] shadow-sm`}>
            <Sparkles size={14} className={`text-[#070709] transition-transform duration-300 ${EASE_CLASS} ${isCompact ? 'scale-110' : 'scale-100'}`} />
          </div>
          <span className={`font-semibold text-xs ${labelTransitionClass('ml-2')}`}>Wrapped 2026</span>
        </div>
      </div>

      <div className="my-1.5 border-t border-white/10 mx-2.5" />

      {/* Filter Category Chips (wrap cleanly on narrower widths; smoothly collapse vertically in compact mode) */}
      <div
        aria-hidden={isCompact}
        className={`flex flex-wrap items-center gap-1.5 px-2 overflow-hidden shrink-0 transition-all duration-300 ${EASE_CLASS} ${
          isCompact
            ? 'max-h-0 opacity-0 mb-0 -translate-y-1 pointer-events-none'
            : 'max-h-20 opacity-100 mb-2 translate-y-0'
        }`}
      >
        <button 
          tabIndex={isCompact ? -1 : 0}
          onClick={() => setFilter('ALL')} 
          className={`px-2.5 py-0.5 rounded-full text-[10px] leading-4 whitespace-nowrap transition-colors shrink-0 ${filter === 'ALL' ? 'bg-white text-black font-bold' : 'bg-white/10 text-secondary hover:text-white hover:bg-white/15 font-medium'}`}
        >
          {appSettings?.language === 'English' ? 'All' : 'Все'}
        </button>
        <button 
          tabIndex={isCompact ? -1 : 0}
          onClick={() => setFilter('PLAYLISTS')} 
          className={`px-2.5 py-0.5 rounded-full text-[10px] leading-4 whitespace-nowrap transition-colors shrink-0 ${filter === 'PLAYLISTS' ? 'bg-white text-black font-bold' : 'bg-white/10 text-secondary hover:text-white hover:bg-white/15 font-medium'}`}
        >
          {t('playlists')} {visiblePlaylists.length > 0 ? `(${visiblePlaylists.length})` : ''}
        </button>
        <button 
          tabIndex={isCompact ? -1 : 0}
          onClick={() => setFilter('ALBUMS')} 
          className={`px-2.5 py-0.5 rounded-full text-[10px] leading-4 whitespace-nowrap transition-colors shrink-0 ${filter === 'ALBUMS' ? 'bg-white text-black font-bold' : 'bg-white/10 text-secondary hover:text-white hover:bg-white/15 font-medium'}`}
        >
          {t('albums')} {likedAlbums.length > 0 ? `(${likedAlbums.length})` : ''}
        </button>
        <button 
          tabIndex={isCompact ? -1 : 0}
          onClick={() => setFilter('ARTISTS')} 
          className={`px-2.5 py-0.5 rounded-full text-[10px] leading-4 whitespace-nowrap transition-colors shrink-0 ${filter === 'ARTISTS' ? 'bg-white text-black font-bold' : 'bg-white/10 text-secondary hover:text-white hover:bg-white/15 font-medium'}`}
        >
          {t('artists')} {followedArtistList.length > 0 ? `(${followedArtistList.length})` : ''}
        </button>
      </div>

      {/* Media Items List (Playlists, Albums, Artists) */}
      <div className="px-1.5 flex-1 overflow-y-auto overflow-x-hidden min-h-0 custom-scrollbar pb-3 no-scrollbar">
        <ul className="flex flex-col gap-0.5">
          {/* Playlists */}
          {(isCompact || showPlaylists) && visiblePlaylists.map(pl => {
              let cover = pl.customCover;
              if (!cover && pl.tracks.length > 0) {
                  const firstTrack = tracks.find(t => t.id === pl.tracks[0]);
                  if (firstTrack) {
                    cover = getTrackCover(firstTrack);
                  }
              }

              const isWrappedPl = pl.id.startsWith('wrapped_2026_');
              return (
                <li 
                    key={`pl-${pl.id}`} 
                    onClick={() => setView({ type: 'PLAYLIST', id: pl.id })}
                    title={isCompact ? pl.name : undefined}
                    className={rowContainerClass(isActive('PLAYLIST', pl.id))}
                >
                    <div className={`${mediaCoverSizeClass} bg-surface-highlight rounded overflow-hidden shrink-0 flex items-center justify-center relative transition-all duration-300 ${EASE_CLASS}`}>
                        {isWrappedPl ? (
                            <WrappedPlaylistCover size="sm" topCoverUrl={cover} className="w-full h-full" />
                        ) : cover ? (
                            <SmartImage src={cover} useThumb={true} alt={pl.name} className="w-full h-full object-cover" />
                        ) : (
                            <ListMusic size={14} className="text-secondary" />
                        )}
                        {pl.ownerId !== currentUser?.id && (
                            <div className="absolute top-0 right-0 w-2 h-2 bg-primary rounded-full border border-black"></div>
                        )}
                    </div>
                    <div className={`flex flex-col min-w-0 flex-1 ${labelTransitionClass('ml-2.5')}`}>
                        <span className={`truncate ${mediaTitleClass} font-medium leading-tight transition-all duration-300 ${EASE_CLASS} ${isActive('PLAYLIST', pl.id) ? 'text-primary font-semibold' : 'text-secondary group-hover:text-white'}`}>
                            {pl.name}
                        </span>
                        <span className="text-[10px] text-secondary/80 truncate leading-tight mt-0.5">
                          {t('playlist')} • {pl.ownerId === currentUser?.id ? t('you', isEn ? 'You' : 'Вы') : (pl.creatorName || t('systemPlaylist', isEn ? 'Mix' : 'Подборка'))}
                        </span>
                    </div>
                </li>
              );
          })}

          {/* Albums */}
          {(isCompact || showAlbums) && likedAlbums.map(album => {
              const albumCover = getAlbumCover(album.id) || album.covers?.[0];
              const active = isAlbumActive(album.id);

              return (
                <li 
                    key={`album-${album.id}`} 
                    onClick={() => setView({ type: 'ALBUM', id: album.id })}
                    title={isCompact ? `${album.title} • ${album.artist}` : undefined}
                    className={rowContainerClass(active)}
                >
                    <div className={`${mediaCoverSizeClass} bg-surface-highlight rounded overflow-hidden shrink-0 flex items-center justify-center relative transition-all duration-300 ${EASE_CLASS}`}>
                        {albumCover ? (
                            <SmartImage src={albumCover} thumbSrc={album.coverThumbs?.[0]} useThumb={true} alt={album.title} className="w-full h-full object-cover" />
                        ) : (
                            <Disc size={14} className="text-secondary" />
                        )}
                    </div>
                    <div className={`flex flex-col min-w-0 flex-1 ${labelTransitionClass('ml-2.5')}`}>
                        <span className={`truncate ${mediaTitleClass} font-medium leading-tight transition-all duration-300 ${EASE_CLASS} ${active ? 'text-primary font-semibold' : 'text-secondary group-hover:text-white'}`}>
                            {album.title}
                        </span>
                        <span className="text-[10px] text-secondary/80 truncate leading-tight mt-0.5">
                          {t('album')} • {album.artist}
                        </span>
                    </div>
                </li>
              );
          })}

          {/* Artists */}
          {(isCompact || showArtists) && followedArtistList.map(artist => {
              const active = isArtistActive(artist.name);

              return (
                <li 
                    key={`artist-${artist.name}`} 
                    onClick={() => goToArtist(artist.name)}
                    title={isCompact ? artist.name : undefined}
                    className={rowContainerClass(active)}
                >
                    <div className={`${mediaCoverSizeClass} bg-surface-highlight rounded-full overflow-hidden shrink-0 flex items-center justify-center relative transition-all duration-300 ${EASE_CLASS}`}>
                        {artist.image ? (
                            <SmartImage src={artist.image} useThumb={true} alt={artist.name} className="w-full h-full object-cover" />
                        ) : (
                            <UserIcon size={14} className="text-secondary" />
                        )}
                    </div>
                    <div className={`flex flex-col min-w-0 flex-1 ${labelTransitionClass('ml-2.5')}`}>
                        <span className={`truncate ${mediaTitleClass} font-medium leading-tight transition-all duration-300 ${EASE_CLASS} ${active ? 'text-primary font-semibold' : 'text-secondary group-hover:text-white'}`}>
                            {artist.name}
                        </span>
                        <span className="text-[10px] text-secondary/80 truncate leading-tight mt-0.5">
                          {t('artist')}
                        </span>
                    </div>
                </li>
              );
          })}

          {!hasAnyItems && (
            <div className={`p-3 text-center text-xs text-secondary/60 font-medium overflow-hidden transition-all duration-300 ${EASE_CLASS} ${
              isCompact ? 'opacity-0 max-h-0 p-0 pointer-events-none' : 'opacity-100 max-h-16'
            }`}>
              {t('noReleases', isEn ? 'Your library is empty' : 'Медиатека пуста')}
            </div>
          )}
        </ul>
      </div>

      {/* Drag-to-resize handle with animated glow & center pill */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={isEn ? 'Resize sidebar' : 'Изменить ширину бокового меню'}
        aria-valuemin={COMPACT_WIDTH}
        aria-valuemax={getMaxSidebarWidth()}
        aria-valuenow={sidebarWidth}
        tabIndex={0}
        onPointerDown={handleResizePointerDown}
        onDoubleClick={handleResizeDoubleClick}
        onKeyDown={handleResizeKeyDown}
        title={isEn ? 'Drag to resize (double-click to reset)' : 'Потяните, чтобы изменить ширину (двойной клик — сброс)'}
        className="group absolute top-0 bottom-0 -right-1.5 w-3 z-30 cursor-col-resize touch-none flex items-center justify-center focus:outline-none"
      >
        <div
          className={`w-[2px] h-full origin-center transition-all duration-200 ${EASE_CLASS} ${
            isResizing
              ? 'bg-primary opacity-100 scale-y-100 shadow-[0_0_12px_rgba(29,185,84,0.8)]'
              : 'bg-white/30 opacity-0 scale-y-75 group-hover:opacity-100 group-hover:scale-y-100 group-focus-visible:bg-primary group-focus-visible:opacity-100 group-focus-visible:scale-y-100'
          }`}
        />
        <div
          className={`pointer-events-none absolute top-1/2 -translate-y-1/2 w-1 rounded-full transition-all duration-200 ${EASE_CLASS} ${
            isResizing
              ? 'h-14 bg-primary opacity-100 shadow-[0_0_10px_rgba(29,185,84,0.9)]'
              : 'h-9 bg-white/70 opacity-0 scale-y-50 group-hover:opacity-100 group-hover:scale-y-100 group-focus-visible:bg-primary group-focus-visible:opacity-100 group-focus-visible:scale-y-100'
          }`}
        />
      </div>
    </div>
  );
};
