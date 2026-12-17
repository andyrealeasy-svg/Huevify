import { Album, EditorialPlaylist, EditorialPlaylistSubmission, ReleaseRequest, Track } from '../types';

export const DEFAULT_EDITORIAL_PLAYLISTS: EditorialPlaylist[] = [
  {
    id: 'editorial_todays_top_hits',
    slug: 'todays-top-hits',
    name: "Today's Top Hits",
    description: 'Главные треки прямо сейчас',
    maxTracks: 15,
    trackIds: [],
    accentTheme: 'top_hits',
    displayOrder: 1,
  },
  {
    id: 'editorial_the_fresh',
    slug: 'the-fresh',
    name: 'The Fresh',
    description: 'Новые релизы и свежие имена',
    maxTracks: 10,
    trackIds: [],
    accentTheme: 'fresh',
    displayOrder: 2,
  },
  {
    id: 'editorial_rap_hits',
    slug: 'rap-hits',
    name: 'Rap Hits',
    description: 'Главные рэп и хип-хоп треки',
    maxTracks: 15,
    trackIds: [],
    accentTheme: 'rap',
    displayOrder: 3,
  },
  {
    id: 'editorial_pop_hits',
    slug: 'pop-hits',
    name: 'Pop Hits',
    description: 'Лучшие поп-хиты Huevify',
    maxTracks: 15,
    trackIds: [],
    accentTheme: 'pop',
    displayOrder: 4,
  },
  {
    id: 'editorial_late_night_vibes',
    slug: 'late-night-vibes',
    name: 'Late Night Vibes',
    description: 'Вечерний плейлист для поздних поездок',
    maxTracks: 15,
    trackIds: [],
    accentTheme: 'late_night',
    displayOrder: 5,
  },
];

export const isEditorialPlaylistId = (id?: string | null): boolean =>
  Boolean(id && DEFAULT_EDITORIAL_PLAYLISTS.some(p => p.id === id));

export const normalizeEditorialPlaylists = (incoming?: EditorialPlaylist[] | null): EditorialPlaylist[] => {
  const byId = new Map<string, EditorialPlaylist>();
  DEFAULT_EDITORIAL_PLAYLISTS.forEach(def => {
    byId.set(def.id, { ...def, trackIds: [] });
  });

  if (Array.isArray(incoming)) {
    incoming.forEach(item => {
      if (!item?.id) return;
      const fallback = byId.get(item.id);
      const maxTracks = Number(item.maxTracks) > 0 ? Number(item.maxTracks) : (fallback?.maxTracks || 15);
      const dedupedIds = Array.from(new Set((item.trackIds || []).filter(Boolean))).slice(0, maxTracks);
      byId.set(item.id, {
        id: item.id,
        slug: item.slug || fallback?.slug || item.id,
        name: item.name || fallback?.name || 'Huevify Playlist',
        description: item.description || fallback?.description || '',
        maxTracks,
        trackIds: dedupedIds,
        accentTheme: item.accentTheme || fallback?.accentTheme || 'top_hits',
        displayOrder: Number(item.displayOrder) || fallback?.displayOrder || 99,
        updatedAt: item.updatedAt,
        createdAt: item.createdAt,
      });
    });
  }

  return Array.from(byId.values()).sort((a, b) => a.displayOrder - b.displayOrder);
};

export const normalizeReleaseIdKey = (rawId?: string | null): string => {
  if (!rawId) return '';
  return rawId.trim().replace(/^dist_alb_/, '');
};

export const buildReleaseTitleKey = (title?: string | null, artist?: string | null): string => {
  const cleanTitle = (title || '').trim().toLowerCase();
  const cleanArtist = (artist || '').trim().toLowerCase();
  if (!cleanTitle) return '';
  return `title::${cleanTitle}::${cleanArtist}`;
};

export const getTrackReleaseKeys = (
  track: Pick<Track, 'id' | 'album' | 'artist' | 'hueq' | 'legacyIds'>,
  albums: Album[],
  releaseRequests: ReleaseRequest[]
): Set<string> => {
  const keys = new Set<string>();
  const trackHueq = (track.hueq || '').trim().toUpperCase();
  const legacySet = new Set([track.id, ...(track.legacyIds || [])]);

  albums.forEach(alb => {
    if (alb.isUpcoming || alb.isAnnouncement) return;
    if ((alb.trackIds || []).some(tid => legacySet.has(tid))) {
      const norm = normalizeReleaseIdKey(alb.id);
      if (norm) keys.add(`id::${norm}`);
      const tk = buildReleaseTitleKey(alb.title, alb.artist);
      if (tk) keys.add(tk);
    }
  });

  releaseRequests.forEach(req => {
    if (req.isAnnouncement) return;
    const hasMatch = (req.tracks || []).some((rt, idx) => {
      if (rt.id && legacySet.has(rt.id)) return true;
      if (legacySet.has(`dist_trk_${req.id}_${idx}`)) return true;
      const rtHueq = (rt.existingHueq || rt.generatedHueq || '').trim().toUpperCase();
      return Boolean(trackHueq && rtHueq && trackHueq === rtHueq);
    });
    if (hasMatch) {
      const norm = normalizeReleaseIdKey(req.id);
      if (norm) keys.add(`id::${norm}`);
      const tk = buildReleaseTitleKey(req.title, req.artistName);
      if (tk) keys.add(tk);
    }
  });

  const fallbackTk = buildReleaseTitleKey(track.album, track.artist);
  if (fallbackTk) keys.add(fallbackTk);

  return keys;
};

export const getAlbumReleaseKeys = (album: Pick<Album, 'id' | 'title' | 'artist'>): Set<string> => {
  const keys = new Set<string>();
  const norm = normalizeReleaseIdKey(album.id);
  if (norm) keys.add(`id::${norm}`);
  const tk = buildReleaseTitleKey(album.title, album.artist);
  if (tk) keys.add(tk);
  return keys;
};

export const getSubmissionReleaseKeys = (
  submission: Pick<EditorialPlaylistSubmission, 'releaseId' | 'releaseTitle' | 'artistName'>
): Set<string> => {
  const keys = new Set<string>();
  const norm = normalizeReleaseIdKey(submission.releaseId);
  if (norm) keys.add(`id::${norm}`);
  const tk = buildReleaseTitleKey(submission.releaseTitle, submission.artistName);
  if (tk) keys.add(tk);
  return keys;
};

export const doReleaseKeySetsOverlap = (left: Set<string>, right: Set<string>): boolean => {
  for (const key of left) {
    if (right.has(key)) return true;
  }
  return false;
};

export const checkReleaseBlockedInPlaylist = (
  playlist: EditorialPlaylist,
  candidateReleaseKeys: Set<string>,
  tracks: Track[],
  albums: Album[],
  releaseRequests: ReleaseRequest[],
  submissions: EditorialPlaylistSubmission[]
): { blocked: boolean; reason?: 'IN_PLAYLIST' | 'PENDING_SUBMISSION'; trackTitle?: string } => {
  for (const tid of playlist.trackIds) {
    const tr = tracks.find(t => t.id === tid);
    if (!tr) continue;
    const trReleaseKeys = getTrackReleaseKeys(tr, albums, releaseRequests);
    if (doReleaseKeySetsOverlap(candidateReleaseKeys, trReleaseKeys)) {
      return {
        blocked: true,
        reason: 'IN_PLAYLIST',
        trackTitle: tr.title,
      };
    }
  }

  for (const sub of submissions) {
    if (sub.playlistId !== playlist.id || sub.status !== 'PENDING') continue;
    const subKeys = getSubmissionReleaseKeys(sub);
    if (doReleaseKeySetsOverlap(candidateReleaseKeys, subKeys)) {
      return {
        blocked: true,
        reason: 'PENDING_SUBMISSION',
        trackTitle: sub.trackTitle,
      };
    }
  }

  return { blocked: false };
};
