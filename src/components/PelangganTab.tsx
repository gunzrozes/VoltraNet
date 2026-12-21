import React, { useMemo, useState } from 'react';
import {
  Activity,
  Calculator,
  CheckCircle2,
  Edit3,
  Eye,
  FileDown,
  FileText,
  LayoutGrid,
  List,
  QrCode,
  Search,
  Share2,
  Trash2,
  Undo2,
  UserPlus,
  X,
  Zap,
} from 'lucide-react';
import {
  AccountType,
  AppConfig,
  ClientRecord,
  LIST_BULAN,
  PaymentStatus,
  createStarterMonths,
} from '../types/billing';
import {
  autoGenerateClientId,
  authorizedFetch,
  calculateProrata,
  formatRupiah,
  formatTanggalTampil,
  getJatuhTempoStr,
  getUnpaidMonthsUntilNow,
} from '../lib/utils';
import { InvoiceModal } from './InvoiceModal';
import { downloadClientInvoicePdf } from '../lib/invoicePdf';

interface PelangganTabProps {
  config: AppConfig;
  clients: ClientRecord[];
  sessionToken: string | null;
  portalBaseUrl: string;
  onSaveClient: (client: ClientRecord) => Promise<void> | void;
  onDeleteClient: (clientId: string) => Promise<void> | void;
  onUpdateConfig?: (updater: Partial<AppConfig> | ((prev: AppConfig) => AppConfig)) => void;
  notify: (type: 'success' | 'error' | 'info' | 'warning', text: string) => void;
}

export const PelangganTab: React.FC<PelangganTabProps> = ({
  config,
  clients,
  sessionToken,
  portalBaseUrl,
  onSaveClient,
  onDeleteClient,
  onUpdateConfig,
  notify,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Semua' | 'Lunas' | 'Belum Lunas'>('Semua');
  const [typeFilter, setTypeFilter] = useState<'Semua' | AccountType>('Semua');
  const [viewMode, setViewMode] = useState<'table' | 'card'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'card' : 'table'
  );

  const [invoiceClient, setInvoiceClient] = useState<ClientRecord | null>(null);
  const [detailClient, setDetailClient] = useState<ClientRecord | null>(null);
  const [quickPayClient, setQuickPayClient] = useState<ClientRecord | null>(null);
  const [quickPayMonth, setQuickPayMonth] = useState<string>(LIST_BULAN[new Date().getMonth()]);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const handleDirectDownloadPdf = (c: ClientRecord) => {
    try {
      const fileName = downloadClientInvoicePdf({
        client: c,
        config,
        portalBaseUrl,
      });
      notify('success', `Invoice PDF (${fileName}) berhasil diunduh!`);
    } catch {
      notify('error', 'Gagal membuat file PDF invoice.');
    }
  };

  // Add / Edit Client Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingOriginalId, setEditingOriginalId] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formTipe, setFormTipe] = useState<AccountType>('Static');
  const [formIp, setFormIp] = useState('');
  const [formId, setFormId] = useState('');
  const [formWa, setFormWa] = useState('');
  const [formTgl, setFormTgl] = useState('');
  const [formPkg, setFormPkg] = useState('');
  const [formPrice, setFormPrice] = useState<number>(0);
  const [formPeriod, setFormPeriod] = useState(String(new Date().getFullYear()));
  const [formUsedGb, setFormUsedGb] = useState<number>(0);
  const [formMaxUp, setFormMaxUp] = useState('10M');
  const [formMaxDown, setFormMaxDown] = useState('20M');
  const [formMonths, setFormMonths] = useState<Record<string, PaymentStatus>>(createStarterMonths(-1));

  const curMonthStr = LIST_BULAN[new Date().getMonth()];

  const filteredClients = useMemo(() => {
    const q = search.toLowerCase().trim();
    return clients.filter((c) => {
      const matchQuery =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        c.ip.toLowerCase().includes(q);
      if (!matchQuery) return false;
      if (typeFilter !== 'Semua' && c.tipeAkun !== typeFilter) return false;
      const statusBulanIni = c.months?.[curMonthStr] || 'Belum Lunas';
      const unpaid = getUnpaidMonthsUntilNow(c);
      if (statusFilter === 'Lunas' && statusBulanIni !== 'Lunas') return false;
      if (statusFilter === 'Belum Lunas' && unpaid.length === 0) return false;
      return true;
    });
  }, [clients, search, statusFilter, typeFilter, curMonthStr]);

  const openNewModal = () => {
    const defaultPkg = config.packages[0] || {
      name: 'Home Lite 10 Mbps',
      price: 150000,
      maxUpload: '5M',
      maxDownload: '10M',
    };
    setEditingOriginalId(null);
    setFormName('');
    setFormTipe('Static');
    setFormIp('');
    setFormId('');
    setFormWa('');
    setFormTgl(new Date().toISOString().split('T')[0]);
    setFormPkg(defaultPkg.name);
    setFormPrice(defaultPkg.price);
    setFormPeriod(String(new Date().getFullYear()));
    setFormUsedGb(0);
    setFormMaxUp(defaultPkg.maxUpload || '10M');
    setFormMaxDown(defaultPkg.maxDownload || '20M');
    setFormMonths(createStarterMonths(-1));
    setModalOpen(true);
  };

  const openEditModal = (c: ClientRecord) => {
    setEditingOriginalId(c.id);
    setFormName(c.name);
    setFormTipe(c.tipeAkun);
    setFormIp(c.ip);
    setFormId(c.id);
    setFormWa(c.wa || '');
    setFormTgl(c.tglPasang || '');
    setFormPkg(c.package);
    setFormPrice(c.price);
    setFormPeriod(c.period || String(new Date().getFullYear()));
    setFormUsedGb(c.usedGb || 0);
    setFormMaxUp(c.maxUpload || '10M');
    setFormMaxDown(c.maxDownload || '20M');
    const monthsCopy: Record<string, PaymentStatus> = {};
    LIST_BULAN.forEach((m) => {
      monthsCopy[m] = c.months?.[m] === 'Lunas' ? 'Lunas' : 'Belum Lunas';
    });
    setFormMonths(monthsCopy);
    setModalOpen(true);
  };

  const handlePackageChange = (pkgName: string) => {
    setFormPkg(pkgName);
    const found = config.packages.find((p) => p.name === pkgName);
    if (found) {
      setFormPrice(found.price);
      if (found.maxUpload) setFormMaxUp(found.maxUpload);
      if (found.maxDownload) setFormMaxDown(found.maxDownload);
    }
  };

  const handleProrata = () => {
    const pkgObj = config.packages.find((p) => p.name === formPkg);
    const fullPrice = pkgObj ? pkgObj.price : formPrice;
    const res = calculateProrata(formTgl, fullPrice);
    if (!res) {
      notify('error', 'Pilih Tanggal Pasang dan Paket terlebih dahulu!');
      return;
    }
    setFormPrice(res.price);
    notify('success', `Prorata ${res.activeDays}/${res.totalDays} hari = ${formatRupiah(res.price)}`);
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const generatedId = editingOriginalId || formId || autoGenerateClientId(formName, formIp);
    if (!formName.trim() || !formIp.trim() || !generatedId) {
      notify('error', 'Nama Lengkap dan Akun (IP/User) wajib diisi!');
      return;
    }

    const existing = clients.find((c) => c.id === generatedId);
    const record: ClientRecord = {
      id: generatedId,
      name: formName.trim(),
      ip: formIp.trim(),
      wa: formWa.trim(),
      tglPasang: formTgl,
      package: formPkg,
      price: Number(formPrice) || 0,
      period: formPeriod,
      tipeAkun: formTipe,
      months: formMonths,
      usedGb: Number(formUsedGb) || 0,
      maxUpload: formMaxUp || '10M',
      maxDownload: formMaxDown || '20M',
      isOnline: existing?.isOnline ?? true,
      isIsolated: existing?.isIsolated ?? false,
    };

    await onSaveClient(record);
    notify('success', editingOriginalId ? 'Profil klien diperbarui!' : 'Pelanggan baru berhasil ditambahkan!');
    setModalOpen(false);
  };

  const handleExecuteQuickPay = async (statusTarget: PaymentStatus) => {
    if (!quickPayClient) return;
    const updated: ClientRecord = {
      ...quickPayClient,
      months: {
        ...quickPayClient.months,
        [quickPayMonth]: statusTarget,
      },
      isIsolated: statusTarget === 'Lunas' ? false : quickPayClient.isIsolated,
      isOnline: statusTarget === 'Lunas' ? true : quickPayClient.isOnline,
    };
    await onSaveClient(updated);

    if (statusTarget === 'Lunas' && quickPayClient.isIsolated) {
      authorizedFetch('/api/mikrotik/isolir', sessionToken, {
        method: 'POST',
        body: JSON.stringify({
          config: config.mikrotik,
          clientId: quickPayClient.id,
          tipeAkun: quickPayClient.tipeAkun,
          ipOrUser: quickPayClient.ip,
          actionTarget: 'UNISOLIR',
        }),
      }).catch(() => {});
    }

    notify('success', `Bulan ${quickPayMonth} diubah menjadi ${statusTarget}!`);
    setQuickPayClient(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Database Klien</h2>
          <p className="text-sm theme-text-muted mt-1">
            Kelola pelanggan, paket internet, profil kecepatan MikroTik, dan status pembayaran.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewModal}
          className="px-4 py-2.5 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
        >
          <UserPlus className="w-4 h-4" /> Tambah Klien
        </button>
      </div>

      {/* Filter Toolbar + View Mode Switch */}
      <div className="theme-card border theme-border p-3 rounded-2xl flex flex-col lg:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, ID, IP/Username..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-900 border theme-border text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
          />
        </div>
        <div className="flex flex-wrap sm:flex-nowrap gap-2 items-center">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'Semua' | 'Lunas' | 'Belum Lunas')}
            className="flex-1 sm:flex-none border theme-border rounded-xl px-3.5 py-2 bg-slate-100 dark:bg-slate-900 text-xs font-semibold cursor-pointer"
          >
            <option value="Semua">Semua Status</option>
            <option value="Lunas">Lunas (Bulan Ini)</option>
            <option value="Belum Lunas">Ada Tunggakan</option>
          </select>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'Semua' | AccountType)}
            className="flex-1 sm:flex-none border theme-border rounded-xl px-3.5 py-2 bg-slate-100 dark:bg-slate-900 text-xs font-semibold cursor-pointer"
          >
            <option value="Semua">Semua Tipe Akun</option>
            <option value="Static">Static IP</option>
            <option value="PPPoE">PPPoE</option>
            <option value="Hotspot">Hotspot</option>
          </select>
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('card')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                viewMode === 'card'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'theme-text-muted'
              }`}
              title="Mode Kartu"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Kartu</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                viewMode === 'table'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'theme-text-muted'
              }`}
              title="Mode Tabel"
            >
              <List className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Tabel</span>
            </button>
          </div>
        </div>
      </div>

      {/* Card Mode View */}
      {viewMode === 'card' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredClients.length === 0 ? (
            <div className="md:col-span-2 xl:col-span-3 theme-card border theme-border rounded-2xl p-8 text-center text-sm theme-text-muted">
              Tidak ada pelanggan yang cocok dengan pencarian Anda.
            </div>
          ) : (
            filteredClients.map((c) => {
              const unpaid = getUnpaidMonthsUntilNow(c);
              const totalDebt = unpaid.length * (Number(c.price) || 0);
              const thisMonthStatus = c.months?.[curMonthStr] || 'Belum Lunas';
              const usedGb = Number(c.usedGb) || 0;

              return (
                <div
                  key={c.id}
                  className="theme-card border theme-border rounded-2xl p-4 flex flex-col justify-between gap-3.5"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => setDetailClient(c)}
                          className="text-left font-bold text-base hover:text-[var(--primary)] truncate block cursor-pointer"
                        >
                          {c.name}
                        </button>
                        <p className="text-[11px] font-mono theme-text-muted truncate">
                          {c.id} · {c.tipeAkun} · {c.ip}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-bold shrink-0 whitespace-nowrap ${
                          thisMonthStatus === 'Lunas'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {thisMonthStatus}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t theme-border text-xs">
                      <div>
                        <p className="text-[11px] theme-text-muted">Paket</p>
                        <p className="font-semibold truncate">{c.package}</p>
                        <p className="text-[11px] font-mono theme-text-muted">
                          {c.maxUpload}/{c.maxDownload} · Tempo Tgl {getJatuhTempoStr(c.tglPasang)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] theme-text-muted">Tunggakan</p>
                        <p className="font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                          {formatRupiah(totalDebt)}
                        </p>
                        <p className="text-[11px] theme-text-muted tabular-nums">
                          {unpaid.length === 0 ? 'Aman' : `${unpaid.length} bln belum bayar`}
                        </p>
                      </div>
                    </div>

                    <div className="flex justify-between text-[11px] font-mono theme-text-muted tabular-nums">
                      <span>Trafik Terpakai</span>
                      <span className="font-semibold text-slate-700 dark:text-slate-200">{usedGb} GB</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-2.5 border-t theme-border">
                    <button
                      type="button"
                      onClick={() => {
                        setQuickPayClient(c);
                        setQuickPayMonth(curMonthStr);
                      }}
                      className="flex-1 min-w-[84px] py-2 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Zap className="w-3.5 h-3.5" /> Bayar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDirectDownloadPdf(c)}
                      className="flex-1 min-w-[84px] py-2 px-2.5 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <FileDown className="w-3.5 h-3.5" /> Invoice
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailClient(c)}
                      className="p-2 rounded-xl border theme-border hover:bg-slate-500/10 cursor-pointer"
                      title="Detail Pelanggan"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(c)}
                      className="p-2 rounded-xl border theme-border hover:bg-slate-500/10 cursor-pointer"
                      title="Edit Data"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const link = `${portalBaseUrl}?portal=client&id=${encodeURIComponent(c.id)}`;
                        navigator.clipboard.writeText(link);
                        notify('success', 'Tautan Portal Mandiri disalin!');
                      }}
                      className="p-2 rounded-xl border theme-border hover:bg-slate-500/10 cursor-pointer"
                      title="Salin Link Portal"
                    >
                      <Share2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (pendingDeleteId !== c.id) {
                          setPendingDeleteId(c.id);
                          notify('warning', `Klik hapus sekali lagi untuk menghapus "${c.name}".`);
                          window.setTimeout(() => setPendingDeleteId((prev) => (prev === c.id ? null : prev)), 4500);
                          return;
                        }
                        setPendingDeleteId(null);
                        onDeleteClient(c.id);
                        notify('info', 'Klien dihapus.');
                      }}
                      className={`p-2 rounded-xl border cursor-pointer ${
                        pendingDeleteId === c.id
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'theme-border text-rose-500 hover:bg-rose-500/10'
                      }`}
                      title={pendingDeleteId === c.id ? 'Konfirmasi Hapus' : 'Hapus'}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
      <div className="theme-card border theme-border rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm whitespace-nowrap min-w-[900px]">
            <thead className="bg-slate-50/70 dark:bg-slate-800/40 border-b theme-border">
              <tr>
                <th className="p-4 font-bold text-[11px] uppercase theme-text-muted">ID Pelanggan</th>
                <th className="p-4 font-bold text-[11px] uppercase theme-text-muted">Nama</th>
                <th className="p-4 font-bold text-[11px] uppercase theme-text-muted">Tipe & Akun</th>
                <th className="p-4 font-bold text-[11px] uppercase theme-text-muted">Tgl Pasang & Tempo</th>
                <th className="p-4 font-bold text-[11px] uppercase theme-text-muted">Paket &amp; Kecepatan</th>
                <th className="p-4 font-bold text-[11px] uppercase theme-text-muted">Tunggakan (Rp)</th>
                <th className="p-4 font-bold text-[11px] uppercase theme-text-muted">Bulan Ini</th>
                <th className="p-4 font-bold text-[11px] uppercase theme-text-muted text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y theme-border">
              {filteredClients.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center theme-text-muted">
                    Tidak ada pelanggan yang cocok dengan pencarian Anda.
                  </td>
                </tr>
              ) : (
                filteredClients.map((c) => {
                  const unpaid = getUnpaidMonthsUntilNow(c);
                  const totalDebt = unpaid.length * (Number(c.price) || 0);
                  const thisMonthStatus = c.months?.[curMonthStr] || 'Belum Lunas';
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="p-4 font-mono font-bold text-slate-400">{c.id}</td>
                      <td className="p-4 font-bold">
                        <button
                          type="button"
                          onClick={() => setDetailClient(c)}
                          className="text-left hover:text-[var(--primary)] hover:underline cursor-pointer"
                        >
                          {c.name}
                        </button>
                      </td>
                      <td className="p-4">
                        <span className="text-[10px] font-extrabold uppercase text-blue-500">{c.tipeAkun}</span>
                        <div className="font-mono text-blue-500 font-semibold text-xs mt-0.5">{c.ip}</div>
                        <div className="text-[11px] theme-text-muted mt-0.5">WA: {c.wa || '-'}</div>
                      </td>
                      <td className="p-4">
                        <div className="text-xs font-semibold">{formatTanggalTampil(c.tglPasang)}</div>
                        <div className="text-[11px] text-amber-500 font-bold mt-0.5">
                          Tgl {getJatuhTempoStr(c.tglPasang)} / Bln
                        </div>
                      </td>
                      <td className="p-4 text-xs">
                        <div className="font-semibold">{c.package}</div>
                        <div className="font-mono text-[11px] theme-text-muted mt-0.5">
                          {c.maxUpload}/{c.maxDownload} · {c.usedGb || 0} GB
                        </div>
                      </td>
                      <td className="p-4">
                        <div className="font-black text-rose-500 tabular-nums">{formatRupiah(totalDebt)}</div>
                        <div className="text-[11px] font-bold mt-0.5">
                          {unpaid.length === 0 ? (
                            <span className="text-emerald-500">Aman</span>
                          ) : (
                            <span className="text-rose-500">{unpaid.length} Bln Tertunggak</span>
                          )}
                        </div>
                      </td>
                      <td className="p-4">
                        <span
                          className={`px-2.5 py-1 rounded-md text-[10px] font-black uppercase border ${
                            thisMonthStatus === 'Lunas'
                              ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/25'
                              : 'bg-rose-500/10 text-rose-500 border-rose-500/25'
                          }`}
                        >
                          {thisMonthStatus}
                        </span>
                      </td>
                      <td className="p-4 text-center space-x-1 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setQuickPayClient(c);
                            setQuickPayMonth(curMonthStr);
                          }}
                          className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-500 hover:bg-emerald-600 hover:text-white inline-flex items-center justify-center cursor-pointer"
                          title="Quick Pay 1-Klik"
                        >
                          <Zap className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDetailClient(c)}
                          className="w-8 h-8 rounded-lg bg-indigo-500/15 text-indigo-500 hover:bg-indigo-600 hover:text-white inline-flex items-center justify-center cursor-pointer"
                          title="Detail Pelanggan"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDirectDownloadPdf(c)}
                          className="w-8 h-8 rounded-lg bg-sky-500/15 text-sky-500 hover:bg-sky-600 hover:text-white inline-flex items-center justify-center cursor-pointer"
                          title="Unduh Invoice PDF"
                        >
                          <FileDown className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setInvoiceClient(c)}
                          className="w-8 h-8 rounded-lg bg-blue-500/15 text-blue-500 hover:bg-blue-600 hover:text-white inline-flex items-center justify-center cursor-pointer"
                          title="Preview & Kirim Invoice"
                        >
                          <FileText className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(c)}
                          className="w-8 h-8 rounded-lg bg-amber-500/15 text-amber-500 hover:bg-amber-600 hover:text-white inline-flex items-center justify-center cursor-pointer"
                          title="Edit Data"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (pendingDeleteId !== c.id) {
                              setPendingDeleteId(c.id);
                              notify('warning', `Klik hapus sekali lagi untuk menghapus "${c.name}".`);
                              window.setTimeout(() => setPendingDeleteId((prev) => (prev === c.id ? null : prev)), 4500);
                              return;
                            }
                            setPendingDeleteId(null);
                            onDeleteClient(c.id);
                            notify('info', 'Klien dihapus.');
                          }}
                          className={`w-8 h-8 rounded-lg inline-flex items-center justify-center cursor-pointer ${
                            pendingDeleteId === c.id
                              ? 'bg-rose-600 text-white ring-2 ring-rose-400'
                              : 'bg-rose-500/15 text-rose-500 hover:bg-rose-600 hover:text-white'
                          }`}
                          title={pendingDeleteId === c.id ? 'Konfirmasi Hapus' : 'Hapus'}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const link = `${portalBaseUrl}?portal=client&id=${encodeURIComponent(c.id)}`;
                            navigator.clipboard.writeText(link);
                            notify('success', 'Tautan Portal Mandiri disalin!');
                          }}
                          className="w-8 h-8 rounded-lg bg-purple-500/15 text-purple-500 hover:bg-purple-600 hover:text-white inline-flex items-center justify-center cursor-pointer"
                          title="Share Link Cek"
                        >
                          <Share2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* QUICK PAY MODAL */}
      {quickPayClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-4">
          <div className="w-full max-w-md bg-slate-900 text-white rounded-[2rem] p-6 space-y-5 border border-blue-500/30 shadow-2xl">
            <div className="flex justify-between items-center border-b border-slate-700 pb-3">
              <h3 className="font-bold text-lg text-emerald-400 flex items-center gap-2">
                <Zap className="w-5 h-5" /> Pembayaran Kilat 1-Klik
              </h3>
              <button
                type="button"
                onClick={() => setQuickPayClient(null)}
                className="w-8 h-8 rounded-full bg-slate-800 flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-slate-800/80 p-4 rounded-2xl border border-slate-700">
              <p className="text-[10px] uppercase font-bold text-slate-400">Pelanggan</p>
              <h4 className="text-lg font-black">{quickPayClient.name}</h4>
              <p className="text-xs text-blue-400 font-mono mt-0.5">
                ID: {quickPayClient.id} | IP: {quickPayClient.ip} | {formatRupiah(quickPayClient.price)}
              </p>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-slate-400 mb-1.5">
                Pilih Bulan Pembayaran
              </label>
              <select
                value={quickPayMonth}
                onChange={(e) => setQuickPayMonth(e.target.value)}
                className="w-full p-3 rounded-xl bg-slate-950 border border-slate-700 text-sm font-bold text-white cursor-pointer"
              >
                {LIST_BULAN.map((m) => (
                  <option key={m} value={m}>
                    {m} — Status: ({quickPayClient.months?.[m] || 'Belum Lunas'})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => handleExecuteQuickPay('Lunas')}
                className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" /> Tandai LUNAS
              </button>
              <button
                type="button"
                onClick={() => handleExecuteQuickPay('Belum Lunas')}
                className="w-full py-2.5 rounded-xl border border-rose-500/40 text-rose-400 hover:bg-rose-500/10 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" /> Set Belum Lunas
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ADD / EDIT CLIENT MODAL */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-xl theme-card border theme-border rounded-[2rem] shadow-2xl p-6 sm:p-8 space-y-5 my-auto">
            <div className="flex justify-between items-center border-b theme-border pb-4">
              <h3 className="font-extrabold text-xl">
                {editingOriginalId ? 'Edit Profil Pelanggan' : 'Registrasi Pelanggan Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">
                    Nama Lengkap
                  </label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormName(val);
                      if (!editingOriginalId) setFormId(autoGenerateClientId(val, formIp));
                    }}
                    className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">
                    Tipe Akun MikroTik
                  </label>
                  <select
                    value={formTipe}
                    onChange={(e) => setFormTipe(e.target.value as AccountType)}
                    className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm font-bold cursor-pointer"
                  >
                    <option value="Static">Static IP</option>
                    <option value="PPPoE">PPPoE</option>
                    <option value="Hotspot">Hotspot</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">
                    Akun (IP / Username)
                  </label>
                  <input
                    type="text"
                    required
                    value={formIp}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormIp(val);
                      if (!editingOriginalId) setFormId(autoGenerateClientId(formName, val));
                    }}
                    placeholder="192.168.10.15 / user_pppoe"
                    className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">Auto ID</label>
                  <input
                    type="text"
                    readOnly
                    value={formId}
                    className="w-full p-2.5 border border-blue-500/30 rounded-xl bg-blue-500/10 text-sm font-mono font-bold text-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">No WhatsApp</label>
                  <input
                    type="text"
                    value={formWa}
                    onChange={(e) => setFormWa(e.target.value)}
                    placeholder="08123456789"
                    className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">Tahun Periode</label>
                  <input
                    type="number"
                    value={formPeriod}
                    onChange={(e) => setFormPeriod(e.target.value)}
                    className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm"
                  />
                </div>
              </div>

              <div className="bg-blue-500/10 p-4 rounded-2xl border border-blue-500/20 space-y-2.5">
                <div className="flex justify-between items-center">
                  <label className="text-[11px] font-bold uppercase text-blue-500">
                    Tanggal Pasang (Aktivasi)
                  </label>
                  <button
                    type="button"
                    onClick={handleProrata}
                    className="px-3 py-1 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Calculator className="w-3.5 h-3.5" /> Hitung Prorata
                  </button>
                </div>
                <input
                  type="date"
                  value={formTgl}
                  onChange={(e) => setFormTgl(e.target.value)}
                  className="w-full p-2.5 border theme-border rounded-xl bg-white dark:bg-slate-900 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">Paket Internet</label>
                  <select
                    value={formPkg}
                    onChange={(e) => handlePackageChange(e.target.value)}
                    className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm cursor-pointer"
                  >
                    {config.packages.map((p) => (
                      <option key={p.name} value={p.name}>
                        {p.name} ({formatRupiah(p.price)})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">Biaya (Rp)</label>
                  <input
                    type="number"
                    value={formPrice}
                    onChange={(e) => setFormPrice(Number(e.target.value))}
                    className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase theme-text-muted mb-1">Trafik Terpakai (GB)</label>
                  <input
                    type="number"
                    value={formUsedGb}
                    onChange={(e) => setFormUsedGb(Number(e.target.value))}
                    className="w-full p-2 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase theme-text-muted mb-1">Max Upload</label>
                  <input
                    type="text"
                    value={formMaxUp}
                    onChange={(e) => setFormMaxUp(e.target.value)}
                    className="w-full p-2 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase theme-text-muted mb-1">Max Download</label>
                  <input
                    type="text"
                    value={formMaxDown}
                    onChange={(e) => setFormMaxDown(e.target.value)}
                    className="w-full p-2 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="border-t theme-border pt-4">
                <p className="text-xs font-bold uppercase text-center text-[var(--primary)] mb-3">
                  Centang Bulan Lunas
                </p>
                <div className="grid grid-cols-4 gap-2">
                  {LIST_BULAN.map((m) => {
                    const isLunas = formMonths[m] === 'Lunas';
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() =>
                          setFormMonths((prev) => ({
                            ...prev,
                            [m]: isLunas ? 'Belum Lunas' : 'Lunas',
                          }))
                        }
                        className={`p-2 rounded-xl text-xs font-bold border-2 flex flex-col items-center cursor-pointer transition-all ${
                          isLunas
                            ? 'bg-emerald-500 text-white border-emerald-500'
                            : 'bg-slate-100 dark:bg-slate-800 theme-text-muted border-transparent'
                        }`}
                      >
                        <span>{m}</span>
                        <span className="text-[9px] opacity-90">{isLunas ? 'Lunas' : 'Belum'}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t theme-border">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-5 py-2.5 border theme-border text-sm font-bold rounded-xl cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-[var(--primary)] text-white text-sm font-bold rounded-xl shadow-lg cursor-pointer"
                >
                  Simpan Data
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DETAIL PELANGGAN MODAL */}
      {detailClient && (() => {
        const unpaidList = getUnpaidMonthsUntilNow(detailClient);
        const totalTagihan = unpaidList.length * (Number(detailClient.price) || 0);
        const usedGb = Number(detailClient.usedGb) || 0;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 backdrop-blur-sm p-4 overflow-y-auto">
            <div className="w-full max-w-2xl theme-card border theme-border rounded-[2rem] shadow-2xl p-6 sm:p-8 space-y-5 my-auto">
              <div className="flex items-start justify-between gap-4 border-b theme-border pb-4">
                <div>
                  <span className="text-[11px] font-mono font-bold text-blue-500 uppercase">
                    ID: {detailClient.id} · {detailClient.tipeAkun}
                  </span>
                  <h3 className="text-xl font-black mt-0.5">{detailClient.name}</h3>
                  <p className="text-xs theme-text-muted mt-0.5 font-mono">
                    IP/User: {detailClient.ip} · WA: {detailClient.wa || '-'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailClient(null)}
                  className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 hover:text-rose-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Service Profile & Bandwidth Summary */}
              <div className="p-4 rounded-2xl bg-slate-500/5 border theme-border space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                  <span className="flex items-center gap-1.5 text-blue-500 uppercase">
                    <Activity className="w-4 h-4" /> Profil Layanan &amp; Penggunaan Bandwidth
                  </span>
                  <span className="font-mono tabular-nums">
                    {detailClient.maxUpload || '10M'} Up / {detailClient.maxDownload || '20M'} Down
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>{detailClient.package}</span>
                  <span className="font-mono tabular-nums theme-text-muted">
                    Total Trafik: {usedGb} GB
                  </span>
                </div>
              </div>

              {/* Billing Status */}
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="uppercase theme-text-muted">
                    Status Tagihan Periode {detailClient.period}
                  </span>
                  <span className="text-base font-black text-rose-500 tabular-nums">
                    Total Tunggakan: {formatRupiah(totalTagihan)}
                  </span>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                  {LIST_BULAN.map((m) => {
                    const lunas = detailClient.months?.[m] === 'Lunas';
                    return (
                      <div
                        key={m}
                        className={`p-2 rounded-xl text-center text-xs font-bold border ${
                          lunas
                            ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
                            : 'bg-rose-500/10 text-rose-500 border-rose-500/25'
                        }`}
                      >
                        <div>{m}</div>
                        <div className="text-[10px] opacity-85">{lunas ? 'Lunas' : 'Belum'}</div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Actions including Unduh Invoice PDF with QRIS Dinamis */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-4 border-t theme-border">
                <p className="text-[11px] theme-text-muted flex items-center gap-1.5">
                  <QrCode className="w-4 h-4 text-blue-500 shrink-0" />
                  PDF mencakup rincian bandwidth, tagihan &amp; QRIS dinamis.
                </p>
                <div className="flex flex-wrap gap-2 justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailClient;
                      setDetailClient(null);
                      setInvoiceClient(target);
                    }}
                    className="px-4 py-2.5 rounded-xl border theme-border text-xs font-bold hover:bg-slate-500/10 flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileText className="w-4 h-4" /> Preview &amp; QRIS
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDirectDownloadPdf(detailClient)}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white text-xs font-bold shadow-lg shadow-blue-600/25 flex items-center gap-2 cursor-pointer"
                  >
                    <FileDown className="w-4 h-4" /> Unduh Invoice
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* INVOICE MODAL */}
      <InvoiceModal
        client={invoiceClient}
        config={config}
        portalBaseUrl={portalBaseUrl}
        onClose={() => setInvoiceClient(null)}
        onUpdateConfig={onUpdateConfig}
        notify={notify}
      />
    </div>
  );
};
