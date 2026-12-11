/**
 * Utility functions for release date formatting and parsing.
 * 
 * Ensures consistent release date presentation across all timezones.
 * When an artist sets a release date (e.g. "2026-02-15 00:00:00" in UTC or Moscow time),
 * users in any timezone (whether UTC-8, UTC+0, or UTC+5) will see the exact intended release date
 * ("15 февраля 2026 г.") rather than rolling over to "14 февраля" due to local timezone offsets.
 */

const MONTH_NAMES_RU: Record<number, string> = {
  1: 'января',
  2: 'февраля',
  3: 'марта',
  4: 'апреля',
  5: 'мая',
  6: 'июня',
  7: 'июля',
  8: 'августа',
  9: 'сентября',
  10: 'октября',
  11: 'ноября',
  12: 'декабря'
};

const MONTH_NAMES_EN: Record<number, string> = {
  1: 'January',
  2: 'February',
  3: 'March',
  4: 'April',
  5: 'May',
  6: 'June',
  7: 'July',
  8: 'August',
  9: 'September',
  10: 'October',
  11: 'November',
  12: 'December'
};

export interface ExtractedDateParts {
  year: number;
  month: number; // 1-12
  day: number;   // 1-31
}

/**
 * Extracts the calendar year, month, and day as originally specified by the artist/creator,
 * completely immune to client timezone shifts.
 */
export function extractReleaseDateParts(dateString?: string): ExtractedDateParts | null {
  if (!dateString) return null;
  const str = String(dateString).trim();
  if (!str) return null;

  // Legacy releases store the selected UTC+3 date/time as a UTC timestamp.
  // Recover the intended calendar date for those values.
  const isUtcMidnightAnchor = /T00:00:00(?:\.000)?(?:Z|\+00:00)$/i.test(str);
  if (!isUtcMidnightAnchor && /T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(str)) {
    const parsed = new Date(str);
    if (!isNaN(parsed.getTime())) {
      const utcPlusThree = new Date(parsed.getTime() + 3 * 60 * 60 * 1000);
      return {
        year: utcPlusThree.getUTCFullYear(),
        month: utcPlusThree.getUTCMonth() + 1,
        day: utcPlusThree.getUTCDate()
      };
    }
  }

  // 1. Matches standard YYYY-MM-DD (e.g. "2026-02-15", "2026-02-15T...", "2026-02-15 00:00:00")
  const ymdMatch = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (ymdMatch) {
    const year = parseInt(ymdMatch[1], 10);
    const month = parseInt(ymdMatch[2], 10);
    const day = parseInt(ymdMatch[3], 10);
    if (!isNaN(year) && !isNaN(month) && !isNaN(day)) {
      return { year, month, day };
    }
  }

  // 2. Matches DD.MM.YYYY or DD/MM/YYYY
  const dmyMatch = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const month = parseInt(dmyMatch[2], 10);
    const year = parseInt(dmyMatch[3], 10);
    if (!isNaN(year) && !isNaN(month) && !isNaN(day)) {
      return { year, month, day };
    }
  }

  // 3. Fallback to UTC components of parsed Date object
  try {
    const parsed = new Date(str);
    if (!isNaN(parsed.getTime())) {
      return {
        year: parsed.getUTCFullYear(),
        month: parsed.getUTCMonth() + 1,
        day: parsed.getUTCDate()
      };
    }
  } catch {
    // ignore
  }

  return null;
}

export function getReleaseTimestamp(dateString?: string, time = '00:00'): number {
  if (!dateString) return NaN;
  const str = String(dateString).trim();
  if (!str) return NaN;

  const rawTime = String(time || '00:00').trim();
  const timeMatch = rawTime.match(/^(\d{1,2}):(\d{2})/);
  const normalizedTime = timeMatch
    ? `${timeMatch[1].padStart(2, '0')}:${timeMatch[2]}`
    : '00:00';
  const hasExplicitCustomTime = normalizedTime !== '00:00';

  // Existing releases may store the complete release instant in an ISO timestamp.
  if (
    !hasExplicitCustomTime &&
    !/T00:00:00(?:\.000)?(?:Z|\+00:00)$/i.test(str) &&
    /T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(str)
  ) {
    return new Date(str).getTime();
  }

  const parts = extractReleaseDateParts(str);
  if (!parts) return NaN;
  const date = `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
  return new Date(`${date}T${normalizedTime}:00+03:00`).getTime();
}

/**
 * Formats a release date consistently across all client timezones.
 * Example outputs:
 * - "15 февраля 2026 г." (Russian)
 * - "February 15, 2026" (English)
 */
export function formatReleaseDateDisplay(dateString?: string, isEnglish?: boolean): string {
  if (!dateString) return '';
  const parts = extractReleaseDateParts(dateString);
  if (!parts) return dateString;

  const { year, month, day } = parts;

  if (isEnglish) {
    const monthName = MONTH_NAMES_EN[month] || String(month);
    return `${monthName} ${day}, ${year}`;
  }

  const monthName = MONTH_NAMES_RU[month] || String(month);
  return `${day} ${monthName} ${year} г.`;
}

/**
 * Formats release date as DD/MM/YYYY consistently across timezones.
 */
export function formatNumericReleaseDate(dateString?: string): string {
  if (!dateString) return '';
  const parts = extractReleaseDateParts(dateString);
  if (!parts) return dateString;

  const dayStr = String(parts.day).padStart(2, '0');
  const monthStr = String(parts.month).padStart(2, '0');
  return `${dayStr}/${monthStr}/${parts.year}`;
}

/**
 * Returns the timestamp (ms) of the current 15-minute wall-clock slot
 * aligned to 00:00, 00:15, 00:30, 00:45, etc.
 */
export function getCurrentQuarterHourSlotMs(now: number = Date.now()): number {
  const date = new Date(now);
  const slotMinute = Math.floor(date.getMinutes() / 15) * 15;
  date.setMinutes(slotMinute, 0, 0);
  return date.getTime();
}

/**
 * Returns the timestamp (ms) of the next 15-minute wall-clock boundary
 * (:00, :15, :30, :45).
 */
export function getNextQuarterHourSlotMs(now: number = Date.now()): number {
  const date = new Date(getCurrentQuarterHourSlotMs(now));
  date.setMinutes(date.getMinutes() + 15, 0, 0);
  return date.getTime();
}

/**
 * Returns YYYY-MM-DD in the user's local timezone.
 */
export function getLocalDateKey(now: number = Date.now()): string {
  const date = new Date(now);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Returns the timestamp (ms) of 00:00:00.000 in the user's local timezone
 * for a given YYYY-MM-DD date key or timestamp.
 */
export function getLocalDayStartMs(dateKeyOrNow: string | number = Date.now()): number {
  if (typeof dateKeyOrNow === 'string') {
    const match = dateKeyOrNow.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) {
      const year = parseInt(match[1], 10);
      const month = parseInt(match[2], 10);
      const day = parseInt(match[3], 10);
      return new Date(year, month - 1, day, 0, 0, 0, 0).getTime();
    }
  }
  const date = new Date(typeof dateKeyOrNow === 'number' ? dateKeyOrNow : Date.now());
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/**
 * Returns the timestamp (ms) of the next 00:00:00.000 in the user's local timezone.
 */
export function getNextLocalMidnightMs(now: number = Date.now()): number {
  const date = new Date(now);
  date.setHours(24, 0, 0, 0);
  return date.getTime();
}

// --- Global Network Time Anchor (immune to device clock tampering) ---
let anchorServerUtcMs: number | null = null;
let anchorPerfMs = 0;
let lastSyncAttemptPerfMs = 0;
let inFlightTimeSync: Promise<boolean> | null = null;
const globalTimeListeners = new Set<() => void>();

const getMonotonicNow = (): number => {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
};

const setGlobalTimeAnchor = (serverUtcMs: number, rttMs: number) => {
  const perfNow = getMonotonicNow();
  anchorServerUtcMs = serverUtcMs + Math.max(0, Math.min(2000, rttMs)) / 2;
  anchorPerfMs = perfNow;
  globalTimeListeners.forEach(listener => {
    try {
      listener();
    } catch {
      // ignore subscriber error
    }
  });
};

export function isGlobalTimeSynced(): boolean {
  return anchorServerUtcMs !== null;
}

export function getGlobalNowMs(): number {
  if (anchorServerUtcMs !== null) {
    return Math.round(anchorServerUtcMs + (getMonotonicNow() - anchorPerfMs));
  }
  return Date.now();
}

export function subscribeGlobalTimeSync(listener: () => void): () => void {
  globalTimeListeners.add(listener);
  return () => {
    globalTimeListeners.delete(listener);
  };
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetch(url, {
      ...init,
      signal: controller ? controller.signal : undefined
    });
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

export async function syncGlobalServerTime(timeoutMs: number = 1500, force: boolean = false): Promise<boolean> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return false;

  const nowPerf = getMonotonicNow();
  if (!force && anchorServerUtcMs !== null && nowPerf - lastSyncAttemptPerfMs < 60_000) {
    return true;
  }
  if (inFlightTimeSync) return inFlightTimeSync;

  lastSyncAttemptPerfMs = nowPerf;
  inFlightTimeSync = (async () => {
    // 1. Primary: Cloudflare edge trace (CORS-enabled, independent of both device clock & localhost)
    try {
      const startPerf = getMonotonicNow();
      const res = await fetchWithTimeout(
        `https://cloudflare.com/cdn-cgi/trace`,
        { method: 'GET', cache: 'no-store' },
        timeoutMs
      );
      if (res.ok) {
        const text = await res.text();
        const match = text.match(/(?:^|\n)ts=([0-9]+(?:\.[0-9]+)?)/);
        if (match) {
          const tsMs = Math.round(parseFloat(match[1]) * 1000);
          if (Number.isFinite(tsMs) && tsMs > 1700000000000) {
            setGlobalTimeAnchor(tsMs, getMonotonicNow() - startPerf);
            return true;
          }
        }
      }
    } catch {
      // fall through to same-origin server header
    }

    // 2. Fallback: Same-origin HTTP Date header (reliable on deployed Cloud Run / CDN / prod servers)
    try {
      if (window.location.origin.startsWith('http')) {
        const startPerf = getMonotonicNow();
        const res = await fetchWithTimeout(
          `${window.location.origin}/?_gtime=${Math.floor(startPerf)}`,
          { method: 'HEAD', cache: 'no-store' },
          timeoutMs
        );
        const dateHeader = res.headers.get('date');
        if (dateHeader) {
          const parsedMs = Date.parse(dateHeader);
          if (Number.isFinite(parsedMs) && parsedMs > 1700000000000) {
            setGlobalTimeAnchor(parsedMs, getMonotonicNow() - startPerf);
            return true;
          }
        }
      }
    } catch {
      // offline or unreachable
    }

    return anchorServerUtcMs !== null;
  })().finally(() => {
    inFlightTimeSync = null;
  });

  return inFlightTimeSync;
}

// Kick off initial global time sync immediately on module load
if (typeof window !== 'undefined') {
  void syncGlobalServerTime(1500, true);
}

