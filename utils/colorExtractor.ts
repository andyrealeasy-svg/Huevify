/**
 * Dynamic Cover Color Extractor for Huevify
 * Extracts dominant / atmospheric palettes from track covers with persistent LRU caching,
 * in-flight request deduplication, and unified CORS handling so images aren't fetched multiple times.
 */

import { StorageService } from '../services/storage';

export interface ExtractedColors {
  primary: string;
  dark: string;
  gradient: string;
  glow: string;
  rgb: [number, number, number];
  backgroundColor?: string;
  backgroundRgb?: [number, number, number];
  backgroundGradient?: string;
}

const COLOR_CACHE_KEY = 'huevify_color_cache_v1';
const MAX_PERSISTENT_COLORS = 200;

// In-memory cache + in-flight deduplication map
const colorCache = new Map<string, ExtractedColors>();
const pendingExtractions = new Map<string, Promise<ExtractedColors>>();
let persistentHydrated = false;

function hydratePersistentColors(): void {
  if (persistentHydrated) return;
  persistentHydrated = true;
  try {
    const saved = StorageService.load<Record<string, ExtractedColors>>(COLOR_CACHE_KEY, {});
    if (saved && typeof saved === 'object') {
      Object.entries(saved).forEach(([url, palette]) => {
        if (url && palette && palette.gradient) {
          colorCache.set(url, palette);
        }
      });
    }
  } catch {
    // ignore storage errors
  }
}

function persistColorEntry(imageUrl: string, palette: ExtractedColors): void {
  if (!imageUrl || imageUrl.startsWith('data:') || imageUrl.startsWith('blob:')) return;
  colorCache.set(imageUrl, palette);
  try {
    const saved = StorageService.load<Record<string, ExtractedColors>>(COLOR_CACHE_KEY, {});
    const entries = Object.entries(saved || {}).filter(([k]) => k !== imageUrl);
    entries.push([imageUrl, palette]);
    if (entries.length > MAX_PERSISTENT_COLORS) {
      entries.splice(0, entries.length - MAX_PERSISTENT_COLORS);
    }
    StorageService.save(COLOR_CACHE_KEY, Object.fromEntries(entries));
  } catch {
    // ignore storage errors
  }
}

export function getCachedColor(imageUrl: string): ExtractedColors | null {
  hydratePersistentColors();
  return colorCache.get(imageUrl) || null;
}

const DEFAULT_PALETTE: ExtractedColors = {
  primary: 'rgb(55, 65, 81)',
  dark: 'rgb(15, 18, 25)',
  gradient: 'linear-gradient(180deg, #2b3040 0%, #171b24 45%, #0f1117 75%, #08090c 100%)',
  glow: 'radial-gradient(circle at 50% 35%, rgba(65, 75, 95, 0.45) 0%, transparent 70%)',
  rgb: [43, 48, 64],
  backgroundColor: 'rgb(35, 40, 52)',
  backgroundRgb: [35, 40, 52],
  backgroundGradient:
    'linear-gradient(180deg, #232834 0%, rgba(25, 30, 42, 0.6) 40%, rgba(18, 18, 18, 0.95) 75%, #121212 100%)',
};

export function getHashPalette(seed: string): ExtractedColors {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = seed.charCodeAt(i) + ((hash << 5) - hash);
  }
  const hue = Math.abs(hash) % 360;
  const s = 55;
  const l = 32;

  const c = (1 - Math.abs(2 * (l / 100) - 1)) * (s / 100);
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l / 100 - c / 2;
  let r = 0,
    g = 0,
    b = 0;
  if (hue < 60) {
    r = c;
    g = x;
  } else if (hue < 120) {
    r = x;
    g = c;
  } else if (hue < 180) {
    g = c;
    b = x;
  } else if (hue < 240) {
    g = x;
    b = c;
  } else if (hue < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }

  const targetR = Math.round((r + m) * 255);
  const targetG = Math.round((g + m) * 255);
  const targetB = Math.round((b + m) * 255);

  return buildPalette(targetR, targetG, targetB);
}

function buildPalette(
  r: number,
  g: number,
  b: number,
  bgR?: number,
  bgG?: number,
  bgB?: number
): ExtractedColors {
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  let balancedR = r;
  let balancedG = g;
  let balancedB = b;

  if (lum > 145) {
    const factor = 145 / lum;
    balancedR = Math.round(r * factor);
    balancedG = Math.round(g * factor);
    balancedB = Math.round(b * factor);
  } else if (lum < 35) {
    const boost = 35 / Math.max(lum, 10);
    balancedR = Math.min(255, Math.round(r * boost));
    balancedG = Math.min(255, Math.round(g * boost));
    balancedB = Math.min(255, Math.round(b * boost));
  }

  const rMid = Math.round(balancedR * 0.45);
  const gMid = Math.round(balancedG * 0.45);
  const bMid = Math.round(balancedB * 0.45);

  const rDark = Math.round(balancedR * 0.18);
  const gDark = Math.round(balancedG * 0.18);
  const bDark = Math.round(balancedB * 0.18);

  const gradient = `linear-gradient(180deg, rgb(${balancedR}, ${balancedG}, ${balancedB}) 0%, rgb(${rMid}, ${gMid}, ${bMid}) 42%, rgb(${rDark}, ${gDark}, ${bDark}) 75%, #09090b 100%)`;
  const glow = `radial-gradient(circle at 50% 32%, rgba(${balancedR}, ${balancedG}, ${balancedB}, 0.55) 0%, transparent 68%)`;

  let finalBgR = bgR !== undefined ? bgR : balancedR;
  let finalBgG = bgG !== undefined ? bgG : balancedG;
  let finalBgB = bgB !== undefined ? bgB : balancedB;

  const bgLum = 0.299 * finalBgR + 0.587 * finalBgG + 0.114 * finalBgB;
  if (bgLum > 135) {
    const factor = 135 / bgLum;
    finalBgR = Math.round(finalBgR * factor);
    finalBgG = Math.round(finalBgG * factor);
    finalBgB = Math.round(finalBgB * factor);
  } else if (bgLum < 24) {
    const boost = 24 / Math.max(bgLum, 8);
    finalBgR = Math.min(255, Math.round(finalBgR * boost));
    finalBgG = Math.min(255, Math.round(finalBgG * boost));
    finalBgB = Math.min(255, Math.round(finalBgB * boost));
  }

  const bgMidR = Math.round(finalBgR * 0.48);
  const bgMidG = Math.round(finalBgG * 0.48);
  const bgMidB = Math.round(finalBgB * 0.48);

  const backgroundGradient = `linear-gradient(180deg, rgb(${finalBgR}, ${finalBgG}, ${finalBgB}) 0%, rgba(${bgMidR}, ${bgMidG}, ${bgMidB}, 0.7) 28%, rgba(${bgMidR}, ${bgMidG}, ${bgMidB}, 0.35) 50%, rgba(18, 18, 18, 0.8) 72%, #121212 95%, #121212 100%)`;

  return {
    primary: `rgb(${balancedR}, ${balancedG}, ${balancedB})`,
    dark: `rgb(${rDark}, ${gDark}, ${bDark})`,
    gradient,
    glow,
    rgb: [balancedR, balancedG, balancedB],
    backgroundColor: `rgb(${finalBgR}, ${finalBgG}, ${finalBgB})`,
    backgroundRgb: [finalBgR, finalBgG, finalBgB],
    backgroundGradient,
  };
}

function processImageElement(img: HTMLImageElement): ExtractedColors {
  const canvas = document.createElement('canvas');
  const size = 56;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return DEFAULT_PALETTE;

  ctx.drawImage(img, 0, 0, size, size);
  const imageData = ctx.getImageData(0, 0, size, size);
  const data = imageData.data;

  const edgeMargin = Math.max(2, Math.floor(size * 0.14));
  const bgBins: Map<number, { count: number; sumR: number; sumG: number; sumB: number }> = new Map();

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const isPerimeter =
        x < edgeMargin || x >= size - edgeMargin || y < edgeMargin || y >= size - edgeMargin;
      if (!isPerimeter) continue;

      const idx = (y * size + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const a = data[idx + 3];

      if (a < 128) continue;

      const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      const existing = bgBins.get(key);
      if (existing) {
        existing.count += 1;
        existing.sumR += r;
        existing.sumG += g;
        existing.sumB += b;
      } else {
        bgBins.set(key, { count: 1, sumR: r, sumG: g, sumB: b });
      }
    }
  }

  let bestBgBin: { count: number; sumR: number; sumG: number; sumB: number } | null = null;
  let maxBgCount = -1;
  for (const bin of bgBins.values()) {
    if (bin.count > maxBgCount) {
      maxBgCount = bin.count;
      bestBgBin = bin;
    }
  }

  let bgTargetR: number | undefined;
  let bgTargetG: number | undefined;
  let bgTargetB: number | undefined;

  if (bestBgBin && bestBgBin.count > 0) {
    bgTargetR = Math.round(bestBgBin.sumR / bestBgBin.count);
    bgTargetG = Math.round(bestBgBin.sumG / bestBgBin.count);
    bgTargetB = Math.round(bestBgBin.sumB / bestBgBin.count);
  }

  const bins: Map<
    number,
    { count: number; totalWeight: number; sumR: number; sumG: number; sumB: number; maxSat: number }
  > = new Map();

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = data[i + 3];

    if (a < 128) continue;

    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;
    const sat = max === 0 ? 0 : delta / max;
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

    if (lum > 0.94 && sat < 0.15) continue;
    if (lum < 0.06) continue;

    const weight = 1 + sat * 3.5 + (1 - Math.abs(lum - 0.5) * 1.8);
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);

    const existing = bins.get(key);
    if (existing) {
      existing.count += 1;
      existing.totalWeight += weight;
      existing.sumR += r;
      existing.sumG += g;
      existing.sumB += b;
      if (sat > existing.maxSat) existing.maxSat = sat;
    } else {
      bins.set(key, {
        count: 1,
        totalWeight: weight,
        sumR: r,
        sumG: g,
        sumB: b,
        maxSat: sat,
      });
    }
  }

  if (bins.size === 0) {
    return bgTargetR !== undefined
      ? buildPalette(bgTargetR, bgTargetG!, bgTargetB!, bgTargetR, bgTargetG!, bgTargetB!)
      : DEFAULT_PALETTE;
  }

  let bestBin: { count: number; sumR: number; sumG: number; sumB: number } | null = null;
  let highestScore = -1;

  for (const bin of bins.values()) {
    const score = bin.totalWeight * (1 + bin.maxSat * 2.2);
    if (score > highestScore) {
      highestScore = score;
      bestBin = bin;
    }
  }

  if (!bestBin || bestBin.count === 0) {
    return bgTargetR !== undefined
      ? buildPalette(bgTargetR, bgTargetG!, bgTargetB!, bgTargetR, bgTargetG!, bgTargetB!)
      : DEFAULT_PALETTE;
  }

  const targetR = Math.round(bestBin.sumR / bestBin.count);
  const targetG = Math.round(bestBin.sumG / bestBin.count);
  const targetB = Math.round(bestBin.sumB / bestBin.count);

  return buildPalette(targetR, targetG, targetB, bgTargetR, bgTargetG, bgTargetB);
}

/**
 * Extract dominant vibrant palette from an image URL.
 * Deduplicates simultaneous calls, uses persistent LRU cache, and matches CORS attributes
 * so cached <img> assets don't re-trigger redundant Storage/Filebase network requests.
 */
export async function extractColorFromImage(imageUrl: string, fallbackSeed = ''): Promise<ExtractedColors> {
  if (!imageUrl) {
    return fallbackSeed ? getHashPalette(fallbackSeed) : DEFAULT_PALETTE;
  }

  hydratePersistentColors();

  const cached = colorCache.get(imageUrl);
  if (cached) return cached;

  const inflight = pendingExtractions.get(imageUrl);
  if (inflight) return inflight;

  const promise = new Promise<ExtractedColors>((resolve) => {
    const fallbackPalette = fallbackSeed ? getHashPalette(fallbackSeed) : DEFAULT_PALETTE;
    let settled = false;

    const finish = (palette: ExtractedColors, persist = true) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      colorCache.set(imageUrl, palette);
      if (persist) persistColorEntry(imageUrl, palette);
      resolve(palette);
    };

    const timeout = setTimeout(() => {
      finish(fallbackPalette, false);
    }, 2000);

    const img = new Image();
    if (!imageUrl.startsWith('data:') && !imageUrl.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }

    img.onload = () => {
      try {
        const palette = processImageElement(img);
        finish(palette, true);
      } catch {
        // Canvas tainted or CORS blocked -> use deterministic hash palette without re-fetching
        finish(fallbackPalette, true);
      }
    };

    img.onerror = () => {
      finish(fallbackPalette, false);
    };

    img.src = imageUrl;
  }).finally(() => {
    pendingExtractions.delete(imageUrl);
  });

  pendingExtractions.set(imageUrl, promise);
  return promise;
}
