import React from 'react';
import { WrappedSoundStatusId } from '../../types';

interface SoundStatusEmblemProps {
  statusId?: WrappedSoundStatusId | null;
  className?: string;
}

export const SoundStatusEmblem: React.FC<SoundStatusEmblemProps> = ({ statusId, className = 'w-28 h-28' }) => {
  const id = statusId || 'THE_ALL_ROUNDER';

  return (
    <svg viewBox="0 0 120 120" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`chrome_${id}`} x1="0" y1="0" x2="120" y2="120" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="45%" stopColor="#D9FF00" />
          <stop offset="100%" stopColor="#2563EB" />
        </linearGradient>
        <linearGradient id={`lime_${id}`} x1="0" y1="120" x2="120" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1ED760" />
          <stop offset="100%" stopColor="#D9FF00" />
        </linearGradient>
      </defs>

      {/* Outer precision ring */}
      <circle cx="60" cy="60" r="54" stroke="rgba(255,255,255,0.22)" strokeWidth="1.5" strokeDasharray="4 4" />
      <circle cx="60" cy="60" r="46" stroke={`url(#chrome_${id})`} strokeWidth="2" />

      {id === 'THE_LOYALIST' && (
        <g>
          <path d="M60 22 L72 48 L98 60 L72 72 L60 98 L48 72 L22 60 L48 48 Z" stroke="#D9FF00" strokeWidth="2.5" fill="rgba(217,255,0,0.12)" />
          <circle cx="60" cy="60" r="14" fill="#D9FF00" />
          <circle cx="60" cy="60" r="5" fill="#070709" />
        </g>
      )}

      {id === 'THE_DOUBLE_ACT' && (
        <g>
          <circle cx="46" cy="60" r="22" stroke="#D9FF00" strokeWidth="2.5" fill="rgba(217,255,0,0.1)" />
          <circle cx="74" cy="60" r="22" stroke="#2563EB" strokeWidth="2.5" fill="rgba(37,99,235,0.16)" />
          <circle cx="60" cy="60" r="6" fill="#FFFFFF" />
        </g>
      )}

      {id === 'THE_REPEAT_OFFENDER' && (
        <g>
          <path d="M35 46 H78 L68 35 M85 74 H42 L52 85" stroke="#D9FF00" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="60" cy="60" r="16" stroke="#FFFFFF" strokeWidth="2" strokeDasharray="3 3" />
          <path d="M56 54 L67 60 L56 66 Z" fill="#1ED760" />
        </g>
      )}

      {id === 'THE_EXPLORER' && (
        <g>
          <polygon points="60,20 70,50 100,60 70,70 60,100 50,70 20,60 50,50" stroke="#FFFFFF" strokeWidth="2" fill="rgba(37,99,235,0.18)" />
          <polygon points="60,34 66,54 86,60 66,66 60,86 54,66 34,60 54,54" fill="#D9FF00" />
          <circle cx="60" cy="60" r="5" fill="#070709" />
        </g>
      )}

      {id === 'THE_DEEP_CUTS' && (
        <g>
          <circle cx="60" cy="60" r="32" stroke="#1ED760" strokeWidth="2" />
          <circle cx="60" cy="60" r="22" stroke="#FFFFFF" strokeWidth="1.5" strokeOpacity="0.65" />
          <circle cx="60" cy="60" r="12" stroke="#D9FF00" strokeWidth="2.5" />
          <line x1="60" y1="22" x2="60" y2="52" stroke="#D9FF00" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="60" cy="60" r="4" fill="#D9FF00" />
        </g>
      )}

      {id === 'THE_COLLECTOR' && (
        <g>
          <rect x="34" y="34" width="22" height="22" rx="4" stroke="#D9FF00" strokeWidth="2.2" fill="rgba(217,255,0,0.12)" />
          <rect x="64" y="34" width="22" height="22" rx="4" stroke="#FFFFFF" strokeWidth="2.2" />
          <rect x="34" y="64" width="22" height="22" rx="4" stroke="#2563EB" strokeWidth="2.2" />
          <rect x="64" y="64" width="22" height="22" rx="4" stroke="#1ED760" strokeWidth="2.2" fill="rgba(30,215,96,0.18)" />
        </g>
      )}

      {id === 'THE_GENRE_HOPPER' && (
        <g>
          <path d="M28 74 Q44 34 60 60 T92 44" stroke="#D9FF00" strokeWidth="3.5" strokeLinecap="round" fill="none" />
          <circle cx="28" cy="74" r="5" fill="#2563EB" />
          <circle cx="60" cy="60" r="5" fill="#FFFFFF" />
          <circle cx="92" cy="44" r="5" fill="#1ED760" />
        </g>
      )}

      {id === 'THE_CHAMELEON' && (
        <g>
          <path d="M60 26 A34 34 0 0 1 94 60" stroke="#D9FF00" strokeWidth="4" strokeLinecap="round" />
          <path d="M94 60 A34 34 0 0 1 60 94" stroke="#1ED760" strokeWidth="4" strokeLinecap="round" />
          <path d="M60 94 A34 34 0 0 1 26 60" stroke="#2563EB" strokeWidth="4" strokeLinecap="round" />
          <path d="M26 60 A34 34 0 0 1 60 26" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" />
          <circle cx="60" cy="60" r="14" fill={`url(#lime_${id})`} />
        </g>
      )}

      {id === 'THE_ALBUM_DWELLER' && (
        <g>
          <rect x="30" y="34" width="44" height="52" rx="4" stroke="#FFFFFF" strokeWidth="2" fill="rgba(255,255,255,0.06)" />
          <circle cx="76" cy="60" r="20" stroke="#D9FF00" strokeWidth="2.5" fill="rgba(7,7,9,0.9)" />
          <circle cx="76" cy="60" r="6" fill="#D9FF00" />
        </g>
      )}

      {id === 'THE_ALL_ROUNDER' && (
        <g>
          <polygon points="60,24 91,42 91,78 60,96 29,78 29,42" stroke={`url(#lime_${id})`} strokeWidth="2.5" fill="rgba(217,255,0,0.08)" />
          <circle cx="60" cy="60" r="12" fill="#FFFFFF" />
          <circle cx="60" cy="60" r="4" fill="#070709" />
        </g>
      )}
    </svg>
  );
};
