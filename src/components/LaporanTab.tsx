import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Chart,
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
} from 'chart.js';
import {
  ArrowDownCircle,
  Calculator,
  DollarSign,
  Download,
  AlertCircle,
  Layers,
  Plus,
  Printer,
  Trash2,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { ClientRecord, ExpenseRecord, LIST_BULAN } from '../types/billing';
import { formatRupiah } from '../lib/utils';

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip, Legend);

const EXPENSE_CATEGORIES = [
  'Bandwidth',
  'Listrik/Tower',
  'Kabel/FO',
  'Modem/ONT',
  'Gaji Teknisi',
  'Lainnya',
] as const;

interface LaporanTabProps {
  clients: ClientRecord[];
  expenses: ExpenseRecord[];
  onSaveExpense: (expense: ExpenseRecord) => Promise<void>;
  onDeleteExpense: (expenseId: string) => Promise<void>;
  notify: (type: 'success' | 'error' | 'info' | 'warning', text: string) => void;
}

export const LaporanTab: React.FC<LaporanTabProps> = ({
  clients,
  expenses,
  onSaveExpense,
  onDeleteExpense,
  notify,
}) => {
  const chartCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartInstanceRef = useRef<Chart | null>(null);

  // ROI Calculator state
  const [mainCost, setMainCost] = useState(1500000);
  const [mainMbps, setMainMbps] = useState(100);
  const [ratio, setRatio] = useState(5);
  const [operCost, setOperCost] = useState(300000);

  // Expense form state
  const [expDate, setExpDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [expCategory, setExpCategory] = useState<string>('Bandwidth');
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [confirmDeleteExpId, setConfirmDeleteExpId] = useState<string | null>(null);

  // Financial aggregates
  const report = useMemo(() => {
    let totalLunas = 0;
    let totalNunggak = 0;
    const monthLunas = new Array<number>(12).fill(0);
    const monthNunggak = new Array<number>(12).fill(0);
    const annualMap: Record<string, number> = {};
    const currentMonthIdx = new Date().getMonth();
    const currentYear = new Date().getFullYear();

    clients.forEach((c) => {
      const year = c.period || String(currentYear);
      const clientYearNum = parseInt(year, 10) || currentYear;
      const price = Number(c.price) || 0;

      LIST_BULAN.forEach((m, idx) => {
        if (c.months && c.months[m] === 'Lunas') {
          totalLunas += price;
          monthLunas[idx] += price;
          annualMap[year] = (annualMap[year] || 0) + price;
        } else {
          const isDue =
            clientYearNum < currentYear ||
            (clientYearNum === currentYear && idx <= currentMonthIdx);
          if (isDue) {
            totalNunggak += price;
            monthNunggak[idx] += price;
          }
        }
      });
    });

    const totalExpenses = expenses.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    const netCashFlow = totalLunas - totalExpenses;
    const totalProjection = totalLunas + totalNunggak;
    const collectionRate = totalProjection > 0 ? Math.round((totalLunas / totalProjection) * 100) : 0;
    const arpu =
      clients.length > 0
        ? Math.round(clients.reduce((s, c) => s + (Number(c.price) || 0), 0) / clients.length)
        : 0;
    const expenseRatio = totalLunas > 0 ? Math.round((totalExpenses / totalLunas) * 100) : 0;

    const packageMap = new Map<string, { name: string; clients: number; monthlyRevenue: number }>();
    clients.forEach((c) => {
      const key = (c.package || 'Lainnya').trim();
      const prev = packageMap.get(key) || { name: key, clients: 0, monthlyRevenue: 0 };
      prev.clients += 1;
      prev.monthlyRevenue += Number(c.price) || 0;
      packageMap.set(key, prev);
    });
    const packageBreakdown = Array.from(packageMap.values()).sort(
      (a, b) => b.monthlyRevenue - a.monthlyRevenue
    );

    return {
      totalLunas,
      totalNunggak,
      totalProjection,
      totalExpenses,
      netCashFlow,
      collectionRate,
      arpu,
      expenseRatio,
      packageBreakdown,
      monthLunas,
      monthNunggak,
      annualMap,
    };
  }, [clients, expenses]);

  // ROI calculation (matches original Index_6c6fc532.html formula)
  const roi = useMemo(() => {
    const avgPkgMbps = 15;
    const avgPkgPrice = 200000;
    const totalVirtualMbps = mainMbps * ratio;
    const maxClients = Math.floor(totalVirtualMbps / avgPkgMbps);
    const totalOmsetProyeksi = maxClients * avgPkgPrice;
    const totalPengeluaran = mainCost + operCost;
    const netProfit = totalOmsetProyeksi - totalPengeluaran;
    const marginPercent =
      totalOmsetProyeksi > 0 ? Math.round((netProfit / totalOmsetProyeksi) * 100) : 0;

    return { maxClients, avgPkgMbps, netProfit, marginPercent };
  }, [mainCost, mainMbps, ratio, operCost]);

  // Animated Chart.js Bar Chart
  useEffect(() => {
    const canvas = chartCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (chartInstanceRef.current) {
      chartInstanceRef.current.destroy();
    }

    const gradLunas = ctx.createLinearGradient(0, 0, 0, 300);
    gradLunas.addColorStop(0, 'rgba(16, 185, 129, 0.85)');
    gradLunas.addColorStop(1, 'rgba(16, 185, 129, 0.1)');

    const gradNunggak = ctx.createLinearGradient(0, 0, 0, 300);
    gradNunggak.addColorStop(0, 'rgba(244, 63, 94, 0.85)');
    gradNunggak.addColorStop(1, 'rgba(244, 63, 94, 0.1)');

    chartInstanceRef.current = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: [...LIST_BULAN],
        datasets: [
          {
            label: 'Pemasukan Lunas (Rp)',
            data: report.monthLunas,
            backgroundColor: gradLunas,
            borderColor: '#10b981',
            borderWidth: 2,
            borderRadius: 8,
            borderSkipped: false,
          },
          {
            label: 'Piutang Nunggak (Rp)',
            data: report.monthNunggak,
            backgroundColor: gradNunggak,
            borderColor: '#f43f5e',
            borderWidth: 2,
            borderRadius: 8,
            borderSkipped: false,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 900, easing: 'easeInOutCubic' },
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            position: 'top',
            labels: {
              font: { family: "'Plus Jakarta Sans', sans-serif", size: 12, weight: 'bold' },
              padding: 14,
              usePointStyle: true,
            },
          },
          tooltip: {
            backgroundColor: 'rgba(15, 23, 42, 0.95)',
            padding: 12,
            cornerRadius: 12,
            callbacks: {
              label: (context) =>
                ` ${context.dataset.label}: Rp ${(Number(context.parsed.y) || 0).toLocaleString('id-ID')}`,
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { font: { family: "'Plus Jakarta Sans', sans-serif", weight: 'bold' } },
          },
          y: {
            beginAtZero: true,
            grid: { color: 'rgba(148, 163, 184, 0.2)' },
            ticks: {
              font: { family: "'JetBrains Mono', monospace", size: 10 },
              callback: (val) => `Rp ${Math.round(Number(val) / 1000)}k`,
            },
          },
        },
      },
    });

    return () => {
      if (chartInstanceRef.current) {
        chartInstanceRef.current.destroy();
        chartInstanceRef.current = null;
      }
    };
  }, [report.monthLunas, report.monthNunggak]);

  const handleExportCsv = () => {
    const headers = [
      'ID',
      'Nama',
      'Akun_IP_User',
      'Tipe_Akun',
      'WA',
      'Tgl Pasang',
      'Paket',
      'Harga',
      ...LIST_BULAN.map((m) => `Status_${m}`),
    ];
    let csv = `${headers.join(',')}\n`;
    clients.forEach((c) => {
      const row = [
        c.id,
        `"${c.name.replace(/"/g, '""')}"`,
        c.ip,
        c.tipeAkun || 'Static',
        c.wa || '',
        c.tglPasang || '',
        `"${c.package.replace(/"/g, '""')}"`,
        c.price,
        ...LIST_BULAN.map((m) => (c.months && c.months[m] ? c.months[m] : 'Belum Lunas')),
      ];
      csv += `${row.join(',')}\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Report_Klien_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify('success', 'File CSV berhasil diexport!');
  };

  const handleExportFinanceCsv = () => {
    const lines: string[] = [];
    lines.push('BAGIAN,ITEM,TANGGAL/PERIODE,NILAI (RP)');
    lines.push(`RINGKASAN,Total Pemasukan Lunas,-,${report.totalLunas}`);
    lines.push(`RINGKASAN,Total Piutang Nunggak,-,${report.totalNunggak}`);
    lines.push(`RINGKASAN,Total Pengeluaran,-,${report.totalExpenses}`);
    lines.push(`RINGKASAN,Net Cash Flow,-,${report.netCashFlow}`);
    lines.push(`RINGKASAN,ARPU Bulanan,-,${report.arpu}`);
    lines.push(`RINGKASAN,Collection Rate (%),-,${report.collectionRate}`);
    LIST_BULAN.forEach((m, idx) => {
      lines.push(`BULANAN,Lunas ${m},${m},${report.monthLunas[idx]}`);
      lines.push(`BULANAN,Nunggak ${m},${m},${report.monthNunggak[idx]}`);
    });
    expenses.forEach((exp) => {
      lines.push(`PENGELUARAN,"${exp.desc.replace(/"/g, '""')}",${exp.date},${exp.amount}`);
    });

    const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `LabaRugi_Pengeluaran_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify('success', 'Laporan Laba-Rugi & Pengeluaran CSV berhasil diunduh!');
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(expAmount);
    if (!expDesc.trim() || Number.isNaN(numericAmount) || numericAmount <= 0) {
      notify('error', 'Isi deskripsi dan nominal pengeluaran dengan benar.');
      return;
    }
    const cleanDesc = expDesc.trim();
    const taggedDesc = cleanDesc.startsWith('[') ? cleanDesc : `[${expCategory}] ${cleanDesc}`;
    const newExp: ExpenseRecord = {
      id: `EXP-${Date.now()}`,
      date: expDate || new Date().toISOString().split('T')[0],
      desc: taggedDesc,
      amount: numericAmount,
    };
    await onSaveExpense(newExp);
    setExpDesc('');
    setExpAmount('');
    notify('success', 'Pengeluaran operasional tercatat dan tersinkronisasi.');
  };

  const handleDeleteExpenseClick = async (exp: ExpenseRecord) => {
    if (confirmDeleteExpId !== exp.id) {
      setConfirmDeleteExpId(exp.id);
      notify('warning', `Ketuk lagi tombol hapus untuk "${exp.desc}".`);
      window.setTimeout(() => {
        setConfirmDeleteExpId((prev) => (prev === exp.id ? null : prev));
      }, 4500);
      return;
    }
    setConfirmDeleteExpId(null);
    await onDeleteExpense(exp.id);
    notify('info', 'Catatan pengeluaran dihapus.');
  };

  return (
    <div className="space-y-6" id="finance-print-root">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Laporan Finansial &amp; Estimator ROI
          </h2>
          <p className="text-sm theme-text-muted mt-1">
            Analisis pendapatan, piutang, ARPU, arus kas, dan kalkulator bisnis RT-RW NET.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-2.5 rounded-xl border theme-border bg-slate-50/90 dark:bg-slate-900/70 hover:bg-slate-100 dark:hover:bg-slate-800 font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer text-xs whitespace-nowrap"
          >
            <Printer className="w-4 h-4 text-blue-500" /> Cetak / PDF
          </button>
          <button
            type="button"
            onClick={handleExportFinanceCsv}
            className="px-3.5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer text-xs whitespace-nowrap"
          >
            <Download className="w-4 h-4" /> CSV Laba-Rugi
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer text-xs whitespace-nowrap"
          >
            <Download className="w-4 h-4" /> CSV Klien
          </button>
        </div>
      </div>

      {/* 4 Financial KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="theme-card border theme-border p-5 rounded-2xl">
          <p className="text-xs font-semibold theme-text-muted flex items-center gap-1.5">
            <ArrowDownCircle className="w-4 h-4 text-emerald-500" /> Total Pemasukan Lunas
          </p>
          <h3 className="text-2xl font-black mt-2 tabular-nums">
            {formatRupiah(report.totalLunas)}
          </h3>
          <p className="text-[11px] theme-text-muted mt-1.5">
            Akumulasi seluruh bulan terbayar
          </p>
        </div>

        <div className="theme-card border theme-border p-5 rounded-2xl">
          <p className="text-xs font-semibold theme-text-muted flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 text-rose-500" /> Total Piutang (Nunggak)
          </p>
          <h3 className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-2 tabular-nums">
            {formatRupiah(report.totalNunggak)}
          </h3>
          <p className="text-[11px] theme-text-muted mt-1.5">
            Tagihan berjalan yang belum tertagih
          </p>
        </div>

        <div className="theme-card border theme-border p-5 rounded-2xl">
          <p className="text-xs font-semibold theme-text-muted flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-blue-500" /> Proyeksi Omset Maksimal
          </p>
          <h3 className="text-2xl font-black text-blue-600 dark:text-blue-400 mt-2 tabular-nums">
            {formatRupiah(report.totalProjection)}
          </h3>
          <p className="text-[11px] theme-text-muted mt-1.5">
            Jika seluruh tagihan periode ini lunas
          </p>
        </div>

        <div className="theme-card border theme-border p-5 rounded-2xl">
          <p className="text-xs font-semibold theme-text-muted flex items-center gap-1.5">
            <Wallet className="w-4 h-4 text-rose-500" /> Total Pengeluaran
          </p>
          <h3 className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-2 tabular-nums">
            {formatRupiah(report.totalExpenses)}
          </h3>
          <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 mt-1.5 tabular-nums">
            Net Cash Flow: {formatRupiah(report.netCashFlow)}
          </p>
        </div>
      </div>

      {/* Key ISP Financial Health Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="theme-card border theme-border p-4 rounded-2xl flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase theme-text-muted">ARPU Rata-Rata / Bln</p>
            <p className="text-xl font-black mt-0.5 tabular-nums">{formatRupiah(report.arpu)}</p>
          </div>
          <span className="text-xs font-mono font-bold theme-text-muted tabular-nums">
            {clients.length} klien
          </span>
        </div>
        <div className="theme-card border theme-border p-4 rounded-2xl flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase theme-text-muted">Rasio Tertagih</p>
            <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">
              {report.collectionRate}%
            </p>
          </div>
          <div className="w-20 h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden shrink-0">
            <div
              className="h-full rounded-full bg-emerald-500"
              style={{ width: `${Math.min(100, report.collectionRate)}%` }}
            />
          </div>
        </div>
        <div className="theme-card border theme-border p-4 rounded-2xl flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase theme-text-muted">Rasio Beban / Omset</p>
            <p
              className={`text-xl font-black mt-0.5 tabular-nums ${
                report.expenseRatio > 70
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-blue-600 dark:text-blue-400'
              }`}
            >
              {report.expenseRatio}%
            </p>
          </div>
          <Layers className="w-5 h-5 text-blue-500 shrink-0" />
        </div>
      </div>

      {/* Real Package Revenue Breakdown */}
      {report.packageBreakdown.length > 0 && (
        <div className="theme-card border theme-border rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between border-b theme-border pb-2.5">
            <h3 className="font-bold text-sm flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-500" /> Proyeksi Omset per Paket (Bulanan)
            </h3>
            <span className="text-[11px] font-mono theme-text-muted tabular-nums">
              {report.packageBreakdown.length} paket
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {report.packageBreakdown.map((pkg) => (
              <div
                key={pkg.name}
                className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border theme-border space-y-1"
              >
                <p className="text-xs font-bold truncate">{pkg.name}</p>
                <p className="font-mono font-black text-base text-blue-600 dark:text-blue-400 tabular-nums">
                  {formatRupiah(pkg.monthlyRevenue)}
                </p>
                <p className="text-[11px] theme-text-muted tabular-nums">
                  {pkg.clients} pelanggan aktif
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ROI Calculator */}
      <div className="theme-card border theme-border rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap justify-between items-center gap-2 border-b theme-border pb-3">
          <h3 className="font-bold text-base flex items-center gap-2">
            <Calculator className="w-4 h-4 text-indigo-500" /> Estimator ROI &amp; Alokasi Bandwidth
          </h3>
          <span className="text-xs font-medium theme-text-muted">
            Simulasi RT-RW Net
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-bold uppercase theme-text-muted mb-1">
              Harga Bandwidth Main Line / Bln (Rp)
            </label>
            <input
              type="number"
              value={mainCost}
              onChange={(e) => setMainCost(Number(e.target.value) || 0)}
              className="w-full p-2.5 border theme-border bg-slate-100 dark:bg-slate-900 rounded-xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500 tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase theme-text-muted mb-1">
              Kapasitas Main Line (Mbps)
            </label>
            <input
              type="number"
              value={mainMbps}
              onChange={(e) => setMainMbps(Number(e.target.value) || 0)}
              className="w-full p-2.5 border theme-border bg-slate-100 dark:bg-slate-900 rounded-xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500 tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase theme-text-muted mb-1">
              Contention Ratio Diharapkan
            </label>
            <select
              value={ratio}
              onChange={(e) => setRatio(Number(e.target.value) || 1)}
              className="w-full p-2.5 border theme-border bg-slate-100 dark:bg-slate-900 rounded-xl text-sm font-bold focus:outline-none cursor-pointer"
            >
              <option value={1}>1:1 (Dedicated / Corporate)</option>
              <option value={3}>1:3 (Semi-Dedicated)</option>
              <option value={5}>1:5 (Standard Home/RT-RW)</option>
              <option value={8}>1:8 (High Density Home)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold uppercase theme-text-muted mb-1">
              Estimasi Operasional Lain (Rp)
            </label>
            <input
              type="number"
              value={operCost}
              onChange={(e) => setOperCost(Number(e.target.value) || 0)}
              className="w-full p-2.5 border theme-border bg-slate-100 dark:bg-slate-900 rounded-xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500 tabular-nums"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t theme-border text-center">
          <div className="p-4 bg-blue-500/10 border border-blue-500/20 rounded-2xl">
            <span className="text-[10px] font-black uppercase text-blue-500 block tracking-wider">
              Maksimal Kapasitas Klien (1:{ratio})
            </span>
            <h4 className="text-2xl font-black text-blue-500 mt-1 tabular-nums">
              {roi.maxClients} Klien (~{roi.avgPkgMbps}M)
            </h4>
          </div>
          <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl">
            <span className="text-[10px] font-black uppercase text-emerald-500 block tracking-wider">
              Estimasi Net Profit Bersih
            </span>
            <h4 className="text-2xl font-black text-emerald-500 mt-1 tabular-nums">
              {formatRupiah(roi.netProfit)}
            </h4>
          </div>
          <div className="p-4 bg-amber-500/10 border border-amber-500/20 rounded-2xl">
            <span className="text-[10px] font-black uppercase text-amber-500 block tracking-wider">
              Margin Keuntungan (Margin %)
            </span>
            <h4 className="text-2xl font-black text-amber-500 mt-1 tabular-nums">
              {roi.marginPercent}%
            </h4>
          </div>
        </div>
      </div>

      {/* Animated Monthly Bar Chart */}
      <div className="theme-card border theme-border rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4 border-b theme-border pb-3">
          <h3 className="font-bold text-base flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-emerald-500" /> Grafik Pendapatan Bulanan
          </h3>
          <span className="text-xs font-medium theme-text-muted">
            Lunas vs Piutang
          </span>
        </div>
        <div className="w-full h-[300px] sm:h-[340px] relative">
          <canvas ref={chartCanvasRef} />
        </div>
      </div>

      {/* Monthly / Annual Breakdown & Operational Expenses */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="theme-card border theme-border rounded-[1.5rem] p-6 space-y-6">
          <div>
            <div className="flex items-center justify-between border-b theme-border pb-3 mb-4">
              <h3 className="font-bold">Breakdown Bulanan</h3>
              <span className="text-[10px] theme-text-muted uppercase font-bold">
                Periode / Omset
              </span>
            </div>
            <div className="space-y-2.5 max-h-[240px] overflow-y-auto pr-1">
              {LIST_BULAN.map((m, idx) => (
                <div
                  key={m}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 border theme-border text-xs font-semibold"
                >
                  <span className="font-extrabold">{m}</span>
                  <div className="text-right tabular-nums">
                    <span className="text-emerald-500 font-bold block">
                      Lunas: {formatRupiah(report.monthLunas[idx])}
                    </span>
                    <span className="text-rose-500 text-[10px] block">
                      Nunggak: {formatRupiah(report.monthNunggak[idx])}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between border-b theme-border pb-3 mb-4">
              <h3 className="font-bold">Rekap Tahunan</h3>
              <span className="text-[10px] theme-text-muted uppercase font-bold">
                Tahun / Total Lunas
              </span>
            </div>
            <div className="space-y-2.5">
              {Object.keys(report.annualMap).length === 0 ? (
                <p className="text-xs theme-text-muted">Belum ada pemasukan tercatat.</p>
              ) : (
                Object.entries(report.annualMap).map(([yr, total]) => (
                  <div
                    key={yr}
                    className="flex items-center justify-between p-3 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 text-sm font-bold"
                  >
                    <span>Tahun {yr}</span>
                    <span className="text-blue-600 dark:text-blue-400 font-black tabular-nums">
                      {formatRupiah(total)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="theme-card border theme-border rounded-[1.5rem] p-6 flex flex-col">
          <div className="flex items-center justify-between border-b theme-border pb-3 mb-4">
            <h3 className="font-bold">Catat Pengeluaran Operasional</h3>
            <span className="text-xs font-bold text-rose-500 tabular-nums">
              {expenses.length} Catatan
            </span>
          </div>
          <form onSubmit={handleAddExpense} className="grid grid-cols-1 sm:grid-cols-12 gap-2 mb-4 no-print">
            <input
              type="date"
              value={expDate}
              onChange={(e) => setExpDate(e.target.value)}
              className="sm:col-span-3 border theme-border bg-slate-50 dark:bg-slate-900/50 p-2.5 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
            <select
              value={expCategory}
              onChange={(e) => setExpCategory(e.target.value)}
              className="sm:col-span-3 border theme-border bg-slate-50 dark:bg-slate-900/50 p-2.5 rounded-xl text-xs font-bold focus:outline-none focus:ring-2 focus:ring-rose-500 cursor-pointer"
              aria-label="Kategori pengeluaran"
            >
              {EXPENSE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={expDesc}
              onChange={(e) => setExpDesc(e.target.value)}
              placeholder="Deskripsi biaya..."
              className="sm:col-span-6 border theme-border bg-slate-50 dark:bg-slate-900/50 p-2.5 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
            <input
              type="number"
              value={expAmount}
              onChange={(e) => setExpAmount(e.target.value)}
              placeholder="Nominal (Rp)"
              className="sm:col-span-9 border theme-border bg-slate-50 dark:bg-slate-900/50 p-2.5 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-rose-500 tabular-nums"
            />
            <button
              type="submit"
              className="sm:col-span-3 bg-rose-500 hover:bg-rose-600 text-white px-4 py-2.5 rounded-xl transition shadow-md flex items-center justify-center gap-1.5 text-xs font-bold cursor-pointer"
              aria-label="Tambah Pengeluaran"
            >
              <Plus className="w-4 h-4" /> Tambah
            </button>
          </form>

          <ul className="divide-y theme-border flex-1 overflow-y-auto pr-1 space-y-1 max-h-[290px]">
            {expenses.length === 0 ? (
              <li className="text-xs theme-text-muted py-8 text-center">
                Belum ada catatan pengeluaran operasional.
              </li>
            ) : (
              expenses.map((exp) => {
                const isConfirming = confirmDeleteExpId === exp.id;
                return (
                  <li
                    key={exp.id}
                    className="py-2.5 flex items-center justify-between gap-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-xs sm:text-sm truncate">{exp.desc}</p>
                      <p className="text-[11px] theme-text-muted font-mono">{exp.date}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-black text-xs sm:text-sm text-rose-500 tabular-nums">
                        -{formatRupiah(exp.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteExpenseClick(exp)}
                        className={`px-2 py-1.5 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors no-print ${
                          isConfirming
                            ? 'bg-rose-600 text-white'
                            : 'text-slate-400 hover:text-rose-500 hover:bg-rose-500/10'
                        }`}
                        aria-label="Hapus pengeluaran"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {isConfirming ? 'Yakin?' : ''}
                      </button>
                    </div>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      </div>
    </div>
  );
};
