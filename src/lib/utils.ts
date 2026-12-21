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
  return fetch(url, { ...options, headers });
}
