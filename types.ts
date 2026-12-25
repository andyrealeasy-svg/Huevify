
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
  playsConfirmed?: boolean;
  genre: string; // New field for recommendations
  explicit?: boolean;
  feat?: string;
  hueq?: string; // ISRC equivalent
  legacyIds?: string[];
  mainArtists?: string[]; // Array of additional main artists
  isUnreleased?: boolean; // For tracks in expected releases that are not yet released
  dailyPlays?: number; // Optional daily plays count
  weeklyPlays?: number; // Optional weekly plays count
  previousRank?: number; // Position in previous chart cycle
  rankChange?: ChartRankChange; // Position movement indicator
  lyrics?: string;
  syncedLyrics?: LyricsLine[];
}

export type ChartRankChange = 'UP' | 'DOWN' | 'SAME' | 'NEW';

export interface DailyChartTrack extends Track {
  dailyPlays: number;
  weeklyPlays?: number;
  previousRank?: number;
  rankChange?: ChartRankChange;
}

export type WeeklyChartTrack = DailyChartTrack;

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
  createdAt?: string; // ISO string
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
  newYearThemeEnabled?: boolean; // New Year 2027 visual theme & decorations
  accentFromCover?: boolean; // Dynamically match accent color to currently playing track cover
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
  | { type: 'WEEKLY_CHARTS' }
  | { type: 'GENRE'; id: string }
  | { type: 'WRAPPED_2026' };

export type WrappedSoundStatusId =
  | 'THE_LOYALIST'
  | 'THE_DOUBLE_ACT'
  | 'THE_EXPLORER'
  | 'THE_REPEAT_OFFENDER'
  | 'THE_DEEP_CUTS'
  | 'THE_COLLECTOR'
  | 'THE_GENRE_HOPPER'
  | 'THE_CHAMELEON'
  | 'THE_ALBUM_DWELLER'
  | 'THE_ALL_ROUNDER';

export type WrappedSoundStatusTier = 'PRIMARY' | 'SECONDARY';
export type WrappedRarityTier = 'COMMON' | 'UNCOMMON' | 'RARE';

export interface WrappedSoundStatusInfo {
  id: WrappedSoundStatusId;
  tier: WrappedSoundStatusTier;
  codeName: string;
  titleRu: string;
  titleEn: string;
  descriptionRu: string;
  descriptionEn: string;
  criteriaRu: string;
  criteriaEn: string;
}

export interface WrappedSoundtrackSnippet {
  screen: number;
  trackId: string;
  title: string;
  artist: string;
  cover: string;
  url: string;
  startSec: number;
  durationSec: number;
}

export interface WrappedTrackRankItem {
  trackId: string;
  title: string;
  artist: string;
  album: string;
  cover: string;
  duration: number;
  url: string;
  listens: number;
  minutes: number;
  firstListenedAt: number;
  peakDayCount: number;
  peakDayKey: string;
}

export interface WrappedArtistRankItem {
  name: string;
  listens: number;
  minutes: number;
  sharePercent: number;
  avatar?: string;
  isVerified?: boolean;
  isRegistered?: boolean;
  topTrackTitle?: string;
  topTrackCover?: string;
  uniqueTracksListened: number;
}

export interface WrappedAlbumRankItem {
  albumId: string;
  title: string;
  artist: string;
  cover: string;
  year: number;
  type: string;
  listens: number;
  minutes: number;
  favoriteTrackTitle: string;
  uniqueTracksListened: number;
}

export interface WrappedGenreBreakdownItem {
  key: string;
  labelRu: string;
  labelEn: string;
  listens: number;
  minutes: number;
  percentage: number;
}

export interface WrappedMonthlyStat {
  monthIndex: number; // 0-11
  labelRu: string;
  labelEn: string;
  shortRu: string;
  shortEn: string;
  listens: number;
  minutes: number;
}

export interface WrappedSuperlative {
  id: string;
  titleRu: string;
  titleEn: string;
  metric: string;
  detailRu: string;
  detailEn: string;
}

export interface Wrapped2026Summary {
  version: number;
  year: 2026;
  userId: string;
  displayName: string;
  avatar?: string;
  generatedAt: string;
  completedAt?: string;
  periodStartISO: string;
  periodEndISO: string;
  isPartialYear: boolean;
  hasAnyData: boolean;
  totalListens: number;
  matchedListens: number;
  totalSeconds: number;
  totalMinutes: number;
  totalHours: number;
  uniqueTracksCount: number;
  uniqueArtistsCount: number;
  uniqueAlbumsCount: number;
  uniqueGenresCount: number;
  activeDaysCount: number;
  longestStreakDays: number;
  longestStreakStartKey: string | null;
  longestStreakEndKey: string | null;
  firstPlay: {
    trackId: string;
    title: string;
    artist: string;
    album: string;
    cover: string;
    timestamp: number;
  } | null;
  peakMonth: WrappedMonthlyStat | null;
  monthlyBreakdown: WrappedMonthlyStat[];
  peakDay: {
    dateKey: string;
    listens: number;
    minutes: number;
  } | null;
  timeOfDay: {
    morning: number;
    afternoon: number;
    evening: number;
    night: number;
    dominantBucket: 'morning' | 'afternoon' | 'evening' | 'night';
  };
  weekdayVsWeekend: {
    weekday: number;
    weekend: number;
  };
  topGenres: WrappedGenreBreakdownItem[];
  soundStatus: {
    qualified: boolean;
    primary: WrappedSoundStatusInfo | null;
    secondary: WrappedSoundStatusInfo | null;
    metrics: {
      topArtistShare: number;
      top2ArtistsShare: number;
      uniqueArtists: number;
      uniqueTracks: number;
      repeatRatio: number;
      top3TracksShare: number;
      albumFocusShare: number;
      genreSwitchMonths: number;
    };
    cohortRarity: {
      tier: WrappedRarityTier;
      percent: number;
      sampleSize: number;
    } | null;
  };
  discoveredArtistsCount: number;
  topArtists: WrappedArtistRankItem[];
  allArtists?: WrappedArtistRankItem[];
  topTracks: WrappedTrackRankItem[];
  top50PlaylistId: string;
  top50SharePercent: number;
  topAlbums: WrappedAlbumRankItem[];
  obsession: {
    peakTrackDay: {
      trackId: string;
      title: string;
      artist: string;
      cover: string;
      dateKey: string;
      count: number;
    } | null;
    repeatListens: number;
    firstTimeListens: number;
    repeatRatePercent: number;
  };
  curatorStats: {
    likedTracksCount: number;
    likedAlbumsCount: number;
    followedArtistsCount: number;
    createdPlaylistsCount: number;
    topTracksLikedCount: number;
  };
  eraTaste: {
    releaseYear2026Share: number;
    catalogBefore2026Share: number;
    topReleaseYear: number | null;
    freshDropCount: number;
    dayOneDrops: Array<{ title: string; artist: string; albumTitle: string; cover?: string }>;
  };
  auraPalette: {
    primaryRgb: [number, number, number];
    secondaryRgb: [number, number, number];
    moodRu: string;
    moodEn: string;
  };
  explicitProfile?: {
    explicitListens: number;
    cleanListens: number;
    explicitPercent: number;
    cleanPercent: number;
    uniqueExplicitTracks: number;
  };
  collabProfile?: {
    collabListens: number;
    soloListens: number;
    collabPercent: number;
    uniqueCollabTracks: number;
    topCollabTrack: {
      trackId: string;
      title: string;
      artistLine: string;
      artists: string[];
      cover: string;
      listens: number;
      minutes: number;
    } | null;
  };
  lyricHighlight?: {
    trackId: string;
    title: string;
    artist: string;
    cover: string;
    prevLine?: string;
    mainLine: string;
    nextLine?: string;
    isSynced: boolean;
  } | null;
  durationProfile?: {
    avgDurationSec: number;
    shortListensPercent: number;
    midListensPercent: number;
    longListensPercent: number;
    shortestTrack: {
      trackId: string;
      title: string;
      artist: string;
      cover: string;
      duration: number;
    } | null;
    longestTrack: {
      trackId: string;
      title: string;
      artist: string;
      cover: string;
      duration: number;
    } | null;
  };
  communityStats?: {
    topTrackGlobalRank: number | null;
    totalCatalogTracks: number;
    topTrackGlobalPlays: number;
    topTrackUserSharePercent: number;
    tasteUniquenessPercent: number;
    hiddenGemsCount: number;
  };
  superlatives: WrappedSuperlative[];
  soundtrackSnippets: Record<string, WrappedSoundtrackSnippet>;
}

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

  // Deluxe Edition fields
  isDeluxe?: boolean;
  deluxeBaseAlbumId?: string;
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

  // Deluxe Edition fields
  isDeluxe?: boolean;
  deluxeBaseAlbumId?: string;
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

export type EditorialPlaylistTheme = 'top_hits' | 'fresh' | 'rap' | 'pop' | 'late_night';

export interface EditorialPlaylist {
  id: string;
  slug: string;
  name: string;
  description: string;
  maxTracks: number;
  trackIds: string[];
  accentTheme: EditorialPlaylistTheme;
  displayOrder: number;
  updatedAt?: string;
  createdAt?: string;
}

export type EditorialSubmissionStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface EditorialPlaylistSubmission {
  id: string;
  playlistId: string;
  artistId: string;
  artistName: string;
  releaseId: string;
  releaseTitle: string;
  trackId: string;
  trackTitle: string;
  trackHueq?: string;
  status: EditorialSubmissionStatus;
  artistSeenDecision: boolean;
  rejectionReason?: string;
  submittedAt: string;
  reviewedAt?: string;
}

export interface FirstTrack2027Record {
  trackId: string;
  title: string;
  artist: string;
  album: string;
  cover: string;
  playedAt: string; // ISO string when first track of 2027 was played
  opened?: boolean; // Whether user has unwrapped the gift reveal at least once
}

// --- USER ACCOUNT VERIFICATION & STREAMING RESTRICTIONS ---

export type UserVerificationStatus = 'PENDING' | 'IN_REVIEW' | 'APPROVED' | 'REJECTED';

export interface UserListeningHistoryEntry {
  dateKey: string; // YYYY-MM-DD (UTC+3 / local display key)
  trackId: string;
  title: string;
  artist: string;
  cover?: string;
  count: number; // Repeat multiplier per day (e.g. 20 -> ×20)
}

export interface UserVerificationRequest {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  avatar?: string;
  telegramUsername: string;
  deviceCount: number;
  accountCreatedAt: string; // ISO string
  listeningHistory: UserListeningHistoryEntry[];
  rulesAccepted: boolean;
  status: UserVerificationStatus;
  submittedAt: string; // ISO string
  reviewedAt?: string; // ISO string
  rejectedAt?: string; // ISO string (7-day reapply cooldown)
  rejectionReason?: string;
}

export interface UserStreamRestriction {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  reason: string;
  durationLabel: string; // e.g. "24 часа", "7 дней", "До 12.01.2027 18:00"
  restrictedFrom: string; // ISO string
  restrictedUntil: string; // ISO string
  isActive: boolean;
  createdBy?: string;
  liftedAt?: string;
}

export interface PublicUserSummary {
  id: string;
  username: string;
  displayName: string;
  avatar?: string;
  avatarThumb?: string;
  createdAt?: string;
}
