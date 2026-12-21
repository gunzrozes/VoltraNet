import { jsPDF } from 'jspdf';
import QRious from 'qrious';
import { AppConfig, ClientRecord } from '../types/billing';
import { formatRupiah, formatTanggalTampil, getUnpaidMonthsUntilNow } from './utils';

export interface TlvNode {
  tag: string;
  value: string;
}

export interface QrisValidationResult {
  valid: boolean;
  reason?: string;
  merchantName?: string;
  merchantCity?: string;
  nmid?: string;
  acquirerDomain?: string;
  isStatic?: boolean;
  isDynamic?: boolean;
  currency?: string;
  existingAmount?: string;
}

export interface ResolvedQrisResult {
  payload: string;
  mode: 'converted-real' | 'generated-fallback';
  merchantName: string;
  merchantCity: string;
  nmid?: string;
}

export function crc16Ccitt(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i++) {
    crc ^= input.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function tlv(tag: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${tag}${len}${value}`;
}

export function parseQrisTlv(raw: string): TlvNode[] | null {
  const clean = raw.replace(/\r?\n/g, '').trim();
  if (clean.length < 16) return null;
  const nodes: TlvNode[] = [];
  let idx = 0;
  while (idx < clean.length) {
    if (idx + 4 > clean.length) return null;
    const tag = clean.slice(idx, idx + 2);
    const lenStr = clean.slice(idx + 2, idx + 4);
    if (!/^\d{2}$/.test(lenStr)) return null;
    const len = parseInt(lenStr, 10);
    if (idx + 4 + len > clean.length) return null;
    const value = clean.slice(idx + 4, idx + 4 + len);
    nodes.push({ tag, value });
    idx += 4 + len;
  }
  return nodes;
}

export function serializeQrisTlv(nodes: TlvNode[]): string {
  return nodes.map((n) => tlv(n.tag, n.value)).join('');
}

/**
 * Validates a merchant EMVCo QRIS string (checks TLV structure, format indicator, and CRC16-CCITT).
 */
export function validateStaticQris(raw: string | undefined): QrisValidationResult {
  const clean = (raw || '').replace(/\r?\n/g, '').trim();
  if (!clean) {
    return { valid: false, reason: 'String QRIS belum diisi.' };
  }
  if (clean.length < 40 || !clean.startsWith('000201')) {
    return {
      valid: false,
      reason: 'Format QRIS tidak valid (harus diawali "000201" sesuai standar EMVCo).',
    };
  }

  const nodes = parseQrisTlv(clean);
  if (!nodes || nodes.length < 5) {
    return { valid: false, reason: 'Struktur TLV QRIS rusak atau tidak lengkap.' };
  }

  const crcNode = nodes.find((n) => n.tag === '63');
  if (!crcNode || crcNode.value.length !== 4) {
    return { valid: false, reason: 'Tag CRC16 (63) tidak ditemukan atau tidak valid.' };
  }

  const payloadWithoutCrc = clean.slice(0, clean.length - 4);
  const expectedCrc = crc16Ccitt(payloadWithoutCrc);
  if (expectedCrc.toUpperCase() !== crcNode.value.toUpperCase()) {
    return {
      valid: false,
      reason: `Checksum CRC16 tidak cocok (ditemukan ${crcNode.value}, seharusnya ${expectedCrc}). Pastikan seluruh teks QRIS disalin utuh.`,
    };
  }

  const poi = nodes.find((n) => n.tag === '01')?.value;
  const currency = nodes.find((n) => n.tag === '53')?.value;
  const merchantName = nodes.find((n) => n.tag === '59')?.value || '';
  const merchantCity = nodes.find((n) => n.tag === '60')?.value || '';
  const existingAmount = nodes.find((n) => n.tag === '54')?.value;

  let nmid: string | undefined;
  let acquirerDomain: string | undefined;
  for (const n of nodes) {
    const tagNum = parseInt(n.tag, 10);
    if (tagNum >= 26 && tagNum <= 51) {
      const subs = parseQrisTlv(n.value);
      if (subs) {
        const domain = subs.find((s) => s.tag === '00')?.value;
        const id = subs.find((s) => s.tag === '01')?.value || subs.find((s) => s.tag === '02')?.value;
        if (domain && !acquirerDomain) acquirerDomain = domain;
        if (id && !nmid) nmid = id;
      }
    }
  }

  if (currency && currency !== '360') {
    return {
      valid: false,
      reason: `Kode mata uang bukan Rupiah/IDR (${currency}).`,
    };
  }

  return {
    valid: true,
    merchantName,
    merchantCity,
    nmid,
    acquirerDomain,
    isStatic: poi === '11',
    isDynamic: poi === '12',
    currency: currency || '360',
    existingAmount,
  };
}

/**
 * Converts a valid Indonesian static QRIS string into a dynamic QRIS with exact IDR amount
 * and optional invoice reference, recalculating CRC16-CCITT.
 */
export function convertStaticQrisToDynamic(
  staticQris: string,
  amount: number,
  invoiceRef?: string
): string {
  const clean = staticQris.replace(/\r?\n/g, '').trim();
  const nodes = parseQrisTlv(clean);
  if (!nodes) {
    throw new Error('Struktur QRIS statis tidak valid.');
  }

  const amountInt = Math.max(0, Math.round(Number(amount) || 0));
  const cleanRef = (invoiceRef || '')
    .replace(/[^a-zA-Z0-9\-]/g, '')
    .slice(0, 20);

  // Strip old CRC (63), POI (01), and old amount (54) so we insert cleanly in canonical order
  const filtered = nodes.filter((n) => n.tag !== '63' && n.tag !== '01' && n.tag !== '54');

  // Re-insert POI (01): '12' for dynamic amount, '11' if zero/open
  const rebuilt: TlvNode[] = [];
  let insertedPoi = false;
  let insertedAmount = false;
  let hasTag62 = false;

  for (const node of filtered) {
    if (node.tag === '00') {
      rebuilt.push(node);
      rebuilt.push({ tag: '01', value: amountInt > 0 ? '12' : '11' });
      insertedPoi = true;
      continue;
    }

    if (!insertedPoi && parseInt(node.tag, 10) > 1) {
      rebuilt.push({ tag: '01', value: amountInt > 0 ? '12' : '11' });
      insertedPoi = true;
    }

    if (node.tag === '53') {
      rebuilt.push(node);
      if (amountInt > 0) {
        rebuilt.push({ tag: '54', value: String(amountInt) });
        insertedAmount = true;
      }
      continue;
    }

    if (node.tag === '62' && cleanRef) {
      hasTag62 = true;
      const subNodes = parseQrisTlv(node.value) || [];
      const nextSubs = subNodes.filter((s) => s.tag !== '01');
      nextSubs.unshift({ tag: '01', value: cleanRef });
      const encodedSub = serializeQrisTlv(nextSubs);
      if (encodedSub.length <= 99) {
        rebuilt.push({ tag: '62', value: encodedSub });
      } else {
        rebuilt.push(node);
      }
      continue;
    }

    rebuilt.push(node);
  }

  if (!insertedAmount && amountInt > 0) {
    const insertIdx = rebuilt.findIndex((n) => parseInt(n.tag, 10) >= 58);
    const amountNode: TlvNode = { tag: '54', value: String(amountInt) };
    if (insertIdx >= 0) rebuilt.splice(insertIdx, 0, amountNode);
    else rebuilt.push(amountNode);
  }

  if (!hasTag62 && cleanRef) {
    const refVal = tlv('01', cleanRef);
    rebuilt.push({ tag: '62', value: refVal });
  }

  const bodyWithoutCrc = `${serializeQrisTlv(rebuilt)}6304`;
  return `${bodyWithoutCrc}${crc16Ccitt(bodyWithoutCrc)}`;
}

/**
 * Resolves the best dynamic QRIS payload: uses real converted static QRIS if configured & valid,
 * otherwise falls back to structured EMVCo dynamic placeholder payload.
 */
export function resolveDynamicQris(params: {
  staticQris?: string;
  merchantName: string;
  merchantCity?: string;
  merchantAccount?: string;
  amount: number;
  invoiceId: string;
}): ResolvedQrisResult {
  const check = validateStaticQris(params.staticQris);
  if (check.valid && params.staticQris) {
    const payload = convertStaticQrisToDynamic(
      params.staticQris,
      params.amount,
      params.invoiceId
    );
    return {
      payload,
      mode: 'converted-real',
      merchantName: check.merchantName || params.merchantName || 'MERCHANT QRIS',
      merchantCity: check.merchantCity || params.merchantCity || 'INDONESIA',
      nmid: check.nmid,
    };
  }

  const fallback = buildDynamicQrisPayload({
    merchantName: params.merchantName,
    merchantCity: params.merchantCity,
    merchantAccount: params.merchantAccount,
    amount: params.amount,
    invoiceId: params.invoiceId,
  });
  return {
    payload: fallback,
    mode: 'generated-fallback',
    merchantName: (params.merchantName || 'GUNZ NETWORK').slice(0, 25).toUpperCase(),
    merchantCity: (params.merchantCity || 'INDONESIA').slice(0, 15).toUpperCase(),
  };
}

/**
 * Generates an EMVCo QRIS-structured dynamic payment payload encoding merchant name,
 * dynamic amount, and invoice reference.
 */
export function buildDynamicQrisPayload(params: {
  merchantName: string;
  merchantCity?: string;
  merchantAccount?: string;
  amount: number;
  invoiceId: string;
}): string {
  const cleanMerchant =
    (params.merchantName || 'GUNZ NETWORK')
      .replace(/[^a-zA-Z0-9 .\-]/g, '')
      .trim()
      .slice(0, 25) || 'GUNZ NETWORK';
  const cleanCity =
    (params.merchantCity || 'INDONESIA')
      .replace(/[^a-zA-Z0-9 .\-]/g, '')
      .trim()
      .slice(0, 15) || 'INDONESIA';
  const cleanAcct =
    (params.merchantAccount || '081234567890')
      .replace(/[^a-zA-Z0-9]/g, '')
      .slice(0, 19) || '081234567890';
  const cleanRef = params.invoiceId.replace(/[^a-zA-Z0-9\-]/g, '').slice(0, 20) || 'INV001';
  const amountNum = Math.max(0, Math.round(Number(params.amount) || 0));

  const merchantInfo =
    tlv('00', 'ID.CO.QRIS.WWW') +
    tlv('01', `93600914${cleanAcct.padStart(10, '0')}`) +
    tlv('02', cleanRef) +
    tlv('03', 'UMI');

  const parts = [
    tlv('00', '01'),
    tlv('01', amountNum > 0 ? '12' : '11'),
    tlv('26', merchantInfo),
    tlv('52', '4814'),
    tlv('53', '360'),
    ...(amountNum > 0 ? [tlv('54', String(amountNum))] : []),
    tlv('58', 'ID'),
    tlv('59', cleanMerchant.toUpperCase()),
    tlv('60', cleanCity.toUpperCase()),
    tlv('62', tlv('01', cleanRef)),
  ];

  const payloadWithoutCrc = `${parts.join('')}6304`;
  return `${payloadWithoutCrc}${crc16Ccitt(payloadWithoutCrc)}`;
}

export function renderQrDataUrl(value: string, size = 240): string {
  const canvas = document.createElement('canvas');
  new QRious({
    element: canvas,
    value,
    size,
    level: 'M',
    background: '#ffffff',
    foreground: '#0f172a',
  });
  return canvas.toDataURL('image/png');
}

export interface DownloadInvoicePdfOptions {
  client: ClientRecord;
  config: AppConfig;
  portalBaseUrl: string;
  selectedMonths?: string[];
  staticQrisOverride?: string;
}

export function downloadClientInvoicePdf({
  client,
  config,
  portalBaseUrl,
  selectedMonths,
  staticQrisOverride,
}: DownloadInvoicePdfOptions): string {
  const unpaidAll = getUnpaidMonthsUntilNow(client);
  const billMonths =
    selectedMonths && selectedMonths.length > 0 ? selectedMonths : unpaidAll;
  const totalBill = billMonths.length * (Number(client.price) || 0);
  const isLunas = totalBill === 0;

  const now = new Date();
  const invoiceNo = `INV-${client.id}-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const dateStr = now.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const resolvedQris = resolveDynamicQris({
    staticQris: staticQrisOverride !== undefined ? staticQrisOverride : config.payment.staticQris,
    merchantName: config.payment.bankAn || config.appName,
    merchantCity: config.payment.merchantCity,
    merchantAccount: config.payment.walletNum || config.payment.bankAcc,
    amount: totalBill,
    invoiceId: invoiceNo,
  });
  const qrisDataUrl = renderQrDataUrl(resolvedQris.payload, 260);
  const portalLink = `${portalBaseUrl}?portal=client&id=${encodeURIComponent(client.id)}`;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 15;
  const contentW = pageW - margin * 2;
  let y = 16;

  // Header
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(margin, y, contentW, 28, 3, 3, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text((config.appName || 'GUNZ BILLING').toUpperCase(), margin + 6, y + 11);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(148, 163, 184);
  doc.text('DOKUMEN TAGIHAN RESMI & RINGKASAN BANDWIDTH PELANGGAN', margin + 6, y + 17.5);
  doc.text(`Dicetak: ${dateStr} WIB`, margin + 6, y + 23);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(invoiceNo, pageW - margin - 6, y + 10.5, { align: 'right' });

  if (isLunas) {
    doc.setFillColor(16, 185, 129);
  } else {
    doc.setFillColor(225, 29, 72);
  }
  doc.roundedRect(pageW - margin - 40, y + 14.5, 34, 8, 2, 2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(8.5);
  doc.text(isLunas ? 'STATUS: LUNAS' : 'BELUM LUNAS', pageW - margin - 23, y + 19.8, {
    align: 'center',
  });

  y += 35;

  // Client Identity
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, contentW, 30, 3, 3, 'FD');

  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('DITAGIHKAN KEPADA', margin + 5, y + 6.5);
  doc.text('INFORMASI KONEKSI & PERIODE', margin + contentW / 2 + 4, y + 6.5);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.text(client.name, margin + 5, y + 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text(`ID Pelanggan: ${client.id}`, margin + 5, y + 19);
  doc.text(`WhatsApp: ${client.wa || '-'}`, margin + 5, y + 24.5);

  doc.text(`Akun (${client.tipeAkun}): ${client.ip}`, margin + contentW / 2 + 4, y + 13);
  doc.text(
    `Tgl Pasang: ${formatTanggalTampil(client.tglPasang)}  |  Periode: ${client.period}`,
    margin + contentW / 2 + 4,
    y + 19
  );
  doc.text(
    `Status Akses: ${client.isIsolated ? 'TERISOLIR' : client.isOnline ? 'AKTIF (ONLINE)' : 'OFFLINE'}`,
    margin + contentW / 2 + 4,
    y + 24.5
  );

  y += 36;

  // Service Speed Profile & Bandwidth Usage
  const usedGb = Number(client.usedGb) || 0;

  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, contentW, 24, 3, 3, 'FD');

  doc.setTextColor(37, 99, 235);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('PROFIL LAYANAN & PENGGUNAAN BANDWIDTH', margin + 5, y + 7);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9);
  doc.text(`Paket: ${client.package}`, margin + 5, y + 13.5);
  doc.text(
    `Profil Kecepatan: Upload ${client.maxUpload || '10M'} / Download ${client.maxDownload || '20M'}`,
    margin + 5,
    y + 19
  );

  doc.setFont('helvetica', 'bold');
  doc.text(
    `Total Trafik Terpakai: ${usedGb} GB`,
    pageW - margin - 5,
    y + 13.5,
    { align: 'right' }
  );
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Akun ${client.tipeAkun} · Tanpa batasan kuota`,
    pageW - margin - 5,
    y + 19,
    { align: 'right' }
  );

  y += 31;

  // Billing Table
  doc.setFillColor(30, 41, 59);
  doc.rect(margin, y, contentW, 8.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('DESKRIPSI LAYANAN & PERIODE TAGIHAN', margin + 4, y + 5.7);
  doc.text('NOMINAL', pageW - margin - 4, y + 5.7, { align: 'right' });

  y += 8.5;

  if (billMonths.length === 0) {
    doc.setDrawColor(226, 232, 240);
    doc.rect(margin, y, contentW, 13, 'D');
    doc.setTextColor(16, 185, 129);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(
      `${client.package} — Seluruh tagihan periode ${client.period} berstatus LUNAS`,
      margin + 4,
      y + 8
    );
    doc.text('Rp 0', pageW - margin - 4, y + 8, { align: 'right' });
    y += 13;
  } else {
    billMonths.forEach((bln, idx) => {
      if (y > 235) {
        doc.addPage();
        y = 20;
      }
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, contentW, 9.5, 'F');
      }
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y + 9.5, pageW - margin, y + 9.5);

      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text(`${client.package} — Periode ${bln} ${client.period}`, margin + 4, y + 6.2);

      doc.setTextColor(225, 29, 72);
      doc.text(formatRupiah(client.price), pageW - margin - 4, y + 6.2, {
        align: 'right',
      });
      y += 9.5;
    });
  }

  // Total Row
  doc.setFillColor(239, 246, 255);
  doc.setDrawColor(191, 219, 254);
  doc.rect(margin, y, contentW, 12, 'FD');
  doc.setTextColor(30, 64, 175);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('TOTAL TAGIHAN PEMBAYARAN', margin + 4, y + 7.8);
  doc.setFontSize(12.5);
  doc.text(formatRupiah(totalBill), pageW - margin - 4, y + 8, { align: 'right' });

  y += 19;

  if (y > 205) {
    doc.addPage();
    y = 20;
  }

  // Payment & Dynamic QRIS
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, contentW, 68, 3, 3, 'FD');

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(
    resolvedQris.mode === 'converted-real'
      ? 'METODE PEMBAYARAN & QRIS ASLI DINAMIS'
      : 'METODE PEMBAYARAN & QRIS DINAMIS',
    margin + 5,
    y + 8
  );

  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Transfer Bank:', margin + 5, y + 16);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(
    config.payment.bankName
      ? `${config.payment.bankName} — No. Rek: ${config.payment.bankAcc}`
      : 'Hubungi Admin',
    margin + 5,
    y + 21
  );
  doc.setFont('helvetica', 'normal');
  doc.text(
    config.payment.bankAn ? `Atas Nama: ${config.payment.bankAn}` : '',
    margin + 5,
    y + 26
  );

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('Dompet Digital / Admin Konfirmasi:', margin + 5, y + 34);
  doc.setTextColor(5, 150, 105);
  doc.text(
    config.payment.walletName
      ? `${config.payment.walletName} — ${config.payment.walletNum}`
      : 'Hubungi Admin',
    margin + 5,
    y + 39
  );

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.setFontSize(7.5);
  doc.text(
    `Merchant QRIS: ${resolvedQris.merchantName}${resolvedQris.merchantCity ? ` (${resolvedQris.merchantCity})` : ''}`,
    margin + 5,
    y + 47
  );
  if (resolvedQris.nmid) {
    doc.setFont('helvetica', 'normal');
    doc.text(`NMID: ${resolvedQris.nmid}`, margin + 5, y + 51.5);
  }

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.setFontSize(7.5);
  doc.text('Portal Mandiri Pelanggan:', margin + 5, y + 57);
  const splitLink = doc.splitTextToSize(portalLink, 108);
  doc.setTextColor(37, 99, 235);
  doc.text(splitLink, margin + 5, y + 61.5);

  const qrBoxX = pageW - margin - 52;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(148, 163, 184);
  doc.roundedRect(qrBoxX, y + 5, 46, 58, 3, 3, 'FD');

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text(
    resolvedQris.mode === 'converted-real' ? 'QRIS ASLI DINAMIS' : 'QRIS DINAMIS',
    qrBoxX + 23,
    y + 10,
    { align: 'center' }
  );
  doc.addImage(qrisDataUrl, 'PNG', qrBoxX + 6, y + 12, 34, 34);
  doc.setFontSize(7.5);
  doc.setTextColor(37, 99, 235);
  doc.text(totalBill > 0 ? formatRupiah(totalBill) : 'LUNAS (Rp 0)', qrBoxX + 23, y + 51, {
    align: 'center',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.2);
  doc.setTextColor(100, 116, 139);
  doc.text(
    resolvedQris.mode === 'converted-real' ? 'Nominal otomatis terkunci' : 'Format EMVCo dinamis',
    qrBoxX + 23,
    y + 56,
    { align: 'center' }
  );
  doc.text('Scan via e-Wallet / m-Banking', qrBoxX + 23, y + 60, { align: 'center' });

  // Footer
  doc.setTextColor(148, 163, 184);
  doc.setFontSize(8);
  doc.text(
    `Terima kasih telah menggunakan layanan internet ${config.appName}. Simpan dokumen PDF ini sebagai bukti sah.`,
    pageW / 2,
    284,
    { align: 'center' }
  );

  const fileName = `Invoice_${client.id}_${now.toISOString().split('T')[0]}.pdf`;
  doc.save(fileName);
  return fileName;
}
