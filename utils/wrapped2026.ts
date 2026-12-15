import {
  Album,
  ArtistAccount,
  Playlist,
  Track,
  User,
  Wrapped2026Summary,
  WrappedAlbumRankItem,
  WrappedArtistRankItem,
  WrappedGenreBreakdownItem,
  WrappedMonthlyStat,
  WrappedRarityTier,
  WrappedSoundStatusId,
  WrappedSoundStatusInfo,
  WrappedSoundtrackSnippet,
  WrappedSuperlative,
  WrappedTrackRankItem,
} from '../types';
import { extractReleaseDateParts, getGlobalNowMs, getReleaseTimestamp } from './dateUtils';

export const WRAPPED_YEAR = 2026 as const;
export const WRAPPED_DATA_VERSION = 10;
export const WRAPPED_PERIOD_START_ISO = '2026-09-09T21:00:00.000Z';
export const WRAPPED_PERIOD_END_ISO = '2026-12-14T13:00:00.000Z';
export const WRAPPED_PERIOD_LABEL_RU = '10 сентября — 14 декабря 2026';
export const WRAPPED_PERIOD_SHORT_RU = '10 СЕН — 14 ДЕК 2026';

export function isWrapped2026SummaryFinalized(
  summary: Wrapped2026Summary | null | undefined,
  nowMs: number = getGlobalNowMs()
): boolean {
  if (!summary) return false;
  const endMs = Date.parse(WRAPPED_PERIOD_END_ISO);
  if (!Number.isFinite(endMs) || nowMs < endMs) return false;
  const generatedMs = summary.generatedAt ? Date.parse(summary.generatedAt) : NaN;
  return (
    summary.version === WRAPPED_DATA_VERSION &&
    summary.periodStartISO === WRAPPED_PERIOD_START_ISO &&
    summary.periodEndISO === WRAPPED_PERIOD_END_ISO &&
    summary.isPartialYear === false &&
    Number.isFinite(generatedMs) &&
    generatedMs >= endMs
  );
}

export interface WrappedPlayLogEvent {
  trackId: string;
  timestamp: number;
}

export interface ComputeWrapped2026Input {
  user: User;
  logs: WrappedPlayLogEvent[];
  tracks: Track[];
  albums: Album[];
  artistAccounts: ArtistAccount[];
  playlists: Playlist[];
  likedTrackIds: string[];
  likedAlbumIds: string[];
  followedArtists: string[];
  getTrackCover?: (track: Track) => string;
  getAlbumCover?: (albumId: string) => string;
  getArtistAvatar?: (artistName: string) => string | undefined;
  existingSnippets?: Record<string, WrappedSoundtrackSnippet>;
  existingVersion?: number;
  cohortStatusCounts?: Record<string, number> | null;
  nowMs?: number;
}

const MONTH_LABELS_RU = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
];
const MONTH_LABELS_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const MONTH_SHORT_RU = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];
const MONTH_SHORT_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function normalizeWrappedGenre(rawGenre?: string): { key: string; labelRu: string; labelEn: string } {
  const clean = (rawGenre || '').trim();
  const lower = clean.toLowerCase();
  if (!lower || lower === 'various' || lower === 'unknown') {
    return { key: 'other', labelRu: 'Другое', labelEn: 'Other' };
  }
  if (lower === 'pop' || lower === 'поп' || lower.includes('synth-pop') || lower.includes('hyperpop')) {
    if (lower.includes('hyperpop')) return { key: 'hyperpop', labelRu: 'Гиперпоп', labelEn: 'Hyperpop' };
    return { key: 'pop', labelRu: 'Поп', labelEn: 'Pop' };
  }
  if (lower.includes('rap') || lower.includes('hip-hop') || lower.includes('рэп') || lower.includes('хип-хоп')) {
    return { key: 'rap_hiphop', labelRu: 'Рэп / Хип-хоп', labelEn: 'Rap / Hip-Hop' };
  }
  if (lower === 'r&b' || lower === 'rnb' || lower === 'рнб') {
    return { key: 'rnb', labelRu: 'R&B', labelEn: 'R&B' };
  }
  if (lower.includes('electronic') || lower.includes('электрон') || lower.includes('dance') || lower.includes('club')) {
    return { key: 'electronic', labelRu: 'Электроника', labelEn: 'Electronic / Dance' };
  }
  if (lower.includes('rock') || lower.includes('рок')) {
    return { key: 'rock', labelRu: 'Рок', labelEn: 'Rock' };
  }
  if (lower.includes('indie') || lower.includes('инди')) {
    return { key: 'indie', labelRu: 'Инди', labelEn: 'Indie' };
  }
  return { key: lower.replace(/[^a-zа-яё0-9]+/gi, '_'), labelRu: clean, labelEn: clean };
}

/**
 * Clean artist attribution matching Huevify's release schema:
 * - Track primary `artist` + any `mainArtists` (additional main artists on collabs), deduplicated case-insensitively.
 * - Never double-counts global listening time or total listen events.
 */
export function getTrackAttributedArtists(track: Track, album?: Album): string[] {
  const primary = (track.artist || album?.artist || '').trim();
  const additional = Array.isArray(track.mainArtists) && track.mainArtists.length > 0
    ? track.mainArtists
    : (Array.isArray(album?.mainArtists) ? album!.mainArtists : []);
  const seen = new Set<string>();
  const result: string[] = [];
  for (const candidate of [primary, ...additional]) {
    const clean = (candidate || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  }
  return result;
}

export function getTrackCollabArtists(track: Track, album?: Album): string[] {
  const base = getTrackAttributedArtists(track, album);
  const seen = new Set(base.map(a => a.toLowerCase()));
  const result = [...base];
  const rawFeat = (track.feat || '').trim();
  if (rawFeat) {
    rawFeat
      .split(/\s*(?:,|&|\bfeat\.?\b|\bft\.?\b|\bx\b)\s*/i)
      .map(s => s.trim())
      .filter(Boolean)
      .forEach(part => {
        const k = part.toLowerCase();
        if (!seen.has(k)) {
          seen.add(k);
          result.push(part);
        }
      });
  }
  return result;
}

function isMetaLyricLine(line: string): boolean {
  const clean = line.trim();
  if (!clean || clean.length < 10) return true;
  if (/^\[.*\]$/.test(clean)) return true;
  if (/^\((?:intro|outro|chorus|verse|hook|bridge|instrumental|куплет|припев|бридж|интро|аутро).*?\)$/i.test(clean)) return true;
  if (/^(verse|chorus|hook|bridge|intro|outro|куплет|припев|интро|аутро|бридж)\b[\s:\d]*$/i.test(clean)) return true;
  return false;
}

function pickLyricHighlightForTrack(
  track: Track,
  artistLine: string,
  cover: string,
  preferredSec?: number
): Wrapped2026Summary['lyricHighlight'] {
  const synced = Array.isArray(track.syncedLyrics) ? track.syncedLyrics : [];
  if (synced.length > 0) {
    const valid = synced
      .map((item, idx) => ({ idx, time: Number(item.time) || 0, text: (item.text || '').trim() }))
      .filter(item => !isMetaLyricLine(item.text));
    if (valid.length > 0) {
      let chosen = valid[Math.min(valid.length - 1, Math.floor(valid.length * 0.45))];
      if (typeof preferredSec === 'number' && preferredSec > 0) {
        const near = valid
          .filter(v => v.text.length >= 18 && v.text.length <= 82)
          .sort((a, b) => Math.abs(a.time - (preferredSec + 3)) - Math.abs(b.time - (preferredSec + 3)))[0];
        if (near) chosen = near;
      } else {
        const chorusPool = valid.slice(Math.floor(valid.length * 0.25), Math.max(1, Math.ceil(valid.length * 0.78)));
        const nice = chorusPool.find(v => v.text.length >= 18 && v.text.length <= 76) || chorusPool[0];
        if (nice) chosen = nice;
      }
      const posInValid = valid.findIndex(v => v.idx === chosen.idx);
      return {
        trackId: track.id,
        title: track.title,
        artist: artistLine,
        cover,
        prevLine: posInValid > 0 ? valid[posInValid - 1].text : undefined,
        mainLine: chosen.text,
        nextLine: posInValid >= 0 && posInValid < valid.length - 1 ? valid[posInValid + 1].text : undefined,
        isSynced: true,
      };
    }
  }

  const rawText = (track.lyrics || '').trim();
  if (!rawText) return null;
  const lines = rawText
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => !isMetaLyricLine(l));
  if (lines.length === 0) return null;

  const midStart = Math.floor(lines.length * 0.28);
  const midEnd = Math.max(midStart + 1, Math.ceil(lines.length * 0.78));
  const midPool = lines.slice(midStart, midEnd);
  const chosenText =
    midPool.find(l => l.length >= 20 && l.length <= 78) ||
    midPool[0] ||
    lines.find(l => l.length >= 18) ||
    lines[0];
  const chosenIdx = lines.indexOf(chosenText);
  return {
    trackId: track.id,
    title: track.title,
    artist: artistLine,
    cover,
    prevLine: chosenIdx > 0 ? lines[chosenIdx - 1] : undefined,
    mainLine: chosenText,
    nextLine: chosenIdx >= 0 && chosenIdx < lines.length - 1 ? lines[chosenIdx + 1] : undefined,
    isSynced: false,
  };
}

function getLocalDateKeyFromTs(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseDateKeyToUtcMidnight(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

function deterministicHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

export function buildSoundStatusCatalog(): Record<WrappedSoundStatusId, Omit<WrappedSoundStatusInfo, 'descriptionRu' | 'descriptionEn'>> {
  return {
    THE_LOYALIST: {
      id: 'THE_LOYALIST',
      tier: 'PRIMARY',
      codeName: 'THE LOYALIST',
      titleRu: 'Верный фан',
      titleEn: 'THE LOYALIST',
      criteriaRu: 'На #1 артиста пришлось не менее 35% всех ваших прослушиваний года',
      criteriaEn: 'Your #1 artist accounted for at least 35% of your 2026 listens',
    },
    THE_DOUBLE_ACT: {
      id: 'THE_DOUBLE_ACT',
      tier: 'PRIMARY',
      codeName: 'THE DOUBLE ACT',
      titleRu: 'Двойная сила',
      titleEn: 'THE DOUBLE ACT',
      criteriaRu: 'Два главных артиста собрали от 55% прослушиваний года в сильном дуэте',
      criteriaEn: 'Your top 2 artists combined for 55%+ of your listening with both holding 16%+',
    },
    THE_REPEAT_OFFENDER: {
      id: 'THE_REPEAT_OFFENDER',
      tier: 'PRIMARY',
      codeName: 'THE REPEAT OFFENDER',
      titleRu: 'Мастер репита',
      titleEn: 'THE REPEAT OFFENDER',
      criteriaRu: 'Высокая концентрация повторов: топ-3 трека от 28% прослушиваний или средний повтор ≥ 5.5×',
      criteriaEn: 'High replay intensity: top 3 tracks ≥ 28% of plays or ≥ 5.5 average listens per track',
    },
    THE_EXPLORER: {
      id: 'THE_EXPLORER',
      tier: 'PRIMARY',
      codeName: 'THE EXPLORER',
      titleRu: 'Первооткрыватель',
      titleEn: 'THE EXPLORER',
      criteriaRu: 'Минимум 8 разных артистов, доля лидера ниже 30% и высокое разнообразие треков',
      criteriaEn: '8+ distinct artists, < 30% top artist concentration, and high unique track ratio',
    },
    THE_DEEP_CUTS: {
      id: 'THE_DEEP_CUTS',
      tier: 'PRIMARY',
      codeName: 'THE DEEP CUTS',
      titleRu: 'Знаток каталога',
      titleEn: 'THE DEEP CUTS',
      criteriaRu: 'Глубокое погружение в каталоги артистов (≥ 4 треков на лидера) без зацикливания на одном хите',
      criteriaEn: 'Deep catalog listening (4+ tracks per top artist) without over-relying on one hit',
    },
    THE_COLLECTOR: {
      id: 'THE_COLLECTOR',
      tier: 'SECONDARY',
      codeName: 'THE COLLECTOR',
      titleRu: 'Коллекционер',
      titleEn: 'THE COLLECTOR',
      criteriaRu: 'Активное сохранение релизов, лайков, подписок и собственных плейлистов',
      criteriaEn: 'Rich personal library across liked tracks, saved albums, followed artists, and playlists',
    },
    THE_GENRE_HOPPER: {
      id: 'THE_GENRE_HOPPER',
      tier: 'SECONDARY',
      codeName: 'THE GENRE HOPPER',
      titleRu: 'Жанровый прыгун',
      titleEn: 'THE GENRE HOPPER',
      criteriaRu: 'От 4 разных жанров в прослушиваниях без доминирования одного жанра (> 55%)',
      criteriaEn: '4+ distinct genres explored with no single genre exceeding 55%',
    },
    THE_CHAMELEON: {
      id: 'THE_CHAMELEON',
      tier: 'SECONDARY',
      codeName: 'THE CHAMELEON',
      titleRu: 'Хамелеон',
      titleEn: 'THE CHAMELEON',
      criteriaRu: 'Ваш главный музыкальный жанр или вайб менялся от месяца к месяцу в 2026 году',
      criteriaEn: 'Your dominant genre shifted across different months of 2026',
    },
    THE_ALBUM_DWELLER: {
      id: 'THE_ALBUM_DWELLER',
      tier: 'SECONDARY',
      codeName: 'THE ALBUM DWELLER',
      titleRu: 'Альбомный слушатель',
      titleEn: 'THE ALBUM DWELLER',
      criteriaRu: 'Не менее 50% прослушиваний пришлось на полноценные альбомы и EP, а не одиночные синглы',
      criteriaEn: '50%+ of your plays were inside full multi-track albums or EPs',
    },
    THE_ALL_ROUNDER: {
      id: 'THE_ALL_ROUNDER',
      tier: 'SECONDARY',
      codeName: 'THE ALL-ROUNDER',
      titleRu: 'Сбалансированный вкус',
      titleEn: 'THE ALL-ROUNDER',
      criteriaRu: 'Ровный баланс между повторами любимых треков, новинками и разными артистами',
      criteriaEn: 'Balanced rhythm across favorites, repeats, and new discoveries',
    },
  };
}

export function classifySoundStatus(params: {
  totalListens: number;
  matchedListens: number;
  uniqueTracks: number;
  uniqueArtists: number;
  uniqueGenres: number;
  topGenreShare: number;
  topArtistShare: number;
  topArtist2Share: number;
  top2CombinedShare: number;
  top3TracksShare: number;
  top1TrackShare: number;
  repeatRatio: number;
  topArtistUniqueTracks: number;
  albumFocusShare: number;
  genreSwitchMonths: number;
  libraryScore: number;
  topArtistName?: string;
  secondArtistName?: string;
  cohortStatusCounts?: Record<string, number> | null;
}): Wrapped2026Summary['soundStatus'] {
  const catalog = buildSoundStatusCatalog();
  const {
    totalListens,
    matchedListens,
    uniqueTracks,
    uniqueArtists,
    uniqueGenres,
    topGenreShare,
    topArtistShare,
    topArtist2Share,
    top2CombinedShare,
    top3TracksShare,
    top1TrackShare,
    repeatRatio,
    topArtistUniqueTracks,
    albumFocusShare,
    genreSwitchMonths,
    libraryScore,
    topArtistName,
    secondArtistName,
    cohortStatusCounts,
  } = params;

  const baseMetrics = {
    topArtistShare: Math.round(topArtistShare * 100),
    top2ArtistsShare: Math.round(top2CombinedShare * 100),
    uniqueArtists,
    uniqueTracks,
    repeatRatio: Math.round(repeatRatio * 10) / 10,
    top3TracksShare: Math.round(top3TracksShare * 100),
    albumFocusShare: Math.round(albumFocusShare * 100),
    genreSwitchMonths,
  };

  // Insufficient-data guard: never invent a fake status when history is too sparse
  if (totalListens < 10 || matchedListens < 8 || uniqueTracks < 3) {
    return {
      qualified: false,
      primary: null,
      secondary: null,
      metrics: baseMetrics,
      cohortRarity: null,
    };
  }

  let primaryId: WrappedSoundStatusId;
  if (top2CombinedShare >= 0.55 && topArtistShare < 0.45 && topArtist2Share >= 0.16) {
    primaryId = 'THE_DOUBLE_ACT';
  } else if (topArtistShare >= 0.35) {
    primaryId = 'THE_LOYALIST';
  } else if (top3TracksShare >= 0.28 || repeatRatio >= 5.5) {
    primaryId = 'THE_REPEAT_OFFENDER';
  } else if (uniqueArtists >= 8 && topArtistShare < 0.30 && uniqueTracks / Math.max(1, matchedListens) >= 0.35) {
    primaryId = 'THE_EXPLORER';
  } else if (topArtistUniqueTracks >= 4 && top1TrackShare < 0.08) {
    primaryId = 'THE_DEEP_CUTS';
  } else if (topArtistShare >= top3TracksShare) {
    primaryId = 'THE_LOYALIST';
  } else if (uniqueArtists >= 6) {
    primaryId = 'THE_EXPLORER';
  } else {
    primaryId = 'THE_REPEAT_OFFENDER';
  }

  let secondaryId: WrappedSoundStatusId;
  if (uniqueGenres >= 4 && topGenreShare <= 0.55) {
    secondaryId = 'THE_GENRE_HOPPER';
  } else if (genreSwitchMonths >= 2) {
    secondaryId = 'THE_CHAMELEON';
  } else if (albumFocusShare >= 0.5) {
    secondaryId = 'THE_ALBUM_DWELLER';
  } else if (libraryScore >= 8) {
    secondaryId = 'THE_COLLECTOR';
  } else {
    secondaryId = 'THE_ALL_ROUNDER';
  }

  const formatPrimaryDesc = (id: WrappedSoundStatusId): { ru: string; en: string } => {
    const pct1 = Math.round(topArtistShare * 100);
    const pct2 = Math.round(top2CombinedShare * 100);
    const pct3 = Math.round(top3TracksShare * 100);
    const ratioStr = (Math.round(repeatRatio * 10) / 10).toString();
    switch (id) {
      case 'THE_LOYALIST':
        return {
          ru: `${topArtistName || 'Ваш #1 артист'} занял ${pct1}% всех прослушиваний года. Когда находишь свой звук — не отпускаешь.`,
          en: `${topArtistName || 'Your #1 artist'} claimed ${pct1}% of your entire 2026 listening. Once you find your sound, you stay locked in.`,
        };
      case 'THE_DOUBLE_ACT':
        return {
          ru: `Дуэт ${topArtistName || '#1'} и ${secondArtistName || '#2'} забрал ${pct2}% вашего 2026 года — редкий баланс двух фаворитов.`,
          en: `${topArtistName || '#1'} and ${secondArtistName || '#2'} together powered ${pct2}% of your 2026 soundtrack.`,
        };
      case 'THE_REPEAT_OFFENDER':
        return {
          ru: `В среднем ${ratioStr} прослушиваний на каждый трек, а топ-3 трека забрали ${pct3}% года. Кнопка повтора не остывала.`,
          en: `Averaging ${ratioStr} plays per track, with your top 3 songs taking ${pct3}% of your year. Your repeat button worked overtime.`,
        };
      case 'THE_EXPLORER':
        return {
          ru: `${uniqueArtists} разных артистов и ${uniqueTracks} уникальных треков — вы постоянно расширяли свой музыкальный радар.`,
          en: `${uniqueArtists} distinct artists and ${uniqueTracks} unique tracks — you constantly kept your sonic radar moving.`,
        };
      case 'THE_DEEP_CUTS':
      default:
        return {
          ru: `Вы копаете глубже чартов: ${topArtistUniqueTracks}+ треков у главного артиста и никакой зависимости от одного хита.`,
          en: `You dive deep into discographies: ${topArtistUniqueTracks}+ tracks from your top artist without relying on just one hit.`,
        };
    }
  };

  const formatSecondaryDesc = (id: WrappedSoundStatusId): { ru: string; en: string } => {
    switch (id) {
      case 'THE_GENRE_HOPPER':
        return {
          ru: `${uniqueGenres} жанров в ротации без застоя в одном звучании.`,
          en: `${uniqueGenres} distinct genres in heavy rotation with zero stagnation.`,
        };
      case 'THE_CHAMELEON':
        return {
          ru: `Ваш ведущий жанр менялся ${genreSwitchMonths} раз(а) за год вместе с вашим настроением.`,
          en: `Your #1 genre evolved ${genreSwitchMonths} times across the months of 2026.`,
        };
      case 'THE_ALBUM_DWELLER':
        return {
          ru: `${Math.round(albumFocusShare * 100)}% прослушиваний пришлись на полноценные альбомы и EP.`,
          en: `${Math.round(albumFocusShare * 100)}% of your listens came from full multi-track albums and EPs.`,
        };
      case 'THE_COLLECTOR':
        return {
          ru: `Ваша личная медиатека, лайки и подборки стали фундаментом года.`,
          en: `Your liked tracks, saved releases, and curated playlists shaped a true collection.`,
        };
      case 'THE_ALL_ROUNDER':
      default:
        return {
          ru: `Гармоничное сочетание фаворитов, свежих дропов и проверенных треков.`,
          en: `A balanced blend of trusted favorites, fresh releases, and steady discovery.`,
        };
    }
  };

  const pBase = catalog[primaryId];
  const pDesc = formatPrimaryDesc(primaryId);
  const primary: WrappedSoundStatusInfo = {
    ...pBase,
    descriptionRu: pDesc.ru,
    descriptionEn: pDesc.en,
  };

  const sBase = catalog[secondaryId];
  const sDesc = formatSecondaryDesc(secondaryId);
  const secondary: WrappedSoundStatusInfo = {
    ...sBase,
    descriptionRu: sDesc.ru,
    descriptionEn: sDesc.en,
  };

  let cohortRarity: Wrapped2026Summary['soundStatus']['cohortRarity'] = null;
  if (cohortStatusCounts) {
    const sampleSize = Object.values(cohortStatusCounts).reduce((sum, n) => sum + (Number(n) || 0), 0);
    // Only display rarity percentage if cohort sample size >= 10 qualified listeners
    if (sampleSize >= 10) {
      const countForStatus = Number(cohortStatusCounts[primaryId] || 0);
      const pct = Math.max(1, Math.round((countForStatus / sampleSize) * 100));
      const tier: WrappedRarityTier = pct >= 15 ? 'COMMON' : pct >= 5 ? 'UNCOMMON' : 'RARE';
      cohortRarity = { tier, percent: pct, sampleSize };
    }
  }

  return {
    qualified: true,
    primary,
    secondary,
    metrics: baseMetrics,
    cohortRarity,
  };
}

function buildSnippetForTrack(
  userId: string,
  screen: number,
  chapterKey: string,
  track: Track,
  cover: string,
  existing?: WrappedSoundtrackSnippet
): WrappedSoundtrackSnippet | null {
  if (!track.url) return null;
  if (existing && existing.trackId === track.id && existing.url === track.url) {
    return { ...existing, screen };
  }
  const dur = Math.max(0, Number(track.duration) || 0);
  const snippetLen = dur >= 14 ? 12 : Math.max(8, Math.min(12, Math.floor(dur) || 10));
  if (dur <= 12) {
    return {
      screen,
      trackId: track.id,
      title: track.title,
      artist: track.artist,
      cover,
      url: track.url,
      startSec: 0,
      durationSec: Math.min(12, Math.max(6, Math.floor(dur) || 10)),
    };
  }
  const minStart = dur * 0.25;
  const maxStart = Math.max(minStart, Math.min(dur * 0.65, dur - snippetLen - 1));
  const h = deterministicHash(`${userId}:${chapterKey}:${track.id}:2026`);
  const ratio = (h % 1000) / 1000;
  const startSec = Math.round((minStart + (maxStart - minStart) * ratio) * 10) / 10;
  return {
    screen,
    trackId: track.id,
    title: track.title,
    artist: track.artist,
    cover,
    url: track.url,
    startSec,
    durationSec: snippetLen,
  };
}

export function computeWrapped2026Summary(input: ComputeWrapped2026Input): Wrapped2026Summary {
  const {
    user,
    logs,
    tracks,
    albums,
    artistAccounts,
    playlists,
    likedTrackIds,
    likedAlbumIds,
    followedArtists,
    getTrackCover,
    getAlbumCover,
    getArtistAvatar,
    existingSnippets,
    existingVersion,
    cohortStatusCounts,
  } = input;

  const nowMs = input.nowMs ?? getGlobalNowMs();
  const startMs = Date.parse(WRAPPED_PERIOD_START_ISO);
  const endMs = Date.parse(WRAPPED_PERIOD_END_ISO);
  const isPartialYear = nowMs < endMs;

  // Build track resolution lookup (direct id + legacyIds)
  const tracksById = new Map<string, Track>();
  const canonicalIdByAnyId = new Map<string, string>();
  tracks.forEach(t => {
    tracksById.set(t.id, t);
    canonicalIdByAnyId.set(t.id, t.id);
    (t.legacyIds || []).forEach(lid => {
      if (lid && !canonicalIdByAnyId.has(lid)) canonicalIdByAnyId.set(lid, t.id);
    });
  });

  // Build album resolution lookup per trackId (prefer real non-announcement albums, multi-track albums over singles when duplicated)
  const albumByTrackId = new Map<string, Album>();
  const nonAnnouncementAlbums = albums.filter(a => !a.isUpcoming && !a.isAnnouncement);
  const sortedAlbumsForMapping = [...nonAnnouncementAlbums].sort((a, b) => {
    const lenDiff = (b.trackIds?.length || 0) - (a.trackIds?.length || 0);
    if (lenDiff !== 0) return lenDiff;
    return (b.year || 0) - (a.year || 0);
  });
  sortedAlbumsForMapping.forEach(alb => {
    (alb.trackIds || []).forEach(tid => {
      const cid = canonicalIdByAnyId.get(tid) || tid;
      if (!albumByTrackId.has(cid)) {
        albumByTrackId.set(cid, alb);
      }
    });
  });

  const resolveCover = (track: Track): string => {
    if (getTrackCover) {
      const c = getTrackCover(track);
      if (c) return c;
    }
    const alb = albumByTrackId.get(track.id);
    if (alb && getAlbumCover) {
      const c = getAlbumCover(alb.id);
      if (c) return c;
    }
    return track.cover || alb?.covers?.[0] || '';
  };

  // Filter strictly to 2026 logs & sort chronologically
  const logs2026 = logs
    .filter(l => l.trackId && Number.isFinite(l.timestamp) && l.timestamp >= startMs && l.timestamp < endMs)
    .sort((a, b) => a.timestamp - b.timestamp);

  const totalListens = logs2026.length;
  let matchedListens = 0;
  let totalSeconds = 0;

  const monthlyMap: WrappedMonthlyStat[] = Array.from({ length: 12 }, (_, idx) => ({
    monthIndex: idx,
    labelRu: MONTH_LABELS_RU[idx],
    labelEn: MONTH_LABELS_EN[idx],
    shortRu: MONTH_SHORT_RU[idx],
    shortEn: MONTH_SHORT_EN[idx],
    listens: 0,
    minutes: 0,
  }));

  const dayMap = new Map<string, { listens: number; seconds: number }>();
  const timeOfDay = { morning: 0, afternoon: 0, evening: 0, night: 0 };
  const weekdayVsWeekend = { weekday: 0, weekend: 0 };

  const trackAgg = new Map<
    string,
    {
      track: Track;
      listens: number;
      seconds: number;
      firstListenedAt: number;
      dayCounts: Map<string, number>;
    }
  >();

  const artistAgg = new Map<
    string,
    {
      displayName: string;
      listens: number;
      seconds: number;
      firstListenedAt: number;
      trackCounts: Map<string, number>;
    }
  >();

  const albumAgg = new Map<
    string,
    {
      album: Album;
      listens: number;
      seconds: number;
      trackCounts: Map<string, number>;
    }
  >();

  const genreAgg = new Map<
    string,
    { key: string; labelRu: string; labelEn: string; listens: number; seconds: number }
  >();
  const genreByMonth = Array.from({ length: 12 }, () => new Map<string, number>());
  const monthTrackCounts = Array.from({ length: 12 }, () => new Map<string, number>());
  const bucketTrackCounts: Record<'morning' | 'afternoon' | 'evening' | 'night', Map<string, number>> = {
    morning: new Map<string, number>(),
    afternoon: new Map<string, number>(),
    evening: new Map<string, number>(),
    night: new Map<string, number>(),
  };

  const releaseYearCounts = new Map<number, number>();
  let releaseYear2026Count = 0;
  let catalogBefore2026Count = 0;
  let multiTrackAlbumListens = 0;
  const dayOneDropsMap = new Map<string, { title: string; artist: string; albumTitle: string; cover?: string }>();

  let firstPlayEvent: Wrapped2026Summary['firstPlay'] = null;
  const eventArtistsList: Array<Set<string>> = [];

  for (const log of logs2026) {
    const cid = canonicalIdByAnyId.get(log.trackId) || log.trackId;
    const track = tracksById.get(cid);
    const d = new Date(log.timestamp);
    const monthIdx = d.getMonth();
    const dateKey = getLocalDateKeyFromTs(log.timestamp);
    const hour = d.getHours();
    const dayOfWeek = d.getDay();

    let hourBucket: 'morning' | 'afternoon' | 'evening' | 'night';
    if (hour >= 6 && hour < 12) {
      timeOfDay.morning++;
      hourBucket = 'morning';
    } else if (hour >= 12 && hour < 18) {
      timeOfDay.afternoon++;
      hourBucket = 'afternoon';
    } else if (hour >= 18 && hour < 24) {
      timeOfDay.evening++;
      hourBucket = 'evening';
    } else {
      timeOfDay.night++;
      hourBucket = 'night';
    }

    if (dayOfWeek === 0 || dayOfWeek === 6) weekdayVsWeekend.weekend++;
    else weekdayVsWeekend.weekday++;

    monthlyMap[monthIdx].listens++;
    const dayStat = dayMap.get(dateKey) || { listens: 0, seconds: 0 };
    dayStat.listens++;

    if (!track) {
      dayMap.set(dateKey, dayStat);
      continue;
    }

    matchedListens++;
    const dur = Math.max(0, Number(track.duration) || 0);
    totalSeconds += dur;
    monthlyMap[monthIdx].minutes += dur / 60;
    dayStat.seconds += dur;
    dayMap.set(dateKey, dayStat);

    const cover = resolveCover(track);
    if (!firstPlayEvent) {
      firstPlayEvent = {
        trackId: track.id,
        title: track.title,
        artist: track.artist,
        album: track.album,
        cover,
        timestamp: log.timestamp,
      };
    }

    // Track aggregation
    let tEntry = trackAgg.get(track.id);
    if (!tEntry) {
      tEntry = {
        track,
        listens: 0,
        seconds: 0,
        firstListenedAt: log.timestamp,
        dayCounts: new Map(),
      };
      trackAgg.set(track.id, tEntry);
    }
    tEntry.listens++;
    tEntry.seconds += dur;
    tEntry.dayCounts.set(dateKey, (tEntry.dayCounts.get(dateKey) || 0) + 1);
    monthTrackCounts[monthIdx].set(track.id, (monthTrackCounts[monthIdx].get(track.id) || 0) + 1);
    bucketTrackCounts[hourBucket].set(track.id, (bucketTrackCounts[hourBucket].get(track.id) || 0) + 1);

    // Album aggregation
    const album = albumByTrackId.get(track.id);
    if (album) {
      let aEntry = albumAgg.get(album.id);
      if (!aEntry) {
        aEntry = { album, listens: 0, seconds: 0, trackCounts: new Map() };
        albumAgg.set(album.id, aEntry);
      }
      aEntry.listens++;
      aEntry.seconds += dur;
      aEntry.trackCounts.set(track.id, (aEntry.trackCounts.get(track.id) || 0) + 1);

      if ((album.trackIds?.length || 0) >= 2 && album.type !== 'Single') {
        multiTrackAlbumListens++;
      }

      const relYear = extractReleaseDateParts(album.releaseDate)?.year || album.year || null;
      if (relYear && relYear >= 1950 && relYear <= 2030) {
        releaseYearCounts.set(relYear, (releaseYearCounts.get(relYear) || 0) + 1);
        if (relYear >= 2026) releaseYear2026Count++;
        else catalogBefore2026Count++;
      }
      if (album.releaseDate) {
        const relTs = getReleaseTimestamp(album.releaseDate, album.releaseTime || '00:00');
        if (Number.isFinite(relTs) && relYear === 2026 && log.timestamp >= relTs && log.timestamp - relTs <= 48 * 3600 * 1000) {
          if (!dayOneDropsMap.has(track.id)) {
            dayOneDropsMap.set(track.id, {
              title: track.title,
              artist: track.artist,
              albumTitle: album.title,
              cover,
            });
          }
        }
      }
    }

    // Artist attribution (primary + additional mainArtists, deduplicated)
    const attributedArtists = getTrackAttributedArtists(track, album);
    const artistKeysForEvent = new Set<string>();
    for (const artName of attributedArtists) {
      const aKey = artName.toLowerCase();
      artistKeysForEvent.add(aKey);
      let artEntry = artistAgg.get(aKey);
      if (!artEntry) {
        artEntry = {
          displayName: artName,
          listens: 0,
          seconds: 0,
          firstListenedAt: log.timestamp,
          trackCounts: new Map(),
        };
        artistAgg.set(aKey, artEntry);
      }
      artEntry.listens++;
      artEntry.seconds += dur;
      artEntry.trackCounts.set(track.id, (artEntry.trackCounts.get(track.id) || 0) + 1);
    }
    eventArtistsList.push(artistKeysForEvent);

    // Genre aggregation
    const normGenre = normalizeWrappedGenre(track.genre || album?.genre);
    if (normGenre.key !== 'other') {
      let gEntry = genreAgg.get(normGenre.key);
      if (!gEntry) {
        gEntry = { ...normGenre, listens: 0, seconds: 0 };
        genreAgg.set(normGenre.key, gEntry);
      }
      gEntry.listens++;
      gEntry.seconds += dur;
      genreByMonth[monthIdx].set(normGenre.key, (genreByMonth[monthIdx].get(normGenre.key) || 0) + 1);
    }
  }

  // Finalize monthly stats
  const monthlyBreakdown: WrappedMonthlyStat[] = monthlyMap.map(m => ({
    ...m,
    minutes: Math.round(m.minutes),
  }));
  const peakMonth =
    monthlyBreakdown.some(m => m.listens > 0)
      ? [...monthlyBreakdown].sort((a, b) => b.listens - a.listens || b.minutes - a.minutes)[0]
      : null;

  // Peak day & longest consecutive streak
  const sortedDateKeys = Array.from(dayMap.keys()).sort();
  let peakDay: Wrapped2026Summary['peakDay'] = null;
  let longestStreakDays = 0;
  let longestStreakStartKey: string | null = null;
  let longestStreakEndKey: string | null = null;

  if (sortedDateKeys.length > 0) {
    let bestDayKey = sortedDateKeys[0];
    let bestDayStat = dayMap.get(bestDayKey)!;
    for (const k of sortedDateKeys) {
      const st = dayMap.get(k)!;
      if (st.listens > bestDayStat.listens || (st.listens === bestDayStat.listens && st.seconds > bestDayStat.seconds)) {
        bestDayKey = k;
        bestDayStat = st;
      }
    }
    peakDay = {
      dateKey: bestDayKey,
      listens: bestDayStat.listens,
      minutes: Math.round(bestDayStat.seconds / 60),
    };

    let runStart = sortedDateKeys[0];
    let runLen = 1;
    longestStreakDays = 1;
    longestStreakStartKey = runStart;
    longestStreakEndKey = runStart;
    for (let i = 1; i < sortedDateKeys.length; i++) {
      const prevMs = parseDateKeyToUtcMidnight(sortedDateKeys[i - 1]);
      const currMs = parseDateKeyToUtcMidnight(sortedDateKeys[i]);
      if (Math.round((currMs - prevMs) / 86400000) === 1) {
        runLen++;
      } else {
        runStart = sortedDateKeys[i];
        runLen = 1;
      }
      if (runLen > longestStreakDays) {
        longestStreakDays = runLen;
        longestStreakStartKey = runStart;
        longestStreakEndKey = sortedDateKeys[i];
      }
    }
  }

  // Time of day dominant bucket
  const buckets = [
    ['morning', timeOfDay.morning],
    ['afternoon', timeOfDay.afternoon],
    ['evening', timeOfDay.evening],
    ['night', timeOfDay.night],
  ] as const;
  const dominantBucket = [...buckets].sort((a, b) => b[1] - a[1])[0][0];

  // Top 50 tracks
  const rankedTracksAll: WrappedTrackRankItem[] = Array.from(trackAgg.values())
    .map(entry => {
      let peakDayKey = '';
      let peakDayCount = 0;
      entry.dayCounts.forEach((cnt, dk) => {
        if (cnt > peakDayCount) {
          peakDayCount = cnt;
          peakDayKey = dk;
        }
      });
      return {
        trackId: entry.track.id,
        title: entry.track.title,
        artist: getTrackAttributedArtists(entry.track, albumByTrackId.get(entry.track.id)).join(', '),
        album: entry.track.album,
        cover: resolveCover(entry.track),
        duration: entry.track.duration || 0,
        url: entry.track.url || '',
        listens: entry.listens,
        minutes: Math.round(entry.seconds / 60),
        firstListenedAt: entry.firstListenedAt,
        peakDayCount,
        peakDayKey,
      };
    })
    .sort((a, b) => b.listens - a.listens || b.minutes - a.minutes || a.firstListenedAt - b.firstListenedAt);

  const topTracks = rankedTracksAll.slice(0, 50);
  const top50ListensSum = topTracks.reduce((sum, t) => sum + t.listens, 0);
  const top50SharePercent = matchedListens > 0 ? Math.min(100, Math.round((top50ListensSum / matchedListens) * 100)) : 0;

  // Top Artists
  const rankedArtistsAll = Array.from(artistAgg.entries())
    .map(([aKey, entry]) => {
      const acc =
        artistAccounts.find(a => (a.artistName || '').trim().toLowerCase() === aKey && a.status === 'APPROVED') ||
        artistAccounts.find(a => (a.artistName || '').trim().toLowerCase() === aKey);
      const topTrackPair = Array.from(entry.trackCounts.entries()).sort((a, b) => b[1] - a[1])[0];
      const topTrackObj = topTrackPair ? tracksById.get(topTrackPair[0]) : undefined;
      const avatar = acc?.avatarThumb || acc?.avatar || getArtistAvatar?.(entry.displayName) || (topTrackObj ? resolveCover(topTrackObj) : undefined);
      return {
        key: aKey,
        item: {
          name: acc?.artistName || entry.displayName,
          listens: entry.listens,
          minutes: Math.round(entry.seconds / 60),
          sharePercent: matchedListens > 0 ? Math.min(100, Math.round((entry.listens / matchedListens) * 100)) : 0,
          avatar,
          isVerified: Boolean(acc?.isVerified),
          isRegistered: Boolean(acc),
          topTrackTitle: topTrackObj?.title,
          topTrackCover: topTrackObj ? resolveCover(topTrackObj) : undefined,
          uniqueTracksListened: entry.trackCounts.size,
        } satisfies WrappedArtistRankItem,
        firstListenedAt: entry.firstListenedAt,
      };
    })
    .sort((a, b) => b.item.listens - a.item.listens || b.item.minutes - a.item.minutes);

  const allArtists = rankedArtistsAll.map(r => r.item);
  const topArtists = allArtists.slice(0, 5);
  const discoveredArtistsCount = rankedArtistsAll.filter(
    r => r.firstListenedAt >= Date.UTC(2026, 3, 1) || !topArtists.some(ta => ta.name === r.item.name)
  ).length;

  // Top Albums
  const topAlbums: WrappedAlbumRankItem[] = Array.from(albumAgg.values())
    .map(entry => {
      const favPair = Array.from(entry.trackCounts.entries()).sort((a, b) => b[1] - a[1])[0];
      const favTrack = favPair ? tracksById.get(favPair[0]) : undefined;
      return {
        albumId: entry.album.id,
        title: entry.album.title,
        artist: entry.album.artist,
        cover: getAlbumCover?.(entry.album.id) || entry.album.covers?.[0] || '',
        year: entry.album.year || 2026,
        type: entry.album.type || 'Album',
        listens: entry.listens,
        minutes: Math.round(entry.seconds / 60),
        favoriteTrackTitle: favTrack?.title || '',
        uniqueTracksListened: entry.trackCounts.size,
      };
    })
    .sort((a, b) => b.listens - a.listens || b.minutes - a.minutes)
    .slice(0, 5);

  // Top Genres
  const totalGenreListens = Array.from(genreAgg.values()).reduce((sum, g) => sum + g.listens, 0);
  const topGenres: WrappedGenreBreakdownItem[] = Array.from(genreAgg.values())
    .sort((a, b) => b.listens - a.listens || b.seconds - a.seconds)
    .slice(0, 5)
    .map(g => ({
      key: g.key,
      labelRu: g.labelRu,
      labelEn: g.labelEn,
      listens: g.listens,
      minutes: Math.round(g.seconds / 60),
      percentage: totalGenreListens > 0 ? Math.max(1, Math.round((g.listens / totalGenreListens) * 100)) : 0,
    }));

  // Genre month shifts for CHAMELEON status
  const monthlyTopGenres: string[] = [];
  for (const mMap of genreByMonth) {
    if (mMap.size === 0) continue;
    const totalInM = Array.from(mMap.values()).reduce((s, n) => s + n, 0);
    if (totalInM < 4) continue;
    const topG = Array.from(mMap.entries()).sort((a, b) => b[1] - a[1])[0][0];
    if (monthlyTopGenres.length === 0 || monthlyTopGenres[monthlyTopGenres.length - 1] !== topG) {
      monthlyTopGenres.push(topG);
    }
  }
  const genreSwitchMonths = Math.max(0, monthlyTopGenres.length - 1);

  // Obsession stats
  let peakTrackDay: Wrapped2026Summary['obsession']['peakTrackDay'] = null;
  for (const item of rankedTracksAll) {
    if (!peakTrackDay || item.peakDayCount > peakTrackDay.count) {
      peakTrackDay = {
        trackId: item.trackId,
        title: item.title,
        artist: item.artist,
        cover: item.cover,
        dateKey: item.peakDayKey,
        count: item.peakDayCount,
      };
    }
  }
  const uniqueTracksCount = trackAgg.size;
  const firstTimeListens = uniqueTracksCount;
  const repeatListens = Math.max(0, matchedListens - uniqueTracksCount);
  const repeatRatePercent = matchedListens > 0 ? Math.round((repeatListens / matchedListens) * 100) : 0;

  // Curator Stats
  const top50Set = new Set(topTracks.map(t => t.trackId));
  const likedSet = new Set(likedTrackIds);
  const topTracksLikedCount = Array.from(top50Set).filter(id => likedSet.has(id)).length;
  const createdPlaylistsCount = playlists.filter(p => !p.isSystem && p.ownerId === user.id && !p.id.startsWith('wrapped_')).length;
  const libraryScore =
    (likedTrackIds.length >= 15 ? 3 : likedTrackIds.length >= 5 ? 1 : 0) +
    (likedAlbumIds.length >= 5 ? 3 : likedAlbumIds.length >= 2 ? 1 : 0) +
    (followedArtists.length >= 5 ? 2 : 0) +
    (createdPlaylistsCount >= 2 ? 2 : 0);

  // Era Taste
  const totalYearTagged = releaseYear2026Count + catalogBefore2026Count;
  const releaseYear2026Share = totalYearTagged > 0 ? Math.round((releaseYear2026Count / totalYearTagged) * 100) : 0;
  const catalogBefore2026Share = totalYearTagged > 0 ? 100 - releaseYear2026Share : 0;
  const topReleaseYear =
    releaseYearCounts.size > 0
      ? Array.from(releaseYearCounts.entries()).sort((a, b) => b[1] - a[1])[0][0]
      : null;

  // Sound Status computation
  const top1Artist = rankedArtistsAll[0];
  const top2Artist = rankedArtistsAll[1];
  const topArtistShare = top1Artist && matchedListens > 0 ? top1Artist.item.listens / matchedListens : 0;
  const topArtist2Share = top2Artist && matchedListens > 0 ? top2Artist.item.listens / matchedListens : 0;
  let top2UnionEvents = 0;
  if (top1Artist && top2Artist) {
    for (const set of eventArtistsList) {
      if (set.has(top1Artist.key) || set.has(top2Artist.key)) top2UnionEvents++;
    }
  } else if (top1Artist) {
    top2UnionEvents = top1Artist.item.listens;
  }
  const top2CombinedShare = matchedListens > 0 ? top2UnionEvents / matchedListens : 0;
  const top3TracksListens = rankedTracksAll.slice(0, 3).reduce((s, t) => s + t.listens, 0);
  const top3TracksShare = matchedListens > 0 ? top3TracksListens / matchedListens : 0;
  const top1TrackShare = rankedTracksAll[0] && matchedListens > 0 ? rankedTracksAll[0].listens / matchedListens : 0;
  const repeatRatio = uniqueTracksCount > 0 ? matchedListens / uniqueTracksCount : 0;
  const albumFocusShare = matchedListens > 0 ? multiTrackAlbumListens / matchedListens : 0;
  const topGenreShare = totalGenreListens > 0 && topGenres[0] ? topGenres[0].listens / totalGenreListens : 0;

  const soundStatus = classifySoundStatus({
    totalListens,
    matchedListens,
    uniqueTracks: uniqueTracksCount,
    uniqueArtists: artistAgg.size,
    uniqueGenres: genreAgg.size,
    topGenreShare,
    topArtistShare,
    topArtist2Share,
    top2CombinedShare,
    top3TracksShare,
    top1TrackShare,
    repeatRatio,
    topArtistUniqueTracks: top1Artist?.item.uniqueTracksListened || 0,
    albumFocusShare,
    genreSwitchMonths,
    libraryScore,
    topArtistName: top1Artist?.item.name,
    secondArtistName: top2Artist?.item.name,
    cohortStatusCounts,
  });

  // Superlatives (strictly metric-backed, max 3)
  const superlatives: WrappedSuperlative[] = [];
  if (timeOfDay.night / Math.max(1, totalListens) >= 0.3) {
    superlatives.push({
      id: 'night_owl',
      titleRu: 'Ночной режим',
      titleEn: 'Night Shift',
      metric: `${Math.round((timeOfDay.night / Math.max(1, totalListens)) * 100)}%`,
      detailRu: `${timeOfDay.night} прослушиваний после полуночи`,
      detailEn: `${timeOfDay.night} listens logged between 00:00 and 06:00`,
    });
  }
  if (dayOneDropsMap.size >= 2) {
    superlatives.push({
      id: 'day_one',
      titleRu: 'В числе первых',
      titleEn: 'Day-One Ear',
      metric: `${dayOneDropsMap.size}`,
      detailRu: `Новых релизов 2026 послушано в первые 48 часов`,
      detailEn: `2026 drops played within 48 hours of release`,
    });
  }
  if (longestStreakDays >= 5) {
    superlatives.push({
      id: 'streak_master',
      titleRu: 'Без единой паузы',
      titleEn: 'Unbroken Streak',
      metric: `${longestStreakDays} дн.`,
      detailRu: `Самая длинная ежедневная серия в 2026 году`,
      detailEn: `Longest daily listening streak in 2026`,
    });
  }
  if (peakTrackDay && peakTrackDay.count >= 5 && superlatives.length < 3) {
    superlatives.push({
      id: 'single_day_record',
      titleRu: 'Личный рекорд дня',
      titleEn: 'Single-Day Record',
      metric: `${peakTrackDay.count}×`,
      detailRu: `Трек «${peakTrackDay.title}» за один день`,
      detailEn: `Plays of "${peakTrackDay.title}" in a single day`,
    });
  }

  // Aura Palette based on top genre & listening mood
  const primaryGenreKey = topGenres[0]?.key || 'other';
  const auraMap: Record<string, { primary: [number, number, number]; secondary: [number, number, number]; ru: string; en: string }> = {
    rap_hiphop: { primary: [217, 255, 0], secondary: [37, 99, 235], ru: 'Электрический хром и кислотный бит', en: 'Electric Chrome & Acid Pulse' },
    pop: { primary: [30, 215, 96], secondary: [59, 130, 246], ru: 'Неоновый глянец и яркий неон', en: 'Neon Gloss & Hyper Pop' },
    electronic: { primary: [37, 99, 235], secondary: [217, 255, 0], ru: 'Ультрасиний лазер и клубный стробоскоп', en: 'Cobalt Laser & Late Strobe' },
    rnb: { primary: [168, 85, 247], secondary: [37, 99, 235], ru: 'Полуночный бархат и глубокий бас', en: 'Midnight Velvet & Sub Bass' },
    other: { primary: [217, 255, 0], secondary: [30, 215, 96], ru: 'Чистый звук 2026', en: 'Pure 2026 Signal' },
  };
  const auraSpec = auraMap[primaryGenreKey] || auraMap.other;

  // --- Explicit vs Clean Profile ---
  let explicitListens = 0;
  let cleanListens = 0;
  let uniqueExplicitTracks = 0;
  trackAgg.forEach(entry => {
    if (entry.track.explicit) {
      explicitListens += entry.listens;
      uniqueExplicitTracks++;
    } else {
      cleanListens += entry.listens;
    }
  });
  const totalLabeledListens = explicitListens + cleanListens;
  const explicitPercent = totalLabeledListens > 0 ? Math.round((explicitListens / totalLabeledListens) * 100) : 0;
  const explicitProfile: Wrapped2026Summary['explicitProfile'] = {
    explicitListens,
    cleanListens,
    explicitPercent,
    cleanPercent: totalLabeledListens > 0 ? 100 - explicitPercent : 0,
    uniqueExplicitTracks,
  };

  // --- Collaboration & Feats Profile ---
  let collabListens = 0;
  let soloListens = 0;
  let uniqueCollabTracks = 0;
  let topCollabTrack: NonNullable<Wrapped2026Summary['collabProfile']>['topCollabTrack'] = null;
  for (const rt of rankedTracksAll) {
    const tr = tracksById.get(rt.trackId);
    if (!tr) continue;
    const alb = albumByTrackId.get(tr.id);
    const collabArtists = getTrackCollabArtists(tr, alb);
    const isCollab = collabArtists.length >= 2 || Boolean(tr.feat && tr.feat.trim());
    if (isCollab) {
      collabListens += rt.listens;
      uniqueCollabTracks++;
      if (!topCollabTrack) {
        topCollabTrack = {
          trackId: tr.id,
          title: tr.title,
          artistLine: collabArtists.join(' × '),
          artists: collabArtists,
          cover: rt.cover,
          listens: rt.listens,
          minutes: rt.minutes,
        };
      }
    } else {
      soloListens += rt.listens;
    }
  }
  const collabPercent = totalLabeledListens > 0 ? Math.round((collabListens / totalLabeledListens) * 100) : 0;
  const collabProfile: Wrapped2026Summary['collabProfile'] = {
    collabListens,
    soloListens,
    collabPercent,
    uniqueCollabTracks,
    topCollabTrack,
  };

  // --- Duration Distance Profile (Short vs Epic Tracks) ---
  let weightedDurSec = 0;
  let durListens = 0;
  let shortListens = 0;
  let midListens = 0;
  let longListens = 0;
  let shortestTrack: NonNullable<Wrapped2026Summary['durationProfile']>['shortestTrack'] = null;
  let longestTrack: NonNullable<Wrapped2026Summary['durationProfile']>['longestTrack'] = null;

  trackAgg.forEach(entry => {
    const dur = Math.round(Number(entry.track.duration) || 0);
    if (dur < 15) return;
    weightedDurSec += dur * entry.listens;
    durListens += entry.listens;
    if (dur < 150) shortListens += entry.listens;
    else if (dur < 210) midListens += entry.listens;
    else longListens += entry.listens;

    const artistLine = getTrackAttributedArtists(entry.track, albumByTrackId.get(entry.track.id)).join(', ');
    const cover = resolveCover(entry.track);
    if (!shortestTrack || dur < shortestTrack.duration) {
      shortestTrack = { trackId: entry.track.id, title: entry.track.title, artist: artistLine, cover, duration: dur };
    }
    if (!longestTrack || dur > longestTrack.duration) {
      longestTrack = { trackId: entry.track.id, title: entry.track.title, artist: artistLine, cover, duration: dur };
    }
  });
  const shortListensPercent = durListens > 0 ? Math.round((shortListens / durListens) * 100) : 0;
  const longListensPercent = durListens > 0 ? Math.round((longListens / durListens) * 100) : 0;
  const midListensPercent = durListens > 0 ? Math.max(0, 100 - shortListensPercent - longListensPercent) : 0;
  const durationProfile: Wrapped2026Summary['durationProfile'] = {
    avgDurationSec: durListens > 0 ? Math.round(weightedDurSec / durListens) : 0,
    shortListensPercent,
    midListensPercent,
    longListensPercent,
    shortestTrack,
    longestTrack,
  };

  // --- Community Comparison Profile (vs global Huevify catalog plays) ---
  const globalSortedTracks = [...tracks].sort((a, b) => (Number(b.plays) || 0) - (Number(a.plays) || 0));
  const top10GlobalIds = new Set(globalSortedTracks.slice(0, 10).map(t => t.id));
  const topTrackRankItem = rankedTracksAll[0];
  const topTrackGlobalIdx = topTrackRankItem
    ? globalSortedTracks.findIndex(t => t.id === topTrackRankItem.trackId)
    : -1;
  const topTrackObj = topTrackRankItem ? tracksById.get(topTrackRankItem.trackId) : undefined;
  const topTrackGlobalPlays = topTrackRankItem
    ? Math.max(topTrackRankItem.listens, Number(topTrackObj?.plays) || 0)
    : 0;
  const topTrackUserSharePercent =
    topTrackRankItem && topTrackGlobalPlays > 0
      ? Math.min(100, Math.round((topTrackRankItem.listens / topTrackGlobalPlays) * 100))
      : 0;

  let outsideTop10Listens = 0;
  const sortedGlobalPlays = globalSortedTracks.map(t => Number(t.plays) || 0);
  const medianGlobalPlays =
    sortedGlobalPlays.length > 0 ? sortedGlobalPlays[Math.floor(sortedGlobalPlays.length / 2)] : 0;
  let hiddenGemsCount = 0;
  trackAgg.forEach(entry => {
    if (!top10GlobalIds.has(entry.track.id)) {
      outsideTop10Listens += entry.listens;
    }
    if ((Number(entry.track.plays) || 0) <= Math.max(5, medianGlobalPlays)) {
      hiddenGemsCount++;
    }
  });
  const tasteUniquenessPercent =
    matchedListens > 0 ? Math.round((outsideTop10Listens / matchedListens) * 100) : 0;

  const communityStats: Wrapped2026Summary['communityStats'] = {
    topTrackGlobalRank: topTrackGlobalIdx >= 0 ? topTrackGlobalIdx + 1 : null,
    totalCatalogTracks: tracks.length,
    topTrackGlobalPlays,
    topTrackUserSharePercent,
    tasteUniquenessPercent,
    hiddenGemsCount,
  };

  // Deterministic Context-Matched & Anti-Repetition Soundtrack Snippets for screens 1..28
  // Reserves #1 Track for its true spotlight (Screen 14) and ensures diverse, screen-appropriate tracks across the story
  const soundtrackSnippets: Record<string, WrappedSoundtrackSnippet> = {};
  const playablePool = rankedTracksAll
    .map(rt => tracksById.get(rt.trackId))
    .filter((t): t is Track => Boolean(t && t.url));

  const getTrackGenreKey = (t: Track): string =>
    normalizeWrappedGenre(t.genre || albumByTrackId.get(t.id)?.genre).key;

  const getTrackReleaseYear = (t: Track): number | null => {
    const alb = albumByTrackId.get(t.id);
    if (!alb) return null;
    return extractReleaseDateParts(alb.releaseDate)?.year || alb.year || null;
  };

  // Pick Lyric Highlight from top track (or top 5 fallback) synced to its snippet time
  let lyricHighlight: Wrapped2026Summary['lyricHighlight'] = null;
  for (const rt of rankedTracksAll.slice(0, 5)) {
    const tr = tracksById.get(rt.trackId);
    if (!tr) continue;
    const preSnip = buildSnippetForTrack(user.id, 14, 'ch_top_track', tr, rt.cover);
    const candidate = pickLyricHighlightForTrack(tr, rt.artist, rt.cover, preSnip?.startSec);
    if (candidate) {
      lyricHighlight = candidate;
      break;
    }
  }

  const track1Id = playablePool[0]?.id;
  const trackUseCounts = new Map<string, number>();
  let prevScreenTrackId: string | null = null;

  const dedupePlayable = (list: Array<Track | undefined>): Track[] => {
    const seen = new Set<string>();
    const out: Track[] = [];
    for (const item of list) {
      if (item && item.url && !seen.has(item.id)) {
        seen.add(item.id);
        out.push(item);
      }
    }
    return out;
  };

  const rankByLeastUsed = (list: Track[]): Track[] =>
    list
      .map((t, idx) => ({ t, idx, uses: trackUseCounts.get(t.id) || 0 }))
      .sort((a, b) => a.uses - b.uses || a.idx - b.idx)
      .map(item => item.t);

  const selectCandidate = (
    primaryCandidates: Array<Track | undefined>,
    opts?: {
      allowTrack1?: boolean;
      allowSameAsPrev?: boolean;
      keepWithinPrimaryOnFallback?: boolean;
    }
  ): Track | undefined => {
    const primary = dedupePlayable(primaryCandidates);
    const allowTrack1 = Boolean(opts?.allowTrack1);
    const allowSameAsPrev = Boolean(opts?.allowSameAsPrev);

    const pickFrom = (pool: Track[], filterTrack1: boolean, filterPrev: boolean): Track | undefined => {
      let filtered = pool;
      if (filterPrev && prevScreenTrackId) {
        filtered = filtered.filter(t => t.id !== prevScreenTrackId);
      }
      if (filterTrack1 && track1Id) {
        filtered = filtered.filter(t => t.id !== track1Id);
      }
      if (filtered.length === 0) return undefined;
      return rankByLeastUsed(filtered)[0];
    };

    if (primary.length > 0) {
      // 1. Ideal: inside primary candidates, excluding Track #1 (unless allowed) and prev screen track
      const ideal = pickFrom(primary, !allowTrack1, !allowSameAsPrev);
      if (ideal) return ideal;
      // 2. Inside primary candidates, excluding Track #1 (even if same as prev)
      if (!allowTrack1) {
        const noTrack1 = pickFrom(primary, true, false);
        if (noTrack1) return noTrack1;
      }
      // 3. If subject-locked screen (e.g. #1 Artist or #1 Album single), stay inside primary even if Track #1
      if (opts?.keepWithinPrimaryOnFallback) {
        const withinPrimary = pickFrom(primary, false, !allowSameAsPrev) || pickFrom(primary, false, false);
        if (withinPrimary) return withinPrimary;
      }
    }

    // Fallback to overall playablePool (still prioritizing least-used & avoiding Track #1 / prev)
    return (
      pickFrom(playablePool, !allowTrack1, !allowSameAsPrev) ||
      pickFrom(playablePool, !allowTrack1, false) ||
      pickFrom(playablePool, false, !allowSameAsPrev) ||
      playablePool[0]
    );
  };

  const getAlbumTracks = (albumId: string): Track[] => {
    const alb = albumAgg.get(albumId)?.album;
    if (!alb) return [];
    const albTrackSet = new Set((alb.trackIds || []).map(tid => canonicalIdByAnyId.get(tid) || tid));
    return playablePool.filter(t => albTrackSet.has(t.id));
  };

  const getArtistTracks = (artistNameLower: string): Track[] =>
    playablePool.filter(t =>
      getTrackAttributedArtists(t, albumByTrackId.get(t.id)).some(a => a.toLowerCase() === artistNameLower)
    );

  // Cohesive Chapter-Based Soundtrack Snippets for screens 1..28
  // Groups related screens into 2-4 screen chapters for smooth continuous listening without rapid hopping,
  // while keeping #1 Track anchored to its spotlight chapter (Screens 14-16: #1 Track, Lyrics, Top 5 Tracks).
  const chapterResolved = new Map<string, Track | undefined>();
  const resolveChapterTrack = (
    chapterKey: string,
    resolver: () => Track | undefined
  ): Track | undefined => {
    if (chapterResolved.has(chapterKey)) {
      return chapterResolved.get(chapterKey);
    }
    const chosen = resolver();
    chapterResolved.set(chapterKey, chosen);
    if (chosen) {
      trackUseCounts.set(chosen.id, (trackUseCounts.get(chosen.id) || 0) + 1);
      prevScreenTrackId = chosen.id;
    }
    return chosen;
  };

  const pickChapterForScreen = (screen: number): { chapterKey: string; track?: Track } => {
    if (playablePool.length === 0) return { chapterKey: 'none', track: undefined };

    // Chapter 1 (Screens 1-2): Intro & Listening Overview -> Upbeat opener (not Track #1)
    if (screen <= 2) {
      return {
        chapterKey: 'ch_opener',
        track: resolveChapterTrack('ch_opener', () => selectCandidate(playablePool.slice(1, 6))),
      };
    }

    // Chapter 2 (Screen 3): First Play of Season -> Exact first play track
    if (screen === 3) {
      const fp = firstPlayEvent ? tracksById.get(firstPlayEvent.trackId) : undefined;
      return {
        chapterKey: 'ch_first',
        track: resolveChapterTrack('ch_first', () =>
          selectCandidate([fp], { allowTrack1: true, keepWithinPrimaryOnFallback: true })
        ),
      };
    }

    // Chapter 3 (Screens 4-5): Peak Month & Rhythm -> Top track from peak month / dominant time bucket
    if (screen <= 5) {
      return {
        chapterKey: 'ch_rhythm',
        track: resolveChapterTrack('ch_rhythm', () => {
          const peakTracks =
            peakMonth !== null
              ? Array.from(monthTrackCounts[peakMonth.monthIndex].entries())
                  .sort((a, b) => b[1] - a[1])
                  .map(([tid]) => tracksById.get(tid))
              : [];
          const bucketTracks = Array.from(bucketTrackCounts[dominantBucket].entries())
            .sort((a, b) => b[1] - a[1])
            .map(([tid]) => tracksById.get(tid));
          return selectCandidate([...peakTracks, ...bucketTracks]);
        }),
      };
    }

    // Chapter 4 (Screens 6-7): Genre #1 & Genre Mix -> Top track in Genre #1 (not Track #1)
    if (screen <= 7) {
      return {
        chapterKey: 'ch_genre',
        track: resolveChapterTrack('ch_genre', () => {
          const g1Key = topGenres[0]?.key;
          const g2Key = topGenres[1]?.key;
          const g1Tracks = g1Key ? playablePool.filter(t => getTrackGenreKey(t) === g1Key) : [];
          const g2Tracks = g2Key ? playablePool.filter(t => getTrackGenreKey(t) === g2Key) : [];
          return selectCandidate([...g1Tracks, ...g2Tracks]);
        }),
      };
    }

    // Chapter 5 (Screens 8-9): Explicit Index & Sound Status -> Matching explicit/clean track (not Track #1)
    if (screen <= 9) {
      return {
        chapterKey: 'ch_status',
        track: resolveChapterTrack('ch_status', () => {
          const matchingTracks =
            explicitProfile.explicitPercent > 0
              ? playablePool.filter(t => Boolean(t.explicit))
              : playablePool.filter(t => !t.explicit);
          return selectCandidate(matchingTracks);
        }),
      };
    }

    // Chapter 6 (Screen 10): Artist Discovery Cloud -> Non-#1 Artist track (never spoils #1 Artist)
    if (screen === 10) {
      return {
        chapterKey: 'ch_discovery',
        track: resolveChapterTrack('ch_discovery', () => {
          const a1Lower = topArtists[0]?.name.toLowerCase();
          const discoveryTracks = a1Lower
            ? playablePool.filter(
                t => !getTrackAttributedArtists(t, albumByTrackId.get(t.id)).some(a => a.toLowerCase() === a1Lower)
              )
            : playablePool;
          return selectCandidate(discoveryTracks);
        }),
      };
    }

    // Chapter 7 (Screens 11-12): #1 Artist & Top 5 Artists -> #1 Artist's track (prefers non-Track-#1 if 2+ tracks)
    if (screen <= 12) {
      return {
        chapterKey: 'ch_artist',
        track: resolveChapterTrack('ch_artist', () => {
          const a1Lower = topArtists[0]?.name.toLowerCase();
          const art1Tracks = a1Lower ? getArtistTracks(a1Lower) : [];
          return selectCandidate(art1Tracks, { keepWithinPrimaryOnFallback: true });
        }),
      };
    }

    // Chapter 8 (Screen 13): Collab of the Year -> Exact #1 Collab Track
    if (screen === 13) {
      const cTrack = topCollabTrack ? tracksById.get(topCollabTrack.trackId) : undefined;
      return {
        chapterKey: 'ch_collab',
        track: resolveChapterTrack('ch_collab', () =>
          selectCandidate([cTrack], { allowTrack1: true, keepWithinPrimaryOnFallback: true })
        ),
      };
    }

    // Chapter 9 (Screens 14-16): Track #1 Reveal, Lyric Spotlight & Top 5 Tracks -> #1 Track!
    if (screen <= 16) {
      if (screen === 15 && lyricHighlight) {
        const lTr = tracksById.get(lyricHighlight.trackId);
        if (lTr?.url && lTr.id !== playablePool[0]?.id) {
          return {
            chapterKey: 'ch_lyric',
            track: resolveChapterTrack('ch_lyric', () =>
              selectCandidate([lTr], { allowTrack1: true, keepWithinPrimaryOnFallback: true })
            ),
          };
        }
      }
      return {
        chapterKey: 'ch_top_track',
        track: resolveChapterTrack('ch_top_track', () =>
          selectCandidate([playablePool[0]], {
            allowTrack1: true,
            allowSameAsPrev: true,
            keepWithinPrimaryOnFallback: true,
          })
        ),
      };
    }

    // Chapter 10 (Screens 17-18): Top 50 Playlist & Breakdown -> Fresh favorite from Top 25 (not Track #1)
    if (screen <= 18) {
      return {
        chapterKey: 'ch_top50',
        track: resolveChapterTrack('ch_top50', () => selectCandidate(playablePool.slice(1, 25))),
      };
    }

    // Chapter 11 (Screens 19-20): Release of the Season #1 & Top 5 Releases -> Track from #1 Album
    if (screen <= 20) {
      return {
        chapterKey: 'ch_album',
        track: resolveChapterTrack('ch_album', () => {
          const alb1Tracks = topAlbums[0] ? getAlbumTracks(topAlbums[0].albumId) : [];
          return selectCandidate(alb1Tracks, { keepWithinPrimaryOnFallback: true });
        }),
      };
    }

    // Chapter 12 (Screen 21): Duration Distance -> Longest or Shortest track
    if (screen === 21) {
      return {
        chapterKey: 'ch_duration',
        track: resolveChapterTrack('ch_duration', () => {
          const longTr = longestTrack ? tracksById.get(longestTrack.trackId) : undefined;
          const shortTr = shortestTrack ? tracksById.get(shortestTrack.trackId) : undefined;
          return selectCandidate([longTr, shortTr]);
        }),
      };
    }

    // Chapter 13 (Screens 22-23): Obsession Peak Day & Library -> Peak Day track
    if (screen <= 23) {
      return {
        chapterKey: 'ch_obsession',
        track: resolveChapterTrack('ch_obsession', () => {
          const obsTrk = peakTrackDay ? tracksById.get(peakTrackDay.trackId) : undefined;
          return selectCandidate([obsTrk], { allowTrack1: true, keepWithinPrimaryOnFallback: true });
        }),
      };
    }

    // Chapter 14 (Screen 24): Era & Fresh Releases -> Exact track from the 4 displayed dayOneDrops (or topReleaseYear)
    if (screen === 24) {
      const shownDropIds = Array.from(dayOneDropsMap.keys()).slice(0, 4);
      if (shownDropIds.length > 0) {
        return {
          chapterKey: 'ch_era_drops',
          track: resolveChapterTrack('ch_era_drops', () => {
            const dropTracks = shownDropIds.map(id => tracksById.get(id));
            return selectCandidate(dropTracks, { keepWithinPrimaryOnFallback: true });
          }),
        };
      }
      return {
        chapterKey: 'ch_era',
        track: resolveChapterTrack('ch_era', () => {
          const eraTracks = topReleaseYear
            ? playablePool.filter(t => getTrackReleaseYear(t) === topReleaseYear)
            : playablePool;
          return selectCandidate(eraTracks);
        }),
      };
    }

    // Chapter 15 (Screens 25-28): Aura, Community Compare, Summary & Final Card -> Cohesive closing anthem
    return {
      chapterKey: 'ch_finale',
      track: resolveChapterTrack('ch_finale', () => {
        const hiddenGemTracks = playablePool.filter(t => !top10GlobalIds.has(t.id));
        return selectCandidate([...playablePool.slice(1, 10), ...hiddenGemTracks]);
      }),
    };
  };

  const canReuseExistingSnippets = typeof existingVersion === 'number' && existingVersion >= 8;
  for (let s = 1; s <= 28; s++) {
    const { chapterKey, track: tr } = pickChapterForScreen(s);
    if (!tr) continue;
    const key = String(s);
    const snippet = buildSnippetForTrack(
      user.id,
      s,
      chapterKey,
      tr,
      resolveCover(tr),
      canReuseExistingSnippets ? existingSnippets?.[key] : undefined
    );
    if (snippet) soundtrackSnippets[key] = snippet;
  }

  return {
    version: WRAPPED_DATA_VERSION,
    year: WRAPPED_YEAR,
    userId: user.id,
    displayName: user.displayName || user.username,
    avatar: user.avatarThumb || user.avatar,
    generatedAt: new Date(nowMs).toISOString(),
    periodStartISO: WRAPPED_PERIOD_START_ISO,
    periodEndISO: WRAPPED_PERIOD_END_ISO,
    isPartialYear,
    hasAnyData: totalListens > 0,
    totalListens,
    matchedListens,
    totalSeconds: Math.round(totalSeconds),
    totalMinutes: Math.round(totalSeconds / 60),
    totalHours: Math.round((totalSeconds / 3600) * 10) / 10,
    uniqueTracksCount,
    uniqueArtistsCount: artistAgg.size,
    uniqueAlbumsCount: albumAgg.size,
    uniqueGenresCount: genreAgg.size,
    activeDaysCount: dayMap.size,
    longestStreakDays,
    longestStreakStartKey,
    longestStreakEndKey,
    firstPlay: firstPlayEvent,
    peakMonth,
    monthlyBreakdown,
    peakDay,
    timeOfDay: {
      ...timeOfDay,
      dominantBucket,
    },
    weekdayVsWeekend,
    topGenres,
    soundStatus,
    discoveredArtistsCount,
    topArtists,
    allArtists,
    topTracks,
    top50PlaylistId: `wrapped_2026_${user.id}`,
    top50SharePercent,
    topAlbums,
    obsession: {
      peakTrackDay,
      repeatListens,
      firstTimeListens,
      repeatRatePercent,
    },
    curatorStats: {
      likedTracksCount: likedTrackIds.length,
      likedAlbumsCount: likedAlbumIds.length,
      followedArtistsCount: followedArtists.length,
      createdPlaylistsCount,
      topTracksLikedCount,
    },
    eraTaste: {
      releaseYear2026Share,
      catalogBefore2026Share,
      topReleaseYear,
      freshDropCount: dayOneDropsMap.size,
      dayOneDrops: Array.from(dayOneDropsMap.values()).slice(0, 4),
    },
    auraPalette: {
      primaryRgb: auraSpec.primary,
      secondaryRgb: auraSpec.secondary,
      moodRu: auraSpec.ru,
      moodEn: auraSpec.en,
    },
    explicitProfile,
    collabProfile,
    lyricHighlight,
    durationProfile,
    communityStats,
    superlatives: superlatives.slice(0, 3),
    soundtrackSnippets,
  };
}
