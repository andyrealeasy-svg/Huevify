import { Wrapped2026Summary } from '../types';

export type WrappedCardTheme = 'acid-chrome' | 'cobalt-night' | 'neon-emerald';

const THEME_CONFIG: Record<
  WrappedCardTheme,
  {
    bgStart: string;
    bgEnd: string;
    accent: string;
    secondary: string;
    emerald: string;
  }
> = {
  'acid-chrome': {
    bgStart: '#070709',
    bgEnd: '#0D1018',
    accent: '#D9FF00',
    secondary: '#2563EB',
    emerald: '#1ED760',
  },
  'cobalt-night': {
    bgStart: '#050816',
    bgEnd: '#0F1B42',
    accent: '#60A5FA',
    secondary: '#D9FF00',
    emerald: '#1ED760',
  },
  'neon-emerald': {
    bgStart: '#050D09',
    bgEnd: '#0A2115',
    accent: '#1ED760',
    secondary: '#2563EB',
    emerald: '#D9FF00',
  },
};

const loadCorsImage = (src?: string): Promise<HTMLImageElement | null> => {
  if (!src) return Promise.resolve(null);
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 4500);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
};

const drawRoundedRect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
};

const drawStarburst = (
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  color: string
) => {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, cy - outerR);
  ctx.lineTo(cx + innerR, cy - innerR);
  ctx.lineTo(cx + outerR, cy);
  ctx.lineTo(cx + innerR, cy + innerR);
  ctx.lineTo(cx, cy + outerR);
  ctx.lineTo(cx - innerR, cy + innerR);
  ctx.lineTo(cx - outerR, cy);
  ctx.lineTo(cx - innerR, cy - innerR);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
};

const truncateText = (ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string => {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) {
    s = s.slice(0, -1);
  }
  return `${s}…`;
};

export async function generateWrappedShareCardBlob(
  summary: Wrapped2026Summary,
  theme: WrappedCardTheme = 'acid-chrome',
  isEn = false
): Promise<Blob | null> {
  const width = 1080;
  const height = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const cfg = THEME_CONFIG[theme];

  // 1. Obsidian gradient canvas
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, cfg.bgStart);
  bgGrad.addColorStop(1, cfg.bgEnd);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle radial glow matching Banner palette
  const glow1 = ctx.createRadialGradient(840, 320, 30, 840, 320, 620);
  glow1.addColorStop(0, `${cfg.secondary}55`);
  glow1.addColorStop(1, 'transparent');
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, width, height);

  const glow2 = ctx.createRadialGradient(220, 1520, 30, 220, 1520, 560);
  glow2.addColorStop(0, `${cfg.accent}35`);
  glow2.addColorStop(1, 'transparent');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, width, height);

  // Chrome diagonal beam
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(width * 0.88, -40);
  ctx.lineTo(width * 0.48, height + 40);
  ctx.stroke();
  ctx.restore();

  // Architectural hairline dividers
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(64, 154);
  ctx.lineTo(width - 64, 154);
  ctx.moveTo(64, height - 144);
  ctx.lineTo(width - 64, height - 144);
  ctx.stroke();

  // Giant wireframe "26" watermark
  ctx.save();
  ctx.font = '900 380px Unbounded, sans-serif';
  ctx.strokeStyle = 'rgba(255,255,255,0.1)';
  ctx.lineWidth = 3;
  ctx.textAlign = 'right';
  ctx.strokeText('26', width - 52, 468);
  ctx.restore();

  // Top Hairline Header
  ctx.fillStyle = cfg.accent;
  ctx.font = '800 24px "Inter", sans-serif';
  ctx.fillText('01  ·  HUEVIFY EDITION  ·  WRAPPED 2026', 68, 108);

  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.font = '700 24px "Inter", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(truncateText(ctx, summary.displayName.toUpperCase(), 340), width - 68, 108);
  ctx.textAlign = 'left';

  // Skewed Cobalt Stamp above Hero Art ("ИТОГИ ГОДА · 2026")
  ctx.save();
  ctx.translate(68, 198);
  ctx.transform(1, 0, -0.22, 1, 0, 0);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillRect(6, 6, 338, 44);
  ctx.fillStyle = '#2563EB';
  ctx.fillRect(0, 0, 338, 44);
  ctx.transform(1, 0, 0.22, 1, 0, 0);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 20px "Inter", sans-serif';
  ctx.fillText(isEn ? 'YEAR IN REVIEW · 2026' : 'ИТОГИ ГОДА · 2026', 22, 29);
  ctx.restore();

  // Hero Cover Art with Offset Shadow Backing Plate + Chrome Gradient Rim + Starburst
  const heroCoverUrl = summary.topTracks[0]?.cover || summary.topArtists[0]?.avatar || summary.topAlbums[0]?.cover;
  const heroImg = await loadCorsImage(heroCoverUrl);

  const artX = 72;
  const artY = 278;
  const artSize = 396;

  // Offset Acid/Secondary Backing Plate
  ctx.fillStyle = cfg.accent;
  drawRoundedRect(ctx, artX + 14, artY + 14, artSize, artSize, 16);
  ctx.fill();

  ctx.save();
  drawRoundedRect(ctx, artX, artY, artSize, artSize, 16);
  ctx.clip();
  if (heroImg) {
    ctx.drawImage(heroImg, artX, artY, artSize, artSize);
  } else {
    const fallbackGrad = ctx.createLinearGradient(artX, artY, artX + artSize, artY + artSize);
    fallbackGrad.addColorStop(0, cfg.secondary);
    fallbackGrad.addColorStop(1, cfg.accent);
    ctx.fillStyle = fallbackGrad;
    ctx.fillRect(artX, artY, artSize, artSize);
  }
  ctx.restore();

  const rimGrad = ctx.createLinearGradient(artX, artY + artSize, artX + artSize, artY);
  rimGrad.addColorStop(0, '#2563EB');
  rimGrad.addColorStop(0.5, '#FFFFFF');
  rimGrad.addColorStop(1, '#D9FF00');
  ctx.strokeStyle = rimGrad;
  ctx.lineWidth = 4;
  drawRoundedRect(ctx, artX, artY, artSize, artSize, 16);
  ctx.stroke();

  // Signature 4-point starburst on cover top-right
  drawStarburst(ctx, artX + artSize - 4, artY + 4, 34, 7, '#D9FF00');

  // Sound Status + Minutes Callout beside Hero Art
  const rightColX = 520;
  ctx.fillStyle = cfg.accent;
  ctx.font = '800 22px "Inter", sans-serif';
  ctx.fillText(isEn ? 'MINUTES IN 2026' : 'МИНУТ В 2026', rightColX, 326);

  // Chrome gradient minutes number
  const numGrad = ctx.createLinearGradient(rightColX, 340, rightColX, 430);
  numGrad.addColorStop(0, '#FFFFFF');
  numGrad.addColorStop(0.6, '#F4F4F5');
  numGrad.addColorStop(1, '#A1A1AA');
  ctx.fillStyle = numGrad;
  ctx.font = '900 92px Unbounded, sans-serif';
  ctx.fillText(summary.totalMinutes.toLocaleString(isEn ? 'en-US' : 'ru-RU'), rightColX, 422);

  ctx.fillStyle = cfg.emerald;
  ctx.font = '700 25px "Inter", sans-serif';
  ctx.fillText(`${summary.totalListens.toLocaleString(isEn ? 'en-US' : 'ru-RU')} ${isEn ? 'plays' : 'прослушиваний'}`, rightColX, 468);

  if (summary.soundStatus.qualified && summary.soundStatus.primary) {
    const boxY = 504;
    ctx.fillStyle = '#0B0C11';
    drawRoundedRect(ctx, rightColX, boxY, 492, 170, 12);
    ctx.fill();
    ctx.strokeStyle = cfg.accent;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = cfg.accent;
    ctx.font = '800 18px "Inter", sans-serif';
    ctx.fillText(isEn ? 'SOUND STATUS' : 'ЗВУКОВОЙ СТАТУС', rightColX + 26, boxY + 44);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 31px Unbounded, sans-serif';
    ctx.fillText(
      truncateText(ctx, isEn ? summary.soundStatus.primary.titleEn : summary.soundStatus.primary.titleRu, 440),
      rightColX + 26,
      boxY + 96
    );

    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.font = '600 21px "Inter", sans-serif';
    ctx.fillText(summary.soundStatus.primary.codeName, rightColX + 26, boxY + 140);
  }

  // Two Columns: Top 5 Artists & Top 5 Songs
  const listsTopY = 730;
  const colWidth = 452;

  // Panel 1: Top Artists
  ctx.fillStyle = '#0B0C11';
  drawRoundedRect(ctx, 68, listsTopY, colWidth, 620, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = cfg.accent;
  ctx.font = '800 22px Unbounded, sans-serif';
  ctx.fillText(isEn ? 'TOP ARTISTS' : 'ТОП АРТИСТОВ', 100, listsTopY + 56);

  summary.topArtists.slice(0, 5).forEach((art, idx) => {
    const rowY = listsTopY + 126 + idx * 100;
    ctx.fillStyle = idx === 0 ? cfg.accent : 'rgba(255,255,255,0.45)';
    ctx.font = '900 26px Unbounded, sans-serif';
    ctx.fillText(String(idx + 1).padStart(2, '0'), 100, rowY);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 27px "Inter", sans-serif';
    ctx.fillText(truncateText(ctx, art.name, 290), 172, rowY);

    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '500 20px "Inter", sans-serif';
    ctx.fillText(`${art.listens} ${isEn ? 'plays' : 'просл.'}`, 172, rowY + 32);
  });

  // Panel 2: Top Tracks
  const col2X = 560;
  ctx.fillStyle = '#0B0C11';
  drawRoundedRect(ctx, col2X, listsTopY, colWidth, 620, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = cfg.emerald;
  ctx.font = '800 22px Unbounded, sans-serif';
  ctx.fillText(isEn ? 'TOP TRACKS' : 'ТОП ТРЕКОВ', col2X + 32, listsTopY + 56);

  summary.topTracks.slice(0, 5).forEach((trk, idx) => {
    const rowY = listsTopY + 126 + idx * 100;
    ctx.fillStyle = idx === 0 ? cfg.emerald : 'rgba(255,255,255,0.45)';
    ctx.font = '900 26px Unbounded, sans-serif';
    ctx.fillText(String(idx + 1).padStart(2, '0'), col2X + 32, rowY);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 25px "Inter", sans-serif';
    ctx.fillText(truncateText(ctx, trk.title, 290), col2X + 104, rowY);

    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '500 20px "Inter", sans-serif';
    ctx.fillText(truncateText(ctx, `${trk.artist} · ${trk.listens}×`, 290), col2X + 104, rowY + 32);
  });

  // Bottom Highlights Strip
  const bottomStripY = 1400;
  ctx.fillStyle = '#0B0C11';
  drawRoundedRect(ctx, 68, bottomStripY, width - 136, 290, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const statsRow = [
    { label: isEn ? 'TOP GENRE' : 'ГЛАВНЫЙ ЖАНР', val: (isEn ? summary.topGenres[0]?.labelEn : summary.topGenres[0]?.labelRu) || (isEn ? 'Various' : 'Разное') },
    { label: isEn ? 'RELEASE OF YEAR' : 'РЕЛИЗ ГОДА', val: summary.topAlbums[0]?.title || '—' },
    { label: isEn ? 'ACTIVE DAYS' : 'АКТИВНЫХ ДНЕЙ', val: `${summary.activeDaysCount} ${isEn ? 'd' : 'дн.'}` },
  ];

  statsRow.forEach((st, i) => {
    const sx = 104 + i * 315;
    ctx.fillStyle = cfg.accent;
    ctx.font = '800 18px "Inter", sans-serif';
    ctx.fillText(st.label, sx, bottomStripY + 70);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 32px Unbounded, sans-serif';
    ctx.fillText(truncateText(ctx, st.val, 280), sx, bottomStripY + 130);
  });

  if (summary.longestStreakDays > 1) {
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '600 23px "Inter", sans-serif';
    ctx.fillText(
      isEn
        ? `Best streak: ${summary.longestStreakDays} days in a row · Unique tracks: ${summary.uniqueTracksCount}`
        : `Лучшая серия: ${summary.longestStreakDays} дн. подряд · Уникальных треков: ${summary.uniqueTracksCount}`,
      104,
      bottomStripY + 230
    );
  }

  // Footer with links & starburst
  drawStarburst(ctx, width - 92, height - 76, 24, 5, '#D9FF00');
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 23px "Inter", sans-serif';
  ctx.fillText('t.me/HuevifyBot', 68, height - 92);
  ctx.fillStyle = cfg.accent;
  ctx.font = '700 23px "Inter", sans-serif';
  ctx.fillText('huevify.pages.dev', 68, height - 56);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '700 18px Unbounded, sans-serif';
  ctx.fillText(isEn ? 'SEP 10 — DEC 14, 2026' : '10 СЕН — 14 ДЕК 2026', width - 134, height - 70);
  ctx.textAlign = 'left';

  return new Promise(resolve => {
    try {
      canvas.toBlob(blob => resolve(blob), 'image/png', 1.0);
    } catch {
      resolve(null);
    }
  });
}
