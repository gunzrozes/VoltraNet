import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  Bell,
  CheckCircle2,
  Clock,
  Cloud,
  Headset,
  History,
  ReceiptText,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  AuditLogRecord,
  ClientRecord,
  MikroTikTelemetry,
  TabId,
  TicketRecord,
} from '../types/billing';
import {
  ActivityEntry,
  clearActivityLog,
  formatRelativeTimeID,
  readActivityLog,
  subscribeActivityLog,
} from '../lib/activityLog';
import { formatRupiah, getUnpaidMonthsUntilNow } from '../lib/utils';

interface NotificationCenterProps {
  clients: ClientRecord[];
  tickets: TicketRecord[];
  telemetry: MikroTikTelemetry;
  auditLogs?: AuditLogRecord[];
  pendingProofsCount?: number;
  onClearCloudAudit?: () => Promise<void>;
  onNavigateTab: (tab: TabId) => void;
}

interface AlertItem {
  id: string;
  tone: 'rose' | 'amber' | 'blue';
  title: string;
  desc: string;
  actionLabel: string;
  targetTab: TabId;
  icon: React.ReactNode;
}

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  clients,
  tickets,
  telemetry,
  auditLogs = [],
  pendingProofsCount = 0,
  onClearCloudAudit,
  onNavigateTab,
}) => {
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'alerts' | 'history'>('alerts');
  const [history, setHistory] = useState<ActivityEntry[]>(() => readActivityLog());
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const sync = () => setHistory(readActivityLog());
    const unsub = subscribeActivityLog(sync);
    return unsub;
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const alerts = useMemo<AlertItem[]>(() => {
    const list: AlertItem[] = [];
    const routerOnline = Boolean(telemetry.isConnected && telemetry.source !== 'standby');

    if (pendingProofsCount > 0) {
      list.push({
        id: 'alert-proofs-pending',
        tone: 'rose',
        title: `${pendingProofsCount} Bukti Bayar Menunggu`,
        desc: 'Pelanggan mengirim bukti transfer dari portal. Verifikasi untuk melunasi & buka isolir.',
        actionLabel: 'Verifikasi',
        targetTab: 'broadcast',
        icon: <ReceiptText className="w-4 h-4 text-rose-500" />,
      });
    }

    const pendingTickets = tickets.filter((t) => t.status === 'Menunggu');
    if (pendingTickets.length > 0) {
      list.push({
        id: 'alert-tickets-pending',
        tone: 'rose',
        title: `${pendingTickets.length} Tiket Gangguan Menunggu`,
        desc: `Terbaru: ${pendingTickets[0].clientName} (${pendingTickets[0].jenisKeluhan}).`,
        actionLabel: 'Tangani',
        targetTab: 'ticketing',
        icon: <Headset className="w-4 h-4 text-rose-500" />,
      });
    }

    const unpaidClients = clients
      .map((c) => ({ c, months: getUnpaidMonthsUntilNow(c) }))
      .filter((x) => x.months.length > 0);
    if (unpaidClients.length > 0) {
      const totalDebt = unpaidClients.reduce(
        (sum, x) => sum + x.months.length * (Number(x.c.price) || 0),
        0
      );
      list.push({
        id: 'alert-unpaid',
        tone: 'amber',
        title: `${unpaidClients.length} Pelanggan Menunggak`,
        desc: `Total piutang aktif ${formatRupiah(totalDebt)} siap ditagih via Broadcast WA.`,
        actionLabel: 'Tagih WA',
        targetTab: 'broadcast',
        icon: <AlertTriangle className="w-4 h-4 text-amber-500" />,
      });
    }

    const isolatedCount = clients.filter((c) => c.isIsolated).length;
    if (isolatedCount > 0) {
      list.push({
        id: 'alert-isolated',
        tone: 'blue',
        title: `${isolatedCount} Pelanggan Terisolir`,
        desc: 'Periksa pembayaran untuk membuka isolir otomatis.',
        actionLabel: 'Cek',
        targetTab: 'broadcast',
        icon: <Ban className="w-4 h-4 text-blue-500" />,
      });
    }

    if (!routerOnline) {
      list.push({
        id: 'alert-router-offline',
        tone: 'rose',
        title: 'MikroTik Belum Terhubung',
        desc: 'Grafik trafik dan status online ditampilkan 0 / OFFLINE.',
        actionLabel: 'Hubungkan',
        targetTab: 'pengaturan',
        icon: <WifiOff className="w-4 h-4 text-rose-500" />,
      });
    }

    return list;
  }, [clients, tickets, pendingProofsCount, telemetry.isConnected, telemetry.source]);

  const badgeCount = alerts.length;

  return (
    <div ref={containerRef} className="relative">
      <motion.button
        type="button"
        whileHover={{ scale: 1.06 }}
        whileTap={{ scale: 0.92 }}
        onClick={() => setOpen((v) => !v)}
        className="relative min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl border theme-border hover:bg-slate-500/10 transition-colors cursor-pointer shrink-0"
        title="Notifikasi & Aktivitas"
        aria-label="Buka pusat notifikasi"
      >
        <Bell className="w-4 h-4" />
        {badgeCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center tabular-nums shadow-sm">
            {badgeCount}
          </span>
        )}
      </motion.button>

      <AnimatePresence>
        {open && (
          <>
            {/* Mobile backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setOpen(false)}
              className="fixed inset-0 z-40 bg-slate-950/35 sm:hidden"
            />
            <motion.div
              initial={{ opacity: 0, y: 8, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              className="fixed inset-x-3 top-[4.25rem] sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 z-50 sm:w-[360px] max-h-[75dvh] theme-card border theme-border rounded-2xl shadow-2xl flex flex-col overflow-hidden"
            >
              <div className="px-4 py-3 border-b theme-border flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setActiveTab('alerts')}
                    className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer transition-colors ${
                      activeTab === 'alerts'
                        ? 'bg-white dark:bg-slate-900 shadow-xs text-slate-900 dark:text-white'
                        : 'theme-text-muted'
                    }`}
                  >
                    Peringatan ({badgeCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('history')}
                    className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer transition-colors inline-flex items-center gap-1 ${
                      activeTab === 'history'
                        ? 'bg-white dark:bg-slate-900 shadow-xs text-slate-900 dark:text-white'
                        : 'theme-text-muted'
                    }`}
                  >
                    <History className="w-3 h-3" /> Aktivitas
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="p-1.5 rounded-lg theme-text-muted hover:bg-slate-500/10 cursor-pointer"
                  aria-label="Tutup notifikasi"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {activeTab === 'alerts' ? (
                  alerts.length === 0 ? (
                    <div className="py-10 text-center space-y-2">
                      <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-500" />
                      <p className="text-xs font-bold">Semua Sistem Normal</p>
                      <p className="text-[11px] theme-text-muted">
                        Tidak ada tunggakan, tiket tertunda, atau gangguan router saat ini.
                      </p>
                    </div>
                  ) : (
                    alerts.map((a) => (
                      <div
                        key={a.id}
                        className="p-3 rounded-xl border theme-border bg-slate-50/70 dark:bg-slate-900/50 flex items-start gap-3"
                      >
                        <div className="w-8 h-8 rounded-lg bg-white dark:bg-slate-800 border theme-border flex items-center justify-center shrink-0 mt-0.5">
                          {a.icon}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="text-xs font-bold leading-snug">{a.title}</p>
                          <p className="text-[11px] theme-text-muted leading-snug">{a.desc}</p>
                          <button
                            type="button"
                            onClick={() => {
                              onNavigateTab(a.targetTab);
                              setOpen(false);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer pt-0.5"
                          >
                            {a.actionLabel} <ArrowRight className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))
                  )
                ) : auditLogs.length > 0 ? (
                  <>
                    <div className="flex items-center justify-between px-1 pb-1">
                      <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                        <Cloud className="w-3 h-3" /> Tersinkron Cloud ({auditLogs.length})
                      </span>
                      {onClearCloudAudit && (
                        <button
                          type="button"
                          onClick={() => {
                            void onClearCloudAudit();
                            clearActivityLog();
                          }}
                          className="text-[10px] font-bold theme-text-muted hover:text-rose-500 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" /> Bersihkan Log
                        </button>
                      )}
                    </div>
                    {auditLogs.map((h) => (
                      <div
                        key={h.id}
                        className="p-2.5 rounded-xl border theme-border bg-slate-50/60 dark:bg-slate-900/40 flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate">{h.title}</p>
                          {(h.detail || h.actor) && (
                            <p className="text-[11px] theme-text-muted truncate">
                              {h.detail || h.actor}
                            </p>
                          )}
                        </div>
                        <span className="text-[10px] font-mono theme-text-muted whitespace-nowrap shrink-0">
                          {formatRelativeTimeID(h.createdAtMs || Date.now())}
                        </span>
                      </div>
                    ))}
                  </>
                ) : history.length === 0 ? (
                  <div className="py-10 text-center space-y-1.5">
                    <Clock className="w-7 h-7 mx-auto theme-text-muted opacity-50" />
                    <p className="text-xs font-bold theme-text-muted">Belum ada riwayat aktivitas</p>
                    <p className="text-[11px] theme-text-muted">
                      Perubahan data pelanggan, bukti bayar, isolir, tiket, dan pengeluaran akan tercatat di cloud.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-end px-1 pb-1">
                      <button
                        type="button"
                        onClick={() => clearActivityLog()}
                        className="text-[10px] font-bold theme-text-muted hover:text-rose-500 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" /> Bersihkan Log
                      </button>
                    </div>
                    {history.map((h) => (
                      <div
                        key={h.id}
                        className="p-2.5 rounded-xl border theme-border bg-slate-50/60 dark:bg-slate-900/40 flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate">{h.title}</p>
                          {h.detail && (
                            <p className="text-[11px] theme-text-muted truncate">{h.detail}</p>
                          )}
                        </div>
                        <span className="text-[10px] font-mono theme-text-muted whitespace-nowrap shrink-0">
                          {formatRelativeTimeID(h.timestamp)}
                        </span>
                      </div>
                    ))}
                  </>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
};
