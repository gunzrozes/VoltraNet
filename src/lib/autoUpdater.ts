import { registerSW } from 'virtual:pwa-register';

const BUILD_STORAGE_KEY = 'gunz_app_build_id';
const UPDATED_FLAG_KEY = 'gunz_app_just_updated_version';
const CHECK_INTERVAL_MS = 5 * 60 * 1000; // Check every 5 minutes while open

interface RemoteVersionPayload {
  buildId?: string;
  builtAt?: string;
}

let initialized = false;
let activeRegistration: ServiceWorkerRegistration | null = null;
let updateSwFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
let isUpdating = false;
let hadInitialController = false;

export function getCurrentBuildId(): string {
  return typeof __APP_BUILD_ID__ !== 'undefined' ? String(__APP_BUILD_ID__) : 'dev';
}

export function getCurrentBuiltAt(): string {
  return typeof __APP_BUILT_AT__ !== 'undefined' ? String(__APP_BUILT_AT__) : '';
}

export async function clearBrowserCaches(): Promise<number> {
  if (typeof window === 'undefined' || !('caches' in window)) return 0;
  try {
    const names = await caches.keys();
    await Promise.all(names.map((name) => caches.delete(name)));
    return names.length;
  } catch {
    return 0;
  }
}

export function consumeJustUpdatedVersion(): string | null {
  try {
    const ver = sessionStorage.getItem(UPDATED_FLAG_KEY);
    if (ver) {
      sessionStorage.removeItem(UPDATED_FLAG_KEY);
      return ver;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function reloadFreshUrl() {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('_upd', String(Date.now()));
    window.location.replace(url.toString());
  } catch {
    window.location.reload();
  }
}

function stripReloadParamFromAddressBar() {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('_upd')) {
      url.searchParams.delete('_upd');
      window.history.replaceState({}, '', url.toString());
    }
  } catch {
    // ignore
  }
}

async function applyUpdateAndReload(targetBuildId: string, forceReload = true): Promise<void> {
  if (isUpdating) return;
  const guardKey = `gunz_auto_upd_guard_${targetBuildId}`;

  // Prevent infinite reload loops if a CDN edge still serves an older HTML briefly
  try {
    if (targetBuildId && targetBuildId !== 'manual' && sessionStorage.getItem(guardKey)) {
      return;
    }
    if (targetBuildId && targetBuildId !== 'manual') {
      sessionStorage.setItem(guardKey, '1');
    }
    sessionStorage.setItem(UPDATED_FLAG_KEY, targetBuildId || 'latest');
    if (targetBuildId && targetBuildId !== 'manual') {
      localStorage.setItem(BUILD_STORAGE_KEY, targetBuildId);
    }
  } catch {
    // ignore storage errors
  }

  isUpdating = true;

  try {
    // 1. Clear all Cache Storage entries (preserves user login, Firebase auth, and localStorage data!)
    await clearBrowserCaches();

    // 2. Ask waiting Service Worker to take over immediately
    if (activeRegistration) {
      try {
        await activeRegistration.update();
      } catch {
        // ignore offline errors
      }
      if (activeRegistration.waiting) {
        activeRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
    }

    if (updateSwFn) {
      try {
        await updateSwFn(true);
        return;
      } catch {
        // fall through to manual reload
      }
    }
  } finally {
    if (forceReload) {
      reloadFreshUrl();
    } else {
      isUpdating = false;
    }
  }
}

async function fetchRemoteVersion(): Promise<RemoteVersionPayload | null> {
  const baseUrl = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
  const candidates = [`${baseUrl}version.json?t=${Date.now()}`, `/api/app/version?t=${Date.now()}`];

  for (const endpoint of candidates) {
    try {
      const resp = await fetch(endpoint, { cache: 'no-store' });
      if (!resp.ok) continue;
      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) continue;
      const data = (await resp.json()) as RemoteVersionPayload;
      if (data && typeof data.buildId === 'string' && data.buildId.trim()) {
        return data;
      }
    } catch {
      // try next candidate
    }
  }
  return null;
}

export async function checkForAppUpdate(): Promise<boolean> {
  if (typeof window === 'undefined' || !navigator.onLine || isUpdating) return false;

  // Trigger native Service Worker script update check first
  if (activeRegistration) {
    activeRegistration.update().catch(() => {});
  }

  const currentBuild = getCurrentBuildId();
  if (!currentBuild || currentBuild === 'dev') {
    return false;
  }

  const remote = await fetchRemoteVersion();
  if (!remote?.buildId || remote.buildId === 'dev') {
    return false;
  }

  if (remote.buildId !== currentBuild) {
    await applyUpdateAndReload(remote.buildId, true);
    return true;
  }

  try {
    const storedBuild = localStorage.getItem(BUILD_STORAGE_KEY);
    if (storedBuild !== currentBuild) {
      // Clean stale Cache Storage once right after a new build landed
      if (storedBuild) {
        await clearBrowserCaches();
      }
      localStorage.setItem(BUILD_STORAGE_KEY, currentBuild);
    }
  } catch {
    // ignore storage errors
  }

  return false;
}

export async function manualClearCacheAndUpdate(): Promise<{
  clearedCaches: number;
  reloading: boolean;
}> {
  const clearedCaches = await clearBrowserCaches();
  if (activeRegistration) {
    try {
      await activeRegistration.update();
      if (activeRegistration.waiting) {
        activeRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
    } catch {
      // ignore
    }
  }
  // Clear version reload guards so manual refresh always fetches the latest assets
  try {
    Object.keys(sessionStorage).forEach((k) => {
      if (k.startsWith('gunz_auto_upd_guard_')) {
        sessionStorage.removeItem(k);
      }
    });
    sessionStorage.setItem(UPDATED_FLAG_KEY, 'manual');
  } catch {
    // ignore
  }

  window.setTimeout(() => {
    reloadFreshUrl();
  }, 150);

  return { clearedCaches, reloading: true };
}

export function initAutoUpdater() {
  if (typeof window === 'undefined' || initialized) return;
  initialized = true;

  stripReloadParamFromAddressBar();

  const currentBuild = getCurrentBuildId();
  if (currentBuild && currentBuild !== 'dev') {
    try {
      const prevBuild = localStorage.getItem(BUILD_STORAGE_KEY);
      if (prevBuild && prevBuild !== currentBuild) {
        // Fresh bundle detected on startup — purge old Cache Storage immediately
        clearBrowserCaches().catch(() => {});
      }
      localStorage.setItem(BUILD_STORAGE_KEY, currentBuild);
    } catch {
      // ignore
    }
  }

  if ('serviceWorker' in navigator) {
    hadInitialController = Boolean(navigator.serviceWorker.controller);

    // When a newly installed Service Worker takes control, purge old caches and reload silently
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadInitialController) {
        hadInitialController = true;
        return;
      }
      if (!isUpdating) {
        isUpdating = true;
        clearBrowserCaches()
          .catch(() => {})
          .finally(() => {
            try {
              sessionStorage.setItem(UPDATED_FLAG_KEY, getCurrentBuildId());
            } catch {
              // ignore
            }
            reloadFreshUrl();
          });
      }
    });

    updateSwFn = registerSW({
      immediate: true,
      onNeedRefresh() {
        // Immediately clear cache and activate new SW without requiring manual popup clicks
        applyUpdateAndReload(`sw_${Date.now()}`, true).catch(() => {});
      },
      onRegisteredSW(_swUrl, registration) {
        activeRegistration = registration || null;
        if (registration) {
          // Check immediately once registered
          registration.update().catch(() => {});
        }
      },
      onRegisterError() {
        // ignore SW registration failure in restricted preview frames
      },
    });
  }

  // Initial version check right after boot
  window.setTimeout(() => {
    checkForAppUpdate().catch(() => {});
  }, 1500);

  // Periodic background check for long-running open tabs / installed APKs
  window.setInterval(() => {
    checkForAppUpdate().catch(() => {});
  }, CHECK_INTERVAL_MS);

  // Check immediately whenever user brings the installed APK back to the foreground
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkForAppUpdate().catch(() => {});
    }
  });

  // Check immediately when network reconnects
  window.addEventListener('online', () => {
    checkForAppUpdate().catch(() => {});
  });
}
