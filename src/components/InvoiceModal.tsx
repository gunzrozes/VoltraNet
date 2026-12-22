import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRious from 'qrious';
import {
  Activity,
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FileDown,
  Printer,
  QrCode,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AppConfig, ClientRecord } from '../types/billing';
import { BrandLogo } from './BrandLogo';
import { formatPhoneID, formatRupiah, getUnpaidMonthsUntilNow } from '../lib/utils';
import {
  buildDynamicQrisPayload,
  downloadClientInvoicePdf,
  resolveDynamicQris,
  validateStaticQris,
} from '../lib/invoicePdf';

interface InvoiceModalProps {
  client: ClientRecord | null;
  config: AppConfig;
  portalBaseUrl: string;
  onClose: () => void;
  onUpdateConfig?: (updater: Partial<AppConfig> | ((prev: AppConfig) => AppConfig)) => void;
  notify: (type: 'success' | 'error' | 'info' | 'warning', text: string) => void;
}

export const InvoiceModal: React.FC<InvoiceModalProps> = ({
  client,
  config,
  portalBaseUrl,
  onClose,
  onUpdateConfig,
  notify,
}) => {
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const qrisCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const unpaidMonths = useMemo(() => (client ? getUnpaidMonthsUntilNow(client) : []), [client]);
  const [selectedMonths, setSelectedMonths] = useState<string[]>([]);

  // Inline Static -> Dynamic EMVCo QRIS Converter state
  const [staticQrisInput, setStaticQrisInput] = useState<string>(config.payment.staticQris || '');
  const [converterOpen, setConverterOpen] = useState<boolean>(
    () => !config.payment.staticQris?.trim()
  );
  const [copiedPayload, setCopiedPayload] = useState(false);

  useEffect(() => {
    setSelectedMonths(unpaidMonths);
  }, [unpaidMonths]);

  useEffect(() => {
    setStaticQrisInput(config.payment.staticQris || '');
  }, [client?.id, config.payment.staticQris]);

  const totalBill = client ? selectedMonths.length * (Number(client.price) || 0) : 0;

  const invRef = useMemo(() => {
    if (!client) return 'INV';
    const now = new Date();
    return `INV-${client.id}-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  }, [client]);

  const qrisValidation = useMemo(
    () => validateStaticQris(staticQrisInput),
    [staticQrisInput]
  );

  const resolvedQris = useMemo(() => {
    if (!client) return null;
    return resolveDynamicQris({
      staticQris: staticQrisInput,
      merchantName: config.payment.bankAn || config.appName,
      merchantCity: config.payment.merchantCity,
      merchantAccount: config.payment.walletNum || config.payment.bankAcc,
      amount: totalBill,
      invoiceId: invRef,
    });
  }, [client, staticQrisInput, config, totalBill, invRef]);

  useEffect(() => {
    if (!client) return;
    if (qrCanvasRef.current) {
      const link = `${portalBaseUrl}?portal=client&id=${encodeURIComponent(client.id)}`;
      new QRious({
        element: qrCanvasRef.current,
        value: link,
        size: 180,
        level: 'M',
      });
    }
    if (qrisCanvasRef.current && resolvedQris) {
      new QRious({
        element: qrisCanvasRef.current,
        value:
          resolvedQris.payload ||
          buildDynamicQrisPayload({
            merchantName: config.payment.bankAn || config.appName,
            merchantAccount: config.payment.walletNum || config.payment.bankAcc,
            amount: totalBill,
            invoiceId: invRef,
          }),
        size: 220,
        level: 'M',
      });
    }
  }, [client, portalBaseUrl, config, totalBill, resolvedQris, invRef]);

  if (!client) return null;

  const isLunas = totalBill === 0;
  const usedGb = Number(client.usedGb) || 0;
  const isDirtyDefault =
    staticQrisInput.trim() !== (config.payment.staticQris || '').trim();

  const nowStr = new Date().toLocaleString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const toggleMonth = (m: string) => {
    setSelectedMonths((prev) => (prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]));
  };

  const handleCopyPayload = () => {
    if (!resolvedQris?.payload) return;
    navigator.clipboard?.writeText(resolvedQris.payload);
    setCopiedPayload(true);
    notify('success', 'Payload QRIS dinamis EMVCo berhasil disalin.');
    window.setTimeout(() => setCopiedPayload(false), 2000);
  };

  const handleSaveDefaultQris = () => {
    if (!onUpdateConfig) return;
    const trimmed = staticQrisInput.trim();
    if (trimmed && !qrisValidation.valid) {
      notify('error', qrisValidation.reason || 'Format QRIS statis tidak valid.');
      return;
    }
    onUpdateConfig((prev) => ({
      ...prev,
      payment: {
        ...prev.payment,
        staticQris: trimmed,
        merchantCity: qrisValidation.merchantCity || prev.payment.merchantCity || 'INDONESIA',
      },
    }));
    notify(
      'success',
      trimmed
        ? `QRIS statis (${qrisValidation.merchantName || 'Merchant'}) disimpan sebagai default.`
        : 'QRIS statis default dihapus.'
    );
  };

  const handleDownloadPdf = () => {
    try {
      const fileName = downloadClientInvoicePdf({
        client,
        config,
        portalBaseUrl,
        selectedMonths,
        staticQrisOverride: staticQrisInput,
      });
      notify('success', `Invoice PDF (${fileName}) berhasil diunduh!`);
    } catch {
      notify('error', 'Gagal membuat dokumen PDF invoice.');
    }
  };

  const handleSendWA = () => {
    if (!client.wa) {
      notify('error', 'Nomor WA klien belum diisi!');
      return;
    }
    if (selectedMonths.length === 0) {
      notify('error', 'Pilih minimal 1 bulan tagihan!');
      return;
    }
    const link = `${portalBaseUrl}?portal=client&id=${encodeURIComponent(client.id)}`;
    const text = `*INVOICE RESMI ${config.appName}*\n\nHalo Bapak/Ibu *${client.name}*,\nBerikut rincian tagihan internet Anda (ID: *${client.id}*) untuk periode *${selectedMonths.join(', ')} ${client.period || new Date().getFullYear()}*.\n\nPaket: *${client.package}* (${client.maxUpload || '10M'}/${client.maxDownload || '20M'})\nTotal Tagihan: *${formatRupiah(totalBill)}*\n\nSilakan cek invoice & QRIS dinamis pembayaran melalui tautan resmi ini:\n${link}\n\nTerima kasih.`;
    const waUrl = `https://api.whatsapp.com/send?phone=${formatPhoneID(client.wa)}&text=${encodeURIComponent(text)}`;
    const a = document.createElement('a');
    a.href = waUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 backdrop-blur-md p-4 overflow-y-auto">
      <div
        id="invoice-print-root"
        className="w-full max-w-2xl bg-white text-slate-900 rounded-[2rem] shadow-2xl p-6 sm:p-9 space-y-5 relative my-auto border border-slate-200"
      >
        <div className="flex flex-wrap justify-between items-center gap-2 border-b border-slate-200 pb-4 no-print">
          <span className="px-3 py-1 rounded-lg bg-blue-50 text-blue-700 font-bold text-xs flex items-center gap-1.5 border border-blue-200">
            <ShieldCheck className="w-4 h-4" /> Official Receipt &amp; QRIS EMVCo
          </span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="px-3.5 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold hover:bg-indigo-700 flex items-center gap-1.5 cursor-pointer shadow-sm whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5" /> Unduh Invoice
            </button>
            <button
              type="button"
              onClick={handleSendWA}
              className="px-3.5 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" /> Kirim WA
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3.5 py-2 bg-slate-800 text-white rounded-xl text-xs font-bold hover:bg-slate-900 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" /> Cetak
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 flex items-center justify-center bg-slate-100 text-slate-600 rounded-full hover:bg-slate-200 cursor-pointer"
              aria-label="Tutup invoice"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="space-y-5 relative overflow-hidden bg-white">
          <div className={`watermark-stamp ${isLunas ? 'watermark-lunas' : 'watermark-nunggak'}`}>
            {isLunas ? 'LUNAS' : 'BELUM LUNAS'}
          </div>

          <div className="flex flex-col sm:flex-row justify-between items-start gap-4 border-b-2 border-slate-100 pb-5 relative z-10">
            <div className="flex items-center gap-3.5">
              <BrandLogo
                logoUrl={config.logoUrl}
                alt={config.appName}
                className="w-14 h-14 rounded-2xl"
                imgClassName="p-1 object-contain bg-white border border-slate-200"
                fallback={
                  <div className="w-14 h-14 rounded-2xl bg-blue-600 text-white flex items-center justify-center font-black text-lg shrink-0">
                    {config.appName.slice(0, 2)}
                  </div>
                }
              />
              <div>
                <h2 className="text-2xl font-black text-blue-700">{config.appName}</h2>
                <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mt-0.5">
                  Bukti Tagihan &amp; Pembayaran Resmi
                </p>
              </div>
            </div>

            <div className="flex items-start gap-4 self-end sm:self-auto">
              <div className="text-right">
                <h3 className="text-2xl font-black text-slate-300 uppercase tracking-widest">INVOICE</h3>
                <p className="text-xs text-slate-600 font-mono font-bold mt-1">{invRef}</p>
                <p className="text-[11px] text-slate-500 font-semibold mt-1">{nowStr} WIB</p>
              </div>
              <canvas
                ref={qrCanvasRef}
                className="w-18 h-18 border border-slate-200 rounded-xl p-1 bg-white"
                title="QR Portal Mandiri"
              />
            </div>
          </div>

          {/* Client Identity */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm bg-slate-50 p-4 rounded-2xl border border-slate-100 relative z-10">
            <div>
              <span className="text-slate-400 font-bold block uppercase text-[10px] mb-1">
                Ditagihkan Kepada:
              </span>
              <p className="font-black text-base text-slate-800">{client.name}</p>
              <p className="text-slate-500 mt-1 text-xs">
                Akun:{' '}
                <span className="font-mono font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded border border-blue-100">
                  {client.ip}
                </span>{' '}
                <span className="font-bold text-slate-600 text-[10px]">({client.tipeAkun})</span>
              </p>
            </div>
            <div className="sm:text-right">
              <span className="text-slate-400 font-bold block uppercase text-[10px] mb-1">
                Periode Layanan:
              </span>
              <p className="text-slate-600 text-xs">
                Tahun: <span className="font-black text-slate-800 text-base">{client.period}</span>
              </p>
              <p className="text-[11px] text-emerald-600 font-bold mt-1 inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Sesuai Kontrak Layanan
              </p>
            </div>
          </div>

          {/* Service Speed & Bandwidth Summary */}
          <div className="bg-blue-50/70 border border-blue-100 rounded-2xl p-4 space-y-1.5 relative z-10">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-extrabold text-blue-700 flex items-center gap-1.5 uppercase tracking-wider">
                <Activity className="w-4 h-4" /> Profil Layanan &amp; Penggunaan Bandwidth
              </span>
              <span className="font-mono font-bold text-slate-700 tabular-nums">
                {client.maxUpload || '10M'} Up / {client.maxDownload || '20M'} Down
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-700">
              <span>Paket: {client.package}</span>
              <span className="font-mono tabular-nums text-slate-600">
                Total Trafik Terpakai: {usedGb} GB
              </span>
            </div>
          </div>

          {/* Billing Table */}
          <table className="w-full text-left text-sm relative z-10">
            <thead>
              <tr className="bg-slate-100 text-slate-600 uppercase font-bold text-[10px] tracking-wider">
                <th className="p-3 rounded-l-xl">Deskripsi Layanan</th>
                <th className="p-3 text-right rounded-r-xl">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {unpaidMonths.length === 0 ? (
                <tr>
                  <td className="p-4">
                    <p className="font-bold text-slate-800">{client.package}</p>
                    <p className="text-emerald-600 font-bold text-xs mt-1">
                      Seluruh tagihan periode ini LUNAS
                    </p>
                  </td>
                  <td className="p-4 text-right font-black text-emerald-600 text-lg tabular-nums">
                    Rp 0
                  </td>
                </tr>
              ) : (
                unpaidMonths.map((bln) => {
                  const checked = selectedMonths.includes(bln);
                  return (
                    <tr key={bln} className={checked ? '' : 'opacity-40 no-print'}>
                      <td className="p-3.5">
                        <div className="flex items-center gap-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleMonth(bln)}
                            className="no-print w-4 h-4 accent-blue-600 cursor-pointer"
                          />
                          <div>
                            <p className="font-bold text-slate-800">
                              {client.package}{' '}
                              <span className="text-blue-600 bg-blue-50 px-2 py-0.5 rounded ml-1 text-xs border border-blue-100">
                                Periode {bln}
                              </span>
                            </p>
                            <p className="text-slate-400 text-[11px] mt-0.5 uppercase font-bold">
                              Sewa Layanan Internet
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="p-3.5 text-right font-black text-rose-600 text-base tabular-nums">
                        {formatRupiah(client.price)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-200 font-black text-slate-900">
                <td className="p-3.5 text-right uppercase text-[11px] text-slate-400">
                  Total Pembayaran
                </td>
                <td className="p-3.5 text-right text-2xl font-black text-blue-700 bg-blue-50/70 rounded-br-xl tabular-nums">
                  {formatRupiah(totalBill)}
                </td>
              </tr>
            </tfoot>
          </table>

          {/* Inline Static -> Dynamic QRIS Converter Module (no-print) */}
          <div className="no-print rounded-2xl border border-slate-200 bg-slate-50/90 overflow-hidden relative z-10">
            <button
              type="button"
              onClick={() => setConverterOpen((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-100/80 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0">
                <QrCode className="w-4 h-4 text-blue-600 shrink-0" />
                <span className="text-xs font-extrabold text-slate-800 truncate">
                  Konverter QRIS Statis → Dinamis (EMVCo)
                </span>
                {qrisValidation.valid ? (
                  <span className="text-[11px] font-bold text-emerald-700 shrink-0 whitespace-nowrap">
                    · CRC16 Valid
                  </span>
                ) : (
                  <span className="text-[11px] font-semibold text-amber-600 shrink-0 whitespace-nowrap">
                    · Belum diatur
                  </span>
                )}
              </div>
              {converterOpen ? (
                <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
              )}
            </button>

            {converterOpen && (
              <div className="px-4 pb-4 pt-1 border-t border-slate-200 space-y-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] font-bold text-slate-600">
                      Payload QRIS Statis Asli (Standar EMVCo Indonesia)
                    </label>
                    {isDirtyDefault && (
                      <button
                        type="button"
                        onClick={() => setStaticQrisInput(config.payment.staticQris || '')}
                        className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <RotateCcw className="w-3 h-3" /> Reset Default
                      </button>
                    )}
                  </div>
                  <textarea
                    value={staticQrisInput}
                    onChange={(e) => setStaticQrisInput(e.target.value)}
                    rows={2}
                    placeholder="Tempel teks QRIS statis di sini (diawali 000201... berakhir 6304XXXX)"
                    className="w-full p-2.5 rounded-xl border border-slate-300 bg-white text-[11px] font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {/* Validation feedback */}
                {staticQrisInput.trim() ? (
                  qrisValidation.valid ? (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] bg-white border border-emerald-200 rounded-xl p-2.5">
                      <div>
                        <span className="text-slate-400 block text-[10px] font-bold uppercase">
                          Merchant
                        </span>
                        <span className="font-bold text-slate-800 truncate block">
                          {qrisValidation.merchantName || '-'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] font-bold uppercase">
                          Kota / NMID
                        </span>
                        <span className="font-mono font-semibold text-slate-700 truncate block">
                          {qrisValidation.merchantCity || '-'}
                          {qrisValidation.nmid ? ` · ${qrisValidation.nmid.slice(0, 12)}` : ''}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] font-bold uppercase">
                          Mode POI
                        </span>
                        <span className="font-bold text-emerald-700">
                          {totalBill > 0 ? '11 → 12 Dinamis' : '11 Statis (Rp 0)'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] font-bold uppercase">
                          Nominal Tagihan
                        </span>
                        <span className="font-black text-blue-700 tabular-nums">
                          {formatRupiah(totalBill)}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start gap-2 text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-2.5">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{qrisValidation.reason}</span>
                    </div>
                  )
                ) : (
                  <p className="text-[11px] text-slate-500">
                    Scan gambar QRIS statis merchant Anda menggunakan aplikasi scanner teks, lalu
                    tempel string EMVCo-nya di atas. Nominal tagihan{' '}
                    <b className="text-slate-700 tabular-nums">{formatRupiah(totalBill)}</b>{' '}
                    otomatis disematkan ke Tag 54 dengan perhitungan ulang CRC16.
                  </p>
                )}

                {/* Generated Dynamic EMVCo Payload + Actions */}
                {resolvedQris?.payload && (
                  <div className="space-y-1.5">
                    <span className="text-[10px] font-bold uppercase text-slate-500 block">
                      Hasil Payload Dinamis ({resolvedQris.mode === 'converted-real' ? 'EMVCo Asli' : 'Format Fallback'})
                    </span>
                    <div className="flex items-stretch gap-2">
                      <input
                        type="text"
                        readOnly
                        value={resolvedQris.payload}
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[10px] font-mono text-slate-700"
                      />
                      <button
                        type="button"
                        onClick={handleCopyPayload}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
                      >
                        {copiedPayload ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedPayload ? 'Disalin' : 'Salin Payload'}
                      </button>
                      {onUpdateConfig && isDirtyDefault && (
                        <button
                          type="button"
                          onClick={handleSaveDefaultQris}
                          className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
                        >
                          <Save className="w-3.5 h-3.5" /> Simpan Default
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Dynamic QRIS + Official Payment Methods */}
          <div className="border-t border-slate-100 pt-4 relative z-10 grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
            <div className="sm:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-slate-50 p-4 rounded-2xl border border-slate-100 h-full">
              <div>
                <p className="font-bold text-slate-800 mb-1">Bank Transfer</p>
                {config.payment.bankName ? (
                  <p className="text-slate-600">
                    <b className="text-blue-700">{config.payment.bankName}</b>
                    <br />
                    Rek: {config.payment.bankAcc}
                    <br />
                    A/N: {config.payment.bankAn}
                  </p>
                ) : (
                  <p className="text-slate-500">Silahkan Hubungi Admin</p>
                )}
              </div>
              <div>
                <p className="font-bold text-slate-800 mb-1">Dompet Digital</p>
                {config.payment.walletName ? (
                  <p className="text-slate-600">
                    <b className="text-emerald-700">{config.payment.walletName}</b>
                    <br />
                    No: {config.payment.walletNum}
                  </p>
                ) : (
                  <p className="text-slate-500">Silahkan Hubungi Admin</p>
                )}
              </div>
            </div>

            <div className="sm:col-span-5 bg-slate-50 p-3.5 rounded-2xl border border-slate-200 flex items-center gap-3">
              <canvas
                ref={qrisCanvasRef}
                className="w-24 h-24 rounded-xl border border-slate-200 bg-white p-1 shrink-0"
              />
              <div className="min-w-0">
                <p className="text-[11px] font-black text-slate-800 flex items-center gap-1">
                  <QrCode className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  {resolvedQris?.mode === 'converted-real' ? 'QRIS ASLI DINAMIS' : 'QRIS DINAMIS'}
                </p>
                <p className="text-xs font-black text-blue-700 tabular-nums mt-0.5">
                  {totalBill > 0 ? formatRupiah(totalBill) : 'LUNAS'}
                </p>
                {resolvedQris && (
                  <p className="text-[10px] font-semibold text-slate-700 truncate mt-0.5">
                    {resolvedQris.merchantName}
                    {resolvedQris.merchantCity ? ` · ${resolvedQris.merchantCity}` : ''}
                  </p>
                )}
                <p className="text-[10px] text-slate-500 mt-0.5 leading-snug">
                  {resolvedQris?.mode === 'converted-real'
                    ? 'Terkonversi dari QRIS statis resmi (nominal otomatis).'
                    : 'Gunakan konverter di atas untuk QRIS statis asli.'}
                </p>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-3 text-center text-[10px] font-bold text-slate-400 uppercase tracking-widest relative z-10">
            Terima kasih telah berlangganan layanan internet kami.
          </div>
        </div>
      </div>
    </div>
  );
};
