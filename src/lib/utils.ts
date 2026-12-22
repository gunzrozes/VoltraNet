import { auth } from './firebase';
import { ClientRecord, LIST_BULAN } from '../types/billing';

export function formatPhoneID(phone?: string): string {
  if (!phone) return '';
  const cleaned = phone.replace(/\D/g, '');
  if (cleaned.startsWith('0')) return '62' + cleaned.slice(1);
  if (cleaned.startsWith('8')) return '62' + cleaned;
  return cleaned;
}

export function getUnpaidMonthsUntilNow(client: ClientRecord): string[] {
  const currentYear = new Date().getFullYear();
  const currentMonthIdx = new Date().getMonth();
  const clientYear = parseInt(client.period, 10) || currentYear;
  let limitIdx = -1;
  if (clientYear < currentYear) limitIdx = 11;
  else if (clientYear === currentYear) limitIdx = currentMonthIdx;

  const unpaid: string[] = [];
  for (let i = 0; i <= limitIdx; i++) {
    const m = LIST_BULAN[i];
    if (!client.months || client.months[m] !== 'Lunas') {
      unpaid.push(m);
    }
  }
  return unpaid;
}

export function getJatuhTempoStr(tgl?: string): string {
  if (!tgl) return '-';
  const dt = new Date(tgl);
  if (Number.isNaN(dt.getTime())) return '-';
  return String(dt.getDate()).padStart(2, '0');
}

export function formatTanggalTampil(tgl?: string): string {
  if (!tgl || tgl === '-') return '-';
  const d = new Date(tgl);
  if (Number.isNaN(d.getTime())) return tgl;
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

export function autoGenerateClientId(name: string, ip: string): string {
  const cleanName = name.trim().replace(/[^a-zA-Z0-9]/g, '');
  const cleanIp = ip.trim();
  if (!cleanName || !cleanIp) return '';
  const parts = cleanIp.split('.');
  const lastOctet = parts[parts.length - 1];
  if (parts.length === 4 && lastOctet !== '' && !Number.isNaN(Number(lastOctet))) {
    return `${cleanName}-${lastOctet}`;
  }
  return `${cleanName}-${cleanIp.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 6) || '01'}`;
}

export function calculateProrata(tglStr: string, fullPrice: number): {
  price: number;
  activeDays: number;
  totalDays: number;
} | null {
  if (!tglStr || !fullPrice || fullPrice <= 0) return null;
  const tgl = new Date(tglStr);
  if (Number.isNaN(tgl.getTime())) return null;
  const totalDays = new Date(tgl.getFullYear(), tgl.getMonth() + 1, 0).getDate();
  const activeDays = totalDays - tgl.getDate() + 1;
  const price = Math.round((activeDays / totalDays) * fullPrice);
  return { price, activeDays, totalDays };
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
}

export function formatRupiah(val: number): string {
  return `Rp ${(Number(val) || 0).toLocaleString('id-ID')}`;
}

export function isNightTimeForAutoDark(date = new Date()): boolean {
  const hour = date.getHours();
  return hour >= 18 || hour < 6;
}

export async function getApiAuthToken(sessionToken: string | null): Promise<string | null> {
  if (auth.currentUser) {
    try {
      return await auth.currentUser.getIdToken();
    } catch {
      return sessionToken;
    }
  }
  return sessionToken;
}

export async function authorizedFetch(
  url: string,
  sessionToken: string | null,
  options: RequestInit = {}
): Promise<Response> {
  const token = await getApiAuthToken(sessionToken);
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  return fetch(url, {
    cache: url.startsWith('/api/') ? 'no-store' : options.cache,
    ...options,
    headers,
  });
}

export async function safeParseJsonResponse<T = Record<string, unknown>>(
  resp: Response,
  fallbackError = 'Gagal membaca respons dari server.'
): Promise<T> {
  const contentType = resp.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    const isGitHubPages = host.endsWith('.github.io');
    if (isGitHubPages) {
      throw new Error(
        `GitHub Pages (${host}) hanya menjalankan website statis tanpa server backend (HTTP ${resp.status}). Untuk memakai fitur AI & MikroTik, buka aplikasi lewat URL Publish AI Studio atau hosting Node.js.`
      );
    }
    throw new Error(
      `Server backend mengembalikan HTML (HTTP ${resp.status} pada ${host || 'host ini'}). Jika Anda membuka versi statis atau SW lama masih aktif, coba muat ulang paksa (Ctrl+Shift+R) atau buka lewat URL Publish aplikasi.`
    );
  }
  const text = await resp.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(fallbackError);
  }
}

export async function compressImageToDataUrl(
  file: File,
  maxSize = 256,
  maxDataUrlLength = 140000
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('File harus berupa gambar (PNG, JPG, WebP, atau SVG).');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Ukuran file logo maksimal 5 MB.');
  }

  const isSvg = file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg');

  const loadImage = (src: string): Promise<HTMLImageElement> =>
    new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () =>
        reject(new Error('File gambar tidak dapat dibaca. Gunakan PNG, JPG, WebP, atau SVG.'));
      img.src = src;
    });

  let objectUrl = '';
  try {
    if (isSvg) {
      const svgText = await file.text();
      const svgBlob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
      objectUrl = URL.createObjectURL(svgBlob);
    } else {
      objectUrl = URL.createObjectURL(file);
    }

    const img = await loadImage(objectUrl);
    const natW = img.naturalWidth || img.width || maxSize;
    const natH = img.naturalHeight || img.height || maxSize;

    const sizes = Array.from(
      new Set([maxSize, 224, 192, 160, 128, 96].filter((s) => s <= Math.max(maxSize, 96)))
    ).sort((a, b) => b - a);

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser tidak mendukung pemrosesan gambar.');
    }

    let bestCandidate = '';

    for (const target of sizes) {
      const scale = Math.min(1, target / Math.max(natW, natH, 1));
      const width = Math.max(1, Math.round(natW * scale));
      const height = Math.max(1, Math.round(natH * scale));
      canvas.width = width;
      canvas.height = height;

      // 1) Try WebP (preserves transparency, much smaller than PNG)
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      for (const quality of [0.9, 0.8, 0.68, 0.56]) {
        const webpUrl = canvas.toDataURL('image/webp', quality);
        if (webpUrl.startsWith('data:image/webp') && webpUrl.length <= maxDataUrlLength) {
          return webpUrl;
        }
        if (!bestCandidate || webpUrl.length < bestCandidate.length) {
          bestCandidate = webpUrl;
        }
      }

      // 2) Try PNG if compact (ideal for crisp flat vector logos)
      const pngUrl = canvas.toDataURL('image/png');
      if (pngUrl.length <= maxDataUrlLength) {
        return pngUrl;
      }

      // 3) Fallback JPEG with clean white background (for high-detail photos)
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      for (const quality of [0.86, 0.72, 0.58]) {
        const jpegUrl = canvas.toDataURL('image/jpeg', quality);
        if (jpegUrl.length <= maxDataUrlLength) {
          return jpegUrl;
        }
        if (!bestCandidate || jpegUrl.length < bestCandidate.length) {
          bestCandidate = jpegUrl;
        }
      }
    }

    if (bestCandidate && bestCandidate.length <= maxDataUrlLength) {
      return bestCandidate;
    }

    throw new Error(
      'Ukuran logo terlalu kompleks untuk disimpan. Gunakan file logo yang lebih sederhana (PNG/SVG/JPG < 1 MB).'
    );
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

export function extractRecordYear(raw?: string | null): string {
  const s = String(raw || '').trim();
  const match = s.match(/(?:^|\D)(20\d{2}|19\d{2})(?:\D|$)/);
  return match ? match[1] : '';
}
