import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../context/StoreContext.tsx';

const LOGO_URL = 'https://i.postimg.cc/Xv7wBHsW/IMG-20261011-153258-509.jpg';
const WELCOME_STORAGE_PREFIX = 'huevify_newyear_2027_welcome_seen_';

export const NewYearWelcomeModal: React.FC = () => {
  const { currentUser, appSettings, view, updateSettings } = useStore();
  const isNewYearEnabled = appSettings?.newYearThemeEnabled !== false;
  const isEn = appSettings?.language === 'English';

  const [isVisible, setIsVisible] = useState(false);
  const [canClose, setCanClose] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  const storageKey = `${WELCOME_STORAGE_PREFIX}${currentUser?.id || 'guest'}`;

  useEffect(() => {
    if (!currentUser || !isNewYearEnabled || view.type === 'WRAPPED_2026') return;
    try {
      const seen = window.localStorage.getItem(storageKey);
      if (seen === '1') return;
    } catch {
      // ignore storage errors
    }
    setIsVisible(true);
    setCanClose(false);
    setIsClosing(false);
  }, [currentUser?.id, isNewYearEnabled, storageKey, view.type]);

  useEffect(() => {
    if (!isVisible) return;
    const timer = window.setTimeout(() => {
      setCanClose(true);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [isVisible]);

  // If user turns off New Year theme externally, hide cleanly
  useEffect(() => {
    if (!isNewYearEnabled && isVisible) {
      setIsVisible(false);
    }
  }, [isNewYearEnabled, isVisible]);

  const handleClose = () => {
    if (!canClose || isClosing) return;
    setIsClosing(true);
    try {
      window.localStorage.setItem(storageKey, '1');
    } catch {
      // ignore storage errors
    }
    window.setTimeout(() => {
      setIsVisible(false);
      setIsClosing(false);
    }, 240);
  };

  const handleDisableTheme = () => {
    if (!canClose || isClosing) return;
    setIsClosing(true);
    try {
      window.localStorage.setItem(storageKey, '1');
    } catch {
      // ignore storage errors
    }
    updateSettings({ newYearThemeEnabled: false });
    window.setTimeout(() => {
      setIsVisible(false);
      setIsClosing(false);
    }, 200);
  };

  if (!isVisible || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Happy New Year 2027' : 'С Наступающим Новым Годом'}
      className={`fixed inset-0 z-[220] flex flex-col items-center justify-center px-6 py-8 bg-black/80 backdrop-blur-[2px] select-none transition-opacity duration-300 ${
        isClosing ? 'opacity-0' : 'opacity-100 animate-fade-in'
      }`}
    >
      {/* Neutral Huevify modal card over dimmed background */}
      <div
        className={`flex flex-col items-center text-center max-w-md w-full rounded-2xl bg-surface border border-white/10 px-6 sm:px-9 py-8 sm:py-9 shadow-[0_24px_64px_rgba(0,0,0,0.75)] transition-transform duration-300 ${
          isClosing ? 'scale-95' : 'scale-100 animate-zoom-in'
        }`}
      >
        {/* Festive Illustration: Tree (left), Huevify Logo in Santa Hat (center), Big Candy Cane (right), Snow Drifts (bottom) */}
        <svg
          viewBox="0 0 360 225"
          className="w-full max-w-[330px] sm:max-w-[380px] h-auto overflow-visible mb-3"
          aria-hidden="true"
        >
          <defs>
            <radialGradient id="nyw-glow" cx="50%" cy="52%" r="48%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.24" />
              <stop offset="48%" stopColor="#1ed760" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0" />
            </radialGradient>

            <linearGradient id="nyw-tree-dark" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#15803d" />
              <stop offset="100%" stopColor="#064e3b" />
            </linearGradient>
            <linearGradient id="nyw-tree-mid" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#22c55e" />
              <stop offset="100%" stopColor="#14532d" />
            </linearGradient>

            <linearGradient id="nyw-hat-red" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ef4444" />
              <stop offset="55%" stopColor="#dc2626" />
              <stop offset="100%" stopColor="#991b1b" />
            </linearGradient>

            <linearGradient id="nyw-snow-front" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="100%" stopColor="#dbeafe" />
            </linearGradient>
            <linearGradient id="nyw-snow-back" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#e6f1fc" />
              <stop offset="100%" stopColor="#bfdbfe" />
            </linearGradient>

            <clipPath id="nyw-logo-clip">
              <circle cx="180" cy="126" r="54" />
            </clipPath>

            {/* Repeating red-and-white diagonal stripes for the large candy cane */}
            <pattern
              id="nyw-candy-stripes"
              width="20"
              height="20"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(38)"
            >
              <rect width="20" height="20" fill="#ffffff" />
              <rect x="0" y="0" width="10" height="20" fill="#dc2626" />
            </pattern>
          </defs>

          {/* Soft ambient halo behind center scene */}
          <ellipse cx="180" cy="122" rx="158" ry="88" fill="url(#nyw-glow)" />

          {/* Tiny crisp sparkle stars */}
          <path d="M52,44 L54,50 L60,52 L54,54 L52,60 L50,54 L44,52 L50,50 Z" fill="#fef08a" opacity="0.9" />
          <path d="M122,30 L123.5,34.5 L128,36 L123.5,37.5 L122,42 L120.5,37.5 L116,36 L120.5,34.5 Z" fill="#ffffff" opacity="0.85" />
          <path d="M242,36 L244,41 L249,43 L244,45 L242,50 L240,45 L235,43 L240,41 Z" fill="#fde047" opacity="0.85" />
          <path d="M332,126 L333.5,130 L337.5,131.5 L333.5,133 L332,137 L330.5,133 L326.5,131.5 L330.5,130 Z" fill="#ffffff" opacity="0.8" />
          <circle cx="34" cy="96" r="2.2" fill="#e0f2fe" opacity="0.7" />
          <circle cx="298" cy="34" r="2.4" fill="#ffffff" opacity="0.7" />
          <circle cx="136" cy="64" r="1.8" fill="#fde047" opacity="0.8" />
          <circle cx="246" cy="112" r="2" fill="#ffffff" opacity="0.65" />

          {/* === BACK SNOW DRIFT === */}
          <path
            d="M16,204 C38,162 94,160 132,182 C158,168 206,168 236,184 C272,160 326,162 346,204 L346,214 L16,214 Z"
            fill="url(#nyw-snow-back)"
          />

          {/* === LEFT: CHRISTMAS TREE === */}
          <g transform="translate(8, 0)">
            {/* Trunk */}
            <rect x="70" y="160" width="16" height="24" rx="2" fill="#78350f" />
            <rect x="72" y="160" width="4" height="24" rx="1" fill="#92400e" />

            {/* Bottom tier */}
            <path d="M78,104 L28,165 C48,169 108,169 128,165 Z" fill="url(#nyw-tree-dark)" />
            <path d="M78,104 L36,158 C56,162 100,162 120,158 Z" fill="url(#nyw-tree-mid)" opacity="0.55" />
            {/* Snow tips on bottom tier */}
            <path d="M35,156 C44,162 56,157 65,162 C72,165 82,159 92,163 C103,167 112,159 121,156 C117,151 112,147 109,149 C96,156 60,156 47,149 Z" fill="#ffffff" opacity="0.88" />

            {/* Middle tier */}
            <path d="M78,76 L36,128 C54,132 102,132 120,128 Z" fill="url(#nyw-tree-dark)" />
            <path d="M78,76 L44,122 C60,126 96,126 112,122 Z" fill="url(#nyw-tree-mid)" opacity="0.6" />
            <path d="M43,120 C52,125 62,120 71,124 C78,127 89,121 99,125 C107,127 112,122 114,120 C110,115 106,112 103,114 C91,120 64,120 53,114 Z" fill="#ffffff" opacity="0.9" />

            {/* Top tier */}
            <path d="M78,48 L48,92 C60,96 96,96 108,92 Z" fill="url(#nyw-tree-mid)" />
            <path d="M54,84 C61,89 70,84 78,88 C86,91 95,85 102,84 C98,78 94,76 92,78 C84,82 72,82 64,78 Z" fill="#ffffff" opacity="0.9" />

            {/* Garland curve */}
            <path d="M56,96 Q78,108 100,98" fill="none" stroke="#fde047" strokeWidth="1.6" strokeDasharray="3 3" strokeLinecap="round" opacity="0.9" />
            <path d="M45,132 Q78,148 111,134" fill="none" stroke="#fde047" strokeWidth="1.8" strokeDasharray="3.5 3.5" strokeLinecap="round" opacity="0.9" />

            {/* Colorful ornaments */}
            <circle cx="67" cy="79" r="3.4" fill="#ef4444" />
            <circle cx="88" cy="84" r="3.2" fill="#facc15" />
            <circle cx="60" cy="112" r="4" fill="#38bdf8" />
            <circle cx="83" cy="109" r="3.8" fill="#ef4444" />
            <circle cx="99" cy="117" r="3.5" fill="#1ed760" />
            <circle cx="52" cy="146" r="4.2" fill="#facc15" />
            <circle cx="77" cy="142" r="4.4" fill="#ef4444" />
            <circle cx="101" cy="148" r="4" fill="#38bdf8" />
            {/* Crisp highlights */}
            <circle cx="59" cy="110.8" r="1.1" fill="#e0f2fe" />
            <circle cx="82" cy="107.8" r="1.1" fill="#fecaca" />
            <circle cx="76" cy="140.5" r="1.2" fill="#fecaca" />
            <circle cx="50.8" cy="144.6" r="1.1" fill="#fef9c3" />

            {/* Golden star topper */}
            <path
              d="M78,34 L81.8,43 L91.5,43.8 L84.2,50.2 L86.4,59.5 L78,54.6 L69.6,59.5 L71.8,50.2 L64.5,43.8 L74.2,43 Z"
              fill="#facc15"
              stroke="#ca8a04"
              strokeWidth="0.9"
              strokeLinejoin="round"
            />
            <circle cx="78" cy="46.5" r="2.2" fill="#fef9c3" />
          </g>

          {/* === RIGHT: LARGE RED-AND-WHITE CANDY CANE === */}
          <g transform="rotate(-10 292 140)">
            {/* Subtle outline for depth */}
            <path
              d="M276,188 L276,88 C276,56 320,56 320,86 L320,98"
              fill="none"
              stroke="#7f1d1d"
              strokeWidth="26"
              strokeLinecap="round"
              opacity="0.65"
            />
            {/* Striped cane body (rendered as stroked rect inside mask or thick path + pattern) */}
            <path
              d="M276,188 L276,88 C276,56 320,56 320,86 L320,98"
              fill="none"
              stroke="url(#nyw-candy-stripes)"
              strokeWidth="22"
              strokeLinecap="round"
            />
            {/* Glossy candy shine highlight */}
            <path
              d="M271,182 L271,88 C271,65 304,61 314,76"
              fill="none"
              stroke="#ffffff"
              strokeWidth="3.2"
              strokeLinecap="round"
              opacity="0.55"
            />
            {/* Festive green ribbon bow tied on the cane */}
            <g transform="translate(276, 128) rotate(8)">
              <path d="M0,0 C-14,-11 -24,-2 -16,7 C-10,12 -3,5 0,2 Z" fill="#1ed760" stroke="#064e3b" strokeWidth="1" />
              <path d="M0,0 C14,-11 24,-2 16,7 C10,12 3,5 0,2 Z" fill="#16a34a" stroke="#064e3b" strokeWidth="1" />
              <path d="M-2,2 L-11,20 L-5,17 L0,4 Z" fill="#15803d" />
              <path d="M2,2 L11,20 L5,17 L0,4 Z" fill="#166534" />
              <circle cx="0" cy="1" r="4.5" fill="#dc2626" stroke="#7f1d1d" strokeWidth="1" />
              <circle cx="-1.3" cy="-0.4" r="1.2" fill="#fecaca" />
            </g>
          </g>

          {/* === CENTER: HUEVIFY LOGO IN CIRCLE === */}
          <g>
            {/* Outer subtle icy ring */}
            <circle cx="180" cy="126" r="57.5" fill="#0f172a" stroke="#ffffff" strokeWidth="3" strokeOpacity="0.92" />
            {/* Fallback background + initial */}
            <circle cx="180" cy="126" r="54" fill="#1e3a8a" />
            {logoFailed ? (
              <text
                x="180"
                y="142"
                textAnchor="middle"
                fill="#ffffff"
                fontSize="48"
                fontWeight="900"
                fontFamily="Inter, sans-serif"
              >
                H
              </text>
            ) : (
              <image
                href={LOGO_URL}
                x="126"
                y="72"
                width="108"
                height="108"
                preserveAspectRatio="xMidYMid slice"
                clipPath="url(#nyw-logo-clip)"
                onError={() => setLogoFailed(true)}
              />
            )}
          </g>

          {/* === SANTA HAT ON HUEVIFY LOGO === */}
          <g transform="translate(180, 74) rotate(-14)">
            {/* Shadow cast by hat brim onto circle top */}
            <ellipse cx="0" cy="7" rx="44" ry="8" fill="rgba(0,0,0,0.28)" />
            {/* Drooping red cone */}
            <path
              d="M-38,2 C-34,-34 -12,-58 18,-52 C38,-48 52,-30 56,-10 C42,-16 32,-12 24,-22 C16,-32 -4,-28 -10,-12 L36,2 Z"
              fill="url(#nyw-hat-red)"
              stroke="#7f1d1d"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            {/* Soft fabric highlight */}
            <path
              d="M-24,-6 C-19,-32 -4,-44 14,-42"
              fill="none"
              stroke="#fca5a5"
              strokeWidth="3.5"
              strokeLinecap="round"
              opacity="0.45"
            />
            {/* Curved plush white fur brim */}
            <path
              d="M-45,2 C-45,-11 -22,-16 0,-16 C22,-16 45,-11 45,2 C45,12 26,11 0,11 C-26,11 -45,12 -45,2 Z"
              fill="#e2eefb"
            />
            <path
              d="M-43,0 C-43,-10 -21,-14.5 0,-14.5 C21,-14.5 43,-10 43,0 C43,8 25,7.5 0,7.5 C-25,7.5 -43,8 -43,0 Z"
              fill="#ffffff"
            />
            {/* Plush white pom-pom hanging at the tip */}
            <circle cx="57" cy="-8" r="11.5" fill="#dbeafe" />
            <circle cx="56.5" cy="-9.2" r="10.2" fill="#ffffff" />
          </g>

          {/* === FOREGROUND SNOW DRIFTS (СУГРОБЫ) === */}
          <path
            d="M4,210 C18,170 68,166 106,184 C128,164 166,170 186,186 C206,172 246,166 272,184 C304,166 340,174 356,210 C356,218 350,221 340,221 L20,221 C10,221 4,218 4,210 Z"
            fill="url(#nyw-snow-front)"
          />
          {/* Crisp top crest highlights */}
          <path
            d="M28,184 C52,172 80,174 102,186"
            fill="none"
            stroke="#ffffff"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path
            d="M214,185 C234,173 256,173 274,185"
            fill="none"
            stroke="#ffffff"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path
            d="M294,184 C312,175 330,177 342,189"
            fill="none"
            stroke="#ffffff"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          {/* Soft blue shading arc for plush drift depth */}
          <path
            d="M110,192 C142,202 222,204 268,194"
            fill="none"
            stroke="#bfdbfe"
            strokeWidth="2.2"
            strokeLinecap="round"
            opacity="0.7"
          />
        </svg>

        {/* Exact requested copy */}
        <h2 className="font-sans font-extrabold text-2xl sm:text-3xl tracking-tight text-white leading-tight">
          {isEn ? 'Happy New Year 2027!' : 'С Наступающим Новым Годом!'}
        </h2>

        <p className="mt-3.5 text-sm sm:text-base text-secondary leading-relaxed max-w-sm">
          {isEn
            ? 'Welcome the New Year with our festive theme! Listen to music and get into the spirit for 2027!'
            : 'Встречаем Новый Год вместе с нашим новым Новогодним оформлением! Слушайте музыку и заряжайтесь настроением к наступающему 2027 году!'}
        </p>

        <p className="mt-4 text-sm sm:text-base font-bold text-primary">
          {isEn ? 'The Huevify Team' : 'Команда Huevify'}
        </p>

        {/* Delayed Close button + subtle disable theme link: fade in smoothly after 3 seconds without shifting text */}
        <div className="mt-7 min-h-[82px] flex flex-col items-center justify-start gap-3">
          <button
            type="button"
            onClick={handleClose}
            disabled={!canClose}
            aria-hidden={!canClose}
            tabIndex={canClose ? 0 : -1}
            className={`px-9 py-3 rounded-full bg-white hover:bg-white/90 text-black font-bold text-sm sm:text-base shadow-[0_10px_30px_rgba(0,0,0,0.55)] transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-95 ${
              canClose
                ? 'opacity-100 translate-y-0 pointer-events-auto cursor-pointer'
                : 'opacity-0 translate-y-3 pointer-events-none'
            }`}
          >
            {isEn ? 'Close' : 'Закрыть'}
          </button>

          <button
            type="button"
            onClick={handleDisableTheme}
            disabled={!canClose}
            aria-hidden={!canClose}
            tabIndex={canClose ? 0 : -1}
            className={`text-xs text-white/60 hover:text-white underline underline-offset-4 decoration-white/30 hover:decoration-white/70 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              canClose
                ? 'opacity-100 translate-y-0 pointer-events-auto cursor-pointer'
                : 'opacity-0 translate-y-2 pointer-events-none'
            }`}
          >
            {isEn ? 'Turn off New Year theme' : 'Отключить новогоднюю тему'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
