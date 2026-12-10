import React from 'react';
import wrappedChromeArt from '../src/assets/images/wrapped_y2k_chrome_1796927074456.jpg';

export const WrappedPromoBanner: React.FC = () => {
  return (
    <section
      aria-label="Huevify Wrapped — Скоро"
      className="relative w-full aspect-[4/3] sm:aspect-auto sm:h-[260px] md:h-[280px] lg:h-[300px] overflow-hidden rounded-2xl border border-white/15 bg-[#070709] shadow-[0_24px_64px_-20px_rgba(0,0,0,0.85)] select-none group"
    >
      {/* Fallback dark metallic + acid radial backdrop */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(circle_at_78%_42%,rgba(37,99,235,0.34),transparent_48%),radial-gradient(circle_at_72%_72%,rgba(217,255,0,0.22),transparent_42%),linear-gradient(135deg,#060608_0%,#0c0d12_55%,#070709_100%)]"
      />

      {/* Bespoke Y2K 3D Liquid Chrome Artwork */}
      <img
        src={wrappedChromeArt}
        alt="Huevify Wrapped 2026 — хромированный Y2K визуал"
        referrerPolicy="no-referrer"
        className="absolute inset-0 h-full w-full object-cover object-right md:object-[72%_44%] opacity-95 transition-transform duration-700 ease-out group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
      />

      {/* Directional contrast scrims for crisp text legibility */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-r from-[#070709] via-[#070709]/82 sm:via-[#070709]/60 to-transparent"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-[#070709]/92 via-transparent to-[#070709]/50"
      />

      {/* Experimental diagonal accent prism + architectural hairline grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-12 right-[22%] h-[140%] w-px rotate-[16deg] bg-gradient-to-b from-transparent via-white/20 to-transparent hidden sm:block"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-10 sm:top-11 h-px bg-white/10"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-9 sm:bottom-10 left-0 right-0 h-px bg-white/10"
      />

      {/* Experimental Y2K vector starburst */}
      <svg
        aria-hidden="true"
        viewBox="0 0 80 80"
        className="pointer-events-none absolute right-5 bottom-11 sm:right-8 sm:bottom-12 w-9 h-9 sm:w-12 sm:h-12 text-[#D9FF00] opacity-90 transition-transform duration-700 group-hover:rotate-45 motion-reduce:transition-none"
      >
        <path
          fill="currentColor"
          d="M40 0 L45 35 L80 40 L45 45 L40 80 L35 45 L0 40 L35 35 Z"
        />
      </svg>

      {/* Oversized asymmetric editorial numeral bleeding into right frame */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-3 top-10 sm:right-8 sm:top-11 font-display font-black leading-none tracking-[-0.06em] text-[3.5rem] sm:text-[5.5rem] md:text-[7rem] text-transparent opacity-30"
        style={{ WebkitTextStroke: '1.5px rgba(255,255,255,0.42)' }}
      >
        26
      </div>

      {/* Glossy Y2K chrome inner rim highlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]"
      />

      {/* Foreground Content Layer */}
      <div className="relative z-10 flex h-full w-full flex-col justify-between p-4 sm:px-7 sm:py-4 md:px-9 md:py-5">
        {/* Top Editorial Hairline Index */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-300">
            <span className="text-[#D9FF00] font-display font-bold">01</span>
            <span className="text-zinc-500">·</span>
            <span>HUEVIFY EDITION</span>
            <span className="hidden md:inline text-zinc-500">·</span>
            <span className="hidden md:inline text-zinc-400">EXPERIMENTAL DROP</span>
          </div>

          <div className="flex items-baseline gap-1.5">
            <span className="font-serif italic text-xs sm:text-sm text-zinc-300">выпуск</span>
            <span className="font-display text-base sm:text-xl md:text-2xl font-black tracking-tight text-[#D9FF00]">
              2026
            </span>
          </div>
        </div>

        {/* Main Editorial Lockup */}
        <div className="my-auto flex flex-col items-start max-w-[92%] sm:max-w-[72%] lg:max-w-[68%]">
          <div className="mb-1.5 sm:mb-2 inline-block -skew-x-12 bg-[#2563EB] px-2.5 py-0.5 sm:px-3 sm:py-0.5 shadow-[3px_3px_0_rgba(255,255,255,0.9)]">
            <span className="block skew-x-12 font-display text-[9px] sm:text-[10px] font-extrabold uppercase tracking-[0.18em] text-white">
              ИТОГИ ГОДА · 01
            </span>
          </div>

          <h2 className="font-display font-black uppercase tracking-[-0.04em] leading-[0.9] text-[1.45rem] sm:text-[2.1rem] md:text-[2.65rem] lg:text-[3.1rem] text-white">
            <span className="sm:inline sm:mr-3 block">HUEVIFY</span>
            <span className="inline-flex flex-wrap items-baseline gap-x-2">
              <span className="bg-gradient-to-b from-white via-zinc-100 to-zinc-400 bg-clip-text text-transparent drop-shadow-[0_4px_24px_rgba(255,255,255,0.22)]">
                WRAPPED
              </span>
              <span className="font-serif italic font-bold lowercase text-[1.15rem] sm:text-[1.5rem] md:text-[1.85rem] lg:text-[2.1rem] text-[#1ed760] tracking-normal">
                &amp; mix
              </span>
            </span>
          </h2>

          {/* Contrasting tilted brutalist "СКОРО" block */}
          <div className="mt-2 sm:mt-3 inline-flex items-center gap-3">
            <div className="-rotate-2 group-hover:rotate-0 transition-transform duration-300 bg-[#D9FF00] px-3 sm:px-4 py-0.5 sm:py-1 shadow-[5px_5px_0px_#2563EB] sm:shadow-[6px_6px_0px_#2563EB]">
              <span className="font-display text-sm sm:text-lg md:text-xl lg:text-2xl font-black uppercase tracking-tight text-[#070709]">
                СКОРО
              </span>
            </div>
            <span className="hidden sm:inline-block font-serif italic text-sm md:text-base text-zinc-200 border-b border-white/25 pb-0.5">
              твой год в звуке
            </span>
          </div>
        </div>

        {/* Bottom Editorial Footer */}
        <div className="flex items-center justify-between gap-3">
          <p className="hidden sm:block text-xs md:text-[13px] text-zinc-300 font-medium truncate">
            Главные треки, любимые артисты и персональная хроника прослушиваний — собираем твой выпуск.
          </p>
          <p className="sm:hidden text-[11px] text-zinc-300 font-medium truncate">
            Главные треки и хроника года
          </p>
        </div>
      </div>
    </section>
  );
};
