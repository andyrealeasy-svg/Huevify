import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { ReleaseRequest, ProfileEditRequest, ArtistAccount, User, Playlist, DailyChartTrack, WeeklyChartTrack, ModeratorAccount, ReleaseDraft, LyricsLine, TrackLyricsRecord, ArtistVerificationRequest, Wrapped2026Summary, WrappedSoundtrackSnippet, EditorialPlaylist, EditorialPlaylistSubmission, UserVerificationRequest, UserVerificationStatus, UserStreamRestriction, PublicUserSummary } from '../types';
import { FilebaseService } from './filebase';
import { StorageService } from './storage';
import { WRAPPED_PERIOD_END_ISO, WRAPPED_PERIOD_START_ISO } from '../utils/wrapped2026';
import { normalizeEditorialPlaylists } from '../utils/editorialPlaylists';
import { getGlobalNowMs } from '../utils/dateUtils';

const metaEnv = (import.meta as any).env || {};
const supabaseUrl = (metaEnv.VITE_SUPABASE_URL || 'https://kzcxbokjnbafaozcmjjg.supabase.co') as string | undefined;
const supabaseAnonKey = (metaEnv.VITE_SUPABASE_ANON_KEY || 'sb_publishable_IQtoE_Ap1JPeJ-vZJF6NXA_4hJTg0wT') as string | undefined;

export const isSupabaseConfigured = (): boolean => {
  return !!(
    supabaseUrl &&
    supabaseAnonKey &&
    supabaseUrl.trim() !== '' &&
    supabaseAnonKey.trim() !== '' &&
    supabaseUrl.startsWith('http')
  );
};

export const supabase: SupabaseClient | null = isSupabaseConfigured()
  ? createClient(supabaseUrl!, supabaseAnonKey!)
  : null;

export interface OrphanMediaItem {
  storage: 'supabase' | 'filebase';
  key: string;
  url: string;
  size: number;
  cid?: string;
  lastModified?: string;
}

export interface OrphanScanResult {
  success: boolean;
  error?: string;
  orphans: OrphanMediaItem[];
  supabaseTotalCount: number;
  supabaseOrphanCount: number;
  supabaseOrphanBytes: number;
  filebaseTotalCount: number;
  filebaseOrphanCount: number;
  filebaseOrphanBytes: number;
  activeReferenceCount: number;
}

export interface OrphanCleanupResult {
  deletedSupabaseCount: number;
  deletedSupabaseBytes: number;
  deletedFilebaseCount: number;
  deletedFilebaseBytes: number;
  skippedActiveCount: number;
  failed: Array<{ item: OrphanMediaItem; error: string }>;
}

export interface AudioCompressionCandidate {
  canonicalKey: string;
  url: string;
  storage: 'supabase' | 'filebase';
  plays: number;
  artistName: string;
  releaseTitle: string;
  trackTitle: string;
  trackId: string;
  hueq?: string;
  cover?: string;
  releaseIds: string[];
  draftIds: string[];
}

export interface ReleaseCatalogSync {
  releases: ReleaseRequest[];
  cursor: number;
  changed: boolean;
}

const RELEASE_PAGE_SIZE = 25;
const RELEASE_CHANGE_PAGE_SIZE = 5000;
const RELEASE_COLUMNS = [
  'id', 'artist_id', 'artist_name', 'status', 'submission_time', 'deletion_requested',
  'title', 'type', 'genre', 'label', 'covers', 'additional_main_artists', 'tracks',
  'release_date', 'release_time', 'release_message', 'is_announcement',
  'hide_track_metadata', 'announcement_date', 'announcement_time',
  'linked_announcement_id', 'linked_release_id'
].join(', ');

const releaseRequestFromRow = (row: any): ReleaseRequest => ({
  id: row.id,
  artistId: row.artist_id,
  artistName: row.artist_name,
  status: row.status,
  submissionTime: row.submission_time,
  deletionRequested: row.deletion_requested,
  title: row.title,
  type: row.type,
  genre: row.genre,
  label: row.label,
  covers: row.covers || [],
  additionalMainArtists: row.additional_main_artists || [],
  tracks: row.tracks || [],
  releaseDate: row.release_date,
  releaseTime: row.release_time || undefined,
  releaseMessage: row.release_message,
  isAnnouncement: row.is_announcement ?? false,
  hideTrackMetadata: row.hide_track_metadata ?? false,
  announcementDate: row.announcement_date || undefined,
  announcementTime: row.announcement_time || undefined,
  linkedAnnouncementId: row.linked_announcement_id || undefined,
  linkedReleaseId: row.linked_release_id || undefined
});

const inFlightRequests = new Map<string, Promise<unknown>>();
let wrappedDedicatedTablesAvailable: boolean | null = null;
let wrappedCohortRpcAvailable: boolean | null = null;
const LYRICS_CACHE_HIT_TTL_MS = 6 * 60 * 60 * 1000;
const LYRICS_CACHE_MISS_TTL_MS = 30 * 60 * 1000;
const lyricsMemoryCache = new Map<string, { cachedAt: number; value: { lyrics?: string; syncedLyrics?: LyricsLine[] } | null }>();

function dedupeRequest<T>(key: string, request: () => Promise<T>): Promise<T> {
  const pending = inFlightRequests.get(key) as Promise<T> | undefined;
  if (pending) return pending;

  const promise = request().finally(() => {
    if (inFlightRequests.get(key) === promise) inFlightRequests.delete(key);
  });
  inFlightRequests.set(key, promise);
  return promise;
}

const getLyricsCacheKeys = (query: { hueq?: string; trackId?: string }): string[] => {
  const keys: string[] = [];
  if (query.hueq && query.hueq.trim()) {
    keys.push(`hueq:${query.hueq.trim().toUpperCase()}`);
  }
  if (query.trackId && query.trackId.trim()) {
    keys.push(`track:${query.trackId.trim()}`);
  }
  return keys;
};

export const SupabaseService = {
  isConfigured: isSupabaseConfigured,

  // --- RELEASES ---
  async fetchReleases(): Promise<ReleaseRequest[] | null> {
    if (!supabase) return null;
    return dedupeRequest('releases:full', async () => {
      const releases: ReleaseRequest[] = [];
      for (let offset = 0; ; offset += RELEASE_PAGE_SIZE) {
        try {
          let { data, error } = await supabase
            .rpc('fetch_releases_slim', { p_ids: null })
            .order('id', { ascending: true })
            .range(offset, offset + RELEASE_PAGE_SIZE - 1);

          if (error) {
            // Keep compatibility with deployments that have not applied the slim RPC yet.
            const fallback = await supabase
              .from('releases')
              .select(RELEASE_COLUMNS)
              .order('id', { ascending: true })
              .range(offset, offset + RELEASE_PAGE_SIZE - 1);
            data = fallback.data;
            error = fallback.error;
          }

          if (error) {
            console.warn('Supabase fetchReleases page error:', error.message);
            return null;
          }

          const page = data || [];
          releases.push(...page.map(releaseRequestFromRow));
          if (page.length < RELEASE_PAGE_SIZE) return releases;
        } catch (e) {
          console.warn('Supabase fetchReleases failed:', e);
          return null;
        }
      }
    });
  },

  async syncReleaseCatalog(
    cachedReleases: ReleaseRequest[],
    cachedCursor: number,
    force = false
  ): Promise<ReleaseCatalogSync | null> {
    if (!supabase) return null;

    const lastSync = StorageService.load<number>('huevify_release_catalog_synced_at', 0);
    const cacheTtl = cachedCursor > 0 ? 5 * 60 * 1000 : 60 * 60 * 1000;
    if (!force && cachedReleases.length > 0 && Date.now() - lastSync < cacheTtl) {
      return { releases: cachedReleases, cursor: cachedCursor, changed: false };
    }

    return dedupeRequest(`releases:sync:${cachedCursor}`, async () => {
      try {
        const [oldestResult, changesResult] = await Promise.all([
          supabase
            .from('catalog_change_log')
            .select('event_id')
            .eq('entity_type', 'release')
            .order('event_id', { ascending: true })
            .limit(1)
            .maybeSingle(),
          supabase
            .from('catalog_change_log')
            .select('event_id, entity_id, op')
            .eq('entity_type', 'release')
            .gt('event_id', cachedCursor)
            .order('event_id', { ascending: true })
            .range(0, RELEASE_CHANGE_PAGE_SIZE)
        ]);

        if (oldestResult.error || changesResult.error) {
          console.warn('Supabase release change-log read failed:', oldestResult.error?.message || changesResult.error?.message);
          return null;
        }

        const oldestId = Number(oldestResult.data?.event_id || 0);
        const changes = changesResult.data || [];
        const mustReconcile = cachedCursor <= 0 ||
          !cachedReleases.length ||
          !oldestId ||
          cachedCursor < oldestId - 1 ||
          changes.length > RELEASE_CHANGE_PAGE_SIZE;

        if (mustReconcile) {
          const releases = await this.fetchReleases();
          if (!releases) return null;
          let cursor = changes.length > 0
            ? Math.max(...changes.map((change: any) => Number(change.event_id) || 0))
            : cachedCursor;
          if (changes.length > RELEASE_CHANGE_PAGE_SIZE) {
            const { data: latestRow } = await supabase
              .from('catalog_change_log')
              .select('event_id')
              .eq('entity_type', 'release')
              .order('event_id', { ascending: false })
              .limit(1)
              .maybeSingle();
            if (latestRow?.event_id) cursor = Number(latestRow.event_id) || cursor;
          }
          StorageService.save('huevify_release_catalog_synced_at', Date.now());
          return { releases, cursor, changed: true };
        }

        if (changes.length === 0) {
          StorageService.save('huevify_release_catalog_synced_at', Date.now());
          return { releases: cachedReleases, cursor: cachedCursor, changed: false };
        }

        const lastOperationById = new Map<string, { eventId: number; op: string }>();
        changes.forEach((change: any) => {
          const id = String(change.entity_id || '');
          if (id) {
            lastOperationById.set(id, {
              eventId: Number(change.event_id) || 0,
              op: String(change.op || '').toUpperCase()
            });
          }
        });

        const changedIds = Array.from(lastOperationById.keys());
        const updatedReleases: ReleaseRequest[] = [];
        for (let index = 0; index < changedIds.length; index += RELEASE_PAGE_SIZE) {
          const ids = changedIds.slice(index, index + RELEASE_PAGE_SIZE);
          let { data, error } = await supabase.rpc('fetch_releases_slim', { p_ids: ids });
          if (error) {
            const fallback = await supabase
              .from('releases')
              .select(RELEASE_COLUMNS)
              .in('id', ids);
            data = fallback.data;
            error = fallback.error;
          }
          if (error) {
            console.warn('Supabase changed releases fetch failed:', error.message);
            return null;
          }
          updatedReleases.push(...(data || []).map(releaseRequestFromRow));
        }

        const updatedById = new Map(updatedReleases.map(release => [release.id, release]));
        const resultById = new Map(cachedReleases.map(release => [release.id, release]));
        lastOperationById.forEach((change, id) => {
          if (change.op === 'DELETE') resultById.delete(id);
          else if (updatedById.has(id)) resultById.set(id, updatedById.get(id)!);
        });

        StorageService.save('huevify_release_catalog_synced_at', Date.now());
        return {
          releases: Array.from(resultById.values()),
          cursor: Math.max(...changes.map((change: any) => Number(change.event_id) || 0)),
          changed: true
        };
      } catch (e) {
        console.warn('Supabase release catalog sync failed:', e);
        return null;
      }
    });
  },

  async saveRelease(release: ReleaseRequest): Promise<boolean> {
    if (!supabase) return false;
    try {
      const row: any = {
        id: release.id,
        artist_id: release.artistId,
        artist_name: release.artistName,
        status: release.status,
        submission_time: release.submissionTime,
        deletion_requested: release.deletionRequested || false,
        title: release.title,
        type: release.type,
        genre: release.genre,
        label: release.label,
        covers: release.covers,
        additional_main_artists: release.additionalMainArtists || [],
        tracks: release.tracks,
        release_date: release.releaseDate,
        release_time: release.releaseTime || null,
        release_message: release.releaseMessage || '',
        is_announcement: release.isAnnouncement || false,
        hide_track_metadata: release.hideTrackMetadata || false,
        announcement_date: release.announcementDate || null,
        announcement_time: release.announcementTime || null,
        linked_announcement_id: release.linkedAnnouncementId || null,
        linked_release_id: release.linkedReleaseId || null
      };
      let { error } = await supabase.from('releases').upsert(row, { onConflict: 'id' });
      if (error) {
        console.warn('Supabase saveRelease error:', error.message);
        // If some optional columns don't exist yet on remote schema, retry with core fields
        if (error.message && (error.message.includes('is_announcement') || error.message.includes('column') || error.message.includes('linked_'))) {
          delete row.is_announcement;
          delete row.hide_track_metadata;
          delete row.announcement_date;
          delete row.announcement_time;
          delete row.release_time;
          delete row.linked_announcement_id;
          delete row.linked_release_id;
          const retry = await supabase.from('releases').upsert(row, { onConflict: 'id' });
          if (!retry.error) return true;
        }
        return false;
      }
      return true;
    } catch (e) {
      console.warn('Supabase saveRelease failed:', e);
      return false;
    }
  },

  async enqueuePendingMediaDeletions(candidateUrls: string[]): Promise<boolean> {
    if (!supabase) return false;
    const rows = Array.from(new Set(candidateUrls))
      .map(url => {
        const key = this.getMediaCanonicalKey(url);
        if (!key || (!key.startsWith('sb:') && !key.startsWith('fb:'))) return null;
        return {
          id: `media_delete_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          storage_type: key.startsWith('sb:') ? 'supabase' : 'filebase',
          object_key: key.slice(3),
          url,
          next_retry_at: new Date().toISOString()
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);
    if (rows.length === 0) return true;

    const { error } = await supabase
      .from('pending_media_deletions')
      .upsert(rows, { onConflict: 'storage_type,object_key' });
    if (error) {
      console.warn('Supabase enqueue media deletions failed:', error.message);
      return false;
    }
    return true;
  },

  async deleteRelease(releaseId: string, mediaUrls: string[] = []): Promise<boolean> {
    if (!supabase) return false;
    try {
      if (mediaUrls.length > 0 && !(await this.enqueuePendingMediaDeletions(mediaUrls))) {
        return false;
      }
      const { error } = await supabase.from('releases').delete().eq('id', releaseId);
      if (error) {
        console.warn('Supabase deleteRelease error:', error.message);
        return false;
      }
      return true;
    } catch (e) {
      console.warn('Supabase deleteRelease failed:', e);
      return false;
    }
  },

  // --- ARTISTS ---
  async fetchArtistAccounts(): Promise<ArtistAccount[] | null> {
    if (!supabase) return null;
    return dedupeRequest('artists:full', async () => {
      try {
        const { data, error } = await supabase
          .from('artist_accounts')
          .select('id, artist_name, username, avatar, bio, status, artist_pick, is_verified, verified_at, verification_request_id');
        if (error) {
          console.warn('Supabase fetchArtistAccounts error:', error.message);
          return null;
        }
        return (data || []).map((row: any) => ({
          id: row.id,
          artistName: row.artist_name,
          username: row.username,
          password: '',
          avatar: row.avatar,
          bio: row.bio,
          status: row.status,
          artistPick: row.artist_pick,
          isVerified: row.is_verified ?? false,
          verifiedAt: row.verified_at || undefined,
          verificationRequestId: row.verification_request_id || undefined
        }));
      } catch (e) {
        console.warn('Supabase fetchArtistAccounts failed:', e);
        return null;
      }
    });
  },

  async fetchArtistVerificationStates(): Promise<Array<{ id: string; status: 'PENDING' | 'APPROVED' | 'REJECTED'; isVerified: boolean; verifiedAt?: string; verificationRequestId?: string }> | null> {
    if (!supabase) return null;
    return dedupeRequest('artists:verification_states', async () => {
      try {
        const { data, error } = await supabase
          .from('artist_accounts')
          .select('id, status, is_verified, verified_at, verification_request_id');
        if (error) {
          console.warn('Supabase fetchArtistVerificationStates error:', error.message);
          return null;
        }
        return (data || []).map((row: any) => ({
          id: String(row.id),
          status: row.status,
          isVerified: Boolean(row.is_verified),
          verifiedAt: row.verified_at || undefined,
          verificationRequestId: row.verification_request_id || undefined
        }));
      } catch (e) {
        console.warn('Supabase fetchArtistVerificationStates failed:', e);
        return null;
      }
    });
  },

  async syncArtistCatalog(
    cachedArtists: ArtistAccount[],
    cachedCursor: number,
    force = false
  ): Promise<{ artists: ArtistAccount[]; cursor: number; changed: boolean } | null> {
    if (!supabase) return null;

    const lastSync = StorageService.load<number>('huevify_sync_artists_at', 0);
    const cacheTtl = cachedCursor > 0 ? 20 * 1000 : 10 * 1000;
    if (!force && cachedArtists.length > 0 && Date.now() - lastSync < cacheTtl) {
      return { artists: cachedArtists, cursor: cachedCursor, changed: false };
    }

    return dedupeRequest(`artists:sync:${cachedCursor}:${force ? 'force' : 'normal'}`, async () => {
      try {
        const [oldestResult, changesResult] = await Promise.all([
          supabase
            .from('catalog_change_log')
            .select('event_id')
            .eq('entity_type', 'artist')
            .order('event_id', { ascending: true })
            .limit(1)
            .maybeSingle(),
          supabase
            .from('catalog_change_log')
            .select('event_id, entity_id, op')
            .eq('entity_type', 'artist')
            .gt('event_id', cachedCursor)
            .order('event_id', { ascending: true })
            .range(0, RELEASE_CHANGE_PAGE_SIZE)
        ]);

        if (oldestResult.error || changesResult.error) {
          const full = await this.fetchArtistAccounts();
          if (!full) return null;
          StorageService.save('huevify_sync_artists_at', Date.now());
          return { artists: full, cursor: cachedCursor, changed: true };
        }

        const oldestId = Number(oldestResult.data?.event_id || 0);
        const changes = changesResult.data || [];
        const mustReconcile = cachedCursor <= 0 ||
          !cachedArtists.length ||
          !oldestId ||
          cachedCursor < oldestId - 1 ||
          changes.length > RELEASE_CHANGE_PAGE_SIZE;

        if (mustReconcile) {
          const artists = await this.fetchArtistAccounts();
          if (!artists) return null;
          let cursor = changes.length > 0
            ? Math.max(...changes.map((c: any) => Number(c.event_id) || 0))
            : cachedCursor;
          if (changes.length > RELEASE_CHANGE_PAGE_SIZE) {
            const { data: latestRow } = await supabase
              .from('catalog_change_log')
              .select('event_id')
              .eq('entity_type', 'artist')
              .order('event_id', { ascending: false })
              .limit(1)
              .maybeSingle();
            if (latestRow?.event_id) cursor = Number(latestRow.event_id) || cursor;
          }
          StorageService.save('huevify_sync_artists_at', Date.now());
          return { artists, cursor, changed: true };
        }

        if (changes.length === 0) {
          if (force) {
            const freshFull = await this.fetchArtistAccounts();
            if (!freshFull) return null;
            StorageService.save('huevify_sync_artists_at', Date.now());
            return { artists: freshFull, cursor: cachedCursor, changed: true };
          }

          // Reconcile lightweight status/verification flags even if catalog_change_log trigger missed a direct DB edit
          const states = await this.fetchArtistVerificationStates();
          if (states) {
            const stateById = new Map(states.map(s => [s.id, s]));
            const cachedIds = new Set(cachedArtists.map(a => a.id));
            const hasNewOrDeleted =
              states.some(s => !cachedIds.has(s.id)) ||
              cachedArtists.some(a => !stateById.has(a.id));

            if (hasNewOrDeleted) {
              const freshFull = await this.fetchArtistAccounts();
              if (!freshFull) return null;
              StorageService.save('huevify_sync_artists_at', Date.now());
              return { artists: freshFull, cursor: cachedCursor, changed: true };
            }

            let flagsChanged = false;
            const patched = cachedArtists.map(a => {
              const st = stateById.get(a.id);
              if (!st) return a;
              if (
                Boolean(a.isVerified) !== st.isVerified ||
                a.status !== st.status ||
                (a.verifiedAt || undefined) !== st.verifiedAt ||
                (a.verificationRequestId || undefined) !== st.verificationRequestId
              ) {
                flagsChanged = true;
                return {
                  ...a,
                  status: st.status,
                  isVerified: st.isVerified,
                  verifiedAt: st.verifiedAt,
                  verificationRequestId: st.verificationRequestId
                };
              }
              return a;
            });

            StorageService.save('huevify_sync_artists_at', Date.now());
            return { artists: patched, cursor: cachedCursor, changed: flagsChanged };
          }

          StorageService.save('huevify_sync_artists_at', Date.now());
          return { artists: cachedArtists, cursor: cachedCursor, changed: false };
        }

        const lastOpById = new Map<string, string>();
        changes.forEach((c: any) => {
          const id = String(c.entity_id || '');
          if (id) lastOpById.set(id, String(c.op || '').toUpperCase());
        });

        const changedIds = Array.from(lastOpById.keys());
        const { data, error } = await supabase
          .from('artist_accounts')
          .select('id, artist_name, username, avatar, bio, status, artist_pick, is_verified, verified_at, verification_request_id')
          .in('id', changedIds);

        if (error) {
          console.warn('Supabase changed artists fetch failed:', error.message);
          return null;
        }

        const updatedById = new Map<string, ArtistAccount>();
        (data || []).forEach((row: any) => {
          updatedById.set(row.id, {
            id: row.id,
            artistName: row.artist_name,
            username: row.username,
            password: '',
            avatar: row.avatar,
            bio: row.bio,
            status: row.status,
            artistPick: row.artist_pick,
            isVerified: row.is_verified ?? false,
            verifiedAt: row.verified_at || undefined,
            verificationRequestId: row.verification_request_id || undefined
          });
        });

        const resultById = new Map(cachedArtists.map(a => [a.id, a]));
        lastOpById.forEach((op, id) => {
          if (op === 'DELETE') resultById.delete(id);
          else if (updatedById.has(id)) resultById.set(id, updatedById.get(id)!);
        });

        StorageService.save('huevify_sync_artists_at', Date.now());
        return {
          artists: Array.from(resultById.values()),
          cursor: Math.max(...changes.map((c: any) => Number(c.event_id) || 0)),
          changed: true
        };
      } catch (e) {
        console.warn('Supabase artist catalog sync failed:', e);
        return null;
      }
    });
  },

  async fetchArtistByUsername(username: string): Promise<ArtistAccount | null> {
    if (!supabase) return null;
    try {
      const trimmed = username.trim();
      const { data, error } = await supabase
        .from('artist_accounts')
        .select('id, artist_name, username, avatar, bio, status, artist_pick, is_verified, verified_at, verification_request_id')
        .ilike('username', trimmed)
        .limit(1)
        .maybeSingle();
      if (error || !data) return null;
      return {
        id: data.id,
        artistName: data.artist_name,
        username: data.username,
        password: '',
        avatar: data.avatar,
        bio: data.bio,
        status: data.status,
        artistPick: data.artist_pick,
        isVerified: data.is_verified ?? false,
        verifiedAt: data.verified_at || undefined,
        verificationRequestId: data.verification_request_id || undefined
      };
    } catch (e) {
      console.warn('Supabase fetchArtistByUsername error:', e);
      return null;
    }
  },

  async updateArtistVerificationStatus(params: {
    artistId: string;
    artistName?: string;
    isVerified: boolean;
    verifiedAt?: string | null;
    verificationRequestId?: string | null;
  }): Promise<{ ok: boolean; updatedIds: string[]; error?: string }> {
    if (!supabase) return { ok: false, updatedIds: [], error: 'Supabase not configured' };
    try {
      const fullPayload: Record<string, any> = {
        is_verified: params.isVerified,
        verified_at: params.isVerified ? (params.verifiedAt || new Date().toISOString()) : null,
        verification_request_id: params.isVerified ? (params.verificationRequestId || null) : null
      };

      const runUpdateById = async (payload: Record<string, any>) => {
        const res = await supabase!
          .from('artist_accounts')
          .update(payload)
          .eq('id', params.artistId)
          .select('id');
        return res;
      };

      const runUpdateByName = async (payload: Record<string, any>) => {
        if (!params.artistName?.trim()) return { data: [] as any[], error: null };
        return await supabase!
          .from('artist_accounts')
          .update(payload)
          .ilike('artist_name', params.artistName.trim())
          .select('id');
      };

      let activePayload = { ...fullPayload };
      let { data, error } = await runUpdateById(activePayload);

      if (error) {
        const msg = error.message || '';
        if (msg.includes('verified_at') || msg.includes('verification_request_id')) {
          activePayload = { is_verified: params.isVerified };
          const retry = await runUpdateById(activePayload);
          data = retry.data;
          error = retry.error;
        }
      }

      if (error) {
        console.warn('Supabase updateArtistVerificationStatus error:', error.message);
        return { ok: false, updatedIds: [], error: error.message };
      }

      const updatedIds = (data || []).map((r: any) => String(r.id));

      // Also ensure matching artist_name accounts (or ID mismatch fallback) receive the verification flag
      if (params.artistName?.trim()) {
        const byName = await runUpdateByName(activePayload);
        if (byName.error && updatedIds.length === 0) {
          console.warn('Supabase updateArtistVerificationStatus byName error:', byName.error.message);
          return { ok: false, updatedIds: [], error: byName.error.message };
        }
        (byName.data || []).forEach((r: any) => {
          const rid = String(r.id);
          if (!updatedIds.includes(rid)) updatedIds.push(rid);
        });
      }

      if (updatedIds.length === 0) {
        return { ok: false, updatedIds: [], error: 'Artist account row not found in artist_accounts' };
      }

      return { ok: true, updatedIds };
    } catch (e: any) {
      console.warn('Supabase updateArtistVerificationStatus failed:', e);
      return { ok: false, updatedIds: [], error: e?.message || 'Unknown error' };
    }
  },

  async saveArtistAccount(account: ArtistAccount): Promise<boolean> {
    if (!supabase) return false;
    try {
      const row: Record<string, any> = {
        id: account.id,
        artist_name: account.artistName,
        username: account.username.trim(),
        avatar: account.avatar || null,
        bio: account.bio || null,
        status: account.status,
        artist_pick: account.artistPick || null,
        is_verified: account.isVerified ?? false,
        verified_at: account.verifiedAt || null,
        verification_request_id: account.verificationRequestId || null
      };
      if (account.password) row.password = account.password;
      let { error } = await supabase.from('artist_accounts').upsert(row, { onConflict: 'id' });
      if (error) {
        // Only strip optional metadata columns if those specific columns are missing; never silently drop is_verified
        if (error.message && (error.message.includes('verified_at') || error.message.includes('verification_request_id'))) {
          delete row.verified_at;
          delete row.verification_request_id;
          const retry = await supabase.from('artist_accounts').upsert(row, { onConflict: 'id' });
          if (!retry.error) return true;
        }
        // Fallback update by username in case of ID discrepancy
        const { error: error2 } = await supabase.from('artist_accounts').update(row).ilike('username', account.username.trim());
        if (error2) {
          console.warn('Supabase saveArtistAccount error:', error2.message);
          return false;
        }
      }
      return true;
    } catch (e) {
      console.warn('Supabase saveArtistAccount failed:', e);
      return false;
    }
  },

  async verifyArtistLogin(username: string, password: string): Promise<ArtistAccount | null> {
    if (!supabase) return null;
    try {
      const { data, error } = await supabase.rpc('verify_artist_login', {
        p_username: username.trim(),
        p_password: password
      });
if (error) {
console.warn('Supabase artist login verification failed:', error.message);
return null;
}
if (!data?.length) return null;
      const row = data[0];
      return {
        id: row.id,
        artistName: row.artist_name,
        username: row.username,
        password: '',
        avatar: row.avatar || undefined,
        bio: row.bio || undefined,
        status: row.status,
        artistPick: row.artist_pick || undefined,
        isVerified: row.is_verified ?? false,
        verifiedAt: row.verified_at || undefined,
        verificationRequestId: row.verification_request_id || undefined
      };
    } catch (error) {
      console.warn('Supabase artist login verification failed:', error);
      return null;
    }
  },

  async deleteArtistAccount(id: string): Promise<boolean> {
    if (!supabase) return false;
    try {
      const { error } = await supabase.from('artist_accounts').delete().eq('id', id);
      return !error;
    } catch (e) {
      console.warn('Supabase deleteArtistAccount failed:', e);
      return false;
    }
  },

  // --- USERS ---
  async fetchUsers(): Promise<User[] | null> {
    if (!supabase) return null;
    try {
      const { data, error } = await supabase
        .from('users')
        .select('id, username, display_name, avatar');
      if (error) {
        console.warn('Supabase fetchUsers error:', error.message);
        return null;
      }
      return (data || []).map((row: any) => ({
        id: row.id,
        username: row.username,
        password: '',
        displayName: row.display_name,
        avatar: row.avatar
      }));
    } catch (e) {
      console.warn('Supabase fetchUsers failed:', e);
      return null;
    }
  },

  async fetchUserByUsername(username: string): Promise<User | null> {
    if (!supabase) return null;
    try {
      const { data, error } = await supabase
        .from('users')
        .select('id, username, display_name, avatar')
        .ilike('username', username.trim())
        .maybeSingle();
      if (error || !data) return null;
      return {
        id: data.id,
        username: data.username,
        password: '',
        displayName: data.display_name,
        avatar: data.avatar || undefined
      };
    } catch (e) {
      console.warn('Supabase fetchUserByUsername failed:', e);
      return null;
    }
  },

  async verifyUserLogin(username: string, password: string): Promise<User | null> {
    if (!supabase) return null;
    try {
      const { data, error } = await supabase.rpc('verify_user_login', {
        p_username: username.trim(),
        p_password: password
      });
if (error) {
console.warn('Supabase user login verification failed:', error.message);
return null;
}
if (!data?.length) return null;
      const row = data[0];
      return {
        id: row.id,
        username: row.username,
        password: '',
        displayName: row.display_name,
        avatar: row.avatar || undefined
      };
    } catch (error) {
      console.warn('Supabase user login verification failed:', error);
      return null;
    }
  },

  async checkUsernameExists(username: string): Promise<boolean | null> {
    if (!supabase) return null;
    try {
      const { data, error } = await supabase.rpc('check_username_exists', {
        p_username: username.trim()
      });
if (error) {
console.warn('Supabase username check failed:', error.message);
return null;
}
return Boolean(data);
    } catch (error) {
      console.warn('Supabase username check failed:', error);
      return null;
    }
  },

  async saveUser(user: User): Promise<boolean> {
    if (!supabase) return false;
    try {
      const row: Record<string, any> = {
        id: user.id,
        username: user.username,
        display_name: user.displayName,
        avatar: user.avatar || null
      };
      if (user.password) row.password = user.password;
      const { error } = await supabase.from('users').upsert(row, { onConflict: 'id' });
      return !error;
    } catch (e) {
      console.warn('Supabase saveUser failed:', e);
      return false;
    }
  },

  // --- MODERATOR ACCOUNTS ---
  async checkModeratorExists(): Promise<boolean | null> {
    if (!supabase) return null;
    return dedupeRequest('moderator:exists', async () => {
      try {
        const { data, error } = await supabase.rpc('check_moderator_exists');
        if (!error && data !== null && data !== undefined) {
          return Boolean(data);
        }
        const mod = await this.fetchModeratorAccount();
        return Boolean(mod);
      } catch (e) {
        console.warn('Supabase checkModeratorExists failed:', e);
        return null;
      }
    });
  },

  async fetchModeratorAccount(): Promise<ModeratorAccount | null> {
    if (!supabase) return null;
    return dedupeRequest('moderator:account', async () => {
      try {
        const { data, error } = await supabase
          .from('moderator_accounts')
          .select('username')
          .limit(1);
        if (error) {
          console.warn('Supabase fetchModeratorAccount error:', error.message);
          return null;
        }
        if (data && data.length > 0) {
          return {
            username: data[0].username,
            password: ''
          };
        }
        return null;
      } catch (e) {
        console.warn('Supabase fetchModeratorAccount failed:', e);
        return null;
      }
    });
  },

  async verifyModeratorLogin(username: string, password: string): Promise<boolean> {
    if (!supabase) return false;
    try {
      const { data, error } = await supabase.rpc('verify_moderator_login', {
        p_username: username.trim(),
        p_password: password
      });
      if (error) {
        console.warn('Supabase moderator login verification failed:', error.message);
        return false;
      }
      return Boolean(data);
    } catch (error) {
      console.warn('Supabase moderator login verification failed:', error);
      return false;
    }
  },

  async saveModeratorAccount(account: ModeratorAccount): Promise<boolean> {
    if (!supabase) return false;
    try {
      const row: Record<string, any> = {
        username: account.username,
        updated_at: new Date().toISOString()
      };
      if (account.password) row.password = account.password;
      const { error } = await supabase.from('moderator_accounts').upsert(row, { onConflict: 'username' });
      if (error) {
        console.warn('Supabase saveModeratorAccount error:', error.message);
        return false;
      }
      return true;
    } catch (e) {
      console.warn('Supabase saveModeratorAccount failed:', e);
      return false;
    }
  },

  async deleteModeratorAccount(username: string): Promise<boolean> {
    if (!supabase) return false;
    try {
      const { error } = await supabase.from('moderator_accounts').delete().eq('username', username);
      return !error;
    } catch (e) {
      return false;
    }
  },

  // --- PLAYLISTS ---
  async fetchPlaylists(userId?: string): Promise<Playlist[] | null> {
    if (!supabase) return null;
    const key = `playlists:full:${userId || 'anon'}`;
    return dedupeRequest(key, async () => {
      try {
        const filter = userId
          ? `owner_id.eq.${userId},is_public.eq.true,id.eq.liked_${userId}`
          : `is_public.eq.true`;
        const { data, error } = await supabase
          .from('playlists')
          .select('id, name, description, custom_cover, tracks, is_system, owner_id, is_public, creator_name, creator_avatar, saved_by')
          .or(filter)
          .order('id', { ascending: true });
        if (error) {
          console.warn('Supabase fetchPlaylists error:', error.message);
          return null;
        }
        return (data || []).map((row: any) => ({
          id: row.id,
          name: row.name,
          description: row.description,
          customCover: row.custom_cover || row.customCover || row.cover || undefined,
          tracks: row.tracks || [],
          isSystem: row.is_system ?? row.isSystem ?? false,
          ownerId: row.owner_id || row.ownerId || undefined,
          isPublic: row.is_public ?? row.isPublic ?? false,
          creatorName: row.creator_name || row.creatorName || undefined,
          creatorAvatar: row.creator_avatar || row.creatorAvatar || undefined,
          savedBy: row.saved_by || row.savedBy || []
        }));
      } catch (e) {
        console.warn('Supabase fetchPlaylists failed:', e);
        return null;
      }
    });
  },

  async syncPlaylistCatalog(
    cachedPlaylists: Playlist[],
    cachedCursor: number,
    userId?: string,
    force = false
  ): Promise<{ playlists: Playlist[]; cursor: number; changed: boolean } | null> {
    if (!supabase) return null;

    const syncTimestampKey = `huevify_sync_playlists_at_${userId || 'anon'}`;
    const lastSync = StorageService.load<number>(syncTimestampKey, 0);
    const cacheTtl = cachedCursor > 0 ? 15 * 60 * 1000 : 60 * 60 * 1000;
    if (!force && cachedPlaylists.length > 0 && Date.now() - lastSync < cacheTtl) {
      return { playlists: cachedPlaylists, cursor: cachedCursor, changed: false };
    }

    return dedupeRequest(`playlists:sync:${cachedCursor}:${userId || 'anon'}`, async () => {
      try {
        const [oldestResult, changesResult] = await Promise.all([
          supabase
            .from('catalog_change_log')
            .select('event_id')
            .eq('entity_type', 'playlist')
            .order('event_id', { ascending: true })
            .limit(1)
            .maybeSingle(),
          supabase
            .from('catalog_change_log')
            .select('event_id, entity_id, op')
            .eq('entity_type', 'playlist')
            .gt('event_id', cachedCursor)
            .order('event_id', { ascending: true })
            .range(0, RELEASE_CHANGE_PAGE_SIZE)
        ]);

        if (oldestResult.error || changesResult.error) {
          const full = await this.fetchPlaylists(userId);
          if (!full) return null;
          StorageService.save(syncTimestampKey, Date.now());
          return { playlists: full, cursor: cachedCursor, changed: true };
        }

        const oldestId = Number(oldestResult.data?.event_id || 0);
        const changes = changesResult.data || [];
        const mustReconcile = cachedCursor <= 0 ||
          !cachedPlaylists.length ||
          !oldestId ||
          cachedCursor < oldestId - 1 ||
          changes.length > RELEASE_CHANGE_PAGE_SIZE;

        if (mustReconcile) {
          const playlists = await this.fetchPlaylists(userId);
          if (!playlists) return null;
          let cursor = changes.length > 0
            ? Math.max(...changes.map((c: any) => Number(c.event_id) || 0))
            : cachedCursor;
          if (changes.length > RELEASE_CHANGE_PAGE_SIZE) {
            const { data: latestRow } = await supabase
              .from('catalog_change_log')
              .select('event_id')
              .eq('entity_type', 'playlist')
              .order('event_id', { ascending: false })
              .limit(1)
              .maybeSingle();
            if (latestRow?.event_id) cursor = Number(latestRow.event_id) || cursor;
          }
          StorageService.save(syncTimestampKey, Date.now());
          return { playlists, cursor, changed: true };
        }

        if (changes.length === 0) {
          StorageService.save(syncTimestampKey, Date.now());
          return { playlists: cachedPlaylists, cursor: cachedCursor, changed: false };
        }

        const lastOpById = new Map<string, string>();
        changes.forEach((c: any) => {
          const id = String(c.entity_id || '');
          if (id) lastOpById.set(id, String(c.op || '').toUpperCase());
        });

        // Filter changed IDs locally against obviously foreign private liked_ playlists to skip useless fetches
        const relevantChangedIds = Array.from(lastOpById.keys()).filter(id => {
          if (!id.startsWith('liked_')) return true;
          return Boolean(userId && id === `liked_${userId}`);
        });

        const resultById = new Map(cachedPlaylists.map(p => [p.id, p]));
        lastOpById.forEach((op, id) => {
          if (op === 'DELETE') resultById.delete(id);
        });

        if (relevantChangedIds.length > 0) {
          const filter = userId
            ? `owner_id.eq.${userId},is_public.eq.true,id.eq.liked_${userId}`
            : `is_public.eq.true`;
          const { data, error } = await supabase
            .from('playlists')
            .select('id, name, description, custom_cover, tracks, is_system, owner_id, is_public, creator_name, creator_avatar, saved_by')
            .in('id', relevantChangedIds)
            .or(filter);

          if (error) {
            console.warn('Supabase changed playlists fetch failed:', error.message);
            return null;
          }

          const fetchedIds = new Set<string>();
          (data || []).forEach((row: any) => {
            fetchedIds.add(row.id);
            resultById.set(row.id, {
              id: row.id,
              name: row.name,
              description: row.description,
              customCover: row.custom_cover || row.customCover || row.cover || undefined,
              tracks: row.tracks || [],
              isSystem: row.is_system ?? row.isSystem ?? false,
              ownerId: row.owner_id || row.ownerId || undefined,
              isPublic: row.is_public ?? row.isPublic ?? false,
              creatorName: row.creator_name || row.creatorName || undefined,
              creatorAvatar: row.creator_avatar || row.creatorAvatar || undefined,
              savedBy: row.saved_by || row.savedBy || []
            });
          });
          // If a previously public playlist became private for another user, remove it
          relevantChangedIds.forEach(id => {
            if (!fetchedIds.has(id) && lastOpById.get(id) === 'UPDATE') {
              const existing = resultById.get(id);
              if (existing && existing.ownerId !== userId) {
                resultById.delete(id);
              }
            }
          });
        }

        StorageService.save(syncTimestampKey, Date.now());
        return {
          playlists: Array.from(resultById.values()),
          cursor: Math.max(...changes.map((c: any) => Number(c.event_id) || 0)),
          changed: true
        };
      } catch (e) {
        console.warn('Supabase playlist catalog sync failed:', e);
        return null;
      }
    });
  },

  async savePlaylist(playlist: Playlist): Promise<boolean> {
    if (!supabase) return false;
    try {
      const row: any = {
        id: playlist.id,
        name: playlist.name,
        description: playlist.description || null,
        custom_cover: playlist.customCover || (playlist as any).custom_cover || null,
        tracks: playlist.tracks || [],
        is_system: playlist.isSystem || false,
        owner_id: playlist.ownerId || (playlist as any).owner_id || null,
        is_public: playlist.isPublic || false,
        creator_name: playlist.creatorName || (playlist as any).creator_name || null,
        creator_avatar: playlist.creatorAvatar || (playlist as any).creator_avatar || null,
        saved_by: playlist.savedBy || []
      };
      let { error } = await supabase.from('playlists').upsert(row, { onConflict: 'id' });
      if (error) {
        console.warn('Supabase savePlaylist error:', error.message);
        // If custom_cover column does not exist in the database table yet, retry without custom_cover
        if (error.message && (error.message.includes('custom_cover') || error.message.includes('column'))) {
          console.warn('Retrying savePlaylist without custom_cover column...');
          delete row.custom_cover;
          const retry = await supabase.from('playlists').upsert(row, { onConflict: 'id' });
          if (!retry.error) return true;
        }
        return false;
      }
      return true;
    } catch (e) {
      console.warn('Supabase savePlaylist failed:', e);
      return false;
    }
  },

  async deletePlaylist(playlistId: string): Promise<boolean> {
    if (!supabase) return false;
    try {
      const { error } = await supabase.from('playlists').delete().eq('id', playlistId);
      if (error) {
        console.warn('Supabase deletePlaylist error:', error.message);
        return false;
      }
      return true;
    } catch (e) {
      console.warn('Supabase deletePlaylist failed:', e);
      return false;
    }
  },

  // --- USER PREFERENCES ---
  async fetchUserPreferences(userId: string): Promise<any | null> {
    if (!supabase || !userId) return null;
    return dedupeRequest(`user_prefs:${userId}`, async () => {
      try {
        let { data, error } = await supabase
          .from('user_preferences')
          .select('user_id, liked_tracks, liked_album_ids, followed_artists, blocked_artists, blocked_tracks, recently_played, settings')
          .eq('user_id', userId)
          .maybeSingle();
        if (error && (error.code === '42703' || error.code === 'PGRST204' || (error.message && error.message.includes('blocked_')))) {
          const fallback = await supabase
            .from('user_preferences')
            .select('user_id, liked_tracks, liked_album_ids, followed_artists, recently_played, settings')
            .eq('user_id', userId)
            .maybeSingle();
          data = fallback.data as any;
          error = fallback.error;
        }
        if (error) {
          console.warn('Supabase fetchUserPreferences error:', error.message);
          return null;
        }
        if (!data) {
          return {
            likedAlbumIds: [],
            followedArtists: [],
            blockedArtists: [],
            blockedTracks: [],
            recentlyPlayed: [],
            settings: null,
            likedTracks: []
          };
        }
        return {
          likedAlbumIds: data.liked_album_ids || [],
          followedArtists: data.followed_artists || [],
          blockedArtists: (data as any).blocked_artists || [],
          blockedTracks: (data as any).blocked_tracks || [],
          recentlyPlayed: data.recently_played || [],
          settings: data.settings || null,
          likedTracks: data.liked_tracks || data.settings?.liked_tracks || []
        };
      } catch (e) {
        console.warn('Supabase fetchUserPreferences failed:', e);
        return null;
      }
    });
  },

  async saveUserPreferences(userId: string, prefs: {
    likedAlbumIds?: string[];
    followedArtists?: string[];
    blockedArtists?: string[];
    blockedTracks?: string[];
    recentlyPlayed?: any[];
    settings?: any;
    likedTracks?: string[];
  }): Promise<boolean> {
    if (!supabase) return false;
    try {
      const row: Record<string, any> = {
        user_id: userId,
        updated_at: new Date().toISOString()
      };
      if (prefs.likedAlbumIds !== undefined) row.liked_album_ids = prefs.likedAlbumIds;
      if (prefs.followedArtists !== undefined) row.followed_artists = prefs.followedArtists;
      if (prefs.blockedArtists !== undefined) row.blocked_artists = prefs.blockedArtists;
      if (prefs.blockedTracks !== undefined) row.blocked_tracks = prefs.blockedTracks;
      if (prefs.recentlyPlayed !== undefined) row.recently_played = prefs.recentlyPlayed;
      if (prefs.settings !== undefined) {
        const { data: existingRow } = await supabase
          .from('user_preferences')
          .select('settings')
          .eq('user_id', userId)
          .maybeSingle();
        row.settings = {
          ...(existingRow?.settings && typeof existingRow.settings === 'object' ? existingRow.settings : {}),
          ...prefs.settings
        };
      }

      if (prefs.likedTracks !== undefined) {
        row.liked_tracks = prefs.likedTracks;
      }

      let { error } = await supabase.from('user_preferences').upsert(row, { onConflict: 'user_id' });

      // If liked_tracks column does not exist in schema cache (PGRST204), fallback to storing in settings.liked_tracks
      if (error && error.code === 'PGRST204' && row.liked_tracks !== undefined) {
        delete row.liked_tracks;
        let baseSettings = row.settings;
        if (!baseSettings) {
          const { data: existingRow } = await supabase
            .from('user_preferences')
            .select('settings')
            .eq('user_id', userId)
            .maybeSingle();
          baseSettings = existingRow?.settings && typeof existingRow.settings === 'object' ? existingRow.settings : {};
        }
        row.settings = { ...baseSettings, liked_tracks: prefs.likedTracks };
        const retry = await supabase.from('user_preferences').upsert(row, { onConflict: 'user_id' });
        error = retry.error;
      }

      if (error) {
        console.warn('Supabase saveUserPreferences error:', error.message);
        return false;
      }
      return true;
    } catch (e) {
      console.warn('Supabase saveUserPreferences failed:', e);
      return false;
    }
  },

  async saveUserDailyMix(userId: string, dateKey: string, trackIds: string[]): Promise<boolean> {
    if (!supabase || !userId || !dateKey || !Array.isArray(trackIds) || trackIds.length === 0) return false;
    try {
      const { data: existingRow } = await supabase
        .from('user_preferences')
        .select('settings')
        .eq('user_id', userId)
        .maybeSingle();

      const prevSettings =
        existingRow?.settings && typeof existingRow.settings === 'object'
          ? existingRow.settings
          : {};
      const prevDailyMixes =
        prevSettings.dailyMixes && typeof prevSettings.dailyMixes === 'object'
          ? { ...prevSettings.dailyMixes }
          : {};

      const entry = {
        dateKey,
        trackIds,
        version: 2,
        updatedAt: Date.now()
      };
      prevDailyMixes[dateKey] = entry;

      // Retain only the 3 most recent date keys to keep settings compact
      const keptKeys = Object.keys(prevDailyMixes)
        .sort()
        .reverse()
        .slice(0, 3);
      const prunedDailyMixes: Record<string, any> = {};
      keptKeys.forEach(k => {
        prunedDailyMixes[k] = prevDailyMixes[k];
      });

      const nextSettings = {
        ...prevSettings,
        dailyMix: entry,
        dailyMixes: prunedDailyMixes
      };

      const { error } = await supabase.from('user_preferences').upsert(
        {
          user_id: userId,
          settings: nextSettings,
          updated_at: new Date().toISOString()
        },
        { onConflict: 'user_id' }
      );

      if (error) {
        console.warn('Supabase saveUserDailyMix error:', error.message);
        return false;
      }
      return true;
    } catch (e) {
      console.warn('Supabase saveUserDailyMix failed:', e);
      return false;
    }
  },

  // --- DRAFTS ---
  async fetchDrafts(artistId?: string): Promise<ReleaseDraft[] | null> {
    if (!supabase) return null;
    try {
      let query = supabase
        .from('release_drafts')
        .select('id, artist_id, artist_name, title, type, genre, label, covers, additional_main_artists, tracks, release_date, release_time, release_message, last_saved, step, is_editing_original_id, is_announcement, hide_track_metadata, announcement_date, announcement_time, linked_announcement_id, linked_release_id')
        .order('last_saved', { ascending: false });
      if (artistId && artistId !== 'mod' && artistId !== 'unknown') {
        query = query.eq('artist_id', artistId);
      }
      const { data, error } = await query;
      if (error) {
        console.warn('Supabase fetchDrafts error:', error.message);
        return null;
      }
      return (data || []).map((row: any) => ({
        id: row.id,
        artistId: row.artist_id,
        artistName: row.artist_name || '',
        title: row.title || '',
        type: row.type || 'Single',
        genre: row.genre || 'Pop',
        label: row.label || '',
        covers: row.covers || [],
        additionalMainArtists: row.additional_main_artists || [],
        tracks: row.tracks || [],
        releaseDate: row.release_date || '',
        releaseTime: row.release_time || '',
        releaseMessage: row.release_message || '',
        lastSaved: row.last_saved || row.created_at || new Date().toISOString(),
        step: row.step || 1,
        isEditingOriginalId: row.is_editing_original_id || null,
        isAnnouncement: row.is_announcement ?? false,
        hideTrackMetadata: row.hide_track_metadata ?? false,
        announcementDate: row.announcement_date || undefined,
        announcementTime: row.announcement_time || undefined,
        linkedAnnouncementId: row.linked_announcement_id || undefined,
        linkedReleaseId: row.linked_release_id || undefined
      }));
    } catch (e) {
      console.warn('Supabase fetchDrafts failed:', e);
      return null;
    }
  },

  async saveDraft(draft: ReleaseDraft): Promise<boolean> {
    if (!supabase) return false;
    try {
      const row: any = {
        id: draft.id,
        artist_id: draft.artistId,
        artist_name: draft.artistName,
        title: draft.title,
        type: draft.type,
        genre: draft.genre,
        label: draft.label,
        covers: draft.covers || [],
        additional_main_artists: draft.additionalMainArtists || [],
        tracks: draft.tracks || [],
        release_date: draft.releaseDate || '',
        release_time: draft.releaseTime || '',
        release_message: draft.releaseMessage || '',
        last_saved: draft.lastSaved || new Date().toISOString(),
        step: draft.step || 1,
        is_editing_original_id: draft.isEditingOriginalId || null,
        is_announcement: draft.isAnnouncement || false,
        hide_track_metadata: draft.hideTrackMetadata || false,
        announcement_date: draft.announcementDate || null,
        announcement_time: draft.announcementTime || null,
        linked_announcement_id: draft.linkedAnnouncementId || null,
        linked_release_id: draft.linkedReleaseId || null
      };
      let { error } = await supabase.from('release_drafts').upsert(row, { onConflict: 'id' });
      if (error) {
        console.warn('Supabase saveDraft error:', error.message);
        // Fallback retry without announcement columns if not migrated yet
        if (error.message && (error.message.includes('is_announcement') || error.message.includes('column') || error.message.includes('linked_'))) {
          delete row.is_announcement;
          delete row.hide_track_metadata;
          delete row.announcement_date;
          delete row.announcement_time;
          delete row.linked_announcement_id;
          delete row.linked_release_id;
          const retry = await supabase.from('release_drafts').upsert(row, { onConflict: 'id' });
          if (!retry.error) return true;
        }
        return false;
      }
      return true;
    } catch (e) {
      console.warn('Supabase saveDraft failed:', e);
      return false;
    }
  },

  async deleteDraft(draftId: string): Promise<boolean> {
    if (!supabase) return false;
    try {
      const { error } = await supabase.from('release_drafts').delete().eq('id', draftId);
      if (error) {
        console.warn('Supabase deleteDraft error:', error.message);
        return false;
      }
      return true;
    } catch (e) {
      console.warn('Supabase deleteDraft failed:', e);
      return false;
    }
  },

  // --- TRACK PLAYS & ANALYTICS ---
  async fetchTrackPlays(): Promise<Record<string, number> | null> {
    if (!supabase) return null;
    return dedupeRequest('track_plays:full', async () => {
      try {
        const PAGE_SIZE = 1000;
        const map: Record<string, number> = {};
        let maxUpdatedAt = '';
        let maxUpdatedAtMs = 0;
        let from = 0;
        let pageCount = 0;

        while (true) {
          const { data, error } = await supabase
            .from('track_plays')
            .select('track_id, plays, updated_at')
            .order('track_id', { ascending: true })
            .range(from, from + PAGE_SIZE - 1);
          if (error) {
            console.warn('Supabase fetchTrackPlays error:', error.message);
            return null;
          }
          const rows = data || [];
          pageCount += 1;
          rows.forEach((row: any) => {
            if (row.track_id) {
              const nextPlays = Number(row.plays) || 0;
              map[row.track_id] = Math.max(map[row.track_id] || 0, nextPlays);
            }
            if (row.updated_at) {
              const ts = Date.parse(row.updated_at);
              if (Number.isFinite(ts) && ts >= maxUpdatedAtMs) {
                maxUpdatedAtMs = ts;
                maxUpdatedAt = row.updated_at;
              } else if (!maxUpdatedAt) {
                maxUpdatedAt = row.updated_at;
              }
            }
          });
          if (rows.length < PAGE_SIZE) {
            break;
          }
          from += PAGE_SIZE;
        }

        if (maxUpdatedAt) {
          const cursorToSave =
            pageCount > 1 && maxUpdatedAtMs > 2000
              ? new Date(maxUpdatedAtMs - 2000).toISOString()
              : maxUpdatedAt;
          StorageService.save('huevify_track_plays_cursor_v2', cursorToSave);
        }
        return map;
      } catch (e) {
        console.warn('Supabase fetchTrackPlays failed:', e);
        return null;
      }
    });
  },

  async syncTrackPlaysIncremental(
    cachedPlays: Record<string, number>
  ): Promise<{ plays: Record<string, number>; changed: boolean } | null> {
    if (!supabase) return null;
    const cursor = StorageService.load<string>('huevify_track_plays_cursor_v2', '');
    const hasCache = Object.keys(cachedPlays).length > 0;
    if (!cursor || !hasCache) {
      const full = await this.fetchTrackPlays();
      if (!full) return null;
      const merged: Record<string, number> = { ...cachedPlays };
      Object.entries(full).forEach(([tid, count]) => {
        merged[tid] = Math.max(merged[tid] || 0, count);
      });
      return { plays: merged, changed: true };
    }

    return dedupeRequest(`track_plays:delta_v2:${cursor}`, async () => {
      try {
        const PAGE_SIZE = 1000;
        const merged: Record<string, number> = { ...cachedPlays };
        let maxUpdatedAt = cursor;
        let maxUpdatedAtMs = Date.parse(cursor);
        if (!Number.isFinite(maxUpdatedAtMs)) maxUpdatedAtMs = 0;
        let from = 0;
        let totalRows = 0;

        while (true) {
          const { data, error } = await supabase
            .from('track_plays')
            .select('track_id, plays, updated_at')
            .gt('updated_at', cursor)
            .order('updated_at', { ascending: true })
            .order('track_id', { ascending: true })
            .range(from, from + PAGE_SIZE - 1);
          if (error) {
            console.warn('Supabase syncTrackPlaysIncremental error:', error.message);
            return null;
          }
          const rows = data || [];
          totalRows += rows.length;
          rows.forEach((row: any) => {
            if (row.track_id) {
              merged[row.track_id] = Math.max(merged[row.track_id] || 0, Number(row.plays) || 0);
            }
            if (row.updated_at) {
              const ts = Date.parse(row.updated_at);
              if (Number.isFinite(ts) && ts > maxUpdatedAtMs) {
                maxUpdatedAtMs = ts;
                maxUpdatedAt = row.updated_at;
              }
            }
          });
          if (rows.length < PAGE_SIZE) {
            break;
          }
          from += PAGE_SIZE;
        }

        if (totalRows === 0) {
          return { plays: cachedPlays, changed: false };
        }
        StorageService.save('huevify_track_plays_cursor_v2', maxUpdatedAt);
        return { plays: merged, changed: true };
      } catch (e) {
        console.warn('Supabase syncTrackPlaysIncremental failed:', e);
        return null;
      }
    });
  },

async fetchUserListeningHistory(
  userId: string,
  sinceISO?: string,
  limit: number = 5000
): Promise<Array<{ trackId: string; timestamp: number }> | null> {
  if (!supabase || !userId) return null;
  const safeLimit = Math.max(1, Math.min(5000, Math.floor(limit)));
  const cacheKey = `user_history:${userId}:${sinceISO || 'all'}:${safeLimit}`;
  return dedupeRequest(cacheKey, async () => {
    try {
      const candidateUserIds = Array.from(
        new Set(
          [
            userId,
            `user_${userId}`,
            ...(userId.startsWith('user_') ? [userId.slice(5)] : []),
          ].filter(Boolean)
        )
      );
      const pageSize = Math.min(1000, safeLimit);
      const maxPages = Math.ceil(safeLimit / pageSize);
      const results: Array<{ trackId: string; timestamp: number }> = [];

      for (let page = 0; page < maxPages; page++) {
        const from = page * pageSize;
        const to = Math.min(from + pageSize, safeLimit) - 1;
        let query = supabase
          .from('track_play_logs')
          .select('track_id, created_at')
          .in('user_id', candidateUserIds)
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .range(from, to);

        if (sinceISO) {
          query = query.gte('created_at', sinceISO);
        }

        const { data, error } = await query;

        if (error) {
          console.warn('Supabase fetchUserListeningHistory error:', error.message);
          return page === 0 ? null : results;
        }

        const rows = data || [];
        for (const row of rows as any[]) {
          if (!row?.track_id || !row?.created_at) continue;
          const ts = Date.parse(row.created_at);
          if (!Number.isFinite(ts)) continue;
          results.push({ trackId: String(row.track_id), timestamp: ts });
        }

        if (rows.length < to - from + 1 || results.length >= safeLimit) break;
      }

      return results;
    } catch (e) {
      console.warn('Supabase fetchUserListeningHistory failed:', e);
      return null;
    }
  });
},

async fetchUserAllTimeTrackPlayCounts(
  userId: string
): Promise<Record<string, number> | null> {
  if (!supabase || !userId) return null;
  return dedupeRequest(`user_alltime_counts:${userId}`, async () => {
    try {
      const candidateUserIds = Array.from(
        new Set(
          [
            userId,
            `user_${userId}`,
            ...(userId.startsWith('user_') ? [userId.slice(5)] : []),
          ].filter(Boolean)
        )
      );
      const pageSize = 1000;
      const maxPages = 50; // up to 50,000 plays per user
      const counts: Record<string, number> = {};
      let loadedAny = false;

      for (let page = 0; page < maxPages; page++) {
        const from = page * pageSize;
        const to = from + pageSize - 1;
        const { data, error } = await supabase
          .from('track_play_logs')
          .select('track_id')
          .in('user_id', candidateUserIds)
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to);

        if (error) {
          console.warn('Supabase fetchUserAllTimeTrackPlayCounts error:', error.message);
          return page === 0 ? null : (loadedAny ? counts : null);
        }

        const rows = data || [];
        loadedAny = true;
        for (const row of rows as any[]) {
          const tid = row?.track_id ? String(row.track_id) : '';
          if (!tid) continue;
          counts[tid] = (counts[tid] || 0) + 1;
        }

        if (rows.length < pageSize) break;
      }

      return counts;
    } catch (e) {
      console.warn('Supabase fetchUserAllTimeTrackPlayCounts failed:', e);
      return null;
    }
  });
},

  async saveTrackPlays(playsMap: Record<string, number>): Promise<boolean> {
    if (!supabase) return false;
    try {
      const entries = Object.entries(playsMap);
      if (entries.length === 0) return true;

      const rows = entries.map(([track_id, plays]) => ({
        track_id,
        plays: Number(plays) || 0,
        updated_at: new Date().toISOString()
      }));

      // Upsert in chunks of 50
      for (let i = 0; i < rows.length; i += 50) {
        const chunk = rows.slice(i, i + 50);
        const { error } = await supabase.from('track_plays').upsert(chunk, { onConflict: 'track_id' });
        if (error) {
          console.warn('Supabase saveTrackPlays chunk error:', error.message);
        }
      }
      return true;
    } catch (e) {
      console.warn('Supabase saveTrackPlays failed:', e);
      return false;
    }
  },

  async incrementTrackPlay(trackId: string, incrementBy: number = 1, currentBasePlays?: number): Promise<number | null> {
    if (!supabase || !trackId || !trackId.trim()) return null;
    const safeIncrement = Math.max(0, Math.round(Number(incrementBy) || 0));
    const safeBase = Math.max(0, Math.round(Number(currentBasePlays ?? 0) || 0));

    const fallbackUpsert = async (): Promise<number | null> => {
      try {
        const { data: existingRow, error: selectErr } = await supabase
          .from('track_plays')
          .select('plays')
          .eq('track_id', trackId)
          .maybeSingle();

        if (selectErr) {
          console.warn('Supabase incrementTrackPlay fallback select error:', selectErr.message);
          return null;
        }

        const remotePlays = existingRow ? Math.max(0, Number(existingRow.plays) || 0) : 0;
        const nextPlays = Math.max(remotePlays, safeBase) + safeIncrement;

        const { data: upsertedRow, error: upsertErr } = await supabase
          .from('track_plays')
          .upsert(
            {
              track_id: trackId,
              plays: nextPlays,
              updated_at: new Date().toISOString()
            },
            { onConflict: 'track_id' }
          )
          .select('plays')
          .maybeSingle();

        if (upsertErr) {
          console.warn('Supabase incrementTrackPlay fallback upsert error:', upsertErr.message);
          return null;
        }

        const finalPlays = Number(upsertedRow?.plays ?? nextPlays);
        return Number.isFinite(finalPlays) ? finalPlays : nextPlays;
      } catch (fallbackErr) {
        console.warn('Supabase incrementTrackPlay fallback failed:', fallbackErr);
        return null;
      }
    };

    try {
      const { data, error } = await supabase.rpc('increment_track_play', {
        p_track_id: trackId,
        p_increment_by: safeIncrement,
        p_current_base_plays: safeBase
      });

      if (error) {
        console.warn('Supabase incrementTrackPlay RPC error, using fallback upsert:', error.message);
        return await fallbackUpsert();
      }

      const updatedPlays = Number(data);
      if (Number.isFinite(updatedPlays)) {
        return updatedPlays;
      }

      return await fallbackUpsert();
    } catch (e) {
      console.warn('Supabase incrementTrackPlay RPC exception, using fallback upsert:', e);
      return await fallbackUpsert();
    }
  },

  async recordPlayLog(trackId: string, userId: string = 'anonymous', playsCount: number = 1, currentBasePlays?: number, zeroPlays: boolean = false): Promise<number | null> {
    if (!supabase) return null;
    try {
      // Calculate current 21:00 UTC+3 (18:00 UTC) cycle start timestamp
      const nowMs = getGlobalNowMs();
      const now = new Date(nowMs);
      const cycleStart = new Date(now);
      cycleStart.setUTCHours(18, 0, 0, 0); // 18:00 UTC is 21:00 UTC+3
      if (now.getTime() < cycleStart.getTime()) {
        cycleStart.setUTCDate(cycleStart.getUTCDate() - 1);
      }
      const cycleStartISO = cycleStart.toISOString();

      // Anti-stream-farming validation 1: Rate limit - max 1 stream per 60 seconds per user/device
      const oneMinuteAgoISO = new Date(nowMs - 60000).toISOString();
      const { count: recentCount, error: recentErr } = await supabase
        .from('track_play_logs')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', userId || 'anonymous')
        .gte('created_at', oneMinuteAgoISO);

      if (!recentErr && typeof recentCount === 'number' && recentCount > 0) {
        console.info(`[Supabase Stream Filter] User/Device "${userId}" rate limited: logged stream within last 60s. Filtered.`);
        return null;
      }

      // Anti-stream-farming validation 2: check streams recorded since the start of the current 21:00 UTC+3 cycle
      const { count, error: countErr } = await supabase
        .from('track_play_logs')
        .select('*', { count: 'exact', head: true })
        .eq('track_id', trackId)
        .eq('user_id', userId || 'anonymous')
        .gte('created_at', cycleStartISO);

      if (!countErr && typeof count === 'number' && count >= 20) {
        console.info(`[Supabase Stream Filter] User/Device "${userId}" reached 20 streams limit for current cycle (since ${cycleStartISO}) on track ${trackId}. Filtered.`);
        return null;
      }

      const logId = `log_${nowMs}_${Math.random().toString(36).substring(2, 7)}`;
     
      // Explicitly allow plays = 0 for unverified or restricted users without triggering multiplier fallback
      const isZeroPlay = zeroPlays || playsCount === 0;
      const actualIncrement = isZeroPlay
        ? 0
        : (playsCount && playsCount > 1 ? playsCount : Math.floor(Math.random() * (10000 - 100 + 1)) + 100);

      const { error: logErr } = await supabase.from('track_play_logs').insert([{
        id: logId,
        track_id: trackId,
        user_id: userId || 'anonymous',
        plays: actualIncrement,
        created_at: new Date(nowMs).toISOString()
      }]);

      if (logErr) {
        console.warn('Supabase recordPlayLog insert error:', logErr.message);
      }

      if (isZeroPlay) {
        return null;
      }

      // 2. Increment total plays in track_plays table by actualIncrement
      return await this.incrementTrackPlay(trackId, actualIncrement, currentBasePlays);
    } catch (e) {
      console.warn('Supabase recordPlayLog failed:', e);
      return null;
    }
  },

  async fetchDailyPlaysRange(fromISO: string, toISO: string): Promise<Record<string, number> | null> {
    if (!supabase) return null;
    return dedupeRequest(`daily_plays_range:${fromISO}:${toISO}`, async () => {
      try {
        const PAGE_SIZE = 1000;
        const map: Record<string, number> = {};
        let from = 0;

        while (true) {
          const { data, error } = await supabase
            .rpc('fetch_daily_plays_range', {
              p_from: fromISO,
              p_to: toISO
            })
            .order('track_id', { ascending: true })
            .range(from, from + PAGE_SIZE - 1);

          if (error) {
            console.warn('Supabase fetchDailyPlaysRange error:', error.message);
            return null;
          }

          const rows = data || [];
          rows.forEach((row: any) => {
            if (row.track_id) map[row.track_id] = Number(row.total_plays) || 0;
          });
          if (rows.length < PAGE_SIZE) {
            break;
          }
          from += PAGE_SIZE;
        }

        return map;
      } catch (e) {
        console.warn('Supabase fetchDailyPlaysRange failed:', e);
        return null;
      }
    });
  },

  async fetchWeeklyPlaysRange(fromISO: string, toISO: string): Promise<Record<string, number> | null> {
    if (!supabase) return null;
    return dedupeRequest(`weekly_plays_range:${fromISO}:${toISO}`, async () => {
      try {
        const PAGE_SIZE = 1000;
        const map: Record<string, number> = {};
        let from = 0;

        while (true) {
          const { data, error } = await supabase
            .rpc('fetch_weekly_plays_range', {
              p_from: fromISO,
              p_to: toISO
            })
            .order('track_id', { ascending: true })
            .range(from, from + PAGE_SIZE - 1);

          if (error) {
            console.warn('Supabase fetchWeeklyPlaysRange fallback to 7-day range:', error.message);
            // Graceful fallback: aggregate 7 daily 24h slices using fetchDailyPlaysRange
            const startMs = new Date(fromISO).getTime();
            const endMs = new Date(toISO).getTime();
            if (isNaN(startMs) || isNaN(endMs) || endMs <= startMs) return null;
            const DAY_MS = 24 * 60 * 60 * 1000;
            const slices: Array<{ s: string; e: string }> = [];
            for (let cur = startMs; cur < endMs; cur += DAY_MS) {
              slices.push({
                s: new Date(cur).toISOString(),
                e: new Date(Math.min(endMs, cur + DAY_MS)).toISOString()
              });
            }
            const results = await Promise.all(slices.map(sl => this.fetchDailyPlaysRange(sl.s, sl.e)));
            if (results.every(r => r === null)) return null;
            const combined: Record<string, number> = {};
            results.forEach(res => {
              if (!res) return;
              Object.entries(res).forEach(([tid, count]) => {
                combined[tid] = (combined[tid] || 0) + (Number(count) || 0);
              });
            });
            return combined;
          }

          const rows = data || [];
          rows.forEach((row: any) => {
            if (row.track_id) map[row.track_id] = Number(row.total_plays) || 0;
          });
          if (rows.length < PAGE_SIZE) {
            break;
          }
          from += PAGE_SIZE;
        }

        return map;
      } catch (e) {
        console.warn('Supabase fetchWeeklyPlaysRange failed:', e);
        return null;
      }
    });
  },

  async fetchDailyPlaysSince(sinceISO: string): Promise<Record<string, number> | null> {
    if (!supabase) return null;
    return dedupeRequest(`daily_plays_since:${sinceISO}`, async () => {
      try {
        const PAGE_SIZE = 1000;
        const map: Record<string, number> = {};
        let from = 0;

        while (true) {
          const { data, error } = await supabase
            .rpc('fetch_daily_plays_since', {
              p_since: sinceISO
            })
            .order('track_id', { ascending: true })
            .range(from, from + PAGE_SIZE - 1);

          if (error) {
            console.warn('Supabase fetchDailyPlaysSince error:', error.message);
            return null;
          }

          const rows = data || [];
          rows.forEach((row: any) => {
            if (row.track_id) map[row.track_id] = Number(row.total_plays) || 0;
          });
          if (rows.length < PAGE_SIZE) {
            break;
          }
          from += PAGE_SIZE;
        }

        return map;
      } catch (e) {
        console.warn('Supabase fetchDailyPlaysSince failed:', e);
        return null;
      }
    });
  },

  async fetchDailyPlays24h(): Promise<Record<string, number> | null> {
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    return this.fetchDailyPlaysSince(twentyFourHoursAgo);
  },

  async fetchReleasePlayLogs(trackIds?: string[], sinceISO?: string): Promise<Array<{ id: string; track_id: string; user_id?: string; plays: number; created_at: string }> | null> {
    if (!supabase) return null;
    try {
      const PAGE_SIZE = 1000;
      const allRows: Array<{ id: string; track_id: string; user_id?: string; plays: number; created_at: string }> = [];
      let from = 0;

      while (true) {
        let query = supabase
          .from('track_play_logs')
          .select('id, track_id, user_id, plays, created_at')
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, from + PAGE_SIZE - 1);

        if (trackIds && trackIds.length > 0) {
          query = query.in('track_id', trackIds);
        }
        if (sinceISO) {
          query = query.gte('created_at', sinceISO);
        }

        const { data, error } = await query;
        if (error) {
          console.warn('Supabase fetchReleasePlayLogs error:', error.message);
          return null;
        }
        const rows = data || [];
        allRows.push(...rows);
        if (rows.length < PAGE_SIZE) {
          break;
        }
        from += PAGE_SIZE;
      }
      return allRows;
    } catch (e) {
      console.warn('Supabase fetchReleasePlayLogs failed:', e);
      return null;
    }
  },

  async fetchAllPlayLogs(sinceISO?: string): Promise<Array<{ id: string; track_id: string; user_id?: string; plays: number; created_at: string }> | null> {
    return this.fetchReleasePlayLogs(undefined, sinceISO);
  },

  // --- DAILY CHART & SNAPSHOTS ---
  async fetchDailyChart(): Promise<{ chart: DailyChartTrack[]; snapshot: Record<string, number>; lastUpdate: string | null } | null> {
    if (!supabase) return null;
    return dedupeRequest('daily_chart', async () => {
      try {
        const { data, error } = await supabase
          .from('daily_chart')
          .select('track_id, track_data, daily_plays');
        if (error) {
          console.warn('Supabase fetchDailyChart error:', error.message);
          return null;
        }
        if (!data || data.length === 0) return null;

        const chart: DailyChartTrack[] = [];
        let snapshot: Record<string, number> = {};
        let lastUpdate: string | null = null;

        data.forEach((row: any) => {
          if (row.track_id === '__META__') {
            snapshot = row.track_data?.snapshot || {};
            lastUpdate = row.track_data?.lastUpdate || null;
          } else if (row.track_data) {
            chart.push({
              ...row.track_data,
              dailyPlays: Number(row.daily_plays) || Number(row.track_data?.dailyPlays) || 0
            });
          }
        });

        chart.sort((a, b) => (b.dailyPlays || 0) - (a.dailyPlays || 0));

        return { chart, snapshot, lastUpdate };
      } catch (e) {
        console.warn('Supabase fetchDailyChart failed:', e);
        return null;
      }
    });
  },

  async saveDailyChart(chart: DailyChartTrack[], snapshot: Record<string, number>, lastUpdate: string | null): Promise<boolean> {
    if (!supabase) return false;
    try {
      // Clear out all previous chart rows first to avoid lingering old or phantom records
      await supabase.from('daily_chart').delete().neq('track_id', '___NEVER_MATCH___');

      const rows = chart.map(t => ({
        track_id: t.id,
        track_data: t,
        daily_plays: Number(t.dailyPlays) || 0,
        updated_at: new Date().toISOString()
      }));

      rows.push({
        track_id: '__META__',
        track_data: { snapshot, lastUpdate } as any,
        daily_plays: 0,
        updated_at: new Date().toISOString()
      });

      const { error } = await supabase.from('daily_chart').upsert(rows, { onConflict: 'track_id' });
      if (error) {
        console.warn('Supabase saveDailyChart error:', error.message);
        return false;
      }
      return true;
    } catch (e) {
      console.warn('Supabase saveDailyChart failed:', e);
      return false;
    }
  },

  // --- WEEKLY CHART & SNAPSHOTS ---
  async fetchWeeklyChart(): Promise<{ chart: WeeklyChartTrack[]; snapshot: Record<string, number>; lastUpdate: string | null } | null> {
    if (!supabase) return null;
    return dedupeRequest('weekly_chart', async () => {
      try {
        const { data, error } = await supabase
          .from('weekly_chart')
          .select('track_id, track_data, weekly_plays');
        if (error) {
          console.warn('Supabase fetchWeeklyChart error:', error.message);
          return null;
        }
        if (!data || data.length === 0) return null;

        const chart: WeeklyChartTrack[] = [];
        let snapshot: Record<string, number> = {};
        let lastUpdate: string | null = null;

        data.forEach((row: any) => {
          if (row.track_id === '__META__') {
            snapshot = row.track_data?.snapshot || {};
            lastUpdate = row.track_data?.lastUpdate || null;
          } else if (row.track_data) {
            const wPlays = Number(row.weekly_plays) || Number(row.track_data?.weeklyPlays) || Number(row.track_data?.dailyPlays) || 0;
            chart.push({
              ...row.track_data,
              dailyPlays: wPlays,
              weeklyPlays: wPlays
            });
          }
        });

        chart.sort((a, b) => (b.weeklyPlays ?? b.dailyPlays ?? 0) - (a.weeklyPlays ?? a.dailyPlays ?? 0));

        return { chart, snapshot, lastUpdate };
      } catch (e) {
        console.warn('Supabase fetchWeeklyChart failed:', e);
        return null;
      }
    });
  },

  async saveWeeklyChart(chart: WeeklyChartTrack[], snapshot: Record<string, number>, lastUpdate: string | null): Promise<boolean> {
    if (!supabase) return false;
    try {
      await supabase.from('weekly_chart').delete().neq('track_id', '___NEVER_MATCH___');

      const rows = chart.map(t => ({
        track_id: t.id,
        track_data: t,
        weekly_plays: Number(t.weeklyPlays ?? t.dailyPlays) || 0,
        updated_at: new Date().toISOString()
      }));

      rows.push({
        track_id: '__META__',
        track_data: { snapshot, lastUpdate } as any,
        weekly_plays: 0,
        updated_at: new Date().toISOString()
      });

      const { error } = await supabase.from('weekly_chart').upsert(rows, { onConflict: 'track_id' });
      if (error) {
        console.warn('Supabase saveWeeklyChart error:', error.message);
        return false;
      }
      return true;
    } catch (e) {
      console.warn('Supabase saveWeeklyChart failed:', e);
      return false;
    }
  },

  // --- PROFILE EDIT REQUESTS ---
  async fetchProfileEditRequests(): Promise<ProfileEditRequest[] | null> {
    if (!supabase) return null;
    try {
      const { data, error } = await supabase
        .from('profile_edit_requests')
        .select('id, artist_id, artist_name, new_avatar, new_bio, new_artist_pick, status')
        .order('created_at', { ascending: false });
      if (error) {
        console.warn('Supabase fetchProfileEditRequests error:', error.message);
        return null;
      }
      return (data || []).map((row: any) => ({
        id: row.id,
        artistId: row.artist_id,
        artistName: row.artist_name,
        newAvatar: row.new_avatar || undefined,
        newBio: row.new_bio || undefined,
        newArtistPick: row.new_artist_pick || undefined,
        status: row.status as 'PENDING' | 'APPROVED' | 'REJECTED'
      }));
    } catch (e) {
      console.warn('Supabase fetchProfileEditRequests failed:', e);
      return null;
    }
  },

  async saveProfileEditRequest(req: ProfileEditRequest): Promise<boolean> {
    if (!supabase) return false;
    try {
      const row = {
        id: req.id,
        artist_id: req.artistId,
        artist_name: req.artistName,
        new_avatar: req.newAvatar || null,
        new_bio: req.newBio || null,
        new_artist_pick: req.newArtistPick || null,
        status: req.status
      };
      const { error } = await supabase.from('profile_edit_requests').upsert(row, { onConflict: 'id' });
      if (error) {
        console.warn('Supabase saveProfileEditRequest error:', error.message);
        return false;
      }
      return true;
    } catch (e) {
      console.warn('Supabase saveProfileEditRequest failed:', e);
      return false;
    }
  },

  async deleteProfileEditRequest(id: string): Promise<boolean> {
    if (!supabase) return false;
    try {
      const { error } = await supabase.from('profile_edit_requests').delete().eq('id', id);
      return !error;
    } catch (e) {
      console.warn('Supabase deleteProfileEditRequest failed:', e);
      return false;
    }
  },

  // --- ARTIST VERIFICATION REQUESTS ---
  async fetchArtistVerificationRequests(): Promise<ArtistVerificationRequest[] | null> {
    if (!supabase) return null;
    try {
      const { data, error } = await supabase
        .from('artist_verification_requests')
        .select('id, artist_id, artist_name, applicant_role, artist_name_check, proof_method, social_link, verification_code, telegram_username, other_proof_text, additional_info, status, submitted_at, reviewed_at, rejected_at, rejection_reason, criteria_snapshot');
      if (error) {
        // Table might not exist yet if remote hasn't executed migration
        return null;
      }
      return (data || []).map((row: any) => ({
        id: row.id,
        artistId: row.artist_id,
        artistName: row.artist_name,
        applicantRole: row.applicant_role,
        artistNameCheck: row.artist_name_check || row.artist_name,
        proofMethod: row.proof_method,
        socialLink: row.social_link || undefined,
        verificationCode: row.verification_code || undefined,
        telegramUsername: row.telegram_username || undefined,
        otherProofText: row.other_proof_text || undefined,
        additionalInfo: row.additional_info || undefined,
        status: row.status,
        submittedAt: row.submitted_at || row.created_at,
        reviewedAt: row.reviewed_at || undefined,
        rejectedAt: row.rejected_at || undefined,
        rejectionReason: row.rejection_reason || undefined,
        criteriaSnapshot: row.criteria_snapshot || {
          monthlyPlays: 0,
          approvedReleasesCount: 0,
          uniqueListeners: 0,
          hasProfileFilled: false
        }
      }));
    } catch (e) {
      console.warn('Supabase fetchArtistVerificationRequests failed:', e);
      return null;
    }
  },

  async saveArtistVerificationRequest(req: ArtistVerificationRequest): Promise<boolean> {
    if (!supabase) return false;
    try {
      const row = {
        id: req.id,
        artist_id: req.artistId,
        artist_name: req.artistName,
        applicant_role: req.applicantRole,
        artist_name_check: req.artistNameCheck,
        proof_method: req.proofMethod,
        social_link: req.socialLink || null,
        verification_code: req.verificationCode || null,
        telegram_username: req.telegramUsername || null,
        other_proof_text: req.otherProofText || null,
        additional_info: req.additionalInfo || null,
        status: req.status,
        submitted_at: req.submittedAt,
        reviewed_at: req.reviewedAt || null,
        rejected_at: req.rejectedAt || null,
        rejection_reason: req.rejectionReason || null,
        criteria_snapshot: req.criteriaSnapshot
      };
      const { error } = await supabase.from('artist_verification_requests').upsert(row, { onConflict: 'id' });
      if (error) {
        console.warn('Supabase saveArtistVerificationRequest error:', error.message);
        return false;
      }
      return true;
    } catch (e) {
      console.warn('Supabase saveArtistVerificationRequest failed:', e);
      return false;
    }
  },

  async deleteArtistVerificationRequest(id: string): Promise<boolean> {
    if (!supabase) return false;
    try {
      const { error } = await supabase.from('artist_verification_requests').delete().eq('id', id);
      return !error;
    } catch (e) {
      console.warn('Supabase deleteArtistVerificationRequest failed:', e);
      return false;
    }
  },

  // --- SCOPED REALTIME SUBSCRIPTION (Artist Hub / Moderation only) ---
  subscribeToHubChanges(
    options: { isModerator?: boolean; artistId?: string },
    onUpdate: (table: string) => void
  ): (() => void) | null {
    if (!supabase) return null;
    if (!options.isModerator && !options.artistId) return null;

    try {
      const channel = supabase.channel('huevify_hub_realtime');

      if (options.isModerator) {
        channel
          .on('postgres_changes', { event: '*', schema: 'public', table: 'releases' }, () => onUpdate('releases'))
          .on('postgres_changes', { event: '*', schema: 'public', table: 'artist_accounts' }, () => onUpdate('artist_accounts'))
          .on('postgres_changes', { event: '*', schema: 'public', table: 'profile_edit_requests' }, () => onUpdate('profile_edit_requests'))
          .on('postgres_changes', { event: '*', schema: 'public', table: 'artist_verification_requests' }, () => onUpdate('artist_verification_requests'))
          .on('postgres_changes', { event: '*', schema: 'public', table: 'editorial_playlists' }, () => onUpdate('editorial_playlists'))
          .on('postgres_changes', { event: '*', schema: 'public', table: 'editorial_playlist_submissions' }, () => onUpdate('editorial_playlist_submissions'))
          .on('postgres_changes', { event: '*', schema: 'public', table: 'user_verifications' }, () => onUpdate('user_verifications'))
          .on('postgres_changes', { event: '*', schema: 'public', table: 'user_stream_restrictions' }, () => onUpdate('user_stream_restrictions'));
      } else if (options.artistId) {
        const aid = options.artistId;
        channel
          .on('postgres_changes', { event: '*', schema: 'public', table: 'releases', filter: `artist_id=eq.${aid}` }, () => onUpdate('releases'))
          .on('postgres_changes', { event: '*', schema: 'public', table: 'artist_accounts', filter: `id=eq.${aid}` }, () => onUpdate('artist_accounts'))
          .on('postgres_changes', { event: '*', schema: 'public', table: 'profile_edit_requests', filter: `artist_id=eq.${aid}` }, () => onUpdate('profile_edit_requests'))
          .on('postgres_changes', { event: '*', schema: 'public', table: 'artist_verification_requests', filter: `artist_id=eq.${aid}` }, () => onUpdate('artist_verification_requests'))
          .on('postgres_changes', { event: '*', schema: 'public', table: 'release_drafts', filter: `artist_id=eq.${aid}` }, () => onUpdate('release_drafts'))
          .on('postgres_changes', { event: '*', schema: 'public', table: 'editorial_playlists' }, () => onUpdate('editorial_playlists'))
          .on('postgres_changes', { event: '*', schema: 'public', table: 'editorial_playlist_submissions', filter: `artist_id=eq.${aid}` }, () => onUpdate('editorial_playlist_submissions'));
      }

      channel.subscribe();

      return () => {
        supabase?.removeChannel(channel);
      };
    } catch (e) {
      console.warn('Failed to subscribe to Supabase hub realtime changes:', e);
      return null;
    }
  },

  // --- STORAGE (AUDIO, COVERS, AVATARS, PLAYLISTS) ---
  async checkStorageBucket(): Promise<boolean> {
    if (!supabase) return false;
    try {
      const { data, error } = await supabase.storage.getBucket('media');
      if (error || !data) return false;
      return true;
    } catch {
      return false;
    }
  },

  /**
   * Uploads an audio track, image cover, avatar, or playlist cover to Supabase Storage ('media' bucket).
   * Accepts a File, Blob, or base64 data URL string.
   * If already a remote URL (http/https), returns it as-is.
   * Returns the public CDN URL of the uploaded asset, or null if upload fails.
   */
  async uploadMedia(
    source: File | Blob | string,
    folder: 'tracks' | 'covers' | 'avatars' | 'playlists',
    fileNameHint?: string
  ): Promise<string | null> {
    try {
      // If already a remote cloud URL, keep it
      if (typeof source === 'string') {
        if (source.startsWith('http://') || source.startsWith('https://')) {
          return source;
        }
      }

      // Priority 1: Filebase IPFS storage (bypasses Supabase 1GB storage cap)
      if (FilebaseService.isConfigured()) {
        try {
          const filebaseUrl = await FilebaseService.uploadMedia(source, folder, fileNameHint);
          if (filebaseUrl) {
            return filebaseUrl;
          }
        } catch (fbErr) {
          console.warn('[Storage] Filebase upload error, falling back to Supabase:', fbErr);
        }
      }

      if (!supabase) return null;

      if (typeof source === 'string') {
        if (source.startsWith('data:')) {
          const converted = this.dataUrlToBlob(source);
          if (!converted) return null;
          return await this.uploadBlob(converted.blob, folder, fileNameHint, converted.mimeType);
        }
        return null;
      }

      if (source instanceof Blob) {
        const mimeType = source.type || ((source as any).name?.endsWith('.mp3') ? 'audio/mpeg' : 'application/octet-stream');
        return await this.uploadBlob(source, folder, fileNameHint || (source as any).name, mimeType);
      }

      return null;
    } catch (err) {
      console.warn(`Supabase Storage upload to ${folder} error:`, err);
      return null;
    }
  },

  dataUrlToBlob(dataUrl: string): { blob: Blob; mimeType: string } | null {
    try {
      const parts = dataUrl.split(',');
      if (parts.length !== 2) return null;
      const match = parts[0].match(/:(.*?);/);
      const mimeType = match ? match[1] : 'application/octet-stream';
      const binary = atob(parts[1]);
      const array = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        array[i] = binary.charCodeAt(i);
      }
      return { blob: new Blob([array], { type: mimeType }), mimeType };
    } catch (e) {
      console.warn('dataUrlToBlob conversion failed:', e);
      return null;
    }
  },

  async uploadBlob(
    blob: Blob,
    folder: 'tracks' | 'covers' | 'avatars' | 'playlists' | 'cards',
    fileNameHint?: string,
    mimeType?: string
  ): Promise<string | null> {
    if (!supabase) return null;

    // Deduce file extension
    let ext = '';
    if (fileNameHint && fileNameHint.includes('.')) {
      ext = '.' + fileNameHint.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '');
    } else if (mimeType) {
      if (mimeType.includes('mpeg') || mimeType.includes('mp3')) ext = '.mp3';
      else if (mimeType.includes('wav')) ext = '.wav';
      else if (mimeType.includes('ogg')) ext = '.ogg';
      else if (mimeType.includes('flac')) ext = '.flac';
      else if (mimeType.includes('jpeg') || mimeType.includes('jpg')) ext = '.jpg';
      else if (mimeType.includes('png')) ext = '.png';
      else if (mimeType.includes('webp')) ext = '.webp';
      else if (mimeType.includes('gif')) ext = '.gif';
    }

    // Clean base name and ensure valid safe ASCII characters
    const rawName = fileNameHint ? fileNameHint.replace(/\.[^/.]+$/, "") : 'file';
    const cleanName = rawName.toLowerCase().replace(/[^a-z0-9]/g, '_').replace(/^_+|_+$/g, '').substring(0, 24);
    const uniqueId = `${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    const safeExt = ext || '.jpg';
    const filePath = `${folder}/${cleanName || 'item'}_${uniqueId}${safeExt}`;

    const bucketName = 'media';
    let { data, error } = await supabase.storage.from(bucketName).upload(filePath, blob, {
      contentType: mimeType || 'application/octet-stream',
      cacheControl: '31536000',
      upsert: true
    });

    if (error && (error.message?.toLowerCase().includes('bucket') || (error as any).status === 404)) {
      try {
        await supabase.storage.createBucket(bucketName, { public: true });
        const retry = await supabase.storage.from(bucketName).upload(filePath, blob, {
          contentType: mimeType || 'application/octet-stream',
          cacheControl: '31536000',
          upsert: true
        });
        error = retry.error;
      } catch (e) {
        console.warn('Auto create storage bucket failed:', e);
      }
    }

    if (error) {
      console.warn(`Supabase storage upload failed for ${filePath}:`, error.message);
      return null;
    }

    const { data: publicData } = supabase.storage.from(bucketName).getPublicUrl(filePath);
    return publicData.publicUrl;
  },

  extractSupabaseStoragePath(url?: string | null): string | null {
    if (!url || typeof url !== 'string') return null;
    const trimmed = url.trim();
    const match = trimmed.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/media\/([^?#]+)/i);
    if (!match || !match[1]) return null;
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return match[1];
    }
  },

  getMediaCanonicalKey(url?: string | null): string | null {
    if (!url || typeof url !== 'string') return null;
    const trimmed = url.trim();
    if (!trimmed || (!trimmed.startsWith('http://') && !trimmed.startsWith('https://'))) {
      return null;
    }
    const sbPath = this.extractSupabaseStoragePath(trimmed);
    if (sbPath) return `sb:${sbPath}`;
    const fbCid = FilebaseService.extractCidFromUrl(trimmed);
    if (fbCid) return `fb:${fbCid}`;
    return trimmed;
  },

  extractMediaUrlsFromRelease(release?: {
    covers?: string[];
    tracks?: Array<{ fileUrl?: string; url?: string; cover?: string }>;
  } | null): string[] {
    if (!release) return [];
    const urls: string[] = [];
    if (Array.isArray(release.covers)) {
      release.covers.forEach((c) => {
        if (typeof c === 'string' && /^https?:\/\//i.test(c.trim())) {
          urls.push(c.trim());
        }
      });
    }
    if (Array.isArray(release.tracks)) {
      release.tracks.forEach((t) => {
        if (!t) return;
        [t.fileUrl, t.url, t.cover].forEach((u) => {
          if (typeof u === 'string' && /^https?:\/\//i.test(u.trim())) {
            urls.push(u.trim());
          }
        });
      });
    }
    return Array.from(new Set(urls));
  },

  extractMediaUrlsFromDraft(draft?: {
    covers?: string[];
    tracks?: Array<{ fileUrl?: string; url?: string; cover?: string }>;
  } | null): string[] {
    return this.extractMediaUrlsFromRelease(draft);
  },

  async collectActiveMediaReferences(): Promise<{
    activeKeys: Set<string>;
    dbReadSucceeded: boolean;
    errors: string[];
  }> {
    const activeKeys = new Set<string>();
    const errors: string[] = [];
    if (!supabase) {
      return { activeKeys, dbReadSucceeded: false, errors: ['Supabase client is not configured'] };
    }

    const addUrl = (val?: string | null) => {
      const key = this.getMediaCanonicalKey(val);
      if (key) activeKeys.add(key);
    };

    try {
      const [
        releasesRes,
        draftsRes,
        artistsRes,
        usersRes,
        playlistsRes,
        profileEditsRes,
      ] = await Promise.all([
        supabase.from('releases').select('id, covers, tracks'),
        supabase.from('release_drafts').select('id, covers, tracks'),
        supabase.from('artist_accounts').select('id, avatar, artist_pick'),
        supabase.from('users').select('id, avatar'),
        supabase.from('playlists').select('id, custom_cover, creator_avatar'),
        supabase.from('profile_edit_requests').select('id, status, new_avatar'),
      ]);

      if (releasesRes.error) errors.push(`releases: ${releasesRes.error.message}`);
      if (draftsRes.error) errors.push(`release_drafts: ${draftsRes.error.message}`);
      if (artistsRes.error) errors.push(`artist_accounts: ${artistsRes.error.message}`);
      if (usersRes.error) errors.push(`users: ${usersRes.error.message}`);
      if (playlistsRes.error) errors.push(`playlists: ${playlistsRes.error.message}`);
      if (profileEditsRes.error) errors.push(`profile_edit_requests: ${profileEditsRes.error.message}`);

      if (errors.length > 0) {
        return { activeKeys, dbReadSucceeded: false, errors };
      }

      (releasesRes.data || []).forEach((row: any) => {
        this.extractMediaUrlsFromRelease({ covers: row.covers, tracks: row.tracks }).forEach(addUrl);
      });

      (draftsRes.data || []).forEach((row: any) => {
        this.extractMediaUrlsFromDraft({ covers: row.covers, tracks: row.tracks }).forEach(addUrl);
      });

      (artistsRes.data || []).forEach((row: any) => {
        addUrl(row.avatar);
        if (row.artist_pick) {
          try {
            const pick = typeof row.artist_pick === 'string' ? JSON.parse(row.artist_pick) : row.artist_pick;
            if (pick && typeof pick === 'object') {
              addUrl(pick.image);
              addUrl(pick.cover);
            }
          } catch {
            // ignore non-JSON artist_pick
          }
        }
      });

      (usersRes.data || []).forEach((row: any) => {
        addUrl(row.avatar);
      });

      (playlistsRes.data || []).forEach((row: any) => {
        addUrl(row.custom_cover);
        addUrl(row.creator_avatar);
      });

      (profileEditsRes.data || []).forEach((row: any) => {
        if (row.status === 'PENDING') {
          addUrl(row.new_avatar);
        }
      });

      return { activeKeys, dbReadSucceeded: true, errors: [] };
    } catch (e: any) {
      errors.push(e?.message || String(e));
      return { activeKeys, dbReadSucceeded: false, errors };
    }
  },

  async processPendingMediaDeletions(): Promise<{
    deletedSupabase: number;
    deletedFilebase: number;
    skippedActive: number;
    failed: Array<{ key: string; error: string }>;
  }> {
    const result = {
      deletedSupabase: 0,
      deletedFilebase: 0,
      skippedActive: 0,
      failed: [] as Array<{ key: string; error: string }>
    };
    if (!supabase) return result;

    const { data: pending, error: pendingError } = await supabase
      .from('pending_media_deletions')
      .select('id, storage_type, object_key, url, attempts')
      .lte('next_retry_at', new Date().toISOString())
      .order('next_retry_at', { ascending: true })
      .limit(50);
    if (pendingError) {
      result.failed.push({ key: 'pending_media_deletions', error: pendingError.message });
      return result;
    }
    if (!pending || pending.length === 0) return result;

    const references = await this.collectActiveMediaReferences();
    if (!references.dbReadSucceeded) {
      result.failed.push({ key: 'active-media-references', error: references.errors.join('; ') });
      return result;
    }

    for (const item of pending as Array<{
      id: string;
      storage_type: string;
      object_key: string;
      url?: string | null;
      attempts: number;
    }>) {
      const storageType = item.storage_type === 'supabase' ? 'supabase' : 'filebase';
      const canonicalKey = `${storageType === 'supabase' ? 'sb' : 'fb'}:${item.object_key}`;
      if (references.activeKeys.has(canonicalKey)) {
        const { error } = await supabase.from('pending_media_deletions').delete().eq('id', item.id);
        if (error) result.failed.push({ key: item.object_key, error: error.message });
        else result.skippedActive++;
        continue;
      }

      let deleteError: string | null = null;
      try {
        if (storageType === 'supabase') {
          const { error } = await supabase.storage.from('media').remove([item.object_key]);
          if (error) deleteError = error.message;
        } else {
          const url = item.url || `https://ipfs.filebase.io/ipfs/${item.object_key}`;
          const response = await FilebaseService.deleteByUrl(url);
          if (!response.deleted && !response.error?.includes('Object key not found for CID')) {
            deleteError = response.error || 'Filebase delete failed';
          }
        }
      } catch (error) {
        deleteError = error instanceof Error ? error.message : String(error);
      }

      if (deleteError) {
        const attempts = (Number(item.attempts) || 0) + 1;
        const delayMinutes = Math.min(24 * 60, 5 * Math.pow(2, Math.min(attempts - 1, 8)));
        const { error } = await supabase
          .from('pending_media_deletions')
          .update({
            attempts,
            last_error: deleteError,
            next_retry_at: new Date(Date.now() + delayMinutes * 60 * 1000).toISOString()
          })
          .eq('id', item.id);
        result.failed.push({
          key: item.object_key,
          error: error ? `${deleteError}; retry scheduling failed: ${error.message}` : deleteError
        });
        continue;
      }

      const { error } = await supabase.from('pending_media_deletions').delete().eq('id', item.id);
      if (error) {
        result.failed.push({ key: item.object_key, error: `Media deleted, queue cleanup failed: ${error.message}` });
      } else if (storageType === 'supabase') {
        result.deletedSupabase++;
      } else {
        result.deletedFilebase++;
      }
    }
    return result;
  },

  async deleteUnusedMediaUrls(candidateUrls: string[]): Promise<{
    deletedSupabase: number;
    deletedFilebase: number;
    skippedActive: number;
    errors: string[];
  }> {
    const result = {
      deletedSupabase: 0,
      deletedFilebase: 0,
      skippedActive: 0,
      errors: [] as string[],
    };

    if (!candidateUrls || candidateUrls.length === 0) return result;
    const client = supabase;
    if (!client) {
      result.errors.push('Supabase is not configured; media cleanup was skipped.');
      result.skippedActive = candidateUrls.length;
      return result;
    }

    // Deduplicate candidate URLs by canonical key
    const uniqueByKey = new Map<string, string>();
    candidateUrls.forEach((raw) => {
      if (!raw || typeof raw !== 'string') return;
      const url = raw.trim();
      const key = this.getMediaCanonicalKey(url);
      if (!key) return;
      if (!key.startsWith('sb:') && !key.startsWith('fb:')) return;
      if (!uniqueByKey.has(key)) {
        uniqueByKey.set(key, url);
      }
    });

    if (uniqueByKey.size === 0) return result;

    const { activeKeys, dbReadSucceeded, errors } = await this.collectActiveMediaReferences();
    if (!dbReadSucceeded) {
      result.errors.push(...errors);
      result.skippedActive = uniqueByKey.size;
      console.warn('[Storage Cleanup] Aborted media cleanup because active DB references could not be read:', errors);
      return result;
    }

    const supabasePaths: string[] = [];
    const filebaseUrls: string[] = [];

    uniqueByKey.forEach((url, key) => {
      if (activeKeys.has(key)) {
        result.skippedActive++;
        return;
      }
      if (key.startsWith('sb:')) {
        supabasePaths.push(key.slice(3));
      } else if (key.startsWith('fb:')) {
        filebaseUrls.push(url);
      }
    });

    const inactiveUrls = Array.from(uniqueByKey.entries())
      .filter(([key]) => !activeKeys.has(key))
      .map(([, url]) => url);
    if (!(await this.enqueuePendingMediaDeletions(inactiveUrls))) {
      result.errors.push('Media deletion was not started because the retry queue could not be persisted.');
      result.skippedActive += inactiveUrls.length;
      return result;
    }

    // Delete from Supabase Storage ('media')
    if (supabase && supabasePaths.length > 0) {
      const batchSize = 20;
      for (let i = 0; i < supabasePaths.length; i += batchSize) {
        const batch = supabasePaths.slice(i, i + batchSize);
        try {
          const { error } = await client.storage.from('media').remove(batch);
          if (error) {
            result.errors.push(`Supabase remove error: ${error.message}`);
          } else {
            result.deletedSupabase += batch.length;
            const { error: queueError } = await client
              .from('pending_media_deletions')
              .delete()
              .eq('storage_type', 'supabase')
              .in('object_key', batch);
            if (queueError) result.errors.push(`Supabase deletion queue cleanup error: ${queueError.message}`);
          }
        } catch (err: any) {
          result.errors.push(`Supabase remove exception: ${err?.message || String(err)}`);
        }
      }
    }

    // Delete from Filebase S3 (unpins CID)
    if (FilebaseService.isConfigured() && filebaseUrls.length > 0) {
      for (const fbUrl of filebaseUrls) {
        const res = await FilebaseService.deleteByUrl(fbUrl);
        if (res.deleted) {
          result.deletedFilebase++;
          const cid = FilebaseService.extractCidFromUrl(fbUrl);
          if (cid) {
            const { error: queueError } = await client
              .from('pending_media_deletions')
              .delete()
              .eq('storage_type', 'filebase')
              .eq('object_key', cid);
            if (queueError) result.errors.push(`Filebase deletion queue cleanup error: ${queueError.message}`);
          }
        } else if (res.error && !res.error.includes('not found')) {
          result.errors.push(`Filebase delete (${fbUrl}): ${res.error}`);
        }
      }
    }

    if (result.deletedSupabase > 0 || result.deletedFilebase > 0) {
      console.info(
        `[Storage Cleanup] Removed ${result.deletedSupabase} Supabase file(s) and ${result.deletedFilebase} Filebase file(s) (skipped ${result.skippedActive} still-referenced file(s)).`
      );
    }

    return result;
  },

  async listAllSupabaseMediaObjects(): Promise<Array<{ key: string; url: string; size: number; lastModified?: string }>> {
    if (!supabase) return [];
    const files: Array<{ key: string; url: string; size: number; lastModified?: string }> = [];
    const queue: string[] = [''];

    while (queue.length > 0) {
      const folder = queue.shift()!;
      let offset = 0;
      const limit = 1000;

      while (true) {
        const { data, error } = await supabase.storage.from('media').list(folder, {
          limit,
          offset,
          sortBy: { column: 'name', order: 'asc' },
        });
        if (error) {
          throw new Error(`Supabase list(${folder || 'root'}) failed: ${error.message}`);
        }
        const entries = data || [];
        for (const item of entries) {
          if (!item.name || item.name === '.emptyFolderPlaceholder') continue;
          const fullPath = folder ? `${folder}/${item.name}` : item.name;
          if (!item.id) {
            queue.push(fullPath);
          } else {
            const { data: publicData } = supabase.storage.from('media').getPublicUrl(fullPath);
            files.push({
              key: fullPath,
              url: publicData.publicUrl,
              size: Number((item.metadata as any)?.size) || 0,
              lastModified: item.updated_at || item.created_at || undefined,
            });
          }
        }
        if (entries.length < limit) break;
        offset += limit;
      }
    }

    return files;
  },

  async scanOrphanedMedia(): Promise<OrphanScanResult> {
    const emptyRes: OrphanScanResult = {
      success: false,
      orphans: [],
      supabaseTotalCount: 0,
      supabaseOrphanCount: 0,
      supabaseOrphanBytes: 0,
      filebaseTotalCount: 0,
      filebaseOrphanCount: 0,
      filebaseOrphanBytes: 0,
      activeReferenceCount: 0,
    };

    if (!supabase) {
      return { ...emptyRes, error: 'Supabase не подключён' };
    }

    try {
      const { activeKeys, dbReadSucceeded, errors } = await this.collectActiveMediaReferences();
      if (!dbReadSucceeded) {
        return {
          ...emptyRes,
          error: `Не удалось прочитать активные ссылки из БД: ${errors.join(', ')}`,
        };
      }

      const [sbObjects, fbObjects] = await Promise.all([
        this.listAllSupabaseMediaObjects(),
        FilebaseService.isConfigured() ? FilebaseService.listAllObjects(true) : Promise.resolve([]),
      ]);

      const orphans: OrphanMediaItem[] = [];
      let supabaseOrphanCount = 0;
      let supabaseOrphanBytes = 0;
      let filebaseOrphanCount = 0;
      let filebaseOrphanBytes = 0;

      for (const obj of sbObjects) {
        const canonical = `sb:${obj.key}`;
        if (!activeKeys.has(canonical)) {
          orphans.push({
            storage: 'supabase',
            key: obj.key,
            url: obj.url,
            size: obj.size,
            lastModified: obj.lastModified,
          });
          supabaseOrphanCount++;
          supabaseOrphanBytes += obj.size;
        }
      }

      for (const obj of fbObjects) {
        if (!obj.cid) continue; // skip if HeadObject didn't return a CID safely
        const canonical = `fb:${obj.cid}`;
        if (!activeKeys.has(canonical)) {
          orphans.push({
            storage: 'filebase',
            key: obj.key,
            cid: obj.cid,
            url: `https://ipfs.filebase.io/ipfs/${obj.cid}`,
            size: obj.size,
            lastModified: obj.lastModified,
          });
          filebaseOrphanCount++;
          filebaseOrphanBytes += obj.size;
        }
      }

      orphans.sort((a, b) => b.size - a.size);

      return {
        success: true,
        orphans,
        supabaseTotalCount: sbObjects.length,
        supabaseOrphanCount,
        supabaseOrphanBytes,
        filebaseTotalCount: fbObjects.length,
        filebaseOrphanCount,
        filebaseOrphanBytes,
        activeReferenceCount: activeKeys.size,
      };
    } catch (e: any) {
      return {
        ...emptyRes,
        error: e?.message || String(e),
      };
    }
  },

  async deleteOrphanedMedia(
    orphans: OrphanMediaItem[],
    onProgress?: (done: number, total: number) => void
  ): Promise<OrphanCleanupResult> {
    const result: OrphanCleanupResult = {
      deletedSupabaseCount: 0,
      deletedSupabaseBytes: 0,
      deletedFilebaseCount: 0,
      deletedFilebaseBytes: 0,
      skippedActiveCount: 0,
      failed: [],
    };

    if (!supabase || orphans.length === 0) return result;

    // Fresh DB re-check right before deleting
    const { activeKeys, dbReadSucceeded, errors } = await this.collectActiveMediaReferences();
    if (!dbReadSucceeded) {
      throw new Error(`Очистка отменена из-за ошибки чтения БД: ${errors.join(', ')}`);
    }

    const safeSupabase: OrphanMediaItem[] = [];
    const safeFilebase: OrphanMediaItem[] = [];

    for (const item of orphans) {
      const canonical =
        item.storage === 'supabase'
          ? `sb:${item.key}`
          : item.cid
          ? `fb:${item.cid}`
          : this.getMediaCanonicalKey(item.url);

      if (canonical && activeKeys.has(canonical)) {
        result.skippedActiveCount++;
        continue;
      }

      if (item.storage === 'supabase') safeSupabase.push(item);
      else safeFilebase.push(item);
    }

    const total = safeSupabase.length + safeFilebase.length;
    let done = 0;
    onProgress?.(0, total);

    const batchSize = 20;
    for (let i = 0; i < safeSupabase.length; i += batchSize) {
      const batch = safeSupabase.slice(i, i + batchSize);
      try {
        const { error } = await supabase.storage.from('media').remove(batch.map((b) => b.key));
        if (error) {
          batch.forEach((item) => result.failed.push({ item, error: error.message }));
        } else {
          result.deletedSupabaseCount += batch.length;
          result.deletedSupabaseBytes += batch.reduce((acc, item) => acc + item.size, 0);
        }
      } catch (err: any) {
        batch.forEach((item) => result.failed.push({ item, error: err?.message || String(err) }));
      }
      done += batch.length;
      onProgress?.(done, total);
    }

    for (const item of safeFilebase) {
      try {
        const ok = await FilebaseService.deleteObjectByKey(item.key);
        if (ok) {
          result.deletedFilebaseCount++;
          result.deletedFilebaseBytes += item.size;
        } else {
          result.failed.push({ item, error: 'Не удалось удалить объект из Filebase' });
        }
      } catch (err: any) {
        result.failed.push({ item, error: err?.message || String(err) });
      }
      done++;
      onProgress?.(done, total);
    }

    return result;
  },

  async fetchAudioCompressionQueue(
    targetStorage: 'both' | 'supabase' | 'filebase' = 'both'
  ): Promise<AudioCompressionCandidate[]> {
    if (!supabase) throw new Error('Supabase не подключён');

    const [releasesRes, draftsRes, fullPlaysMap] = await Promise.all([
      supabase.from('releases').select('id, artist_name, title, covers, tracks'),
      supabase.from('release_drafts').select('id, artist_name, title, covers, tracks'),
      this.fetchTrackPlays(),
    ]);

    if (releasesRes.error) throw new Error(`releases: ${releasesRes.error.message}`);
    if (draftsRes.error) throw new Error(`release_drafts: ${draftsRes.error.message}`);
    if (!fullPlaysMap) throw new Error('track_plays: failed to load plays');

    const playsMap = new Map<string, number>(Object.entries(fullPlaysMap));

    const resolvePlays = (trk: any, releaseId: string, idx: number): number => {
      const candidates = [
        trk?.id,
        `dist_trk_${releaseId}_${idx}`,
        trk?.existingHueq,
        trk?.generatedHueq,
        ...(Array.isArray(trk?.legacyIds) ? trk.legacyIds : []),
      ].filter(Boolean);

      let maxPlays = Number(trk?.plays) || 0;
      for (const id of candidates) {
        const keyStr = String(id);
        const val = playsMap.get(keyStr) ?? playsMap.get(keyStr.toUpperCase()) ?? 0;
        if (val > maxPlays) maxPlays = val;
      }
      return maxPlays;
    };

    const grouped = new Map<string, AudioCompressionCandidate>();

    const register = (sourceType: 'release' | 'draft', row: any, trk: any, idx: number) => {
      const rawUrl = (trk?.fileUrl || trk?.url || '').trim();
      if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return;

      const cKey = this.getMediaCanonicalKey(rawUrl);
      if (!cKey) return;
      const storage: 'supabase' | 'filebase' | null = cKey.startsWith('sb:')
        ? 'supabase'
        : cKey.startsWith('fb:')
        ? 'filebase'
        : null;

      if (!storage) return;
      if (targetStorage !== 'both' && storage !== targetStorage) return;

      const plays = sourceType === 'release' ? resolvePlays(trk, row.id, idx) : 0;
      const hueq = (trk?.existingHueq || trk?.generatedHueq || '').trim().toUpperCase() || undefined;
      const cover = (Array.isArray(row.covers) && row.covers[0]) || trk?.cover || undefined;

      let entry = grouped.get(cKey);
      if (!entry) {
        entry = {
          canonicalKey: cKey,
          url: rawUrl,
          storage,
          plays,
          artistName: trk?.artist || row.artist_name || 'Unknown Artist',
          releaseTitle: row.title || 'Без названия',
          trackTitle: trk?.title || 'Без названия',
          trackId: trk?.id || `dist_trk_${row.id}_${idx}`,
          hueq,
          cover,
          releaseIds: [],
          draftIds: [],
        };
        grouped.set(cKey, entry);
      }

      if (plays > entry.plays) entry.plays = plays;
      if (sourceType === 'release' && !entry.releaseIds.includes(row.id)) {
        entry.releaseIds.push(row.id);
      } else if (sourceType === 'draft' && !entry.draftIds.includes(row.id)) {
        entry.draftIds.push(row.id);
      }
    };

    (releasesRes.data || []).forEach((rel: any) => {
      const trks = Array.isArray(rel.tracks) ? rel.tracks : [];
      trks.forEach((trk: any, idx: number) => register('release', rel, trk, idx));
    });

    (draftsRes.data || []).forEach((draft: any) => {
      const trks = Array.isArray(draft.tracks) ? draft.tracks : [];
      trks.forEach((trk: any, idx: number) => register('draft', draft, trk, idx));
    });

    return Array.from(grouped.values()).sort((a, b) => {
      if (a.plays !== b.plays) return a.plays - b.plays;
      return `${a.artistName} - ${a.trackTitle}`.localeCompare(`${b.artistName} - ${b.trackTitle}`);
    });
  },

  async uploadCompressedTrackToStorage(
    blob: Blob,
    targetStorage: 'supabase' | 'filebase',
    titleHint: string,
    bitrateKbps: number
  ): Promise<string | null> {
    const safeHint = `${titleHint || 'track'}_${bitrateKbps}k.mp3`;
    if (targetStorage === 'filebase' && FilebaseService.isConfigured()) {
      return await FilebaseService.uploadBlob(blob, 'tracks', safeHint, 'audio/mpeg');
    }
    return await this.uploadBlob(blob, 'tracks', safeHint, 'audio/mpeg');
  },

  async replaceTrackAudioUrlAndCleanup(
    oldUrl: string,
    canonicalOldKey: string,
    oldStorage: 'supabase' | 'filebase',
    newUrl: string
  ): Promise<{ updatedReleaseIds: string[]; updatedDraftIds: string[]; oldFileDeleted: boolean }> {
    if (!supabase) throw new Error('Supabase не подключён');

    // Verify newUrl is reachable before changing DB
    const checkRes = await fetch(newUrl, { headers: { Range: 'bytes=0-1023' } });
    if (!checkRes.ok && checkRes.status !== 206) {
      throw new Error(`Новый файл недоступен (${checkRes.status})`);
    }

    const updatedReleaseIds: string[] = [];
    const updatedDraftIds: string[] = [];

    const [relRes, draftRes] = await Promise.all([
      supabase.from('releases').select('id, tracks'),
      supabase.from('release_drafts').select('id, tracks'),
    ]);

    if (relRes.error) throw new Error(`releases select: ${relRes.error.message}`);
    if (draftRes.error) throw new Error(`release_drafts select: ${draftRes.error.message}`);

    for (const rel of relRes.data || []) {
      const trks = Array.isArray(rel.tracks) ? rel.tracks : [];
      let touched = false;
      const nextTracks = trks.map((t: any) => {
        if (!t) return t;
        const keyA = t.fileUrl ? this.getMediaCanonicalKey(t.fileUrl) : null;
        const keyB = t.url ? this.getMediaCanonicalKey(t.url) : null;
        if (keyA === canonicalOldKey || keyB === canonicalOldKey) {
          touched = true;
          const next = { ...t };
          if (t.fileUrl && keyA === canonicalOldKey) next.fileUrl = newUrl;
          if (t.url && keyB === canonicalOldKey) next.url = newUrl;
          return next;
        }
        return t;
      });

      if (touched) {
        const { data: updData, error: updErr } = await supabase
          .from('releases')
          .update({ tracks: nextTracks })
          .eq('id', rel.id)
          .select('id');
        if (updErr) {
          throw new Error(`Ошибка обновления релиза ${rel.id}: ${updErr.message}`);
        }
        if (!updData || updData.length === 0) {
          throw new Error(`Релиз ${rel.id} не обновился в БД — старый файл не удалён`);
        }
        updatedReleaseIds.push(rel.id);
      }
    }

    for (const draft of draftRes.data || []) {
      const trks = Array.isArray(draft.tracks) ? draft.tracks : [];
      let touched = false;
      const nextTracks = trks.map((t: any) => {
        if (!t) return t;
        const keyA = t.fileUrl ? this.getMediaCanonicalKey(t.fileUrl) : null;
        const keyB = t.url ? this.getMediaCanonicalKey(t.url) : null;
        if (keyA === canonicalOldKey || keyB === canonicalOldKey) {
          touched = true;
          const next = { ...t };
          if (t.fileUrl && keyA === canonicalOldKey) next.fileUrl = newUrl;
          if (t.url && keyB === canonicalOldKey) next.url = newUrl;
          return next;
        }
        return t;
      });

      if (touched) {
        const { data: updData, error: updErr } = await supabase
          .from('release_drafts')
          .update({ tracks: nextTracks })
          .eq('id', draft.id)
          .select('id');
        if (updErr) {
          throw new Error(`Ошибка обновления черновика ${draft.id}: ${updErr.message}`);
        }
        if (!updData || updData.length === 0) {
          throw new Error(`Черновик ${draft.id} не обновился в БД — старый файл не удалён`);
        }
        updatedDraftIds.push(draft.id);
      }
    }

    // Now safely delete old heavy original from its storage
    let oldFileDeleted = false;
    if (oldStorage === 'supabase') {
      const sbPath = this.extractSupabaseStoragePath(oldUrl);
      if (sbPath) {
        const { error: rmErr } = await supabase.storage.from('media').remove([sbPath]);
        oldFileDeleted = !rmErr;
      }
    } else if (oldStorage === 'filebase' && FilebaseService.isConfigured()) {
      const rmRes = await FilebaseService.deleteByUrl(oldUrl);
      oldFileDeleted = rmRes.deleted;
    }

    return { updatedReleaseIds, updatedDraftIds, oldFileDeleted };
  },

  // --- TRACK LYRICS (Live synced lyrics table) ---
  async fetchLyricsByHueq(hueq: string): Promise<{ lyrics?: string; syncedLyrics?: LyricsLine[] } | null> {
    return this.fetchLyrics({ hueq });
  },

  async fetchLyricsByTrackId(trackId: string): Promise<{ lyrics?: string; syncedLyrics?: LyricsLine[] } | null> {
    return this.fetchLyrics({ trackId });
  },

  async fetchLyrics(query: { hueq?: string; trackId?: string }): Promise<{ lyrics?: string; syncedLyrics?: LyricsLine[] } | null> {
    if (!supabase) return null;
    const rawHueq = query.hueq?.trim();
    const cleanHueq = rawHueq ? rawHueq.toUpperCase() : undefined;
    const cleanTrackId = query.trackId?.trim();
    if (!cleanHueq && !cleanTrackId) return null;

    const cacheKeys = getLyricsCacheKeys({ hueq: cleanHueq, trackId: cleanTrackId });
    const now = Date.now();
    for (const ck of cacheKeys) {
      const mem = lyricsMemoryCache.get(ck);
      if (mem) {
        const ttl = mem.value ? LYRICS_CACHE_HIT_TTL_MS : LYRICS_CACHE_MISS_TTL_MS;
        if (now - mem.cachedAt < ttl) {
          return mem.value;
        }
      }
    }

    const dedupeKey = `lyrics:${cleanHueq || ''}:${cleanTrackId || ''}`;
    return dedupeRequest(dedupeKey, async () => {
      try {
        const filters: string[] = [];
        if (cleanHueq) {
          filters.push(`hueq.eq.${cleanHueq}`);
          if (rawHueq && rawHueq !== cleanHueq) {
            filters.push(`hueq.eq.${rawHueq}`);
          }
        }
        if (cleanTrackId) {
          filters.push(`track_id.eq.${cleanTrackId}`);
        }

        const { data, error } = await supabase
          .from('track_lyrics')
          .select('id, hueq, track_id, lyrics, synced_lyrics')
          .or(filters.join(','))
          .limit(2);

        if (error) {
          console.warn('Supabase fetchLyrics error:', error.message);
          return null;
        }

        const rows = data || [];
        const matched =
          (cleanHueq && rows.find((r: any) => (r.hueq || '').trim().toUpperCase() === cleanHueq && (r.lyrics || r.synced_lyrics))) ||
          (cleanTrackId && rows.find((r: any) => (r.track_id || '').trim() === cleanTrackId && (r.lyrics || r.synced_lyrics))) ||
          rows[0];

        const value = matched && (matched.lyrics || matched.synced_lyrics)
          ? { lyrics: matched.lyrics || undefined, syncedLyrics: matched.synced_lyrics || undefined }
          : null;

        const entry = { cachedAt: Date.now(), value };
        cacheKeys.forEach(ck => lyricsMemoryCache.set(ck, entry));
        return value;
      } catch (e) {
        console.warn('Supabase fetchLyrics failed:', e);
        return null;
      }
    });
  },

  async saveTrackLyrics(data: {
    hueq?: string;
    trackId?: string;
    artistId?: string;
    lyrics?: string;
    syncedLyrics?: LyricsLine[];
  }): Promise<{ success: boolean; error?: string }> {
    if (!supabase) return { success: false, error: 'Supabase is not configured' };
    try {
      const cleanHueq = data.hueq?.trim().toUpperCase() || null;
      const cleanTrackId = data.trackId?.trim() || null;
     
      if (!cleanHueq && !cleanTrackId) {
        console.warn('saveTrackLyrics: Neither hueq nor trackId provided');
        return { success: false, error: 'Neither hueq nor trackId provided' };
      }

      // Invalidate local lyrics cache so updated lyrics appear immediately
      getLyricsCacheKeys({ hueq: cleanHueq || undefined, trackId: cleanTrackId || undefined })
        .forEach(ck => lyricsMemoryCache.delete(ck));

      const row: any = {
        hueq: cleanHueq,
        track_id: cleanTrackId,
        artist_id: data.artistId || null,
        lyrics: data.lyrics || null,
        synced_lyrics: data.syncedLyrics && data.syncedLyrics.length > 0 ? data.syncedLyrics : null,
        updated_at: new Date().toISOString()
      };

      // 1. Direct upsert attempt if hueq is available
      if (cleanHueq) {
        const { error: upsertErr } = await supabase
          .from('track_lyrics')
          .upsert(row, { onConflict: 'hueq' });

        if (!upsertErr) {
          console.log('[Supabase] Successfully upserted track_lyrics for hueq:', cleanHueq);
          return { success: true };
        }
        console.warn('[Supabase] saveTrackLyrics upsert attempt error:', upsertErr.message);
       
        // If RLS blocked it
        if (upsertErr.message?.toLowerCase().includes('row-level security') || upsertErr.code === '42501') {
          return { success: false, error: `RLS policy blocked: ${upsertErr.message}` };
        }
      }

      // 2. Select -> Update / Insert fallback
      let existingId: string | null = null;
      if (cleanHueq) {
        const { data: existing, error: findErr } = await supabase
          .from('track_lyrics')
          .select('id')
          .or(`hueq.eq.${cleanHueq},hueq.eq.${data.hueq?.trim()}`)
          .limit(1)
          .maybeSingle();
       
        if (findErr) {
          console.warn('[Supabase] Find existing track_lyrics error:', findErr.message);
        }
        if (existing?.id) existingId = existing.id;
      }

      if (!existingId && cleanTrackId) {
        const { data: existing } = await supabase
          .from('track_lyrics')
          .select('id')
          .eq('track_id', cleanTrackId)
          .limit(1)
          .maybeSingle();
        if (existing?.id) existingId = existing.id;
      }

      if (existingId) {
        const { error: updateErr } = await supabase
          .from('track_lyrics')
          .update(row)
          .eq('id', existingId);

        if (!updateErr) {
          console.log('[Supabase] Successfully updated track_lyrics (id:', existingId, ')');
          return { success: true };
        }
        console.warn('[Supabase] saveTrackLyrics update error:', updateErr.message);
        return { success: false, error: updateErr.message };
      } else {
        const { error: insertErr } = await supabase
          .from('track_lyrics')
          .insert([row]);

        if (!insertErr) {
          console.log('[Supabase] Successfully inserted track_lyrics for hueq:', cleanHueq);
          return { success: true };
        }
        console.warn('[Supabase] saveTrackLyrics insert error:', insertErr.message);
        return { success: false, error: insertErr.message };
      }
    } catch (e: any) {
      console.warn('[Supabase] saveTrackLyrics exception:', e);
      return { success: false, error: e?.message || String(e) };
    }
  },

  async fetchAllTrackLyrics(): Promise<Record<string, { lyrics?: string; syncedLyrics?: LyricsLine[] }>> {
    if (!supabase) return {};
    try {
      const { data, error } = await supabase
        .from('track_lyrics')
        .select('id, hueq, track_id, lyrics, synced_lyrics');
      if (error) {
        console.warn('Supabase fetchAllTrackLyrics error:', error.message);
        return {};
      }
      const map: Record<string, { lyrics?: string; syncedLyrics?: LyricsLine[] }> = {};
      (data || []).forEach((row: any) => {
        const item = {
          lyrics: row.lyrics || undefined,
          syncedLyrics: row.synced_lyrics || undefined
        };
        if (row.hueq) {
          map[row.hueq] = item;
          map[row.hueq.toUpperCase()] = item;
        }
        if (row.track_id) map[row.track_id] = item;
      });
      return map;
    } catch (e) {
      console.warn('Supabase fetchAllTrackLyrics failed:', e);
      return {};
    }
  },

  // --- HUEVIFY WRAPPED 2026 ---
  async fetchUserWrappedPlayLogs2026(userId: string): Promise<Array<{ trackId: string; timestamp: number }> | null> {
    if (!supabase || !userId) return null;
    return dedupeRequest(`wrapped2026:logs:${userId}`, async () => {
      try {
        const candidateUserIds = Array.from(
          new Set(
            [
              userId,
              `user_${userId}`,
              ...(userId.startsWith('user_') ? [userId.slice(5)] : []),
            ].filter(Boolean)
          )
        );
        const pageSize = 1000;
        const maxPages = 50;
        const results: Array<{ trackId: string; timestamp: number }> = [];

        for (let page = 0; page < maxPages; page++) {
          const from = page * pageSize;
          const to = from + pageSize - 1;
          const { data, error } = await supabase
            .from('track_play_logs')
            .select('track_id, created_at')
            .in('user_id', candidateUserIds)
            .gte('created_at', WRAPPED_PERIOD_START_ISO)
            .lt('created_at', WRAPPED_PERIOD_END_ISO)
            .order('created_at', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to);

          if (error) {
            console.warn('Supabase fetchUserWrappedPlayLogs2026 error:', error.message);
            return page === 0 ? null : results;
          }

          const rows = data || [];
          for (const r of rows) {
            if (!r?.track_id || !r?.created_at) continue;
            const ts = Date.parse(r.created_at);
            if (!Number.isFinite(ts)) continue;
            results.push({ trackId: String(r.track_id), timestamp: ts });
          }

          if (rows.length < pageSize) break;
        }
        return results;
      } catch (e) {
        console.warn('Supabase fetchUserWrappedPlayLogs2026 failed:', e);
        return null;
      }
    });
  },

  async fetchWrapped2026CohortStats(): Promise<Record<string, number> | null> {
    if (!supabase || wrappedCohortRpcAvailable === false) return null;
    return dedupeRequest('wrapped2026:cohort_stats', async () => {
      try {
        const { data, error } = await supabase.rpc('fetch_wrapped_2026_cohort_stats');
        if (error) {
          const msg = `${error.code || ''} ${error.message || ''}`.toLowerCase();
          if (error.code === 'PGRST202' || error.code === '42883' || msg.includes('could not find') || msg.includes('does not exist')) {
            wrappedCohortRpcAvailable = false;
          }
          return null;
        }
        wrappedCohortRpcAvailable = true;
        const map: Record<string, number> = {};
        (data || []).forEach((row: any) => {
          if (row?.sound_status) {
            map[String(row.sound_status)] = Number(row.listener_count) || 0;
          }
        });
        return map;
      } catch {
        return null;
      }
    });
  },

  async fetchWrapped2026Result(userId: string): Promise<Wrapped2026Summary | null> {
    if (!supabase || !userId) return null;
    return dedupeRequest(`wrapped2026:result:${userId}`, async () => {
      try {
        if (wrappedDedicatedTablesAvailable !== false) {
          const { data, error } = await supabase
            .from('wrapped_listener_results')
            .select('summary_data, completed_at')
            .eq('user_id', userId)
            .eq('year', 2026)
            .maybeSingle();

          if (!error && data?.summary_data) {
            wrappedDedicatedTablesAvailable = true;
            const summary = data.summary_data as Wrapped2026Summary;
            if (data.completed_at && !summary.completedAt) {
              summary.completedAt = data.completed_at;
            }
            return summary;
          }
          if (error) {
            const msg = `${error.code || ''} ${error.message || ''}`.toLowerCase();
            if (error.code === 'PGRST205' || error.code === '42P01' || msg.includes('could not find') || msg.includes('does not exist')) {
              wrappedDedicatedTablesAvailable = false;
            }
          } else if (wrappedDedicatedTablesAvailable === null) {
            wrappedDedicatedTablesAvailable = true;
          }
        }

        const prefs = await this.fetchUserPreferences(userId);
        const saved = prefs?.settings?.wrapped_2026;
        if (saved && typeof saved === 'object' && saved.userId === userId && saved.year === 2026) {
          return saved as Wrapped2026Summary;
        }
        return null;
      } catch (e) {
        console.warn('Supabase fetchWrapped2026Result failed:', e);
        return null;
      }
    });
  },

  async saveWrapped2026Result(summary: Wrapped2026Summary): Promise<boolean> {
    if (!supabase || !summary?.userId) return false;
    try {
      let dedicatedOk = false;
      if (wrappedDedicatedTablesAvailable !== false) {
        const { error } = await supabase.from('wrapped_listener_results').upsert(
          {
            id: `wrapped_2026_${summary.userId}`,
            user_id: summary.userId,
            year: 2026,
            sound_status: summary.soundStatus?.primary?.id || null,
            summary_data: summary,
            completed_at: summary.completedAt || null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,year' }
        );
        if (!error) {
          wrappedDedicatedTablesAvailable = true;
          dedicatedOk = true;
          // Persist frozen soundtrack snippet definitions
          await supabase.from('wrapped_soundtrack').upsert(
            {
              id: `wrapped_soundtrack_2026_${summary.userId}`,
              user_id: summary.userId,
              year: 2026,
              snippets: summary.soundtrackSnippets || {},
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'user_id,year' }
          );
        } else {
          const msg = `${error.code || ''} ${error.message || ''}`.toLowerCase();
          if (error.code === 'PGRST205' || error.code === '42P01' || msg.includes('could not find') || msg.includes('does not exist')) {
            wrappedDedicatedTablesAvailable = false;
          }
        }
      }

      // Always mirror cleanly into user_preferences.settings.wrapped_2026 so cross-device persistence works even without dedicated SQL migration
      const { data: existingRow } = await supabase
        .from('user_preferences')
        .select('settings')
        .eq('user_id', summary.userId)
        .maybeSingle();

      const prevSettings =
        existingRow?.settings && typeof existingRow.settings === 'object' ? existingRow.settings : {};

      const { error: prefsErr } = await supabase.from('user_preferences').upsert(
        {
          user_id: summary.userId,
          settings: {
            ...prevSettings,
            wrapped_2026: summary,
          },
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      );

      return dedicatedOk || !prefsErr;
    } catch (e) {
      console.warn('Supabase saveWrapped2026Result failed:', e);
      return false;
    }
  },

  async saveWrapped2026Playlist(
    userId: string,
    displayName: string,
    avatar: string | undefined,
    trackIds: string[],
    coverUrl?: string
  ): Promise<Playlist | null> {
    if (!userId || !Array.isArray(trackIds) || trackIds.length === 0) return null;
    const playlistId = `wrapped_2026_${userId}`;
    const cleanIds = Array.from(new Set(trackIds)).slice(0, 50);
    const playlist: Playlist = {
      id: playlistId,
      name: 'YOUR YEAR IN 50 TRACKS',
      description: 'Huevify Wrapped 2026 — ваши главные 50 треков года',
      customCover: coverUrl,
      tracks: cleanIds,
      isSystem: false,
      ownerId: userId,
      isPublic: false,
      creatorName: displayName,
      creatorAvatar: avatar,
      savedBy: [],
    };

    if (!supabase) return playlist;
    try {
      await this.savePlaylist(playlist);
      if (wrappedDedicatedTablesAvailable !== false) {
        const { error } = await supabase.from('wrapped_listener_playlists').upsert(
          {
            id: `wrapped_pl_2026_${userId}`,
            user_id: userId,
            year: 2026,
            playlist_id: playlistId,
            track_ids: cleanIds,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,year' }
        );
        if (error) {
          const msg = `${error.code || ''} ${error.message || ''}`.toLowerCase();
          if (error.code === 'PGRST205' || error.code === '42P01' || msg.includes('could not find') || msg.includes('does not exist')) {
            wrappedDedicatedTablesAvailable = false;
          }
        }
      }
      return playlist;
    } catch (e) {
      console.warn('Supabase saveWrapped2026Playlist failed:', e);
      return playlist;
    }
  },

  // --- EDITORIAL PLAYLISTS & SUBMISSIONS ---
  async fetchEditorialPlaylists(): Promise<EditorialPlaylist[] | null> {
    if (!supabase) return null;
    return dedupeRequest('editorial_playlists:list', async () => {
      try {
        const { data, error } = await supabase
          .from('editorial_playlists')
          .select('id, slug, name, description, max_tracks, track_ids, accent_theme, display_order, updated_at, created_at')
          .order('display_order', { ascending: true });

        if (error) {
          console.warn('Supabase fetchEditorialPlaylists error:', error.message);
          return null;
        }

        const mapped: EditorialPlaylist[] = (data || []).map((row: any) => ({
          id: String(row.id),
          slug: String(row.slug || row.id),
          name: String(row.name || ''),
          description: String(row.description || ''),
          maxTracks: Number(row.max_tracks) || 15,
          trackIds: Array.isArray(row.track_ids) ? row.track_ids.map(String) : [],
          accentTheme: row.accent_theme || 'top_hits',
          displayOrder: Number(row.display_order) || 1,
          updatedAt: row.updated_at || undefined,
          createdAt: row.created_at || undefined,
        }));

        return normalizeEditorialPlaylists(mapped);
      } catch (e) {
        console.warn('Supabase fetchEditorialPlaylists failed:', e);
        return null;
      }
    });
  },

  async saveEditorialPlaylist(playlist: EditorialPlaylist): Promise<{ ok: boolean; error?: string }> {
    if (!supabase) return { ok: false, error: 'Supabase не настроен' };
    try {
      const row = {
        id: playlist.id,
        slug: playlist.slug,
        name: playlist.name,
        description: playlist.description,
        max_tracks: playlist.maxTracks,
        track_ids: playlist.trackIds,
        accent_theme: playlist.accentTheme,
        display_order: playlist.displayOrder,
        updated_at: new Date().toISOString(),
      };
      const { error } = await supabase
        .from('editorial_playlists')
        .upsert(row, { onConflict: 'id' });
      if (error) {
        console.warn('Supabase saveEditorialPlaylist error:', error.message);
        return { ok: false, error: error.message };
      }
      return { ok: true };
    } catch (e: any) {
      console.warn('Supabase saveEditorialPlaylist failed:', e);
      return { ok: false, error: e?.message || 'Ошибка сохранения плейлиста' };
    }
  },

  async seedDefaultEditorialPlaylists(playlists: EditorialPlaylist[]): Promise<void> {
    if (!supabase || playlists.length === 0) return;
    try {
      const rows = playlists.map(pl => ({
        id: pl.id,
        slug: pl.slug,
        name: pl.name,
        description: pl.description,
        max_tracks: pl.maxTracks,
        track_ids: pl.trackIds,
        accent_theme: pl.accentTheme,
        display_order: pl.displayOrder,
      }));
      await supabase.from('editorial_playlists').upsert(rows, { onConflict: 'id', ignoreDuplicates: true });
    } catch (e) {
      console.warn('Supabase seedDefaultEditorialPlaylists failed:', e);
    }
  },

  async fetchEditorialPlaylistSubmissions(artistId?: string): Promise<EditorialPlaylistSubmission[] | null> {
    if (!supabase) return null;
    const key = artistId ? `editorial_subs:artist:${artistId}` : 'editorial_subs:all';
    return dedupeRequest(key, async () => {
      try {
        let query = supabase
          .from('editorial_playlist_submissions')
          .select('id, playlist_id, artist_id, artist_name, release_id, release_title, track_id, track_title, track_hueq, status, artist_seen_decision, rejection_reason, submitted_at, reviewed_at')
          .order('submitted_at', { ascending: false });

        if (artistId) {
          query = query.eq('artist_id', artistId);
        }

        const { data, error } = await query;
        if (error) {
          console.warn('Supabase fetchEditorialPlaylistSubmissions error:', error.message);
          return null;
        }

        return (data || []).map((row: any) => ({
          id: String(row.id),
          playlistId: String(row.playlist_id),
          artistId: String(row.artist_id),
          artistName: String(row.artist_name),
          releaseId: String(row.release_id),
          releaseTitle: String(row.release_title),
          trackId: String(row.track_id),
          trackTitle: String(row.track_title),
          trackHueq: row.track_hueq || undefined,
          status: row.status || 'PENDING',
          artistSeenDecision: Boolean(row.artist_seen_decision),
          rejectionReason: row.rejection_reason || undefined,
          submittedAt: row.submitted_at || new Date().toISOString(),
          reviewedAt: row.reviewed_at || undefined,
        }));
      } catch (e) {
        console.warn('Supabase fetchEditorialPlaylistSubmissions failed:', e);
        return null;
      }
    });
  },

  async saveEditorialPlaylistSubmission(
    sub: EditorialPlaylistSubmission
  ): Promise<{ ok: boolean; error?: string }> {
    if (!supabase) return { ok: false, error: 'Supabase не настроен' };
    try {
      const row = {
        id: sub.id,
        playlist_id: sub.playlistId,
        artist_id: sub.artistId,
        artist_name: sub.artistName,
        release_id: sub.releaseId,
        release_title: sub.releaseTitle,
        track_id: sub.trackId,
        track_title: sub.trackTitle,
        track_hueq: sub.trackHueq || null,
        status: sub.status,
        artist_seen_decision: sub.artistSeenDecision,
        rejection_reason: sub.rejectionReason || null,
        submitted_at: sub.submittedAt,
        reviewed_at: sub.reviewedAt || null,
        updated_at: new Date().toISOString(),
      };
      const { error } = await supabase
        .from('editorial_playlist_submissions')
        .upsert(row, { onConflict: 'id' });
      if (error) {
        console.warn('Supabase saveEditorialPlaylistSubmission error:', error.message);
        return { ok: false, error: error.message };
      }
      return { ok: true };
    } catch (e: any) {
      console.warn('Supabase saveEditorialPlaylistSubmission failed:', e);
      return { ok: false, error: e?.message || 'Ошибка сохранения заявки' };
    }
  },

  async markEditorialSubmissionsSeen(ids: string[]): Promise<boolean> {
    if (!supabase || ids.length === 0) return true;
    try {
      const { error } = await supabase
        .from('editorial_playlist_submissions')
        .update({ artist_seen_decision: true, updated_at: new Date().toISOString() })
        .in('id', ids);
      if (error) {
        console.warn('Supabase markEditorialSubmissionsSeen error:', error.message);
        return false;
      }
      return true;
    } catch (e) {
      console.warn('Supabase markEditorialSubmissionsSeen failed:', e);
      return false;
    }
  },

  // --- USER ACCOUNT VERIFICATION & STREAMING RESTRICTIONS ---
  async fetchUserCreatedAt(userId: string): Promise<string | null> {
    if (!supabase || !userId) return null;
    try {
      const { data, error } = await supabase
        .from('users')
        .select('created_at')
        .eq('id', userId)
        .maybeSingle();
      if (error || !data?.created_at) return null;
      return String(data.created_at);
    } catch {
      return null;
    }
  },

  async fetchUsersDirectory(): Promise<PublicUserSummary[] | null> {
    if (!supabase) return null;
    try {
      const { data, error } = await supabase
        .from('users')
        .select('id, username, display_name, avatar, avatar_thumb, created_at')
        .order('created_at', { ascending: false });
      if (error) {
        console.warn('Supabase fetchUsersDirectory error:', error.message);
        return null;
      }
      return (data || []).map((row: any) => ({
        id: String(row.id),
        username: String(row.username || ''),
        displayName: String(row.display_name || row.username || 'Пользователь'),
        avatar: row.avatar || undefined,
        avatarThumb: row.avatar_thumb || undefined,
        createdAt: row.created_at || undefined,
      }));
    } catch (e) {
      console.warn('Supabase fetchUsersDirectory failed:', e);
      return null;
    }
  },

  async fetchUserListeningHistory7DaysRaw(userId: string): Promise<Array<{ trackId: string; createdAt: string }> | null> {
    if (!supabase || !userId) return null;
    try {
      const nowMs = getGlobalNowMs();
      const sevenDaysAgoISO = new Date(nowMs - 7 * 24 * 60 * 60 * 1000).toISOString();
      const rows: Array<{ trackId: string; createdAt: string }> = [];
      const PAGE_SIZE = 1000;
      let from = 0;

      const candidates = Array.from(new Set([userId, userId.startsWith('user_') ? `user_${userId}` : `user_${userId}`]));
      while (true) {
        const { data, error } = await supabase
          .from('track_play_logs')
          .select('track_id, created_at')
          .in('user_id', candidates)
          .gte('created_at', sevenDaysAgoISO)
          .order('created_at', { ascending: false })
          .range(from, from + PAGE_SIZE - 1);

        if (error) {
          console.warn('Supabase fetchUserListeningHistory7DaysRaw error:', error.message);
          return null;
        }
        const batch = data || [];
        for (const r of batch) {
          if (r.track_id && r.created_at) {
            rows.push({ trackId: String(r.track_id), createdAt: String(r.created_at) });
          }
        }
        if (batch.length < PAGE_SIZE || rows.length >= 5000) break;
        from += PAGE_SIZE;
      }

      return rows;
    } catch (e) {
      console.warn('Supabase fetchUserListeningHistory7DaysRaw failed:', e);
      return null;
    }
  },

  async fetchUserVerificationRequests(): Promise<UserVerificationRequest[] | null> {
    if (!supabase) return null;
    try {
      const { data, error } = await supabase
        .from('user_verifications')
        .select('id, user_id, username, display_name, avatar, telegram_username, device_count, account_created_at, listening_history, rules_accepted, status, submitted_at, reviewed_at, rejected_at, rejection_reason')
        .order('submitted_at', { ascending: false });
      if (error) {
        return null;
      }
      return (data || []).map((row: any) => ({
        id: String(row.id),
        userId: String(row.user_id),
        username: String(row.username || ''),
        displayName: String(row.display_name || row.username || 'Пользователь'),
        avatar: row.avatar || undefined,
        telegramUsername: String(row.telegram_username || ''),
        deviceCount: Math.max(1, Number(row.device_count) || 1),
        accountCreatedAt: String(row.account_created_at || row.submitted_at),
        listeningHistory: Array.isArray(row.listening_history) ? row.listening_history : [],
        rulesAccepted: Boolean(row.rules_accepted),
        status: (row.status || 'PENDING') as UserVerificationStatus,
        submittedAt: String(row.submitted_at),
        reviewedAt: row.reviewed_at || undefined,
        rejectedAt: row.rejected_at || undefined,
        rejectionReason: row.rejection_reason || undefined,
      }));
    } catch (e) {
      console.warn('Supabase fetchUserVerificationRequests failed:', e);
      return null;
    }
  },

  async fetchMyUserVerification(userId: string): Promise<UserVerificationRequest | null | undefined> {
    if (!supabase || !userId) return undefined;
    try {
      const { data, error } = await supabase
        .from('user_verifications')
        .select('id, user_id, username, display_name, avatar, telegram_username, device_count, account_created_at, listening_history, rules_accepted, status, submitted_at, reviewed_at, rejected_at, rejection_reason')
        .eq('user_id', userId)
        .order('submitted_at', { ascending: false })
        .limit(1);
      if (error) {
        return undefined; // Table missing or network error -> keep fallback cache
      }
      const row = data && data[0];
      if (!row) return null;
      return {
        id: String(row.id),
        userId: String(row.user_id),
        username: String(row.username || ''),
        displayName: String(row.display_name || row.username || 'Пользователь'),
        avatar: row.avatar || undefined,
        telegramUsername: String(row.telegram_username || ''),
        deviceCount: Math.max(1, Number(row.device_count) || 1),
        accountCreatedAt: String(row.account_created_at || row.submitted_at),
        listeningHistory: Array.isArray(row.listening_history) ? row.listening_history : [],
        rulesAccepted: Boolean(row.rules_accepted),
        status: (row.status || 'PENDING') as UserVerificationStatus,
        submittedAt: String(row.submitted_at),
        reviewedAt: row.reviewed_at || undefined,
        rejectedAt: row.rejected_at || undefined,
        rejectionReason: row.rejection_reason || undefined,
      };
    } catch (e) {
      console.warn('Supabase fetchMyUserVerification failed:', e);
      return undefined;
    }
  },

  async saveUserVerificationRequest(req: UserVerificationRequest): Promise<boolean> {
    if (!supabase) return false;
    try {
      const row = {
        id: req.id,
        user_id: req.userId,
        username: req.username,
        display_name: req.displayName,
        avatar: req.avatar || null,
        telegram_username: req.telegramUsername,
        device_count: Math.max(1, Math.floor(Number(req.deviceCount) || 1)),
        account_created_at: req.accountCreatedAt,
        listening_history: Array.isArray(req.listeningHistory) ? req.listeningHistory : [],
        rules_accepted: Boolean(req.rulesAccepted),
        status: req.status,
        submitted_at: req.submittedAt,
        reviewed_at: req.reviewedAt || null,
        rejected_at: req.rejectedAt || null,
        rejection_reason: req.rejectionReason || null,
        updated_at: new Date().toISOString(),
      };
      const { error } = await supabase.from('user_verifications').upsert(row, { onConflict: 'id' });
      if (error) {
        console.warn('Supabase saveUserVerificationRequest error:', error.message);
        return false;
      }
      return true;
    } catch (e) {
      console.warn('Supabase saveUserVerificationRequest failed:', e);
      return false;
    }
  },

  async fetchUserStreamRestrictions(): Promise<UserStreamRestriction[] | null> {
    if (!supabase) return null;
    try {
      const { data, error } = await supabase
        .from('user_stream_restrictions')
        .select('id, user_id, username, display_name, reason, duration_label, restricted_from, restricted_until, is_active, created_by, lifted_at')
        .order('restricted_from', { ascending: false });
      if (error) {
        return null;
      }
      return (data || []).map((row: any) => ({
        id: String(row.id),
        userId: String(row.user_id),
        username: String(row.username || ''),
        displayName: String(row.display_name || row.username || 'Пользователь'),
        reason: String(row.reason || ''),
        durationLabel: String(row.duration_label || ''),
        restrictedFrom: String(row.restricted_from),
        restrictedUntil: String(row.restricted_until),
        isActive: Boolean(row.is_active),
        createdBy: row.created_by || undefined,
        liftedAt: row.lifted_at || undefined,
      }));
    } catch (e) {
      console.warn('Supabase fetchUserStreamRestrictions failed:', e);
      return null;
    }
  },

  async fetchActiveUserRestriction(userId: string): Promise<UserStreamRestriction | null | undefined> {
    if (!supabase || !userId) return undefined;
    try {
      const { data, error } = await supabase
        .from('user_stream_restrictions')
        .select('id, user_id, username, display_name, reason, duration_label, restricted_from, restricted_until, is_active, created_by, lifted_at')
        .eq('user_id', userId)
        .eq('is_active', true)
        .order('restricted_until', { ascending: false })
        .limit(5);
      if (error) {
        return undefined;
      }
      const nowMs = getGlobalNowMs();
      const active = (data || []).find((row: any) => {
        const untilMs = new Date(row.restricted_until).getTime();
        return Number.isFinite(untilMs) && untilMs > nowMs;
      });
      if (!active) return null;
      return {
        id: String(active.id),
        userId: String(active.user_id),
        username: String(active.username || ''),
        displayName: String(active.display_name || active.username || 'Пользователь'),
        reason: String(active.reason || ''),
        durationLabel: String(active.duration_label || ''),
        restrictedFrom: String(active.restricted_from),
        restrictedUntil: String(active.restricted_until),
        isActive: Boolean(active.is_active),
        createdBy: active.created_by || undefined,
        liftedAt: active.lifted_at || undefined,
      };
    } catch (e) {
      console.warn('Supabase fetchActiveUserRestriction failed:', e);
      return undefined;
    }
  },

  async saveUserStreamRestriction(restriction: UserStreamRestriction): Promise<boolean> {
    if (!supabase) return false;
    try {
      const row = {
        id: restriction.id,
        user_id: restriction.userId,
        username: restriction.username,
        display_name: restriction.displayName,
        reason: restriction.reason,
        duration_label: restriction.durationLabel,
        restricted_from: restriction.restrictedFrom,
        restricted_until: restriction.restrictedUntil,
        is_active: restriction.isActive,
        created_by: restriction.createdBy || null,
        lifted_at: restriction.liftedAt || null,
        updated_at: new Date().toISOString(),
      };
      const { error } = await supabase.from('user_stream_restrictions').upsert(row, { onConflict: 'id' });
      if (error) {
        console.warn('Supabase saveUserStreamRestriction error:', error.message);
        return false;
      }
      return true;
    } catch (e) {
      console.warn('Supabase saveUserStreamRestriction failed:', e);
      return false;
    }
  },

  async liftUserStreamRestriction(id: string): Promise<boolean> {
    if (!supabase || !id) return false;
    try {
      const nowISO = new Date().toISOString();
      const { error } = await supabase
        .from('user_stream_restrictions')
        .update({ is_active: false, lifted_at: nowISO, updated_at: nowISO })
        .eq('id', id);
      if (error) {
        console.warn('Supabase liftUserStreamRestriction error:', error.message);
        return false;
      }
      return true;
    } catch (e) {
      console.warn('Supabase liftUserStreamRestriction failed:', e);
      return false;
    }
  },

  subscribeToUserAccountChanges(
    userId: string,
    onUpdate: (table: string) => void
  ): (() => void) | null {
    if (!supabase || !userId) return null;
    try {
      const channel = supabase
        .channel(`huevify_user_account_${userId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'user_verifications', filter: `user_id=eq.${userId}` }, () => onUpdate('user_verifications'))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'user_stream_restrictions', filter: `user_id=eq.${userId}` }, () => onUpdate('user_stream_restrictions'))
        .subscribe();
      return () => {
        supabase?.removeChannel(channel);
      };
    } catch (e) {
      console.warn('Failed to subscribe to user account realtime changes:', e);
      return null;
    }
  }
};
