import React from 'react';
import { Ban, X, CalendarClock } from 'lucide-react';
import { useStore } from '../context/StoreContext';

const formatDateTime = (iso: string | undefined, isEn: boolean): string => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '—';
  return d.toLocaleString(isEn ? 'en-US' : 'ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const StreamRestrictionModal: React.FC = () => {
  const {
    currentUser,
    appSettings,
    myActiveRestriction,
    isRestrictionNoticeOpen,
    setRestrictionNoticeOpen,
  } = useStore();

  if (!isRestrictionNoticeOpen || !currentUser || !myActiveRestriction) return null;

  const isEn = appSettings.language === 'English';

  return (
    <div
      className="fixed inset-0 z-[140] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stream-restriction-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#181818] border border-red-500/25 shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 p-6 pb-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-full bg-red-500/15 text-red-400 flex items-center justify-center shrink-0">
              <Ban size={22} />
            </div>
            <div className="min-w-0">
              <h2
                id="stream-restriction-modal-title"
                className="text-lg font-bold text-white leading-snug"
              >
                {isEn ? 'Stream counting restricted' : 'Ограничение начисления прослушиваний'}
              </h2>
              <p className="text-xs text-neutral-400 mt-0.5 truncate">
                @{currentUser.username}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setRestrictionNoticeOpen(false)}
            className="w-10 h-10 -mr-2 -mt-2 rounded-full flex items-center justify-center text-neutral-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
            aria-label={isEn ? 'Close' : 'Закрыть'}
          >
            <X size={20} />
          </button>
        </div>

        <div className="px-6 pb-6 space-y-4">
          <p className="text-sm text-neutral-300 leading-relaxed">
            {isEn
              ? 'Stream counting for public stats and charts has been temporarily restricted on your account.'
              : 'На вашем аккаунте временно ограничено начисление прослушиваний в статистику и чарты Huevify.'}
          </p>

          <div className="rounded-xl bg-white/[0.04] border border-white/10 p-4 space-y-3 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="text-neutral-400">{isEn ? 'Duration' : 'Срок ограничения'}</span>
              <span className="text-white font-semibold text-right">
                {myActiveRestriction.durationLabel}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-white/5 pt-3">
              <span className="text-neutral-400 flex items-center gap-1.5">
                <CalendarClock size={14} className="text-red-400 shrink-0" />
                <span>{isEn ? 'Active until' : 'Действует до'}</span>
              </span>
              <span className="text-white font-semibold tabular-nums text-right">
                {formatDateTime(myActiveRestriction.restrictedUntil, isEn)}
              </span>
            </div>
            <div className="border-t border-white/5 pt-3 space-y-1">
              <div className="text-neutral-400 text-xs uppercase tracking-wider font-semibold">
                {isEn ? 'Reason' : 'Причина'}
              </div>
              <p className="text-red-200 leading-relaxed">
                {myActiveRestriction.reason}
              </p>
            </div>
          </div>

          <p className="text-xs text-neutral-500 leading-relaxed">
            {isEn
              ? 'You can still listen to music, keep your personal listening history, and use Daily Mix.'
              : 'Вы по-прежнему можете слушать музыку, сохранять личную историю и пользоваться Daily Mix.'}
          </p>

          <button
            type="button"
            onClick={() => setRestrictionNoticeOpen(false)}
            className="w-full min-h-[44px] rounded-full bg-white text-black hover:bg-neutral-200 font-bold text-sm transition-colors"
          >
            {isEn ? 'Got it' : 'Понятно'}
          </button>
        </div>
      </div>
    </div>
  );
};
