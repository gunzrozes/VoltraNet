import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Hand, Minimize2, PartyPopper, Sparkles, Music } from 'lucide-react';
import { TabId } from '../types/billing';

type MascotMood = 'idle' | 'wave' | 'cheer' | 'dance' | 'wink';

interface InteractiveMascotProps {
  activeTab: TabId;
  pendingProofsCount?: number;
  openTicketsCount?: number;
  onNavigateTab?: (tab: TabId) => void;
  variant?: 'sidebar' | 'floating' | 'compact';
  className?: string;
}

const TAB_MESSAGES: Record<TabId, { mood: MascotMood; accent: string; text: string }> = {
  dashboard: {
    mood: 'wave',
    accent: '#2563eb',
    text: 'Halo! Semua pantauan jaringan & tagihan siap dicek.',
  },
  pelanggan: {
    mood: 'cheer',
    accent: '#10b981',
    text: 'Kelola klien & filter nunggak jadi makin sat-set!',
  },
  broadcast: {
    mood: 'wave',
    accent: '#8b5cf6',
    text: 'Waktunya sapa pelanggan & cek bukti bayar masuk!',
  },
  ticketing: {
    mood: 'wink',
    accent: '#f43f5e',
    text: 'Semangat bereskan tiket gangguan hari ini!',
  },
  laporan: {
    mood: 'cheer',
    accent: '#4f46e5',
    text: 'Mantap! Pantau omset, biaya, dan arus kas di sini.',
  },
  brosur: {
    mood: 'dance',
    accent: '#ec4899',
    text: 'Yuk bikin promo Wi-Fi yang kece & mencuri perhatian!',
  },
  pengaturan: {
    mood: 'wink',
    accent: '#f59e0b',
    text: 'Atur tema warna, logo, dan sinkronisasi cloud di sini.',
  },
};

const TAP_QUOTES = [
  'Hai! Semangat kerja hari ini ya! 💪',
  'Koneksi lancar, rezeki makin lancar! ✨',
  'Klik aku kapan aja kalau butuh semangat! 😄',
  'Jangan lupa cek yang belum bayar bulan ini! 🧾',
  'Wohoo! Kerja rapi, pelanggan pasti senang! 🎉',
];

interface SparkleParticle {
  id: number;
  x: number;
  y: number;
  color: string;
  size: number;
}

const SPARKLE_COLORS = ['#3b82f6', '#06b6d4', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'];

/** Cute interactive SVG human ISP engineer character with eye-tracking, blink, wave & dance */
const CartoonHumanSvg: React.FC<{
  mood: MascotMood;
  accent: string;
  eyeOffset: { x: number; y: number };
  blinking: boolean;
  size: number;
}> = ({ mood, accent, eyeOffset, blinking, size }) => {
  const isCheering = mood === 'cheer';
  const isDancing = mood === 'dance';
  const isWaving = mood === 'wave';
  const isWinking = mood === 'wink';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="overflow-visible select-none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`hoodie-${accent.replace('#', '')}`} x1="25" y1="68" x2="95" y2="118" gradientUnits="userSpaceOnUse">
          <stop stopColor={accent} />
          <stop offset="1" stopColor="#0ea5e9" />
        </linearGradient>
        <linearGradient id="skinGrad" x1="40" y1="22" x2="82" y2="74" gradientUnits="userSpaceOnUse">
          <stop stopColor="#ffe1c6" />
          <stop offset="1" stopColor="#fbc79f" />
        </linearGradient>
        <linearGradient id="hairGrad" x1="32" y1="12" x2="88" y2="48" gradientUnits="userSpaceOnUse">
          <stop stopColor="#1e293b" />
          <stop offset="1" stopColor="#334155" />
        </linearGradient>
      </defs>

      {/* Floating ambient Wi-Fi rings */}
      <motion.g
        animate={{ opacity: [0.35, 0.9, 0.35], y: [0, -3, 0] }}
        transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
      >
        <path
          d="M93 20C98 15 106 15 111 20"
          stroke={accent}
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <path
          d="M97 24.5C100 21.5 104 21.5 107 24.5"
          stroke="#06b6d4"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <circle cx="102" cy="29" r="2.2" fill="#10b981" />
      </motion.g>

      {/* Shadow */}
      <motion.ellipse
        cx="60"
        cy="112"
        rx="28"
        ry="5.5"
        fill="rgba(15, 23, 42, 0.14)"
        animate={isCheering || isDancing ? { rx: [28, 20, 28], opacity: [0.16, 0.08, 0.16] } : {}}
        transition={{ duration: 0.7, repeat: isDancing ? Infinity : 0 }}
      />

      {/* Body group */}
      <motion.g
        animate={
          isDancing
            ? { rotate: [-4, 4, -4], y: [0, -5, 0] }
            : isCheering
            ? { y: [0, -10, 0] }
            : { y: [0, -2.5, 0] }
        }
        transition={
          isDancing
            ? { duration: 0.55, repeat: Infinity, ease: 'easeInOut' }
            : isCheering
            ? { duration: 0.55, ease: [0.22, 1, 0.36, 1] }
            : { duration: 2.6, repeat: Infinity, ease: 'easeInOut' }
        }
        style={{ transformOrigin: '60px 104px' }}
      >
        {/* Left arm */}
        <motion.g
          style={{ transformOrigin: '38px 80px' }}
          animate={
            isCheering
              ? { rotate: [-38, -58, -38] }
              : isDancing
              ? { rotate: [-15, 28, -15] }
              : { rotate: [0, 4, 0] }
          }
          transition={{ duration: isDancing ? 0.55 : 1.6, repeat: Infinity, ease: 'easeInOut' }}
        >
          <path
            d="M39 79C30 83 25 90 23 95"
            stroke={`url(#hoodie-${accent.replace('#', '')})`}
            strokeWidth="12"
            strokeLinecap="round"
          />
          <circle cx="22" cy="96" r="6" fill="url(#skinGrad)" />
        </motion.g>

        {/* Right arm (waving / cheering!) */}
        <motion.g
          style={{ transformOrigin: '82px 79px' }}
          animate={
            isWaving
              ? { rotate: [-28, -68, -28, -68, -28] }
              : isCheering
              ? { rotate: [-52, -74, -52] }
              : isDancing
              ? { rotate: [12, -36, 12] }
              : { rotate: [-8, -16, -8] }
          }
          transition={{
            duration: isWaving ? 1.5 : isDancing ? 0.55 : 2.2,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
        >
          <path
            d="M81 79C91 77 98 71 102 62"
            stroke={`url(#hoodie-${accent.replace('#', '')})`}
            strokeWidth="12"
            strokeLinecap="round"
          />
          <circle cx="103" cy="60" r="6.2" fill="url(#skinGrad)" />
          {/* Little waving sparkle lines */}
          {(isWaving || isCheering) && (
            <motion.path
              d="M111 53L115 49M113 60L118 60"
              stroke="#f59e0b"
              strokeWidth="2.2"
              strokeLinecap="round"
              animate={{ opacity: [0.2, 1, 0.2] }}
              transition={{ duration: 0.7, repeat: Infinity }}
            />
          )}
        </motion.g>

        {/* Hoodie Torso */}
        <path
          d="M35 107C35 84 44 72 60 72C76 72 85 84 85 107C85 110 82 112 79 112H41C38 112 35 110 35 107Z"
          fill={`url(#hoodie-${accent.replace('#', '')})`}
        />
        {/* Hoodie collar & strings */}
        <path
          d="M47 73C51 82 69 82 73 73"
          fill="#ffffff"
          fillOpacity="0.22"
        />
        <path d="M54 79V91M66 79V89" stroke="white" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="54" cy="92" r="1.8" fill="#fef08a" />
        <circle cx="66" cy="90" r="1.8" fill="#fef08a" />
        {/* Chest badge */}
        <circle cx="60" cy="98" r="5" fill="rgba(255,255,255,0.9)" />
        <path d="M57.8 98.5C59 97 61 97 62.2 98.5M60 100.3V100.4" stroke={accent} strokeWidth="1.8" strokeLinecap="round" />

        {/* Neck */}
        <rect x="53.5" y="64" width="13" height="12" rx="5" fill="#f6be94" />

        {/* Head group */}
        <motion.g
          style={{ transformOrigin: '60px 66px' }}
          animate={
            isDancing
              ? { rotate: [-6, 6, -6] }
              : isWinking
              ? { rotate: [0, 5, 0] }
              : { rotate: [-1.5, 1.5, -1.5] }
          }
          transition={{ duration: isDancing ? 0.55 : 3.2, repeat: Infinity, ease: 'easeInOut' }}
        >
          {/* Headset band */}
          <path
            d="M32 45C31 23 44 13 60 13C76 13 89 23 88 45"
            stroke="#0f172a"
            strokeWidth="4.5"
            strokeLinecap="round"
            fill="none"
          />

          {/* Ears */}
          <circle cx="33" cy="48" r="6" fill="#fbc79f" />
          <circle cx="87" cy="48" r="6" fill="#fbc79f" />

          {/* Face */}
          <rect x="33" y="21" width="54" height="49" rx="24" fill="url(#skinGrad)" />

          {/* Headset earcups */}
          <rect x="27" y="40" width="9" height="16" rx="4.5" fill={accent} stroke="#0f172a" strokeWidth="1.8" />
          <rect x="84" y="40" width="9" height="16" rx="4.5" fill={accent} stroke="#0f172a" strokeWidth="1.8" />
          {/* Boom mic */}
          <path d="M31 53C33 61 42 63 50 61" stroke="#0f172a" strokeWidth="2.5" strokeLinecap="round" fill="none" />
          <circle cx="51" cy="61" r="2.6" fill="#10b981" />

          {/* Stylish playful hair */}
          <path
            d="M31 41C30 22 44 15 60 15C76 15 89 22 89 41C85 33 78 29 70 29C63 29 59 35 52 33C45 31 38 33 31 41Z"
            fill="url(#hairGrad)"
          />
          {/* Cute hair tuft */}
          <path
            d="M54 16C57 8 65 8 68 15"
            fill="#1e293b"
          />

          {/* Rosy cheeks */}
          <ellipse cx="43.5" cy="53" rx="4.8" ry="2.6" fill="#fb7185" fillOpacity="0.42" />
          <ellipse cx="76.5" cy="53" rx="4.8" ry="2.6" fill="#fb7185" fillOpacity="0.42" />

          {/* Eyes (tracking pointer + blinking + winking!) */}
          <g>
            {/* Left eye */}
            {blinking ? (
              <path d="M44 45.5H52" stroke="#0f172a" strokeWidth="2.8" strokeLinecap="round" />
            ) : (
              <g>
                <ellipse cx="48" cy="45" rx="5" ry="5.5" fill="#ffffff" />
                <circle
                  cx={48 + eyeOffset.x}
                  cy={45 + eyeOffset.y}
                  r="3.1"
                  fill="#0f172a"
                />
                <circle
                  cx={47 + eyeOffset.x * 0.6}
                  cy={43.6 + eyeOffset.y * 0.6}
                  r="1.15"
                  fill="#ffffff"
                />
              </g>
            )}

            {/* Right eye */}
            {blinking || isWinking ? (
              <path
                d={isWinking ? 'M68 45.8Q72 42.2 76 45.8' : 'M68 45.5H76'}
                stroke="#0f172a"
                strokeWidth="2.8"
                strokeLinecap="round"
                fill="none"
              />
            ) : (
              <g>
                <ellipse cx="72" cy="45" rx="5" ry="5.5" fill="#ffffff" />
                <circle
                  cx={72 + eyeOffset.x}
                  cy={45 + eyeOffset.y}
                  r="3.1"
                  fill="#0f172a"
                />
                <circle
                  cx={71 + eyeOffset.x * 0.6}
                  cy={43.6 + eyeOffset.y * 0.6}
                  r="1.15"
                  fill="#ffffff"
                />
              </g>
            )}
          </g>

          {/* Eyebrows */}
          <path
            d={isCheering ? 'M43 36.5Q48 33.5 53 36.5' : 'M43.5 38Q48 36 52.5 38'}
            stroke="#1e293b"
            strokeWidth="2.2"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d={isCheering ? 'M67 36.5Q72 33.5 77 36.5' : 'M67.5 38Q72 36 76.5 38'}
            stroke="#1e293b"
            strokeWidth="2.2"
            strokeLinecap="round"
            fill="none"
          />

          {/* Cute smile */}
          {isCheering || isDancing ? (
            <path
              d="M52.5 55.5C54.5 62.5 65.5 62.5 67.5 55.5Z"
              fill="#e11d48"
              stroke="#0f172a"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
          ) : (
            <path
              d="M54 56Q60 62 66 56"
              stroke="#0f172a"
              strokeWidth="2.4"
              strokeLinecap="round"
              fill="none"
            />
          )}
        </motion.g>
      </motion.g>
    </svg>
  );
};

export const InteractiveMascot: React.FC<InteractiveMascotProps> = ({
  activeTab,
  pendingProofsCount = 0,
  openTicketsCount = 0,
  onNavigateTab,
  variant = 'floating',
  className = '',
}) => {
  const [mood, setMood] = useState<MascotMood>('wave');
  const [bubbleText, setBubbleText] = useState<string>(TAB_MESSAGES[activeTab].text);
  const [showBubble, setShowBubble] = useState<boolean>(variant === 'sidebar');
  const [minimized, setMinimized] = useState<boolean>(false);
  const [blinking, setBlinking] = useState<boolean>(false);
  const [eyeOffset, setEyeOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [sparkles, setSparkles] = useState<SparkleParticle[]>([]);
  const [tapIdx, setTapIdx] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const moodTimerRef = useRef<number | null>(null);
  const bubbleTimerRef = useRef<number | null>(null);

  const tabMeta = TAB_MESSAGES[activeTab];

  // Track pointer position smoothly for expressive eyes
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy) || 1;
      const max = 2.1;
      setEyeOffset({
        x: (dx / dist) * Math.min(max, dist / 65),
        y: (dy / dist) * Math.min(max, dist / 65),
      });
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    return () => window.removeEventListener('mousemove', onMove);
  }, []);

  // Natural blinking loop
  useEffect(() => {
    const id = window.setInterval(() => {
      setBlinking(true);
      window.setTimeout(() => setBlinking(false), 160);
    }, 3600);
    return () => window.clearInterval(id);
  }, []);

  // React cheerfully whenever the user switches navigation tabs
  useEffect(() => {
    const next = TAB_MESSAGES[activeTab];
    setMood(next.mood);
    if (pendingProofsCount > 0 && activeTab !== 'broadcast') {
      setBubbleText(`Ada ${pendingProofsCount} bukti bayar menunggu dicek!`);
    } else if (openTicketsCount > 0 && activeTab !== 'ticketing') {
      setBubbleText(`Ada ${openTicketsCount} tiket gangguan aktif nih!`);
    } else {
      setBubbleText(next.text);
    }

    if (variant === 'floating' && !minimized) {
      setShowBubble(true);
      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
      bubbleTimerRef.current = window.setTimeout(() => setShowBubble(false), 4500);
    }

    if (moodTimerRef.current) window.clearTimeout(moodTimerRef.current);
    moodTimerRef.current = window.setTimeout(() => setMood('idle'), 2400);

    return () => {
      if (moodTimerRef.current) window.clearTimeout(moodTimerRef.current);
      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
    };
  }, [activeTab, pendingProofsCount, openTicketsCount, variant, minimized]);

  const spawnSparkles = () => {
    const batch: SparkleParticle[] = Array.from({ length: 8 }).map((_, i) => {
      const angle = (Math.PI * 2 * i) / 8 + Math.random() * 0.4;
      const dist = 28 + Math.random() * 24;
      return {
        id: Date.now() + i,
        x: Math.cos(angle) * dist,
        y: Math.sin(angle) * dist - 8,
        color: SPARKLE_COLORS[i % SPARKLE_COLORS.length],
        size: 5 + Math.random() * 4,
      };
    });
    setSparkles((prev) => [...prev.slice(-16), ...batch]);
    window.setTimeout(() => {
      const ids = new Set(batch.map((b) => b.id));
      setSparkles((prev) => prev.filter((p) => !ids.has(p.id)));
    }, 750);
  };

  const triggerReaction = (nextMood: MascotMood, customText?: string) => {
    setMood(nextMood);
    spawnSparkles();
    if (customText) {
      setBubbleText(customText);
    } else {
      setBubbleText(TAP_QUOTES[tapIdx % TAP_QUOTES.length]);
      setTapIdx((n) => n + 1);
    }
    setShowBubble(true);
    if (moodTimerRef.current) window.clearTimeout(moodTimerRef.current);
    moodTimerRef.current = window.setTimeout(
      () => setMood('idle'),
      nextMood === 'dance' ? 3500 : 2200
    );
    if (variant === 'floating') {
      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
      bubbleTimerRef.current = window.setTimeout(() => setShowBubble(false), 4500);
    }
  };

  // Compact variant for collapsed sidebar
  if (variant === 'compact') {
    return (
      <div ref={containerRef} className={`flex justify-center ${className}`}>
        <motion.button
          type="button"
          whileHover={{ scale: 1.12, rotate: -4 }}
          whileTap={{ scale: 0.9 }}
          onClick={() => triggerReaction('cheer')}
          title={bubbleText}
          aria-label="Sapa asisten kartun"
          className="relative w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-100 to-indigo-100 dark:from-slate-800 dark:to-indigo-950 border border-blue-200/80 dark:border-slate-700 flex items-center justify-center cursor-pointer overflow-visible shadow-sm"
        >
          <CartoonHumanSvg
            mood={mood}
            accent={tabMeta.accent}
            eyeOffset={eyeOffset}
            blinking={blinking}
            size={42}
          />
          {pendingProofsCount + openTicketsCount > 0 && (
            <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-900 animate-bounce" />
          )}
        </motion.button>
      </div>
    );
  }

  // Sidebar companion card variant (expanded desktop sidebar)
  if (variant === 'sidebar') {
    return (
      <div
        ref={containerRef}
        className={`relative rounded-2xl border border-blue-200/80 dark:border-slate-700/80 bg-gradient-to-br from-sky-50 via-white to-indigo-50 dark:from-slate-800/90 dark:via-slate-900 dark:to-indigo-950/60 p-3 shadow-sm overflow-visible ${className}`}
      >
        {/* Sparkles overlay */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-visible">
          {sparkles.map((p) => (
            <motion.span
              key={p.id}
              initial={{ opacity: 1, x: 0, y: 0, scale: 0.4 }}
              animate={{ opacity: 0, x: p.x, y: p.y, scale: 1.25 }}
              transition={{ duration: 0.65, ease: 'easeOut' }}
              style={{ width: p.size, height: p.size, backgroundColor: p.color }}
              className="absolute rounded-full"
            />
          ))}
        </div>

        <div className="flex items-center gap-2.5">
          <motion.button
            type="button"
            whileHover={{ scale: 1.08 }}
            whileTap={{ scale: 0.92 }}
            onClick={() => triggerReaction(mood === 'cheer' ? 'dance' : 'cheer')}
            className="relative shrink-0 cursor-pointer focus:outline-none"
            aria-label="Klik karakter kartun untuk berinteraksi"
          >
            <CartoonHumanSvg
              mood={mood}
              accent={tabMeta.accent}
              eyeOffset={eyeOffset}
              blinking={blinking}
              size={58}
            />
          </motion.button>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-black uppercase tracking-wider text-blue-600 dark:text-cyan-400 flex items-center gap-1">
              <Sparkles className="w-3 h-3 shrink-0" />
              Teman Billing
            </p>
            <p className="text-[11px] font-semibold leading-snug text-slate-700 dark:text-slate-200 mt-0.5 line-clamp-2">
              {bubbleText}
            </p>
          </div>
        </div>

        {/* Mini interactive pose buttons */}
        <div className="mt-2 pt-2 border-t border-blue-200/60 dark:border-slate-700/70 grid grid-cols-3 gap-1">
          <button
            type="button"
            onClick={() => triggerReaction('wave', 'Hai halo! Siap bantu hari ini! 👋')}
            className={`py-1 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
              mood === 'wave'
                ? 'bg-blue-600 text-white'
                : 'bg-white/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-slate-700'
            }`}
          >
            <Hand className="w-3 h-3" /> Halo
          </button>
          <button
            type="button"
            onClick={() => triggerReaction('cheer', 'Yeay! Semangat terus ya! 🎉')}
            className={`py-1 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
              mood === 'cheer'
                ? 'bg-emerald-600 text-white'
                : 'bg-white/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-50 dark:hover:bg-slate-700'
            }`}
          >
            <PartyPopper className="w-3 h-3" /> Yeay
          </button>
          <button
            type="button"
            onClick={() => triggerReaction('dance', 'Asik joget santai dulu! 🎶')}
            className={`py-1 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
              mood === 'dance'
                ? 'bg-pink-600 text-white'
                : 'bg-white/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-pink-50 dark:hover:bg-slate-700'
            }`}
          >
            <Music className="w-3 h-3" /> Joget
          </button>
        </div>

        {(pendingProofsCount > 0 || openTicketsCount > 0) && onNavigateTab && (
          <button
            type="button"
            onClick={() => onNavigateTab(pendingProofsCount > 0 ? 'broadcast' : 'ticketing')}
            className="mt-2 w-full py-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:opacity-95 text-white text-[10px] font-extrabold cursor-pointer transition-opacity"
          >
            {pendingProofsCount > 0
              ? `Cek ${pendingProofsCount} Bukti Bayar →`
              : `Lihat ${openTicketsCount} Tiket Aktif →`}
          </button>
        )}
      </div>
    );
  }

  // Floating interactive companion (mobile & tablet, left side clear of AiAssistantDrawer & dock)
  if (minimized) {
    return (
      <div
        ref={containerRef}
        className={`lg:hidden fixed bottom-[calc(5.85rem+env(safe-area-inset-bottom))] left-3 z-30 ${className}`}
      >
        <motion.button
          type="button"
          whileHover={{ scale: 1.1 }}
          whileTap={{ scale: 0.9 }}
          onClick={() => {
            setMinimized(false);
            triggerReaction('wave');
          }}
          aria-label="Tampilkan karakter kartun"
          className="w-11 h-11 rounded-full bg-white dark:bg-slate-900 border-2 border-blue-400 shadow-lg flex items-center justify-center cursor-pointer"
        >
          <Sparkles className="w-5 h-5 text-blue-600 dark:text-cyan-400 animate-pulse" />
        </motion.button>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`lg:hidden fixed bottom-[calc(5.85rem+env(safe-area-inset-bottom))] left-3 z-30 flex flex-col items-start gap-1.5 pointer-events-none ${className}`}
    >
      <AnimatePresence>
        {showBubble && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.92 }}
            transition={{ type: 'spring', stiffness: 400, damping: 26 }}
            className="pointer-events-auto relative max-w-[205px] rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-blue-200 dark:border-slate-700 px-3 py-2 shadow-xl text-[11px] font-bold text-slate-800 dark:text-slate-100 leading-snug"
          >
            {bubbleText}
            <div className="mt-1.5 flex items-center gap-1">
              <button
                type="button"
                onClick={() => triggerReaction('dance', 'Asik joget santai! 🎶')}
                className="px-2 py-0.5 rounded-md bg-pink-500/12 text-pink-600 dark:text-pink-400 text-[10px] font-bold cursor-pointer"
              >
                Joget
              </button>
              <button
                type="button"
                onClick={() => triggerReaction('cheer', 'Mantap semangat terus! 🚀')}
                className="px-2 py-0.5 rounded-md bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold cursor-pointer"
              >
                Yeay
              </button>
              <button
                type="button"
                onClick={() => setMinimized(true)}
                aria-label="Sembunyikan karakter"
                className="ml-auto p-1 rounded-md text-slate-400 hover:text-rose-500 cursor-pointer"
              >
                <Minimize2 className="w-3 h-3" />
              </button>
            </div>
            <span className="absolute -bottom-1.5 left-6 w-3 h-3 bg-white dark:bg-slate-900 border-r border-b border-blue-200 dark:border-slate-700 rotate-45" />
          </motion.div>
        )}
      </AnimatePresence>

      <div className="relative pointer-events-auto">
        {/* Sparkles burst */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-visible">
          {sparkles.map((p) => (
            <motion.span
              key={p.id}
              initial={{ opacity: 1, x: 0, y: 0, scale: 0.4 }}
              animate={{ opacity: 0, x: p.x, y: p.y, scale: 1.3 }}
              transition={{ duration: 0.65, ease: 'easeOut' }}
              style={{ width: p.size, height: p.size, backgroundColor: p.color }}
              className="absolute rounded-full"
            />
          ))}
        </div>

        <motion.button
          type="button"
          whileHover={{ scale: 1.08, y: -3 }}
          whileTap={{ scale: 0.9 }}
          onClick={() => triggerReaction(mood === 'cheer' ? 'dance' : 'cheer')}
          aria-label="Sapa karakter kartun interaktif"
          className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-gradient-to-br from-white via-sky-50 to-indigo-100 dark:from-slate-800 dark:via-slate-900 dark:to-indigo-950 border-2 border-white dark:border-slate-700 shadow-[0_12px_28px_-8px_rgba(37,99,235,0.45)] flex items-center justify-center cursor-pointer overflow-visible"
        >
          <CartoonHumanSvg
            mood={mood}
            accent={tabMeta.accent}
            eyeOffset={eyeOffset}
            blinking={blinking}
            size={52}
          />
          {pendingProofsCount + openTicketsCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[20px] h-5 px-1 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center ring-2 ring-white dark:ring-slate-900 animate-bounce tabular-nums">
              {pendingProofsCount + openTicketsCount}
            </span>
          )}
        </motion.button>
      </div>
    </div>
  );
};
