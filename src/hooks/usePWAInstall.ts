import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DISMISS_KEY = 'gunz_pwa_popup_dismissed_at';
const DISMISS_TTL_MS = 24 * 60 * 60 * 1000;

// Module-level singleton so beforeinstallprompt is never lost across late-mounted buttons/drawers
let sharedDeferredPrompt: BeforeInstallPromptEvent | null = null;
let sharedInstalled = false;
let listenersBound = false;
const subscribers = new Set<() => void>();

function notifySubscribers() {
  subscribers.forEach((fn) => fn());
}

function checkIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export function initPWAInstallCapture() {
  if (typeof window === 'undefined' || listenersBound) return;
  listenersBound = true;
  sharedInstalled = checkIsStandalone();

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    sharedDeferredPrompt = e as BeforeInstallPromptEvent;
    notifySubscribers();
  });

  window.addEventListener('appinstalled', () => {
    sharedInstalled = true;
    sharedDeferredPrompt = null;
    notifySubscribers();
  });

  const mediaQuery = window.matchMedia('(display-mode: standalone)');
  mediaQuery.addEventListener?.('change', (ev: MediaQueryListEvent) => {
    if (ev.matches) {
      sharedInstalled = true;
      sharedDeferredPrompt = null;
      notifySubscribers();
    }
  });
}

// Auto-bind on module load
initPWAInstallCapture();

export function usePWAInstall() {
  const [, forceUpdate] = useState(0);
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isDismissed, setIsDismissed] = useState(true);

  useEffect(() => {
    initPWAInstallCapture();

    const ua = window.navigator.userAgent.toLowerCase();
    const isTouchMac =
      window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1;
    setIsIOS(/iphone|ipad|ipod/.test(ua) || isTouchMac);
    setIsAndroid(/android/.test(ua));

    try {
      const dismissedAt = Number(localStorage.getItem(DISMISS_KEY) || 0);
      setIsDismissed(dismissedAt > 0 && Date.now() - dismissedAt < DISMISS_TTL_MS);
    } catch {
      setIsDismissed(false);
    }

    const sub = () => forceUpdate((v) => v + 1);
    subscribers.add(sub);
    // Sync immediately in case standalone changed before effect mounted
    if (checkIsStandalone() && !sharedInstalled) {
      sharedInstalled = true;
      sharedDeferredPrompt = null;
      sub();
    }
    return () => {
      subscribers.delete(sub);
    };
  }, []);

  const install = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const promptEvent = sharedDeferredPrompt;
    if (!promptEvent) return 'unavailable';
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      // Chromium consumes the prompt event after a single invocation
      sharedDeferredPrompt = null;
      if (outcome === 'accepted') {
        sharedInstalled = true;
        notifySubscribers();
        return 'accepted';
      }
      notifySubscribers();
      return 'dismissed';
    } catch {
      sharedDeferredPrompt = null;
      notifySubscribers();
      return 'unavailable';
    }
  }, []);

  const dismissPopup = useCallback(() => {
    setIsDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // ignore storage quota errors
    }
  }, []);

  return {
    isInstallable: Boolean(sharedDeferredPrompt) && !sharedInstalled,
    isInstalled: sharedInstalled,
    isIOS,
    isAndroid,
    isDismissed,
    install,
    dismissPopup,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}
