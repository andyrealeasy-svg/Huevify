import React from 'react';
import { ShieldCheck, X, AlertCircle, Clock } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { getGlobalNowMs } from '../utils/dateUtils';

const formatRemaining = (ms: number, isEn: boolean): string => {
  const totalMinutes = Math.max(1, Math.ceil(ms / 60000));
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;
  if (isEn) {
    if (days > 0) return `${days}d ${hours}h`;
    if (hours > 0) return `${hours}h ${mins}m`;
    return `${mins}m`;
  }
  if (days > 0) return `${days} д. ${hours} ч.`;
  if (hours > 0) return `${hours} ч. ${mins} мин.`;
  return `${mins} мин.`;
};

export const UserVerificationPromptModal: React.FC = () => {
  const {
    currentUser,
    appSettings,
    isUserVerificationPromptOpen,
    setUserVerificationPromptOpen,
    setUserVerificationModalOpen,
    myUserVerification,
  } = useStore();

  if (!isUserVerificationPromptOpen || !currentUser) return null;

  const isEn = appSettings.language === 'English';
  const isRejected = myUserVerification?.status === 'REJECTED';
  const rejectedAtMs = myUserVerification?.rejectedAt
    ? new Date(myUserVerification.rejectedAt).getTime()
    : 0;
  const cooldownEndMs = rejectedAtMs > 0 ? rejectedAtMs + 7 * 24 * 60 * 60 * 1000 : 0;
  const remainingCooldownMs = cooldownEndMs > 0 ? cooldownEndMs - getGlobalNowMs() : 0;
  const inCooldown = isRejected && remainingCooldownMs > 0;

  const handleOpenVerification = () => {
    setUserVerificationPromptOpen(false);
    setUserVerificationModalOpen(true);
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="user-verification-prompt-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#181818] border border-white/10 shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 p-6 pb-4">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${
                isRejected
                  ? 'bg-red-500/15 text-red-400'
                  : 'bg-[#1ed760]/15 text-[#1ed760]'
              }`}
            >
              {isRejected ? <AlertCircle size={22} /> : <ShieldCheck size={22} />}
            </div>
            <div className="min-w-0">
              <h2
                id="user-verification-prompt-title"
                className="text-lg font-bold text-white leading-snug"
              >
                {isRejected
                  ? (isEn ? 'Verification rejected' : 'Подтверждение отклонено')
                  : (isEn ? 'Verify your account' : 'Подтвердите аккаунт')}
              </h2>
              <p className="text-xs text-neutral-400 mt-0.5 truncate">
                @{currentUser.username}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setUserVerificationPromptOpen(false)}
            className="w-10 h-10 -mr-2 -mt-2 rounded-full flex items-center justify-center text-neutral-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
            aria-label={isEn ? 'Close' : 'Закрыть'}
          >
            <X size={20} />
          </button>
        </div>

        <div className="px-6 pb-6 space-y-4">
          <p className="text-sm text-neutral-300 leading-relaxed">
            {isRejected
              ? (isEn
                  ? 'Your previous account verification request was rejected. Until your account is verified, your streams do not count toward public stats or charts.'
                  : 'Ваша предыдущая заявка на подтверждение аккаунта была отклонена. Пока аккаунт не подтверждён, ваши прослушивания не засчитываются в статистику и чарты.')
              : (isEn
                  ? 'To make your streams count toward Huevify public stats and charts, you need to verify your account.'
                  : 'Чтобы ваши прослушивания треков засчитывались в общую статистику и чарты Huevify, необходимо пройти проверку аккаунта.')}
          </p>

          {isRejected && myUserVerification?.rejectionReason && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/20 px-4 py-3 text-sm text-red-200 leading-relaxed">
              <span className="font-semibold text-red-300">{isEn ? 'Reason: ' : 'Причина: '}</span>
              {myUserVerification.rejectionReason}
            </div>
          )}

          {inCooldown && (
            <div className="flex items-center gap-2 text-xs text-neutral-400 tabular-nums">
              <Clock size={14} className="shrink-0 text-neutral-500" />
              <span>
                {isEn
                  ? `You can reapply in ${formatRemaining(remainingCooldownMs, true)}`
                  : `Повторная подача будет доступна через ${formatRemaining(remainingCooldownMs, false)}`}
              </span>
            </div>
          )}

          <p className="text-xs text-neutral-500 leading-relaxed">
            {isEn
              ? 'Your personal listening history and Daily Mix will continue to work normally.'
              : 'Личная история прослушиваний и Daily Mix продолжат работать как обычно.'}
          </p>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              onClick={handleOpenVerification}
              className="flex-1 min-h-[44px] rounded-full bg-[#1ed760] hover:bg-[#1fdf64] text-black font-bold text-sm px-5 transition-transform active:scale-[0.98]"
            >
              {inCooldown
                ? (isEn ? 'View status' : 'Открыть статус')
                : (isEn ? 'Verify account' : 'Пройти проверку')}
            </button>
            <button
              type="button"
              onClick={() => setUserVerificationPromptOpen(false)}
              className="flex-1 sm:flex-none min-h-[44px] rounded-full bg-white/10 hover:bg-white/15 text-white font-semibold text-sm px-5 transition-colors"
            >
              {isEn ? 'Close' : 'Закрыть'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
