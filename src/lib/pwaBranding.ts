import { authorizedFetch } from './utils';

export interface GeneratedPwaIcons {
  icon192: string;
  icon512: string;
  maskable512: string;
  apple180: string;
}

export interface PwaBrandingSyncResult {
  success: boolean;
  mode?: 'server' | 'local';
  meta?: {
    appName: string;
    shortName: string;
    hasCustomIcons: boolean;
    version: number;
  };
  error?: string;
}

let serverBrandingApiAvailable: boolean | null = null;

export function isServerBrandingApiAvailable(): boolean | null {
  return serverBrandingApiAvailable;
}

function deriveShortNameClient(appName: string): string {
  const clean = String(appName || 'GUNZ ISP').replace(/\s+/g, ' ').trim();
  if (!clean) return 'GUNZ ISP';
  if (clean.length <= 12) return clean;
  const parts = clean.split(' ');
  let acc = '';
  for (const part of parts) {
    const next = acc ? `${acc} ${part}` : part;
    if (next.length <= 12) acc = next;
    else break;
  }
  return acc || clean.slice(0, 12).trim();
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memuat gambar logo untuk ikon aplikasi.'));
    img.src = src;
  });
}

function renderIconDataUrl(
  img: HTMLImageElement,
  size: number,
  paddingRatio: number,
  backgroundColor = '#ffffff'
): string {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas tidak didukung oleh browser ini.');
  }

  // Solid full-bleed background prevents black transparency on iOS and ugly cutouts on Android masks
  ctx.fillStyle = backgroundColor;
  ctx.fillRect(0, 0, size, size);

  const safeArea = size * (1 - paddingRatio * 2);
  const natW = img.naturalWidth || img.width || size;
  const natH = img.naturalHeight || img.height || size;
  const scale = Math.min(safeArea / Math.max(natW, 1), safeArea / Math.max(natH, 1));
  const drawW = Math.max(1, Math.round(natW * scale));
  const drawH = Math.max(1, Math.round(natH * scale));
  const offsetX = Math.round((size - drawW) / 2);
  const offsetY = Math.round((size - drawH) / 2);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);

  return canvas.toDataURL('image/png');
}

export async function generatePwaIconSet(logoUrl: string): Promise<GeneratedPwaIcons> {
  const img = await loadHtmlImage(logoUrl);
  return {
    icon192: renderIconDataUrl(img, 192, 0.08, '#ffffff'),
    icon512: renderIconDataUrl(img, 512, 0.08, '#ffffff'),
    // Android One UI & Pixel launchers crop maskable icons into squircles/circles (keep 16% safe margin)
    maskable512: renderIconDataUrl(img, 512, 0.16, '#ffffff'),
    // iOS Safari apple-touch-icon (180x180 opaque PNG)
    apple180: renderIconDataUrl(img, 180, 0.1, '#ffffff'),
  };
}

export async function downloadGeneratedPwaIcon(
  logoUrl: string,
  kind: '192' | '512' | 'maskable' | 'apple'
): Promise<void> {
  const icons = await generatePwaIconSet(logoUrl);
  const map: Record<typeof kind, { dataUrl: string; filename: string }> = {
    '192': { dataUrl: icons.icon192, filename: 'pwa-192x192.png' },
    '512': { dataUrl: icons.icon512, filename: 'pwa-512x512.png' },
    maskable: { dataUrl: icons.maskable512, filename: 'pwa-maskable-512x512.png' },
    apple: { dataUrl: icons.apple180, filename: 'apple-touch-icon.png' },
  };
  const target = map[kind];
  const a = document.createElement('a');
  a.href = target.dataUrl;
  a.download = target.filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function upsertLink(rel: string, href: string, extra?: Record<string, string>) {
  if (typeof document === 'undefined') return;
  const selector = extra?.sizes
    ? `link[rel="${rel}"][sizes="${extra.sizes}"]`
    : `link[rel="${rel}"]`;
  let el = document.querySelector<HTMLLinkElement>(selector);
  if (!el) {
    el = document.createElement('link');
    el.rel = rel;
    if (extra) {
      Object.entries(extra).forEach(([k, v]) => el?.setAttribute(k, v));
    }
    document.head.appendChild(el);
  }
  if (el.getAttribute('href') !== href) {
    el.setAttribute('href', href);
  }
  if (extra?.type) {
    el.setAttribute('type', extra.type);
  }
}

export function applyClientHeadBranding(
  appName: string,
  logoUrl: string,
  version?: number
) {
  if (typeof document === 'undefined') return;

  const cleanName = (appName || 'GUNZ Billing Enterprise').trim();
  if (cleanName) {
    document.title = cleanName;
    const appleTitle = document.querySelector<HTMLMetaElement>(
      'meta[name="apple-mobile-web-app-title"]'
    );
    if (appleTitle) {
      appleTitle.setAttribute('content', cleanName.slice(0, 12).trim());
    }
  }

  const hasCustom = Boolean(logoUrl && logoUrl.trim());
  const useServerIcons = hasCustom && Boolean(version) && serverBrandingApiAvailable !== false;

  if (useServerIcons && version) {
    const iconHref = `/api/pwa/icon-192.png?v=${version}`;
    const appleHref = `/api/pwa/apple-touch-icon.png?v=${version}`;

    const svgIcon = document.querySelector<HTMLLinkElement>('link[rel="icon"][type="image/svg+xml"]');
    if (svgIcon) {
      svgIcon.setAttribute('href', iconHref);
      svgIcon.setAttribute('type', 'image/png');
    } else {
      upsertLink('icon', iconHref, { type: 'image/png' });
    }
    upsertLink('icon', iconHref, { sizes: '192x192', type: 'image/png' });
    upsertLink('apple-touch-icon', appleHref);
  } else if (hasCustom) {
    const directHref = logoUrl.trim();
    const svgIcon = document.querySelector<HTMLLinkElement>('link[rel="icon"][type="image/svg+xml"]');
    if (svgIcon) {
      svgIcon.setAttribute('href', directHref);
      svgIcon.removeAttribute('type');
    } else {
      upsertLink('icon', directHref);
    }
    upsertLink('icon', directHref, { sizes: '192x192' });
    upsertLink('apple-touch-icon', directHref);
  } else {
    upsertLink('icon', '/icon.svg', { type: 'image/svg+xml' });
    upsertLink('icon', '/pwa-192x192.png', { sizes: '192x192', type: 'image/png' });
    upsertLink('apple-touch-icon', '/apple-touch-icon.png');
  }

  // Only add manifest link when running without VitePWA injection (e.g., dev server); never mutate an existing link
  if (!document.querySelector('link[rel="manifest"]')) {
    const manifestLink = document.createElement('link');
    manifestLink.rel = 'manifest';
    manifestLink.href = '/manifest.webmanifest';
    document.head.appendChild(manifestLink);
  }
}

async function clearManifestCacheStorage() {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    await caches.delete('pwa-manifest-cache');
  } catch {
    // ignore
  }
}

export async function fetchServerPwaMeta(): Promise<{
  mode: 'server' | 'local';
  meta: NonNullable<PwaBrandingSyncResult['meta']>;
} | null> {
  try {
    const resp = await fetch(`/api/pwa/meta?t=${Date.now()}`, { cache: 'no-store' });
    if (resp.status === 404 || resp.status === 405) {
      serverBrandingApiAvailable = false;
      return null;
    }
    const contentType = resp.headers.get('content-type') || '';
    if (!resp.ok || !contentType.includes('application/json')) {
      if (!contentType.includes('application/json')) {
        serverBrandingApiAvailable = false;
      }
      return null;
    }
    const json = (await resp.json()) as { success?: boolean; meta?: PwaBrandingSyncResult['meta'] };
    if (json?.success && json.meta) {
      serverBrandingApiAvailable = true;
      return { mode: 'server', meta: json.meta };
    }
  } catch {
    // ignore transient offline errors
  }
  return null;
}

export async function syncPwaBrandingToServer(
  appName: string,
  logoUrl: string,
  sessionToken: string | null,
  options?: { clearLogo?: boolean }
): Promise<PwaBrandingSyncResult> {
  const cleanLogo = (logoUrl || '').trim();
  const safeName = (appName || 'GUNZ Billing Enterprise').slice(0, 80);

  const buildLocalFallback = (): PwaBrandingSyncResult => {
    const localMeta = {
      appName: safeName,
      shortName: deriveShortNameClient(safeName),
      hasCustomIcons: !options?.clearLogo && Boolean(cleanLogo),
      version: Date.now(),
    };
    applyClientHeadBranding(safeName, options?.clearLogo ? '' : cleanLogo);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('gunz-pwa-branding-updated', { detail: { ...localMeta, mode: 'local' } })
      );
    }
    return { success: true, mode: 'local', meta: localMeta };
  };

  // Already confirmed this deployment is static hosting without POST /api/pwa/branding
  if (serverBrandingApiAvailable === false) {
    return buildLocalFallback();
  }

  let payload: Record<string, unknown>;
  if (options?.clearLogo) {
    payload = { appName: safeName, clearLogo: true };
  } else if (cleanLogo) {
    payload = {
      appName: safeName,
      icons: await generatePwaIconSet(cleanLogo),
    };
  } else {
    // Never wipe existing custom server icons implicitly during initial mount/hydration
    payload = { appName: safeName };
  }

  let resp: Response;
  try {
    resp = await authorizedFetch('/api/pwa/branding', sessionToken, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  } catch {
    return buildLocalFallback();
  }

  const contentType = resp.headers.get('content-type') || '';
  // Static hosts / read-only proxies return HTTP 405, 404, or HTML instead of JSON API response
  if (resp.status === 405 || resp.status === 404 || (resp.ok && !contentType.includes('application/json'))) {
    serverBrandingApiAvailable = false;
    return buildLocalFallback();
  }

  const json = (await resp.json().catch(() => ({}))) as PwaBrandingSyncResult;
  if (!resp.ok || !json.success) {
    if (!contentType.includes('application/json')) {
      serverBrandingApiAvailable = false;
      return buildLocalFallback();
    }
    throw new Error(json.error || `Gagal memperbarui ikon aplikasi (HTTP ${resp.status}).`);
  }

  serverBrandingApiAvailable = true;
  await clearManifestCacheStorage();
  if (typeof window !== 'undefined' && json.meta) {
    window.dispatchEvent(
      new CustomEvent('gunz-pwa-branding-updated', { detail: { ...json.meta, mode: 'server' } })
    );
  }
  return { ...json, mode: 'server' };
}
