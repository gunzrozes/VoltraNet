import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import QRious from 'qrious';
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
  Download,
  FileDown,
  Headset,
  ImagePlus,
  LayoutGrid,
  MessageCircle,
  Printer,
  QrCode,
  ReceiptText,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Upload,
  Wifi,
  Wrench,
  X,
} from 'lucide-react';
import {
  AppConfig,
  ClientRecord,
  LIST_BULAN,
  PaymentProofMethod,
  PaymentStatus,
  TicketRecord,
} from '../types/billing';
import { db } from '../lib/firebase';
import {
  compressImageToDataUrl,
  formatPhoneID,
  formatRupiah,
  getJatuhTempoStr,
  getUnpaidMonthsUntilNow,
} from '../lib/utils';
import { InvoiceModal } from './InvoiceModal';
import { BrandLogo } from './BrandLogo';
import {
  buildDynamicQrisPayload,
  downloadClientInvoicePdf,
  resolveDynamicQris,
} from '../lib/invoicePdf';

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
  dueDay: string;
  bankSummary: string;
  walletSummary: string;
  walletNum: string;
  merchantName: string;
  merchantCity: string;
  staticQris: string;
  portalAppName: string;
  logoUrl?: string;
}

type PortalNavId = 'ringkasan' | 'tagihan' | 'qris' | 'bayar' | 'tiket';

const PORTAL_NAV_ITEMS: Array<{
  id: PortalNavId;
  sectionId: string;
  label: string;
  shortLabel: string;
  icon: React.ReactNode;
}> = [
  { id: 'ringkasan', sectionId: 'portal-ringkasan', label: 'Ringkasan', shortLabel: 'Beranda', icon: <LayoutGrid className="w-4 h-4" /> },
  { id: 'tagihan', sectionId: 'portal-tagihan', label: 'Tagihan', shortLabel: 'Tagihan', icon: <CalendarDays className="w-4 h-4" /> },
  { id: 'qris', sectionId: 'portal-qris', label: 'QRIS', shortLabel: 'QRIS', icon: <QrCode className="w-4 h-4" /> },
  { id: 'bayar', sectionId: 'portal-bayar', label: 'Pembayaran', shortLabel: 'Bayar', icon: <CreditCard className="w-4 h-4" /> },
  { id: 'tiket', sectionId: 'portal-tiket', label: 'Pengaduan', shortLabel: 'Lapor', icon: <Headset className="w-4 h-4" /> },
];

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
  const [activeSection, setActiveSection] = useState<PortalNavId>('ringkasan');
  const [copiedField, setCopiedField] = useState<'bank' | 'wallet' | 'id' | 'qris' | null>(null);

  const [jenisKeluhan, setJenisKeluhan] = useState('Loss Merah');
  const [keterangan, setKeterangan] = useState('');
  const [submittingTicket, setSubmittingTicket] = useState(false);

  // Payment proof upload state (persisted to /portal_payment_proofs)
  const [proofMonths, setProofMonths] = useState<string[]>([]);
  const [proofMethod, setProofMethod] = useState<PaymentProofMethod>('QRIS');
  const [proofSender, setProofSender] = useState('');
  const [proofNote, setProofNote] = useState('');
  const [proofImage, setProofImage] = useState('');
  const [processingProofImg, setProcessingProofImg] = useState(false);
  const [submittingProof, setSubmittingProof] = useState(false);
  const [submittedProofId, setSubmittedProofId] = useState<string | null>(null);
  const proofInputRef = useRef<HTMLInputElement | null>(null);

  const qrisCanvasRef = useRef<HTMLCanvasElement | null>(null);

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
          const appNameResolved = String(d.appName || config.appName);
          const safePublicLogo =
            typeof d.logoUrl === 'string' && d.logoUrl.startsWith('https://')
              ? d.logoUrl
              : '';
          setLookup({
            client: mappedClient,
            ownerId: String(d.ownerId || ''),
            dueDay: String(d.dueDay || '05'),
            bankSummary: String(d.bankSummary || 'Hubungi Admin'),
            walletSummary: String(d.walletSummary || 'Hubungi Admin'),
            walletNum: String(d.walletNum || config.payment.walletNum || ''),
            merchantName: String(d.merchantName || config.payment.bankAn || appNameResolved),
            merchantCity: String(d.merchantCity || config.payment.merchantCity || ''),
            staticQris: String(d.staticQris || config.payment.staticQris || ''),
            portalAppName: appNameResolved,
            logoUrl: safePublicLogo,
          });
          setSubmittedProofId(null);
          setProofImage('');
          setProofNote('');
          setActiveSection('ringkasan');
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
          dueDay: localFound.tglPasang ? getJatuhTempoStr(localFound.tglPasang) : '05',
          bankSummary,
          walletSummary,
          walletNum: config.payment.walletNum || '',
          merchantName: config.payment.bankAn || config.appName,
          merchantCity: config.payment.merchantCity || '',
          staticQris: config.payment.staticQris || '',
          portalAppName: config.appName,
          logoUrl:
            config.publicLogoUrl && config.publicLogoUrl.startsWith('https://')
              ? config.publicLogoUrl
              : '',
        });
        setSubmittedProofId(null);
        setProofImage('');
        setProofNote('');
        setActiveSection('ringkasan');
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

  // Smooth scroll-spy to keep Desktop & Mobile navigation highlighted on scroll
  useEffect(() => {
    if (!lookup) return;
    const handleScroll = () => {
      const offset = 150;
      let current: PortalNavId = 'ringkasan';
      for (const item of PORTAL_NAV_ITEMS) {
        const el = document.getElementById(item.sectionId);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= offset) {
          current = item.id;
        }
      }
      setActiveSection(current);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [lookup]);

  const currentYear = new Date().getFullYear();
  const currentMonthIdx = new Date().getMonth();

  const clientUnpaid = useMemo(
    () => (lookup ? getUnpaidMonthsUntilNow(lookup.client) : []),
    [lookup]
  );

  // Pre-select unpaid months whenever a new customer lookup loads
  useEffect(() => {
    setProofMonths(clientUnpaid);
  }, [lookup?.client.id, clientUnpaid.join(',')]);

  const totalBayar = lookup ? clientUnpaid.length * (Number(lookup.client.price) || 0) : 0;
  const proofAmount = lookup ? proofMonths.length * (Number(lookup.client.price) || 0) : 0;
  const paidCount = lookup
    ? LIST_BULAN.filter((m) => lookup.client.months?.[m] === 'Lunas').length
    : 0;
  const paidPct = Math.round((paidCount / 12) * 100);
  const dueDay = lookup?.dueDay || '05';
  const isClear = totalBayar === 0;

  const invRef = useMemo(() => {
    if (!lookup) return 'INV';
    const now = new Date();
    return `INV-${lookup.client.id}-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  }, [lookup]);

  const resolvedQris = useMemo(() => {
    if (!lookup) return null;
    return resolveDynamicQris({
      staticQris: lookup.staticQris || config.payment.staticQris,
      merchantName: lookup.merchantName || config.payment.bankAn || config.appName,
      merchantCity: lookup.merchantCity || config.payment.merchantCity,
      merchantAccount: lookup.walletNum || config.payment.walletNum || config.payment.bankAcc,
      amount: totalBayar,
      invoiceId: invRef,
    });
  }, [lookup, config, totalBayar, invRef]);

  const qrisPayload = useMemo(() => {
    if (!lookup) return '';
    return (
      resolvedQris?.payload ||
      buildDynamicQrisPayload({
        merchantName: lookup.merchantName || config.payment.bankAn || config.appName,
        merchantAccount: lookup.walletNum || config.payment.walletNum || config.payment.bankAcc,
        amount: totalBayar,
        invoiceId: invRef,
      })
    );
  }, [lookup, resolvedQris, config, totalBayar, invRef]);

  // Render live QRIS canvas for this specific customer
  useEffect(() => {
    if (!lookup || !qrisCanvasRef.current || !qrisPayload) return;
    new QRious({
      element: qrisCanvasRef.current,
      value: qrisPayload,
      size: 260,
      level: 'M',
      background: '#ffffff',
      foreground: '#0f172a',
    });
  }, [lookup, qrisPayload]);

  const handleCopyText = async (
    text: string,
    field: 'bank' | 'wallet' | 'id' | 'qris',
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

  // Export crisp branded QRIS PNG card for easy gallery save & e-wallet upload
  const handleDownloadQrisPng = () => {
    if (!lookup || !qrisCanvasRef.current) return;
    try {
      const card = document.createElement('canvas');
      const w = 640;
      const h = 820;
      card.width = w;
      card.height = h;
      const ctx = card.getContext('2d');
      if (!ctx) return;

      // Clean white background
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);

      // Vibrant gradient header
      const grad = ctx.createLinearGradient(0, 0, w, 150);
      grad.addColorStop(0, '#2563eb');
      grad.addColorStop(0.55, '#4f46e5');
      grad.addColorStop(1, '#06b6d4');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, 150);

      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = 'bold 30px sans-serif';
      ctx.fillText((lookup.portalAppName || config.appName).toUpperCase(), w / 2, 62);
      ctx.font = '600 18px sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.fillText(
        resolvedQris?.mode === 'converted-real' ? 'QRIS RESMI DINAMIS (EMVCo)' : 'KODE PEMBAYARAN QRIS',
        w / 2,
        102
      );
      ctx.font = '500 15px monospace';
      ctx.fillText(invRef, w / 2, 130);

      // Client identity
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText(lookup.client.name, w / 2, 206);
      ctx.fillStyle = '#475569';
      ctx.font = '600 17px monospace';
      ctx.fillText(`ID: ${lookup.client.id} · ${lookup.client.package}`, w / 2, 238);

      // QR frame
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 4;
      ctx.strokeRect((w - 380) / 2, 268, 380, 380);
      ctx.drawImage(qrisCanvasRef.current, (w - 352) / 2, 282, 352, 352);

      // Amount footer
      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('TOTAL TAGIHAN', w / 2, 696);
      ctx.fillStyle = isClear ? '#059669' : '#e11d48';
      ctx.font = 'bold 42px sans-serif';
      ctx.fillText(isClear ? 'LUNAS (Rp 0)' : formatRupiah(totalBayar), w / 2, 746);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 14px sans-serif';
      const merchantLine = `${resolvedQris?.merchantName || lookup.merchantName}${
        resolvedQris?.merchantCity ? ` · ${resolvedQris.merchantCity}` : ''
      }`;
      ctx.fillText(merchantLine, w / 2, 788);

      const url = card.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `QRIS-${lookup.client.id}-${invRef}.png`;
      a.click();
      notify('success', `Gambar QRIS (${lookup.client.id}) berhasil disimpan!`);
    } catch {
      notify('error', 'Gagal menyimpan gambar QRIS.');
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
        config: {
          ...config,
          payment: {
            ...config.payment,
            staticQris: lookup.staticQris || config.payment.staticQris,
            merchantCity: lookup.merchantCity || config.payment.merchantCity,
          },
        },
        portalBaseUrl: window.location.href.split('?')[0],
      });
      notify('success', `Invoice PDF (${fileName}) berhasil diunduh!`);
    } catch {
      notify('error', 'Gagal mengunduh PDF invoice.');
    }
  };

  const scrollToSection = (item: typeof PORTAL_NAV_ITEMS[number]) => {
    setActiveSection(item.id);
    const el = document.getElementById(item.sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleProofFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProcessingProofImg(true);
    try {
      const compressed = await compressImageToDataUrl(file, 520, 140000);
      setProofImage(compressed);
      notify('success', 'Foto bukti bayar siap dikirim.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memproses gambar bukti bayar.');
    } finally {
      setProcessingProofImg(false);
    }
  };

  const toggleProofMonth = (month: string) => {
    setProofMonths((prev) =>
      prev.includes(month) ? prev.filter((m) => m !== month) : [...prev, month]
    );
  };

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookup || !lookup.ownerId) {
      notify('error', 'Data tagihan belum terhubung ke cloud. Gunakan tombol WhatsApp.');
      return;
    }
    if (proofMonths.length === 0) {
      notify('warning', 'Pilih minimal 1 bulan tagihan yang dibayarkan.');
      return;
    }
    if (!proofImage || proofImage.length < 20) {
      notify('warning', 'Silakan unggah foto/screenshot bukti pembayaran terlebih dahulu.');
      return;
    }
    if (proofImage.length > 180000) {
      notify('error', 'Ukuran gambar bukti terlalu besar. Coba pilih gambar yang lebih ringan.');
      return;
    }

    setSubmittingProof(true);
    const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
    const proofId = `PRF-${Date.now()}-${rand}`;
    try {
      // Strictly match firestore.rules create constraints (no adminNote/reviewedAt on create)
      const payload: Record<string, unknown> = {
        proofId,
        ownerId: lookup.ownerId,
        clientId: lookup.client.id,
        clientName: lookup.client.name.slice(0, 120),
        months: proofMonths.slice(0, 12),
        amount: Math.max(0, Number(proofAmount) || 0),
        method: proofMethod,
        proofImage,
        status: 'Menunggu',
        createdAt: serverTimestamp(),
      };
      if (proofSender.trim()) payload.senderName = proofSender.trim().slice(0, 120);
      if (proofNote.trim()) payload.note = proofNote.trim().slice(0, 500);

      await setDoc(doc(db, 'portal_payment_proofs', proofId), payload);
      setSubmittedProofId(proofId);
      setProofImage('');
      setProofNote('');
      notify('success', `Bukti pembayaran (${proofId}) berhasil dikirim! Menunggu verifikasi admin.`);
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? `Gagal mengirim bukti bayar: ${err.message}` : 'Gagal mengirim bukti bayar.'
      );
    } finally {
      setSubmittingProof(false);
    }
  };

  const adminPhone = lookup?.walletNum || config.payment.walletNum || lookup?.client.wa || '';
  const waConfirmText = lookup
    ? `Halo Admin, saya ingin konfirmasi pembayaran tagihan internet a.n *${lookup.client.name}* (ID: *${lookup.client.id}*) sebesar *${formatRupiah(submittedProofId ? proofAmount : totalBayar)}*${
        submittedProofId ? ` (Kode Bukti: *${submittedProofId}*)` : ''
      }.\nMohon diperiksa dan diproses. Terima kasih!`
    : '';
  const waConfirmUrl = `https://wa.me/${formatPhoneID(adminPhone)}?text=${encodeURIComponent(waConfirmText)}`;

  const clientTickets = lookup
    ? tickets.filter((t) => t.clientId.toLowerCase() === lookup.client.id.toLowerCase())
    : [];

  const brandName = lookup?.portalAppName || config.appName;
  const effectiveLogoUrl = lookup?.logoUrl || config.logoUrl;

  // Build effective config for InvoiceModal so it uses portal_invoices QRIS & HTTPS logo if logged out
  const modalConfig: AppConfig = useMemo(
    () =>
      lookup
        ? {
            ...config,
            appName: lookup.portalAppName || config.appName,
            logoUrl: effectiveLogoUrl,
            payment: {
              ...config.payment,
              staticQris: lookup.staticQris || config.payment.staticQris,
              merchantCity: lookup.merchantCity || config.payment.merchantCity,
              walletNum: lookup.walletNum || config.payment.walletNum,
            },
          }
        : config,
    [config, lookup, effectiveLogoUrl]
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-sky-50 via-white to-indigo-50/75 text-slate-900 flex flex-col relative overflow-x-clip">
      {/* Soft Bright Ambient Color Washes */}
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none overflow-hidden -z-0"
      >
        <div className="absolute -top-32 -left-24 w-[30rem] h-[30rem] rounded-full bg-gradient-to-br from-blue-300/35 via-sky-200/25 to-transparent blur-3xl animate-ambient-pulse" />
        <div className="absolute top-1/4 -right-32 w-[28rem] h-[28rem] rounded-full bg-gradient-to-bl from-indigo-300/30 via-cyan-200/25 to-transparent blur-3xl animate-blob" />
        <div className="absolute -bottom-24 left-1/3 w-[26rem] h-[26rem] rounded-full bg-gradient-to-tr from-emerald-200/30 via-teal-100/25 to-transparent blur-3xl animate-blob-delayed" />
      </div>

      {/* Crisp Sticky Top Header Bar */}
      <header className="sticky top-0 z-40 bg-white/96 backdrop-blur-md border-b border-slate-200/80 shadow-[0_1px_16px_-6px_rgba(15,23,42,0.08)]">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-2 sm:gap-4">
          {/* Zone 1: Brand */}
          <button
            type="button"
            onClick={() => {
              setActiveSection('ringkasan');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex items-center gap-2 sm:gap-2.5 min-w-0 cursor-pointer"
          >
            <BrandLogo
              logoUrl={effectiveLogoUrl}
              alt={brandName}
              className="w-8 h-8 md:w-9 md:h-9 rounded-xl shrink-0"
              imgClassName="p-0.5 object-contain bg-white border border-slate-200 shadow-sm"
              fallback={
                <div className="w-8 h-8 md:w-9 md:h-9 rounded-xl shrink-0 bg-gradient-to-br from-blue-600 via-indigo-600 to-cyan-500 text-white flex items-center justify-center shadow-md shadow-blue-500/25">
                  <Wifi className="w-4 h-4 md:w-5 md:h-5" />
                </div>
              }
            />
            <span className="font-display text-sm sm:text-base md:text-lg font-extrabold tracking-tight text-slate-900 truncate">
              {brandName}
            </span>
          </button>

          {/* Zone 2: Animated Scroll-Spy Desktop Navigation */}
          {lookup && (
            <nav
              aria-label="Navigasi Portal Pelanggan"
              className="hidden md:flex items-center gap-1 p-1 rounded-xl bg-slate-100/90 border border-slate-200/80"
            >
              {PORTAL_NAV_ITEMS.map((item) => {
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => scrollToSection(item)}
                    className={`relative px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      isActive ? 'text-blue-700' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="portalDesktopNavPill"
                        transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                        className="absolute inset-0 rounded-lg bg-white shadow-sm border border-slate-200/80"
                      />
                    )}
                    <span className="relative z-10">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          )}

          {/* Zone 3: Admin Action */}
          <motion.button
            type="button"
            whileTap={{ scale: 0.95 }}
            onClick={onExitPortal}
            className="px-3.5 py-2 rounded-xl text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200/80 border border-slate-200/80 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Login Admin</span>
            <span className="sm:hidden">Admin</span>
          </motion.button>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={`relative z-10 flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 space-y-6 ${
          lookup ? 'pb-[calc(6.25rem+env(safe-area-inset-bottom))] md:pb-10' : 'pb-10'
        }`}
      >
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
                style={{ fontSize: 'clamp(1.85rem, 4vw, 3rem)', textWrap: 'balance' }}
              >
                Cek tagihan, scan QRIS, &amp; lapor gangguan{' '}
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-500">
                  lebih cepat
                </span>
              </h1>
              <p className="text-sm sm:text-base text-slate-600 max-w-xl mx-auto leading-relaxed">
                Masukkan ID pelanggan Anda untuk melihat status pembayaran 12 bulan, kode QRIS pribadi sesuai nominal tagihan, unduh PDF invoice, dan pantau tiket teknis.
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

          {!lookup && !searching && !notFound && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6 border-t border-slate-200/80 text-left">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200/70 text-blue-600 flex items-center justify-center shrink-0">
                  <CalendarDays className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-900">Status 12 Bulan</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Riwayat lunas &amp; tunggakan tampil jernih.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200/70 text-emerald-600 flex items-center justify-center shrink-0">
                  <QrCode className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-900">QRIS Pribadi</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Nominal tagihan otomatis masuk di QRIS Anda.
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
                    Kirim tiket gangguan &amp; pantau perbaikan.
                  </p>
                </div>
              </div>
            </div>
          )}
        </motion.section>

        {/* Bright Loading Skeleton */}
        {searching && !lookup && (
          <div className="max-w-4xl mx-auto space-y-4 animate-pulse">
            <div className="h-40 rounded-3xl bg-gradient-to-r from-blue-100 via-sky-100 to-indigo-100" />
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {[0, 1, 2, 3].map((k) => (
                <div key={k} className="h-24 rounded-2xl bg-white border border-slate-200/80" />
              ))}
            </div>
          </div>
        )}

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
                  Pastikan penulisan ID sesuai pada kartu/pesan tagihan Anda (contoh:{' '}
                  <span className="font-mono font-bold">LIA-35</span> atau{' '}
                  <span className="font-mono font-bold">Budi-15</span>).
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
              className="space-y-6 scroll-mt-20 md:scroll-mt-24"
            >
              {/* Colorful Executive Identity Banner */}
              <div
                className={`relative overflow-hidden rounded-[1.75rem] p-5 sm:p-8 text-white shadow-[0_24px_60px_-22px_rgba(37,99,235,0.45)] ${
                  isClear
                    ? 'bg-gradient-to-br from-emerald-600 via-teal-600 to-cyan-600'
                    : 'bg-gradient-to-br from-blue-600 via-indigo-600 to-sky-500'
                }`}
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 opacity-20"
                  style={{
                    backgroundImage:
                      'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.65) 1px, transparent 0)',
                    backgroundSize: '24px 24px',
                  }}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-20 -right-16 w-72 h-72 rounded-full bg-white/20 blur-3xl"
                />

                <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                  <div className="space-y-2.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-semibold text-white/90">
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

                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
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
                      <span className="text-xs font-medium text-white/90">
                        Periode {lookup.client.period || currentYear} · Tempo tgl {dueDay}
                      </span>
                    </div>
                  </div>

                  {/* Primary Quick Actions */}
                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2.5 shrink-0">
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.03, y: -1 }}
                      whileTap={{ scale: 0.96 }}
                      onClick={handleDownloadPdf}
                      className="shimmer-btn px-4 sm:px-5 py-3 rounded-xl bg-white text-blue-700 hover:bg-blue-50 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-lg shadow-slate-900/10 cursor-pointer whitespace-nowrap"
                    >
                      <FileDown className="w-4 h-4" />
                      Unduh PDF
                    </motion.button>
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.03, y: -1 }}
                      whileTap={{ scale: 0.96 }}
                      onClick={() => scrollToSection(PORTAL_NAV_ITEMS[2])}
                      className="px-4 sm:px-5 py-3 rounded-xl bg-white/18 hover:bg-white/28 border border-white/35 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 backdrop-blur-sm cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <QrCode className="w-4 h-4" />
                      Lihat QRIS
                    </motion.button>
                  </div>
                </div>
              </div>

              {/* 4-Column Full-Width Billing Metric Strip */}
              <div className="bg-white border border-slate-200/90 rounded-2xl shadow-[0_10px_30px_-16px_rgba(15,23,42,0.08)] grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 lg:divide-x divide-slate-100 overflow-hidden">
                <div className="p-4 sm:p-5 border-r border-slate-100 lg:border-r-0">
                  <p className="text-[11px] sm:text-xs font-semibold text-slate-500">Total Tagihan</p>
                  <p
                    className={`font-display text-lg sm:text-2xl font-extrabold tabular-nums mt-1 ${
                      isClear ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {formatRupiah(totalBayar)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {isClear
                      ? 'Tidak ada tunggakan'
                      : `${clientUnpaid.length} bulan menunggu bayar`}
                  </p>
                </div>

                <div className="p-4 sm:p-5">
                  <p className="text-[11px] sm:text-xs font-semibold text-slate-500">Biaya Bulanan</p>
                  <p className="font-display text-lg sm:text-2xl font-extrabold text-slate-900 tabular-nums mt-1">
                    {formatRupiah(lookup.client.price)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1 truncate">
                    {lookup.client.package}
                  </p>
                </div>

                <div className="p-4 sm:p-5 border-r border-slate-100 lg:border-r-0">
                  <p className="text-[11px] sm:text-xs font-semibold text-slate-500">Jatuh Tempo</p>
                  <p className="font-display text-lg sm:text-2xl font-extrabold text-amber-600 tabular-nums mt-1">
                    Tgl {dueDay}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">Setiap bulan berjalan</p>
                </div>

                <div className="p-4 sm:p-5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] sm:text-xs font-semibold text-slate-500">Tahun Ini</p>
                    <span className="text-xs font-mono font-bold text-blue-600 tabular-nums">
                      {paidPct}%
                    </span>
                  </div>
                  <p className="font-display text-lg sm:text-2xl font-extrabold text-slate-900 tabular-nums mt-1">
                    {paidCount} / 12 Bln
                  </p>
                  <div className="w-full h-2 rounded-full bg-slate-100 mt-2 overflow-hidden">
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
                    className="bg-white border border-slate-200/90 rounded-3xl p-5 sm:p-6 shadow-[0_12px_36px_-18px_rgba(15,23,42,0.1)] scroll-mt-20 md:scroll-mt-24 space-y-5"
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
                            className={`rounded-2xl border p-3 sm:p-3.5 text-center transition-colors ${tileClass} ${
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
                          Jika terjadi gangguan koneksi, silakan kirim laporan melalui formulir pengaduan.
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

                {/* RIGHT COLUMN: Personal Live QRIS Card + Payment Details + Trouble Ticket Form */}
                <div className="lg:col-span-5 space-y-6">
                  {/* Live Personal Dynamic QRIS Card */}
                  <section
                    id="portal-qris"
                    className="bg-white border border-slate-200/90 rounded-3xl overflow-hidden shadow-[0_16px_42px_-18px_rgba(37,99,235,0.22)] scroll-mt-20 md:scroll-mt-24"
                  >
                    <div
                      className={`px-5 py-4 text-white flex items-center justify-between gap-2 ${
                        isClear
                          ? 'bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-500'
                          : 'bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-500'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-widest text-white/85">
                          {resolvedQris?.mode === 'converted-real'
                            ? 'QRIS Resmi Dinamis (EMVCo)'
                            : 'QRIS Pembayaran Pelanggan'}
                        </p>
                        <h3 className="font-display text-lg font-extrabold truncate">
                          {lookup.client.name}
                        </h3>
                      </div>
                      <QrCode className="w-7 h-7 text-white/90 shrink-0" />
                    </div>

                    <div className="p-5 sm:p-6 flex flex-col items-center text-center space-y-4">
                      <motion.div
                        whileHover={{ scale: 1.03 }}
                        transition={{ type: 'spring', stiffness: 320, damping: 22 }}
                        className="relative p-3.5 rounded-2xl bg-white border-2 border-slate-200 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.18)]"
                      >
                        <canvas
                          ref={qrisCanvasRef}
                          className="w-48 h-48 sm:w-52 sm:h-52 block rounded-lg"
                          aria-label={`Kode QRIS pembayaran untuk ${lookup.client.name}`}
                        />
                        {isClear && (
                          <div className="mt-2 inline-flex items-center gap-1 text-xs font-extrabold text-emerald-700">
                            <CheckCircle2 className="w-4 h-4" /> Tidak Ada Tagihan Aktif
                          </div>
                        )}
                      </motion.div>

                      <div className="space-y-1 w-full">
                        <p className="text-[11px] font-mono font-bold text-slate-500">
                          {invRef} · ID {lookup.client.id}
                        </p>
                        <p
                          className={`font-display text-2xl sm:text-3xl font-extrabold tabular-nums ${
                            isClear ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {isClear ? 'Rp 0 (LUNAS)' : formatRupiah(totalBayar)}
                        </p>
                        <p className="text-xs font-semibold text-slate-700">
                          {resolvedQris?.merchantName || lookup.merchantName}
                          {resolvedQris?.merchantCity ? ` · ${resolvedQris.merchantCity}` : ''}
                        </p>
                        <p className="text-[11px] text-slate-500 leading-relaxed max-w-xs mx-auto">
                          {resolvedQris?.mode === 'converted-real'
                            ? 'Scan atau simpan gambar QRIS ini lalu unggah dari BCA, Mandiri, BRI, DANA, GoPay, OVO, atau ShopeePay — nominal otomatis terisi.'
                            : 'Kode pembayaran QR khusus akun Anda. Simpan gambar QRIS atau pilih Preview & QRIS untuk rincian lengkap.'}
                        </p>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 w-full pt-1">
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          onClick={handleDownloadQrisPng}
                          className="shimmer-btn py-3 px-3 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-md shadow-blue-600/20 cursor-pointer whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" /> Simpan QRIS
                        </motion.button>
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          onClick={() =>
                            handleCopyText(qrisPayload, 'qris', 'Kode payload QRIS')
                          }
                          className="py-3 px-3 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-800 border border-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                        >
                          {copiedField === 'qris' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 text-indigo-600" />
                          )}
                          {copiedField === 'qris' ? 'Tersalin' : 'Salin Kode'}
                        </motion.button>
                      </div>

                      <button
                        type="button"
                        onClick={() => setInvoiceOpen(true)}
                        className="text-xs font-bold text-blue-600 hover:text-blue-700 hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" /> Buka Invoice Lengkap &amp; Cetak
                      </button>
                    </div>
                  </section>

                  {/* Payment Details Card */}
                  <section
                    id="portal-bayar"
                    className="bg-white border border-slate-200/90 rounded-3xl p-5 sm:p-6 shadow-[0_12px_36px_-18px_rgba(37,99,235,0.14)] scroll-mt-20 md:scroll-mt-24 space-y-4"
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
                          Transfer hanya ke rekening terdaftar berikut.
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2.5">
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

                    {/* Upload Bukti Pembayaran (Cloud Verification Queue) */}
                    {!isClear && clientUnpaid.length > 0 && lookup.ownerId && (
                      <div className="pt-3 border-t border-slate-100 space-y-3">
                        <div className="flex items-center gap-2">
                          <ReceiptText className="w-4 h-4 text-emerald-600 shrink-0" />
                          <div>
                            <h4 className="text-sm font-extrabold text-slate-900 leading-tight">
                              Upload Bukti Bayar
                            </h4>
                            <p className="text-[11px] text-slate-500">
                              Kirim foto struk agar admin langsung verifikasi &amp; aktifkan layanan.
                            </p>
                          </div>
                        </div>

                        {submittedProofId ? (
                          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2 text-center">
                            <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                            <p className="text-sm font-extrabold text-emerald-900">
                              Bukti Bayar Terkirim!
                            </p>
                            <p className="text-xs text-emerald-800">
                              Kode verifikasi:{' '}
                              <span className="font-mono font-bold">{submittedProofId}</span>
                            </p>
                            <p className="text-[11px] text-emerald-700 leading-relaxed">
                              Tim admin sedang memeriksa pembayaran Anda. Klik tombol WhatsApp di bawah jika ingin pemberitahuan lebih cepat.
                            </p>
                            <button
                              type="button"
                              onClick={() => setSubmittedProofId(null)}
                              className="text-xs font-bold text-emerald-700 underline cursor-pointer pt-1"
                            >
                              Kirim bukti lain
                            </button>
                          </div>
                        ) : (
                          <form onSubmit={handleSubmitProof} className="space-y-3">
                            <div>
                              <p className="text-[11px] font-bold text-slate-700 mb-1.5">
                                Pilih Bulan Tagihan ({proofMonths.length} dipilih ·{' '}
                                <span className="text-blue-700 tabular-nums">
                                  {formatRupiah(proofAmount)}
                                </span>
                                )
                              </p>
                              <div className="flex flex-wrap gap-1.5">
                                {clientUnpaid.map((m) => {
                                  const active = proofMonths.includes(m);
                                  return (
                                    <button
                                      key={m}
                                      type="button"
                                      onClick={() => toggleProofMonth(m)}
                                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                                        active
                                          ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-blue-300'
                                      }`}
                                    >
                                      {m}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                  Metode Bayar
                                </label>
                                <select
                                  value={proofMethod}
                                  onChange={(e) =>
                                    setProofMethod(e.target.value as PaymentProofMethod)
                                  }
                                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none cursor-pointer"
                                >
                                  <option value="QRIS">QRIS</option>
                                  <option value="Transfer Bank">Transfer Bank</option>
                                  <option value="E-Wallet">E-Wallet</option>
                                </select>
                              </div>
                              <div>
                                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                  Nama Pengirim (opsional)
                                </label>
                                <input
                                  type="text"
                                  value={proofSender}
                                  onChange={(e) => setProofSender(e.target.value)}
                                  placeholder="A/N pengirim"
                                  maxLength={120}
                                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-500 focus:outline-none"
                                />
                              </div>
                            </div>

                            <div>
                              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                Foto / Screenshot Bukti Bayar
                              </label>
                              <input
                                ref={proofInputRef}
                                type="file"
                                accept="image/png,image/jpeg,image/webp"
                                onChange={handleProofFileChange}
                                className="hidden"
                              />
                              {proofImage ? (
                                <div className="relative rounded-2xl border border-emerald-200 bg-emerald-50/40 p-2 flex items-center gap-3">
                                  <img
                                    src={proofImage}
                                    alt="Pratinjau bukti bayar"
                                    className="w-16 h-16 rounded-xl object-cover border border-slate-200 bg-white shrink-0"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs font-bold text-emerald-800">
                                      Gambar siap dikirim
                                    </p>
                                    <button
                                      type="button"
                                      onClick={() => proofInputRef.current?.click()}
                                      className="text-[11px] font-bold text-blue-600 hover:underline cursor-pointer mt-0.5"
                                    >
                                      Ganti foto
                                    </button>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setProofImage('')}
                                    className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                    aria-label="Hapus foto bukti"
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={processingProofImg}
                                  onClick={() => proofInputRef.current?.click()}
                                  className="w-full py-3.5 px-4 rounded-2xl border-2 border-dashed border-slate-300 hover:border-blue-400 bg-slate-50 hover:bg-blue-50/40 text-slate-600 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                                >
                                  <ImagePlus className="w-4 h-4 text-blue-600" />
                                  {processingProofImg
                                    ? 'Mengompres foto...'
                                    : 'Pilih Foto Struk / Screenshot'}
                                </button>
                              )}
                            </div>

                            <div>
                              <input
                                type="text"
                                value={proofNote}
                                onChange={(e) => setProofNote(e.target.value)}
                                placeholder="Catatan tambahan (opsional)"
                                maxLength={300}
                                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-500 focus:outline-none"
                              />
                            </div>

                            <motion.button
                              type="submit"
                              disabled={submittingProof || processingProofImg}
                              whileTap={{ scale: 0.97 }}
                              className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-md shadow-blue-600/20 cursor-pointer disabled:opacity-60"
                            >
                              <Upload className="w-4 h-4" />
                              {submittingProof
                                ? 'Mengirim Bukti...'
                                : `Kirim Bukti (${formatRupiah(proofAmount)})`}
                            </motion.button>
                          </form>
                        )}
                      </div>
                    )}

                    <a
                      href={waConfirmUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shimmer-btn w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 transition-all"
                    >
                      <MessageCircle className="w-4 h-4" />
                      Konfirmasi Bayar via WhatsApp
                    </a>
                  </section>

                  {/* Trouble Ticket Form */}
                  <section
                    id="portal-tiket"
                    className="bg-white border border-slate-200/90 rounded-3xl p-5 sm:p-6 shadow-[0_12px_36px_-18px_rgba(244,63,94,0.12)] scroll-mt-20 md:scroll-mt-24 space-y-4"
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
      <footer
        className={`relative z-10 border-t border-slate-200/70 bg-white/70 backdrop-blur-sm py-5 px-4 ${
          lookup ? 'mb-[calc(4.5rem+env(safe-area-inset-bottom))] md:mb-0' : ''
        }`}
      >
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

      {/* Mobile Fixed Animated Bottom Navigation (fits comfortably with safe area) */}
      <AnimatePresence>
        {lookup && (
          <motion.nav
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 80, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 400, damping: 32 }}
            aria-label="Navigasi bawah portal"
            className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/98 backdrop-blur-md border-t border-slate-200/90 shadow-[0_-8px_30px_-12px_rgba(15,23,42,0.18)] px-1.5 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
          >
            <div className="grid grid-cols-5 gap-1 max-w-md mx-auto">
              {PORTAL_NAV_ITEMS.map((item) => {
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => scrollToSection(item)}
                    className={`relative flex flex-col items-center justify-center gap-1 min-h-[52px] px-1 rounded-xl text-[10px] font-bold transition-colors cursor-pointer ${
                      isActive ? 'text-blue-700' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="portalMobileNavPill"
                        transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                        className="absolute inset-0 rounded-xl bg-blue-50 border border-blue-200/70"
                      />
                    )}
                    <span className="relative z-10">{item.icon}</span>
                    <span className="relative z-10 leading-none truncate max-w-full">
                      {item.shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </motion.nav>
        )}
      </AnimatePresence>

      {invoiceOpen && lookup && (
        <InvoiceModal
          client={lookup.client}
          config={modalConfig}
          portalBaseUrl={window.location.href.split('?')[0]}
          onClose={() => setInvoiceOpen(false)}
          notify={notify}
        />
      )}
    </div>
  );
};
