import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../context/StoreContext.tsx';
import { Play, X, Sparkles } from './Icons.tsx';
import { SmartImage } from './SmartImage.tsx';

interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  isNewYearReached: boolean;
}

const getCountdownTo2027 = (): CountdownParts => {
  const now = new Date();
  // Strictly uses the user's local timezone (Jan 1, 2027 00:00:00 local)
  const target = new Date(2027, 0, 1, 0, 0, 0, 0);
  const diff = target.getTime() - now.getTime();
  if (diff <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, isNewYearReached: true };
  }
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return { days, hours, minutes, seconds, isNewYearReached: false };
};

const pad2 = (n: number) => String(n).padStart(2, '0');

const CONFETTI_PIECES = [
  { color: '#1ed760', x1: -105, y1: -90, x2: -130, y2: 140, del: 0, w: 8, h: 12 },
  { color: '#ffffff', x1: -70, y1: -115, x2: -88, y2: 155, del: 40, w: 7, h: 10 },
  { color: '#e11d48', x1: -32, y1: -130, x2: -40, y2: 145, del: 20, w: 8, h: 8 },
  { color: '#facc15', x1: 12, y1: -135, x2: 18, y2: 150, del: 60, w: 7, h: 12 },
  { color: '#1ed760', x1: 52, y1: -120, x2: 72, y2: 145, del: 30, w: 8, h: 9 },
  { color: '#fb7185', x1: 88, y1: -105, x2: 118, y2: 135, del: 80, w: 7, h: 11 },
  { color: '#e2f1ff', x1: 116, y1: -78, x2: 140, y2: 130, del: 50, w: 6, h: 6 },
  { color: '#facc15', x1: -90, y1: -68, x2: -112, y2: 125, del: 110, w: 6, h: 10 },
  { color: '#ffffff', x1: -48, y1: -100, x2: -58, y2: 160, del: 90, w: 7, h: 8 },
  { color: '#1ed760', x1: 30, y1: -110, x2: 40, y2: 155, del: 100, w: 7, h: 10 },
];

/**
 * Handcrafted multi-layer SVG Gift Box styled to harmonize with Huevify's signature matte dark + #1ed760 palette
 * with subtle festive crimson/gold satin details.
 */
const DetailedGiftBoxArt: React.FC<{
  isUnlocked: boolean;
  isOpened: boolean;
  peekCover?: string;
  size?: 'tile' | 'modal';
}> = ({ isUnlocked, isOpened, peekCover, size = 'tile' }) => {
  const uniqueId = size === 'modal' ? 'hueGiftModal' : 'hueGiftTile';
  const showOpenLid = isOpened && isUnlocked;

  return (
    <svg
      viewBox="0 0 120 124"
      className={size === 'modal' ? 'w-28 h-28 overflow-visible' : 'w-[72px] h-[74px] sm:w-[80px] sm:h-[82px] overflow-visible'}
      aria-hidden="true"
    >
      <defs>
        {/* Matte obsidian-charcoal gift wrapping */}
        <linearGradient id={`${uniqueId}-body`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#262629" />
          <stop offset="50%" stopColor="#17171a" />
          <stop offset="100%" stopColor="#0d0d0f" />
        </linearGradient>
        <linearGradient id={`${uniqueId}-lid`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#323236" />
          <stop offset="52%" stopColor="#1e1e22" />
          <stop offset="100%" stopColor="#101012" />
        </linearGradient>

        {/* Festive crimson-ruby satin ribbon */}
        <linearGradient id={`${uniqueId}-rib-v`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#7f1d1d" />
          <stop offset="28%" stopColor="#ef4444" />
          <stop offset="52%" stopColor="#fca5a5" />
          <stop offset="78%" stopColor="#dc2626" />
          <stop offset="100%" stopColor="#7f1d1d" />
        </linearGradient>
        <linearGradient id={`${uniqueId}-rib-h`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fca5a5" />
          <stop offset="35%" stopColor="#ef4444" />
          <stop offset="78%" stopColor="#b91c1c" />
          <stop offset="100%" stopColor="#7f1d1d" />
        </linearGradient>
        <linearGradient id={`${uniqueId}-rib-l`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0%" stopColor="#7f1d1d" />
          <stop offset="40%" stopColor="#ef4444" />
          <stop offset="74%" stopColor="#fecaca" />
          <stop offset="100%" stopColor="#b91c1c" />
        </linearGradient>
        <linearGradient id={`${uniqueId}-rib-r`} x1="1" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor="#7f1d1d" />
          <stop offset="40%" stopColor="#dc2626" />
          <stop offset="74%" stopColor="#fecaca" />
          <stop offset="100%" stopColor="#991b1b" />
        </linearGradient>
        <linearGradient id={`${uniqueId}-rib-inner`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#450a0a" />
          <stop offset="100%" stopColor="#991b1b" />
        </linearGradient>

        {/* Signature Huevify green light beam when opened */}
        <radialGradient id={`${uniqueId}-open-glow`} cx="50%" cy="100%" r="75%">
          <stop offset="0%" stopColor="#1ed760" stopOpacity="0.65" />
          <stop offset="55%" stopColor="#1ed760" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#1ed760" stopOpacity="0" />
        </radialGradient>

        <pattern id={`${uniqueId}-stripes`} width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(32)">
          <rect x="0" y="0" width="2" height="14" fill="#ffffff" fillOpacity="0.045" />
        </pattern>

        <clipPath id={`${uniqueId}-body-clip`}>
          <rect x="20" y="54" width="80" height="58" rx="7" />
        </clipPath>
        <clipPath id={`${uniqueId}-lid-clip`}>
          <rect x="13" y="38" width="94" height="21" rx="5" />
        </clipPath>
        <clipPath id={`${uniqueId}-peek-clip`}>
          <rect x="38" y="25" width="44" height="44" rx="5" />
        </clipPath>
      </defs>

      {/* Clean contact shadow */}
      <ellipse cx="60" cy="114" rx="42" ry="6" fill="rgba(0,0,0,0.58)" />

      {/* Reveal glow + peeking album cover when opened */}
      {showOpenLid && (
        <g>
          <polygon points="24,54 96,54 112,8 8,8" fill={`url(#${uniqueId}-open-glow)`} />
          {peekCover && (
            <g transform="rotate(-7 60 46)">
              <rect x="36" y="23" width="48" height="48" rx="6" fill="#121212" stroke="#1ed760" strokeWidth="1.5" />
              <image
                href={peekCover}
                x="38"
                y="25"
                width="44"
                height="44"
                preserveAspectRatio="xMidYMid slice"
                clipPath={`url(#${uniqueId}-peek-clip)`}
              />
            </g>
          )}
        </g>
      )}

      {/* === BOX BODY === */}
      <g>
        <rect x="20" y="54" width="80" height="58" rx="7" fill={`url(#${uniqueId}-body)`} />
        <rect x="20" y="54" width="80" height="58" rx="7" fill={`url(#${uniqueId}-stripes)`} clipPath={`url(#${uniqueId}-body-clip)`} />
        <rect x="86" y="54" width="14" height="58" fill="rgba(0,0,0,0.34)" clipPath={`url(#${uniqueId}-body-clip)`} />
        <rect x="22.5" y="56" width="2" height="54" rx="1" fill="rgba(255,255,255,0.12)" />

        {/* Vertical crimson satin ribbon */}
        <rect x="52" y="54" width="16" height="58" fill={`url(#${uniqueId}-rib-v)`} />
        <line x1="54.2" y1="54" x2="54.2" y2="112" stroke="rgba(255,255,255,0.28)" strokeWidth="0.6" strokeDasharray="2 2" />
        <line x1="65.8" y1="54" x2="65.8" y2="112" stroke="rgba(127,29,29,0.55)" strokeWidth="0.6" strokeDasharray="2 2" />

        {/* Horizontal satin ribbon */}
        <rect x="20" y="79" width="80" height="9.5" fill={`url(#${uniqueId}-rib-h)`} />
        {/* Tiny metallic clasp at center cross */}
        <polygon points="60,76 68,83.5 60,91 52,83.5" fill="#1ed760" stroke="#0d0d0f" strokeWidth="1" />
        <polygon points="60,79 64.5,83.5 60,88 55.5,83.5" fill="#d9ffe7" opacity="0.9" />

        {/* Lid cast shadow */}
        {!showOpenLid && (
          <rect x="20" y="54" width="80" height="8" fill="rgba(0,0,0,0.5)" clipPath={`url(#${uniqueId}-body-clip)`} />
        )}

        {/* Crisp mini tag with 27 */}
        <g transform="rotate(14 73 72)">
          <line x1="66" y1="62" x2="73" y2="69" stroke="#e4e4e7" strokeWidth="0.9" />
          <path d="M70 69 L82 69 L85 73 L85 83 C85 84.5 84 85.5 82.5 85.5 L70 85.5 C68.5 85.5 67.5 84.5 67.5 83 L67.5 71.5 C67.5 70 68.5 69 70 69 Z" fill="#f4f4f5" stroke="#3f3f46" strokeWidth="0.8" />
          <circle cx="72" cy="73.2" r="1.2" fill="#18181b" />
          <text x="76.5" y="81" textAnchor="middle" fill="#111111" fontSize="6.5" fontWeight="900" fontFamily="sans-serif">
            27
          </text>
        </g>

        <rect x="20.5" y="54.5" width="79" height="57" rx="6.5" fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="1" />
      </g>

      {/* === BOX LID + SCULPTED 4-LOOP BOW === */}
      <g className={`transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${showOpenLid ? 'gift-lid-open' : ''}`}>
        {/* Back lower loops */}
        <path d="M58 39 C44 26 24 19 21 31 C19 39 36 42 56 41 Z" fill={`url(#${uniqueId}-rib-inner)`} />
        <path d="M62 39 C76 26 96 19 99 31 C101 39 84 42 64 41 Z" fill={`url(#${uniqueId}-rib-inner)`} />

        {/* Primary sculpted crimson loops */}
        <path d="M57 38 C46 12 20 8 18 25 C17 36 37 39 56 39 Z" fill={`url(#${uniqueId}-rib-l)`} stroke="#7f1d1d" strokeWidth="0.8" />
        <path d="M51 31 C42 17 26 15 24 24" fill="none" stroke="#fff1f2" strokeWidth="1.9" strokeLinecap="round" opacity="0.82" />

        <path d="M63 38 C74 12 100 8 102 25 C103 36 83 39 64 39 Z" fill={`url(#${uniqueId}-rib-r)`} stroke="#7f1d1d" strokeWidth="0.8" />
        <path d="M69 31 C78 17 94 15 96 24" fill="none" stroke="#fff1f2" strokeWidth="1.9" strokeLinecap="round" opacity="0.82" />

        {/* Curled ribbon tails */}
        <path d="M54 39 C45 45 36 53 26 57 L33 59 C41 55 49 47 57 42 Z" fill={`url(#${uniqueId}-rib-h)`} />
        <path d="M66 39 C75 45 84 53 94 57 L87 59 C79 55 71 47 63 42 Z" fill={`url(#${uniqueId}-rib-h)`} />

        {/* Lid bevel */}
        <rect x="13" y="38" width="94" height="21" rx="5" fill={`url(#${uniqueId}-lid)`} />
        <rect x="13" y="38" width="94" height="21" rx="5" fill={`url(#${uniqueId}-stripes)`} clipPath={`url(#${uniqueId}-lid-clip)`} />
        <rect x="15" y="39" width="90" height="2.8" rx="1.4" fill="rgba(255,255,255,0.22)" />
        <rect x="13" y="54" width="94" height="5" fill="rgba(0,0,0,0.45)" clipPath={`url(#${uniqueId}-lid-clip)`} />

        {/* Vertical lid ribbon */}
        <rect x="51" y="38" width="18" height="21" fill={`url(#${uniqueId}-rib-v)`} />
        <rect x="13.5" y="38.5" width="93" height="20" rx="4.5" fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="1" />

        {/* Center knot */}
        <rect x="52" y="29" width="16" height="12" rx="5" fill={`url(#${uniqueId}-rib-v)`} stroke="#7f1d1d" strokeWidth="0.9" />
        <ellipse cx="58" cy="33" rx="3.2" ry="1.6" fill="#fff1f2" opacity="0.72" />
      </g>

      {/* Small crisp winter pine sprig tucked onto corner of lid */}
      <g opacity="0.95">
        <path d="M24 39 L14 33 M27 38 L21 31" stroke="#1ed760" strokeWidth="2" strokeLinecap="round" />
        <circle cx="26" cy="37.5" r="2" fill="#ef4444" />
        <circle cx="29.5" cy="38.5" r="1.7" fill="#fca5a5" />
      </g>
    </svg>
  );
};

export const NewYearCountdownBanner: React.FC = () => {
  const { firstTrack2027, markFirstTrack2027Opened, tracks, playTrack, getTrackCover, appSettings } = useStore();
  const isEn = appSettings?.language === 'English';

  const [countdown, setCountdown] = useState<CountdownParts>(getCountdownTo2027);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);

  const userTimezone = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch {
      return '';
    }
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      setCountdown(getCountdownTo2027());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const isUnlocked = Boolean(firstTrack2027);
  const isOpened = Boolean(firstTrack2027?.opened);

  const handleOpenGift = () => {
    if (isUnlocked && !isOpened) {
      markFirstTrack2027Opened();
      setShowConfetti(true);
      window.setTimeout(() => setShowConfetti(false), 1650);
    }
    setIsModalOpen(true);
  };

  const handlePlayFirstTrack = () => {
    if (firstTrack2027) {
      const target = tracks.find(tr => tr.id === firstTrack2027.trackId);
      if (target && !target.isUnreleased && target.url) {
        playTrack(target);
        setIsModalOpen(false);
        return;
      }
    }
    const playable = tracks.filter(tr => !tr.isUnreleased && Boolean(tr.url));
    if (playable.length > 0) {
      playTrack(playable[0], playable);
      setIsModalOpen(false);
    }
  };

  const formattedPlayedAt = useMemo(() => {
    if (!firstTrack2027?.playedAt) return '';
    try {
      return new Intl.DateTimeFormat(isEn ? 'en-US' : 'ru-RU', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(firstTrack2027.playedAt));
    } catch {
      return '';
    }
  }, [firstTrack2027?.playedAt, isEn]);

  const resolvedCover = useMemo(() => {
    if (!firstTrack2027) return '';
    const liveTrack = tracks.find(tr => tr.id === firstTrack2027.trackId);
    if (liveTrack) return getTrackCover(liveTrack) || firstTrack2027.cover;
    return firstTrack2027.cover;
  }, [firstTrack2027, tracks, getTrackCover]);

  const units = [
    { value: countdown.days, label: isEn ? 'days' : 'дн' },
    { value: pad2(countdown.hours), label: isEn ? 'hrs' : 'ч' },
    { value: pad2(countdown.minutes), label: isEn ? 'min' : 'мин' },
    { value: pad2(countdown.seconds), label: isEn ? 'sec' : 'сек' },
  ];

  return (
    <>
      <section
        aria-label={isEn ? 'Countdown to 2027 and New Year gift' : 'Отсчёт до 2027 года и новогодний подарок'}
        className="flex flex-col sm:flex-row items-stretch gap-3 w-full"
      >
        {/* LEFT: Compact Countdown Banner in signature Huevify style */}
        <div
          className="relative flex-1 min-w-0 overflow-hidden rounded-2xl bg-surface border border-white/10 flex flex-col justify-between px-5 py-4 min-h-[112px] sm:min-h-[118px]"
          style={{
            background:
              'radial-gradient(circle at 92% 15%, rgba(30,215,96,0.14) 0%, transparent 45%), #181818',
          }}
        >
          {/* Detailed layered spruce corner bough with pinecone, holly berries, frost & mini gold bauble */}
          <svg
            aria-hidden="true"
            viewBox="0 0 180 74"
            className="pointer-events-none absolute top-0 right-0 w-36 sm:w-44 h-[58px] sm:h-[68px]"
          >
            <defs>
              <linearGradient id="nyb-bauble" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#fef08a" />
                <stop offset="38%" stopColor="#eab308" />
                <stop offset="100%" stopColor="#854d0e" />
              </linearGradient>
              <linearGradient id="nyb-red-berry" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#fb7185" />
                <stop offset="45%" stopColor="#e11d48" />
                <stop offset="100%" stopColor="#881337" />
              </linearGradient>
            </defs>

            {/* Fine gold thread & hanging mini bauble ornament */}
            <g>
              <line x1="88" y1="16" x2="88" y2="33" stroke="#eab308" strokeWidth="0.9" strokeOpacity="0.85" />
              <rect x="85.8" y="31.5" width="4.4" height="3" rx="0.8" fill="#ca8a04" />
              <circle cx="88" cy="40.5" r="6.2" fill="url(#nyb-bauble)" stroke="#713f12" strokeWidth="0.6" />
              <ellipse cx="86" cy="38.2" rx="1.8" ry="1.1" transform="rotate(-25 86 38.2)" fill="#fef9c3" opacity="0.9" />
            </g>

            {/* Back dark spruce needle sprays */}
            <g stroke="#064e3b" strokeWidth="2.4" strokeLinecap="round">
              <path d="M174 3 L156 26 M168 5 L146 28 M160 8 L138 30 M152 10 L128 32 M144 12 L118 30" />
              <path d="M136 13 L112 31 M128 14 L102 30 M118 14 L92 28 M108 13 L82 26 M98 11 L74 22" />
              <path d="M88 9 L66 19 M78 7 L56 15 M68 5 L48 11 M162 2 L140 0 M142 9 L120 1" />
              <path d="M124 12 L106 1 M104 11 L88 0 M84 8 L70 -2 M172 10 L164 38 M178 16 L172 44" />
            </g>

            {/* Mid evergreen needle sprays */}
            <g stroke="#15803d" strokeWidth="1.9" strokeLinecap="round">
              <path d="M172 4 L158 22 M164 7 L148 25 M156 9 L138 26 M146 11 L126 27 M136 13 L114 26" />
              <path d="M126 14 L104 25 M114 14 L92 23 M102 12 L80 20 M90 10 L68 17 M78 7 L58 12" />
              <path d="M150 6 L132 -1 M130 11 L114 1 M110 12 L96 1 M92 9 L78 0 M174 12 L168 33" />
              <path d="M176 20 L162 39 M170 8 L152 2" />
            </g>

            {/* Bright fresh pine tip highlights */}
            <g stroke="#22c55e" strokeWidth="1.15" strokeLinecap="round" opacity="0.82">
              <path d="M166 7 L154 19 M152 10 L138 22 M138 13 L122 23 M122 14 L105 22 M106 13 L89 19" />
              <path d="M90 10 L74 15 M76 7 L60 11 M136 11 L124 2 M116 12 L104 2 M174 15 L169 29" />
            </g>

            {/* Woody main branch & natural side twigs */}
            <path d="M182 0 Q146 17 110 14 T52 4" fill="none" stroke="#5c3317" strokeWidth="2.8" strokeLinecap="round" />
            <path d="M148 11 Q166 19 178 36" fill="none" stroke="#5c3317" strokeWidth="2.1" strokeLinecap="round" />
            <path d="M118 14 Q96 14 78 6" fill="none" stroke="#6d3d1b" strokeWidth="1.8" strokeLinecap="round" />

            {/* Soft snow dusting resting on upper needles */}
            <path d="M158 5 C150 1 140 2 134 7 C141 9 152 8 158 5 Z" fill="#eef6ff" opacity="0.92" />
            <path d="M126 9 C118 5 106 6 101 10 C109 12 119 11 126 9 Z" fill="#ffffff" opacity="0.88" />
            <path d="M84 5 C77 2 69 2 64 5 C70 7 79 7 84 5 Z" fill="#e2eefb" opacity="0.85" />

            {/* Layered miniature pinecone nestled near the corner */}
            <g transform="translate(148, 18) rotate(32)">
              <ellipse cx="0" cy="0" rx="6.2" ry="8.5" fill="#451a03" />
              <path d="M-4.5,-5 C-1.5,-2.5 1.5,-2.5 4.5,-5 C3,-1.5 -3,-1.5 -4.5,-5 Z" fill="#92400e" />
              <path d="M-5.5,-1 C-1.8,1.8 1.8,1.8 5.5,-1 C3.8,3 -3.8,3 -5.5,-1 Z" fill="#b45309" />
              <path d="M-4.8,3.2 C-1.6,5.6 1.6,5.6 4.8,3.2 C3,7 -3,7 -4.8,3.2 Z" fill="#92400e" />
              <path d="M-3,-6 C0,-4.5 3,-6 0,-8 Z" fill="#d97706" opacity="0.7" />
            </g>

            {/* Glossy holly berry cluster with small holly leaves */}
            <g>
              <path d="M122 15 C115 19 109 18 106 14 C112 12 117 12 122 15 Z" fill="#166534" stroke="#052e16" strokeWidth="0.6" />
              <path d="M125 14 C129 19 135 20 139 17 C134 13 129 12 125 14 Z" fill="#15803d" stroke="#052e16" strokeWidth="0.6" />
              <circle cx="122" cy="14" r="3.4" fill="url(#nyb-red-berry)" stroke="#881337" strokeWidth="0.5" />
              <circle cx="127.6" cy="15.8" r="3.1" fill="url(#nyb-red-berry)" stroke="#881337" strokeWidth="0.5" />
              <circle cx="124.2" cy="10.2" r="2.8" fill="url(#nyb-red-berry)" stroke="#881337" strokeWidth="0.5" />
              <circle cx="121" cy="12.9" r="1" fill="#ffe4e6" />
              <circle cx="126.6" cy="14.7" r="0.9" fill="#ffe4e6" />
              <circle cx="123.3" cy="9.2" r="0.8" fill="#ffe4e6" />
            </g>
          </svg>

          {/* Header line: clean unboxed Huevify metadata */}
          <div className="relative z-10 flex items-center gap-2 text-xs text-secondary">
            <span className="font-semibold text-white">
              {countdown.isNewYearReached
                ? isEn
                  ? 'Happy New Year 2027'
                  : 'С Новым 2027 годом'
                : isEn
                  ? 'Countdown to 2027'
                  : 'До Нового 2027 года'}
            </span>
            {userTimezone && (
              <>
                <span aria-hidden="true" className="text-white/25">·</span>
                <span className="hidden md:inline truncate text-secondary/80">{userTimezone}</span>
              </>
            )}
          </div>

          {/* Main Countdown */}
          <div className="relative z-10 mt-2.5 flex items-end justify-between gap-4">
            {countdown.isNewYearReached ? (
              <div>
                <h3 className="font-sans font-black text-xl sm:text-2xl tracking-tight text-white">
                  {isEn ? 'Welcome to ' : 'С наступившим '}
                  <span className="text-primary">2027</span>
                </h3>
                <p className="text-xs text-secondary mt-0.5">
                  {isUnlocked
                    ? isEn
                      ? 'Your first track of 2027 is ready inside the gift.'
                      : 'Твой первый трек 2027 года уже ждёт в подарке.'
                    : isEn
                      ? 'Play any track to unlock your New Year gift.'
                      : 'Включи любой трек, чтобы открыть подарок.'}
                </p>
              </div>
            ) : (
              <div className="flex items-center gap-2.5 sm:gap-4">
                {units.map((unit, idx) => (
                  <React.Fragment key={unit.label}>
                    <div className="flex items-baseline gap-1">
                      <span className="font-sans font-black tabular-nums text-2xl sm:text-[32px] leading-none text-white tracking-tight">
                        {unit.value}
                      </span>
                      <span className="text-[11px] font-medium text-secondary">
                        {unit.label}
                      </span>
                    </div>
                    {idx < units.length - 1 && (
                      <span aria-hidden="true" className="font-sans text-base sm:text-xl font-bold text-primary/70">
                        :
                      </span>
                    )}
                  </React.Fragment>
                ))}
              </div>
            )}

            {!countdown.isNewYearReached && (
              <span className="hidden lg:inline-block font-sans font-black text-2xl leading-none text-primary/90 tracking-tight shrink-0">
                2027
              </span>
            )}
          </div>
        </div>

        {/* RIGHT: Signature Huevify Tile with Handcrafted Shaking Gift Box */}
        <button
          type="button"
          onClick={handleOpenGift}
          aria-label={
            isUnlocked
              ? isEn
                ? 'Open your first track of 2027 gift'
                : 'Открыть подарок с первым треком 2027 года'
              : isEn
                ? 'New Year 2027 gift (locked until first track of 2027)'
                : 'Новогодний подарок (откроется после первого трека 2027 года)'
          }
          className={`group relative sm:w-[152px] md:w-[164px] shrink-0 overflow-hidden rounded-2xl bg-surface border transition-colors duration-200 cursor-pointer flex flex-row sm:flex-col items-center justify-start sm:justify-center gap-3 sm:gap-1.5 px-4 py-2.5 sm:px-3 sm:py-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] ${
            isUnlocked
              ? 'border-primary/50 hover:border-primary'
              : 'border-white/10 hover:border-white/25'
          }`}
        >
          {/* Shaking gift box */}
          <div className={`relative z-10 shrink-0 ${!isOpened ? 'gift-shake-2s' : 'transition-transform duration-200 group-hover:-translate-y-0.5'}`}>
            <DetailedGiftBoxArt
              isUnlocked={isUnlocked}
              isOpened={isOpened}
              peekCover={resolvedCover}
              size="tile"
            />
          </div>

          <div className="relative z-10 flex flex-1 sm:flex-initial flex-col items-center text-center min-w-0 sm:-mt-1">
            <span className={`text-xs font-bold leading-tight whitespace-nowrap ${isUnlocked ? 'text-primary' : 'text-white'}`}>
              {isUnlocked
                ? isOpened
                  ? isEn ? 'First track ’27' : 'Первый трек ’27'
                  : isEn ? 'Open gift' : 'Открыть подарок'
                : isEn ? 'Gift for 2027' : 'Подарок к 2027'}
            </span>
            <span className="text-[10px] text-secondary leading-tight mt-0.5 sm:whitespace-nowrap">
              {isUnlocked
                ? isOpened
                  ? isEn ? 'Tap to view' : 'Нажми для просмотра'
                  : isEn ? 'Unlocked!' : 'Уже можно открыть'
                : isEn ? 'First track of year' : 'Первый трек года'}
            </span>
          </div>
        </button>
      </section>

      {/* Gift Reveal / Locked Modal in Huevify signature style */}
      {isModalOpen && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[9998] bg-black/75 flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            onClick={e => e.stopPropagation()}
            className="relative w-full max-w-md overflow-hidden rounded-2xl bg-surface border border-white/10 p-6 sm:p-7 text-center shadow-[0_24px_64px_rgba(0,0,0,0.85)] animate-zoom-in"
          >
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              aria-label={isEn ? 'Close' : 'Закрыть'}
              className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition z-20 cursor-pointer"
            >
              <X size={16} />
            </button>

            {showConfetti && (
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden z-10">
                {CONFETTI_PIECES.map((p, idx) => (
                  <span
                    key={idx}
                    className="gift-confetti-piece absolute left-1/2 top-24 rounded-sm"
                    style={
                      {
                        width: `${p.w}px`,
                        height: `${p.h}px`,
                        backgroundColor: p.color,
                        '--cx1': `${p.x1}px`,
                        '--cy1': `${p.y1}px`,
                        '--cx2': `${p.x2}px`,
                        '--cy2': `${p.y2}px`,
                        '--cdel': `${p.del}ms`,
                      } as React.CSSProperties
                    }
                  />
                ))}
              </div>
            )}

            {isUnlocked && firstTrack2027 ? (
              <div className="relative z-10 flex flex-col items-center">
                <div className="mb-3">
                  <DetailedGiftBoxArt
                    isUnlocked={true}
                    isOpened={true}
                    peekCover={resolvedCover}
                    size="modal"
                  />
                </div>

                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary mb-2">
                  <Sparkles size={14} />
                  <span>{isEn ? 'First track of 2027' : 'Ваш первый трек 2027 года'}</span>
                </div>

                <div className="mt-1 w-full rounded-xl bg-surface-highlight/70 border border-white/10 p-3 flex items-center gap-3 text-left">
                  <div className="w-14 h-14 rounded-lg overflow-hidden bg-zinc-900 shrink-0">
                    {resolvedCover ? (
                      <SmartImage src={resolvedCover} alt={firstTrack2027.title} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full bg-surface-highlight" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h4 className="font-bold text-base text-white truncate">{firstTrack2027.title}</h4>
                    <p className="text-xs text-secondary truncate mt-0.5">{firstTrack2027.artist}</p>
                    {formattedPlayedAt && (
                      <p className="text-[11px] text-primary mt-1 truncate">{formattedPlayedAt}</p>
                    )}
                  </div>
                </div>

                <div className="mt-5 flex items-center gap-2.5 w-full">
                  <button
                    type="button"
                    onClick={handlePlayFirstTrack}
                    className="flex-1 py-2.5 px-4 rounded-full bg-primary hover:brightness-110 text-black font-bold text-sm flex items-center justify-center gap-2 transition active:scale-[0.98] cursor-pointer"
                  >
                    <Play size={16} fill="currentColor" />
                    <span>{isEn ? 'Play' : 'Слушать'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="py-2.5 px-5 rounded-full bg-white/10 hover:bg-white/15 text-white font-semibold text-sm transition cursor-pointer"
                  >
                    {isEn ? 'Close' : 'Закрыть'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="relative z-10 flex flex-col items-center">
                <div className="mb-3 gift-shake-2s">
                  <DetailedGiftBoxArt isUnlocked={false} isOpened={false} size="modal" />
                </div>

                <h3 className="font-sans font-bold text-xl text-white tracking-tight">
                  {countdown.isNewYearReached
                    ? isEn ? 'Ready for your first track' : 'Ждёт первый трек'
                    : isEn ? 'Opens in 2027' : 'Откроется в 2027 году'}
                </h3>

                <p className="text-xs sm:text-sm text-secondary mt-2 leading-relaxed max-w-xs">
                  {countdown.isNewYearReached
                    ? isEn
                      ? 'Play any track now and it will be saved here as your first track of 2027.'
                      : 'Включите любой трек прямо сейчас — он сохранится здесь как ваш первый трек 2027 года.'
                    : isEn
                      ? 'Right after midnight in your timezone, play any track to unwrap it inside this gift.'
                      : 'После полуночи по вашему времени включите первый трек 2027 года — и он откроется внутри этого подарка.'}
                </p>

                {!countdown.isNewYearReached && (
                  <div className="mt-4 flex items-center gap-2 font-sans font-black tabular-nums text-lg tracking-tight text-white bg-surface-highlight/70 border border-white/10 rounded-xl px-4 py-2">
                    <span>{countdown.days}{isEn ? 'd' : 'д'}</span>
                    <span className="text-primary">:</span>
                    <span>{pad2(countdown.hours)}</span>
                    <span className="text-primary">:</span>
                    <span>{pad2(countdown.minutes)}</span>
                    <span className="text-primary">:</span>
                    <span>{pad2(countdown.seconds)}</span>
                  </div>
                )}

                <div className="mt-5 flex items-center gap-2.5 w-full">
                  {countdown.isNewYearReached && (
                    <button
                      type="button"
                      onClick={handlePlayFirstTrack}
                      className="flex-1 py-2.5 px-4 rounded-full bg-primary hover:brightness-110 text-black font-bold text-sm flex items-center justify-center gap-2 transition active:scale-[0.98] cursor-pointer"
                    >
                      <Play size={16} fill="currentColor" />
                      <span>{isEn ? 'Play music' : 'Включить музыку'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className={`${countdown.isNewYearReached ? '' : 'w-full'} py-2.5 px-5 rounded-full bg-white/10 hover:bg-white/15 text-white font-semibold text-sm transition cursor-pointer`}
                  >
                    {isEn ? 'Got it' : 'Понятно'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>,
        document.body
      )}
    </>
  );
};
