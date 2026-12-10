
export interface LyricsLine {
  time: number; // in seconds
  text: string;
}

export interface TrackLyricsRecord {
  id?: string;
  hueq?: string;
  track_id?: string;
  artist_id?: string;
  lyrics?: string;
  synced_lyrics?: LyricsLine[];
  created_at?: string;
  updated_at?: string;
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  cover: string; // Keep for track display consistency, usually points to active album cover
  coverThumb?: string; // Lightweight thumbnail for lists/cards
  duration: number; // in seconds
  url: string; // audio source
  plays: number;
  genre: string; // New field for recommendations
  explicit?: boolean;
  feat?: string;
  hueq?: string; // ISRC equivalent
  legacyIds?: string[];
  mainArtists?: string[]; // Array of additional main artists
  isUnreleased?: boolean; // For tracks in expected releases that are not yet released
  dailyPlays?: number; // Optional daily plays count
  previousRank?: number; // Position in previous daily chart cycle
  rankChange?: ChartRankChange; // Position movement indicator
  lyrics?: string;
  syncedLyrics?: LyricsLine[];
}

export type ChartRankChange = 'UP' | 'DOWN' | 'SAME' | 'NEW';

export interface DailyChartTrack extends Track {
  dailyPlays: number;
  previousRank?: number;
  rankChange?: ChartRankChange;
}

export interface Playlist {
  id: string;
  name: string;
  description?: string;
  customCover?: string; // Base64 or URL
  tracks: string[]; // array of track IDs
  isSystem?: boolean; // e.g. "Liked Songs"
  ownerId?: string; // ID of the user who created this playlist
  
  // New fields for Public/Private feature
  isPublic?: boolean;
  creatorName?: string;
  creatorAvatar?: string;
  savedBy?: string[]; // Array of User IDs who added this playlist to their library
}

export interface Album {
  id: string;
  title: string;
  artist: string;
  covers: string[]; // Changed from single cover to array
  coverThumbs?: string[]; // Optional lightweight cover thumbnails
  trackIds: string[];
  year: number;
  releaseDate?: string; // ISO string for full date display
  releaseTime?: string;
  recordLabel?: string;
  type?: ReleaseType;
  mainArtists?: string[]; // Added at album level for better display
  genre?: string; // Primary genre of the release
  isUpcoming?: boolean; // True for expected release / announcement
  isAnnouncement?: boolean;
  announcementDate?: string;
  announcementTime?: string;
  hideTrackMetadata?: boolean;
  linkedAnnouncementId?: string;
  linkedAlbumId?: string;
}

export interface User {
  id: string;
  username: string;
  password: string; // Never persisted in public client cache
  displayName: string;
  avatar?: string; // Base64 or URL
  avatarThumb?: string;
}

export interface AppSettings {
  accentColor: string;
  language: 'English' | 'Russian';
  allowExplicitContent: boolean; // Replaced High Quality Audio
  autoPlay: boolean;
  crossfade: number; // seconds (0-12)
  crossfadeEnabled?: boolean; // toggle for crossfade
  albumCoverIndexes: Record<string, number>; // Stores user preference for album covers
  liquidGlassNav?: boolean; // iOS Liquid Glass bottom navigation style
}

export type ViewState = 
  | { type: 'HOME' }
  | { type: 'SEARCH' }
  | { type: 'LIBRARY' }
  | { type: 'PLAYLIST'; id: string }
  | { type: 'ALBUM'; id: string }
  | { type: 'ARTIST'; id: string }
  | { type: 'ARTIST_DISCOGRAPHY'; id: string }
  | { type: 'CHARTS' }
  | { type: 'GENRE'; id: string };

export enum PlayMode {
  OFF = 'OFF',
  CONTEXT = 'CONTEXT', // Repeat Playlist/Album
  ONE = 'ONE', // Repeat One Track
}

// --- ARTIST HUB TYPES ---

export type ArtistVerificationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export type VerificationApplicationStatus = 'PENDING' | 'IN_REVIEW' | 'APPROVED' | 'REJECTED';
export type VerificationRole = 'ARTIST' | 'REPRESENTATIVE' | 'CATALOG_MANAGER';
export type VerificationProofMethod = 'SOCIAL' | 'TELEGRAM' | 'OTHER';

export interface VerificationCriteriaSnapshot {
  monthlyPlays: number;
  approvedReleasesCount: number;
  uniqueListeners: number;
  hasProfileFilled: boolean;
}

export interface ArtistVerificationRequest {
  id: string;
  artistId: string;
  artistName: string;
  applicantRole: VerificationRole;
  artistNameCheck: string;
  proofMethod: VerificationProofMethod;
  socialLink?: string;
  verificationCode?: string; // XX00XX-00
  telegramUsername?: string;
  otherProofText?: string;
  additionalInfo?: string;
  status: VerificationApplicationStatus;
  submittedAt: string; // ISO String
  reviewedAt?: string; // ISO String
  rejectedAt?: string; // ISO String for 30-day cooldown
  rejectionReason?: string;
  criteriaSnapshot: VerificationCriteriaSnapshot;
}

export interface ArtistAccount {
  id: string; // Unique ID for the account
  artistName: string; // Displays as the Artist Name in app
  username: string; // Login username
  password: string; 
  avatar?: string;
  avatarThumb?: string;
  bio?: string; // Artist Description
  status: ArtistVerificationStatus; // Account registration status
  isVerified?: boolean; // True when verified as "Подтвержденный артист"
  verifiedAt?: string;
  verificationRequestId?: string;
  artistPick?: {
    type: 'TRACK' | 'ALBUM' | 'PLAYLIST';
    id: string;
    image?: string;
    subtitle?: string;
    comment?: string;
  };
}

export interface ModeratorAccount {
  username: string;
  password: string;
}

export interface DistributionTrack {
  id?: string;
  legacyIds?: string[];
  title: string;
  explicit: boolean;
  feat?: string; // Featured artists
  mainArtists?: string[]; // Additional main artists
  genre?: string; // Track specific genre
  fileUrl: string; // Mocked for prototype
  duration: number;
  existingHueq?: string; // If user inputs an existing code
  generatedHueq?: string; // Assigned by system on approval
  artist?: string; // Track-level artist override
  isEmpty?: boolean; // When true, represents an empty / unreleased track ("НЕ ВЫШЕЛ")
  isUnreleased?: boolean;
  lyrics?: string;
  syncedLyrics?: LyricsLine[];
  plays?: number;
}

export type ReleaseType = 'Single' | 'Album' | 'EP' | 'Mixtape';

export interface ReleaseRequest {
  id: string;
  artistId: string;
  artistName: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'LIVE';
  submissionTime?: string; // ISO String
  deletionRequested?: boolean; // New: For moderation deletion flow
  
  // Info
  title: string;
  type: ReleaseType;
  genre: string;
  label: string;
  covers: string[]; // Array of covers
  coverThumbs?: string[]; // Lightweight thumbnails matching covers array
  additionalMainArtists?: string[];
  
  // Tracks
  tracks: DistributionTrack[];
  
  // Schedule
  releaseDate: string; // ISO String
  releaseTime?: string;
  releaseMessage?: string;

  // Expected Release / Announcement fields
  isAnnouncement?: boolean;
  hideTrackMetadata?: boolean;
  announcementDate?: string;
  announcementTime?: string;
  linkedAnnouncementId?: string;
  linkedReleaseId?: string;
}

export interface ReleaseDraft {
  id: string;
  artistId: string;
  artistName: string;
  title: string;
  type: ReleaseType;
  genre: string;
  label: string;
  covers: string[];
  additionalMainArtists: string[];
  tracks: DistributionTrack[];
  releaseDate?: string;
  releaseTime?: string;
  releaseMessage?: string;
  lastSaved: string; // ISO String
  step: number; // 1, 2, 3
  isEditingOriginalId?: string | null;

  // Expected Release / Announcement fields
  isAnnouncement?: boolean;
  hideTrackMetadata?: boolean;
  announcementDate?: string;
  announcementTime?: string;
  linkedAnnouncementId?: string;
  linkedReleaseId?: string;
}

export interface ProfileEditRequest {
  id: string;
  artistId: string;
  artistName: string;
  newAvatar?: string;
  newBio?: string;
  newArtistPick?: ArtistAccount['artistPick'];
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
}

export interface AppNotification {
  id: string;
  message: string;
  type: 'error' | 'success' | 'info';
}

export interface UserStreamRecord {
  trackId: string;
  userId?: string;
  deviceId?: string;
  timestamp: number;
}
