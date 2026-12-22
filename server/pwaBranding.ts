import fs from 'fs';
import path from 'path';

export interface PwaBrandingMeta {
  appName: string;
  shortName: string;
  hasCustomIcons: boolean;
  version: number;
}

const BRANDING_DIR = path.resolve(process.cwd(), '.pwa-branding');
const META_FILE = path.join(BRANDING_DIR, 'meta.json');

export const ALLOWED_PWA_ICONS = new Map<string, string>([
  ['icon-192.png', 'icon-192.png'],
  ['icon-512.png', 'icon-512.png'],
  ['icon-maskable-512.png', 'icon-maskable-512.png'],
  ['apple-touch-icon.png', 'apple-touch-icon.png'],
]);

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_ICON_BYTES = 2 * 1024 * 1024; // 2 MB per icon max

export function deriveShortName(appName: string): string {
  const clean = String(appName || 'GUNZ ISP')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return 'GUNZ ISP';
  if (clean.length <= 12) return clean;
  // Prefer first two short words if they fit <= 12 chars
  const parts = clean.split(' ');
  let acc = '';
  for (const part of parts) {
    const next = acc ? `${acc} ${part}` : part;
    if (next.length <= 12) acc = next;
    else break;
  }
  return acc || clean.slice(0, 12).trim();
}

function ensureBrandingDir() {
  if (!fs.existsSync(BRANDING_DIR)) {
    fs.mkdirSync(BRANDING_DIR, { recursive: true });
  }
}

export function readPwaBrandingMeta(): PwaBrandingMeta {
  try {
    if (fs.existsSync(META_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(META_FILE, 'utf8')) as Partial<PwaBrandingMeta>;
      const hasFiles =
        fs.existsSync(path.join(BRANDING_DIR, 'icon-192.png')) &&
        fs.existsSync(path.join(BRANDING_DIR, 'icon-512.png')) &&
        fs.existsSync(path.join(BRANDING_DIR, 'icon-maskable-512.png'));
      const appName = String(parsed.appName || 'GUNZ Billing Enterprise').slice(0, 80);
      return {
        appName,
        shortName: deriveShortName(String(parsed.shortName || appName)),
        hasCustomIcons: Boolean(parsed.hasCustomIcons && hasFiles),
        version: Number(parsed.version) || Date.now(),
      };
    }
  } catch {
    // fallback default
  }
  return {
    appName: 'GUNZ Billing Enterprise',
    shortName: 'GUNZ ISP',
    hasCustomIcons: false,
    version: 1,
  };
}

function decodeAndValidatePngDataUrl(dataUrl: unknown): Buffer {
  if (typeof dataUrl !== 'string') {
    throw new Error('Data ikon PNG tidak valid.');
  }
  const match = dataUrl.match(/^data:image\/png;base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) {
    throw new Error('Format ikon harus berupa PNG base64.');
  }
  const buf = Buffer.from(match[1], 'base64');
  if (buf.length < 24 || buf.length > MAX_ICON_BYTES) {
    throw new Error('Ukuran ikon PNG tidak valid (maks. 900 KB per ukuran).');
  }
  if (!buf.subarray(0, 8).equals(PNG_MAGIC)) {
    throw new Error('Header file ikon bukan PNG yang valid.');
  }
  return buf;
}

export function savePwaBranding(input: {
  appName?: string;
  clearLogo?: boolean;
  icons?: {
    icon192?: string;
    icon512?: string;
    maskable512?: string;
    apple180?: string;
  };
}): PwaBrandingMeta {
  ensureBrandingDir();
  const prev = readPwaBrandingMeta();
  const appName = String(input.appName || prev.appName || 'GUNZ Billing Enterprise')
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, 80);
  const shortName = deriveShortName(appName);

  let hasCustomIcons = prev.hasCustomIcons;

  if (input.clearLogo) {
    for (const file of ALLOWED_PWA_ICONS.values()) {
      const target = path.join(BRANDING_DIR, file);
      if (fs.existsSync(target)) {
        try {
          fs.unlinkSync(target);
        } catch {
          // ignore
        }
      }
    }
    hasCustomIcons = false;
  } else if (input.icons) {
    const icon192 = decodeAndValidatePngDataUrl(input.icons.icon192);
    const icon512 = decodeAndValidatePngDataUrl(input.icons.icon512);
    const maskable512 = input.icons.maskable512
      ? decodeAndValidatePngDataUrl(input.icons.maskable512)
      : icon512;
    const apple180 = input.icons.apple180
      ? decodeAndValidatePngDataUrl(input.icons.apple180)
      : icon192;

    fs.writeFileSync(path.join(BRANDING_DIR, 'icon-192.png'), icon192);
    fs.writeFileSync(path.join(BRANDING_DIR, 'icon-512.png'), icon512);
    fs.writeFileSync(path.join(BRANDING_DIR, 'icon-maskable-512.png'), maskable512);
    fs.writeFileSync(path.join(BRANDING_DIR, 'apple-touch-icon.png'), apple180);
    hasCustomIcons = true;
  }

  const nextMeta: PwaBrandingMeta = {
    appName: appName || 'GUNZ Billing Enterprise',
    shortName,
    hasCustomIcons,
    version: Date.now(),
  };
  fs.writeFileSync(META_FILE, JSON.stringify(nextMeta, null, 2), 'utf8');
  return nextMeta;
}

export function getCustomPwaIconPath(iconKey: string): string | null {
  const safeName = ALLOWED_PWA_ICONS.get(iconKey);
  if (!safeName) return null;
  const fullPath = path.join(BRANDING_DIR, safeName);
  return fs.existsSync(fullPath) ? fullPath : null;
}

export function buildDynamicManifest() {
  const meta = readPwaBrandingMeta();
  const v = meta.version;

  const icons = meta.hasCustomIcons
    ? [
        {
          src: `/api/pwa/icon-192.png?v=${v}`,
          sizes: '192x192',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: `/api/pwa/icon-512.png?v=${v}`,
          sizes: '512x512',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: `/api/pwa/icon-maskable-512.png?v=${v}`,
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ]
    : [
        {
          src: '/pwa-192x192.png',
          sizes: '192x192',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: '/pwa-512x512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: '/pwa-maskable-512x512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ];

  return {
    id: '/',
    name: meta.appName,
    short_name: meta.shortName,
    description:
      'Platform Billing ISP & Manajemen MikroTik dengan Peta GIS ODP, Invoice QRIS Dinamis, Broadcast WA, dan Sinkronisasi Cloud.',
    theme_color: '#2563eb',
    background_color: '#0f172a',
    display: 'standalone',
    orientation: 'any',
    start_url: '/',
    scope: '/',
    lang: 'id',
    icons,
  };
}
