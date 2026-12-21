import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowLeft,
  FileDown,
  Headset,
  Info,
  MessageCircle,
  Printer,
  Search,
  Send,
  ShieldCheck,
} from 'lucide-react';
import {
  AppConfig,
  ClientRecord,
  LIST_BULAN,
  PaymentStatus,
  TicketRecord,
} from '../types/billing';
import { db } from '../lib/firebase';
import { formatPhoneID, formatRupiah, getJatuhTempoStr, getUnpaidMonthsUntilNow } from '../lib/utils';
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

  const currentYear = new Date().getFullYear();
  const currentMonthIdx = new Date().getMonth();

  const clientUnpaid = lookup ? getUnpaidMonthsUntilNow(lookup.client) : [];
  const totalBayar = lookup ? clientUnpaid.length * (Number(lookup.client.price) || 0) : 0;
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

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-4 relative overflow-hidden">
      <div className="w-full max-w-lg p-6 sm:p-8 bg-slate-900/90 backdrop-blur-xl rounded-[2rem] border border-slate-700/80 shadow-2xl space-y-6 relative my-6">
        <div className="absolute top-0 right-0 w-36 h-36 bg-blue-500/20 rounded-bl-full blur-2xl pointer-events-none" />

        <div className="text-center relative z-10">
          <h2 className="text-3xl font-black tracking-wide text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-indigo-400">
            {lookup?.portalAppName || config.appName}
          </h2>
          <p className="text-xs text-slate-400 mt-1.5 font-medium">
            Portal Resmi Tagihan &amp; Pengaduan Teknis RT/RW Net
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            performLookup(searchId);
          }}
          className="space-y-3 relative z-10"
        >
          <input
            type="text"
            value={searchId}
            onChange={(e) => setSearchId(e.target.value)}
            className="w-full bg-slate-950/80 border-2 border-slate-700 rounded-xl px-4 py-3 text-sm font-bold focus:outline-none focus:border-blue-500 text-center uppercase tracking-widest placeholder-slate-500 transition-colors"
            placeholder="Ketik ID Pelanggan (cth: Budi-15)..."
          />
          <button
            type="submit"
            disabled={searching}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-sm font-bold flex items-center justify-center gap-2 text-white shadow-lg shadow-blue-500/25 transition-all active:scale-95 cursor-pointer"
          >
            <Search className="w-4 h-4" />
            {searching ? 'Mencari Tagihan...' : 'Cek Tagihan & Status Tiket'}
          </button>
        </form>

        {notFound && (
          <div className="text-center text-sm font-bold text-rose-400 py-6 px-4 bg-rose-500/10 rounded-2xl border border-rose-500/30">
            ID Pelanggan tidak ditemukan. Pastikan penulisan ID sesuai (contoh: Budi-15).
          </div>
        )}

        {lookup && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-slate-950/80 rounded-2xl border border-slate-700 p-5 sm:p-6 space-y-4 relative z-10"
          >
            <div className="flex justify-between items-start border-b border-slate-800 pb-4">
              <div>
                <h4 className="font-black text-white text-xl">{lookup.client.name}</h4>
                <span className="text-xs font-mono text-blue-400 font-bold bg-blue-500/10 px-2 py-0.5 rounded mt-1 inline-block">
                  ID: {lookup.client.id} ({lookup.client.tipeAkun})
                </span>
              </div>
              <span
                className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest shadow-lg flex items-center gap-1.5 ${
                  totalBayar === 0 ? 'bg-emerald-500 text-white' : 'bg-rose-500 text-white'
                }`}
              >
                {totalBayar === 0 ? (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5" /> LUNAS
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5" /> TUNGGAKAN
                  </>
                )}
              </span>
            </div>

            <div className="space-y-2.5 text-sm text-slate-300">
              <div className="flex justify-between font-bold">
                <span>Paket Berlangganan:</span>
                <span className="text-white">{lookup.client.package}</span>
              </div>
              <div className="flex justify-between font-bold">
                <span>Biaya Bulanan:</span>
                <span className="text-white tabular-nums">
                  {formatRupiah(lookup.client.price)}
                </span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-slate-400">Jatuh Tempo:</span>
                <span className="font-bold text-amber-400">Tgl {dueDay} Tiap Bulan</span>
              </div>

              <div className="pt-3 pb-1">
                <span className="text-[10px] uppercase font-black tracking-widest text-slate-500 block mb-2.5">
                  Status Tagihan Periode {lookup.client.period || currentYear}:
                </span>
                <div className="grid grid-cols-4 gap-2">
                  {LIST_BULAN.map((m, i) => {
                    const isLunas = lookup.client.months?.[m] === 'Lunas';
                    const clientYear = parseInt(lookup.client.period, 10) || currentYear;
                    const isFuture =
                      clientYear > currentYear ||
                      (clientYear === currentYear && i > currentMonthIdx);
                    const displayStatus = isLunas ? 'LUNAS' : isFuture ? 'WAIT' : 'NUNGGAK';
                    const cls = isLunas
                      ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/50'
                      : isFuture
                      ? 'bg-slate-800 text-slate-500 border-slate-700'
                      : 'bg-rose-500/20 text-rose-400 border-rose-500/50';
                    return (
                      <div
                        key={m}
                        className={`p-2 rounded-xl text-center text-[11px] font-black uppercase border ${cls}`}
                      >
                        {m}
                        <span className="text-[9px] font-bold opacity-85 mt-0.5 block">
                          {displayStatus}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="p-4 bg-slate-900 border border-slate-800 rounded-2xl space-y-1.5 mt-3">
                <span className="text-slate-400 font-black flex items-center gap-1.5 uppercase text-[10px] tracking-widest mb-1">
                  <Info className="w-3.5 h-3.5 text-blue-400" /> Pembayaran Resmi Ke:
                </span>
                <p className="text-slate-200 text-xs font-medium">{lookup.bankSummary}</p>
                <p className="text-slate-200 text-xs font-medium">{lookup.walletSummary}</p>
              </div>

              <div className="flex justify-between items-center bg-slate-900 p-4 rounded-2xl border border-slate-700">
                <span className="font-bold text-sm">TOTAL TAGIHAN:</span>
                <span className="text-2xl sm:text-3xl font-black text-rose-400 tabular-nums">
                  {formatRupiah(totalBayar)}
                </span>
              </div>

              <a
                href={waConfirmUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 rounded-xl text-xs text-white font-bold flex items-center justify-center gap-2 transition-all shadow-md"
              >
                <MessageCircle className="w-4 h-4" /> Konfirmasi Bayar ke Admin via WA
              </a>

              {/* Trouble Ticket Submission */}
              <form
                onSubmit={handleSubmitTicket}
                className="border-t border-slate-800 pt-5 mt-4 space-y-2.5"
              >
                <h5 className="font-extrabold text-sm text-rose-400 flex items-center gap-2">
                  <Headset className="w-4 h-4" /> Lapor Gangguan Teknis / Kendala
                </h5>
                <select
                  value={jenisKeluhan}
                  onChange={(e) => setJenisKeluhan(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-rose-500 cursor-pointer"
                >
                  <option value="Loss Merah">Loss Merah (Lampu PON Merah Kedip)</option>
                  <option value="Kabel Putus">Kabel Fiber Optik Putus</option>
                  <option value="Internet Lambat">Koneksi Lambat / High Ping</option>
                  <option value="Router Problem">Modem ONT/Router Restart/Mati</option>
                  <option value="Lainnya">Lainnya...</option>
                </select>
                <textarea
                  value={keterangan}
                  onChange={(e) => setKeterangan(e.target.value)}
                  placeholder="Tuliskan detail kendala internet Anda secara rinci..."
                  rows={2}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-rose-500"
                />
                <button
                  type="submit"
                  disabled={submittingTicket}
                  className="w-full py-2.5 bg-gradient-to-r from-rose-600 to-amber-600 hover:from-rose-500 hover:to-amber-500 text-white font-extrabold text-xs rounded-xl shadow-md flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  {submittingTicket ? 'Mengirim...' : 'Kirim Laporan Tiket Gangguan'}
                </button>
              </form>

              <div className="border-t border-slate-800 pt-4 space-y-2">
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 block">
                  Riwayat Laporan &amp; Status Perbaikan:
                </span>
                {clientTickets.length === 0 ? (
                  <p className="text-xs text-slate-500 italic">
                    Belum ada riwayat keluhan teknis.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {clientTickets.map((t) => (
                      <div
                        key={t.ticketId}
                        className="p-3 bg-slate-900 border border-slate-800 rounded-xl space-y-1"
                      >
                        <div className="flex justify-between items-center text-xs">
                          <span className="font-bold text-rose-400 font-mono">
                            {t.ticketId} - {t.jenisKeluhan}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-black uppercase border ${
                              t.status === 'Selesai'
                                ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                                : t.status === 'Dikerjakan'
                                ? 'bg-blue-500/20 text-blue-400 border-blue-500/40'
                                : 'bg-amber-500/20 text-amber-400 border-amber-500/40'
                            }`}
                          >
                            {t.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400">{t.keterangan}</p>
                        {t.solusi && (
                          <p className="text-[10px] text-emerald-400 font-semibold">
                            Solusi: {t.solusi}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-2">
                <button
                  type="button"
                  onClick={() => {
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
                  }}
                  className="w-full py-3.5 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 rounded-xl text-sm text-white font-bold flex items-center justify-center gap-2 transition-all shadow-lg cursor-pointer"
                >
                  <FileDown className="w-4 h-4" /> Unduh Invoice (PDF)
                </button>
                <button
                  type="button"
                  onClick={() => setInvoiceOpen(true)}
                  className="w-full py-3.5 bg-gradient-to-r from-slate-700 to-slate-600 hover:from-slate-600 hover:to-slate-500 rounded-xl text-sm text-white font-bold flex items-center justify-center gap-2 transition-all shadow-lg cursor-pointer"
                >
                  <Printer className="w-4 h-4" /> Preview &amp; QRIS
                </button>
              </div>
            </div>
          </motion.div>
        )}

        <div className="text-center pt-1 relative z-10">
          <button
            type="button"
            onClick={onExitPortal}
            className="text-xs font-bold text-slate-400 hover:text-white transition-colors inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Kembali ke Login Admin
          </button>
        </div>
      </div>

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
