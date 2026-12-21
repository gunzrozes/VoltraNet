import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  FileDown,
  Headset,
  MessageCircle,
  Printer,
  QrCode,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Wifi,
  Wrench,
} from 'lucide-react';
import {
  AppConfig,
  ClientRecord,
  LIST_BULAN,
  PaymentStatus,
  TicketRecord,
} from '../types/billing';
import { db } from '../lib/firebase';
import {
  formatPhoneID,
  formatRupiah,
  getJatuhTempoStr,
  getUnpaidMonthsUntilNow,
} from '../lib/utils';
import { InvoiceModal } from './InvoiceModal';
import { downloadClientInvoicePdf } from '../lib/invoicePdf';

interface PublicPortalViewProps {
  initialClientId?: string;
  config: AppConfig;
  clients: ClientRecord[];
  tickets: TicketRecord[];
  onSaveLocalTicket: (ticket: TicketRecord) => Promise<void>;
  onExitPortal: () => void;
  notify: (type: 'success' | 'error' | 'info' | 'warning', text: string) => void;
}

interface PortalLookupResult {
  client: ClientRecord;
  ownerId?: string;
  bankSummary: string;
  walletSummary: string;
  portalAppName: string;
}

export const PublicPortalView: React.FC<PublicPortalViewProps> = ({
  initialClientId = '',
  config,
  clients,
  tickets,
  onSaveLocalTicket,
  onExitPortal,
  notify,
}) => {
  const [searchId, setSearchId] = useState(initialClientId);
  const [searching, setSearching] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [lookup, setLookup] = useState<PortalLookupResult | null>(null);
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [copiedField, setCopiedField] = useState<'bank' | 'wallet' | 'id' | null>(null);

  const [jenisKeluhan, setJenisKeluhan] = useState('Loss Merah');
  const [keterangan, setKeterangan] = useState('');
  const [submittingTicket, setSubmittingTicket] = useState(false);

  const performLookup = useCallback(
    async (rawId: string) => {
      const targetId = rawId.trim();
      if (!targetId) return;
      setSearching(true);
      setNotFound(false);

      // 1. Try Firestore public non-PII portal_invoices doc first
      try {
        const snap = await getDoc(doc(db, 'portal_invoices', targetId));
        if (snap.exists()) {
          const d = snap.data();
          const months: Record<string, PaymentStatus> = {};
          LIST_BULAN.forEach((m) => {
            months[m] = d.months?.[m] === 'Lunas' ? 'Lunas' : 'Belum Lunas';
          });
          const mappedClient: ClientRecord = {
            id: String(d.clientId || targetId),
            name: String(d.name || ''),
            ip: '-',
            wa: '',
            tglPasang: '',
            package: String(d.package || ''),
            price: Number(d.price) || 0,
            period: String(d.period || new Date().getFullYear()),
            tipeAkun: d.tipeAkun || 'Static',
            months,
            usedGb: 0,
            maxUpload: '-',
            maxDownload: '-',
            isOnline: true,
            isIsolated: false,
          };
          setLookup({
            client: mappedClient,
            ownerId: String(d.ownerId || ''),
            bankSummary: String(d.bankSummary || 'Hubungi Admin'),
            walletSummary: String(d.walletSummary || 'Hubungi Admin'),
            portalAppName: String(d.appName || config.appName),
          });
          setSearching(false);
          return;
        }
      } catch {
        // Fallback to local state if Firestore doc unavailable or unseeded
      }

      // 2. Fallback to local client database (case-insensitive)
      const localFound = clients.find(
        (c) => c.id.toLowerCase() === targetId.toLowerCase()
      );
      if (localFound) {
        const bankSummary = config.payment.bankName
          ? `${config.payment.bankName} - ${config.payment.bankAcc} (A/N ${config.payment.bankAn})`
          : 'Belum diatur';
        const walletSummary = config.payment.walletName
          ? `${config.payment.walletName} - ${config.payment.walletNum}`
          : 'Belum diatur';
        setLookup({
          client: localFound,
          bankSummary,
          walletSummary,
          portalAppName: config.appName,
        });
      } else {
        setLookup(null);
        setNotFound(true);
      }
      setSearching(false);
    },
    [clients, config]
  );

  useEffect(() => {
    if (initialClientId) {
      performLookup(initialClientId);
    }
  }, [initialClientId, performLookup]);

  const handleCopyText = async (
    text: string,
    field: 'bank' | 'wallet' | 'id',
    label: string
  ) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      notify('success', `${label} berhasil disalin!`);
      window.setTimeout(() => {
        setCopiedField((prev) => (prev === field ? null : prev));
      }, 2000);
    } catch {
      notify('error', 'Tidak dapat menyalin teks pada perangkat ini.');
    }
  };

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookup) return;
    if (!keterangan.trim()) {
      notify('error', 'Silakan tuliskan detail kendala internet Anda!');
      return;
    }

    setSubmittingTicket(true);
    const ticketId = `TKT-${Date.now().toString().slice(-6)}`;
    const newTicket: TicketRecord = {
      ticketId,
      clientId: lookup.client.id,
      clientName: lookup.client.name,
      jenisKeluhan,
      tglLapor: new Date().toLocaleString('id-ID'),
      status: 'Menunggu',
      keterangan: keterangan.trim(),
      solusi: '',
    };

    try {
      if (lookup.ownerId) {
        await setDoc(doc(db, 'portal_tickets', ticketId), {
          ticketId,
          ownerId: lookup.ownerId,
          clientId: lookup.client.id,
          clientName: lookup.client.name,
          jenisKeluhan,
          keterangan: keterangan.trim(),
          status: 'Menunggu',
          createdAt: serverTimestamp(),
        });
      }
      await onSaveLocalTicket(newTicket);
      setKeterangan('');
      notify('success', `Laporan gangguan ${ticketId} berhasil dikirim ke tim teknisi!`);
    } catch {
      await onSaveLocalTicket(newTicket);
      setKeterangan('');
      notify('success', `Laporan gangguan ${ticketId} berhasil dicatat.`);
    } finally {
      setSubmittingTicket(false);
    }
  };

  const handleDownloadPdf = () => {
    if (!lookup) return;
    try {
      const fileName = downloadClientInvoicePdf({
        client: lookup.client,
        config,
        portalBaseUrl: window.location.href.split('?')[0],
      });
      notify('success', `Invoice PDF (${fileName}) berhasil diunduh!`);
    } catch {
      notify('error', 'Gagal mengunduh PDF invoice.');
    }
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const currentYear = new Date().getFullYear();
  const currentMonthIdx = new Date().getMonth();

  const clientUnpaid = lookup ? getUnpaidMonthsUntilNow(lookup.client) : [];
  const totalBayar = lookup ? clientUnpaid.length * (Number(lookup.client.price) || 0) : 0;
  const paidCount = lookup
    ? LIST_BULAN.filter((m) => lookup.client.months?.[m] === 'Lunas').length
    : 0;
  const paidPct = Math.round((paidCount / 12) * 100);
  const dueDay = lookup
    ? lookup.client.tglPasang
      ? getJatuhTempoStr(lookup.client.tglPasang)
      : '05'
    : '-';

  const adminPhone = config.payment.walletNum || lookup?.client.wa || '';
  const waConfirmText = lookup
    ? `Halo Admin, saya ingin konfirmasi pembayaran tagihan internet a.n *${lookup.client.name}* (ID: *${lookup.client.id}*) sebesar *${formatRupiah(totalBayar)}*.\nMohon diperiksa dan diproses. Terima kasih!`
    : '';
  const waConfirmUrl = `https://api.whatsapp.com/send?phone=${formatPhoneID(adminPhone)}&text=${encodeURIComponent(waConfirmText)}`;

  const clientTickets = lookup
    ? tickets.filter((t) => t.clientId.toLowerCase() === lookup.client.id.toLowerCase())
    : [];

  const brandName = lookup?.portalAppName || config.appName;
  const isClear = totalBayar === 0;

  return (
    <div className="min-h-screen bg-gradient-to-br from-sky-50 via-white to-indigo-50/70 text-slate-900 flex flex-col relative overflow-x-clip">
      {/* Soft Bright Ambient Color Washes */}
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none overflow-hidden -z-0"
      >
        <div className="absolute -top-32 -left-24 w-[30rem] h-[30rem] rounded-full bg-gradient-to-br from-blue-300/35 via-sky-200/25 to-transparent blur-3xl animate-ambient-pulse" />
        <div className="absolute top-1/4 -right-32 w-[28rem] h-[28rem] rounded-full bg-gradient-to-bl from-indigo-300/30 via-cyan-200/25 to-transparent blur-3xl animate-blob" />
        <div className="absolute -bottom-24 left-1/3 w-[26rem] h-[26rem] rounded-full bg-gradient-to-tr from-emerald-200/30 via-teal-100/25 to-transparent blur-3xl animate-blob-delayed" />
      </div>

      {/* Crisp 3-Zone Top Header Bar */}
      <header className="sticky top-0 z-30 bg-white/85 backdrop-blur-lg border-b border-slate-200/80 shadow-[0_1px_12px_-4px_rgba(15,23,42,0.06)]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {config.logoUrl ? (
              <img
                src={config.logoUrl}
                referrerPolicy="no-referrer"
                alt={brandName}
                className="w-9 h-9 rounded-xl object-cover border border-slate-200 shadow-sm"
              />
            ) : (
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 via-indigo-600 to-cyan-500 text-white flex items-center justify-center shadow-md shadow-blue-500/25">
                <Wifi className="w-5 h-5" />
              </div>
            )}
            <span className="font-display text-lg font-extrabold tracking-tight text-slate-900">
              {brandName}
            </span>
          </button>

          {/* Zone 2: Concise single-line nav links when customer loaded */}
          {lookup && (
            <nav className="hidden md:flex items-center gap-6 text-sm font-semibold text-slate-600">
              <button
                type="button"
                onClick={() => scrollToSection('portal-ringkasan')}
                className="hover:text-blue-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Ringkasan
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('portal-tagihan')}
                className="hover:text-blue-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Tagihan
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('portal-bayar')}
                className="hover:text-blue-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Pembayaran
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('portal-tiket')}
                className="hover:text-blue-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Pengaduan
              </button>
            </nav>
          )}

          {/* Zone 3: Single primary action */}
          <button
            type="button"
            onClick={onExitPortal}
            className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold text-slate-700 bg-slate-100 hover:bg-slate-200/80 border border-slate-200/80 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Login Admin</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6">
        {/* Search Hero / Compact Lookup Strip */}
        <motion.section
          layout
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className={
            lookup
              ? 'bg-white border border-slate-200/90 rounded-2xl p-3 sm:p-4 shadow-[0_8px_30px_-18px_rgba(37,99,235,0.2)]'
              : 'max-w-2xl mx-auto pt-4 sm:pt-10 pb-2 text-center space-y-6'
          }
        >
          {!lookup && (
            <div className="space-y-3">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-600">
                Portal Layanan Pelanggan Mandiri
              </p>
              <h1
                className="font-display font-extrabold tracking-tight text-slate-900 leading-[1.12]"
                style={{ fontSize: 'clamp(1.9rem, 4vw, 3rem)', textWrap: 'balance' }}
              >
                Cek tagihan, unduh invoice, &amp; lapor gangguan{' '}
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-500">
                  lebih cepat
                </span>
              </h1>
              <p className="text-sm sm:text-base text-slate-600 max-w-xl mx-auto leading-relaxed">
                Masukkan ID pelanggan Anda untuk melihat status pembayaran 12 bulan, detail rekening resmi, QRIS, dan progres perbaikan teknis secara langsung.
              </p>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              performLookup(searchId);
            }}
            className={
              lookup
                ? 'flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5'
                : 'bg-white p-2.5 rounded-2xl border border-slate-200/90 shadow-[0_20px_50px_-20px_rgba(37,99,235,0.25)] flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5'
            }
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-blue-500 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchId}
                onChange={(e) => setSearchId(e.target.value)}
                className="w-full pl-11 pr-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-blue-500 focus:ring-4 focus:ring-blue-500/12 focus:outline-none text-sm font-bold text-slate-900 uppercase tracking-wider placeholder:text-slate-400 placeholder:normal-case placeholder:font-medium placeholder:tracking-normal transition-all"
                placeholder="Masukkan ID Pelanggan (contoh: LIA-35 atau Budi-15)"
              />
            </div>
            <motion.button
              type="submit"
              disabled={searching}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              className="shimmer-btn px-6 py-3 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-500 hover:from-blue-500 hover:via-indigo-500 hover:to-cyan-400 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-lg shadow-blue-600/25 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-70"
            >
              <Search className="w-4 h-4 relative z-10" />
              <span className="relative z-10">
                {searching ? 'Mencari...' : 'Cek Tagihan'}
              </span>
            </motion.button>
          </form>

          {!lookup && !notFound && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6 border-t border-slate-200/80 text-left">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200/70 text-blue-600 flex items-center justify-center shrink-0">
                  <CalendarDays className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-900">Status 12 Bulan</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Pantau riwayat lunas dan tunggakan dengan jelas.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200/70 text-emerald-600 flex items-center justify-center shrink-0">
                  <QrCode className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-900">Invoice &amp; QRIS</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Unduh PDF tagihan resmi lengkap dengan kode QRIS.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200/70 text-amber-600 flex items-center justify-center shrink-0">
                  <Headset className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-900">Lapor Kendala</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Kirim tiket gangguan dan lacak status perbaikan.
                  </p>
                </div>
              </div>
            </div>
          )}
        </motion.section>

        {/* Not Found Feedback */}
        <AnimatePresence>
          {notFound && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="max-w-2xl mx-auto flex items-center gap-3 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 shadow-sm"
            >
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div className="text-sm">
                <p className="font-bold">ID Pelanggan tidak ditemukan</p>
                <p className="text-xs text-rose-700 mt-0.5">
                  Pastikan penulisan ID sesuai pada kartu/pesan tagihan Anda (contoh: <span className="font-mono font-bold">LIA-35</span> atau <span className="font-mono font-bold">Budi-15</span>).
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Customer Enterprise Billing Dashboard */}
        <AnimatePresence mode="wait">
          {lookup && (
            <motion.div
              key={lookup.client.id}
              id="portal-ringkasan"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-6 scroll-mt-24"
            >
              {/* Colorful Executive Identity Banner */}
              <div
                className={`relative overflow-hidden rounded-[1.75rem] p-6 sm:p-8 text-white shadow-[0_24px_60px_-22px_rgba(37,99,235,0.45)] ${
                  isClear
                    ? 'bg-gradient-to-br from-emerald-600 via-teal-600 to-cyan-600'
                    : 'bg-gradient-to-br from-blue-600 via-indigo-600 to-sky-500'
                }`}
              >
                {/* Decorative Soft Light Mesh */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 opacity-25"
                  style={{
                    backgroundImage:
                      'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.55) 1px, transparent 0)',
                    backgroundSize: '24px 24px',
                  }}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-20 -right-16 w-72 h-72 rounded-full bg-white/15 blur-3xl"
                />

                <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                  <div className="space-y-2.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-semibold text-white/85">
                      <span className="inline-flex items-center gap-1.5 font-mono font-bold text-white">
                        ID: {lookup.client.id}
                        <button
                          type="button"
                          onClick={() => handleCopyText(lookup.client.id, 'id', 'ID Pelanggan')}
                          className="p-1 rounded-md hover:bg-white/15 transition-colors cursor-pointer"
                          title="Salin ID Pelanggan"
                        >
                          {copiedField === 'id' ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{lookup.client.tipeAkun}</span>
                      <span aria-hidden="true">·</span>
                      <span>{lookup.client.package}</span>
                    </div>

                    <h2 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight leading-tight truncate">
                      {lookup.client.name}
                    </h2>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <span
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold uppercase tracking-wider shadow-sm ${
                          isClear
                            ? 'bg-white text-emerald-700'
                            : 'bg-rose-500 text-white shadow-rose-900/20'
                        }`}
                      >
                        {isClear ? (
                          <>
                            <ShieldCheck className="w-4 h-4" /> Semua Tagihan Lunas
                          </>
                        ) : (
                          <>
                            <AlertTriangle className="w-4 h-4" /> {clientUnpaid.length} Bulan Belum Lunas
                          </>
                        )}
                      </span>
                      <span className="text-xs font-medium text-white/85">
                        Periode {lookup.client.period || currentYear} · Jatuh tempo tgl {dueDay} tiap bulan
                      </span>
                    </div>
                  </div>

                  {/* Primary Document Actions */}
                  <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row gap-2.5 shrink-0">
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.03, y: -1 }}
                      whileTap={{ scale: 0.96 }}
                      onClick={handleDownloadPdf}
                      className="shimmer-btn px-5 py-3 rounded-xl bg-white text-blue-700 hover:bg-blue-50 text-sm font-bold flex items-center justify-center gap-2 shadow-lg shadow-slate-900/10 cursor-pointer whitespace-nowrap"
                    >
                      <FileDown className="w-4 h-4" />
                      Unduh Invoice PDF
                    </motion.button>
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.03, y: -1 }}
                      whileTap={{ scale: 0.96 }}
                      onClick={() => setInvoiceOpen(true)}
                      className="px-5 py-3 rounded-xl bg-white/15 hover:bg-white/25 border border-white/30 text-white text-sm font-bold flex items-center justify-center gap-2 backdrop-blur-sm cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <Printer className="w-4 h-4" />
                      Preview &amp; QRIS
                    </motion.button>
                  </div>
                </div>
              </div>

              {/* 4-Column Full-Width Billing Metric Strip */}
              <div className="bg-white border border-slate-200/90 rounded-2xl shadow-[0_10px_30px_-16px_rgba(15,23,42,0.08)] grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 lg:divide-x divide-slate-100 overflow-hidden">
                <div className="p-5 border-r border-slate-100 lg:border-r-0">
                  <p className="text-xs font-semibold text-slate-500">Total Tagihan</p>
                  <p
                    className={`font-display text-xl sm:text-2xl font-extrabold tabular-nums mt-1 ${
                      isClear ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {formatRupiah(totalBayar)}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {isClear
                      ? 'Tidak ada tunggakan'
                      : `${clientUnpaid.length} bulan menunggu bayar`}
                  </p>
                </div>

                <div className="p-5">
                  <p className="text-xs font-semibold text-slate-500">Biaya Bulanan</p>
                  <p className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums mt-1">
                    {formatRupiah(lookup.client.price)}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 truncate">
                    {lookup.client.package}
                  </p>
                </div>

                <div className="p-5 border-r border-slate-100 lg:border-r-0">
                  <p className="text-xs font-semibold text-slate-500">Jatuh Tempo</p>
                  <p className="font-display text-xl sm:text-2xl font-extrabold text-amber-600 tabular-nums mt-1">
                    Tgl {dueDay}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">Setiap bulan berjalan</p>
                </div>

                <div className="p-5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-500">Progress Tahun Ini</p>
                    <span className="text-xs font-mono font-bold text-blue-600 tabular-nums">
                      {paidPct}%
                    </span>
                  </div>
                  <p className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums mt-1">
                    {paidCount} / 12 Bulan
                  </p>
                  <div className="w-full h-2 rounded-full bg-slate-100 mt-2.5 overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${paidPct}%` }}
                      transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                      className={`h-full rounded-full ${
                        isClear
                          ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                          : 'bg-gradient-to-r from-blue-600 to-cyan-500'
                      }`}
                    />
                  </div>
                </div>
              </div>

              {/* Main 2-Column Enterprise Content */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* LEFT COLUMN: 12-Month Calendar + Ticket History */}
                <div className="lg:col-span-7 space-y-6">
                  {/* 12-Month Billing Grid */}
                  <section
                    id="portal-tagihan"
                    className="bg-white border border-slate-200/90 rounded-3xl p-5 sm:p-6 shadow-[0_12px_36px_-18px_rgba(15,23,42,0.1)] scroll-mt-24 space-y-5"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                      <div>
                        <h3 className="font-display text-lg font-extrabold text-slate-900 flex items-center gap-2">
                          <CalendarDays className="w-5 h-5 text-blue-600" />
                          Kalender Pembayaran {lookup.client.period || currentYear}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Ringkasan status pembayaran bulanan layanan internet Anda.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-slate-600">
                        <span className="inline-flex items-center gap-1 text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Lunas
                        </span>
                        <span className="inline-flex items-center gap-1 text-rose-600">
                          <AlertCircle className="w-3.5 h-3.5" /> Nunggak
                        </span>
                        <span className="inline-flex items-center gap-1 text-slate-400">
                          <Clock className="w-3.5 h-3.5" /> Mendatang
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 sm:gap-3">
                      {LIST_BULAN.map((m, i) => {
                        const isLunas = lookup.client.months?.[m] === 'Lunas';
                        const clientYear = parseInt(lookup.client.period, 10) || currentYear;
                        const isFuture =
                          clientYear > currentYear ||
                          (clientYear === currentYear && i > currentMonthIdx);
                        const isCurrent = clientYear === currentYear && i === currentMonthIdx;

                        const tileClass = isLunas
                          ? 'bg-emerald-50/90 border-emerald-200 text-emerald-900 hover:bg-emerald-100/80'
                          : isFuture
                          ? 'bg-slate-50 border-slate-200/80 text-slate-500 hover:bg-slate-100/70'
                          : 'bg-rose-50/90 border-rose-200 text-rose-900 hover:bg-rose-100/80';

                        return (
                          <motion.div
                            key={m}
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.24, delay: i * 0.025 }}
                            whileHover={{ y: -2, transition: { duration: 0.14 } }}
                            className={`rounded-2xl border p-3.5 text-center transition-colors ${tileClass} ${
                              isCurrent ? 'ring-2 ring-blue-500/70 ring-offset-1' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-extrabold tracking-wide uppercase">
                                {m}
                              </span>
                              {isLunas ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              ) : isFuture ? (
                                <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              ) : (
                                <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                              )}
                            </div>
                            <p
                              className={`text-[11px] font-bold text-left mt-2 ${
                                isLunas
                                  ? 'text-emerald-700'
                                  : isFuture
                                  ? 'text-slate-500'
                                  : 'text-rose-700'
                              }`}
                            >
                              {isLunas ? 'Lunas' : isFuture ? 'Mendatang' : 'Nunggak'}
                            </p>
                          </motion.div>
                        );
                      })}
                    </div>
                  </section>

                  {/* Ticket History Section */}
                  <section className="bg-white border border-slate-200/90 rounded-3xl p-5 sm:p-6 shadow-[0_12px_36px_-18px_rgba(15,23,42,0.1)] space-y-4">
                    <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                      <h3 className="font-display text-lg font-extrabold text-slate-900 flex items-center gap-2">
                        <Wrench className="w-5 h-5 text-indigo-600" />
                        Riwayat Laporan &amp; Perbaikan
                      </h3>
                      <span className="text-xs font-bold text-slate-500 tabular-nums">
                        {clientTickets.length} tiket
                      </span>
                    </div>

                    {clientTickets.length === 0 ? (
                      <div className="py-8 text-center rounded-2xl bg-slate-50 border border-dashed border-slate-200">
                        <ShieldCheck className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                        <p className="text-sm font-bold text-slate-700">
                          Belum ada riwayat keluhan teknis
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Jika terjadi gangguan koneksi, silakan kirim laporan melalui formulir di samping.
                        </p>
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {clientTickets.map((t) => (
                          <div key={t.ticketId} className="py-3.5 first:pt-1 last:pb-1 space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 text-xs">
                                <span className="font-mono font-bold text-slate-800">
                                  {t.ticketId}
                                </span>
                                <span aria-hidden="true" className="text-slate-300">
                                  ·
                                </span>
                                <span className="font-semibold text-slate-700">
                                  {t.jenisKeluhan}
                                </span>
                              </div>
                              <span
                                className={`text-[11px] font-bold ${
                                  t.status === 'Selesai'
                                    ? 'text-emerald-600'
                                    : t.status === 'Dikerjakan'
                                    ? 'text-blue-600'
                                    : 'text-amber-600'
                                }`}
                              >
                                {t.status}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 leading-relaxed">
                              {t.keterangan}
                            </p>
                            {t.tglLapor && (
                              <p className="text-[11px] text-slate-400 font-mono">
                                Dilaporkan: {t.tglLapor}
                              </p>
                            )}
                            {t.solusi && (
                              <p className="text-xs text-emerald-700 font-semibold pt-1">
                                Solusi teknisi: {t.solusi}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>

                {/* RIGHT COLUMN: Official Payment + Trouble Ticket Form */}
                <div className="lg:col-span-5 space-y-6">
                  {/* Payment Details Card */}
                  <section
                    id="portal-bayar"
                    className="bg-white border border-slate-200/90 rounded-3xl p-5 sm:p-6 shadow-[0_12px_36px_-18px_rgba(37,99,235,0.14)] scroll-mt-24 space-y-5"
                  >
                    <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
                      <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200/70 text-blue-600 flex items-center justify-center shrink-0">
                        <CreditCard className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="font-display text-lg font-extrabold text-slate-900 leading-tight">
                          Pembayaran Resmi
                        </h3>
                        <p className="text-xs text-slate-500">
                          Transfer hanya ke rekening terdaftar di bawah ini.
                        </p>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="p-3.5 rounded-2xl bg-sky-50/75 border border-sky-200/70 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[11px] font-bold text-blue-700 flex items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5 shrink-0" /> Rekening Bank
                          </p>
                          <p className="text-xs sm:text-sm font-bold text-slate-900 mt-1 break-words">
                            {lookup.bankSummary}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyText(lookup.bankSummary, 'bank', 'Rekening bank')
                          }
                          className="p-2 rounded-xl bg-white hover:bg-blue-50 border border-sky-200 text-blue-600 shrink-0 cursor-pointer transition-colors"
                          title="Salin rekening bank"
                        >
                          {copiedField === 'bank' ? (
                            <Check className="w-4 h-4 text-emerald-600" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </button>
                      </div>

                      <div className="p-3.5 rounded-2xl bg-indigo-50/75 border border-indigo-200/70 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[11px] font-bold text-indigo-700 flex items-center gap-1.5">
                            <Smartphone className="w-3.5 h-3.5 shrink-0" /> E-Wallet / QRIS
                          </p>
                          <p className="text-xs sm:text-sm font-bold text-slate-900 mt-1 break-words">
                            {lookup.walletSummary}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyText(lookup.walletSummary, 'wallet', 'Nomor E-Wallet')
                          }
                          className="p-2 rounded-xl bg-white hover:bg-indigo-50 border border-indigo-200 text-indigo-600 shrink-0 cursor-pointer transition-colors"
                          title="Salin nomor E-Wallet"
                        >
                          {copiedField === 'wallet' ? (
                            <Check className="w-4 h-4 text-emerald-600" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Total Bayar
                      </span>
                      <span
                        className={`font-display text-2xl font-extrabold tabular-nums ${
                          isClear ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {formatRupiah(totalBayar)}
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      <a
                        href={waConfirmUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shimmer-btn w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 transition-all"
                      >
                        <MessageCircle className="w-4 h-4" />
                        Konfirmasi Bayar via WhatsApp
                      </a>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={handleDownloadPdf}
                          className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <FileDown className="w-3.5 h-3.5 text-blue-600" /> Unduh PDF
                        </button>
                        <button
                          type="button"
                          onClick={() => setInvoiceOpen(true)}
                          className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <QrCode className="w-3.5 h-3.5 text-indigo-600" /> Tampil QRIS
                        </button>
                      </div>
                    </div>
                  </section>

                  {/* Trouble Ticket Form */}
                  <section
                    id="portal-tiket"
                    className="bg-white border border-slate-200/90 rounded-3xl p-5 sm:p-6 shadow-[0_12px_36px_-18px_rgba(244,63,94,0.12)] scroll-mt-24 space-y-4"
                  >
                    <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
                      <div className="w-9 h-9 rounded-xl bg-rose-50 border border-rose-200/70 text-rose-600 flex items-center justify-center shrink-0">
                        <Headset className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="font-display text-lg font-extrabold text-slate-900 leading-tight">
                          Lapor Gangguan Teknis
                        </h3>
                        <p className="text-xs text-slate-500">
                          Tim teknisi akan segera menindaklanjuti laporan Anda.
                        </p>
                      </div>
                    </div>

                    <form onSubmit={handleSubmitTicket} className="space-y-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1.5">
                          Jenis Kendala
                        </label>
                        <select
                          value={jenisKeluhan}
                          onChange={(e) => setJenisKeluhan(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs sm:text-sm font-semibold text-slate-900 focus:bg-white focus:border-blue-500 focus:ring-4 focus:ring-blue-500/12 focus:outline-none cursor-pointer transition-all"
                        >
                          <option value="Loss Merah">Loss Merah (Lampu PON Merah Kedip)</option>
                          <option value="Kabel Putus">Kabel Fiber Optik Putus</option>
                          <option value="Internet Lambat">Koneksi Lambat / High Ping</option>
                          <option value="Router Problem">Modem ONT/Router Restart/Mati</option>
                          <option value="Lainnya">Lainnya...</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1.5">
                          Detail Keluhan
                        </label>
                        <textarea
                          value={keterangan}
                          onChange={(e) => setKeterangan(e.target.value)}
                          placeholder="Tuliskan detail kendala internet Anda secara rinci..."
                          rows={3}
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-500 focus:ring-4 focus:ring-blue-500/12 focus:outline-none transition-all resize-none"
                        />
                      </div>

                      <motion.button
                        type="submit"
                        disabled={submittingTicket}
                        whileHover={{ scale: 1.015 }}
                        whileTap={{ scale: 0.97 }}
                        className="shimmer-btn w-full py-3 bg-gradient-to-r from-rose-500 via-orange-500 to-amber-500 hover:from-rose-600 hover:via-orange-600 hover:to-amber-600 text-white font-bold text-sm rounded-xl shadow-lg shadow-orange-500/20 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70"
                      >
                        <Send className="w-4 h-4" />
                        {submittingTicket ? 'Mengirim Laporan...' : 'Kirim Laporan Tiket'}
                      </motion.button>
                    </form>
                  </section>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Quiet Clean Footer */}
      <footer className="relative z-10 border-t border-slate-200/70 bg-white/65 backdrop-blur-sm py-5 px-4">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <p>
            © {currentYear} <strong className="text-slate-700">{brandName}</strong> · Portal Resmi Layanan Pelanggan
          </p>
          <button
            type="button"
            onClick={onExitPortal}
            className="font-semibold text-blue-600 hover:text-blue-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Kembali ke Login Admin
          </button>
        </div>
      </footer>

      {invoiceOpen && lookup && (
        <InvoiceModal
          client={lookup.client}
          config={config}
          portalBaseUrl={window.location.href.split('?')[0]}
          onClose={() => setInvoiceOpen(false)}
          notify={notify}
        />
      )}
    </div>
  );
};
