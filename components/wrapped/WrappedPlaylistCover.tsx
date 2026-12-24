import React from 'react';
import { Sparkles } from '../Icons.tsx';
import { useStore } from '../../context/StoreContext.tsx';

interface WrappedPlaylistCoverProps {
  topCoverUrl?: string;
  topArtistName?: string;
  trackCount?: number;
  size?: 'sm' | 'lg';
  className?: string;
}

export const WrappedPlaylistCover: React.FC<WrappedPlaylistCoverProps> = ({
  topCoverUrl = '',
  topArtistName = '',
  trackCount = 50,
  size = 'sm',
  className = '',
}) => {
  const { appSettings } = useStore();
  const isEn = appSettings?.language === 'English';
  const isLarge = size === 'lg';

  return (
    <div className={`relative overflow-hidden bg-[#070709] select-none ${className}`}>
      {/* Acid Chrome + Electric Cobalt + Neon Emerald atmospheric backdrop */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(circle_at_82%_18%,rgba(37,99,235,0.62),transparent_55%),radial-gradient(circle_at_16%_86%,rgba(217,255,0,0.34),transparent_52%),radial-gradient(circle_at_50%_50%,rgba(30,215,96,0.16),transparent_60%),linear-gradient(135deg,#070709_0%,#0f1324_52%,#070709_100%)]"
      />

      {/* Experimental chrome diagonal beam */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-8 right-[24%] h-[150%] w-px rotate-[18deg] bg-gradient-to-b from-transparent via-white/30 to-transparent"
      />

      {/* Giant wireframe 26 editorial numeral */}
      {isLarge && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-1 top-1 font-display font-black text-[4.5rem] md:text-[5.5rem] leading-none tracking-[-0.06em] text-transparent opacity-30"
          style={{ WebkitTextStroke: '1.2px rgba(255,255,255,0.45)' }}
        >
          26
        </div>
      )}

      {/* Top #1 Track Framed Centerpiece */}
      {topCoverUrl ? (
        isLarge ? (
          <div className="absolute inset-0 flex items-center justify-center p-5 md:p-6">
            <div className="relative w-28 h-28 md:w-32 md:h-32 -rotate-2 group-hover:rotate-0 transition-transform duration-500">
              <div
                aria-hidden="true"
                className="absolute inset-0 translate-x-2 translate-y-2 rounded-2xl bg-[#D9FF00]"
              />
              <div className="relative w-full h-full rounded-2xl p-[2px] bg-gradient-to-tr from-[#2563EB] via-white to-[#D9FF00] shadow-[0_14px_30px_rgba(0,0,0,0.8)]">
                <img
                  src={topCoverUrl}
                  alt={topArtistName || 'Wrapped 2026'}
                  referrerPolicy="no-referrer"
                  className="w-full h-full rounded-[14px] object-cover contrast-105 saturate-110"
                />
              </div>
              <svg
                aria-hidden="true"
                viewBox="0 0 80 80"
                className="absolute -right-3 -top-3 w-7 h-7 md:w-8 md:h-8 text-[#D9FF00] drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]"
              >
                <path fill="currentColor" d="M40 0 L45 35 L80 40 L45 45 L40 80 L35 45 L0 40 L35 35 Z" />
              </svg>
            </div>
          </div>
        ) : (
          <div className="absolute inset-0">
            <img
              src={topCoverUrl}
              alt="Wrapped 2026"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover opacity-85 contrast-110 group-hover:scale-105 transition-transform duration-500"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-tr from-[#070709]/90 via-[#070709]/35 to-[#2563EB]/35"
            />
          </div>
        )
      ) : (
        <div className="absolute inset-0 flex items-center justify-center">
          <Sparkles className={isLarge ? 'w-14 h-14 text-[#D9FF00]' : 'w-5 h-5 text-[#D9FF00]'} />
        </div>
      )}

      {/* Soft top sheen without hard inner ring */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
      />

      {/* Editorial Labels */}
      {isLarge ? (
        <div className="relative z-10 flex h-full w-full flex-col justify-between p-3.5 md:p-4">
          <div className="flex items-start justify-between">
            <div className="inline-block -skew-x-12 bg-[#2563EB] px-2 py-0.5 shadow-[2px_2px_0_rgba(255,255,255,0.9)]">
              <span className="block skew-x-12 font-sans text-[9px] font-extrabold uppercase tracking-[0.16em] text-white">
                WRAPPED · 2026
              </span>
            </div>
          </div>

          <div className="flex flex-col items-start gap-1">
            <div className="-rotate-2 bg-[#D9FF00] px-2.5 py-0.5 shadow-[4px_4px_0_#2563EB]">
              <span className="font-sans text-xs md:text-sm font-black uppercase tracking-tight text-[#070709]">
                TOP {trackCount || 50}
              </span>
            </div>
            <span className="bg-[#070709]/85 px-1.5 py-0.5 rounded text-[9px] md:text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-100">
              {isEn ? 'SEP 10 — DEC 14' : '10 СЕН — 14 ДЕК'}
            </span>
          </div>
        </div>
      ) : (
        <div className="relative z-10 flex h-full w-full flex-col justify-between p-1">
          <div className="flex justify-end">
            <svg
              aria-hidden="true"
              viewBox="0 0 80 80"
              className="w-3 h-3 text-[#D9FF00] drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]"
            >
              <path fill="currentColor" d="M40 0 L45 35 L80 40 L45 45 L40 80 L35 45 L0 40 L35 35 Z" />
            </svg>
          </div>
          <div className="flex items-end">
            <div className="-rotate-2 bg-[#D9FF00] px-1 py-[1px] shadow-[2px_2px_0_#2563EB]">
              <span className="block font-sans text-[7px] md:text-[8px] font-black uppercase tracking-tighter text-[#070709] leading-none">
                TOP 50
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
