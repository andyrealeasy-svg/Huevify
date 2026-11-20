import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { ReleaseRequest, ProfileEditRequest, ArtistAccount, User, Playlist, DailyChartTrack, ModeratorAccount, ReleaseDraft, LyricsLine, TrackLyricsRecord, ArtistVerificationRequest } from '../types';
import { FilebaseService } from './filebase';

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

export const SupabaseService = {
  isConfigured: isSupabaseConfigured,

  // --- RELEASES ---
  async fetchReleases(): Promise<ReleaseRequest[] | null> {
    if (!supabase) return null;
    try {
      const { data, error } = await supabase.from('releases').select('*');
      if (error) {
        console.warn('Supabase fetchReleases error:', error.message);
        return null;
      }
      return (data || []).map((row: any) => ({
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
      }));
    } catch (e) {
      console.warn('Supabase fetchReleases failed:', e);
      return null;
    }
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

  async deleteRelease(releaseId: string): Promise<boolean> {
    if (!supabase) return false;
    try {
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
    try {
      const { data, error } = await supabase.from('artist_accounts').select('*');
      if (error) {
        console.warn('Supabase fetchArtistAccounts error:', error.message);
        return null;
      }
      return (data || []).map((row: any) => ({
        id: row.id,
        artistName: row.artist_name,
        username: row.username,
        password: row.password,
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
  },

  async fetchArtistByUsername(username: string): Promise<ArtistAccount | null> {
    if (!supabase) return null;
    try {
      const trimmed = username.trim();
      const { data, error } = await supabase
        .from('artist_accounts')
        .select('*')
        .ilike('username', trimmed)
        .limit(1)
        .maybeSingle();
      if (error || !data) return null;
      return {
        id: data.id,
        artistName: data.artist_name,
        username: data.username,
        password: data.password,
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

  async saveArtistAccount(account: ArtistAccount): Promise<boolean> {
    if (!supabase) return false;
    try {
      const row: any = {
        id: account.id,
        artist_name: account.artistName,
        username: account.username.trim(),
        password: account.password,
        avatar: account.avatar || null,
        bio: account.bio || null,
        status: account.status,
        artist_pick: account.artistPick || null,
        is_verified: account.isVerified ?? false,
        verified_at: account.verifiedAt || null,
        verification_request_id: account.verificationRequestId || null
      };
      let { error } = await supabase.from('artist_accounts').upsert(row, { onConflict: 'id' });
      if (error) {
        // Fallback update without new verification columns if remote schema hasn't migrated yet
        if (error.message && (error.message.includes('is_verified') || error.message.includes('column') || error.message.includes('verification_request_id'))) {
          delete row.is_verified;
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
      const { data, error } = await supabase.from('users').select('*');
      if (error) {
        console.warn('Supabase fetchUsers error:', error.message);
        return null;
      }
      return (data || []).map((row: any) => ({
        id: row.id,
        username: row.username,
        password: row.password,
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
        .select('*')
        .ilike('username', username.trim())
        .maybeSingle();
      if (error || !data) return null;
      return {
        id: data.id,
        username: data.username,
        password: data.password,
        displayName: data.display_name,
        avatar: data.avatar || undefined
      };
    } catch (e) {
      console.warn('Supabase fetchUserByUsername failed:', e);
      return null;
    }
  },

  async saveUser(user: User): Promise<boolean> {
    if (!supabase) return false;
    try {
      const row = {
        id: user.id,
        username: user.username,
        password: user.password,
        display_name: user.displayName,
        avatar: user.avatar || null
      };
      const { error } = await supabase.from('users').upsert(row, { onConflict: 'id' });
      return !error;
    } catch (e) {
      console.warn('Supabase saveUser failed:', e);
      return false;
    }
  },

  // --- MODERATOR ACCOUNTS ---
  async fetchModeratorAccount(): Promise<ModeratorAccount | null> {
    if (!supabase) return null;
    try {
      const { data, error } = await supabase.from('moderator_accounts').select('*').limit(1);
      if (error) {
        console.warn('Supabase fetchModeratorAccount error:', error.message);
        return null;
      }
      if (data && data.length > 0) {
        return {
          username: data[0].username,
          password: data[0].password
        };
      }
      return null;
    } catch (e) {
      console.warn('Supabase fetchModeratorAccount failed:', e);
      return null;
    }
  },

  async saveModeratorAccount(account: ModeratorAccount): Promise<boolean> {
    if (!supabase) return false;
    try {
      const row = {
        username: account.username,
        password: account.password,
        updated_at: new Date().toISOString()
      };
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
  async fetchPlaylists(): Promise<Playlist[] | null> {
    if (!supabase) return null;
    try {
      const { data, error } = await supabase.from('playlists').select('*');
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
    if (!supabase) return null;
    try {
      const { data, error } = await supabase
        .from('user_preferences')
        .select('*')
        .eq('user_id', userId)
        .single();
      if (error || !data) return null;
      return {
        likedAlbumIds: data.liked_album_ids || [],
        followedArtists: data.followed_artists || [],
        recentlyPlayed: data.recently_played || [],
        settings: data.settings || null,
        likedTracks: data.liked_tracks || data.settings?.liked_tracks || []
      };
    } catch (e) {
      console.warn('Supabase fetchUserPreferences failed:', e);
      return null;
    }
  },

  async saveUserPreferences(userId: string, prefs: {
    likedAlbumIds?: string[];
    followedArtists?: string[];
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
      if (prefs.recentlyPlayed !== undefined) row.recently_played = prefs.recentlyPlayed;
      if (prefs.settings !== undefined) row.settings = prefs.settings;

      if (prefs.likedTracks !== undefined) {
        row.liked_tracks = prefs.likedTracks;
      }

      let { error } = await supabase.from('user_preferences').upsert(row, { onConflict: 'user_id' });

      // If liked_tracks column does not exist in schema cache (PGRST204), fallback to storing in settings.liked_tracks
      if (error && error.code === 'PGRST204' && row.liked_tracks !== undefined) {
        delete row.liked_tracks;
        row.settings = { ...(row.settings || {}), liked_tracks: prefs.likedTracks };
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

  // --- DRAFTS ---
  async fetchDrafts(artistId?: string): Promise<ReleaseDraft[] | null> {
    if (!supabase) return null;
    try {
      let query = supabase.from('release_drafts').select('*').order('last_saved', { ascending: false });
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
    try {
      const { data, error } = await supabase.from('track_plays').select('track_id, plays');
      if (error) {
        console.warn('Supabase fetchTrackPlays error:', error.message);
        return null;
      }
      const map: Record<string, number> = {};
      (data || []).forEach((row: any) => {
        if (row.track_id) {
          map[row.track_id] = Number(row.plays) || 0;
        }
      });
      return map;
    } catch (e) {
      console.warn('Supabase fetchTrackPlays failed:', e);
      return null;
    }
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

  async recordPlayLog(trackId: string, userId: string = 'anonymous', playsCount: number = 1, currentBasePlays?: number): Promise<number | null> {
    if (!supabase) return null;
    try {
      // Calculate current 21:00 UTC+3 (18:00 UTC) cycle start timestamp
      const now = new Date();
      const cycleStart = new Date(now);
      cycleStart.setUTCHours(18, 0, 0, 0); // 18:00 UTC is 21:00 UTC+3
      if (now.getTime() < cycleStart.getTime()) {
        cycleStart.setUTCDate(cycleStart.getUTCDate() - 1);
      }
      const cycleStartISO = cycleStart.toISOString();

      // Anti-stream-farming validation 1: Rate limit - max 1 stream per 60 seconds per user/device
      const oneMinuteAgoISO = new Date(Date.now() - 60000).toISOString();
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

      const logId = `log_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
     
      // Use provided playsCount (multiplier 100..10000) or generate default multiplier
      const actualIncrement = playsCount && playsCount > 1 ? playsCount : Math.floor(Math.random() * (10000 - 100 + 1)) + 100;
      const { error: logErr } = await supabase.from('track_play_logs').insert([{
        id: logId,
        track_id: trackId,
        user_id: userId || 'anonymous',
        plays: actualIncrement,
        created_at: new Date().toISOString()
      }]);

      if (logErr) {
        console.warn('Supabase recordPlayLog insert error:', logErr.message);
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
    try {
      const { data, error } = await supabase
        .from('track_play_logs')
        .select('track_id, user_id, plays, created_at')
        .gte('created_at', fromISO)
        .lt('created_at', toISO)
        .order('created_at', { ascending: true });

      if (error) {
        console.warn('Supabase fetchDailyPlaysRange error:', error.message);
        return null;
      }

      // Group streams per user and per track, capping at max 20 counted stream logs per user/device per cycle
      const userTrackLogs: Record<string, Record<string, number[]>> = {};
      (data || []).forEach((row: any) => {
        if (row.track_id) {
          const tid = row.track_id;
          const uid = row.user_id || 'anonymous';
          const pVal = Number(row.plays) || 1;
          if (!userTrackLogs[tid]) userTrackLogs[tid] = {};
          if (!userTrackLogs[tid][uid]) userTrackLogs[tid][uid] = [];
          userTrackLogs[tid][uid].push(pVal);
        }
      });

      const map: Record<string, number> = {};
      Object.entries(userTrackLogs).forEach(([tid, userMap]) => {
        let totalPlays = 0;
        Object.values(userMap).forEach(userPlaysList => {
          const validPlays = userPlaysList.slice(0, 20);
          totalPlays += validPlays.reduce((sum, p) => sum + p, 0);
        });
        map[tid] = totalPlays;
      });

      return map;
    } catch (e) {
      console.warn('Supabase fetchDailyPlaysRange failed:', e);
      return null;
    }
  },

  async fetchDailyPlaysSince(sinceISO: string): Promise<Record<string, number> | null> {
    if (!supabase) return null;
    try {
      const { data, error } = await supabase
        .from('track_play_logs')
        .select('track_id, plays')
        .gte('created_at', sinceISO);

      if (error) {
        console.warn('Supabase fetchDailyPlaysSince error:', error.message);
        return null;
      }

      const map: Record<string, number> = {};
      (data || []).forEach((row: any) => {
        if (row.track_id) {
          map[row.track_id] = (map[row.track_id] || 0) + (Number(row.plays) || 0);
        }
      });
      return map;
    } catch (e) {
      console.warn('Supabase fetchDailyPlaysSince failed:', e);
      return null;
    }
  },

  async fetchDailyPlays24h(): Promise<Record<string, number> | null> {
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    return this.fetchDailyPlaysSince(twentyFourHoursAgo);
  },

  async fetchReleasePlayLogs(trackIds?: string[], sinceISO?: string): Promise<Array<{ id: string; track_id: string; user_id?: string; plays: number; created_at: string }> | null> {
    if (!supabase) return null;
    try {
      let query = supabase
        .from('track_play_logs')
        .select('id, track_id, user_id, plays, created_at')
        .order('created_at', { ascending: true });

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
      return data || [];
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
    try {
      const { data, error } = await supabase.from('daily_chart').select('*');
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

  // --- PROFILE EDIT REQUESTS ---
  async fetchProfileEditRequests(): Promise<ProfileEditRequest[] | null> {
    if (!supabase) return null;
    try {
      const { data, error } = await supabase
        .from('profile_edit_requests')
        .select('*')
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
      const { data, error } = await supabase.from('artist_verification_requests').select('*');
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

  // --- REALTIME SUBSCRIPTION ---
  subscribeToChanges(onUpdate: (table: string) => void): (() => void) | null {
    if (!supabase) return null;
    try {
      const channel = supabase
        .channel('huevify_realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'releases' }, () => onUpdate('releases'))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'playlists' }, () => onUpdate('playlists'))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'artist_accounts' }, () => onUpdate('artist_accounts'))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'moderator_accounts' }, () => onUpdate('moderator_accounts'))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'release_drafts' }, () => onUpdate('release_drafts'))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'track_plays' }, () => onUpdate('track_plays'))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'daily_chart' }, () => onUpdate('daily_chart'))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'track_play_logs' }, () => onUpdate('track_play_logs'))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'profile_edit_requests' }, () => onUpdate('profile_edit_requests'))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'artist_verification_requests' }, () => onUpdate('artist_verification_requests'))
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    } catch (e) {
      console.warn('Failed to subscribe to Supabase realtime changes:', e);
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

    // Delete from Supabase Storage ('media')
    if (supabase && supabasePaths.length > 0) {
      const batchSize = 20;
      for (let i = 0; i < supabasePaths.length; i += batchSize) {
        const batch = supabasePaths.slice(i, i + batchSize);
        try {
          const { error } = await supabase.storage.from('media').remove(batch);
          if (error) {
            result.errors.push(`Supabase remove error: ${error.message}`);
          } else {
            result.deletedSupabase += batch.length;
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

    const [releasesRes, draftsRes, playsRes] = await Promise.all([
      supabase.from('releases').select('id, artist_name, title, covers, tracks'),
      supabase.from('release_drafts').select('id, artist_name, title, covers, tracks'),
      supabase.from('track_plays').select('track_id, plays'),
    ]);

    if (releasesRes.error) throw new Error(`releases: ${releasesRes.error.message}`);
    if (draftsRes.error) throw new Error(`release_drafts: ${draftsRes.error.message}`);
    if (playsRes.error) throw new Error(`track_plays: ${playsRes.error.message}`);

    const playsMap = new Map<string, number>();
    (playsRes.data || []).forEach((row: any) => {
      if (row.track_id) {
        playsMap.set(String(row.track_id), Number(row.plays) || 0);
      }
    });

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
        const { error: updErr } = await supabase
          .from('releases')
          .update({ tracks: nextTracks })
          .eq('id', rel.id);
        if (updErr) {
          throw new Error(`Ошибка обновления релиза ${rel.id}: ${updErr.message}`);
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
        const { error: updErr } = await supabase
          .from('release_drafts')
          .update({ tracks: nextTracks })
          .eq('id', draft.id);
        if (updErr) {
          throw new Error(`Ошибка обновления черновика ${draft.id}: ${updErr.message}`);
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
    if (!supabase || !hueq) return null;
    try {
      const clean = hueq.trim().toUpperCase();
      const { data, error } = await supabase
        .from('track_lyrics')
        .select('*')
        .or(`hueq.eq.${clean},hueq.eq.${hueq.trim()}`)
        .limit(1)
        .maybeSingle();

      if (error) {
        console.warn('Supabase fetchLyricsByHueq error:', error.message);
        return null;
      }
      if (!data) return null;

      return {
        lyrics: data.lyrics || undefined,
        syncedLyrics: data.synced_lyrics || undefined
      };
    } catch (e) {
      console.warn('Supabase fetchLyricsByHueq failed:', e);
      return null;
    }
  },

  async fetchLyricsByTrackId(trackId: string): Promise<{ lyrics?: string; syncedLyrics?: LyricsLine[] } | null> {
    if (!supabase || !trackId) return null;
    try {
      const { data, error } = await supabase
        .from('track_lyrics')
        .select('*')
        .eq('track_id', trackId.trim())
        .limit(1)
        .maybeSingle();

      if (error) {
        console.warn('Supabase fetchLyricsByTrackId error:', error.message);
        return null;
      }
      if (!data) return null;

      return {
        lyrics: data.lyrics || undefined,
        syncedLyrics: data.synced_lyrics || undefined
      };
    } catch (e) {
      console.warn('Supabase fetchLyricsByTrackId failed:', e);
      return null;
    }
  },

  async fetchLyrics(query: { hueq?: string; trackId?: string }): Promise<{ lyrics?: string; syncedLyrics?: LyricsLine[] } | null> {
    if (!supabase) return null;
    if (query.hueq) {
      const res = await this.fetchLyricsByHueq(query.hueq);
      if (res && (res.lyrics || res.syncedLyrics)) return res;
    }
    if (query.trackId) {
      const res = await this.fetchLyricsByTrackId(query.trackId);
      if (res && (res.lyrics || res.syncedLyrics)) return res;
    }
    return null;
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
      const { data, error } = await supabase.from('track_lyrics').select('*');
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
  }
};
