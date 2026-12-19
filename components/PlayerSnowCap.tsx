import React from 'react';

interface SnowPileDef {
  left: string;
  width: string;
  height: number;
  dur: string;
  delay: string;
}

const DESKTOP_PILES: SnowPileDef[] = [
  { left: '3%', width: '11%', height: 11, dur: '18s', delay: '-2s' },
  { left: '16%', width: '13%', height: 13, dur: '22s', delay: '-10s' },
  { left: '31%', width: '12%', height: 10, dur: '20s', delay: '-6s' },
  { left: '46%', width: '14%', height: 13, dur: '24s', delay: '-14s' },
  { left: '63%', width: '12%', height: 11, dur: '19s', delay: '-4s' },
  { left: '78%', width: '13%', height: 12, dur: '21s', delay: '-12s' },
  { left: '89%', width: '9%', height: 9, dur: '17s', delay: '-8s' },
];

const MOBILE_PILES: SnowPileDef[] = [
  { left: '6%', width: '20%', height: 7, dur: '18s', delay: '-3s' },
  { left: '34%', width: '24%', height: 8, dur: '22s', delay: '-11s' },
  { left: '66%', width: '22%', height: 7, dur: '20s', delay: '-7s' },
];

/**
 * Pure CSS compositor snow mounds that slowly accumulate along the top edge of the player
 * and melt back down without any JS intervals, React re-renders, or drop-shadow filters.
 */
export const PlayerSnowCap: React.FC<{ variant?: 'desktop' | 'mobile' }> = ({ variant = 'desktop' }) => {
  const piles = variant === 'mobile' ? MOBILE_PILES : DESKTOP_PILES;

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none absolute left-0 right-0 z-20 overflow-visible ${
        variant === 'mobile' ? '-top-[5px] h-[8px] mx-2' : '-top-[10px] h-[13px]'
      }`}
    >
      {/* Subtle frost line resting on top edge */}
      <div
        className="absolute bottom-0 left-0 right-0 h-[1.5px] opacity-45"
        style={{
          background:
            'linear-gradient(90deg, rgba(255,255,255,0.08) 0%, rgba(255,255,255,0.65) 20%, rgba(230,242,255,0.4) 50%, rgba(255,255,255,0.65) 80%, rgba(255,255,255,0.08) 100%)',
        }}
      />

      {piles.map((pile, idx) => (
        <div
          key={idx}
          className="hue-snow-pile absolute bottom-0 origin-bottom"
          style={
            {
              left: pile.left,
              width: pile.width,
              height: `${pile.height}px`,
              '--sp-dur': pile.dur,
              '--sp-del': pile.delay,
            } as React.CSSProperties
          }
        >
          <svg viewBox="0 0 120 22" preserveAspectRatio="none" className="w-full h-full block">
            <path
              d="M0 22 C10 22 18 11 34 8 C49 5 57 2 70 3 C85 4 93 11 106 14 C113 16 118 20 120 22 Z"
              fill="#eef5fc"
            />
            <path
              d="M28 11 C44 8 56 4 70 5 C81 6 90 10 98 13"
              fill="none"
              stroke="#ffffff"
              strokeWidth="1.5"
              strokeLinecap="round"
              opacity="0.85"
            />
          </svg>
        </div>
      ))}
    </div>
  );
};
