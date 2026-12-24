import React from 'react';
import { Sparkles } from './Icons.tsx';

interface DailyMixCoverProps {
  artistName?: string;
  avatarUrl?: string;
  title?: string;
  size?: 'sm' | 'lg';
  className?: string;
}

export const DailyMixCover: React.FC<DailyMixCoverProps> = ({
  artistName = '',
  avatarUrl = '',
  title = 'Daily Mix',
  size = 'sm',
  className = '',
}) => {
  const isLarge = size === 'lg';

  return (
    <div
      className={`relative overflow-hidden bg-[#070709] select-none ${className}`}
    >
      {/* Obsidian + Electric Cobalt + Acid Lime backdrop matching Wrapped 2026 */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(circle_at_80%_22%,rgba(37,99,235,0.55),transparent_55%),radial-gradient(circle_at_18%_85%,rgba(217,255,0,0.28),transparent_50%),linear-gradient(135deg,#070709_0%,#0f1220_55%,#070709_100%)]"
      />

      {/* Diagonal experimental chrome hairline */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-6 right-[28%] h-[140%] w-px rotate-[18deg] bg-gradient-to-b from-transparent via-white/25 to-transparent"
      />

      {/* Oversized editorial numeral for large cover */}
      {isLarge && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-1 top-2 font-display font-black text-[4.5rem] md:text-[5.25rem] leading-none tracking-[-0.06em] text-transparent opacity-30"
          style={{ WebkitTextStroke: '1.2px rgba(255,255,255,0.45)' }}
        >
          20
        </div>
      )}

      {/* #1 Artist Avatar Layer */}
      {avatarUrl ? (
        isLarge ? (
          <div className="absolute inset-0 flex items-center justify-center p-5 md:p-6">
            <div className="relative w-28 h-28 md:w-32 md:h-32 rotate-2 group-hover:rotate-0 transition-transform duration-500">
              {/* Electric Cobalt offset shadow slab */}
              <div
                aria-hidden="true"
                className="absolute inset-0 translate-x-2 translate-y-2 rounded-2xl bg-[#2563EB]"
              />
              {/* Glossy chrome & acid-lime rim frame */}
              <div className="relative w-full h-full rounded-2xl p-[2px] bg-gradient-to-tr from-[#D9FF00] via-white to-[#2563EB] shadow-[0_14px_30px_rgba(0,0,0,0.75)]">
                <img
                  src={avatarUrl}
                  alt={artistName || title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full rounded-[14px] object-cover contrast-105 saturate-110"
                />
              </div>
              {/* Y2K 4-point starburst overlapping portrait corner */}
              <svg
                aria-hidden="true"
                viewBox="0 0 80 80"
                className="absolute -right-3 -top-3 w-7 h-7 md:w-8 md:h-8 text-[#D9FF00] drop-shadow-[0_2px_8px_rgba(0,0,0,0.7)]"
              >
                <path
                  fill="currentColor"
                  d="M40 0 L45 35 L80 40 L45 45 L40 80 L35 45 L0 40 L35 35 Z"
                />
              </svg>
            </div>
          </div>
        ) : (
          <div className="absolute inset-0">
            <img
              src={avatarUrl}
              alt={artistName || title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center contrast-110 saturate-110 opacity-90 group-hover:scale-105 transition-transform duration-500"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-tr from-[#070709]/90 via-[#070709]/25 to-[#2563EB]/30"
            />
          </div>
        )
      ) : (
        <div className="absolute inset-0 flex items-center justify-center">
          <Sparkles className={isLarge ? 'w-14 h-14 text-[#D9FF00]' : 'w-6 h-6 text-[#D9FF00]'} />
        </div>
      )}

      {/* Glossy Y2K chrome inner rim */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]"
      />

      {/* Foreground Editorial Typography */}
      {isLarge ? (
        <div className="relative z-10 flex h-full w-full flex-col justify-between p-3.5 md:p-4">
          <div className="flex items-start justify-between">
            <div className="inline-block -skew-x-12 bg-[#2563EB] px-2 py-0.5 shadow-[2px_2px_0_rgba(255,255,255,0.9)]">
              <span className="block skew-x-12 font-display text-[9px] font-extrabold uppercase tracking-[0.16em] text-white">
                01 · DAILY
              </span>
            </div>
          </div>

          <div className="flex flex-col items-start gap-1">
            <div className="-rotate-2 bg-[#D9FF00] px-2.5 py-0.5 shadow-[4px_4px_0_#2563EB]">
              <span className="font-display text-xs md:text-sm font-black uppercase tracking-tight text-[#070709]">
                {title}
              </span>
            </div>
            {artistName && (
              <span className="max-w-full truncate bg-[#070709]/80 px-1.5 py-0.5 text-[10px] md:text-[11px] font-semibold text-zinc-100 backdrop-blur-sm border border-white/10">
                #1 {artistName}
              </span>
            )}
          </div>
        </div>
      ) : (
        <div className="relative z-10 flex h-full w-full flex-col justify-between p-1 md:p-1.5">
          {/* Tiny Y2K Starburst */}
          <div className="flex justify-end">
            <svg
              aria-hidden="true"
              viewBox="0 0 80 80"
              className="w-3 h-3 md:w-3.5 md:h-3.5 text-[#D9FF00] drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]"
            >
              <path
                fill="currentColor"
                d="M40 0 L45 35 L80 40 L45 45 L40 80 L35 45 L0 40 L35 35 Z"
              />
            </svg>
          </div>

          {/* Crisp brutalist MIX tag */}
          <div className="flex items-end">
            <div className="-rotate-2 bg-[#D9FF00] px-1 md:px-1.5 py-[1px] shadow-[2px_2px_0_#2563EB]">
              <span className="block font-display text-[7px] md:text-[9px] font-black uppercase tracking-tighter text-[#070709] leading-none">
                MIX
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
