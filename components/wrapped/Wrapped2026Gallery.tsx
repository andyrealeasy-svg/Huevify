import React, { useState } from 'react';
import { Playlist, Wrapped2026Summary, WrappedSoundtrackSnippet } from '../../types';
import { Check, Download, ListMusic, Play, Share2, SkipForward, Volume2, VolumeX, X } from '../Icons.tsx';
import { SoundStatusEmblem } from './SoundStatusEmblem.tsx';
import { WrappedPlaylistCover } from './WrappedPlaylistCover.tsx';
import { generateWrappedShareCardBlob, WrappedCardTheme } from '../../utils/wrappedShareCard.ts';
import wrappedChromeArt from '../../src/assets/images/wrapped_y2k_chrome_1796927074456.jpg';

interface Wrapped2026GalleryProps {
  summary: Wrapped2026Summary;
  top50Playlist: Playlist | undefined;
  isSavingPlaylist: boolean;
  isEn?: boolean;
  activeSnippet: WrappedSoundtrackSnippet | null;
  snippetIndex: number;
  totalSnippets: number;
  isPlayingSnippet: boolean;
  isMuted: boolean;
  volume: number;
  onToggleMute: () => void;
  onNextSnippet: () => void;
  onSetVolume: (v: number) => void;
  onRewatchStory: () => void;
  onSaveTop50Playlist: () => Promise<void>;
  onOpenTop50Playlist: () => void;
  onExit: () => void;
}

export const Wrapped2026Gallery: React.FC<Wrapped2026GalleryProps> = ({
  summary,
  top50Playlist,
  isSavingPlaylist,
  isEn = false,
  activeSnippet,
  snippetIndex,
  totalSnippets,
  isPlayingSnippet,
  isMuted,
  volume,
  onToggleMute,
  onNextSnippet,
  onSetVolume,
  onRewatchStory,
  onSaveTop50Playlist,
  onOpenTop50Playlist,
  onExit,
}) => {
  const [cardTheme, setCardTheme] = useState<WrappedCardTheme>('acid-chrome');
  const [isExporting, setIsExporting] = useState(false);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  const isPlaylistSaved = Boolean(top50Playlist && top50Playlist.tracks.length > 0);
  const [r1, g1, b1] = summary.auraPalette.primaryRgb;
  const [r2, g2, b2] = summary.auraPalette.secondaryRgb;
  const heroBackdropCover = activeSnippet?.cover || summary.topTracks[0]?.cover || summary.topAlbums[0]?.cover;

  const handleDownload = async () => {
    setIsExporting(true);
    setExportMsg(null);
    try {
      const blob = await generateWrappedShareCardBlob(summary, cardTheme, isEn);
      if (!blob) {
        setExportMsg(isEn ? 'Could not generate card' : 'Не удалось сгенерировать карточку');
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `huevify-wrapped-2026-${summary.displayName.replace(/\s+/g, '_').toLowerCase()}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      setExportMsg(isEn ? 'PNG saved' : 'PNG сохранён');
    } finally {
      setIsExporting(false);
    }
  };

  const handleShare = async () => {
    setIsExporting(true);
    setExportMsg(null);
    try {
      const blob = await generateWrappedShareCardBlob(summary, cardTheme, isEn);
      const text = isEn
        ? `My Huevify Wrapped 2026: ${summary.totalMinutes} min., #1 artist — ${summary.topArtists[0]?.name || '—'}, #1 track — ${summary.topTracks[0]?.title || '—'}`
        : `Мой Huevify Wrapped 2026: ${summary.totalMinutes} мин., #1 артист — ${summary.topArtists[0]?.name || '—'}, #1 трек — ${summary.topTracks[0]?.title || '—'}`;
      if (blob && typeof navigator !== 'undefined' && (navigator as any).canShare) {
        const file = new File([blob], 'huevify-wrapped-2026.png', { type: 'image/png' });
        if ((navigator as any).canShare({ files: [file] })) {
          await navigator.share({ title: 'Huevify Wrapped 2026', text, files: [file] });
          setExportMsg(isEn ? 'Shared' : 'Отправлено');
          return;
        }
      }
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ title: 'Huevify Wrapped 2026', text, url: window.location.href });
        setExportMsg(isEn ? 'Link shared' : 'Ссылка отправлена');
        return;
      }
      await navigator.clipboard?.writeText(text);
      setExportMsg(isEn ? 'Recap copied' : 'Итоги скопированы');
    } catch {
      // cancelled
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="relative h-full w-full overflow-y-auto custom-scrollbar bg-[#070709] text-white">
      {/* Banner 3D Liquid Chrome + Obsidian Scrims + Diagonal Chrome Beam */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <img
          src={wrappedChromeArt}
          alt=""
          className="h-full w-full object-cover object-right opacity-[0.22]"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, #070709 0%, rgba(7,7,9,0.9) 55%, rgba(7,7,9,0.65) 100%)',
          }}
        />
        <div
          className="absolute inset-0 opacity-85"
          style={{
            background:
              'radial-gradient(circle at 82% 16%, rgba(37,99,235,0.22), transparent 46%), radial-gradient(circle at 14% 82%, rgba(217,255,0,0.12), transparent 45%)',
          }}
        />
        <div className="absolute -top-12 right-[18%] h-[140%] w-px rotate-[18deg] bg-gradient-to-b from-transparent via-white/15 to-transparent" />
        {heroBackdropCover && (
          <img
            src={heroBackdropCover}
            alt=""
            className="absolute -left-24 -bottom-24 w-96 h-96 rounded-full object-cover opacity-[0.12] blur-[90px]"
          />
        )}
      </div>

      <div className="relative z-10 max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-10 space-y-6">
        {/* Top Editorial Banner Header */}
        <header
          className="wrapped-block flex flex-col gap-4 pb-2"
          style={{ '--d': '120ms' } as React.CSSProperties}
        >
          <div className="flex items-center justify-between gap-4 border-b border-white/12 pb-2.5 text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-300">
            <div className="flex items-center gap-2">
              <span className="text-[#D9FF00] font-extrabold">01</span>
              <span className="text-zinc-500">·</span>
              <span>HUEVIFY EDITION</span>
              <span className="hidden sm:inline text-zinc-500">·</span>
              <span className="hidden sm:inline text-zinc-400">{isEn ? 'SEPTEMBER 10 — DECEMBER 14' : '10 СЕНТЯБРЯ — 14 ДЕКАБРЯ'}</span>
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="font-sans normal-case tracking-normal text-xs text-zinc-400">{isEn ? 'edition' : 'выпуск'}</span>
              <span className="font-display text-base sm:text-lg font-black text-[#D9FF00]">2026</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              {summary.avatar && (
                <div className="w-12 h-12 rounded-md p-[2px] bg-gradient-to-tr from-[#2563EB] via-white to-[#D9FF00] shrink-0 hidden sm:block">
                  <img
                    src={summary.avatar}
                    alt={summary.displayName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full rounded-[4px] object-cover"
                  />
                </div>
              )}
              <div className="min-w-0">
                <div className="mb-1.5 inline-block -skew-x-12 bg-[#2563EB] px-2.5 py-0.5 shadow-[3px_3px_0_rgba(255,255,255,0.92)]">
                  <span className="block skew-x-12 font-sans text-[10px] font-extrabold uppercase tracking-[0.16em] text-white">
                    {isEn ? 'YEAR IN REVIEW · 2026' : 'ИТОГИ ГОДА · 2026'}
                  </span>
                </div>
                <h1 className="font-display text-2xl sm:text-4xl font-black uppercase tracking-[-0.03em] bg-gradient-to-b from-white via-zinc-100 to-zinc-400 bg-clip-text text-transparent truncate">
                  {summary.displayName}
                </h1>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onRewatchStory}
                className="min-h-[44px] -rotate-1 hover:rotate-0 px-4 py-2 bg-[#D9FF00] text-[#070709] shadow-[4px_4px_0_#2563EB] font-sans text-xs font-extrabold tracking-tight transition-all flex items-center gap-2"
              >
                <Play size={14} fill="#070709" />
                {isEn ? 'Rewatch story' : 'Пересмотреть историю'}
              </button>
              <button
                type="button"
                onClick={onExit}
                aria-label={isEn ? 'Close Wrapped' : 'Закрыть Wrapped'}
                className="min-h-[44px] min-w-[44px] rounded-md bg-[#0B0C11] border border-white/15 hover:border-white flex items-center justify-center transition-all"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Sequential Gallery Soundtrack Strip (sentence case kept as requested) */}
          {activeSnippet && totalSnippets > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0B0C11]/92 border border-white/12 px-4 py-3 rounded-lg">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-sm overflow-hidden bg-zinc-900 shrink-0 transition-transform duration-500 ${
                    isPlayingSnippet && !isMuted ? 'ring-1 ring-[#D9FF00] shadow-[2px_2px_0_#2563EB]' : ''
                  }`}
                >
                  {activeSnippet.cover && (
                    <img
                      src={activeSnippet.cover}
                      alt={activeSnippet.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-[#D9FF00] tabular-nums">
                    {isEn
                      ? `Recap soundtrack · clip ${snippetIndex + 1} / ${totalSnippets}`
                      : `Саундтрек итогов · фрагмент ${snippetIndex + 1} / ${totalSnippets}`}
                  </div>
                  <div className="text-xs sm:text-sm font-bold text-white truncate max-w-[210px] sm:max-w-[380px]">
                    {activeSnippet.title} <span className="text-zinc-400 font-normal">— {activeSnippet.artist}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="hidden sm:flex items-center px-2.5 py-1.5 bg-[#070709] border border-white/10 rounded-md">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={isMuted ? 0 : volume}
                    onChange={e => onSetVolume(Number(e.target.value))}
                    aria-label={isEn ? 'Gallery soundtrack volume' : 'Громкость саундтрека галереи'}
                    className="w-16 accent-[#D9FF00] cursor-pointer"
                  />
                </div>
                <button
                  type="button"
                  onClick={onNextSnippet}
                  aria-label={isEn ? 'Next clip' : 'Следующий фрагмент'}
                  className="min-h-[38px] px-3 bg-[#070709] border border-white/12 hover:border-[#D9FF00] rounded-md text-xs font-bold flex items-center gap-1.5 transition"
                >
                  <SkipForward size={14} className="text-[#D9FF00]" />
                  <span className="hidden sm:inline">{isEn ? 'Next' : 'Дальше'}</span>
                </button>
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-label={!isPlayingSnippet ? (isEn ? 'Play soundtrack' : 'Запустить саундтрек') : isMuted ? (isEn ? 'Unmute' : 'Включить звук') : (isEn ? 'Mute' : 'Выключить звук')}
                  className="min-h-[38px] min-w-[38px] px-2.5 bg-[#070709] border border-white/12 hover:border-[#D9FF00] rounded-md flex items-center justify-center transition"
                >
                  {!isPlayingSnippet ? (
                    <Play size={15} className="text-[#D9FF00]" />
                  ) : isMuted ? (
                    <VolumeX size={16} className="text-zinc-400" />
                  ) : (
                    <Volume2 size={16} className="text-[#D9FF00]" />
                  )}
                </button>
              </div>
            </div>
          )}
        </header>

        {/* Key Hero Metrics: Hairline 4-Column Architectural Grid */}
        <section
          className="wrapped-block grid grid-cols-2 md:grid-cols-4 border border-white/12 rounded-lg bg-[#0B0C11]/92 divide-x divide-y md:divide-y-0 divide-white/10 overflow-hidden"
          style={{ '--d': '520ms' } as React.CSSProperties}
        >
          <div className="p-5">
            <div className="text-[11px] uppercase tracking-[0.14em] text-[#D9FF00] font-extrabold">{isEn ? 'Minutes in 2026' : 'Минут за 2026'}</div>
            <div className="mt-1 font-display text-3xl sm:text-4xl font-black tabular-nums">
              {summary.totalMinutes.toLocaleString(isEn ? 'en-US' : 'ru-RU')}
            </div>
            <div className="text-xs text-zinc-400 tabular-nums">{summary.totalHours} {isEn ? 'hours' : 'часов'}</div>
          </div>
          <div className="p-5">
            <div className="text-[11px] uppercase tracking-[0.14em] text-[#1ED760] font-extrabold">{isEn ? 'Plays' : 'Прослушиваний'}</div>
            <div className="mt-1 font-display text-3xl sm:text-4xl font-black tabular-nums">
              {summary.totalListens.toLocaleString(isEn ? 'en-US' : 'ru-RU')}
            </div>
            <div className="text-xs text-zinc-400 tabular-nums">{summary.uniqueTracksCount} {isEn ? 'tracks' : 'треков'}</div>
          </div>
          <div className="p-5">
            <div className="text-[11px] uppercase tracking-[0.14em] text-[#60A5FA] font-extrabold">{isEn ? 'Best streak' : 'Лучшая серия'}</div>
            <div className="mt-1 font-display text-3xl sm:text-4xl font-black tabular-nums">
              {summary.longestStreakDays} {isEn ? 'd' : 'дн.'}
            </div>
            <div className="text-xs text-zinc-400 tabular-nums">{summary.activeDaysCount} {isEn ? 'active days' : 'активных дней'}</div>
          </div>
          <div className="relative overflow-hidden p-5">
            {summary.topTracks[0]?.cover && (
              <img
                src={summary.topTracks[0].cover}
                alt=""
                referrerPolicy="no-referrer"
                className="pointer-events-none absolute -right-2 -bottom-2 w-14 h-14 rounded-sm object-cover opacity-20 rotate-6"
              />
            )}
            <div className="text-[11px] uppercase tracking-[0.14em] text-zinc-400 font-extrabold">{isEn ? 'Top genre' : 'Главный жанр'}</div>
            <div className="mt-1 font-display text-xl sm:text-2xl font-black truncate relative z-10">
              {(isEn ? summary.topGenres[0]?.labelEn : summary.topGenres[0]?.labelRu) || '—'}
            </div>
            <div className="text-xs text-zinc-400 tabular-nums relative z-10">
              {summary.topGenres[0]?.percentage || 0}% {isEn ? 'of year' : 'года'}
            </div>
          </div>
        </section>

        {/* Sound Status + Aura */}
        <section
          className="wrapped-block grid grid-cols-1 md:grid-cols-12 gap-4"
          style={{ '--d': '920ms' } as React.CSSProperties}
        >
          <div className="md:col-span-8 bg-[#0B0C11]/92 border border-white/12 rounded-lg p-6 shadow-[5px_5px_0_#2563EB] flex flex-col sm:flex-row items-start sm:items-center gap-5">
            {summary.soundStatus.qualified && summary.soundStatus.primary ? (
              <>
                <div className="p-2 rounded-md bg-[#070709] border border-[#D9FF00]/40 shrink-0">
                  <SoundStatusEmblem statusId={summary.soundStatus.primary.id} className="w-20 h-20 sm:w-24 sm:h-24" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="mb-2 inline-block -skew-x-12 bg-[#2563EB] px-2.5 py-0.5 shadow-[2px_2px_0_rgba(255,255,255,0.9)]">
                    <span className="block skew-x-12 text-[10px] font-sans font-extrabold uppercase tracking-[0.16em] text-white">
                      SOUND STATUS · {summary.soundStatus.primary.codeName}
                    </span>
                  </div>
                  <h2 className="font-display text-2xl sm:text-3xl font-black uppercase bg-gradient-to-b from-white via-zinc-100 to-zinc-400 bg-clip-text text-transparent">
                    {isEn ? summary.soundStatus.primary.titleEn : summary.soundStatus.primary.titleRu}
                  </h2>
                  <p className="mt-2 text-sm text-zinc-300">{isEn ? summary.soundStatus.primary.descriptionEn : summary.soundStatus.primary.descriptionRu}</p>
                  {summary.soundStatus.secondary && (
                    <p className="mt-2 text-xs text-zinc-400">
                      {isEn ? 'Secondary profile:' : 'Доп. профиль:'}{' '}
                      <span className="text-white font-semibold">
                        {isEn ? summary.soundStatus.secondary.titleEn : summary.soundStatus.secondary.titleRu}
                      </span>
                    </p>
                  )}
                </div>
              </>
            ) : (
              <div>
                <div className="text-xs font-bold uppercase tracking-[0.18em] text-[#D9FF00]">SOUND STATUS</div>
                <h2 className="mt-1 font-display text-xl font-black">{isEn ? 'Not enough plays yet' : 'Недостаточно прослушиваний'}</h2>
                <p className="mt-2 text-sm text-zinc-300">
                  {isEn
                    ? 'You need at least 10 plays in 2026 to unlock your exact Sound Status.'
                    : 'Нужно минимум 10 прослушиваний в 2026 году для присвоения точного статуса.'}
                </p>
              </div>
            )}
          </div>

          <div className="relative md:col-span-4 bg-[#0B0C11]/92 border border-white/12 rounded-lg p-6 flex flex-col items-center justify-center text-center">
            <svg
              aria-hidden="true"
              viewBox="0 0 80 80"
              className="pointer-events-none absolute right-3 top-3 w-6 h-6 text-[#D9FF00]"
            >
              <path fill="currentColor" d="M40 0 L45 35 L80 40 L45 45 L40 80 L35 45 L0 40 L35 35 Z" />
            </svg>
            <div
              className="w-24 h-24 rounded-full mb-3 border border-white/20"
              style={{
                background: `radial-gradient(circle at 35% 35%, rgb(${r1},${g1},${b1}) 0%, rgb(${r2},${g2},${b2}) 65%, rgba(7,7,9,0.9) 100%)`,
                boxShadow: `0 0 44px rgba(${r1},${g1},${b1},0.36)`,
              }}
            />
            <div className="text-[10px] uppercase tracking-[0.18em] text-[#D9FF00] font-bold">{isEn ? 'AURA 2026' : 'АУРА 2026'}</div>
            <div className="mt-1 font-sans text-sm font-bold text-white">{isEn ? summary.auraPalette.moodEn : summary.auraPalette.moodRu}</div>
          </div>
        </section>

        {/* Top 5 Artists, Top 5 Tracks, Top 5 Albums */}
        <section
          className="wrapped-block grid grid-cols-1 md:grid-cols-3 gap-4"
          style={{ '--d': '1320ms' } as React.CSSProperties}
        >
          <div className="bg-[#0B0C11]/92 border border-white/12 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
              <h3 className="font-display text-xs sm:text-sm font-black uppercase tracking-wider text-[#D9FF00]">
                {isEn ? 'Top 5 Artists' : 'Топ-5 артистов'}
              </h3>
              <span className="text-[10px] font-bold uppercase text-zinc-500">01—05</span>
            </div>
            <div className="divide-y divide-white/[0.06]">
              {summary.topArtists.map((a, idx) => (
                <div key={a.name} className="flex items-center gap-3 px-4 py-3">
                  <span className={`font-display text-xs font-black w-5 tabular-nums ${idx === 0 ? 'text-[#D9FF00]' : 'text-zinc-500'}`}>
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <div className="w-9 h-9 rounded-sm overflow-hidden bg-zinc-900 border border-white/10 shrink-0">
                    {a.avatar && <img src={a.avatar} alt={a.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold truncate">{a.name}</div>
                    <div className="text-xs text-zinc-400 tabular-nums">{a.listens} {isEn ? 'plays' : 'просл.'} · {a.sharePercent}%</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-[#0B0C11]/92 border border-white/12 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
              <h3 className="font-display text-xs sm:text-sm font-black uppercase tracking-wider text-[#1ED760]">
                {isEn ? 'Top 5 Tracks' : 'Топ-5 треков'}
              </h3>
              <span className="text-[10px] font-bold uppercase text-zinc-500">01—05</span>
            </div>
            <div className="divide-y divide-white/[0.06]">
              {summary.topTracks.slice(0, 5).map((t, idx) => (
                <div key={t.trackId} className="flex items-center gap-3 px-4 py-3">
                  <span className={`font-display text-xs font-black w-5 tabular-nums ${idx === 0 ? 'text-[#1ED760]' : 'text-zinc-500'}`}>
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <div className="w-9 h-9 rounded-sm overflow-hidden bg-zinc-900 border border-white/10 shrink-0">
                    {t.cover && <img src={t.cover} alt={t.title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold truncate">{t.title}</div>
                    <div className="text-xs text-zinc-400 truncate tabular-nums">{t.artist} · {t.listens}×</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-[#0B0C11]/92 border border-white/12 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
              <h3 className="font-display text-xs sm:text-sm font-black uppercase tracking-wider text-[#60A5FA]">
                {isEn ? 'Top 5 Releases' : 'Топ-5 релизов'}
              </h3>
              <span className="text-[10px] font-bold uppercase text-zinc-500">01—05</span>
            </div>
            <div className="divide-y divide-white/[0.06]">
              {summary.topAlbums.map((alb, idx) => (
                <div key={alb.albumId} className="flex items-center gap-3 px-4 py-3">
                  <span className={`font-display text-xs font-black w-5 tabular-nums ${idx === 0 ? 'text-[#60A5FA]' : 'text-zinc-500'}`}>
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <div className="w-9 h-9 rounded-sm overflow-hidden bg-zinc-900 border border-white/10 shrink-0">
                    {alb.cover && <img src={alb.cover} alt={alb.title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold truncate">{alb.title}</div>
                    <div className="text-xs text-zinc-400 truncate tabular-nums">{alb.artist} · {alb.listens}×</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Top 50 Playlist & Shareable Card Export */}
        <section
          className="wrapped-block grid grid-cols-1 md:grid-cols-2 gap-4 pb-8"
          style={{ '--d': '1720ms' } as React.CSSProperties}
        >
          <div className="bg-[#0B0C11]/92 border border-white/12 rounded-lg p-6 flex flex-col justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-20 h-20 rounded-md overflow-hidden shrink-0 border border-white/20">
                <WrappedPlaylistCover
                  size="sm"
                  topCoverUrl={summary.topTracks[0]?.cover}
                  trackCount={summary.topTracks.length || 50}
                  className="w-full h-full"
                />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold uppercase tracking-[0.18em] text-[#1ED760]">{isEn ? 'PERSONAL PLAYLIST' : 'ПЕРСОНАЛЬНЫЙ ПЛЕЙЛИСТ'}</div>
                <h3 className="mt-1 font-display text-lg sm:text-xl font-black uppercase truncate">
                  YOUR YEAR IN {summary.topTracks.length || 50} TRACKS
                </h3>
                <p className="mt-1 text-xs sm:text-sm text-zinc-300">
                  {isEn
                    ? `${summary.top50SharePercent}% of your plays from Sep 10 to Dec 14.`
                    : `${summary.top50SharePercent}% ваших прослушиваний с 10 сен по 14 дек.`}
                </p>
              </div>
            </div>
            {summary.topTracks.length > 0 && (
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={isSavingPlaylist}
                  onClick={() => onSaveTop50Playlist()}
                  className="min-h-[44px] -rotate-1 hover:rotate-0 px-4 py-2 bg-[#D9FF00] text-[#070709] shadow-[4px_4px_0_#2563EB] font-sans text-xs font-black uppercase flex items-center gap-2 transition-all disabled:opacity-60"
                >
                  {isPlaylistSaved ? <Check size={15} /> : <ListMusic size={15} />}
                  {isPlaylistSaved
                    ? (isEn ? 'Update in library' : 'Обновить в медиатеке')
                    : (isEn ? 'Save to library' : 'Сохранить в медиатеку')}
                </button>
                {isPlaylistSaved && (
                  <button
                    type="button"
                    onClick={onOpenTop50Playlist}
                    className="min-h-[44px] px-4 py-2 rounded-md bg-[#070709] border border-white/15 hover:border-[#1ED760] text-xs font-bold transition-all"
                  >
                    {isEn ? 'Open in app' : 'Открыть в приложении'}
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="bg-[#0B0C11]/92 border border-white/12 rounded-lg p-6 flex flex-col justify-between gap-4">
            <div>
              <div className="text-xs font-bold uppercase tracking-[0.18em] text-[#D9FF00]">{isEn ? 'EXPORT CARD (9:16)' : 'ЭКСПОРТ КАРТОЧКИ (9:16)'}</div>
              <h3 className="mt-1 font-display text-xl font-black uppercase">{isEn ? 'Share your recap' : 'Поделиться итогами'}</h3>
              <div className="mt-3 flex flex-wrap gap-2">
                {(['acid-chrome', 'cobalt-night', 'neon-emerald'] as const).map(th => (
                  <button
                    key={th}
                    type="button"
                    onClick={() => setCardTheme(th)}
                    className={`px-3.5 py-1.5 rounded-md text-xs font-bold border transition-all ${
                      cardTheme === th
                        ? 'bg-white text-[#070709] border-white shadow-[3px_3px_0_#2563EB]'
                        : 'bg-[#070709] text-zinc-300 border-white/15 hover:border-white/40'
                    }`}
                  >
                    {th === 'acid-chrome' ? 'Acid Chrome' : th === 'cobalt-night' ? 'Cobalt Night' : 'Neon Emerald'}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={isExporting}
                onClick={handleDownload}
                className="min-h-[44px] px-4 py-2 rounded-md bg-white text-[#070709] font-extrabold text-xs flex items-center gap-2 hover:bg-[#D9FF00] transition-all disabled:opacity-60"
              >
                <Download size={15} />
                {isEn ? 'Download PNG' : 'Скачать PNG'}
              </button>
              <button
                type="button"
                disabled={isExporting}
                onClick={handleShare}
                className="min-h-[44px] px-4 py-2 rounded-md bg-[#070709] border border-white/15 hover:border-[#D9FF00] text-xs font-bold flex items-center gap-2 transition-all disabled:opacity-60"
              >
                <Share2 size={15} />
                {isEn ? 'Share' : 'Поделиться'}
              </button>
              {exportMsg && <span className="text-xs font-semibold text-[#1ED760]">{exportMsg}</span>}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
