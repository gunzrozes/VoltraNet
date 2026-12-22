import { authorizedFetch } from './utils';

export interface GeneratedPwaIcons {
  icon192: string;
  icon512: string;
  maskable512: string;
  apple180: string;
}

export interface PwaBrandingSyncResult {
  success: boolean;
  meta?: {
    appName: string;
    shortName: string;
    hasCustomIcons: boolean;
    version: number;
  };
  error?: string;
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
  if (hasCustom && version) {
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
    upsertLink('icon', logoUrl.trim(), { sizes: '192x192' });
    upsertLink('apple-touch-icon', logoUrl.trim());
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

export async function fetchServerPwaMeta(): Promise<PwaBrandingSyncResult['meta'] | null> {
  try {
    const resp = await fetch(`/api/pwa/meta?t=${Date.now()}`, { cache: 'no-store' });
    if (!resp.ok) return null;
    const json = (await resp.json()) as { success?: boolean; meta?: PwaBrandingSyncResult['meta'] };
    if (json?.success && json.meta) {
      return json.meta;
    }
  } catch {
    // ignore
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

  const resp = await authorizedFetch('/api/pwa/branding', sessionToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  const json = (await resp.json().catch(() => ({}))) as PwaBrandingSyncResult;
  if (!resp.ok || !json.success) {
    throw new Error(json.error || `Gagal memperbarui ikon aplikasi (HTTP ${resp.status}).`);
  }

  await clearManifestCacheStorage();
  if (typeof window !== 'undefined' && json.meta) {
    window.dispatchEvent(new CustomEvent('gunz-pwa-branding-updated', { detail: json.meta }));
  }
  return json;
}
