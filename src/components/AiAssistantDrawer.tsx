import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Ban,
  Bot,
  Flame,
  Headset,
  Megaphone,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  AppConfig,
  ClientRecord,
  MikroTikTelemetry,
  TabId,
  TicketRecord,
} from '../types/billing';
import {
  authorizedFetch,
  formatRupiah,
  getUnpaidMonthsUntilNow,
  safeParseJsonResponse,
} from '../lib/utils';

function buildLocalAssistantReply(
  question: string,
  appName: string,
  clients: ClientRecord[],
  tickets: TicketRecord[],
  telemetry: MikroTikTelemetry
): string {
  const q = question.toLowerCase();

  // 1. Overdue / billing priority
  if (
    q.includes('nunggak') ||
    q.includes('tagih') ||
    q.includes('tunggak') ||
    q.includes('bayar') ||
    q.includes('lunas') ||
    q.includes('urut')
  ) {
    const overdue = clients
      .map((c) => {
        const unpaid = getUnpaidMonthsUntilNow(c);
        return { client: c, unpaid, debt: unpaid.length * (Number(c.price) || 0) };
      })
      .filter((x) => x.unpaid.length > 0)
      .sort((a, b) => b.unpaid.length - a.unpaid.length || b.debt - a.debt);

    if (overdue.length === 0) {
      return `✅ Mantap! Saat ini tidak ada pelanggan yang tercatat menunggak dari total ${clients.length} pelanggan di ${appName}.\n\n(Mode lokal aktif — di GitHub Pages fitur AI server & kontrol MikroTik langsung tidak tersedia karena tidak ada backend Node.js.)`;
    }

    const totalDebt = overdue.reduce((s, x) => s + x.debt, 0);
    const lines = overdue.slice(0, 10).map((x, idx) => {
      const flag = x.client.isIsolated ? ' [ISOLIR]' : '';
      return `${idx + 1}. ${x.client.name} (${x.client.id})${flag} — ${x.unpaid.length} bln (${x.unpaid.slice(0, 3).join(', ')}${x.unpaid.length > 3 ? '...' : ''}) · ${formatRupiah(x.debt)}`;
    });

    return [
      `📋 Prioritas Penagihan Live (${overdue.length} klien menunggak, total ${formatRupiah(totalDebt)}):`,
      ...lines,
      overdue.length > 10 ? `...dan ${overdue.length - 10} pelanggan lainnya di tab Database Klien.` : '',
      '',
      'Saran urutan: dahulukan klien dengan bulan tunggakan terbanyak (≥2 bulan), kirim pengingat WA dari tab Broadcast/Dashboard, lalu jadwalkan isolir bila melewati jatuh tempo.',
      '(Dijawab otomatis dari data lokal browser karena hosting statis GitHub Pages tidak menjalankan server AI.)',
    ]
      .filter(Boolean)
      .join('\n');
  }

  // 2. Tickets / outage
  if (q.includes('tiket') || q.includes('gangguan') || q.includes('loss') || q.includes('putus') || q.includes('komplain')) {
    const open = tickets.filter((t) => t.status !== 'Selesai');
    if (open.length === 0) {
      return `✅ Tidak ada tiket gangguan yang sedang terbuka saat ini (total riwayat: ${tickets.length} tiket).\n\n(Dijawab dari data lokal browser.)`;
    }
    const lines = open.slice(0, 8).map(
      (t, i) => `${i + 1}. [${t.status}] ${t.ticketId} — ${t.clientName} (${t.jenisKeluhan}): ${t.keterangan}`
    );
    return [
      `🛠 Tiket Gangguan Aktif (${open.length} tiket):`,
      ...lines,
      '',
      'Prioritaskan keluhan Loss Merah / Kabel Putus lebih dulu, lalu kabari pelanggan lewat tombol WA di tab Tiket Gangguan.',
    ].join('\n');
  }

  // 3. Push NAT / MikroTik connection
  if (q.includes('push') || q.includes('nat') || q.includes('ip publik') || q.includes('hubungkan mikrotik')) {
    return [
      '🔌 Cara Hubungkan MikroTik Push NAT Tanpa IP Publik:',
      '1. Buka aplikasi melalui URL server Node.js (URL Publish AI Studio), bukan GitHub Pages.',
      '2. Masuk ke tab Pengaturan → Integrasi MikroTik → pilih mode Push Agent.',
      '3. Salin script Scheduler RouterOS yang dibuat otomatis, lalu tempel ke New Terminal Winbox.',
      '4. Router akan mengirim data CPU/RAM/trafik keluar ke server secara berkala meski tanpa IP publik.',
    ].join('\n');
  }

  // 4. Simple Queue / PCQ
  if (q.includes('queue') || q.includes('pcq') || q.includes('bandwidth') || q.includes('lemot') || q.includes('lambat')) {
    return [
      '⚡ Tips Optimasi Simple Queue & PCQ MikroTik:',
      '1. Gunakan Queue Type PCQ (upload: src-address, download: dst-address) agar bandwidth terbagi adil saat jam sibuk.',
      '2. Pastikan FastTrack dimatikan atau kecualikan subnet pelanggan yang dilimit Simple Queue.',
      '3. Set Parent Queue sesuai kapasitas ISP utama (mis. 90% dari speed real) agar antrian efektif.',
      '4. Pisahkan limit trafik game/DNS prioritas tinggi dari unduhan besar.',
    ].join('\n');
  }

  // 5. Google Sheets & logo
  if (q.includes('sheet') || q.includes('sync') || q.includes('sinkron') || q.includes('logo')) {
    return [
      '📊 Sinkronisasi 2 Arah Google Sheets & Logo:',
      '• Auto-sync bekerja di browser langsung lewat Google OAuth (bisa jalan di GitHub Pages selama domain sudah diizinkan di Google Cloud Console).',
      '• Pastikan kolom ID tidak mengandung spasi/simbol aneh (aplikasi sudah merapikan otomatis dan menampilkan baris mana yang gagal).',
      '• Untuk logo bisnis di portal publik HP lain, gunakan URL HTTPS publik di Pengaturan Branding agar cepat dimuat.',
    ].join('\n');
  }

  // Default live summary
  const overdueCount = clients.filter((c) => getUnpaidMonthsUntilNow(c).length > 0).length;
  const openTicketsCount = tickets.filter((t) => t.status !== 'Selesai').length;
  return [
    `ℹ️ Ringkasan Live ${appName} (Mode Lokal):`,
    `• Total Pelanggan: ${clients.length} (${overdueCount} menunggak)`,
    `• Tiket Gangguan Aktif: ${openTicketsCount}`,
    `• Status Router: ${telemetry.isConnected ? `ONLINE (CPU ${telemetry.cpu}%)` : 'Offline'}`,
    '',
    'Hosting GitHub Pages hanya bersifat statis (HTTP 405 untuk /api/ai/assistant & /api/mikrotik/*). Kamu tetap bisa bertanya soal daftar nunggak, tiket gangguan, panduan Push NAT, PCQ, atau Google Sheets di sini. Untuk chat AI penuh & eksekusi MikroTik langsung, buka lewat URL Publish AI Studio.',
  ].join('\n');
}

interface AiAssistantDrawerProps {
  config: AppConfig;
  sessionToken: string | null;
  clients: ClientRecord[];
  tickets: TicketRecord[];
  telemetry: MikroTikTelemetry;
  onNavigateTab: (tab: TabId) => void;
  onSaveClient: (client: ClientRecord) => Promise<void> | void;
  notify: (type: 'success' | 'error' | 'info' | 'warning', text: string) => void;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
}

const QUICK_PROMPTS = [
  'Daftar pelanggan menunggak & saran urutan penagihan?',
  'Cara hubungkan MikroTik Push NAT tanpa IP publik?',
  'Optimasi Simple Queue & PCQ MikroTik untuk trafik padat?',
  'Cara kerja auto-sync 2 arah Google Sheets & upload logo?',
];

export const AiAssistantDrawer: React.FC<AiAssistantDrawerProps> = ({
  config,
  sessionToken,
  clients,
  tickets,
  telemetry,
  onNavigateTab,
  onSaveClient,
  notify,
}) => {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [runningAction, setRunningAction] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'model',
      text: `Halo Admin! Saya asisten resmi khusus untuk aplikasi ${config.appName}. Tanyakan seputar fitur aplikasi, data pelanggan/tagihan live, tiket gangguan, MikroTik REST/Push NAT, atau sinkronisasi Google Sheets.`,
    },
  ]);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, loading, open]);

  // Precompute live context metrics matching server AssistantContext
  const liveStats = useMemo(() => {
    const unpaidClientsList = clients.filter((c) => getUnpaidMonthsUntilNow(c).length > 0);
    const openTicketsList = tickets.filter((t) => t.status !== 'Selesai');
    const rxMbps = (telemetry.rx / 1_000_000).toFixed(2);
    const txMbps = (telemetry.tx / 1_000_000).toFixed(2);

    return {
      unpaidClientsList,
      openTicketsList,
      rxMbps,
      txMbps,
    };
  }, [clients, tickets, telemetry.rx, telemetry.tx]);

  const sendQuestion = async (questionText: string) => {
    const q = questionText.trim();
    if (!q || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: q,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);

    try {
      const resp = await authorizedFetch('/api/ai/assistant', sessionToken, {
        method: 'POST',
        body: JSON.stringify({
          question: q,
          history: nextHistory
            .filter((m) => m.id !== 'welcome')
            .slice(-8)
            .map((m) => ({ role: m.role, text: m.text })),
          context: {
            appName: config.appName,
            totalClients: clients.length,
            unpaidClients: liveStats.unpaidClientsList.length,
            openTickets: liveStats.openTicketsList.length,
            routerConnected: telemetry.isConnected,
            routerSource: telemetry.source,
            cpuLoad: telemetry.cpu,
            ramUsage: telemetry.mem,
            rxMbps: liveStats.rxMbps,
            txMbps: liveStats.txMbps,
            clientsSummary: clients.slice(0, 30).map((c) => ({
              id: c.id,
              name: c.name,
              ip: c.ip,
              tipeAkun: c.tipeAkun,
              package: c.package,
              usedGb: c.usedGb,
              unpaidMonths: getUnpaidMonthsUntilNow(c).length,
              isIsolated: c.isIsolated,
              isOnline: c.isOnline,
            })),
            ticketsSummary: liveStats.openTicketsList.slice(0, 15).map((t) => ({
              ticketId: t.ticketId,
              clientName: t.clientName,
              jenisKeluhan: t.jenisKeluhan,
              status: t.status,
              keterangan: t.keterangan,
            })),
          },
        }),
      });
      const json = await safeParseJsonResponse<{ success?: boolean; answer?: string; error?: string }>(
        resp,
        'Gagal memproses jawaban Asisten AI.'
      );
      if (!resp.ok || !json.success || !json.answer) {
        throw new Error(json.error || 'Gagal mendapatkan jawaban asisten.');
      }
      const answerText = json.answer;
      setMessages((prev) => [
        ...prev,
        { id: `m-${Date.now()}`, role: 'model', text: answerText },
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const isStaticHost =
        msg.includes('HTTP 405') ||
        msg.includes('statis') ||
        msg.includes('GitHub Pages') ||
        msg.includes('404');
      const fallbackText = isStaticHost
        ? buildLocalAssistantReply(q, config.appName, clients, tickets, telemetry)
        : msg
        ? `Maaf, terjadi kendala: ${msg}`
        : 'Maaf, asisten sedang tidak dapat dihubungi.';
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'model',
          text: fallbackText,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleFlushDnsQuick = async () => {
    setRunningAction('dns');
    try {
      const resp = await authorizedFetch('/api/mikrotik/control', sessionToken, {
        method: 'POST',
        body: JSON.stringify({ config: config.mikrotik, action: 'FLUSH_DNS' }),
      });
      const json = await safeParseJsonResponse<{ success?: boolean; message?: string; error?: string }>(
        resp,
        'Gagal membaca respons Flush DNS.'
      );
      if (!resp.ok || !json.success) throw new Error(json.error || 'Gagal flush DNS');
      const message = json.message || 'Cache DNS router berhasil dibersihkan.';
      notify('success', message);
      setMessages((prev) => [
        ...prev,
        { id: `act-${Date.now()}`, role: 'model', text: `Aksi dijalankan: ${message}` },
      ]);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal flush DNS MikroTik.');
    } finally {
      setRunningAction(null);
    }
  };

  const handleIsolirSingleQuick = async (c: ClientRecord) => {
    setRunningAction(`iso-${c.id}`);
    const nextAction: 'ISOLIR' | 'UNISOLIR' = c.isIsolated ? 'UNISOLIR' : 'ISOLIR';
    try {
      const resp = await authorizedFetch('/api/mikrotik/isolir', sessionToken, {
        method: 'POST',
        body: JSON.stringify({
          config: config.mikrotik,
          clientId: c.id,
          tipeAkun: c.tipeAkun,
          ipOrUser: c.ip,
          actionTarget: nextAction,
        }),
      });
      const json = await safeParseJsonResponse<{ success?: boolean; message?: string; error?: string }>(
        resp,
        'Gagal membaca respons isolir.'
      );
      if (!resp.ok || !json.success) throw new Error(json.error || 'Gagal memproses isolir');
      await onSaveClient({
        ...c,
        isIsolated: nextAction === 'ISOLIR',
        isOnline: nextAction !== 'ISOLIR',
      });
      notify('success', json.message || `Status ${c.name} diperbarui.`);
      setMessages((prev) => [
        ...prev,
        {
          id: `act-${Date.now()}`,
          role: 'model',
          text: `Status ${c.name} (${c.ip}) diperbarui menjadi ${
            nextAction === 'ISOLIR' ? 'Terisolir' : 'Aktif'
          }.`,
        },
      ]);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memproses perintah isolir.');
    } finally {
      setRunningAction(null);
    }
  };

  const topUnpaid = liveStats.unpaidClientsList[0] || null;

  return (
    <>
      <motion.button
        whileHover={{ scale: 1.05, y: -2 }}
        whileTap={{ scale: 0.95 }}
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-[calc(4.9rem+env(safe-area-inset-bottom))] lg:bottom-6 right-3 sm:right-4 z-30 h-11 w-11 sm:w-auto sm:px-4 rounded-full sm:rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white shadow-xl shadow-blue-500/25 flex items-center justify-center gap-2 font-bold text-xs cursor-pointer whitespace-nowrap"
        aria-label="Buka Asisten Teknis AI"
      >
        <span className="hidden sm:flex relative h-2 w-2 shrink-0">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-80" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
        </span>
        <Sparkles className="w-4 h-4 shrink-0" />
        <span className="hidden sm:inline">Asisten AI</span>
      </motion.button>

      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-[65] flex justify-end bg-slate-950/50 backdrop-blur-xs">
            <div className="flex-1" onClick={() => setOpen(false)} />
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 300 }}
              className="w-full max-w-md h-[100dvh] bg-white dark:bg-slate-900 border-l theme-border shadow-2xl flex flex-col pt-[env(safe-area-inset-top)]"
            >
              {/* Header */}
              <div className="p-4 border-b theme-border flex items-center justify-between">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[var(--primary)] text-white flex items-center justify-center shrink-0">
                    <Bot className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-sm truncate">Asisten Jaringan &amp; Billing</h3>
                    <p className="text-[11px] theme-text-muted tabular-nums truncate">
                      CPU {telemetry.cpu}% · RX {liveStats.rxMbps} Mbps · {liveStats.unpaidClientsList.length} nunggak · {liveStats.openTicketsList.length} tiket
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setMessages((prev) => prev.slice(0, 1))}
                    className="p-2 rounded-lg theme-text-muted hover:text-rose-500 cursor-pointer"
                    title="Bersihkan percakapan"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="p-2 rounded-lg theme-text-muted hover:text-rose-500 cursor-pointer"
                    aria-label="Tutup asisten"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Contextual Quick Actions */}
              <div className="p-3 border-b theme-border bg-slate-50 dark:bg-slate-900/60 space-y-2">
                <p className="text-[11px] font-semibold theme-text-muted">
                  Aksi Cepat dari Data Live
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={runningAction === 'dns'}
                    onClick={handleFlushDnsQuick}
                    className="px-2.5 py-1.5 rounded-lg border theme-border bg-white dark:bg-slate-800 hover:border-blue-500 text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Flame className="w-3.5 h-3.5 text-blue-500" />
                    Flush DNS
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onNavigateTab('broadcast');
                    }}
                    className="px-2.5 py-1.5 rounded-lg border theme-border bg-white dark:bg-slate-800 hover:border-emerald-500 text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Megaphone className="w-3.5 h-3.5 text-emerald-500" />
                    Broadcast ({liveStats.unpaidClientsList.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onNavigateTab('ticketing');
                    }}
                    className="px-2.5 py-1.5 rounded-lg border theme-border bg-white dark:bg-slate-800 hover:border-rose-500 text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Headset className="w-3.5 h-3.5 text-rose-500" />
                    Tiket ({liveStats.openTicketsList.length})
                  </button>
                </div>

                {topUnpaid && (
                  <div className="pt-1 flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-rose-600 dark:text-rose-400 font-semibold truncate">
                      Nunggak: {topUnpaid.name} ({getUnpaidMonthsUntilNow(topUnpaid).length} bln)
                    </span>
                    <button
                      type="button"
                      disabled={runningAction === `iso-${topUnpaid.id}`}
                      onClick={() => handleIsolirSingleQuick(topUnpaid)}
                      className="px-2 py-1 rounded-md bg-rose-600 text-white font-semibold flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap"
                    >
                      <Ban className="w-3 h-3" />
                      {topUnpaid.isIsolated ? 'Buka Isolir' : 'Isolir'}
                    </button>
                  </div>
                )}
              </div>

              {/* Prompt Suggestions */}
              <div className="px-3 py-2 border-b theme-border flex gap-1.5 overflow-x-auto">
                {QUICK_PROMPTS.map((qp, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => sendQuestion(qp)}
                    className="px-2.5 py-1.5 rounded-lg border theme-border hover:border-[var(--primary)] text-[11px] font-medium whitespace-nowrap cursor-pointer shrink-0"
                  >
                    {qp}
                  </button>
                ))}
              </div>

              {/* Chat Messages */}
              <div ref={listRef} className="flex-1 overflow-y-auto p-4 space-y-3">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                        m.role === 'user'
                          ? 'bg-[var(--primary)] text-white rounded-br-sm font-medium'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-bl-sm border theme-border'
                      }`}
                    >
                      {m.text}
                    </div>
                  </div>
                ))}
                {loading && (
                  <div className="flex justify-start">
                    <div className="px-3.5 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-xs font-medium theme-text-muted">
                      Menganalisis data live jaringan...
                    </div>
                  </div>
                )}
              </div>

              {/* Input */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendQuestion(input);
                }}
                className="p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t theme-border flex gap-2"
              >
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Tanya soal MikroTik, tagihan, atau gangguan..."
                  className="flex-1 px-3 py-2 rounded-xl border theme-border bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
                />
                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  className="px-3.5 py-2 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white font-bold text-xs flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};
