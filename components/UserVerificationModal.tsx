import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  ShieldCheck,
  Clock,
  CheckCircle2,
  XCircle,
  Send,
  Smartphone,
  Calendar,
  History,
  AlertTriangle,
  Loader2,
  RefreshCw,
  Minus,
  Plus,
  Check,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { UserListeningHistoryEntry, UserVerificationStatus } from '../types';
import { getGlobalNowMs } from '../utils/dateUtils';

const STREAMING_RULES_RU = [
  'Нельзя создавать дополнительные аккаунты для искусственного увеличения прослушиваний.',
  'Нельзя использовать автоматизированные средства воспроизведения.',
  'Huevify может временно ограничивать начисление прослушиваний при подозрении на накрутку.',
];

const STREAMING_RULES_EN = [
  'You may not create additional accounts to artificially increase streams.',
  'You may not use automated playback tools or bots.',
  'Huevify may temporarily restrict stream counting if suspicious activity is detected.',
];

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

const formatDateKey = (dateKey: string, isEn: boolean): string => {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  return isEn ? `${parts[1]}/${parts[2]}/${parts[0]}` : `${parts[2]}.${parts[1]}.${parts[0]}`;
};

const formatCountdown = (ms: number, isEn: boolean): string => {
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

const getStatusMeta = (
  status: UserVerificationStatus,
  isEn: boolean
): { label: string; colorClass: string; bgClass: string; desc: string } => {
  if (isEn) {
    const enMap: Record<UserVerificationStatus, { label: string; colorClass: string; bgClass: string; desc: string }> = {
      PENDING: {
        label: 'Pending review',
        colorClass: 'text-amber-300',
        bgClass: 'bg-amber-500/15 border-amber-500/25',
        desc: 'Your request has been received and is queued for moderator review.',
      },
      IN_REVIEW: {
        label: 'In review',
        colorClass: 'text-sky-300',
        bgClass: 'bg-sky-500/15 border-sky-500/25',
        desc: 'A moderator is currently reviewing your account details.',
      },
      APPROVED: {
        label: 'Approved',
        colorClass: 'text-[#1ed760]',
        bgClass: 'bg-[#1ed760]/15 border-[#1ed760]/30',
        desc: 'Your account is verified. Your streams now count toward public stats and charts.',
      },
      REJECTED: {
        label: 'Rejected',
        colorClass: 'text-red-300',
        bgClass: 'bg-red-500/15 border-red-500/25',
        desc: 'Your verification request was rejected by a moderator.',
      },
    };
    return enMap[status];
  }
  const ruMap: Record<UserVerificationStatus, { label: string; colorClass: string; bgClass: string; desc: string }> = {
    PENDING: {
      label: 'Ожидает рассмотрения',
      colorClass: 'text-amber-300',
      bgClass: 'bg-amber-500/15 border-amber-500/25',
      desc: 'Ваша заявка получена и стоит в очереди на проверку модератором.',
    },
    IN_REVIEW: {
      label: 'На рассмотрении',
      colorClass: 'text-sky-300',
      bgClass: 'bg-sky-500/15 border-sky-500/25',
      desc: 'Модератор прямо сейчас проверяет данные вашего аккаунта.',
    },
    APPROVED: {
      label: 'Принято',
      colorClass: 'text-[#1ed760]',
      bgClass: 'bg-[#1ed760]/15 border-[#1ed760]/30',
      desc: 'Аккаунт подтверждён. Ваши прослушивания засчитываются в общую статистику и чарты.',
    },
    REJECTED: {
      label: 'Отклонено',
      colorClass: 'text-red-300',
      bgClass: 'bg-red-500/15 border-red-500/25',
      desc: 'Заявка на подтверждение аккаунта была отклонена модератором.',
    },
  };
  return ruMap[status];
};

const getDeviceWord = (n: number, isEn: boolean): string => {
  if (isEn) return n === 1 ? 'device' : 'devices';
  const mod100 = n % 100;
  const mod10 = n % 10;
  if (mod100 >= 11 && mod100 <= 14) return 'устройств';
  if (mod10 === 1) return 'устройство';
  if (mod10 >= 2 && mod10 <= 4) return 'устройства';
  return 'устройств';
};

export const UserVerificationModal: React.FC = () => {
  const {
    currentUser,
    appSettings,
    isUserVerificationModalOpen,
    setUserVerificationModalOpen,
    myUserVerification,
    getUserAccountCreatedAt,
    getUserListeningHistory7Days,
    submitUserVerificationRequest,
  } = useStore();

  const isEn = appSettings.language === 'English';

  const [telegramUsername, setTelegramUsername] = useState('');
  const [deviceCount, setDeviceCount] = useState<string>('1');
  const [rulesAccepted, setRulesAccepted] = useState(false);
  const [historyEntries, setHistoryEntries] = useState<UserListeningHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showReapplyForm, setShowReapplyForm] = useState(false);

  const accountCreatedAt = useMemo(
    () => (currentUser ? getUserAccountCreatedAt(currentUser) : ''),
    [currentUser, getUserAccountCreatedAt]
  );

  const nowMs = getGlobalNowMs();
  const createdMs = accountCreatedAt ? new Date(accountCreatedAt).getTime() : nowMs;
  const minAgeMs = 24 * 60 * 60 * 1000;
  const accountAgeRemainingMs = Number.isFinite(createdMs) ? Math.max(0, createdMs + minAgeMs - nowMs) : 0;
  const isAccountTooNew = accountAgeRemainingMs > 0;

  const rejectedAtMs = myUserVerification?.rejectedAt
    ? new Date(myUserVerification.rejectedAt).getTime()
    : 0;
  const cooldownEndMs = rejectedAtMs > 0 ? rejectedAtMs + 7 * 24 * 60 * 60 * 1000 : 0;
  const reapplyRemainingMs = cooldownEndMs > 0 ? Math.max(0, cooldownEndMs - nowMs) : 0;
  const canReapplyAfterReject = myUserVerification?.status === 'REJECTED' && reapplyRemainingMs === 0;

  const shouldShowStatusView = Boolean(myUserVerification && !showReapplyForm);

  useEffect(() => {
    if (!isUserVerificationModalOpen || !currentUser) return;
    setErrorMsg(null);
    setShowReapplyForm(false);
    if (myUserVerification?.telegramUsername) {
      setTelegramUsername(myUserVerification.telegramUsername);
    }
    if (myUserVerification?.deviceCount) {
      setDeviceCount(String(myUserVerification.deviceCount));
    }

    let cancelled = false;
    setHistoryLoading(true);
    getUserListeningHistory7Days(currentUser.id)
      .then((entries) => {
        if (!cancelled) setHistoryEntries(entries);
      })
      .catch(() => {
        if (!cancelled) setHistoryEntries([]);
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isUserVerificationModalOpen, currentUser?.id, myUserVerification?.id, getUserListeningHistory7Days]);

  const groupedByDay = useMemo(() => {
    const source = shouldShowStatusView ? myUserVerification?.listeningHistory || [] : historyEntries;
    const map = new Map<string, UserListeningHistoryEntry[]>();
    for (const item of source) {
      const list = map.get(item.dateKey) || [];
      list.push(item);
      map.set(item.dateKey, list);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [shouldShowStatusView, myUserVerification?.listeningHistory, historyEntries]);

  const totalPlays7Days = useMemo(() => {
    const source = shouldShowStatusView ? myUserVerification?.listeningHistory || [] : historyEntries;
    return source.reduce((sum, item) => sum + (item.count || 0), 0);
  }, [shouldShowStatusView, myUserVerification?.listeningHistory, historyEntries]);

  if (!isUserVerificationModalOpen || !currentUser) return null;

  const streamingRules = isEn ? STREAMING_RULES_EN : STREAMING_RULES_RU;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (isAccountTooNew) {
      setErrorMsg(
        isEn
          ? `Your account must be at least 24 hours old. Please wait ${formatCountdown(accountAgeRemainingMs, true)}.`
          : `Аккаунту должно быть не менее 24 часов. Осталось подождать ${formatCountdown(accountAgeRemainingMs, false)}.`
      );
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await submitUserVerificationRequest({
        telegramUsername,
        deviceCount: Number(deviceCount),
        rulesAccepted,
        listeningHistory: historyEntries,
      });
      if (!res.ok) {
        setErrorMsg(res.error || (isEn ? 'Failed to submit request' : 'Не удалось отправить заявку'));
        return;
      }
      setShowReapplyForm(false);
      setRulesAccepted(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderStatusTimeline = (status: UserVerificationStatus) => {
    const steps: Array<{ key: UserVerificationStatus; label: string }> = isEn
      ? [
          { key: 'PENDING', label: 'Pending' },
          { key: 'IN_REVIEW', label: 'In review' },
          { key: status === 'REJECTED' ? 'REJECTED' : 'APPROVED', label: status === 'REJECTED' ? 'Rejected' : 'Approved' },
        ]
      : [
          { key: 'PENDING', label: 'Ожидает' },
          { key: 'IN_REVIEW', label: 'На проверке' },
          { key: status === 'REJECTED' ? 'REJECTED' : 'APPROVED', label: status === 'REJECTED' ? 'Отклонено' : 'Принято' },
        ];
    const activeIndex = status === 'PENDING' ? 0 : status === 'IN_REVIEW' ? 1 : 2;
    return (
      <div className="flex items-center gap-2 w-full">
        {steps.map((step, idx) => {
          const isCompleted = idx <= activeIndex;
          const isRejectStep = step.key === 'REJECTED' && status === 'REJECTED';
          return (
            <React.Fragment key={step.key}>
              <div className="flex items-center gap-1.5 min-w-0">
                <div
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                    isRejectStep
                      ? 'bg-red-400'
                      : isCompleted
                      ? 'bg-[#1ed760]'
                      : 'bg-white/20'
                  }`}
                />
                <span
                  className={`text-xs font-medium truncate ${
                    isRejectStep
                      ? 'text-red-300'
                      : isCompleted
                      ? 'text-white'
                      : 'text-neutral-500'
                  }`}
                >
                  {step.label}
                </span>
              </div>
              {idx < steps.length - 1 && (
                <div
                  className={`flex-1 h-px ${
                    idx < activeIndex ? 'bg-[#1ed760]/60' : 'bg-white/10'
                  }`}
                />
              )}
            </React.Fragment>
          );
        })}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm sm:p-4 animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="user-verification-modal-title"
    >
      <div className="w-full sm:max-w-xl max-h-[92vh] sm:max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#161616] border border-white/10 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-full bg-[#1ed760]/15 text-[#1ed760] flex items-center justify-center shrink-0">
              <ShieldCheck size={19} />
            </div>
            <div className="min-w-0">
              <h2
                id="user-verification-modal-title"
                className="text-base sm:text-lg font-bold text-white truncate"
              >
                {isEn ? 'Account Verification' : 'Проверка аккаунта'}
              </h2>
              <p className="text-xs text-neutral-400 truncate">
                {currentUser.displayName} · @{currentUser.username}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setUserVerificationModalOpen(false)}
            className="w-10 h-10 -mr-2 rounded-full flex items-center justify-center text-neutral-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
            aria-label={isEn ? 'Close' : 'Закрыть'}
          >
            <X size={20} />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto huevify-scroll px-5 sm:px-6 py-5 space-y-5">
          {shouldShowStatusView && myUserVerification ? (
            <>
              {(() => {
                const meta = getStatusMeta(myUserVerification.status, isEn);
                return (
                  <div className={`rounded-xl border p-4 space-y-3 ${meta.bgClass}`}>
                    <div className="flex items-center gap-2.5">
                      {myUserVerification.status === 'APPROVED' && (
                        <CheckCircle2 size={20} className="text-[#1ed760] shrink-0" />
                      )}
                      {myUserVerification.status === 'REJECTED' && (
                        <XCircle size={20} className="text-red-400 shrink-0" />
                      )}
                      {(myUserVerification.status === 'PENDING' || myUserVerification.status === 'IN_REVIEW') && (
                        <Clock size={20} className="text-amber-300 shrink-0" />
                      )}
                      <span className={`text-sm font-bold ${meta.colorClass}`}>
                        {meta.label}
                      </span>
                    </div>
                    <p className="text-sm text-neutral-200 leading-relaxed">{meta.desc}</p>
                    {renderStatusTimeline(myUserVerification.status)}
                  </div>
                );
              })()}

              {myUserVerification.status === 'REJECTED' && myUserVerification.rejectionReason && (
                <div className="rounded-xl bg-red-500/10 border border-red-500/20 px-4 py-3 text-sm text-red-200">
                  <span className="font-semibold text-red-300">
                    {isEn ? 'Rejection reason: ' : 'Причина отклонения: '}
                  </span>
                  {myUserVerification.rejectionReason}
                </div>
              )}

              {/* Summary metadata */}
              <div className="rounded-xl bg-white/[0.04] border border-white/10 p-4 space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                  {isEn ? 'Request details' : 'Данные заявки'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  <div>
                    <div className="text-xs text-neutral-500">Telegram</div>
                    <div className="text-white font-medium mt-0.5">{myUserVerification.telegramUsername}</div>
                  </div>
                  <div>
                    <div className="text-xs text-neutral-500">
                      {isEn ? 'Devices used' : 'Количество устройств'}
                    </div>
                    <div className="text-white font-medium mt-0.5 tabular-nums">
                      {myUserVerification.deviceCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-neutral-500">
                      {isEn ? 'Account created' : 'Дата создания аккаунта'}
                    </div>
                    <div className="text-white font-medium mt-0.5 tabular-nums">
                      {formatDateTime(myUserVerification.accountCreatedAt, isEn)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-neutral-500">
                      {isEn ? 'Submitted' : 'Отправлено'}
                    </div>
                    <div className="text-white font-medium mt-0.5 tabular-nums">
                      {formatDateTime(myUserVerification.submittedAt, isEn)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Snapshot history */}
              <div className="rounded-xl bg-white/[0.04] border border-white/10 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-neutral-400">
                    <History size={14} />
                    <span>{isEn ? 'Listening history (7 days)' : 'История прослушиваний (7 дней)'}</span>
                  </div>
                  <span className="text-xs text-neutral-500 tabular-nums">
                    {totalPlays7Days} {isEn ? 'plays' : 'просл.'}
                  </span>
                </div>
                {groupedByDay.length === 0 ? (
                  <p className="text-sm text-neutral-500">
                    {isEn ? 'No plays recorded in the last 7 days.' : 'За последние 7 дней прослушиваний не зафиксировано.'}
                  </p>
                ) : (
                  <div className="space-y-3 max-h-56 overflow-y-auto huevify-scroll pr-2.5">
                    {groupedByDay.map(([day, items]) => (
                      <div key={day} className="space-y-1.5">
                        <div className="text-xs font-semibold text-neutral-400 tabular-nums">
                          {formatDateKey(day, isEn)}
                        </div>
                        {items.map((entry) => (
                          <div
                            key={`${day}-${entry.trackId}`}
                            className="flex items-center justify-between gap-3 py-1 border-b border-white/5 last:border-0"
                          >
                            <div className="min-w-0">
                              <div className="text-sm text-white truncate">{entry.title}</div>
                              <div className="text-xs text-neutral-400 truncate">{entry.artist}</div>
                            </div>
                            <span className="text-xs font-bold text-[#1ed760] tabular-nums shrink-0">
                              ×{entry.count}
                            </span>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {myUserVerification.status === 'REJECTED' && (
                <div className="pt-1">
                  {canReapplyAfterReject ? (
                    <button
                      type="button"
                      onClick={() => setShowReapplyForm(true)}
                      className="w-full min-h-[44px] rounded-full bg-[#1ed760] hover:bg-[#1fdf64] text-black font-bold text-sm flex items-center justify-center gap-2 transition-transform active:scale-[0.98]"
                    >
                      <RefreshCw size={16} />
                      <span>{isEn ? 'Submit new request' : 'Подать заявку повторно'}</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 text-xs text-neutral-400 tabular-nums">
                      <Clock size={14} className="shrink-0" />
                      <span>
                        {isEn
                          ? `You can reapply in ${formatCountdown(reapplyRemainingMs, true)}`
                          : `Повторная подача будет доступна через ${formatCountdown(reapplyRemainingMs, false)}`}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <form id="user-verification-form" onSubmit={handleSubmit} className="space-y-5">
              <p className="text-sm text-neutral-300 leading-relaxed">
                {isEn
                  ? 'Fill out this form to verify your account. Once approved by a moderator, your streams will count toward public stats and charts.'
                  : 'Заполните форму, чтобы подтвердить аккаунт. После одобрения модератором ваши прослушивания будут засчитываться в общую статистику и чарты.'}
              </p>

              {/* 24h warning */}
              {isAccountTooNew && (
                <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-3.5 flex items-start gap-2.5 text-sm text-amber-200">
                  <AlertTriangle size={18} className="shrink-0 mt-0.5 text-amber-300" />
                  <div className="leading-relaxed">
                    {isEn ? (
                      <>
                        Your account must be at least 24 hours old to submit a request. Please wait{' '}
                        <span className="font-semibold tabular-nums">
                          {formatCountdown(accountAgeRemainingMs, true)}
                        </span>
                        .
                      </>
                    ) : (
                      <>
                        Аккаунту должно быть минимум 24 часа для отправки заявки. Подождите ещё{' '}
                        <span className="font-semibold tabular-nums">
                          {formatCountdown(accountAgeRemainingMs, false)}
                        </span>
                        .
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Telegram username */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-neutral-300">
                  <Send size={13} className="text-[#1ed760]" />
                  <span>Telegram username</span>
                </label>
                <input
                  type="text"
                  value={telegramUsername}
                  onChange={(e) => setTelegramUsername(e.target.value)}
                  placeholder="@username"
                  autoComplete="off"
                  required
                  className="w-full min-h-[44px] rounded-xl bg-white/[0.06] border border-white/10 focus:border-[#1ed760] focus:outline-none px-4 text-sm text-white placeholder:text-neutral-500 transition-colors"
                />
                <p className="text-xs text-neutral-400">
                  {isEn
                    ? 'Required so we can contact you about your account verification.'
                    : 'Нужен для связи с вами по вопросам проверки аккаунта.'}
                </p>
              </div>

              {/* Device count - Custom Huevify Stepper */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-neutral-300">
                  <Smartphone size={13} className="text-[#1ed760]" />
                  <span>{isEn ? 'How many devices do you use?' : 'Сколько устройств вы используете'}</span>
                </label>
                <div className="flex items-center justify-between gap-2 min-h-[48px] rounded-xl bg-white/[0.06] border border-white/10 focus-within:border-[#1ed760] p-1.5 transition-colors">
                  <button
                    type="button"
                    aria-label={isEn ? 'Decrease devices' : 'Уменьшить количество устройств'}
                    disabled={Math.max(1, parseInt(deviceCount, 10) || 1) <= 1}
                    onClick={() => {
                      const current = Math.max(1, parseInt(deviceCount, 10) || 1);
                      setDeviceCount(String(Math.max(1, current - 1)));
                    }}
                    className="w-10 h-10 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-white/[0.07] text-white flex items-center justify-center transition-all shrink-0"
                  >
                    <Minus size={17} />
                  </button>

                  <div className="flex-1 flex items-center justify-center gap-2 min-w-0">
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      aria-label={isEn ? 'Number of devices' : 'Количество устройств'}
                      value={deviceCount}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/\D/g, '');
                        if (raw === '') {
                          setDeviceCount('');
                          return;
                        }
                        const num = Math.min(50, Math.max(1, parseInt(raw, 10)));
                        setDeviceCount(String(num));
                      }}
                      onBlur={() => {
                        const num = parseInt(deviceCount, 10);
                        if (!Number.isFinite(num) || num < 1) setDeviceCount('1');
                        else if (num > 50) setDeviceCount('50');
                      }}
                      required
                      className="w-12 bg-transparent text-center text-base font-bold text-white tabular-nums focus:outline-none"
                    />
                    <span className="text-xs text-neutral-400 select-none">
                      {getDeviceWord(parseInt(deviceCount, 10) || 1, isEn)}
                    </span>
                  </div>

                  <button
                    type="button"
                    aria-label={isEn ? 'Increase devices' : 'Увеличить количество устройств'}
                    disabled={(parseInt(deviceCount, 10) || 1) >= 50}
                    onClick={() => {
                      const current = Math.max(1, parseInt(deviceCount, 10) || 1);
                      setDeviceCount(String(Math.min(50, current + 1)));
                    }}
                    className="w-10 h-10 rounded-lg bg-[#1ed760]/15 hover:bg-[#1ed760]/25 border border-[#1ed760]/25 active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed text-[#1ed760] flex items-center justify-center transition-all shrink-0"
                  >
                    <Plus size={17} />
                  </button>
                </div>
              </div>

              {/* Auto-filled creation date */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-400">
                  <Calendar size={13} />
                  <span>
                    {isEn
                      ? 'Account creation date (auto-filled)'
                      : 'Дата создания аккаунта (заполнено автоматически)'}
                  </span>
                </div>
                <div className="min-h-[44px] rounded-xl bg-white/[0.03] border border-white/10 px-4 flex items-center justify-between gap-2 text-sm text-neutral-200 tabular-nums">
                  <span>{formatDateTime(accountCreatedAt, isEn)}</span>
                  <span className={`text-xs font-medium ${isAccountTooNew ? 'text-amber-300' : 'text-[#1ed760]'}`}>
                    {isAccountTooNew
                      ? (isEn ? 'Less than 24h' : 'Меньше 24 ч.')
                      : (isEn ? 'Eligible' : 'Подходит')}
                  </span>
                </div>
              </div>

              {/* Auto-filled 7-day history */}
              <div className="rounded-xl bg-white/[0.03] border border-white/10 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-300">
                    <History size={14} className="text-[#1ed760]" />
                    <span>
                      {isEn
                        ? 'Listening history (last 7 days)'
                        : 'История прослушиваний за последние 7 дней'}
                    </span>
                  </div>
                  <span className="text-xs text-neutral-500 tabular-nums">
                    {historyLoading ? '...' : `${totalPlays7Days} ${isEn ? 'plays' : 'просл.'}`}
                  </span>
                </div>

                {historyLoading ? (
                  <div className="flex items-center gap-2 text-xs text-neutral-400 py-2">
                    <Loader2 size={14} className="animate-spin" />
                    <span>{isEn ? 'Loading listening history...' : 'Загружаем историю прослушиваний...'}</span>
                  </div>
                ) : groupedByDay.length === 0 ? (
                  <p className="text-xs text-neutral-500 leading-relaxed">
                    {isEn
                      ? 'No plays found in the last 7 days. This does not prevent submitting a request.'
                      : 'За последние 7 дней прослушиваний не найдено. Это не мешает отправке заявки.'}
                  </p>
                ) : (
                  <div className="space-y-3 max-h-48 overflow-y-auto huevify-scroll pr-2.5">
                    {groupedByDay.map(([day, items]) => (
                      <div key={day} className="space-y-1">
                        <div className="text-xs font-semibold text-neutral-400 tabular-nums">
                          {formatDateKey(day, isEn)}
                        </div>
                        {items.map((entry) => (
                          <div
                            key={`${day}-${entry.trackId}`}
                            className="flex items-center justify-between gap-3 py-1 border-b border-white/5 last:border-0"
                          >
                            <div className="min-w-0">
                              <div className="text-sm text-white truncate">{entry.title}</div>
                              <div className="text-xs text-neutral-400 truncate">{entry.artist}</div>
                            </div>
                            <span className="text-xs font-bold text-[#1ed760] tabular-nums shrink-0">
                              ×{entry.count}
                            </span>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Streaming rules + mandatory checkbox */}
              <div className="rounded-xl bg-white/[0.04] border border-white/10 p-4 space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-neutral-300">
                  {isEn ? 'Streaming rules' : 'Правила стриминга'}
                </div>
                <ol className="space-y-2 text-xs sm:text-sm text-neutral-300 list-decimal list-inside leading-relaxed">
                  {streamingRules.map((rule) => (
                    <li key={rule}>{rule}</li>
                  ))}
                </ol>
                <label className="flex items-start gap-3 pt-2 cursor-pointer select-none min-h-[44px] group">
                  <span className="relative mt-0.5 shrink-0">
                    <input
                      type="checkbox"
                      checked={rulesAccepted}
                      onChange={(e) => setRulesAccepted(e.target.checked)}
                      className="sr-only peer"
                    />
                    <span className="w-5 h-5 rounded-md bg-white/[0.06] border border-white/25 group-hover:border-white/45 peer-focus-visible:ring-2 peer-focus-visible:ring-[#1ed760]/60 peer-checked:bg-[#1ed760] peer-checked:border-[#1ed760] flex items-center justify-center transition-all">
                      <Check
                        size={13}
                        strokeWidth={3}
                        className={`text-black transition-all duration-150 ${
                          rulesAccepted ? 'opacity-100 scale-100' : 'opacity-0 scale-75'
                        }`}
                      />
                    </span>
                  </span>
                  <span className="text-xs sm:text-sm text-white leading-snug">
                    {isEn
                      ? 'I have read and agree to follow the streaming rules'
                      : 'Я ознакомился с правилами стриминга и обязуюсь их соблюдать'}
                  </span>
                </label>
              </div>

              {errorMsg && (
                <div className="rounded-xl bg-red-500/10 border border-red-500/25 px-4 py-3 text-sm text-red-200">
                  {errorMsg}
                </div>
              )}
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-4 border-t border-white/10 bg-[#141414] flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setUserVerificationModalOpen(false)}
            className="min-h-[44px] rounded-full bg-white/10 hover:bg-white/15 text-white font-semibold text-sm px-5 transition-colors"
          >
            {isEn ? 'Close' : 'Закрыть'}
          </button>
          {!shouldShowStatusView && (
            <button
              type="submit"
              form="user-verification-form"
              disabled={isSubmitting || isAccountTooNew || !rulesAccepted || historyLoading}
              className="min-h-[44px] rounded-full bg-[#1ed760] hover:bg-[#1fdf64] disabled:bg-white/10 disabled:text-neutral-500 disabled:cursor-not-allowed text-black font-bold text-sm px-6 flex items-center gap-2 transition-all active:scale-[0.98]"
            >
              {isSubmitting && <Loader2 size={16} className="animate-spin" />}
              <span>{isEn ? 'Submit request' : 'Отправить заявку'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
