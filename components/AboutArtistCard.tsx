import React from 'react';
import { useStore } from '../context/StoreContext.tsx';
import { formatCompactNumber } from '../utils/formatters.ts';
import { Check } from './Icons.tsx';

interface AboutArtistCardProps {
  artistName: string;
  fallbackCover?: string;
  onNavigate?: () => void;
  className?: string;
  tabIndex?: number;
}

export const AboutArtistCard: React.FC<AboutArtistCardProps> = ({
  artistName,
  fallbackCover = '',
  onNavigate,
  className = 'max-w-md mx-auto w-full mb-10',
  tabIndex = 0,
}) => {
  const {
    artistAccounts,
    getArtistStats,
    getArtistAvatar,
    goToArtist,
    t,
    appSettings,
  } = useStore();

  const isEn = appSettings?.language === 'English';
  const isLiquidGlass = appSettings?.liquidGlassNav !== false;

  const cleanArtistName = artistName.trim().toLowerCase();
  const matchingArtistAccounts = artistAccounts.filter(
    (a) => (a.artistName || '').trim().toLowerCase() === cleanArtistName
  );
  const artistAccount =
    matchingArtistAccounts.find((a) => a.status === 'APPROVED' && a.isVerified) ||
    matchingArtistAccounts.find((a) => a.isVerified) ||
    matchingArtistAccounts.find((a) => a.status === 'APPROVED') ||
    matchingArtistAccounts[0];

  const { monthlyPlays, globalRank, status: monthlyStatsStatus } =
    getArtistStats(artistName);

  const monthlyPlaysDisplay =
    monthlyStatsStatus === 'loading'
      ? '...'
      : monthlyStatsStatus === 'error'
        ? '—'
        : formatCompactNumber(monthlyPlays, isEn);

  const globalRankDisplay =
    monthlyStatsStatus === 'loading'
      ? '...'
      : monthlyStatsStatus === 'error'
        ? '—'
        : `#${globalRank}`;

  const artistPhoto =
    artistAccount?.avatar || getArtistAvatar(artistName) || fallbackCover;
  const bio = artistAccount?.bio;
  const isVerified = Boolean(artistAccount?.isVerified);
  const isRegistered = Boolean(artistAccount);

  const handleOpenArtist = () => {
    onNavigate?.();
    goToArtist(artistName);
  };

  return (
    <div className={`relative z-10 ${className}`}>
      <h3 className="text-lg font-bold text-white mb-3 px-0.5 drop-shadow-sm">
        {t('about', isEn ? 'About' : 'Об исполнителе')}
      </h3>

      <div
        role="button"
        tabIndex={tabIndex}
        onClick={handleOpenArtist}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleOpenArtist();
          }
        }}
        className={`relative overflow-hidden min-h-[265px] cursor-pointer group select-none touch-manipulation transition active:scale-[0.98] ${
          isLiquidGlass
            ? 'rounded-3xl bg-white/[0.08] backdrop-blur-2xl border border-white/15 shadow-[0_12px_36px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.2)]'
            : 'rounded-2xl bg-black/50 border border-white/10'
        }`}
      >
        {artistPhoto && (
          <img
            src={artistPhoto}
            alt={artistName}
            className="w-full h-full object-cover opacity-70 group-hover:opacity-55 transition-opacity duration-300 absolute inset-0 bg-zinc-800 pointer-events-none"
          />
        )}

        <div className="absolute inset-0 p-5 flex flex-col justify-between z-10 pointer-events-none bg-gradient-to-t from-black/95 via-black/45 to-black/15">
          {/* Subtle artist label at top */}
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-sm font-bold text-white truncate drop-shadow-md">
              {artistName}
            </span>
            {isVerified ? (
              <span
                title={isEn ? 'Verified artist' : 'Подтвержденный артист'}
                className="w-4 h-4 rounded-full bg-blue-500 flex items-center justify-center text-white shrink-0 shadow-sm shadow-blue-500/30"
              >
                <Check size={9.5} strokeWidth={3.5} />
              </span>
            ) : isRegistered ? (
              <span
                title={isEn ? 'Registered artist' : 'Зарегистрированный артист'}
                className="w-3.5 h-3.5 rounded-full bg-zinc-600 flex items-center justify-center text-zinc-200 shrink-0"
              >
                <Check size={8} strokeWidth={3} />
              </span>
            ) : null}
          </div>

          {/* Stats & Bio matching artist page */}
          <div>
            <div className="flex items-center gap-4 mb-2.5">
              <div>
                <div className="text-3xl font-black text-white leading-none drop-shadow-sm">
                  {globalRankDisplay}
                </div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-300 mt-1">
                  {t('inTheWorld', isEn ? 'in the world' : 'в мире')}
                </div>
              </div>
              <div className="h-8 w-px bg-white/25" />
              <div>
                <div className="text-2xl font-black text-white leading-none drop-shadow-sm">
                  {monthlyPlaysDisplay}
                </div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-300 mt-1">
                  {t(
                    'monthlyPlays',
                    isEn ? 'monthly plays' : 'прослушиваний за месяц'
                  )}
                </div>
              </div>
            </div>

            <p className="text-zinc-200 font-medium line-clamp-3 text-sm leading-relaxed drop-shadow-md">
              {bio ||
                (isEn
                  ? `Listen to ${artistName} on Huevify.`
                  : `Слушайте ${artistName} в Huevify.`)}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
