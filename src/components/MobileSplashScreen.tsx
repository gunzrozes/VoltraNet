import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Wifi } from 'lucide-react';
import { BrandLogo } from './BrandLogo';

interface MobileSplashScreenProps {
  ready: boolean;
  appName: string;
  logoUrl?: string;
}

const SPLASH_SESSION_KEY = 'gunz_mobile_splash_shown_v1';

function shouldShowMobileSplash(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (sessionStorage.getItem(SPLASH_SESSION_KEY) === '1') {
      return false;
    }
  } catch {
    // ignore storage errors
  }
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  const isMobileViewport = window.innerWidth < 1024;
  return isStandalone || isMobileViewport;
}

export const MobileSplashScreen: React.FC<MobileSplashScreenProps> = ({
  ready,
  appName,
  logoUrl,
}) => {
  const [visible, setVisible] = useState<boolean>(() => shouldShowMobileSplash());
  const [minElapsed, setMinElapsed] = useState(false);

  useEffect(() => {
    if (!visible) return;
    try {
      sessionStorage.setItem(SPLASH_SESSION_KEY, '1');
    } catch {
      // ignore storage errors
    }

    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const minTimer = window.setTimeout(() => setMinElapsed(true), prefersReduced ? 450 : 1550);
    // Hard safety cap so splash can never hang even on slow mobile networks
    const maxTimer = window.setTimeout(() => setVisible(false), prefersReduced ? 900 : 2800);

    return () => {
      window.clearTimeout(minTimer);
      window.clearTimeout(maxTimer);
    };
  }, [visible]);

  useEffect(() => {
    if (visible && ready && minElapsed) {
      setVisible(false);
    }
  }, [visible, ready, minElapsed]);

  const displayName = (appName || 'GUNZ BILLING ENTERPRISE').trim();
  const hasCustomLogo = Boolean(logoUrl && logoUrl.trim());

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="gunz-mobile-splash"
          role="dialog"
          aria-label="Memuat aplikasi"
          onClick={() => setVisible(false)}
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.035 }}
          transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-[120] flex flex-col items-center justify-center overflow-hidden bg-gradient-to-b from-[#040914] via-[#08152d] to-[#040914] text-white select-none cursor-pointer px-6"
        >
          {/* Subtle glowing radial backdrops */}
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0.35, scale: 0.85 }}
            animate={{ opacity: [0.35, 0.65, 0.42], scale: [0.85, 1.08, 0.96] }}
            transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
            className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[26rem] h-[26rem] rounded-full bg-gradient-to-tr from-blue-600/35 via-cyan-500/20 to-indigo-600/30 blur-3xl"
          />

          {/* Faint network grid */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.07]"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(148,163,184,0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.45) 1px, transparent 1px)',
              backgroundSize: '36px 36px',
            }}
          />

          {/* Center Animated Logo Stage */}
          <div className="relative flex flex-col items-center">
            <div className="relative flex items-center justify-center w-36 h-36">
              {/* Outer pulse ring 1 */}
              <motion.span
                aria-hidden="true"
                initial={{ scale: 0.78, opacity: 0 }}
                animate={{ scale: [0.8, 1.38], opacity: [0.55, 0] }}
                transition={{ duration: 1.9, repeat: Infinity, ease: 'easeOut' }}
                className="absolute inset-4 rounded-[2rem] border border-cyan-400/50"
              />
              {/* Outer pulse ring 2 */}
              <motion.span
                aria-hidden="true"
                initial={{ scale: 0.78, opacity: 0 }}
                animate={{ scale: [0.8, 1.55], opacity: [0.35, 0] }}
                transition={{ duration: 1.9, delay: 0.55, repeat: Infinity, ease: 'easeOut' }}
                className="absolute inset-4 rounded-[2rem] border border-blue-400/40"
              />

              {/* Logo Squircle Container */}
              <motion.div
                initial={{ opacity: 0, scale: 0.62, y: 18, rotate: -6 }}
                animate={{ opacity: 1, scale: 1, y: 0, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 260, damping: 20, mass: 0.8 }}
                className="relative w-24 h-24 rounded-[1.75rem] bg-gradient-to-br from-blue-500/25 via-slate-900 to-cyan-500/20 p-[2px] shadow-[0_20px_55px_-12px_rgba(37,99,235,0.65)]"
              >
                <div className="relative w-full h-full rounded-[1.65rem] bg-white overflow-hidden flex items-center justify-center">
                  <BrandLogo
                    logoUrl={logoUrl}
                    alt={displayName}
                    className="w-full h-full rounded-[1.65rem]"
                    imgClassName="w-full h-full object-contain p-2 bg-white"
                    fallback={
                      <div className="w-full h-full bg-gradient-to-br from-blue-600 via-indigo-600 to-cyan-500 flex flex-col items-center justify-center text-white">
                        <Wifi className="w-10 h-10 drop-shadow-md" />
                        <span className="font-display text-[11px] font-black tracking-[0.2em] mt-0.5 leading-none">
                          GUNZ
                        </span>
                      </div>
                    }
                  />
                  {/* Diagonal shimmer light sweep */}
                  <motion.span
                    aria-hidden="true"
                    initial={{ x: '-140%' }}
                    animate={{ x: '220%' }}
                    transition={{ duration: 1.05, delay: 0.42, ease: [0.22, 1, 0.36, 1] }}
                    className="pointer-events-none absolute inset-y-0 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/50 to-transparent"
                  />
                </div>
              </motion.div>
            </div>

            {/* Wordmark & Subtitle */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.25, ease: [0.22, 1, 0.36, 1] }}
              className="mt-4 text-center max-w-xs"
            >
              <h1 className="font-display text-2xl font-black tracking-[0.12em] uppercase bg-gradient-to-r from-white via-sky-100 to-cyan-300 bg-clip-text text-transparent leading-tight">
                {hasCustomLogo ? displayName : 'GUNZ'}
              </h1>
              {!hasCustomLogo && (
                <p className="font-display text-[11px] font-bold tracking-[0.28em] uppercase text-blue-300/90 mt-1">
                  Billing Enterprise
                </p>
              )}
              <div className="mx-auto mt-3 h-[2px] w-14 rounded-full bg-gradient-to-r from-transparent via-cyan-400 to-transparent" />
              <p className="text-[11px] font-medium text-slate-400 mt-3 tracking-wide">
                Panel Operasional &amp; Billing ISP
              </p>
            </motion.div>

            {/* Progress Beam */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.32, duration: 0.35 }}
              className="mt-8 w-44 h-1 rounded-full bg-white/10 overflow-hidden"
            >
              <motion.div
                initial={{ x: '-100%' }}
                animate={{ x: '0%' }}
                transition={{ duration: 1.45, ease: [0.22, 1, 0.36, 1] }}
                className="h-full w-full rounded-full bg-gradient-to-r from-blue-500 via-cyan-400 to-indigo-400"
              />
            </motion.div>
          </div>

          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.55 }}
            transition={{ delay: 0.8, duration: 0.4 }}
            className="absolute bottom-[max(1.75rem,env(safe-area-inset-bottom))] text-[10px] font-semibold tracking-[0.16em] uppercase text-slate-400"
          >
            Ketuk untuk melewati
          </motion.p>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
