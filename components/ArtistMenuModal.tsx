import React from 'react';
import ReactDOM from 'react-dom';
import { useStore } from '../context/StoreContext.tsx';
import { Share2, User, Check, Ban, X } from './Icons.tsx';
import { SmartImage } from './SmartImage.tsx';

interface ArtistMenuModalProps {
  artistName: string;
  artistPhoto?: string;
  isVerified?: boolean;
  isRegistered?: boolean;
  isOpen: boolean;
  onClose: () => void;
}

export const ArtistMenuModal: React.FC<ArtistMenuModalProps> = ({
  artistName,
  artistPhoto = '',
  isVerified = false,
  isRegistered = false,
  isOpen,
  onClose,
}) => {
  const {
    isArtistFollowed,
    toggleFollowArtist,
    isArtistBlocked,
    toggleBlockArtist,
    openShareModal,
    t,
    appSettings,
  } = useStore();

  if (!isOpen || !artistName) return null;

  const isEn = appSettings?.language === 'English';
  const isLiquidGlass = appSettings?.liquidGlassNav !== false;
  const isFollowing = isArtistFollowed(artistName);
  const isBlocked = isArtistBlocked(artistName);

  const handleShare = () => {
    onClose();
    openShareModal({
      type: 'ARTIST',
      title: artistName,
      subtitle: t('artist', isEn ? 'Artist' : 'Артист'),
      cover: artistPhoto || '',
      artistName,
    });
  };

  const handleToggleFollow = () => {
    toggleFollowArtist(artistName);
    onClose();
  };

  const handleToggleBlock = () => {
    toggleBlockArtist(artistName);
    onClose();
  };

  return ReactDOM.createPortal(
    <div
      className="fixed inset-0 bg-black/70 backdrop-blur-md z-[999] flex flex-col justify-end animate-fade-in"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-lg mx-auto p-5 pb-8 rounded-t-3xl animate-slide-up ${
          isLiquidGlass
            ? 'bg-[#181820]/90 backdrop-blur-3xl border-t border-x border-white/20 shadow-[0_-12px_40px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.3)]'
            : 'bg-[#1f1f26] border-t border-white/10 shadow-2xl'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Grabber handle */}
        <div className="w-10 h-1 bg-white/20 rounded-full mx-auto mb-4" />

        {/* Artist Info Header */}
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/10 mb-2">
          <div className="flex items-center gap-3 overflow-hidden min-w-0">
            {artistPhoto ? (
              <SmartImage
                src={artistPhoto}
                useThumb={true}
                alt={artistName}
                className="w-12 h-12 rounded-full object-cover shrink-0 shadow-md"
              />
            ) : (
              <div className="w-12 h-12 rounded-full bg-white/10 flex items-center justify-center shrink-0">
                <User size={22} className="text-white/70" />
              </div>
            )}
            <div className="flex flex-col min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-bold text-white text-base truncate leading-snug">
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
                    title={
                      isEn ? 'Registered artist' : 'Зарегистрированный артист'
                    }
                    className="w-3.5 h-3.5 rounded-full bg-zinc-600 flex items-center justify-center text-zinc-200 shrink-0"
                  >
                    <Check size={8} strokeWidth={3} />
                  </span>
                ) : null}
              </div>
              <span className="text-xs text-white/60 truncate mt-0.5">
                {isBlocked
                  ? isEn
                    ? 'Blocked artist'
                    : 'Артист заблокирован'
                  : t('artist', isEn ? 'Artist' : 'Артист')}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-white/60 hover:text-white p-1 rounded-full shrink-0"
            aria-label={isEn ? 'Close menu' : 'Закрыть меню'}
          >
            <X size={20} />
          </button>
        </div>

        {/* Menu List — strictly 3 actions: Share, Follow, Block */}
        <div className="flex flex-col gap-1">
          {/* 1. Поделиться */}
          <button
            type="button"
            onClick={handleShare}
            className="flex items-center gap-3.5 w-full py-3 px-2 rounded-xl text-left hover:bg-white/10 active:bg-white/15 transition group"
          >
            <div className="w-9 h-9 rounded-full bg-white/5 flex items-center justify-center shrink-0 group-hover:bg-white/10 transition text-white/80 group-hover:text-white">
              <Share2 size={18} />
            </div>
            <span className="text-sm font-medium text-white/90 group-hover:text-white">
              {t('share', isEn ? 'Share' : 'Поделиться')}
            </span>
          </button>

          {/* 2. Подписаться */}
          <button
            type="button"
            onClick={handleToggleFollow}
            className="flex items-center gap-3.5 w-full py-3 px-2 rounded-xl text-left hover:bg-white/10 active:bg-white/15 transition group"
          >
            <div
              className={`w-9 h-9 rounded-full bg-white/5 flex items-center justify-center shrink-0 group-hover:bg-white/10 transition ${
                isFollowing ? 'text-primary' : 'text-white/80 group-hover:text-white'
              }`}
            >
              {isFollowing ? <Check size={18} /> : <User size={18} />}
            </div>
            <span className="text-sm font-medium text-white/90 group-hover:text-white">
              {isFollowing
                ? t('following', isEn ? 'Following' : 'Вы подписаны')
                : t('follow', isEn ? 'Follow' : 'Подписаться')}
            </span>
          </button>

          {/* 3. Заблокировать */}
          <button
            type="button"
            onClick={handleToggleBlock}
            className="flex items-center gap-3.5 w-full py-3 px-2 rounded-xl text-left hover:bg-white/10 active:bg-white/15 transition group"
          >
            <div
              className={`w-9 h-9 rounded-full bg-white/5 flex items-center justify-center shrink-0 group-hover:bg-white/10 transition ${
                isBlocked ? 'text-white/80' : 'text-red-400'
              }`}
            >
              <Ban size={18} />
            </div>
            <span
              className={`text-sm font-medium ${
                isBlocked
                  ? 'text-white/90 group-hover:text-white'
                  : 'text-red-400 group-hover:text-red-300'
              }`}
            >
              {isBlocked
                ? isEn
                  ? 'Unblock artist'
                  : 'Разблокировать'
                : isEn
                  ? 'Block'
                  : 'Заблокировать'}
            </span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
