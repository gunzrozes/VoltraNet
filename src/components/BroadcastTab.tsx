import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  MessageSquare,
  Play,
  Plus,
  RotateCcw,
  Send,
  SkipForward,
  Terminal,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import {
  AppConfig,
  ClientRecord,
  DEFAULT_WA_TEMPLATES,
  PaymentProofRecord,
  WaTemplate,
} from '../types/billing';
import {
  authorizedFetch,
  extractRecordYear,
  formatPhoneID,
  formatRupiah,
  getJatuhTempoStr,
  getUnpaidMonthsUntilNow,
} from '../lib/utils';
import { PaymentProofQueue } from './PaymentProofQueue';
import { YearPeriodSelect } from './YearPeriodSelect';

interface BroadcastTabProps {
  config: AppConfig;
  clients: ClientRecord[];
  sessionToken: string | null;
  portalBaseUrl: string;
  paymentProofs?: PaymentProofRecord[];
  selectedYear?: string;
  availableYears?: string[];
  onChangeYear?: (year: string) => void;
  onSaveClient: (client: ClientRecord) => Promise<void> | void;
  onReviewProof?: (
    proofId: string,
    status: 'Disetujui' | 'Ditolak',
    adminNote?: string
  ) => Promise<void>;
  onDeleteProof?: (proofId: string) => Promise<void>;
  onLogAudit?: (
    type: 'proof' | 'payment' | 'isolir',
    title: string,
    detail?: string
  ) => Promise<void>;
  notify: (type: 'success' | 'error' | 'info' | 'warning', text: string) => void;
}

const TEMPLATES_STORAGE_KEY = 'gunz_wa_templates_v1';

const PLACEHOLDER_TOKENS = [
  { token: '{nama}', desc: 'Nama pelanggan' },
  { token: '{id}', desc: 'ID pelanggan' },
  { token: '{ip}', desc: 'IP / Username' },
  { token: '{paket}', desc: 'Paket internet' },
  { token: '{bulan}', desc: 'Periode tunggakan' },
  { token: '{total}', desc: 'Total tagihan Rp' },
  { token: '{speed}', desc: 'Profil kecepatan' },
  { token: '{link_invoice}', desc: 'Tautan invoice' },
  { token: '{bank}', desc: 'Nama bank' },
  { token: '{rekening}', desc: 'No. rekening' },
  { token: '{nama_isp}', desc: 'Nama ISP' },
];

type QueueStatus = 'pending' | 'sent' | 'skipped';

interface QueueEntry {
  clientId: string;
  status: QueueStatus;
}

export const BroadcastTab: React.FC<BroadcastTabProps> = ({
  config,
  clients,
  sessionToken,
  portalBaseUrl,
  paymentProofs = [],
  selectedYear = 'all',
  availableYears = [],
  onChangeYear,
  onSaveClient,
  onReviewProof,
  onDeleteProof,
  onLogAudit,
  notify,
}) => {
  const [executing, setExecuting] = useState(false);
  const [confirmBatch, setConfirmBatch] = useState<'ISOLIR' | 'UNISOLIR' | 'OVERDUE' | null>(null);
  const [batchResult, setBatchResult] = useState<{ mode: 'ISOLIR' | 'UNISOLIR' | 'OVERDUE'; count: number; items: string[] } | null>(null);

  // WA Templates state persisted in localStorage
  const [templates, setTemplates] = useState<WaTemplate[]>(() => {
    try {
      const saved = localStorage.getItem(TEMPLATES_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fallback to defaults
    }
    return DEFAULT_WA_TEMPLATES;
  });

  useEffect(() => {
    try {
      localStorage.setItem(TEMPLATES_STORAGE_KEY, JSON.stringify(templates));
    } catch {
      // ignore storage quota errors
    }
  }, [templates]);

  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    () => templates[1]?.id || templates[0]?.id || 'overdue'
  );
  const [editingTemplate, setEditingTemplate] = useState<WaTemplate | null>(null);
  const [templateDraftName, setTemplateDraftName] = useState('');
  const [templateDraftBody, setTemplateDraftBody] = useState('');
  const [templateFilter, setTemplateFilter] = useState<'unpaid' | 'all' | 'isolated'>('unpaid');

  // Selection & Queue state
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [queueEntries, setQueueEntries] = useState<QueueEntry[]>([]);
  const [queueIndex, setQueueIndex] = useState<number>(0);
  const [queueActive, setQueueActive] = useState(false);
  const [queueDraftMsg, setQueueDraftMsg] = useState('');

  const activeTemplate = useMemo(
    () => templates.find((t) => t.id === selectedTemplateId) || templates[0],
    [templates, selectedTemplateId]
  );

  const { unpaidItems, recipientItems, isolirScript, unisolirScript } = useMemo(() => {
    const unpaid: Array<{ client: ClientRecord; months: string[]; total: number }> = [];
    const paid: ClientRecord[] = [];
    const recipients: Array<{ client: ClientRecord; months: string[]; total: number }> = [];

    const isolirLines = [
      `# SCRIPT AUTO-ISOLIR MULTI-AKUN (${config.appName})`,
      `# Tanggal: ${new Date().toLocaleDateString('id-ID')}`,
      '',
    ];
    const unisolirLines = [
      `# SCRIPT AUTO-BUKA ISOLIR MULTI-AKUN (${config.appName})`,
      `# Tanggal: ${new Date().toLocaleDateString('id-ID')}`,
      '',
    ];

    const currentYearStr = String(new Date().getFullYear());
    const yearScopedClients =
      selectedYear === 'all'
        ? clients
        : clients.filter((c) => (extractRecordYear(c.period) || currentYearStr) === selectedYear);

    yearScopedClients.forEach((c) => {
      const m = getUnpaidMonthsUntilNow(c);
      const total = m.length * (Number(c.price) || 0);

      if (templateFilter === 'all') {
        recipients.push({ client: c, months: m, total });
      } else if (templateFilter === 'isolated') {
        if (c.isIsolated) recipients.push({ client: c, months: m, total });
      } else if (m.length > 0) {
        recipients.push({ client: c, months: m, total });
      }

      if (m.length > 0) {
        unpaid.push({ client: c, months: m, total });
        if (c.tipeAkun === 'Static') {
          isolirLines.push(
            `/ip firewall address-list add list="ISOLIR_GUNZ" address="${c.ip}" comment="ISOLIR NUNGGAK ${c.name} (${c.id})"`
          );
        } else if (c.tipeAkun === 'PPPoE') {
          isolirLines.push(`/ppp secret disable [find name="${c.ip}"]`);
        } else {
          isolirLines.push(`/ip hotspot user disable [find name="${c.ip}"]`);
        }
      } else {
        paid.push(c);
        if (c.tipeAkun === 'Static') {
          unisolirLines.push(
            `/ip firewall address-list remove [find list="ISOLIR_GUNZ" address="${c.ip}"]`
          );
        } else if (c.tipeAkun === 'PPPoE') {
          unisolirLines.push(`/ppp secret enable [find name="${c.ip}"]`);
        } else {
          unisolirLines.push(`/ip hotspot user enable [find name="${c.ip}"]`);
        }
      }
    });

    return {
      unpaidItems: unpaid,
      recipientItems: recipients,
      isolirScript:
        unpaid.length > 0
          ? isolirLines.join('\n')
          : '# Tidak ada pelanggan menunggak. Semua klien aman.',
      unisolirScript:
        paid.length > 0
          ? unisolirLines.join('\n')
          : '# Belum ada pelanggan lunas untuk dibuka isolirnya.',
    };
  }, [clients, config.appName, templateFilter, selectedYear]);

  const overdueAutoIsolirCandidates = useMemo(() => {
    const todayDay = new Date().getDate();
    return unpaidItems.filter(({ client, months }) => {
      if (client.isIsolated) return false;
      const dueDay = parseInt(getJatuhTempoStr(client.tglPasang), 10) || 5;
      return months.length >= 2 || todayDay > dueDay;
    });
  }, [unpaidItems]);

  const buildMessage = (
    tplBody: string,
    item: { client: ClientRecord; months: string[]; total: number }
  ) => {
    const link = `${portalBaseUrl}?portal=client&id=${encodeURIComponent(item.client.id)}`;
    const bulanStr =
      item.months.length > 0
        ? item.months.join(', ')
        : `Periode ${item.client.period || new Date().getFullYear()}`;
    const totalStr = item.total > 0 ? formatRupiah(item.total) : 'Rp 0 (Lunas)';
    const speedStr = `${item.client.maxUpload || '10M'}/${item.client.maxDownload || '20M'}`;
    const bankStr = config.payment.bankName || 'Transfer Bank';
    const rekStr = config.payment.bankAcc
      ? `${config.payment.bankAcc} (A/N ${config.payment.bankAn || config.appName})`
      : 'Hubungi Admin';

    return tplBody
      .replaceAll('{nama}', item.client.name)
      .replaceAll('{id}', item.client.id)
      .replaceAll('{ip}', item.client.ip)
      .replaceAll('{paket}', item.client.package)
      .replaceAll('{bulan}', bulanStr)
      .replaceAll('{total}', totalStr)
      .replaceAll('{speed}', speedStr)
      .replaceAll('\nPemakaian kuota saat ini: {fup}.', '')
      .replaceAll('{fup}', '')
      .replaceAll('{link_invoice}', link)
      .replaceAll('{bank}', bankStr)
      .replaceAll('{rekening}', rekStr)
      .replaceAll('{nama_isp}', config.appName);
  };

  // Sync queue draft message whenever current queue item changes
  const currentQueueEntry = queueEntries[queueIndex] || null;
  const currentQueueRecipient = useMemo(() => {
    if (!currentQueueEntry) return null;
    return (
      recipientItems.find((r) => r.client.id === currentQueueEntry.clientId) ||
      (() => {
        const c = clients.find((x) => x.id === currentQueueEntry.clientId);
        if (!c) return null;
        const m = getUnpaidMonthsUntilNow(c);
        return { client: c, months: m, total: m.length * (Number(c.price) || 0) };
      })()
    );
  }, [currentQueueEntry, recipientItems, clients]);

  useEffect(() => {
    if (queueActive && currentQueueRecipient && activeTemplate) {
      setQueueDraftMsg(buildMessage(activeTemplate.body, currentQueueRecipient));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queueActive, queueIndex, activeTemplate?.id, currentQueueRecipient?.client.id]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    const validIds = recipientItems.filter((r) => r.client.wa?.trim()).map((r) => r.client.id);
    if (validIds.length > 0 && validIds.every((id) => selectedIds.includes(id))) {
      setSelectedIds([]);
    } else {
      setSelectedIds(validIds);
    }
  };

  const startWaQueue = () => {
    const targetIds =
      selectedIds.length > 0
        ? selectedIds
        : recipientItems.filter((r) => r.client.wa?.trim()).map((r) => r.client.id);

    if (targetIds.length === 0) {
      notify('warning', 'Tidak ada pelanggan dengan nomor WhatsApp valid untuk diantrekan.');
      return;
    }

    const entries: QueueEntry[] = targetIds.map((clientId) => ({
      clientId,
      status: 'pending',
    }));
    setQueueEntries(entries);
    setQueueIndex(0);
    setQueueActive(true);
    notify('info', `Antrean WA dimulai untuk ${entries.length} pelanggan.`);
  };

  const advanceQueue = (markStatus: QueueStatus) => {
    const nextEntries = queueEntries.map((entry, idx) =>
      idx === queueIndex ? { ...entry, status: markStatus } : entry
    );
    setQueueEntries(nextEntries);
    const nextPendingIdx = nextEntries.findIndex(
      (e, idx) => idx > queueIndex && e.status === 'pending'
    );
    if (nextPendingIdx >= 0) {
      setQueueIndex(nextPendingIdx);
    } else {
      const sentCount = nextEntries.filter((e) => e.status === 'sent').length;
      notify('success', `Antrean selesai! ${sentCount} dari ${nextEntries.length} pesan dibuka ke WA.`);
    }
  };

  const handleOpenWaAndAdvance = () => {
    if (!currentQueueRecipient || !currentQueueRecipient.client.wa) {
      notify('error', 'Nomor WhatsApp pelanggan tidak valid.');
      return;
    }
    const url = `https://wa.me/${formatPhoneID(
      currentQueueRecipient.client.wa
    )}?text=${encodeURIComponent(queueDraftMsg)}`;
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
    advanceQueue('sent');
  };

  const openTemplateEditor = (tpl?: WaTemplate) => {
    if (tpl) {
      setEditingTemplate(tpl);
      setTemplateDraftName(tpl.name);
      setTemplateDraftBody(tpl.body);
    } else {
      const newTpl: WaTemplate = {
        id: `custom-${Date.now()}`,
        name: 'Template Kustom Baru',
        category: 'kustom',
        body: 'Halo Bpk/Ibu *{nama}*,\n\nInformasi layanan internet *{paket}* (ID: {id}):\nTotal tagihan: *{total}*\nLink invoice: {link_invoice}\n\nTerima kasih.\n*{nama_isp}*',
      };
      setEditingTemplate(newTpl);
      setTemplateDraftName(newTpl.name);
      setTemplateDraftBody(newTpl.body);
    }
  };

  const handleSaveTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTemplate || !templateDraftName.trim() || !templateDraftBody.trim()) {
      notify('error', 'Nama dan isi template tidak boleh kosong.');
      return;
    }
    const updated: WaTemplate = {
      ...editingTemplate,
      name: templateDraftName.trim(),
      body: templateDraftBody,
    };
    setTemplates((prev) => {
      const exists = prev.some((t) => t.id === updated.id);
      return exists ? prev.map((t) => (t.id === updated.id ? updated : t)) : [...prev, updated];
    });
    setSelectedTemplateId(updated.id);
    setEditingTemplate(null);
    notify('success', `Template "${updated.name}" disimpan.`);
  };

  const handleDeleteTemplate = (id: string) => {
    if (templates.length <= 1) {
      notify('warning', 'Minimal harus ada 1 template aktif.');
      return;
    }
    const next = templates.filter((t) => t.id !== id);
    setTemplates(next);
    if (selectedTemplateId === id) {
      setSelectedTemplateId(next[0].id);
    }
    notify('info', 'Template dihapus.');
  };

  const handleResetTemplates = () => {
    setTemplates(DEFAULT_WA_TEMPLATES);
    setSelectedTemplateId(DEFAULT_WA_TEMPLATES[1].id);
    notify('info', 'Template WA dikembalikan ke bawaan.');
  };

  const copyAllWaText = () => {
    if (recipientItems.length === 0) {
      notify('info', 'Tidak ada pelanggan pada filter ini.');
      return;
    }
    const lines = [`*DAFTAR BROADCAST (${activeTemplate.name}) - ${config.appName}*\n`];
    recipientItems.forEach((item, idx) => {
      lines.push(
        `${idx + 1}. *${item.client.name}* (${item.client.ip}) - ${
          item.months.length > 0 ? `Nunggak ${item.months.join(', ')}: *${formatRupiah(item.total)}*` : 'Lunas'
        }`
      );
    });
    navigator.clipboard.writeText(lines.join('\n'));
    notify('success', 'Daftar rincian broadcast disalin.');
  };

  const executeBatchMikrotik = async (mode: 'ISOLIR' | 'UNISOLIR' | 'OVERDUE') => {
    const targets =
      mode === 'OVERDUE'
        ? overdueAutoIsolirCandidates.map((i) => i.client)
        : mode === 'ISOLIR'
        ? unpaidItems.map((i) => i.client)
        : clients.filter((c) => getUnpaidMonthsUntilNow(c).length === 0 && c.isIsolated);

    if (targets.length === 0) {
      notify(
        'info',
        mode === 'OVERDUE'
          ? 'Tidak ada kandidat lewat jatuh tempo untuk diisolir.'
          : mode === 'ISOLIR'
          ? 'Tidak ada klien menunggak untuk diisolir.'
          : 'Tidak ada klien terisolir yang sudah lunas.'
      );
      setConfirmBatch(null);
      return;
    }

    if (confirmBatch !== mode) {
      setConfirmBatch(mode);
      notify(
        'warning',
        `Klik konfirmasi sekali lagi untuk memproses ${targets.length} pelanggan (${
          mode === 'OVERDUE' ? 'Isolir Lewat Tempo' : mode
        }).`
      );
      window.setTimeout(() => setConfirmBatch((prev) => (prev === mode ? null : prev)), 5000);
      return;
    }

    const actionTarget = mode === 'UNISOLIR' ? 'UNISOLIR' : 'ISOLIR';
    setConfirmBatch(null);
    setExecuting(true);
    const processed: string[] = [];
    try {
      for (const c of targets) {
        await authorizedFetch('/api/mikrotik/isolir', sessionToken, {
          method: 'POST',
          body: JSON.stringify({
            config: config.mikrotik,
            clientId: c.id,
            tipeAkun: c.tipeAkun,
            ipOrUser: c.ip,
            actionTarget,
          }),
        });
        await onSaveClient({
          ...c,
          isIsolated: actionTarget === 'ISOLIR',
          isOnline: actionTarget !== 'ISOLIR',
        });
        processed.push(c.name);
      }
      setBatchResult({ mode, count: processed.length, items: processed });
      if (onLogAudit) {
        await onLogAudit(
          'isolir',
          actionTarget === 'ISOLIR'
            ? `Auto-isolir batch (${processed.length} klien)`
            : `Buka isolir batch (${processed.length} klien)`,
          processed.slice(0, 6).join(', ')
        );
      }
      notify(
        'success',
        `${processed.length} klien berhasil diproses (${actionTarget}) via MikroTik API.`
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal eksekusi batch MikroTik.');
    } finally {
      setExecuting(false);
    }
  };

  const sentCount = queueEntries.filter((e) => e.status === 'sent').length;
  const skippedCount = queueEntries.filter((e) => e.status === 'skipped').length;
  const doneCount = sentCount + skippedCount;
  const allQueueFinished = queueActive && queueEntries.length > 0 && doneCount >= queueEntries.length;

  const previewClientItem = recipientItems[0] || (clients[0] ? { client: clients[0], months: getUnpaidMonthsUntilNow(clients[0]), total: getUnpaidMonthsUntilNow(clients[0]).length * (Number(clients[0].price) || 0) } : null);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Broadcast WhatsApp &amp; Isolir
          </h2>
          <p className="text-sm theme-text-muted mt-1">
            Atur template pesan kustom, jalankan antrean kirim WhatsApp bertahap, dan kelola script auto-isolir MikroTik.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 text-xs theme-text-muted tabular-nums">
          {onChangeYear && availableYears.length > 0 && (
            <YearPeriodSelect
              selectedYear={selectedYear}
              availableYears={availableYears}
              onChangeYear={onChangeYear}
              variant="inline"
            />
          )}
          <div className="flex items-center gap-2">
            <span>{unpaidItems.length} menunggak</span>
            <span aria-hidden="true">·</span>
            <span>{clients.filter((c) => c.isIsolated).length} terisolir</span>
            <span aria-hidden="true">·</span>
            <span>{templates.length} template</span>
          </div>
        </div>
      </div>

      {/* Antrean Verifikasi Bukti Pembayaran dari Portal Pelanggan */}
      {onReviewProof && onDeleteProof && onLogAudit && (
        <PaymentProofQueue
          config={config}
          clients={clients}
          proofs={paymentProofs}
          sessionToken={sessionToken}
          portalBaseUrl={portalBaseUrl}
          onSaveClient={onSaveClient}
          onReviewProof={onReviewProof}
          onDeleteProof={onDeleteProof}
          onLogAudit={onLogAudit}
          notify={notify}
        />
      )}

      {/* Kandidat Auto-Isolir Lewat Jatuh Tempo */}
      {overdueAutoIsolirCandidates.length > 0 && (
        <div className="theme-card border border-amber-500/35 bg-amber-500/5 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <p className="text-sm font-extrabold text-amber-700 dark:text-amber-300 flex items-center gap-2">
              <Ban className="w-4 h-4 shrink-0" />
              {overdueAutoIsolirCandidates.length} Pelanggan Melewati Jatuh Tempo (Belum Diisolir)
            </p>
            <p className="text-xs theme-text-muted truncate">
              {overdueAutoIsolirCandidates
                .slice(0, 5)
                .map((x) => x.client.name)
                .join(', ')}
              {overdueAutoIsolirCandidates.length > 5
                ? ` +${overdueAutoIsolirCandidates.length - 5} lainnya`
                : ''}
            </p>
          </div>
          <button
            type="button"
            disabled={executing}
            onClick={() => executeBatchMikrotik('OVERDUE')}
            className={`px-4 py-2.5 rounded-xl text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors disabled:opacity-60 ${
              confirmBatch === 'OVERDUE'
                ? 'bg-rose-700 ring-2 ring-rose-400'
                : 'bg-amber-600 hover:bg-amber-700'
            }`}
          >
            <Ban className="w-3.5 h-3.5" />
            {confirmBatch === 'OVERDUE'
              ? `Konfirmasi Isolir (${overdueAutoIsolirCandidates.length})`
              : 'Auto-Isolir Lewat Tempo'}
          </button>
        </div>
      )}

      {/* Template Manager + Live Preview */}
      <div className="theme-card border theme-border rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b theme-border pb-3">
          <div>
            <h3 className="font-bold text-base flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              Template Pesan WhatsApp Kustom
            </h3>
            <p className="text-xs theme-text-muted mt-0.5">
              Pilih template aktif atau buat template baru dengan variabel otomatis seperti nama, tagihan, dan link invoice.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleResetTemplates}
              className="px-3 py-1.5 rounded-lg border theme-border text-xs font-semibold hover:bg-slate-500/10 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
            <button
              type="button"
              onClick={() => openTemplateEditor()}
              className="px-3.5 py-1.5 rounded-lg bg-[var(--primary)] text-white text-xs font-bold hover:opacity-90 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> Template Baru
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Template Selector List */}
          <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
            {templates.map((tpl) => {
              const active = tpl.id === activeTemplate?.id;
              return (
                <div
                  key={tpl.id}
                  className={`p-3 rounded-xl border transition-colors flex items-center justify-between gap-2 ${
                    active
                      ? 'border-[var(--primary)] bg-[var(--primary)]/8'
                      : 'theme-border hover:bg-slate-500/5'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedTemplateId(tpl.id)}
                    className="text-left flex-1 min-w-0 cursor-pointer"
                  >
                    <p className="text-xs font-bold truncate">{tpl.name}</p>
                    <p className="text-[11px] theme-text-muted truncate mt-0.5">
                      {tpl.category} · {tpl.body.slice(0, 48).replace(/\n/g, ' ')}...
                    </p>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openTemplateEditor(tpl)}
                      className="p-1.5 rounded-lg theme-text-muted hover:text-[var(--primary)] hover:bg-slate-500/10 cursor-pointer"
                      aria-label="Edit template"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    {templates.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeleteTemplate(tpl.id)}
                        className="p-1.5 rounded-lg theme-text-muted hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                        aria-label="Hapus template"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Live Rendered Preview */}
          <div className="lg:col-span-7 p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border theme-border flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center justify-between gap-2 text-xs mb-2">
                <span className="font-semibold theme-text-muted">
                  Pratinjau Pesan ({previewClientItem ? previewClientItem.client.name : 'Contoh'})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (!previewClientItem || !activeTemplate) return;
                    navigator.clipboard.writeText(buildMessage(activeTemplate.body, previewClientItem));
                    notify('success', 'Pratinjau pesan disalin.');
                  }}
                  className="text-xs font-semibold text-[var(--primary)] hover:underline cursor-pointer whitespace-nowrap"
                >
                  Salin Contoh
                </button>
              </div>
              <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-700 dark:text-slate-200 max-h-44 overflow-y-auto">
                {previewClientItem && activeTemplate
                  ? buildMessage(activeTemplate.body, previewClientItem)
                  : 'Tambahkan pelanggan terlebih dahulu untuk melihat pratinjau pesan.'}
              </pre>
            </div>
            <p className="text-[11px] theme-text-muted">
              Variabel aktif: {PLACEHOLDER_TOKENS.slice(0, 6).map((p) => p.token).join(' · ')}
            </p>
          </div>
        </div>
      </div>

      {/* Active Queue Panel */}
      {queueActive && (
        <div className="theme-card border border-emerald-500/40 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b theme-border pb-3">
            <div>
              <h3 className="font-bold text-base text-emerald-600 dark:text-emerald-400">
                {allQueueFinished ? 'Antrean Broadcast Selesai' : 'Antrean Kirim WhatsApp Aktif'}
              </h3>
              <p className="text-xs theme-text-muted tabular-nums mt-0.5">
                Progres {doneCount} / {queueEntries.length} · Terkirim {sentCount} · Dilewati {skippedCount}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setQueueActive(false)}
              className="px-3 py-1.5 rounded-lg border theme-border text-xs font-semibold hover:bg-slate-500/10 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" /> Tutup Antrean
            </button>
          </div>

          <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-300"
              style={{
                width: `${queueEntries.length ? Math.round((doneCount / queueEntries.length) * 100) : 0}%`,
              }}
            />
          </div>

          {allQueueFinished ? (
            <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                Semua penerima dalam antrean sudah diproses.
              </div>
              <button
                type="button"
                onClick={() => {
                  setQueueActive(false);
                  setQueueEntries([]);
                  setSelectedIds([]);
                }}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                Selesai &amp; Reset Pilihan
              </button>
            </div>
          ) : currentQueueRecipient ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-4 space-y-2">
                <p className="text-xs theme-text-muted font-semibold tabular-nums">
                  Penerima {queueIndex + 1} dari {queueEntries.length}
                </p>
                <p className="text-base font-bold">{currentQueueRecipient.client.name}</p>
                <p className="text-xs font-mono theme-text-muted">
                  {currentQueueRecipient.client.wa} · {currentQueueRecipient.client.ip}
                </p>
                <p className="text-xs font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
                  {currentQueueRecipient.months.length > 0
                    ? `Tunggakan ${currentQueueRecipient.months.length} bln · ${formatRupiah(currentQueueRecipient.total)}`
                    : 'Status tagihan lunas'}
                </p>
              </div>
              <div className="lg:col-span-8 space-y-3">
                <textarea
                  rows={5}
                  value={queueDraftMsg}
                  onChange={(e) => setQueueDraftMsg(e.target.value)}
                  className="w-full p-3 rounded-xl border theme-border bg-slate-50 dark:bg-slate-900/70 text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleOpenWaAndAdvance}
                    className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" /> Kirim ke WA &amp; Lanjut
                  </button>
                  <button
                    type="button"
                    onClick={() => advanceQueue('skipped')}
                    className="px-4 py-2.5 rounded-xl border theme-border text-xs font-semibold hover:bg-slate-500/10 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <SkipForward className="w-3.5 h-3.5" /> Lewati
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(queueDraftMsg);
                      notify('success', 'Pesan penerima disalin.');
                    }}
                    className="px-4 py-2.5 rounded-xl border theme-border text-xs font-semibold hover:bg-slate-500/10 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Copy className="w-3.5 h-3.5" /> Salin Teks
                  </button>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* Main Grid: WA Recipients + Isolir / Unisolir Scripts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* WA Massal List */}
        <div className="theme-card border theme-border rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 border-b theme-border pb-3">
              <h3 className="font-bold text-base">Daftar Penerima WA</h3>
              <span className="text-xs font-semibold theme-text-muted tabular-nums">
                {recipientItems.length} klien
              </span>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg">
              {([
                { id: 'unpaid', label: 'Nunggak' },
                { id: 'isolated', label: 'Isolir' },
                { id: 'all', label: 'Semua' },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setTemplateFilter(tab.id);
                    setSelectedIds([]);
                  }}
                  className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    templateFilter === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {recipientItems.length > 0 && (
              <div className="flex items-center justify-between text-xs px-1">
                <button
                  type="button"
                  onClick={toggleSelectAll}
                  className="font-semibold text-[var(--primary)] hover:underline cursor-pointer"
                >
                  {selectedIds.length > 0 &&
                  recipientItems
                    .filter((r) => r.client.wa?.trim())
                    .every((r) => selectedIds.includes(r.client.id))
                    ? 'Batal Pilih Semua'
                    : 'Pilih Semua Ber-WA'}
                </button>
                <span className="theme-text-muted tabular-nums">{selectedIds.length} dipilih</span>
              </div>
            )}

            <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
              {recipientItems.length === 0 ? (
                <div className="py-10 text-center text-emerald-600 dark:text-emerald-400 font-semibold text-xs space-y-1.5">
                  <CheckCircle2 className="w-7 h-7 mx-auto" />
                  <p>Tidak ada pelanggan pada filter ini.</p>
                </div>
              ) : (
                recipientItems.map((item) => {
                  const { client, months, total } = item;
                  const msg = buildMessage(activeTemplate.body, item);
                  const checked = selectedIds.includes(client.id);
                  const qStatus = queueEntries.find((e) => e.clientId === client.id)?.status;
                  return (
                    <div
                      key={client.id}
                      className={`flex items-center justify-between gap-2 p-3 rounded-xl border transition-colors ${
                        checked
                          ? 'border-[var(--primary)] bg-[var(--primary)]/5'
                          : 'bg-slate-50 dark:bg-slate-900/60 theme-border'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!client.wa?.trim()}
                          onChange={() => toggleSelect(client.id)}
                          className="mt-1 accent-[var(--primary)] cursor-pointer disabled:opacity-40"
                          aria-label={`Pilih ${client.name}`}
                        />
                        <div className="min-w-0">
                          <p className="font-bold text-xs truncate">
                            {client.name}
                          </p>
                          <p className="text-[11px] font-mono theme-text-muted truncate">
                            {client.ip} · {client.wa || 'No WA kosong'}
                          </p>
                          <p className="text-[11px] font-semibold tabular-nums mt-0.5 flex items-center gap-1.5">
                            <span
                              className={
                                months.length > 0
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }
                            >
                              {months.length > 0
                                ? `Nunggak ${months.length} bln (${formatRupiah(total)})`
                                : 'Lunas'}
                            </span>
                            {qStatus === 'sent' && (
                              <span className="text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-0.5">
                                <Check className="w-3 h-3" /> Terkirim
                              </span>
                            )}
                            {qStatus === 'skipped' && (
                              <span className="theme-text-muted">Dilewati</span>
                            )}
                          </p>
                        </div>
                      </div>
                      {client.wa?.trim() ? (
                        <a
                          href={`https://wa.me/${formatPhoneID(client.wa)}?text=${encodeURIComponent(msg)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs rounded-lg flex items-center gap-1 shrink-0 whitespace-nowrap"
                        >
                          <Send className="w-3 h-3" /> WA
                        </a>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={startWaQueue}
              className="py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer text-xs whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" /> Mulai Antrean WA
            </button>
            <button
              type="button"
              onClick={copyAllWaText}
              className="py-2.5 px-3 border theme-border hover:bg-slate-500/10 font-semibold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer text-xs whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" /> Salin Daftar
            </button>
          </div>
        </div>

        {/* Script Auto-Isolir */}
        <div className="theme-card border theme-border rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex justify-between items-center border-b theme-border pb-3">
              <h3 className="font-bold text-base flex items-center gap-2">
                <Ban className="w-4 h-4 text-rose-500" /> Script Auto-Isolir
              </h3>
              <span className="text-xs font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
                {unpaidItems.length} target
              </span>
            </div>
            <p className="text-xs theme-text-muted">
              Otomatis memilih perintah sesuai tipe akun (PPPoE, Hotspot, Static IP):
            </p>
            <textarea
              readOnly
              value={isolirScript}
              className="w-full h-[270px] font-mono text-[11px] p-3 rounded-xl bg-slate-950 text-rose-400 border theme-border resize-none"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(isolirScript);
                notify('success', 'Script Isolir disalin!');
              }}
              className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-900 text-white font-semibold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer text-xs whitespace-nowrap"
            >
              <Terminal className="w-3.5 h-3.5" /> Salin Script
            </button>
            <button
              type="button"
              disabled={executing}
              onClick={() => executeBatchMikrotik('ISOLIR')}
              className={`flex-1 py-2.5 text-white font-bold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer text-xs whitespace-nowrap ${
                confirmBatch === 'ISOLIR'
                  ? 'bg-rose-700 ring-2 ring-rose-400'
                  : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              <Ban className="w-3.5 h-3.5" />
              {confirmBatch === 'ISOLIR' ? 'Konfirmasi Isolir' : 'Eksekusi API'}
            </button>
          </div>
        </div>

        {/* Script Auto-Buka Isolir */}
        <div className="theme-card border theme-border rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex justify-between items-center border-b theme-border pb-3">
              <h3 className="font-bold text-base flex items-center gap-2">
                <Unlock className="w-4 h-4 text-emerald-500" /> Script Auto-Buka Isolir
              </h3>
              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {clients.filter((c) => getUnpaidMonthsUntilNow(c).length === 0 && c.isIsolated).length} siap buka
              </span>
            </div>
            <p className="text-xs theme-text-muted">
              Mengaktifkan kembali akun/IP pelanggan yang sudah lunas di MikroTik:
            </p>
            <textarea
              readOnly
              value={unisolirScript}
              className="w-full h-[270px] font-mono text-[11px] p-3 rounded-xl bg-slate-950 text-emerald-400 border theme-border resize-none"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(unisolirScript);
                notify('success', 'Script Buka Isolir disalin!');
              }}
              className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-900 text-white font-semibold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer text-xs whitespace-nowrap"
            >
              <Terminal className="w-3.5 h-3.5" /> Salin Script
            </button>
            <button
              type="button"
              disabled={executing}
              onClick={() => executeBatchMikrotik('UNISOLIR')}
              className={`flex-1 py-2.5 text-white font-bold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer text-xs whitespace-nowrap ${
                confirmBatch === 'UNISOLIR'
                  ? 'bg-emerald-700 ring-2 ring-emerald-400'
                  : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              <Unlock className="w-3.5 h-3.5" />
              {confirmBatch === 'UNISOLIR' ? 'Konfirmasi Buka' : 'Eksekusi API'}
            </button>
          </div>
        </div>
      </div>

      {batchResult && (
        <div className="theme-card border theme-border rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div>
            <p className="font-bold">
              Laporan Eksekusi {batchResult.mode}: {batchResult.count} pelanggan berhasil diproses
            </p>
            <p className="theme-text-muted mt-0.5">{batchResult.items.join(', ')}</p>
          </div>
          <button
            type="button"
            onClick={() => setBatchResult(null)}
            className="text-xs font-semibold theme-text-muted hover:text-rose-500 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Template Editor Modal */}
      {editingTemplate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-lg theme-card border theme-border rounded-2xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b theme-border pb-3">
              <h3 className="font-bold text-base">Edit Template Pesan WhatsApp</h3>
              <button
                type="button"
                onClick={() => setEditingTemplate(null)}
                className="p-1.5 rounded-lg hover:bg-slate-500/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveTemplate} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold theme-text-muted mb-1">
                  Nama Template
                </label>
                <input
                  type="text"
                  required
                  value={templateDraftName}
                  onChange={(e) => setTemplateDraftName(e.target.value)}
                  className="w-full p-2.5 border theme-border rounded-xl bg-slate-50 dark:bg-slate-900 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold theme-text-muted mb-1">
                  Sisipkan Variabel Otomatis
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {PLACEHOLDER_TOKENS.map((p) => (
                    <button
                      key={p.token}
                      type="button"
                      onClick={() => setTemplateDraftBody((prev) => `${prev} ${p.token}`)}
                      title={p.desc}
                      className="px-2 py-1 rounded-md border theme-border bg-slate-50 dark:bg-slate-900 hover:border-[var(--primary)] text-[11px] font-mono cursor-pointer"
                    >
                      {p.token}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold theme-text-muted mb-1">
                  Isi Pesan
                </label>
                <textarea
                  rows={7}
                  required
                  value={templateDraftBody}
                  onChange={(e) => setTemplateDraftBody(e.target.value)}
                  className="w-full p-3 border theme-border rounded-xl bg-slate-50 dark:bg-slate-900 text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t theme-border">
                <button
                  type="button"
                  onClick={() => setEditingTemplate(null)}
                  className="px-4 py-2 rounded-xl border theme-border text-xs font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[var(--primary)] text-white text-xs font-bold cursor-pointer"
                >
                  Simpan Template
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
