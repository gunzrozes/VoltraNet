import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  BarChart3,
  CornerDownLeft,
  Globe,
  Headset,
  LayoutDashboard,
  Megaphone,
  Moon,
  Palette,
  QrCode,
  RefreshCw,
  Search,
  Send,
  Settings,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { ClientRecord, TabId, TicketRecord } from '../types/billing';
import { formatPhoneID, formatRupiah, getUnpaidMonthsUntilNow } from '../lib/utils';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  clients: ClientRecord[];
  tickets: TicketRecord[];
  portalBaseUrl: string;
  isDarkActive: boolean;
  onNavigateTab: (tab: TabId) => void;
  onRefreshTelemetry: () => void;
  onToggleDark: () => void;
  onOpenPortalGlobal: () => void;
  notify: (type: 'success' | 'error' | 'info' | 'warning', text: string) => void;
}

interface PaletteItem {
  id: string;
  group: 'Navigasi' | 'Aksi Cepat' | 'Pelanggan' | 'Tiket Gangguan';
  title: string;
  subtitle?: string;
  badge?: string;
  badgeTone?: 'emerald' | 'rose' | 'amber' | 'blue' | 'slate';
  icon: React.ReactNode;
  onSelect: () => void;
  secondaryAction?: {
    label: string;
    icon: React.ReactNode;
    onClick: (e: React.MouseEvent) => void;
  };
}

const BADGE_CLASSES: Record<NonNullable<PaletteItem['badgeTone']>, string> = {
  emerald: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10',
  rose: 'text-rose-600 dark:text-rose-400 bg-rose-500/10',
  amber: 'text-amber-600 dark:text-amber-400 bg-amber-500/10',
  blue: 'text-blue-600 dark:text-blue-400 bg-blue-500/10',
  slate: 'text-slate-600 dark:text-slate-400 bg-slate-500/10',
};

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  clients,
  tickets,
  portalBaseUrl,
  isDarkActive,
  onNavigateTab,
  onRefreshTelemetry,
  onToggleDark,
  onOpenPortalGlobal,
  notify,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
      return () => window.clearTimeout(timer);
    }
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();

    const navItems: PaletteItem[] = [
      {
        id: 'nav-dashboard',
        group: 'Navigasi',
        title: 'Dashboard Operasional',
        subtitle: 'Monitoring MikroTik, grafik trafik, KPI & peta ODP',
        icon: <LayoutDashboard className="w-4 h-4 text-blue-500" />,
        onSelect: () => onNavigateTab('dashboard'),
      },
      {
        id: 'nav-pelanggan',
        group: 'Navigasi',
        title: 'Database Klien',
        subtitle: 'Tabel Google Sheets A–Z, edit paket & status bayar',
        icon: <Users className="w-4 h-4 text-indigo-500" />,
        onSelect: () => onNavigateTab('pelanggan'),
      },
      {
        id: 'nav-broadcast',
        group: 'Navigasi',
        title: 'Broadcast & Isolir',
        subtitle: 'Template WA massal, antrean kirim & script auto-isolir',
        icon: <Megaphone className="w-4 h-4 text-emerald-500" />,
        onSelect: () => onNavigateTab('broadcast'),
      },
      {
        id: 'nav-ticketing',
        group: 'Navigasi',
        title: 'Tiket Gangguan',
        subtitle: 'Laporan teknis & update perbaikan pelanggan',
        icon: <Headset className="w-4 h-4 text-rose-500" />,
        onSelect: () => onNavigateTab('ticketing'),
      },
      {
        id: 'nav-laporan',
        group: 'Navigasi',
        title: 'Keuangan & ROI',
        subtitle: 'Laporan laba-rugi, piutang, pengeluaran & estimator ROI',
        icon: <BarChart3 className="w-4 h-4 text-amber-500" />,
        onSelect: () => onNavigateTab('laporan'),
      },
      {
        id: 'nav-brosur',
        group: 'Navigasi',
        title: 'Brosur Studio HD',
        subtitle: 'Desain brosur promosi ISP 3D dengan QR daftar',
        icon: <Palette className="w-4 h-4 text-purple-500" />,
        onSelect: () => onNavigateTab('brosur'),
      },
      {
        id: 'nav-pengaturan',
        group: 'Navigasi',
        title: 'Pengaturan Sistem',
        subtitle: 'MikroTik, QRIS, logo, Google Sheets & backup cloud',
        icon: <Settings className="w-4 h-4 text-slate-500" />,
        onSelect: () => onNavigateTab('pengaturan'),
      },
    ];

    const quickActions: PaletteItem[] = [
      {
        id: 'act-sync',
        group: 'Aksi Cepat',
        title: 'Sinkronisasi Telemetri MikroTik',
        subtitle: 'Ambil data terbaru CPU, RAM, trafik & status user',
        icon: <RefreshCw className="w-4 h-4 text-blue-500" />,
        onSelect: () => {
          onRefreshTelemetry();
          notify('info', 'Menyegarkan telemetri MikroTik...');
        },
      },
      {
        id: 'act-theme',
        group: 'Aksi Cepat',
        title: isDarkActive ? 'Ubah ke Mode Terang' : 'Ubah ke Mode Gelap',
        subtitle: 'Ganti kontras tampilan untuk siang/malam',
        icon: isDarkActive ? (
          <Sun className="w-4 h-4 text-amber-400" />
        ) : (
          <Moon className="w-4 h-4 text-slate-600" />
        ),
        onSelect: () => onToggleDark(),
      },
      {
        id: 'act-portal',
        group: 'Aksi Cepat',
        title: 'Buka Portal Mandiri Pelanggan',
        subtitle: 'Pratinjau halaman tagihan & QRIS versi pelanggan',
        icon: <Globe className="w-4 h-4 text-emerald-500" />,
        onSelect: () => onOpenPortalGlobal(),
      },
      {
        id: 'act-copy-portal',
        group: 'Aksi Cepat',
        title: 'Salin Link Portal Global',
        subtitle: `${portalBaseUrl}?portal=client`,
        icon: <QrCode className="w-4 h-4 text-indigo-500" />,
        onSelect: () => {
          navigator.clipboard?.writeText(`${portalBaseUrl}?portal=client`);
          notify('success', 'Link Portal Global disalin!');
        },
      },
    ];

    const clientItems: PaletteItem[] = clients
      .filter((c) => {
        if (!q) return false; // show clients when searching, or top 4 if empty
        return (
          c.name.toLowerCase().includes(q) ||
          c.id.toLowerCase().includes(q) ||
          c.ip.toLowerCase().includes(q) ||
          (c.wa || '').toLowerCase().includes(q) ||
          (c.package || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 8)
      .map((c) => {
        const unpaid = getUnpaidMonthsUntilNow(c);
        const totalDebt = unpaid.length * (Number(c.price) || 0);
        const portalLink = `${portalBaseUrl}?portal=client&id=${encodeURIComponent(c.id)}`;
        return {
          id: `client-${c.id}`,
          group: 'Pelanggan',
          title: c.name,
          subtitle: `${c.id} · ${c.ip} · ${c.package}`,
          badge: unpaid.length === 0 ? 'LUNAS' : `Nunggak ${unpaid.length} Bln`,
          badgeTone: unpaid.length === 0 ? 'emerald' : 'rose',
          icon: <Users className="w-4 h-4 text-blue-500" />,
          onSelect: () => {
            navigator.clipboard?.writeText(portalLink);
            onNavigateTab('pelanggan');
            notify('info', `Membuka Database Klien — link portal ${c.name} disalin.`);
          },
          secondaryAction: c.wa?.trim()
            ? {
                label: 'WA',
                icon: <Send className="w-3 h-3" />,
                onClick: (e) => {
                  e.stopPropagation();
                  const msg =
                    unpaid.length > 0
                      ? `Halo Bpk/Ibu *${c.name}*, tagihan internet *${c.package}* (${unpaid.join(', ')}) sebesar *${formatRupiah(totalDebt)}*. Cek invoice & QRIS: ${portalLink}`
                      : `Halo Bpk/Ibu *${c.name}*, terima kasih telah berlangganan *${c.package}*. Link portal: ${portalLink}`;
                  const a = document.createElement('a');
                  a.href = `https://api.whatsapp.com/send?phone=${formatPhoneID(c.wa)}&text=${encodeURIComponent(msg)}`;
                  a.target = '_blank';
                  a.rel = 'noopener noreferrer';
                  a.click();
                  onClose();
                },
              }
            : undefined,
        };
      });

    const ticketItems: PaletteItem[] = tickets
      .filter((t) => {
        if (!q) return false;
        return (
          t.ticketId.toLowerCase().includes(q) ||
          t.clientName.toLowerCase().includes(q) ||
          t.jenisKeluhan.toLowerCase().includes(q) ||
          t.keterangan.toLowerCase().includes(q)
        );
      })
      .slice(0, 5)
      .map((t) => ({
        id: `ticket-${t.ticketId}`,
        group: 'Tiket Gangguan',
        title: `${t.ticketId} — ${t.clientName}`,
        subtitle: `${t.jenisKeluhan} · ${t.tglLapor}`,
        badge: t.status,
        badgeTone: t.status === 'Selesai' ? 'emerald' : t.status === 'Dikerjakan' ? 'blue' : 'amber',
        icon: <Headset className="w-4 h-4 text-rose-500" />,
        onSelect: () => onNavigateTab('ticketing'),
      }));

    const filterStatic = (list: PaletteItem[]) => {
      if (!q) return list;
      return list.filter(
        (i) =>
          i.title.toLowerCase().includes(q) ||
          (i.subtitle || '').toLowerCase().includes(q)
      );
    };

    const previewClients: PaletteItem[] =
      !q && clients.length > 0
        ? clients.slice(0, 3).map((c) => {
            const unpaid = getUnpaidMonthsUntilNow(c);
            const portalLink = `${portalBaseUrl}?portal=client&id=${encodeURIComponent(c.id)}`;
            return {
              id: `client-top-${c.id}`,
              group: 'Pelanggan',
              title: c.name,
              subtitle: `${c.id} · ${c.ip} · ${c.package}`,
              badge: unpaid.length === 0 ? 'LUNAS' : `Nunggak ${unpaid.length} Bln`,
              badgeTone: unpaid.length === 0 ? 'emerald' : 'rose',
              icon: <Users className="w-4 h-4 text-blue-500" />,
              onSelect: () => {
                navigator.clipboard?.writeText(portalLink);
                onNavigateTab('pelanggan');
                notify('info', `Membuka Database Klien — link portal ${c.name} disalin.`);
              },
            };
          })
        : [];

    return [
      ...clientItems,
      ...ticketItems,
      ...filterStatic(navItems),
      ...filterStatic(quickActions),
      ...previewClients,
    ];
  }, [
    query,
    clients,
    tickets,
    portalBaseUrl,
    isDarkActive,
    onNavigateTab,
    onRefreshTelemetry,
    onToggleDark,
    onOpenPortalGlobal,
    onClose,
    notify,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0));
      } else if (e.key === 'Enter' && items[activeIndex]) {
        e.preventDefault();
        items[activeIndex].onSelect();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, items, activeIndex, onClose]);

  useEffect(() => {
    const el = listRef.current?.querySelector(`[data-palette-idx="${activeIndex}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const grouped = useMemo(() => {
    const map = new Map<PaletteItem['group'], Array<{ item: PaletteItem; flatIndex: number }>>();
    items.forEach((item, flatIndex) => {
      const list = map.get(item.group) || [];
      list.push({ item, flatIndex });
      map.set(item.group, list);
    });
    return Array.from(map.entries());
  }, [items]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-[70] bg-slate-950/65 backdrop-blur-sm flex items-start justify-center p-3 sm:p-6 pt-[8dvh] sm:pt-[12dvh] overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Pencarian cepat aplikasi"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -8 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="w-full max-w-xl theme-card border theme-border rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[80dvh]"
          >
            {/* Search Header */}
            <div className="flex items-center gap-3 px-4 py-3.5 border-b theme-border">
              <Search className="w-4.5 h-4.5 text-blue-500 shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari pelanggan, IP, tiket, menu, atau aksi cepat..."
                className="flex-1 min-w-0 bg-transparent text-sm font-medium focus:outline-none placeholder:text-slate-400"
              />
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg theme-text-muted hover:bg-slate-500/10 cursor-pointer shrink-0"
                aria-label="Tutup pencarian cepat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Results */}
            <div ref={listRef} className="flex-1 overflow-y-auto p-2 space-y-3">
              {grouped.length === 0 ? (
                <div className="py-10 text-center space-y-1.5">
                  <Search className="w-7 h-7 mx-auto theme-text-muted opacity-50" />
                  <p className="text-xs font-bold theme-text-muted">
                    Tidak ada hasil untuk &ldquo;{query}&rdquo;
                  </p>
                </div>
              ) : (
                grouped.map(([group, entries]) => (
                  <div key={group} className="space-y-1">
                    <p className="px-3 pt-1 text-[10px] font-bold uppercase tracking-wider theme-text-muted">
                      {group}
                    </p>
                    {entries.map(({ item, flatIndex }) => {
                      const active = flatIndex === activeIndex;
                      return (
                        <div
                          key={item.id}
                          data-palette-idx={flatIndex}
                          onMouseEnter={() => setActiveIndex(flatIndex)}
                          onClick={() => {
                            item.onSelect();
                            onClose();
                          }}
                          className={`flex items-center gap-3 px-3 py-2.5 rounded-xl cursor-pointer transition-colors ${
                            active
                              ? 'bg-blue-500/12 dark:bg-blue-500/20'
                              : 'hover:bg-slate-500/8'
                          }`}
                        >
                          <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800/80 border theme-border flex items-center justify-center shrink-0">
                            {item.icon}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold truncate">{item.title}</p>
                            {item.subtitle && (
                              <p className="text-[11px] theme-text-muted truncate">
                                {item.subtitle}
                              </p>
                            )}
                          </div>
                          {item.badge && (
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-md shrink-0 whitespace-nowrap ${
                                BADGE_CLASSES[item.badgeTone || 'slate']
                              }`}
                            >
                              {item.badge}
                            </span>
                          )}
                          {item.secondaryAction && (
                            <button
                              type="button"
                              onClick={item.secondaryAction.onClick}
                              className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                            >
                              {item.secondaryAction.icon}
                              {item.secondaryAction.label}
                            </button>
                          )}
                          <ArrowRight
                            className={`w-3.5 h-3.5 shrink-0 transition-opacity ${
                              active ? 'opacity-80 text-blue-500' : 'opacity-0'
                            }`}
                          />
                        </div>
                      );
                    })}
                  </div>
                ))
              )}
            </div>

            {/* Footer hints */}
            <div className="hidden sm:flex items-center justify-between gap-2 px-4 py-2 border-t theme-border bg-slate-50/70 dark:bg-slate-900/50 text-[10px] theme-text-muted font-medium">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <kbd className="px-1.5 py-0.5 rounded border theme-border bg-white dark:bg-slate-800 font-mono">↑↓</kbd>
                  Pilih
                </span>
                <span className="inline-flex items-center gap-1">
                  <kbd className="px-1.5 py-0.5 rounded border theme-border bg-white dark:bg-slate-800 font-mono inline-flex items-center">
                    <CornerDownLeft className="w-2.5 h-2.5" />
                  </kbd>
                  Buka
                </span>
                <span className="inline-flex items-center gap-1">
                  <kbd className="px-1.5 py-0.5 rounded border theme-border bg-white dark:bg-slate-800 font-mono">Esc</kbd>
                  Tutup
                </span>
              </div>
              <span className="font-mono">Ctrl+K / ⌘K</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
