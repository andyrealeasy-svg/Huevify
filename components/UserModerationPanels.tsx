import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  User,
  Send,
  Smartphone,
  Calendar,
  History,
  CheckCircle2,
  XCircle,
  Clock,
  Ban,
  Search,
  X,
  RefreshCw,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Loader2,
  Minus,
  Plus,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { PublicUserSummary, UserStreamRestriction, UserVerificationRequest, UserVerificationStatus } from '../types';
import { getGlobalNowMs } from '../utils/dateUtils';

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

const toLocalDatetimeInput = (isoOrMs: string | number): string => {
  const d = new Date(isoOrMs);
  if (!Number.isFinite(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const getStatusOptions = (isEn: boolean): Array<{ value: UserVerificationStatus; label: string; badge: string }> => [
  { value: 'PENDING', label: isEn ? 'Pending' : 'Ожидает рассмотрения', badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  { value: 'IN_REVIEW', label: isEn ? 'In review' : 'На рассмотрении', badge: 'bg-sky-500/15 text-sky-300 border-sky-500/30' },
  { value: 'APPROVED', label: isEn ? 'Approved' : 'Принято', badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  { value: 'REJECTED', label: isEn ? 'Rejected' : 'Отклонено', badge: 'bg-rose-500/15 text-rose-300 border-rose-500/30' },
];

const getDurationPresets = (isEn: boolean): Array<{ key: string; label: string; ms: number }> => [
  { key: '24h', label: isEn ? '24h' : '24 ч', ms: 24 * 60 * 60 * 1000 },
  { key: '3d', label: isEn ? '3 days' : '3 дня', ms: 3 * 24 * 60 * 60 * 1000 },
  { key: '7d', label: isEn ? '7 days' : '7 дней', ms: 7 * 24 * 60 * 60 * 1000 },
  { key: '30d', label: isEn ? '30 days' : '30 дней', ms: 30 * 24 * 60 * 60 * 1000 },
];

export const UserVerificationModPanel: React.FC<{
  search: string;
  sortOrder: 'newest' | 'oldest';
}> = ({ search, sortOrder }) => {
  const {
    appSettings,
    userVerificationRequests,
    updateUserVerificationStatus,
    refreshUserModerationData,
  } = useStore();

  const isEn = appSettings.language === 'English';
  const statusOptions = useMemo(() => getStatusOptions(isEn), [isEn]);

  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Set<string>>(new Set());
  const [rejectDrafts, setRejectDrafts] = useState<Record<string, string>>({});
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = userVerificationRequests.filter((r) => {
      if (!q) return true;
      return (
        r.displayName.toLowerCase().includes(q) ||
        r.username.toLowerCase().includes(q) ||
        r.telegramUsername.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      const ta = new Date(a.submittedAt).getTime();
      const tb = new Date(b.submittedAt).getTime();
      return sortOrder === 'newest' ? tb - ta : ta - tb;
    });
  }, [userVerificationRequests, search, sortOrder]);

  const toggleHistory = (id: string) => {
    setExpandedHistoryIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleStatusChange = async (req: UserVerificationRequest, nextStatus: UserVerificationStatus) => {
    if (nextStatus === 'REJECTED' && rejectingId !== req.id) {
      setRejectingId(req.id);
      setRejectDrafts((prev) => ({ ...prev, [req.id]: req.rejectionReason || '' }));
      return;
    }
    setBusyId(req.id);
    try {
      await updateUserVerificationStatus(
        req.id,
        nextStatus,
        nextStatus === 'REJECTED' ? rejectDrafts[req.id] : undefined
      );
      if (rejectingId === req.id) setRejectingId(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshUserModerationData();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 px-1">
        <span className="text-xs text-zinc-400 tabular-nums">
          {isEn ? `Total requests: ${filteredRequests.length}` : `Всего заявок: ${filteredRequests.length}`}
        </span>
        <button
          type="button"
          onClick={handleRefresh}
          disabled={refreshing}
          className="text-xs text-zinc-400 hover:text-white flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 transition disabled:opacity-50"
        >
          <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
          <span>{isEn ? 'Refresh' : 'Обновить'}</span>
        </button>
      </div>

      {filteredRequests.length === 0 ? (
        <div className="p-8 text-center text-zinc-500 text-sm rounded-2xl bg-[#101013] border border-white/5">
          {search
            ? (isEn ? 'No matching requests found' : 'Ничего не найдено по вашему запросу')
            : (isEn ? 'No user verification requests' : 'Нет заявок от пользователей')}
        </div>
      ) : (
        filteredRequests.map((req) => {
          const statusMeta = statusOptions.find((s) => s.value === req.status) || statusOptions[0];
          const isExpanded = expandedHistoryIds.has(req.id);
          const totalPlays = (req.listeningHistory || []).reduce((acc, h) => acc + (h.count || 0), 0);

          const groupedByDay = new Map<string, typeof req.listeningHistory>();
          for (const item of req.listeningHistory || []) {
            const list = groupedByDay.get(item.dateKey) || [];
            list.push(item);
            groupedByDay.set(item.dateKey, list);
          }
          const sortedDays = Array.from(groupedByDay.entries()).sort((a, b) => b[0].localeCompare(a[0]));

          return (
            <div
              key={req.id}
              className="rounded-2xl bg-[#101013] border border-white/10 p-4 sm:p-5 space-y-4"
            >
              {/* Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-12 rounded-full bg-zinc-800 border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                    {req.avatar ? (
                      <img src={req.avatar} alt={req.displayName} className="w-full h-full object-cover" />
                    ) : (
                      <User size={20} className="text-zinc-500" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-white truncate">{req.displayName}</div>
                    <div className="text-xs text-zinc-400 truncate">
                      @{req.username} · {formatDateTime(req.submittedAt, isEn)}
                    </div>
                  </div>
                </div>
                <span className={`px-3 py-1 rounded-full text-xs font-bold border self-start sm:self-center shrink-0 ${statusMeta.badge}`}>
                  {statusMeta.label}
                </span>
              </div>

              {/* Form Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs sm:text-sm">
                <div className="rounded-xl bg-white/[0.03] border border-white/5 p-3 space-y-1">
                  <div className="text-zinc-500 flex items-center gap-1.5 text-xs">
                    <Send size={12} className="text-[#1ed760]" />
                    <span>Telegram</span>
                  </div>
                  <div className="text-white font-semibold truncate">{req.telegramUsername}</div>
                </div>
                <div className="rounded-xl bg-white/[0.03] border border-white/5 p-3 space-y-1">
                  <div className="text-zinc-500 flex items-center gap-1.5 text-xs">
                    <Smartphone size={12} className="text-[#1ed760]" />
                    <span>{isEn ? 'Devices' : 'Устройств'}</span>
                  </div>
                  <div className="text-white font-semibold tabular-nums">{req.deviceCount}</div>
                </div>
                <div className="rounded-xl bg-white/[0.03] border border-white/5 p-3 space-y-1">
                  <div className="text-zinc-500 flex items-center gap-1.5 text-xs">
                    <Calendar size={12} className="text-[#1ed760]" />
                    <span>{isEn ? 'Account created' : 'Аккаунт создан'}</span>
                  </div>
                  <div className="text-white font-semibold tabular-nums">
                    {formatDateTime(req.accountCreatedAt, isEn)}
                  </div>
                </div>
              </div>

              {/* Rules accepted indicator */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-400">
                <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
                  <ShieldCheck size={14} />
                  <span>
                    {req.rulesAccepted
                      ? (isEn ? 'Streaming rules accepted' : 'Правила стриминга приняты')
                      : (isEn ? 'Rules not accepted' : 'Правила не отмечены')}
                  </span>
                </span>
                <span className="tabular-nums">
                  {isEn ? `Plays (7 days): ${totalPlays}` : `Прослушиваний за 7 дней: ${totalPlays}`}
                </span>
              </div>

              {/* Expandable 7-day listening history */}
              <div className="rounded-xl bg-white/[0.03] border border-white/5 overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleHistory(req.id)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-zinc-300 hover:bg-white/[0.03] transition"
                >
                  <span className="flex items-center gap-2">
                    <History size={14} className="text-[#1ed760]" />
                    <span>
                      {isEn
                        ? `7-day listening history (${req.listeningHistory?.length || 0} items)`
                        : `История прослушиваний за 7 дней (${req.listeningHistory?.length || 0} поз.)`}
                    </span>
                  </span>
                  {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </button>
                {isExpanded && (
                  <div className="px-3.5 pb-3.5 pt-1 border-t border-white/5 max-h-60 overflow-y-auto huevify-scroll space-y-3">
                    {sortedDays.length === 0 ? (
                      <p className="text-xs text-zinc-500 pt-2">
                        {isEn ? 'No plays recorded in the last 7 days.' : 'Прослушиваний за последние 7 дней не зафиксировано.'}
                      </p>
                    ) : (
                      sortedDays.map(([day, items]) => (
                        <div key={day} className="space-y-1">
                          <div className="text-xs font-semibold text-zinc-400 tabular-nums pt-1">
                            {formatDateKey(day, isEn)}
                          </div>
                          {items.map((item) => (
                            <div
                              key={`${day}-${item.trackId}`}
                              className="flex items-center justify-between gap-3 py-1 border-b border-white/5 last:border-0 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="text-white truncate">{item.title}</div>
                                <div className="text-zinc-500 truncate">{item.artist}</div>
                              </div>
                              <span className="font-bold text-[#1ed760] tabular-nums shrink-0">
                                ×{item.count}
                              </span>
                            </div>
                          ))}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {req.status === 'REJECTED' && req.rejectionReason && rejectingId !== req.id && (
                <div className="rounded-xl bg-rose-500/10 border border-rose-500/20 px-3.5 py-2.5 text-xs text-rose-200">
                  <span className="font-semibold text-rose-300">
                    {isEn ? 'Rejection reason: ' : 'Причина отклонения: '}
                  </span>
                  {req.rejectionReason}
                </div>
              )}

              {/* Reject reason inline editor */}
              {rejectingId === req.id && (
                <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 p-3.5 space-y-2.5">
                  <label className="text-xs font-semibold text-rose-200 block">
                    {isEn ? 'Rejection reason (optional)' : 'Причина отклонения (необязательно)'}
                  </label>
                  <input
                    type="text"
                    value={rejectDrafts[req.id] || ''}
                    onChange={(e) => setRejectDrafts((prev) => ({ ...prev, [req.id]: e.target.value }))}
                    placeholder={
                      isEn
                        ? 'e.g. insufficient info or suspected duplicate account'
                        : 'Например: недостаточно данных или подозрение на второй аккаунт'
                    }
                    className="w-full min-h-[40px] rounded-lg bg-black/30 border border-white/10 focus:border-rose-400 focus:outline-none px-3 text-xs text-white placeholder:text-zinc-500"
                  />
                  <div className="flex items-center gap-2 justify-end">
                    <button
                      type="button"
                      onClick={() => setRejectingId(null)}
                      className="min-h-[38px] px-3.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-white font-semibold transition"
                    >
                      {isEn ? 'Cancel' : 'Отмена'}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => handleStatusChange(req, 'REJECTED')}
                      className="min-h-[38px] px-4 rounded-lg bg-rose-500 hover:bg-rose-400 text-xs text-white font-bold flex items-center gap-1.5 transition disabled:opacity-50"
                    >
                      {busyId === req.id && <Loader2 size={13} className="animate-spin" />}
                      <span>{isEn ? 'Confirm reject' : 'Подтвердить отклонение'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Status controls */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {statusOptions.map((opt) => {
                  const isActive = req.status === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => handleStatusChange(req, opt.value)}
                      className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition border disabled:opacity-50 ${
                        isActive
                          ? `${opt.badge} ring-1 ring-white/20`
                          : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      {opt.value === 'APPROVED' && <CheckCircle2 size={14} />}
                      {opt.value === 'REJECTED' && <XCircle size={14} />}
                      {opt.value === 'PENDING' && <Clock size={14} />}
                      {opt.value === 'IN_REVIEW' && <RefreshCw size={14} />}
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
};

export const UserRestrictionsModPanel: React.FC = () => {
  const {
    appSettings,
    usersDirectory,
    userVerificationRequests,
    userStreamRestrictions,
    applyUserStreamRestriction,
    liftUserStreamRestriction,
    refreshUserModerationData,
  } = useStore();

  const isEn = appSettings.language === 'English';
  const durationPresets = useMemo(() => getDurationPresets(isEn), [isEn]);

  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'restricted'>('all');
  const [editingUser, setEditingUser] = useState<PublicUserSummary | null>(null);
  const [selectedPreset, setSelectedPreset] = useState<string>('24h');
  const [customUntil, setCustomUntil] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [busyLiftId, setBusyLiftId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const nowMs = getGlobalNowMs();

  const activeRestrictionByUserId = useMemo(() => {
    const map = new Map<string, UserStreamRestriction>();
    for (const r of userStreamRestrictions) {
      if (!r.isActive) continue;
      const untilMs = new Date(r.restrictedUntil).getTime();
      if (!Number.isFinite(untilMs) || untilMs <= nowMs) continue;
      const prev = map.get(r.userId);
      if (!prev || new Date(r.restrictedUntil).getTime() > new Date(prev.restrictedUntil).getTime()) {
        map.set(r.userId, r);
      }
    }
    return map;
  }, [userStreamRestrictions, nowMs]);

  const verificationByUserId = useMemo(() => {
    const map = new Map<string, UserVerificationRequest>();
    for (const v of userVerificationRequests) {
      const prev = map.get(v.userId);
      if (!prev || new Date(v.submittedAt).getTime() > new Date(prev.submittedAt).getTime()) {
        map.set(v.userId, v);
      }
    }
    return map;
  }, [userVerificationRequests]);

  const allUsers = useMemo(() => {
    const map = new Map<string, PublicUserSummary>();
    for (const u of usersDirectory) {
      map.set(u.id, u);
    }
    for (const v of userVerificationRequests) {
      if (!map.has(v.userId)) {
        map.set(v.userId, {
          id: v.userId,
          username: v.username,
          displayName: v.displayName,
          avatar: v.avatar,
          createdAt: v.accountCreatedAt,
        });
      }
    }
    for (const r of userStreamRestrictions) {
      if (!map.has(r.userId)) {
        map.set(r.userId, {
          id: r.userId,
          username: r.username,
          displayName: r.displayName,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [usersDirectory, userVerificationRequests, userStreamRestrictions]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allUsers.filter((u) => {
      if (filterMode === 'restricted' && !activeRestrictionByUserId.has(u.id)) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q)
      );
    });
  }, [allUsers, search, filterMode, activeRestrictionByUserId]);

  const openRestrictForm = (user: PublicUserSummary) => {
    const existing = activeRestrictionByUserId.get(user.id);
    setEditingUser(user);
    setFormError(null);
    if (existing) {
      setSelectedPreset('custom');
      setCustomUntil(toLocalDatetimeInput(existing.restrictedUntil));
      setReason(existing.reason);
    } else {
      setSelectedPreset('24h');
      setCustomUntil(toLocalDatetimeInput(getGlobalNowMs() + 24 * 60 * 60 * 1000));
      setReason('');
    }
  };

  useEffect(() => {
    if (!editingUser) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        setEditingUser(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingUser, isSaving]);

  const handleSaveRestriction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setFormError(null);

    let restrictedUntilISO = '';
    let durationLabel = '';

    if (selectedPreset === 'custom') {
      const parsed = new Date(customUntil);
      if (!Number.isFinite(parsed.getTime()) || parsed.getTime() <= getGlobalNowMs()) {
        setFormError(
          isEn
            ? 'Please choose an expiry date and time in the future'
            : 'Выберите дату и время окончания в будущем'
        );
        return;
      }
      restrictedUntilISO = parsed.toISOString();
      durationLabel = `${isEn ? 'Until' : 'До'} ${formatDateTime(restrictedUntilISO, isEn)}`;
    } else {
      const preset = durationPresets.find((p) => p.key === selectedPreset) || durationPresets[0];
      restrictedUntilISO = new Date(getGlobalNowMs() + preset.ms).toISOString();
      durationLabel = preset.label;
    }

    setIsSaving(true);
    try {
      const res = await applyUserStreamRestriction({
        user: editingUser,
        durationLabel,
        restrictedUntil: restrictedUntilISO,
        reason,
      });
      if (!res.ok) {
        setFormError(res.error || (isEn ? 'Failed to apply restriction' : 'Не удалось сохранить ограничение'));
        return;
      }
      setEditingUser(null);
    } finally {
      setIsSaving(false);
    }
  };

  const handleLift = async (restrictionId: string) => {
    setBusyLiftId(restrictionId);
    try {
      await liftUserStreamRestriction(restrictionId);
    } finally {
      setBusyLiftId(null);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshUserModerationData();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`min-h-[38px] px-3.5 rounded-full text-xs font-bold transition ${
              filterMode === 'all'
                ? 'bg-white text-black'
                : 'bg-white/5 text-zinc-400 hover:text-white border border-white/10'
            }`}
          >
            {isEn ? `All (${allUsers.length})` : `Все (${allUsers.length})`}
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('restricted')}
            className={`min-h-[38px] px-3.5 rounded-full text-xs font-bold transition ${
              filterMode === 'restricted'
                ? 'bg-rose-500 text-white'
                : 'bg-white/5 text-zinc-400 hover:text-white border border-white/10'
            }`}
          >
            {isEn
              ? `Restricted (${activeRestrictionByUserId.size})`
              : `С ограничением (${activeRestrictionByUserId.size})`}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-56">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isEn ? 'Search users...' : 'Поиск пользователя...'}
              className="w-full min-h-[38px] rounded-xl bg-[#121215] border border-white/10 pl-8 pr-8 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white"
              >
                <X size={13} />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="min-h-[38px] px-3 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/10 text-xs font-semibold flex items-center gap-1.5 transition shrink-0"
          >
            <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
            <span className="hidden sm:inline">{isEn ? 'Refresh' : 'Обновить'}</span>
          </button>
        </div>
      </div>

      {/* Restrict / Edit Restriction Modal */}
      {editingUser &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[280] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm sm:p-4 animate-in fade-in duration-150"
            role="dialog"
            aria-modal="true"
            aria-labelledby="restrict-user-modal-title"
            onClick={(e) => {
              if (e.target === e.currentTarget && !isSaving) {
                setEditingUser(null);
              }
            }}
          >
            <form
              onSubmit={handleSaveRestriction}
              className="w-full sm:max-w-lg max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#16161a] border border-white/10 shadow-2xl overflow-hidden"
            >
              <div className="flex items-start justify-between gap-3 px-5 sm:px-6 py-4 border-b border-white/10 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-rose-500/15 text-rose-400 flex items-center justify-center shrink-0">
                    <Ban size={19} />
                  </div>
                  <div className="min-w-0">
                    <h3
                      id="restrict-user-modal-title"
                      className="text-base font-bold text-white leading-snug truncate"
                    >
                      {activeRestrictionByUserId.has(editingUser.id)
                        ? (isEn ? 'Edit restriction' : 'Изменить ограничение')
                        : (isEn ? 'Restrict streams' : 'Ограничить прослушивания')}
                    </h3>
                    <p className="text-xs text-zinc-400 mt-0.5 truncate">
                      {editingUser.displayName} · @{editingUser.username}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  disabled={isSaving}
                  className="w-9 h-9 -mr-1 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition shrink-0"
                  aria-label={isEn ? 'Close' : 'Закрыть'}
                >
                  <X size={18} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto huevify-scroll px-5 sm:px-6 py-5 space-y-5">
                <div className="space-y-2.5">
                  <div className="text-xs font-semibold text-zinc-300">
                    {isEn ? 'Duration' : 'Срок ограничения'}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {durationPresets.map((p) => (
                      <button
                        key={p.key}
                        type="button"
                        onClick={() => setSelectedPreset(p.key)}
                        className={`min-h-[42px] px-4 rounded-xl text-xs font-bold border transition ${
                          selectedPreset === p.key
                            ? 'bg-rose-500 text-white border-rose-400'
                            : 'bg-white/[0.04] text-zinc-300 border-white/10 hover:bg-white/10'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPreset('custom');
                        if (!customUntil) {
                          setCustomUntil(toLocalDatetimeInput(getGlobalNowMs() + 24 * 60 * 60 * 1000));
                        }
                      }}
                      className={`min-h-[42px] px-4 rounded-xl text-xs font-bold border transition ${
                        selectedPreset === 'custom'
                          ? 'bg-rose-500 text-white border-rose-400'
                          : 'bg-white/[0.04] text-zinc-300 border-white/10 hover:bg-white/10'
                      }`}
                    >
                      {isEn ? 'Custom date' : 'Своя дата'}
                    </button>
                  </div>

                  {selectedPreset === 'custom' && (() => {
                    const [datePart = '', timePart = '12:00'] = customUntil.split('T');
                    const [hhStr = '12', mmStr = '00'] = timePart.split(':');
                    const hh = Math.min(23, Math.max(0, parseInt(hhStr, 10) || 0));
                    const mm = Math.min(59, Math.max(0, parseInt(mmStr, 10) || 0));
                    const setDateAndTime = (nextDate: string, nextH: number, nextM: number) => {
                      const pad = (n: number) => String(n).padStart(2, '0');
                      const safeH = ((nextH % 24) + 24) % 24;
                      const safeM = ((nextM % 60) + 60) % 60;
                      setCustomUntil(`${nextDate}T${pad(safeH)}:${pad(safeM)}`);
                    };
                    return (
                      <div className="flex flex-wrap items-center gap-2.5 pt-1">
                        <div className="flex items-center gap-2 min-h-[44px] rounded-xl bg-black/40 border border-white/10 focus-within:border-rose-400 px-3 transition-colors">
                          <Calendar size={14} className="text-zinc-400 shrink-0" />
                          <input
                            type="date"
                            value={datePart}
                            onChange={(e) => setDateAndTime(e.target.value, hh, mm)}
                            required
                            className="bg-transparent text-xs text-white focus:outline-none [color-scheme:dark] tabular-nums"
                          />
                        </div>
                        <div className="flex items-center gap-1.5 min-h-[44px] rounded-xl bg-black/40 border border-white/10 px-2">
                          <button
                            type="button"
                            aria-label={isEn ? 'Decrease hour' : 'Уменьшить час'}
                            onClick={() => setDateAndTime(datePart, hh - 1, mm)}
                            className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-zinc-200 flex items-center justify-center transition"
                          >
                            <Minus size={13} />
                          </button>
                          <span className="w-6 text-center text-xs font-bold text-white tabular-nums">
                            {String(hh).padStart(2, '0')}
                          </span>
                          <button
                            type="button"
                            aria-label={isEn ? 'Increase hour' : 'Увеличить час'}
                            onClick={() => setDateAndTime(datePart, hh + 1, mm)}
                            className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-zinc-200 flex items-center justify-center transition"
                          >
                            <Plus size={13} />
                          </button>
                          <span className="text-zinc-500 font-bold text-xs px-0.5">:</span>
                          <button
                            type="button"
                            aria-label={isEn ? 'Decrease minutes' : 'Уменьшить минуты'}
                            onClick={() => setDateAndTime(datePart, hh, mm - 5)}
                            className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-zinc-200 flex items-center justify-center transition"
                          >
                            <Minus size={13} />
                          </button>
                          <span className="w-6 text-center text-xs font-bold text-white tabular-nums">
                            {String(mm).padStart(2, '0')}
                          </span>
                          <button
                            type="button"
                            aria-label={isEn ? 'Increase minutes' : 'Увеличить минуты'}
                            onClick={() => setDateAndTime(datePart, hh, mm + 5)}
                            className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-zinc-200 flex items-center justify-center transition"
                          >
                            <Plus size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-300 block">
                    {isEn ? 'Reason (required)' : 'Причина ограничения (обязательно)'}
                  </label>
                  <textarea
                    rows={3}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    required
                    placeholder={
                      isEn
                        ? 'Enter the reason that will be shown to the user...'
                        : 'Укажите причину, которую увидит пользователь...'
                    }
                    className="w-full rounded-xl bg-black/40 border border-white/10 focus:border-rose-400 focus:outline-none px-4 py-3 text-sm text-white placeholder:text-zinc-500 resize-none huevify-scroll"
                  />
                </div>

                {formError && (
                  <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 px-4 py-2.5 text-xs text-rose-200">
                    {formError}
                  </div>
                )}
              </div>

              <div className="px-5 sm:px-6 py-4 border-t border-white/10 bg-[#121216] flex items-center justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  disabled={isSaving}
                  className="min-h-[44px] px-5 rounded-full bg-white/10 hover:bg-white/15 text-xs sm:text-sm font-semibold text-white transition"
                >
                  {isEn ? 'Cancel' : 'Отмена'}
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="min-h-[44px] px-6 rounded-full bg-rose-500 hover:bg-rose-400 text-xs sm:text-sm font-bold text-white flex items-center gap-2 transition disabled:opacity-50"
                >
                  {isSaving && <Loader2 size={15} className="animate-spin" />}
                  <span>{isEn ? 'Apply' : 'Применить'}</span>
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* Users list */}
      {filteredUsers.length === 0 ? (
        <div className="p-8 text-center text-zinc-500 text-sm rounded-2xl bg-[#101013] border border-white/5">
          {search || filterMode === 'restricted'
            ? (isEn ? 'No matching users found' : 'Подходящие пользователи не найдены')
            : (isEn ? 'No users yet' : 'Список пользователей пока пуст')}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredUsers.map((user) => {
            const activeRest = activeRestrictionByUserId.get(user.id);
            const verif = verificationByUserId.get(user.id);
            const verifLabel =
              verif?.status === 'APPROVED'
                ? (isEn ? 'Verified' : 'Подтверждён')
                : verif?.status === 'IN_REVIEW'
                ? (isEn ? 'In review' : 'На рассмотрении')
                : verif?.status === 'PENDING'
                ? (isEn ? 'Pending' : 'Ожидает решения')
                : verif?.status === 'REJECTED'
                ? (isEn ? 'Rejected' : 'Отклонён')
                : (isEn ? 'Not verified' : 'Не подтверждён');

            const verifColor =
              verif?.status === 'APPROVED'
                ? 'text-emerald-400'
                : verif?.status === 'IN_REVIEW'
                ? 'text-sky-400'
                : verif?.status === 'PENDING'
                ? 'text-amber-300'
                : verif?.status === 'REJECTED'
                ? 'text-rose-400'
                : 'text-zinc-500';

            return (
              <div
                key={user.id}
                className={`rounded-2xl bg-[#101013] border p-4 flex flex-col gap-3 ${
                  activeRest ? 'border-rose-500/30' : 'border-white/5'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-full bg-zinc-800 border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                      {user.avatarThumb || user.avatar ? (
                        <img
                          src={user.avatarThumb || user.avatar}
                          alt={user.displayName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <User size={18} className="text-zinc-500" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-white text-sm truncate">{user.displayName}</div>
                      <div className="text-xs text-zinc-400 truncate">
                        @{user.username} · <span className={verifColor}>{verifLabel}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <button
                      type="button"
                      onClick={() => openRestrictForm(user)}
                      className="min-h-[40px] px-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white flex items-center gap-1.5 transition"
                    >
                      <Ban size={14} className={activeRest ? 'text-rose-400' : 'text-zinc-300'} />
                      <span>
                        {activeRest
                          ? (isEn ? 'Edit' : 'Изменить')
                          : (isEn ? 'Restrict' : 'Ограничить')}
                      </span>
                    </button>
                    {activeRest && (
                      <button
                        type="button"
                        disabled={busyLiftId === activeRest.id}
                        onClick={() => handleLift(activeRest.id)}
                        className="min-h-[40px] px-3.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-xs font-bold text-emerald-300 flex items-center gap-1.5 transition disabled:opacity-50"
                      >
                        {busyLiftId === activeRest.id && <Loader2 size={13} className="animate-spin" />}
                        <span>{isEn ? 'Lift restriction' : 'Снять ограничение'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {activeRest && (
                  <div className="rounded-xl bg-rose-500/10 border border-rose-500/20 px-3.5 py-2.5 text-xs text-rose-200 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-semibold text-rose-300 tabular-nums">
                      <span>
                        {isEn ? `Active (${activeRest.durationLabel})` : `Активно (${activeRest.durationLabel})`}
                      </span>
                      <span>·</span>
                      <span>
                        {isEn
                          ? `until ${formatDateTime(activeRest.restrictedUntil, true)}`
                          : `до ${formatDateTime(activeRest.restrictedUntil, false)}`}
                      </span>
                    </div>
                    <div className="text-rose-100/90 leading-relaxed">{activeRest.reason}</div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
