export type ActivityCategory = 'client' | 'ticket' | 'finance' | 'network' | 'system';

export interface ActivityEntry {
  id: string;
  category: ActivityCategory;
  title: string;
  detail?: string;
  timestamp: number;
}

const STORAGE_KEY = 'gunz_activity_log_v1';
const MAX_ENTRIES = 60;
const EVENT_NAME = 'gunz:activity-log-updated';

export function readActivityLog(): ActivityEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is ActivityEntry =>
        Boolean(x && typeof x.id === 'string' && typeof x.title === 'string' && typeof x.timestamp === 'number')
    );
  } catch {
    return [];
  }
}

export function logActivity(category: ActivityCategory, title: string, detail?: string): void {
  try {
    const current = readActivityLog();
    const entry: ActivityEntry = {
      id: `ACT-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      category,
      title,
      detail,
      timestamp: Date.now(),
    };
    const next = [entry, ...current].slice(0, MAX_ENTRIES);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(EVENT_NAME));
  } catch {
    // ignore storage quota or restricted browsing errors
  }
}

export function clearActivityLog(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
    window.dispatchEvent(new CustomEvent(EVENT_NAME));
  } catch {
    // ignore
  }
}

export function subscribeActivityLog(callback: () => void): () => void {
  const handler = () => callback();
  window.addEventListener(EVENT_NAME, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(EVENT_NAME, handler);
    window.removeEventListener('storage', handler);
  };
}

export function formatRelativeTimeID(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 45) return 'Baru saja';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} jam lalu`;
  const d = new Date(timestamp);
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
}
