import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { EditorialPlaylistTheme } from '../types';
import { Music2 } from './Icons.tsx';

interface EditorialPlaylistCoverProps {
  name: string;
  theme: EditorialPlaylistTheme;
  displayOrder?: number;
  artistName?: string;
  artistAvatarUrl?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

interface ThemeTokens {
  primaryHex: string;
  secondaryHex: string;
  badgeTextDark: boolean;
  radialBg: string;
  tagLabel: string;
}

export const EDITORIAL_THEME_MAP: Record<EditorialPlaylistTheme, ThemeTokens> = {
  top_hits: {
    primaryHex: '#D9FF00',
    secondaryHex: '#2563EB',
    badgeTextDark: true,
    radialBg:
      'radial-gradient(circle at 82% 22%, rgba(37,99,235,0.62), transparent 56%), radial-gradient(circle at 18% 84%, rgba(217,255,0,0.34), transparent 52%), linear-gradient(135deg, #070709 0%, #0f1324 54%, #070709 100%)',
    tagLabel: 'HUEVIFY · HITS',
  },
  fresh: {
    primaryHex: '#1ED760',
    secondaryHex: '#06B6D4',
    badgeTextDark: true,
    radialBg:
      'radial-gradient(circle at 80% 24%, rgba(6,182,212,0.52), transparent 56%), radial-gradient(circle at 20% 82%, rgba(30,215,96,0.34), transparent 52%), linear-gradient(135deg, #070709 0%, #091b1d 54%, #070709 100%)',
    tagLabel: 'HUEVIFY · NEW',
  },
  rap: {
    primaryHex: '#FACC15',
    secondaryHex: '#EA580C',
    badgeTextDark: true,
    radialBg:
      'radial-gradient(circle at 82% 22%, rgba(234,88,12,0.58), transparent 56%), radial-gradient(circle at 18% 84%, rgba(250,204,21,0.30), transparent 52%), linear-gradient(135deg, #070709 0%, #1d100a 54%, #070709 100%)',
    tagLabel: 'HUEVIFY · RAP',
  },
  pop: {
    primaryHex: '#F472B6',
    secondaryHex: '#2563EB',
    badgeTextDark: true,
    radialBg:
      'radial-gradient(circle at 80% 20%, rgba(236,72,153,0.56), transparent 56%), radial-gradient(circle at 18% 84%, rgba(37,99,235,0.38), transparent 52%), linear-gradient(135deg, #070709 0%, #1c0f24 54%, #070709 100%)',
    tagLabel: 'HUEVIFY · POP',
  },
  late_night: {
    primaryHex: '#38BDF8',
    secondaryHex: '#7C3AED',
    badgeTextDark: true,
    radialBg:
      'radial-gradient(circle at 82% 22%, rgba(124,58,237,0.58), transparent 56%), radial-gradient(circle at 18% 84%, rgba(56,189,248,0.32), transparent 52%), linear-gradient(135deg, #070709 0%, #110d24 54%, #070709 100%)',
    tagLabel: 'HUEVIFY · NIGHT',
  },
};

export const EditorialPlaylistCover: React.FC<EditorialPlaylistCoverProps> = ({
  name,
  theme,
  displayOrder = 1,
  artistName = '',
  artistAvatarUrl = '',
  size = 'md',
  className = '',
}) => {
  const palette = EDITORIAL_THEME_MAP[theme] || EDITORIAL_THEME_MAP.top_hits;
  const orderText = String(displayOrder).padStart(2, '0');
  const rootRef = useRef<HTMLDivElement | null>(null);
  const titleSpanRef = useRef<HTMLSpanElement | null>(null);
  const tagSpanRef = useRef<HTMLSpanElement | null>(null);
  const [measuredWidth, setMeasuredWidth] = useState<number>(0);
  const [fontsTick, setFontsTick] = useState<number>(0);
  const [fitState, setFitState] = useState<{ key: string; titlePx: number; tagPx: number } | null>(null);

  const isLarge = size === 'lg';
  const effectiveWidth = measuredWidth > 0 ? measuredWidth : isLarge ? 210 : 145;
  const charCount = Math.max(7, name.trim().length);
  const maxCapTitlePx = Math.min(effectiveWidth * 0.092, isLarge ? 19 : 14);
  const estimatedTitlePx = Math.max(
    7.5,
    Math.min(maxCapTitlePx, (effectiveWidth * 0.72) / (charCount * 0.62))
  );
  const baseTagPx = Math.max(6.5, Math.min(10, effectiveWidth * 0.05));
  const fitKey = `${size}|${measuredWidth}|${name}|${palette.tagLabel}|${fontsTick}`;

  useEffect(() => {
    if (size === 'sm') return;
    const el = rootRef.current;
    if (!el) return;

    const updateWidth = () => {
      const next = el.clientWidth;
      if (next > 0) setMeasuredWidth(prev => (prev === next ? prev : next));
    };

    updateWidth();

    let cancelled = false;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) {
          setFontsTick(t => t + 1);
          updateWidth();
        }
      });
    }

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => updateWidth());
      ro.observe(el);
      return () => {
        cancelled = true;
        ro.disconnect();
      };
    }
    window.addEventListener('resize', updateWidth);
    return () => {
      cancelled = true;
      window.removeEventListener('resize', updateWidth);
    };
  }, [size]);

  useLayoutEffect(() => {
    if (size === 'sm') return;
    const root = rootRef.current;
    if (!root) return;

    const cardWidth = root.clientWidth;
    if (cardWidth <= 0) return;

    let nextTitlePx = fitState?.key === fitKey ? fitState.titlePx : estimatedTitlePx;
    let nextTagPx = fitState?.key === fitKey ? fitState.tagPx : baseTagPx;

    const titleEl = titleSpanRef.current;
    if (titleEl) {
      const currentFontPx = parseFloat(window.getComputedStyle(titleEl).fontSize) || nextTitlePx;
      const actualWidth = titleEl.scrollWidth;
      const availTitleWidth = Math.max(36, cardWidth - (isLarge ? 54 : 40));
      if (actualWidth > 0) {
        const idealPx = Math.max(
          6.5,
          Math.min(maxCapTitlePx, currentFontPx * (availTitleWidth / actualWidth) * 0.95)
        );
        const rounded = Math.round(idealPx * 10) / 10;
        if (actualWidth > availTitleWidth || (fitState?.key !== fitKey && rounded !== nextTitlePx)) {
          nextTitlePx = rounded;
        }
      }
    }

    const tagEl = tagSpanRef.current;
    if (tagEl) {
      const currentTagPx = parseFloat(window.getComputedStyle(tagEl).fontSize) || nextTagPx;
      const actualTagWidth = tagEl.scrollWidth;
      const availTagWidth = Math.max(32, cardWidth - (isLarge ? 76 : 58));
      if (actualTagWidth > availTagWidth) {
        const idealTagPx = Math.max(
          6,
          Math.min(10, currentTagPx * (availTagWidth / actualTagWidth) * 0.95)
        );
        nextTagPx = Math.round(idealTagPx * 10) / 10;
      }
    }

    if (
      !fitState ||
      fitState.key !== fitKey ||
      Math.abs(fitState.titlePx - nextTitlePx) >= 0.2 ||
      Math.abs(fitState.tagPx - nextTagPx) >= 0.2
    ) {
      setFitState({ key: fitKey, titlePx: nextTitlePx, tagPx: nextTagPx });
    }
  }, [size, fitKey, fitState, estimatedTitlePx, maxCapTitlePx, baseTagPx, isLarge]);

  if (size === 'sm') {
    return (
      <div className={`relative overflow-hidden bg-[#070709] select-none ${className}`}>
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{ background: palette.radialBg }}
        />
        {artistAvatarUrl ? (
          <>
            <img
              src={artistAvatarUrl}
              alt={artistName || name}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-90 contrast-110"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-tr from-[#070709]/85 via-[#070709]/25 to-transparent"
            />
          </>
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <Music2 className="w-5 h-5" style={{ color: palette.primaryHex }} />
          </div>
        )}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/20"
        />
        <div className="relative z-10 flex h-full w-full flex-col justify-between p-1">
          <div className="flex justify-end">
            <svg
              aria-hidden="true"
              viewBox="0 0 80 80"
              className="w-3 h-3 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]"
              style={{ color: palette.primaryHex }}
            >
              <path fill="currentColor" d="M40 0 L45 35 L80 40 L45 45 L40 80 L35 45 L0 40 L35 35 Z" />
            </svg>
          </div>
          <div className="flex items-end">
            <div
              className="-rotate-2 px-1 py-[1px]"
              style={{
                backgroundColor: palette.primaryHex,
                boxShadow: `2px 2px 0 ${palette.secondaryHex}`,
              }}
            >
              <span className="block font-sans text-[7px] font-black uppercase tracking-tighter text-[#070709] leading-none">
                {orderText}
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const titleFontPx = fitState?.key === fitKey ? fitState.titlePx : estimatedTitlePx;
  const tagFontPx = fitState?.key === fitKey ? fitState.tagPx : baseTagPx;
  const artistFontPx = Math.max(8, Math.min(11.5, effectiveWidth * 0.056));

  return (
    <div ref={rootRef} className={`relative overflow-hidden bg-[#070709] select-none ${className}`}>
      {/* Wrapped 2026 Atmospheric Backdrop */}
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{ background: palette.radialBg }}
      />

      {/* Full-bleed #1 Artist Portrait or Fallback Wrapped Emblem */}
      {artistAvatarUrl ? (
        <>
          <img
            src={artistAvatarUrl}
            alt={artistName || name}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-center contrast-105 saturate-110 transition-transform duration-500 group-hover:scale-105"
          />
          {/* Subtle color-tinted edge & bottom scrim so Wrapped 2026 badges remain crisp */}
          <div
            aria-hidden="true"
            className="absolute inset-0 opacity-35 mix-blend-color pointer-events-none"
            style={{ background: palette.radialBg }}
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#070709]/90 via-[#070709]/20 to-[#070709]/45 pointer-events-none"
          />
        </>
      ) : (
        <div className="absolute inset-0 flex items-center justify-center">
          <svg
            aria-hidden="true"
            viewBox="0 0 80 80"
            className={isLarge ? 'w-16 h-16 opacity-85' : 'w-11 h-11 opacity-85'}
            style={{ color: palette.primaryHex }}
          >
            <path fill="currentColor" d="M40 0 L45 35 L80 40 L45 45 L40 80 L35 45 L0 40 L35 35 Z" />
          </svg>
        </div>
      )}

      {/* Diagonal chrome hairline */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-8 right-[24%] h-[150%] w-px rotate-[18deg] bg-gradient-to-b from-transparent via-white/25 to-transparent"
      />

      {/* Oversized wireframe index numeral */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -right-1 top-1 font-display font-black leading-none tracking-[-0.06em] text-transparent opacity-35 ${
          isLarge ? 'text-[4.5rem] md:text-[5.25rem]' : 'text-[2.75rem] md:text-[3.25rem]'
        }`}
        style={{ WebkitTextStroke: '1.2px rgba(255,255,255,0.5)' }}
      >
        {orderText}
      </div>

      {/* Glossy chrome inner rim */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]"
      />

      {/* Foreground Wrapped-Style Typography */}
      <div className={`relative z-10 flex h-full w-full flex-col justify-between ${isLarge ? 'p-3.5 md:p-4' : 'p-2.5 md:p-3'}`}>
        <div className="flex items-start justify-between gap-2">
          <div
            className="inline-block max-w-[calc(100%-24px)] -skew-x-12 px-2 py-0.5 shadow-[2px_2px_0_rgba(255,255,255,0.9)]"
            style={{ backgroundColor: palette.secondaryHex }}
          >
            <span
              ref={tagSpanRef}
              className="block skew-x-12 font-sans font-black uppercase tracking-[0.08em] text-white leading-tight whitespace-nowrap"
              style={{ fontSize: `${tagFontPx.toFixed(1)}px` }}
            >
              {palette.tagLabel}
            </span>
          </div>

          <svg
            aria-hidden="true"
            viewBox="0 0 80 80"
            className={`shrink-0 drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)] ${
              isLarge ? 'w-6 h-6 md:w-7 md:h-7' : 'w-4 h-4 md:w-5 md:h-5'
            }`}
            style={{ color: palette.primaryHex }}
          >
            <path fill="currentColor" d="M40 0 L45 35 L80 40 L45 45 L40 80 L35 45 L0 40 L35 35 Z" />
          </svg>
        </div>

        <div className="flex flex-col items-start gap-1 w-full pr-1">
          <div
            className="origin-bottom-left -rotate-2 px-1.5 py-0.5 max-w-[calc(100%-6px)]"
            style={{
              backgroundColor: palette.primaryHex,
              boxShadow: `3px 3px 0 ${palette.secondaryHex}`,
            }}
          >
            <span
              ref={titleSpanRef}
              className="block font-sans font-black uppercase tracking-tight text-[#070709] leading-tight whitespace-nowrap"
              style={{ fontSize: `${titleFontPx.toFixed(1)}px` }}
            >
              {name}
            </span>
          </div>
          {artistName && (
            <span
              className="max-w-full truncate bg-[#070709]/85 px-1.5 py-0.5 font-semibold text-zinc-100 backdrop-blur-sm border border-white/15 leading-tight"
              style={{ fontSize: `${artistFontPx.toFixed(1)}px` }}
            >
              #1 {artistName}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
