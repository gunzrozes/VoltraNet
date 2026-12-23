import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  AlertCircle,
  Calculator,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Download,
  Edit3,
  Eye,
  FileDown,
  FileText,
  LayoutGrid,
  List,
  Pencil,
  QrCode,
  Search,
  Share2,
  ShieldAlert,
  Table2,
  Trash2,
  Undo2,
  UserPlus,
  Users,
  Wallet,
  Wifi,
  WifiOff,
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
  extractRecordYear,
  formatRupiah,
  formatTanggalTampil,
  getJatuhTempoStr,
  getUnpaidMonthsUntilNow,
} from '../lib/utils';
import { InvoiceModal } from './InvoiceModal';
import { downloadClientInvoicePdf } from '../lib/invoicePdf';
import { YearPeriodSelect } from './YearPeriodSelect';
import { sanitizeSheetId } from '../lib/googleSheets';

interface PelangganTabProps {
  config: AppConfig;
  clients: ClientRecord[];
  sessionToken: string | null;
  portalBaseUrl: string;
  selectedYear?: string;
  availableYears?: string[];
  onChangeYear?: (year: string) => void;
  onSaveClient: (client: ClientRecord) => Promise<void> | void;
  onDeleteClient: (clientId: string) => Promise<void> | void;
  onUpdateConfig?: (updater: Partial<AppConfig> | ((prev: AppConfig) => AppConfig)) => void;
  notify: (type: 'success' | 'error' | 'info' | 'warning', text: string) => void;
}

type ViewMode = 'sheet' | 'table' | 'card';

const SHEET_LETTERS_MONTHS = ['O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z'] as const;

export const PelangganTab: React.FC<PelangganTabProps> = ({
  config,
  clients,
  sessionToken,
  portalBaseUrl,
  selectedYear = 'all',
  availableYears = [],
  onChangeYear,
  onSaveClient,
  onDeleteClient,
  onUpdateConfig,
  notify,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'Semua' | 'Lunas' | 'Nunggak' | 'NunggakBerat' | 'TertundaBulanIni' | 'Isolir'
  >('Semua');
  const [typeFilter, setTypeFilter] = useState<'Semua' | AccountType>('Semua');
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    if (typeof window === 'undefined') return 'sheet';
    return window.innerWidth < 1024 ? 'card' : 'sheet';
  });

  const [invoiceClient, setInvoiceClient] = useState<ClientRecord | null>(null);
  const [detailClientId, setDetailClientId] = useState<string | null>(null);
  const [quickPayClient, setQuickPayClient] = useState<ClientRecord | null>(null);
  const [quickPayMonth, setQuickPayMonth] = useState<string>(LIST_BULAN[new Date().getMonth()]);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  // Inline price editor state for Sheet A–Z view
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [editingPriceDraft, setEditingPriceDraft] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const priceInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (editingPriceId && priceInputRef.current) {
      priceInputRef.current.focus();
      priceInputRef.current.select();
    }
  }, [editingPriceId]);

  const detailClient = useMemo(
    () => (detailClientId ? clients.find((c) => c.id === detailClientId) || null : null),
    [detailClientId, clients]
  );

  const curMonthStr = LIST_BULAN[new Date().getMonth()];
  const currentYearStr = String(new Date().getFullYear());

  const yearScopedClients = useMemo(() => {
    if (selectedYear === 'all') return clients;
    return clients.filter((c) => (extractRecordYear(c.period) || currentYearStr) === selectedYear);
  }, [clients, selectedYear, currentYearStr]);

  // Live KPI metrics
  const isPastSelectedYear =
    selectedYear !== 'all' && Number(selectedYear) < new Date().getFullYear();

  useEffect(() => {
    if (isPastSelectedYear && statusFilter === 'TertundaBulanIni') {
      setStatusFilter('Nunggak');
    }
  }, [isPastSelectedYear, statusFilter]);

  const kpi = useMemo(() => {
    let monthlyPotential = 0;
    let totalDebt = 0;
    let onlineCount = 0;
    let isolatedCount = 0;
    let paidThisMonth = 0;
    let paidFullCount = 0;
    let clientsWithDebt = 0;
    let heavyDebtCount = 0;
    let unpaidThisMonthCount = 0;
    let staticCount = 0;
    let pppoeCount = 0;
    let hotspotCount = 0;

    for (const c of yearScopedClients) {
      const price = Number(c.price) || 0;
      monthlyPotential += price;
      if (c.isOnline) onlineCount++;
      if (c.isIsolated) isolatedCount++;
      if (c.months?.[curMonthStr] === 'Lunas') paidThisMonth++;
      else unpaidThisMonthCount++;
      const unpaid = getUnpaidMonthsUntilNow(c);
      if (unpaid.length > 0) {
        clientsWithDebt++;
        totalDebt += unpaid.length * price;
        if (unpaid.length >= 2) heavyDebtCount++;
      } else {
        paidFullCount++;
      }
      if (c.tipeAkun === 'PPPoE') pppoeCount++;
      else if (c.tipeAkun === 'Hotspot') hotspotCount++;
      else staticCount++;
    }

    return {
      totalClients: yearScopedClients.length,
      monthlyPotential,
      totalDebt,
      onlineCount,
      isolatedCount,
      paidThisMonth,
      paidFullCount,
      clientsWithDebt,
      heavyDebtCount,
      unpaidThisMonthCount,
      staticCount,
      pppoeCount,
      hotspotCount,
    };
  }, [yearScopedClients, curMonthStr]);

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

  // Inline 1-click month toggle
  const handleToggleMonth = async (c: ClientRecord, month: string) => {
    const currentStatus = c.months?.[month] === 'Lunas' ? 'Lunas' : 'Belum Lunas';
    const nextStatus: PaymentStatus = currentStatus === 'Lunas' ? 'Belum Lunas' : 'Lunas';
    const updated: ClientRecord = {
      ...c,
      months: {
        ...c.months,
        [month]: nextStatus,
      },
    };
    await onSaveClient(updated);
    notify(
      nextStatus === 'Lunas' ? 'success' : 'info',
      `${c.name} · ${month}: ${nextStatus} (auto-sync aktif)`
    );
  };

  // Inline 1-click Online / Offline toggle
  const handleToggleOnline = async (c: ClientRecord) => {
    const nextOnline = !c.isOnline;
    await onSaveClient({ ...c, isOnline: nextOnline });
    notify(
      nextOnline ? 'success' : 'warning',
      `${c.name} diset ${nextOnline ? 'ONLINE' : 'OFFLINE'}.`
    );
  };

  // Inline 1-click Isolir toggle
  const handleToggleIsolir = async (c: ClientRecord) => {
    const nextIsolated = !c.isIsolated;
    await onSaveClient({ ...c, isIsolated: nextIsolated });
    notify(
      nextIsolated ? 'warning' : 'success',
      `${c.name} Isolir: ${nextIsolated ? 'YA' : 'TIDAK'} (auto-sync ke Sheets).`
    );
  };

  // Inline price save
  const startEditPrice = (c: ClientRecord) => {
    setEditingPriceId(c.id);
    setEditingPriceDraft(String(Number(c.price) || 0));
  };

  const commitEditPrice = async (c: ClientRecord) => {
    const cleaned = editingPriceDraft.replace(/[^\d]/g, '');
    const nextPrice = Math.max(0, Number(cleaned) || 0);
    setEditingPriceId(null);
    if (nextPrice === (Number(c.price) || 0)) return;
    await onSaveClient({ ...c, price: nextPrice });
    notify('success', `Harga ${c.name} diubah ke ${formatRupiah(nextPrice)}.`);
  };

  const handleDeleteClick = (c: ClientRecord) => {
    if (pendingDeleteId !== c.id) {
      setPendingDeleteId(c.id);
      notify('warning', `Klik hapus sekali lagi untuk menghapus "${c.name}".`);
      window.setTimeout(() => setPendingDeleteId((prev) => (prev === c.id ? null : prev)), 4500);
      return;
    }
    setPendingDeleteId(null);
    onDeleteClient(c.id);
    notify('info', 'Klien dihapus.');
  };

  const handleCopyPortal = (c: ClientRecord) => {
    const link = `${portalBaseUrl}?portal=client&id=${encodeURIComponent(c.id)}`;
    navigator.clipboard.writeText(link);
    notify('success', 'Tautan Portal Mandiri disalin!');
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
  const [formOnline, setFormOnline] = useState(true);
  const [formIsolated, setFormIsolated] = useState(false);
  const [formMonths, setFormMonths] = useState<Record<string, PaymentStatus>>(createStarterMonths(-1));

  const filteredClients = useMemo(() => {
    const q = search.toLowerCase().trim();
    return yearScopedClients.filter((c) => {
      const matchQuery =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        c.ip.toLowerCase().includes(q) ||
        (c.wa || '').toLowerCase().includes(q) ||
        (c.package || '').toLowerCase().includes(q);
      if (!matchQuery) return false;
      if (typeFilter !== 'Semua' && c.tipeAkun !== typeFilter) return false;
      const statusBulanIni = c.months?.[curMonthStr] || 'Belum Lunas';
      const unpaid = getUnpaidMonthsUntilNow(c);
      if (statusFilter === 'Lunas') {
        if (isPastSelectedYear ? unpaid.length > 0 : statusBulanIni !== 'Lunas') return false;
      }
      if (statusFilter === 'Nunggak' && unpaid.length === 0) return false;
      if (statusFilter === 'NunggakBerat' && unpaid.length < 2) return false;
      if (statusFilter === 'TertundaBulanIni' && statusBulanIni === 'Lunas') return false;
      if (statusFilter === 'Isolir' && !c.isIsolated) return false;
      return true;
    });
  }, [yearScopedClients, search, statusFilter, typeFilter, curMonthStr, isPastSelectedYear]);

  const filteredDebtTotal = useMemo(
    () =>
      filteredClients.reduce((sum, c) => {
        const unpaid = getUnpaidMonthsUntilNow(c);
        return sum + unpaid.length * (Number(c.price) || 0);
      }, 0),
    [filteredClients]
  );

  const selectedClients = useMemo(
    () => filteredClients.filter((c) => selectedIds.includes(c.id)),
    [filteredClients, selectedIds]
  );
  const allFilteredSelected =
    filteredClients.length > 0 && selectedClients.length === filteredClients.length;

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredClients.map((c) => c.id));
    }
  };

  const handleExportFilteredCsv = () => {
    if (filteredClients.length === 0) {
      notify('warning', 'Tidak ada data pelanggan pada filter ini untuk diekspor.');
      return;
    }
    const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = [
      'ID',
      'Nama',
      'Tipe',
      'Akun/IP',
      'WhatsApp',
      'Periode',
      'Paket',
      'Harga',
      'Status Online',
      'Isolir',
      'Bulan Belum Lunas',
      'Total Tunggakan (Rp)',
      ...LIST_BULAN,
    ];
    const rows = filteredClients.map((c) => {
      const unpaid = getUnpaidMonthsUntilNow(c);
      const debt = unpaid.length * (Number(c.price) || 0);
      return [
        c.id,
        c.name,
        c.tipeAkun || 'Static',
        c.ip,
        c.wa || '',
        c.period || currentYearStr,
        c.package,
        Number(c.price) || 0,
        c.isOnline ? 'ONLINE' : 'OFFLINE',
        c.isIsolated ? 'YA' : 'TIDAK',
        unpaid.join(' '),
        debt,
        ...LIST_BULAN.map((m) => c.months?.[m] || 'Belum Lunas'),
      ]
        .map(esc)
        .join(',');
    });
    const yrTag = selectedYear === 'all' ? 'SemuaTahun' : selectedYear;
    const blob = new Blob([`\uFEFF${headers.map(esc).join(',')}\n${rows.join('\n')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Pelanggan_${statusFilter}_${yrTag}_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify('success', `${filteredClients.length} data pelanggan berhasil diekspor ke CSV.`);
  };

  const handleCopyDebtSummary = async (list: ClientRecord[]) => {
    if (list.length === 0) {
      notify('warning', 'Tidak ada pelanggan untuk disalin.');
      return;
    }
    const header = `📋 *DAFTAR TAGIHAN & TUNGGAKAN (${selectedYear === 'all' ? 'Semua Tahun' : selectedYear})*`;
    const lines = list.map((c, i) => {
      const unpaid = getUnpaidMonthsUntilNow(c);
      const debt = unpaid.length * (Number(c.price) || 0);
      const detail = unpaid.length > 0 ? `${unpaid.join(', ')} (${formatRupiah(debt)})` : 'Lunas';
      return `${i + 1}. *${c.name}* (${c.id}) — ${detail}`;
    });
    const grandTotal = list.reduce(
      (sum, c) => sum + getUnpaidMonthsUntilNow(c).length * (Number(c.price) || 0),
      0
    );
    const text = [header, ...lines, `\nTotal Tagihan: *${formatRupiah(grandTotal)}*`].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      notify('success', `Ringkasan ${list.length} pelanggan berhasil disalin!`);
    } catch {
      notify('error', 'Gagal menyalin ke clipboard.');
    }
  };

  const handleBulkMarkPaid = async () => {
    if (selectedClients.length === 0 || bulkBusy) return;
    setBulkBusy(true);
    try {
      for (const c of selectedClients) {
        await onSaveClient({
          ...c,
          isIsolated: false,
          months: { ...c.months, [curMonthStr]: 'Lunas' },
        });
      }
      notify(
        'success',
        `${selectedClients.length} pelanggan ditandai LUNAS bulan ${curMonthStr}!`
      );
      setSelectedIds([]);
    } catch {
      notify('error', 'Sebagian pelanggan gagal diperbarui.');
    } finally {
      setBulkBusy(false);
    }
  };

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
    setFormPeriod(selectedYear !== 'all' ? selectedYear : String(new Date().getFullYear()));
    setFormUsedGb(0);
    setFormMaxUp(defaultPkg.maxUpload || '10M');
    setFormMaxDown(defaultPkg.maxDownload || '20M');
    setFormOnline(true);
    setFormIsolated(false);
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
    setFormOnline(Boolean(c.isOnline));
    setFormIsolated(Boolean(c.isIsolated));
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
    const rawCandidateId = editingOriginalId || formId || autoGenerateClientId(formName, formIp);
    const sanitizedIdObj = sanitizeSheetId(rawCandidateId);
    const generatedId = editingOriginalId ? editingOriginalId : sanitizedIdObj.id;
    if (!formName.trim() || !formIp.trim() || !generatedId) {
      notify('error', 'Nama Lengkap, Akun (IP/User), dan ID valid wajib diisi!');
      return;
    }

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
      isOnline: formOnline,
      isIsolated: formIsolated,
    };

    await onSaveClient(record);
    notify(
      'success',
      editingOriginalId ? 'Profil klien diperbarui!' : 'Pelanggan baru berhasil ditambahkan!'
    );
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

  const viewOptions: Array<{ id: ViewMode; label: string; icon: React.ReactNode; title: string }> = [
    { id: 'sheet', label: 'Sheet (A–Z)', icon: <Table2 className="w-3.5 h-3.5" />, title: 'Tampilan 26 Kolom Google Sheets (A–Z)' },
    { id: 'table', label: 'Ringkas', icon: <List className="w-3.5 h-3.5" />, title: 'Tampilan Tabel Ringkas' },
    { id: 'card', label: 'Kartu', icon: <LayoutGrid className="w-3.5 h-3.5" />, title: 'Tampilan Kartu Interaktif' },
  ];

  const kpiCards = [
    {
      label: 'Total Klien',
      value: `${kpi.totalClients}`,
      sub: `${kpi.staticCount} Static · ${kpi.pppoeCount} PPPoE · ${kpi.hotspotCount} Hotspot`,
      icon: <Users className="w-4 h-4" />,
      accent: 'text-white bg-gradient-to-br from-blue-500 to-cyan-500 border-transparent shadow-sm',
      glow: 'from-sky-50 via-white to-white dark:from-blue-950/35 dark:via-slate-900 dark:to-slate-900',
    },
    {
      label: `Tagihan / Bulan`,
      value: formatRupiah(kpi.monthlyPotential),
      sub: `${kpi.paidThisMonth}/${kpi.totalClients} Lunas bulan ${curMonthStr}`,
      icon: <Wallet className="w-4 h-4" />,
      accent: 'text-white bg-gradient-to-br from-emerald-500 to-teal-500 border-transparent shadow-sm',
      glow: 'from-emerald-50 via-white to-white dark:from-emerald-950/35 dark:via-slate-900 dark:to-slate-900',
    },
    {
      label: 'Online / Isolir',
      value: `${kpi.onlineCount} / ${kpi.isolatedCount}`,
      sub: kpi.isolatedCount > 0 ? `${kpi.isolatedCount} klien sedang diisolir` : 'Semua koneksi aman',
      icon: kpi.isolatedCount > 0 ? <ShieldAlert className="w-4 h-4" /> : <Wifi className="w-4 h-4" />,
      accent:
        kpi.isolatedCount > 0
          ? 'text-white bg-gradient-to-br from-amber-500 to-orange-500 border-transparent shadow-sm'
          : 'text-white bg-gradient-to-br from-cyan-500 to-sky-500 border-transparent shadow-sm',
      glow:
        kpi.isolatedCount > 0
          ? 'from-amber-50 via-white to-white dark:from-amber-950/35 dark:via-slate-900 dark:to-slate-900'
          : 'from-cyan-50 via-white to-white dark:from-cyan-950/35 dark:via-slate-900 dark:to-slate-900',
      pulseDot: true,
    },
    {
      label: 'Total Tunggakan',
      value: formatRupiah(kpi.totalDebt),
      sub: kpi.clientsWithDebt === 0 ? 'Tidak ada tunggakan' : `${kpi.clientsWithDebt} klien tertunggak`,
      icon: <AlertCircle className="w-4 h-4" />,
      accent: 'text-white bg-gradient-to-br from-rose-500 to-orange-500 border-transparent shadow-sm',
      glow: 'from-rose-50 via-white to-white dark:from-rose-950/35 dark:via-slate-900 dark:to-slate-900',
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div>
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight flex items-center gap-2.5">
            Database Klien
            <span className="text-[10px] font-mono font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-[color-mix(in_srgb,var(--primary)_12%,transparent)] text-[var(--primary)] border border-[color-mix(in_srgb,var(--primary)_25%,transparent)]">
              A–Z Sync
            </span>
          </h2>
          <p className="text-sm theme-text-muted mt-1">
            Struktur 26 kolom identik Google Sheets — edit harga, status, dan bulan lunas langsung dari tabel.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportFilteredCsv}
            className="px-3.5 py-2.5 rounded-xl border theme-border bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-slate-800 text-emerald-700 dark:text-emerald-400 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs"
            title="Ekspor data pelanggan sesuai filter aktif ke CSV"
          >
            <Download className="w-4 h-4" /> Export CSV
          </button>
          <motion.button
            type="button"
            whileHover={{ scale: 1.03, y: -1 }}
            whileTap={{ scale: 0.96 }}
            onClick={openNewModal}
            className="shimmer-btn px-4 py-2.5 rounded-xl bg-gradient-to-r from-[var(--primary)] to-[var(--accent-2)] hover:opacity-95 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0 shadow-lg shadow-blue-600/25"
          >
            <UserPlus className="w-4 h-4 relative z-10" />
            <span className="relative z-10">Tambah Klien</span>
          </motion.button>
        </div>
      </motion.div>

      {/* Live Animated KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {kpiCards.map((item, idx) => {
          const isDebtCard = item.label === 'Total Tunggakan';
          const isDebtActive =
            isDebtCard && (statusFilter === 'Nunggak' || statusFilter === 'NunggakBerat');
          return (
            <motion.div
              key={item.label}
              initial={{ opacity: 0, y: 14, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.32, delay: idx * 0.05, ease: [0.16, 1, 0.3, 1] }}
              whileHover={{ y: -3, transition: { duration: 0.18 } }}
              onClick={
                isDebtCard
                  ? () => setStatusFilter((prev) => (prev === 'Nunggak' ? 'Semua' : 'Nunggak'))
                  : undefined
              }
              role={isDebtCard ? 'button' : undefined}
              tabIndex={isDebtCard ? 0 : undefined}
              onKeyDown={
                isDebtCard
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setStatusFilter((prev) => (prev === 'Nunggak' ? 'Semua' : 'Nunggak'));
                      }
                    }
                  : undefined
              }
              title={
                isDebtCard ? 'Klik untuk menampilkan pelanggan tertunda / nunggak' : undefined
              }
              className={`relative overflow-hidden theme-card border rounded-2xl p-4 bg-gradient-to-br ${item.glow} ${
                isDebtCard ? 'cursor-pointer select-none' : ''
              } ${
                isDebtActive
                  ? 'border-rose-500 ring-2 ring-rose-500/25'
                  : 'theme-border'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider theme-text-muted flex items-center gap-1.5">
                    {item.label}
                    {item.pulseDot && (
                      <span className="relative flex h-2 w-2 shrink-0">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                      </span>
                    )}
                  </p>
                  <p className="text-lg sm:text-xl font-black tracking-tight tabular-nums mt-1 truncate">
                    {item.value}
                  </p>
                </div>
                <div className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${item.accent}`}>
                  {item.icon}
                </div>
              </div>
              <p className="text-[11px] theme-text-muted mt-2 truncate">
                {isDebtCard
                  ? isDebtActive
                    ? 'Filter nunggak aktif · klik reset'
                    : `${item.sub} · klik filter`
                  : item.sub}
              </p>
            </motion.div>
          );
        })}
      </div>

      {/* Filter Toolbar + 3-Way Animated View Switch */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, delay: 0.12 }}
        className="theme-card border theme-border p-3 rounded-2xl flex flex-col xl:flex-row gap-3"
      >
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, ID, IP, WhatsApp, atau paket..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-900 border theme-border text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary)] transition-shadow"
          />
        </div>
        <div className="flex flex-wrap sm:flex-nowrap gap-2 items-center">
          {onChangeYear && availableYears.length > 0 && (
            <YearPeriodSelect
              selectedYear={selectedYear}
              availableYears={availableYears}
              onChangeYear={onChangeYear}
              variant="inline"
              className="flex-1 min-w-[130px] sm:flex-none justify-between"
            />
          )}
          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(
                e.target.value as
                  | 'Semua'
                  | 'Lunas'
                  | 'Nunggak'
                  | 'NunggakBerat'
                  | 'TertundaBulanIni'
                  | 'Isolir'
              )
            }
            className="flex-1 min-w-[140px] sm:flex-none border theme-border rounded-xl px-3.5 py-2 bg-slate-100 dark:bg-slate-900 text-xs font-semibold cursor-pointer"
          >
            <option value="Semua">Semua Status</option>
            <option value="Nunggak">Tertunda / Nunggak ({kpi.clientsWithDebt})</option>
            <option value="NunggakBerat">Nunggak ≥ 2 Bln ({kpi.heavyDebtCount})</option>
            {!isPastSelectedYear && (
              <option value="TertundaBulanIni">
                Belum Lunas {curMonthStr} ({kpi.unpaidThisMonthCount})
              </option>
            )}
            <option value="Lunas">
              {isPastSelectedYear
                ? `Lunas 12 Bln (${kpi.paidFullCount})`
                : `Lunas ${curMonthStr} (${kpi.paidThisMonth})`}
            </option>
            <option value="Isolir">Isolir ({kpi.isolatedCount})</option>
          </select>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'Semua' | AccountType)}
            className="flex-1 min-w-[130px] sm:flex-none border theme-border rounded-xl px-3.5 py-2 bg-slate-100 dark:bg-slate-900 text-xs font-semibold cursor-pointer"
          >
            <option value="Semua">Semua Tipe Akun</option>
            <option value="Static">Static IP</option>
            <option value="PPPoE">PPPoE</option>
            <option value="Hotspot">Hotspot</option>
          </select>

          <div className="flex items-center gap-1 p-1 w-full sm:w-auto bg-slate-100 dark:bg-slate-800/90 rounded-xl sm:shrink-0 border theme-border">
            {viewOptions.map((opt) => {
              const isActive = viewMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setViewMode(opt.id)}
                  title={opt.title}
                  className={`relative flex-1 sm:flex-none justify-center min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                    isActive
                      ? 'text-[var(--primary)]'
                      : 'theme-text-muted hover:text-[var(--text-main)]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="pelangganViewPill"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      className="absolute inset-0 rounded-lg bg-white dark:bg-slate-900 shadow-sm border theme-border"
                    />
                  )}
                  <span className="relative z-10">{opt.icon}</span>
                  <span className="relative z-10">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </motion.div>

      {/* Quick Overdue / Payment Filter Strip */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider theme-text-muted mr-1">
            Filter Cepat ({selectedYear === 'all' ? 'Semua Tahun' : selectedYear}):
          </span>
          {(
            [
              {
                id: 'Semua',
                label: 'Semua',
                count: kpi.totalClients,
                activeCls:
                  'bg-[var(--primary)] text-white border-[var(--primary)] shadow-sm',
                idleCls: 'theme-card theme-border hover:border-[var(--primary)]/50',
              },
              {
                id: 'Nunggak',
                label: 'Tertunda / Nunggak',
                count: kpi.clientsWithDebt,
                activeCls: 'bg-rose-600 text-white border-rose-600 shadow-sm',
                idleCls:
                  kpi.clientsWithDebt > 0
                    ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25 hover:bg-rose-500/20'
                    : 'theme-card theme-border theme-text-muted',
              },
              {
                id: 'NunggakBerat',
                label: 'Nunggak ≥ 2 Bln',
                count: kpi.heavyDebtCount,
                activeCls: 'bg-orange-600 text-white border-orange-600 shadow-sm',
                idleCls:
                  kpi.heavyDebtCount > 0
                    ? 'bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/25 hover:bg-orange-500/20'
                    : 'theme-card theme-border theme-text-muted',
              },
              ...(!isPastSelectedYear
                ? [
                    {
                      id: 'TertundaBulanIni' as const,
                      label: `Belum ${curMonthStr}`,
                      count: kpi.unpaidThisMonthCount,
                      activeCls: 'bg-amber-600 text-white border-amber-600 shadow-sm',
                      idleCls:
                        kpi.unpaidThisMonthCount > 0
                          ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25 hover:bg-amber-500/20'
                          : 'theme-card theme-border theme-text-muted',
                    },
                  ]
                : []),
              {
                id: 'Lunas',
                label: isPastSelectedYear ? 'Lunas 12 Bln' : `Lunas ${curMonthStr}`,
                count: isPastSelectedYear ? kpi.paidFullCount : kpi.paidThisMonth,
                activeCls: 'bg-emerald-600 text-white border-emerald-600 shadow-sm',
                idleCls:
                  'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25 hover:bg-emerald-500/20',
              },
              ...(kpi.isolatedCount > 0 || statusFilter === 'Isolir'
                ? [
                    {
                      id: 'Isolir' as const,
                      label: 'Isolir',
                      count: kpi.isolatedCount,
                      activeCls: 'bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 border-slate-800 dark:border-slate-200 shadow-sm',
                      idleCls:
                        'bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/25 hover:bg-slate-500/20',
                    },
                  ]
                : []),
            ] as const
          ).map((btn) => {
            const active = statusFilter === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() =>
                  setStatusFilter((prev) => (prev === btn.id && btn.id !== 'Semua' ? 'Semua' : btn.id))
                }
                className={`min-h-[34px] px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                  active ? btn.activeCls : btn.idleCls
                }`}
              >
                <span>{btn.label}</span>
                <span
                  className={`font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded-md ${
                    active ? 'bg-white/20 text-current' : 'bg-black/5 dark:bg-white/10'
                  }`}
                >
                  {btn.count}
                </span>
              </button>
            );
          })}
        </div>

        {(statusFilter === 'Nunggak' ||
          statusFilter === 'NunggakBerat' ||
          statusFilter === 'TertundaBulanIni') && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-rose-500/25 bg-rose-500/[0.07] text-xs">
            <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300 font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                Menampilkan <strong>{filteredClients.length}</strong> pelanggan{' '}
                {statusFilter === 'NunggakBerat'
                  ? 'nunggak ≥ 2 bulan'
                  : statusFilter === 'TertundaBulanIni'
                  ? `belum lunas bulan ${curMonthStr}`
                  : 'tertunda / nunggak'}{' '}
                ({selectedYear === 'all' ? 'semua tahun' : `tahun ${selectedYear}`}) · Total
                tunggakan:{' '}
                <strong className="font-mono tabular-nums">
                  {formatRupiah(filteredDebtTotal)}
                </strong>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyDebtSummary(filteredClients)}
                className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer whitespace-nowrap inline-flex items-center gap-1"
              >
                <ClipboardCopy className="w-3.5 h-3.5" /> Salin Daftar Nunggak
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('Semua')}
                className="text-[11px] font-bold px-2.5 py-1 rounded-lg border border-rose-500/30 text-rose-600 dark:text-rose-300 hover:bg-rose-500/15 cursor-pointer whitespace-nowrap"
              >
                Reset Filter
              </button>
            </div>
          </div>
        )}

        {/* Multi-Select Bulk Action Bar */}
        {selectedClients.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-600 text-white shadow-lg shadow-blue-500/20">
            <span className="text-xs font-extrabold tabular-nums">
              {selectedClients.length} pelanggan dipilih
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => void handleBulkMarkPaid()}
                className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {bulkBusy ? 'Memproses...' : `Lunasi ${curMonthStr}`}
              </button>
              <button
                type="button"
                onClick={() => void handleCopyDebtSummary(selectedClients)}
                className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <ClipboardCopy className="w-3.5 h-3.5" /> Salin Ringkasan
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="px-2.5 py-1.5 rounded-xl bg-black/20 hover:bg-black/30 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                Batal Pilih
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Active View Body */}
      <AnimatePresence mode="wait">
        {viewMode === 'sheet' && (
          <motion.div
            key="view-sheet"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] theme-text-muted">
              <span className="flex items-center gap-1.5 font-semibold">
                <Table2 className="w-3.5 h-3.5 text-[var(--primary)]" />
                Menampilkan <strong className="text-[var(--text-main)]">{filteredClients.length}</strong> dari {clients.length} baris · Urutan kolom <strong>A–Z</strong> identik Google Sheets
              </span>
              <span className="hidden md:inline font-medium">
                Klik nilai <strong className="text-[var(--text-main)]">Harga</strong>, <strong className="text-[var(--text-main)]">Status/Isolir</strong>, atau <strong className="text-[var(--text-main)]">Jan–Des</strong> untuk edit instan
              </span>
            </div>

            <div className="theme-card border theme-border rounded-2xl overflow-hidden shadow-lg shadow-slate-900/5">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs whitespace-nowrap border-collapse">
                  <thead>
                    <tr className="bg-slate-900 text-slate-100 border-b border-slate-700/80">
                      <th className="sticky left-0 z-20 bg-slate-900 px-3 py-2.5 font-bold uppercase tracking-wider text-[10px] min-w-[144px] border-r border-slate-800">
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={allFilteredSelected}
                            onChange={toggleSelectAllFiltered}
                            aria-label="Pilih semua pelanggan"
                            className="w-3.5 h-3.5 rounded accent-emerald-500 cursor-pointer shrink-0"
                          />
                          <div>
                            <span className="block text-[9px] font-mono text-slate-400">A</span>
                            ID
                          </div>
                        </div>
                      </th>
                      <th className="sticky left-[144px] z-20 bg-slate-900 px-3 py-2.5 font-bold uppercase tracking-wider text-[10px] min-w-[140px] border-r border-slate-700 sticky-shadow-left">
                        <span className="block text-[9px] font-mono text-slate-400">B</span>
                        Nama
                      </th>
                      <th className="px-3 py-2.5 font-bold uppercase tracking-wider text-[10px] border-r border-slate-800">
                        <span className="block text-[9px] font-mono text-slate-400">C</span>
                        Akun / IP
                      </th>
                      <th className="px-3 py-2.5 font-bold uppercase tracking-wider text-[10px] border-r border-slate-800">
                        <span className="block text-[9px] font-mono text-slate-400">D</span>
                        Tipe Akun
                      </th>
                      <th className="px-3 py-2.5 font-bold uppercase tracking-wider text-[10px] border-r border-slate-800">
                        <span className="block text-[9px] font-mono text-slate-400">E</span>
                        WhatsApp
                      </th>
                      <th className="px-3 py-2.5 font-bold uppercase tracking-wider text-[10px] border-r border-slate-800">
                        <span className="block text-[9px] font-mono text-slate-400">F</span>
                        Tgl Pasang
                      </th>
                      <th className="px-3 py-2.5 font-bold uppercase tracking-wider text-[10px] border-r border-slate-800">
                        <span className="block text-[9px] font-mono text-slate-400">G</span>
                        Paket
                      </th>
                      <th className="px-3 py-2.5 font-bold uppercase tracking-wider text-[10px] text-right border-r border-slate-800 min-w-[116px]">
                        <span className="block text-[9px] font-mono text-emerald-400">H · Edit</span>
                        Harga
                      </th>
                      <th className="px-3 py-2.5 font-bold uppercase tracking-wider text-[10px] text-center border-r border-slate-800">
                        <span className="block text-[9px] font-mono text-slate-400">I</span>
                        Periode
                      </th>
                      <th className="px-3 py-2.5 font-bold uppercase tracking-wider text-[10px] text-right border-r border-slate-800">
                        <span className="block text-[9px] font-mono text-slate-400">J</span>
                        Trafik (GB)
                      </th>
                      <th className="px-3 py-2.5 font-bold uppercase tracking-wider text-[10px] text-center border-r border-slate-800">
                        <span className="block text-[9px] font-mono text-slate-400">K</span>
                        Max Upload
                      </th>
                      <th className="px-3 py-2.5 font-bold uppercase tracking-wider text-[10px] text-center border-r border-slate-800">
                        <span className="block text-[9px] font-mono text-slate-400">L</span>
                        Max Download
                      </th>
                      <th className="px-3 py-2.5 font-bold uppercase tracking-wider text-[10px] text-center border-r border-slate-800">
                        <span className="block text-[9px] font-mono text-slate-400">M</span>
                        Status Online
                      </th>
                      <th className="px-3 py-2.5 font-bold uppercase tracking-wider text-[10px] text-center border-r border-slate-700">
                        <span className="block text-[9px] font-mono text-slate-400">N</span>
                        Isolir
                      </th>
                      {LIST_BULAN.map((m, idx) => {
                        const isCurrent = m === curMonthStr;
                        return (
                          <th
                            key={m}
                            className={`px-2 py-2.5 font-bold uppercase tracking-wider text-[10px] text-center border-r border-slate-800 min-w-[82px] ${
                              isCurrent ? 'bg-blue-700/90 text-white' : ''
                            }`}
                          >
                            <span
                              className={`block text-[9px] font-mono ${
                                isCurrent ? 'text-blue-200' : 'text-slate-400'
                              }`}
                            >
                              {SHEET_LETTERS_MONTHS[idx]}
                            </span>
                            {m}
                          </th>
                        );
                      })}
                      <th className="sticky right-0 z-20 bg-slate-900 px-3 py-2.5 font-bold uppercase tracking-wider text-[10px] text-center sticky-shadow-right">
                        <span className="block text-[9px] font-mono text-slate-400">•</span>
                        Aksi
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y theme-border">
                    {filteredClients.length === 0 ? (
                      <tr>
                        <td colSpan={27} className="p-10 text-center theme-text-muted text-sm">
                          Tidak ada pelanggan yang cocok dengan pencarian Anda.
                        </td>
                      </tr>
                    ) : (
                      filteredClients.map((c, rowIdx) => {
                        const isEditingPrice = editingPriceId === c.id;
                        return (
                          <motion.tr
                            key={c.id}
                            initial={{ opacity: 0, x: -6 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ duration: 0.2, delay: Math.min(rowIdx * 0.02, 0.25) }}
                            className="group hover:bg-blue-500/[0.04] dark:hover:bg-blue-500/[0.08] transition-colors"
                          >
                            {/* A: ID (sticky) */}
                            <td className="sticky left-0 z-10 bg-white dark:bg-slate-950 group-hover:bg-blue-50/70 dark:group-hover:bg-slate-900 transition-colors px-3 py-2.5 font-mono font-bold text-[11px] text-slate-500 dark:text-slate-400 border-r theme-border min-w-[144px]">
                              <label className="flex items-center gap-2 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={selectedIds.includes(c.id)}
                                  onChange={() => toggleSelectId(c.id)}
                                  aria-label={`Pilih ${c.name}`}
                                  className="w-3.5 h-3.5 rounded accent-blue-600 cursor-pointer shrink-0"
                                />
                                <span className="truncate">{c.id}</span>
                              </label>
                            </td>
                            {/* B: Nama (sticky) */}
                            <td className="sticky left-[144px] z-10 bg-white dark:bg-slate-950 group-hover:bg-blue-50/70 dark:group-hover:bg-slate-900 transition-colors px-3 py-2.5 font-bold border-r theme-border sticky-shadow-left min-w-[140px]">
                              <button
                                type="button"
                                onClick={() => setDetailClientId(c.id)}
                                className="text-left hover:text-[var(--primary)] hover:underline cursor-pointer truncate max-w-[160px] block"
                                title={c.name}
                              >
                                {c.name}
                              </button>
                            </td>
                            {/* C: Akun / IP */}
                            <td className="px-3 py-2.5 font-mono font-semibold text-blue-600 dark:text-blue-400 border-r theme-border">
                              {c.ip}
                            </td>
                            {/* D: Tipe Akun */}
                            <td className="px-3 py-2.5 border-r theme-border">
                              <span
                                className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md border ${
                                  c.tipeAkun === 'PPPoE'
                                    ? 'bg-indigo-500/10 text-indigo-500 border-indigo-500/20'
                                    : c.tipeAkun === 'Hotspot'
                                    ? 'bg-amber-500/10 text-amber-500 border-amber-500/20'
                                    : 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/20'
                                }`}
                              >
                                {c.tipeAkun}
                              </span>
                            </td>
                            {/* E: WhatsApp */}
                            <td className="px-3 py-2.5 font-mono tabular-nums theme-text-muted border-r theme-border">
                              {c.wa || '-'}
                            </td>
                            {/* F: Tgl Pasang */}
                            <td className="px-3 py-2.5 font-mono tabular-nums border-r theme-border">
                              {c.tglPasang || '-'}
                            </td>
                            {/* G: Paket */}
                            <td className="px-3 py-2.5 font-semibold border-r theme-border">
                              {c.package}
                            </td>
                            {/* H: Harga (inline click-to-edit) */}
                            <td className="px-2 py-1.5 text-right border-r theme-border">
                              {isEditingPrice ? (
                                <div className="flex items-center justify-end gap-1">
                                  <input
                                    ref={priceInputRef}
                                    type="number"
                                    min={0}
                                    value={editingPriceDraft}
                                    onChange={(e) => setEditingPriceDraft(e.target.value)}
                                    onBlur={() => commitEditPrice(c)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') commitEditPrice(c);
                                      if (e.key === 'Escape') setEditingPriceId(null);
                                    }}
                                    className="w-24 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border-2 border-[var(--primary)] text-right font-mono font-bold text-xs focus:outline-none tabular-nums"
                                  />
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => startEditPrice(c)}
                                  title="Klik untuk edit harga instan"
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 font-mono font-bold tabular-nums cursor-pointer transition-colors group/price"
                                >
                                  <span>{formatRupiah(c.price)}</span>
                                  <Pencil className="w-2.5 h-2.5 opacity-0 group-hover/price:opacity-100 transition-opacity" />
                                </button>
                              )}
                            </td>
                            {/* I: Periode */}
                            <td className="px-3 py-2.5 text-center font-mono tabular-nums font-semibold border-r theme-border">
                              {c.period || '-'}
                            </td>
                            {/* J: Trafik (GB) */}
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums border-r theme-border">
                              {Number(c.usedGb) || 0}
                            </td>
                            {/* K: Max Upload */}
                            <td className="px-3 py-2.5 text-center font-mono font-semibold theme-text-muted border-r theme-border">
                              {c.maxUpload || '10M'}
                            </td>
                            {/* L: Max Download */}
                            <td className="px-3 py-2.5 text-center font-mono font-semibold theme-text-muted border-r theme-border">
                              {c.maxDownload || '20M'}
                            </td>
                            {/* M: Status Online (1-click toggle) */}
                            <td className="px-2 py-1.5 text-center border-r theme-border">
                              <motion.button
                                type="button"
                                whileTap={{ scale: 0.9 }}
                                onClick={() => handleToggleOnline(c)}
                                title="Klik untuk ubah ONLINE / OFFLINE"
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-black uppercase border cursor-pointer transition-colors ${
                                  c.isOnline
                                    ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20'
                                    : 'bg-slate-500/12 text-slate-500 border-slate-500/25 hover:bg-slate-500/20'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    c.isOnline ? 'bg-emerald-500' : 'bg-slate-400'
                                  }`}
                                />
                                {c.isOnline ? 'ONLINE' : 'OFFLINE'}
                              </motion.button>
                            </td>
                            {/* N: Isolir (1-click toggle) */}
                            <td className="px-2 py-1.5 text-center border-r theme-border">
                              <motion.button
                                type="button"
                                whileTap={{ scale: 0.9 }}
                                onClick={() => handleToggleIsolir(c)}
                                title="Klik untuk ubah status Isolir YA / TIDAK"
                                className={`px-2 py-1 rounded-md text-[10px] font-black uppercase border cursor-pointer transition-colors ${
                                  c.isIsolated
                                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/35 hover:bg-rose-500/25'
                                    : 'bg-slate-100 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 border-transparent hover:border-slate-300 dark:hover:border-slate-600'
                                }`}
                              >
                                {c.isIsolated ? 'YA' : 'TIDAK'}
                              </motion.button>
                            </td>
                            {/* O–Z: Jan–Des (1-click inline toggle) */}
                            {LIST_BULAN.map((m) => {
                              const isLunas = c.months?.[m] === 'Lunas';
                              const isCurrent = m === curMonthStr;
                              return (
                                <td
                                  key={m}
                                  className={`px-1 py-1.5 text-center border-r theme-border ${
                                    isCurrent ? 'bg-blue-500/[0.04]' : ''
                                  }`}
                                >
                                  <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.86 }}
                                    whileHover={{ scale: 1.04 }}
                                    onClick={() => handleToggleMonth(c, m)}
                                    title={`${c.name} · ${m}: klik untuk ubah ke ${
                                      isLunas ? 'Belum Lunas' : 'Lunas'
                                    }`}
                                    className={`w-full px-1.5 py-1 rounded-md text-[10px] font-bold cursor-pointer transition-colors border ${
                                      isLunas
                                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 hover:bg-emerald-500 hover:text-white'
                                        : 'bg-rose-500/[0.08] text-rose-600 dark:text-rose-400 border-rose-500/20 hover:bg-rose-500 hover:text-white'
                                    }`}
                                  >
                                    {isLunas ? 'Lunas' : 'Belum Lunas'}
                                  </motion.button>
                                </td>
                              );
                            })}
                            {/* Sticky Right Actions */}
                            <td className="sticky right-0 z-10 bg-white dark:bg-slate-950 group-hover:bg-blue-50/70 dark:group-hover:bg-slate-900 transition-colors px-2.5 py-1.5 text-center sticky-shadow-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setQuickPayClient(c);
                                    setQuickPayMonth(curMonthStr);
                                  }}
                                  className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-600 hover:text-white inline-flex items-center justify-center cursor-pointer transition-colors"
                                  title="Quick Pay 1-Klik"
                                >
                                  <Zap className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDirectDownloadPdf(c)}
                                  className="w-7 h-7 rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400 hover:bg-sky-600 hover:text-white inline-flex items-center justify-center cursor-pointer transition-colors"
                                  title="Unduh Invoice PDF"
                                >
                                  <FileDown className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditModal(c)}
                                  className="w-7 h-7 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 hover:bg-amber-600 hover:text-white inline-flex items-center justify-center cursor-pointer transition-colors"
                                  title="Edit Data"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteClick(c)}
                                  className={`w-7 h-7 rounded-lg inline-flex items-center justify-center cursor-pointer transition-colors ${
                                    pendingDeleteId === c.id
                                      ? 'bg-rose-600 text-white ring-2 ring-rose-400'
                                      : 'bg-rose-500/15 text-rose-500 hover:bg-rose-600 hover:text-white'
                                  }`}
                                  title={pendingDeleteId === c.id ? 'Konfirmasi Hapus' : 'Hapus'}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </motion.tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </motion.div>
        )}

        {viewMode === 'card' && (
          <motion.div
            key="view-card"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
          >
            {filteredClients.length === 0 ? (
              <div className="md:col-span-2 xl:col-span-3 theme-card border theme-border rounded-2xl p-8 text-center text-sm theme-text-muted">
                Tidak ada pelanggan yang cocok dengan pencarian Anda.
              </div>
            ) : (
              filteredClients.map((c, idx) => {
                const unpaid = getUnpaidMonthsUntilNow(c);
                const totalDebt = unpaid.length * (Number(c.price) || 0);
                const thisMonthStatus = c.months?.[curMonthStr] || 'Belum Lunas';
                const usedGb = Number(c.usedGb) || 0;

                return (
                  <motion.div
                    key={c.id}
                    initial={{ opacity: 0, y: 16, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ duration: 0.26, delay: Math.min(idx * 0.03, 0.25) }}
                    whileHover={{ y: -3, transition: { duration: 0.16 } }}
                    className="theme-card border theme-border rounded-2xl p-4 flex flex-col justify-between gap-3.5 hover:border-[var(--primary)]/40 transition-colors"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => setDetailClientId(c.id)}
                            className="text-left font-bold text-base hover:text-[var(--primary)] truncate block cursor-pointer"
                          >
                            {c.name}
                          </button>
                          <p className="text-[11px] font-mono theme-text-muted truncate">
                            {c.id} · {c.tipeAkun} · {c.ip}
                          </p>
                        </div>
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span
                            className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md border ${
                              thisMonthStatus === 'Lunas'
                                ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                                : 'bg-rose-500/12 text-rose-600 dark:text-rose-400 border-rose-500/25'
                            }`}
                          >
                            {thisMonthStatus}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleToggleOnline(c)}
                              className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded flex items-center gap-1 cursor-pointer ${
                                c.isOnline
                                  ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10'
                                  : 'text-slate-500 bg-slate-500/10'
                              }`}
                            >
                              {c.isOnline ? <Wifi className="w-2.5 h-2.5" /> : <WifiOff className="w-2.5 h-2.5" />}
                              {c.isOnline ? 'ONLINE' : 'OFFLINE'}
                            </button>
                            {c.isIsolated && (
                              <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-500">
                                ISOLIR
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-2.5 border-t theme-border text-xs">
                        <div>
                          <p className="text-[11px] theme-text-muted">Paket &amp; Harga</p>
                          <p className="font-semibold truncate">{c.package}</p>
                          <p className="font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                            {formatRupiah(c.price)}/bln
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-[11px] theme-text-muted">Tunggakan</p>
                          <p className="font-black text-rose-600 dark:text-rose-400 tabular-nums">
                            {formatRupiah(totalDebt)}
                          </p>
                          <p className="text-[11px] theme-text-muted tabular-nums">
                            {unpaid.length === 0
                              ? 'Aman'
                              : `${unpaid.length} bln (${unpaid.slice(0, 3).join(', ')}${
                                  unpaid.length > 3 ? ` +${unpaid.length - 3}` : ''
                                })`}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono theme-text-muted tabular-nums bg-slate-500/5 rounded-xl px-2.5 py-1.5">
                        <span>WA: {c.wa || '-'}</span>
                        <span>
                          {c.maxUpload}/{c.maxDownload} · {usedGb} GB · {c.period}
                        </span>
                      </div>

                      {/* Mini 12-Month Interactive Grid */}
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider theme-text-muted mb-1.5">
                          Klik bulan untuk toggle lunas ({c.period})
                        </p>
                        <div className="grid grid-cols-6 gap-1">
                          {LIST_BULAN.map((m) => {
                            const lunas = c.months?.[m] === 'Lunas';
                            const isCurrent = m === curMonthStr;
                            return (
                              <motion.button
                                key={m}
                                type="button"
                                whileTap={{ scale: 0.85 }}
                                onClick={() => handleToggleMonth(c, m)}
                                className={`py-1 rounded-md text-[9px] font-black uppercase border cursor-pointer transition-colors ${
                                  lunas
                                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 hover:bg-emerald-500 hover:text-white'
                                    : 'bg-rose-500/10 text-rose-500 border-rose-500/20 hover:bg-rose-500 hover:text-white'
                                } ${isCurrent ? 'ring-1 ring-[var(--primary)]' : ''}`}
                                title={`${m}: ${lunas ? 'Lunas' : 'Belum Lunas'}`}
                              >
                                {m}
                              </motion.button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-2.5 border-t theme-border">
                      <button
                        type="button"
                        onClick={() => {
                          setQuickPayClient(c);
                          setQuickPayMonth(curMonthStr);
                        }}
                        className="shimmer-btn flex-1 min-w-[84px] py-2 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <Zap className="w-3.5 h-3.5" /> Bayar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDirectDownloadPdf(c)}
                        className="shimmer-btn flex-1 min-w-[84px] py-2 px-2.5 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <FileDown className="w-3.5 h-3.5" /> Invoice
                      </button>
                      <button
                        type="button"
                        onClick={() => setDetailClientId(c.id)}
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
                        onClick={() => handleCopyPortal(c)}
                        className="p-2 rounded-xl border theme-border hover:bg-slate-500/10 cursor-pointer"
                        title="Salin Link Portal"
                      >
                        <Share2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteClick(c)}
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
                  </motion.div>
                );
              })
            )}
          </motion.div>
        )}

        {viewMode === 'table' && (
          <motion.div
            key="view-table"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="theme-card border theme-border rounded-2xl overflow-hidden"
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm whitespace-nowrap min-w-[940px]">
                <thead className="bg-slate-50/80 dark:bg-slate-800/60 border-b theme-border">
                  <tr>
                    <th className="p-4 w-10">
                      <input
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={toggleSelectAllFiltered}
                        aria-label="Pilih semua pelanggan"
                        className="w-4 h-4 rounded accent-blue-600 cursor-pointer"
                      />
                    </th>
                    <th className="p-4 font-bold text-[11px] uppercase theme-text-muted">ID Pelanggan</th>
                    <th className="p-4 font-bold text-[11px] uppercase theme-text-muted">Nama</th>
                    <th className="p-4 font-bold text-[11px] uppercase theme-text-muted">Tipe &amp; Akun</th>
                    <th className="p-4 font-bold text-[11px] uppercase theme-text-muted">Tgl Pasang &amp; Tempo</th>
                    <th className="p-4 font-bold text-[11px] uppercase theme-text-muted">Paket &amp; Harga</th>
                    <th className="p-4 font-bold text-[11px] uppercase theme-text-muted">Tunggakan (Rp)</th>
                    <th className="p-4 font-bold text-[11px] uppercase theme-text-muted">Status</th>
                    <th className="p-4 font-bold text-[11px] uppercase theme-text-muted text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y theme-border">
                  {filteredClients.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="p-8 text-center theme-text-muted">
                        Tidak ada pelanggan yang cocok dengan pencarian Anda.
                      </td>
                    </tr>
                  ) : (
                    filteredClients.map((c) => {
                      const unpaid = getUnpaidMonthsUntilNow(c);
                      const totalDebt = unpaid.length * (Number(c.price) || 0);
                      const thisMonthStatus = c.months?.[curMonthStr] || 'Belum Lunas';
                      return (
                        <tr
                          key={c.id}
                          className="hover:bg-blue-500/[0.04] dark:hover:bg-slate-800/50 transition-colors"
                        >
                          <td className="p-4">
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(c.id)}
                              onChange={() => toggleSelectId(c.id)}
                              aria-label={`Pilih ${c.name}`}
                              className="w-4 h-4 rounded accent-blue-600 cursor-pointer"
                            />
                          </td>
                          <td className="p-4 font-mono font-bold text-slate-400">{c.id}</td>
                          <td className="p-4 font-bold">
                            <button
                              type="button"
                              onClick={() => setDetailClientId(c.id)}
                              className="text-left hover:text-[var(--primary)] hover:underline cursor-pointer"
                            >
                              {c.name}
                            </button>
                          </td>
                          <td className="p-4">
                            <span className="text-[10px] font-extrabold uppercase text-blue-500">
                              {c.tipeAkun}
                            </span>
                            <div className="font-mono text-blue-500 font-semibold text-xs mt-0.5">
                              {c.ip}
                            </div>
                            <div className="text-[11px] theme-text-muted mt-0.5 font-mono">
                              WA: {c.wa || '-'}
                            </div>
                          </td>
                          <td className="p-4">
                            <div className="text-xs font-semibold">
                              {formatTanggalTampil(c.tglPasang)}
                            </div>
                            <div className="text-[11px] text-amber-500 font-bold mt-0.5">
                              Tgl {getJatuhTempoStr(c.tglPasang)} / Bln
                            </div>
                          </td>
                          <td className="p-4 text-xs">
                            <div className="font-semibold">{c.package}</div>
                            <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">
                              {formatRupiah(c.price)} ·{' '}
                              <span className="theme-text-muted font-normal">
                                {c.maxUpload}/{c.maxDownload} · {c.usedGb || 0} GB
                              </span>
                            </div>
                          </td>
                          <td className="p-4">
                            <div className="font-black text-rose-500 tabular-nums">
                              {formatRupiah(totalDebt)}
                            </div>
                            <div className="text-[11px] font-bold mt-0.5">
                              {unpaid.length === 0 ? (
                                <span className="text-emerald-500">Aman</span>
                              ) : (
                                <span className="text-rose-500">
                                  {unpaid.length} Bln ({unpaid.slice(0, 3).join(', ')}
                                  {unpaid.length > 3 ? ` +${unpaid.length - 3}` : ''})
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="p-4">
                            <div className="flex flex-col items-start gap-1">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase border ${
                                  thisMonthStatus === 'Lunas'
                                    ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/25'
                                    : 'bg-rose-500/10 text-rose-500 border-rose-500/25'
                                }`}
                              >
                                {curMonthStr}: {thisMonthStatus}
                              </span>
                              <span className="text-[10px] font-bold theme-text-muted">
                                {c.isOnline ? 'ONLINE' : 'OFFLINE'}
                                {c.isIsolated ? ' · ISOLIR' : ''}
                              </span>
                            </div>
                          </td>
                          <td className="p-4 text-center space-x-1 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setQuickPayClient(c);
                                setQuickPayMonth(curMonthStr);
                              }}
                              className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-500 hover:bg-emerald-600 hover:text-white inline-flex items-center justify-center cursor-pointer transition-colors"
                              title="Quick Pay 1-Klik"
                            >
                              <Zap className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDetailClientId(c.id)}
                              className="w-8 h-8 rounded-lg bg-indigo-500/15 text-indigo-500 hover:bg-indigo-600 hover:text-white inline-flex items-center justify-center cursor-pointer transition-colors"
                              title="Detail Pelanggan"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDirectDownloadPdf(c)}
                              className="w-8 h-8 rounded-lg bg-sky-500/15 text-sky-500 hover:bg-sky-600 hover:text-white inline-flex items-center justify-center cursor-pointer transition-colors"
                              title="Unduh Invoice PDF"
                            >
                              <FileDown className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setInvoiceClient(c)}
                              className="w-8 h-8 rounded-lg bg-blue-500/15 text-blue-500 hover:bg-blue-600 hover:text-white inline-flex items-center justify-center cursor-pointer transition-colors"
                              title="Preview & Kirim Invoice"
                            >
                              <FileText className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(c)}
                              className="w-8 h-8 rounded-lg bg-amber-500/15 text-amber-500 hover:bg-amber-600 hover:text-white inline-flex items-center justify-center cursor-pointer transition-colors"
                              title="Edit Data"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteClick(c)}
                              className={`w-8 h-8 rounded-lg inline-flex items-center justify-center cursor-pointer transition-colors ${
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
                              onClick={() => handleCopyPortal(c)}
                              className="w-8 h-8 rounded-lg bg-purple-500/15 text-purple-500 hover:bg-purple-600 hover:text-white inline-flex items-center justify-center cursor-pointer transition-colors"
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
          </motion.div>
        )}
      </AnimatePresence>

      {/* QUICK PAY MODAL */}
      <AnimatePresence>
        {quickPayClient && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-4"
            onClick={() => setQuickPayClient(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 12 }}
              transition={{ type: 'spring', stiffness: 360, damping: 28 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-slate-900 text-white rounded-[2rem] p-6 space-y-5 border border-blue-500/30 shadow-2xl"
            >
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
                  ID: {quickPayClient.id} | IP: {quickPayClient.ip} |{' '}
                  {formatRupiah(quickPayClient.price)}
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
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={() => handleExecuteQuickPay('Lunas')}
                  className="shimmer-btn w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" /> Tandai LUNAS
                </motion.button>
                <button
                  type="button"
                  onClick={() => handleExecuteQuickPay('Belum Lunas')}
                  className="w-full py-2.5 rounded-xl border border-rose-500/40 text-rose-400 hover:bg-rose-500/10 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5" /> Set Belum Lunas
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ADD / EDIT CLIENT MODAL */}
      <AnimatePresence>
        {modalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-4 overflow-y-auto"
            onClick={() => setModalOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.93, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 12 }}
              transition={{ type: 'spring', stiffness: 360, damping: 30 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl theme-card border theme-border rounded-[2rem] shadow-2xl p-6 sm:p-8 space-y-5 my-auto"
            >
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
                      Nama Lengkap (Kolom B)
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
                      Tipe Akun (Kolom D)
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
                      Akun / IP (Kolom C)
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
                      placeholder="192.168.10.35 / user_pppoe"
                      className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">
                      Auto ID (Kolom A)
                    </label>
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
                    <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">
                      WhatsApp (Kolom E)
                    </label>
                    <input
                      type="text"
                      value={formWa}
                      onChange={(e) => setFormWa(e.target.value)}
                      placeholder="08123456789"
                      className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">
                      Periode (Kolom I)
                    </label>
                    <input
                      type="number"
                      value={formPeriod}
                      onChange={(e) => setFormPeriod(e.target.value)}
                      className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm font-mono"
                    />
                  </div>
                </div>

                <div className="bg-blue-500/10 p-4 rounded-2xl border border-blue-500/20 space-y-2.5">
                  <div className="flex justify-between items-center">
                    <label className="text-[11px] font-bold uppercase text-blue-500">
                      Tgl Pasang (Kolom F)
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
                    <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">
                      Paket (Kolom G)
                    </label>
                    <select
                      value={formPkg}
                      onChange={(e) => handlePackageChange(e.target.value)}
                      className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm cursor-pointer"
                    >
                      {!config.packages.some((p) => p.name === formPkg) && formPkg && (
                        <option value={formPkg}>{formPkg} (Kustom)</option>
                      )}
                      {config.packages.map((p) => (
                        <option key={p.name} value={p.name}>
                          {p.name} ({formatRupiah(p.price)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">
                      Harga / Rp (Kolom H)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={formPrice}
                      onChange={(e) => setFormPrice(Number(e.target.value))}
                      className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm font-bold font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold uppercase theme-text-muted mb-1">
                      Trafik GB (Kolom J)
                    </label>
                    <input
                      type="number"
                      value={formUsedGb}
                      onChange={(e) => setFormUsedGb(Number(e.target.value))}
                      className="w-full p-2 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase theme-text-muted mb-1">
                      Max Upload (Kolom K)
                    </label>
                    <input
                      type="text"
                      value={formMaxUp}
                      onChange={(e) => setFormMaxUp(e.target.value)}
                      className="w-full p-2 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase theme-text-muted mb-1">
                      Max Download (Kolom L)
                    </label>
                    <input
                      type="text"
                      value={formMaxDown}
                      onChange={(e) => setFormMaxDown(e.target.value)}
                      className="w-full p-2 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-xs font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setFormOnline((v) => !v)}
                    className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                      formOnline
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                        : 'bg-slate-500/10 border-slate-500/30 theme-text-muted'
                    }`}
                  >
                    {formOnline ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
                    Status (M): {formOnline ? 'ONLINE' : 'OFFLINE'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormIsolated((v) => !v)}
                    className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                      formIsolated
                        ? 'bg-rose-500/15 border-rose-500/40 text-rose-600 dark:text-rose-400'
                        : 'bg-slate-500/10 border-slate-500/30 theme-text-muted'
                    }`}
                  >
                    <ShieldAlert className="w-4 h-4" />
                    Isolir (N): {formIsolated ? 'YA' : 'TIDAK'}
                  </button>
                </div>

                <div className="border-t theme-border pt-4">
                  <p className="text-xs font-bold uppercase text-center text-[var(--primary)] mb-3">
                    Centang Bulan Lunas (Kolom O–Z)
                  </p>
                  <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                    {LIST_BULAN.map((m) => {
                      const isLunas = formMonths[m] === 'Lunas';
                      return (
                        <motion.button
                          key={m}
                          type="button"
                          whileTap={{ scale: 0.9 }}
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
                          <span className="flex items-center gap-0.5">
                            {isLunas && <Check className="w-3 h-3" />}
                            {m}
                          </span>
                          <span className="text-[9px] opacity-90">
                            {isLunas ? 'Lunas' : 'Belum'}
                          </span>
                        </motion.button>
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
                  <motion.button
                    type="submit"
                    whileTap={{ scale: 0.96 }}
                    className="shimmer-btn px-6 py-2.5 bg-[var(--primary)] text-white text-sm font-bold rounded-xl shadow-lg cursor-pointer"
                  >
                    Simpan Data
                  </motion.button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* DETAIL PELANGGAN MODAL */}
      <AnimatePresence>
        {detailClient && (() => {
          const unpaidList = getUnpaidMonthsUntilNow(detailClient);
          const totalTagihan = unpaidList.length * (Number(detailClient.price) || 0);
          const usedGb = Number(detailClient.usedGb) || 0;

          return (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 backdrop-blur-sm p-4 overflow-y-auto"
              onClick={() => setDetailClientId(null)}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.93, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.94, y: 12 }}
                transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-2xl theme-card border theme-border rounded-[2rem] shadow-2xl p-6 sm:p-8 space-y-5 my-auto"
              >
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
                    onClick={() => setDetailClientId(null)}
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
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                    <span>
                      {detailClient.package} ·{' '}
                      <span className="text-emerald-600 dark:text-emerald-400 font-mono">
                        {formatRupiah(detailClient.price)}/bln
                      </span>
                    </span>
                    <span className="font-mono tabular-nums theme-text-muted">
                      Total Trafik: {usedGb} GB · {detailClient.isOnline ? 'ONLINE' : 'OFFLINE'}
                      {detailClient.isIsolated ? ' · ISOLIR' : ''}
                    </span>
                  </div>
                </div>

                {/* Interactive Billing Status */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                    <span className="uppercase theme-text-muted">
                      Status Tagihan {detailClient.period} (klik untuk ubah)
                    </span>
                    <span className="text-base font-black text-rose-500 tabular-nums">
                      Total Tunggakan: {formatRupiah(totalTagihan)}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                    {LIST_BULAN.map((m) => {
                      const lunas = detailClient.months?.[m] === 'Lunas';
                      return (
                        <motion.button
                          key={m}
                          type="button"
                          whileTap={{ scale: 0.88 }}
                          onClick={() => handleToggleMonth(detailClient, m)}
                          className={`p-2 rounded-xl text-center text-xs font-bold border cursor-pointer transition-colors ${
                            lunas
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 hover:bg-emerald-500 hover:text-white'
                              : 'bg-rose-500/10 text-rose-500 border-rose-500/25 hover:bg-rose-500 hover:text-white'
                          }`}
                        >
                          <div>{m}</div>
                          <div className="text-[10px] opacity-85">
                            {lunas ? 'Lunas' : 'Belum'}
                          </div>
                        </motion.button>
                      );
                    })}
                  </div>
                </div>

                {/* Actions */}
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
                        setDetailClientId(null);
                        setInvoiceClient(target);
                      }}
                      className="px-4 py-2.5 rounded-xl border theme-border text-xs font-bold hover:bg-slate-500/10 flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileText className="w-4 h-4" /> Preview &amp; QRIS
                    </button>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      onClick={() => handleDirectDownloadPdf(detailClient)}
                      className="shimmer-btn px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white text-xs font-bold shadow-lg shadow-blue-600/25 flex items-center gap-2 cursor-pointer"
                    >
                      <FileDown className="w-4 h-4" /> Unduh Invoice
                    </motion.button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          );
        })()}
      </AnimatePresence>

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
