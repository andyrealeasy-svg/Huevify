import React from 'react';

interface FlakeDef {
  left: string;
  size: number;
  dur: string;
  delay: string;
  opacity: number;
  drift: number;
  mobileHidden?: boolean;
}

// Pure CSS compositor-only snowfall (zero JS loop, zero canvas redraw, near-zero GPU/CPU cost)
const FLAKES: FlakeDef[] = [
  { left: '3%', size: 3, dur: '11s', delay: '-2s', opacity: 0.55, drift: 18 },
  { left: '8%', size: 2, dur: '14s', delay: '-8s', opacity: 0.38, drift: -14 },
  { left: '13%', size: 4, dur: '9.5s', delay: '-4s', opacity: 0.62, drift: 22 },
  { left: '19%', size: 2.5, dur: '13s', delay: '-1s', opacity: 0.42, drift: -16, mobileHidden: true },
  { left: '24%', size: 3, dur: '10.5s', delay: '-6s', opacity: 0.5, drift: 15 },
  { left: '29%', size: 2, dur: '15s', delay: '-9s', opacity: 0.35, drift: -12, mobileHidden: true },
  { left: '34%', size: 3.5, dur: '11.5s', delay: '-3s', opacity: 0.58, drift: 20 },
  { left: '40%', size: 2, dur: '13.5s', delay: '-11s', opacity: 0.4, drift: -18, mobileHidden: true },
  { left: '45%', size: 4, dur: '10s', delay: '-5s', opacity: 0.6, drift: 16 },
  { left: '51%', size: 2.5, dur: '12.5s', delay: '-2.5s', opacity: 0.45, drift: -20 },
  { left: '57%', size: 3, dur: '11s', delay: '-7.5s', opacity: 0.52, drift: 14, mobileHidden: true },
  { left: '62%', size: 2, dur: '14.5s', delay: '-3.5s', opacity: 0.36, drift: -15 },
  { left: '67%', size: 3.5, dur: '9.8s', delay: '-6.5s', opacity: 0.58, drift: 22, mobileHidden: true },
  { left: '72%', size: 2.5, dur: '13.2s', delay: '-1.5s', opacity: 0.42, drift: -16 },
  { left: '77%', size: 4, dur: '10.8s', delay: '-8.5s', opacity: 0.62, drift: 18 },
  { left: '82%', size: 2, dur: '15.2s', delay: '-4.5s', opacity: 0.38, drift: -14, mobileHidden: true },
  { left: '87%', size: 3, dur: '11.2s', delay: '-10s', opacity: 0.5, drift: 16 },
  { left: '92%', size: 2.5, dur: '12.8s', delay: '-5.5s', opacity: 0.44, drift: -20 },
  { left: '96%', size: 3.5, dur: '10.2s', delay: '-0.8s', opacity: 0.56, drift: -12, mobileHidden: true },
  { left: '16%', size: 2, dur: '16s', delay: '-12s', opacity: 0.32, drift: 12, mobileHidden: true },
  { left: '48%', size: 2, dur: '15.5s', delay: '-13s', opacity: 0.34, drift: 14, mobileHidden: true },
  { left: '74%', size: 2, dur: '14.8s', delay: '-7s', opacity: 0.36, drift: -10, mobileHidden: true },
];

interface SnowfallOverlayProps {
  mode?: 'app' | 'fullscreen';
}

export const SnowfallOverlay: React.FC<SnowfallOverlayProps> = ({ mode = 'app' }) => {
  const isFullscreen = mode === 'fullscreen';

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 pointer-events-none select-none overflow-hidden ${
        isFullscreen ? 'z-[1]' : 'z-[15]'
      }`}
    >
      {FLAKES.map((flake, idx) => (
        <span
          key={idx}
          className={`hue-snowflake absolute -top-3 rounded-full bg-white ${
            !isFullscreen && flake.mobileHidden ? 'hidden md:block' : 'block'
          }`}
          style={
            {
              left: flake.left,
              width: `${flake.size}px`,
              height: `${flake.size}px`,
              opacity: isFullscreen ? Math.min(0.68, flake.opacity * 1.1) : flake.opacity,
              '--sf-dur': flake.dur,
              '--sf-del': flake.delay,
              '--sf-drift': `${flake.drift}px`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
};
