import {
  AccountType,
  ClientRecord,
  ExpenseRecord,
  LIST_BULAN,
  OdpNode,
  PaymentStatus,
  TicketRecord,
  TicketStatus,
} from '../types/billing';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export const SYNC_SHEET_TABS = ['Pelanggan', 'Tiket', 'Pengeluaran', 'ODP'] as const;
export type SyncSheetTab = (typeof SYNC_SHEET_TABS)[number];

export interface SheetSyncFailure {
  tab: SyncSheetTab;
  row: number;
  id: string;
  reason?: string;
}

export interface SheetSanitizedId {
  tab: SyncSheetTab;
  row: number;
  originalId: string;
  cleanedId: string;
}

export interface SheetSyncPayload {
  clients: ClientRecord[];
  tickets: TicketRecord[];
  expenses: ExpenseRecord[];
  odps: OdpNode[];
}

export interface SheetPullResult extends SheetSyncPayload {
  rowNumbers: {
    clients: Record<string, number>;
    tickets: Record<string, number>;
    expenses: Record<string, number>;
    odps: Record<string, number>;
  };
  sanitizedIds: SheetSanitizedId[];
  skippedInvalidRows: SheetSyncFailure[];
}

export function sanitizeSheetId(raw: unknown): {
  id: string;
  original: string;
  wasCleaned: boolean;
} {
  const original = String(raw ?? '').trim();
  if (!original) {
    return { id: '', original: '', wasCleaned: false };
  }
  const cleaned = original
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 128);
  return {
    id: cleaned,
    original,
    wasCleaned: cleaned !== original,
  };
}

function makeUniqueSheetId(
  baseId: string,
  rowNumber: number,
  usedIds: Set<string>
): string {
  if (!usedIds.has(baseId)) {
    usedIds.add(baseId);
    return baseId;
  }
  const suffix = `-r${rowNumber}`;
  let candidate = `${baseId.slice(0, Math.max(1, 128 - suffix.length))}${suffix}`;
  let counter = 2;
  while (usedIds.has(candidate)) {
    const nextSuffix = `-r${rowNumber}-${counter}`;
    candidate = `${baseId.slice(0, Math.max(1, 128 - nextSuffix.length))}${nextSuffix}`;
    counter++;
  }
  usedIds.add(candidate);
  return candidate;
}

export interface LinkedSpreadsheetInfo {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  existingTabs: string[];
}

export class SheetsApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'SheetsApiError';
    this.status = status;
  }
}

export function extractSpreadsheetId(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch) return urlMatch[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) return trimmed;
  return null;
}

export function parseFlexibleNumber(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (raw === null || raw === undefined) return 0;
  let s = String(raw).trim();
  if (!s) return 0;

  s = s.replace(/[^\d.,-]/g, '');
  if (!s) return 0;

  const hasDot = s.includes('.');
  const hasComma = s.includes(',');

  if (hasDot && hasComma) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (hasDot) {
    const dotParts = s.split('.');
    if (dotParts.length > 2 || (dotParts.length === 2 && dotParts[1].length === 3)) {
      s = s.replace(/\./g, '');
    }
  } else if (hasComma) {
    const commaParts = s.split(',');
    if (commaParts.length > 2 || (commaParts.length === 2 && commaParts[1].length === 3)) {
      s = s.replace(/,/g, '');
    } else {
      s = s.replace(',', '.');
    }
  }

  const parsed = Number(s);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatSheetDateValue(raw: unknown): string {
  if (typeof raw === 'number' && raw > 20000 && raw < 80000) {
    const utcMs = Date.UTC(1899, 11, 30) + Math.round(raw) * 86_400_000;
    return new Date(utcMs).toISOString().slice(0, 10);
  }
  return String(raw ?? '').trim();
}

function normalizeWaFromSheet(raw: unknown): string {
  const cleaned = String(raw ?? '').trim().replace(/^'+/, '');
  if (!cleaned) return '';
  const digitsOnly = cleaned.replace(/[\s-]/g, '');
  if (/^8\d{7,13}$/.test(digitsOnly)) {
    return `0${digitsOnly}`;
  }
  return cleaned;
}

function findHeaderCol(
  headers: (string | number)[] | undefined,
  candidates: string[],
  fallbackIdx: number
): number {
  if (!headers || headers.length === 0) return fallbackIdx;
  const normalized = headers.map((h) => String(h ?? '').trim().toLowerCase());
  for (const cand of candidates) {
    const idx = normalized.indexOf(cand.toLowerCase());
    if (idx >= 0) return idx;
  }
  return fallbackIdx;
}

async function sheetsFetch<T>(
  path: string,
  token: string,
  init?: RequestInit
): Promise<T> {
  const resp = await fetch(`${SHEETS_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });

  if (!resp.ok) {
    let message = `Permintaan Google Sheets gagal (${resp.status}).`;
    try {
      const json = await resp.json();
      if (json?.error?.message) {
        message = json.error.message;
      }
    } catch {
      // ignore non-json error body
    }
    if (resp.status === 401) {
      throw new SheetsApiError(
        'Sesi akses Google Sheets berakhir. Silakan sambungkan kembali.',
        401
      );
    }
    if (resp.status === 403) {
      throw new SheetsApiError(
        'Tidak memiliki izin untuk mengakses spreadsheet ini. Pastikan Anda memilih akun pemilik atau editor.',
        403
      );
    }
    if (resp.status === 404) {
      throw new SheetsApiError(
        'Spreadsheet tidak ditemukan. Periksa kembali link atau ID spreadsheet.',
        404
      );
    }
    throw new SheetsApiError(message, resp.status);
  }

  return (await resp.json()) as T;
}

function buildClientRows(clients: ClientRecord[]): (string | number)[][] {
  const header: string[] = [
    'ID',
    'Nama',
    'Akun / IP',
    'Tipe Akun',
    'WhatsApp',
    'Tgl Pasang',
    'Paket',
    'Harga',
    'Periode',
    'Trafik (GB)',
    'Max Upload',
    'Max Download',
    'Status Online',
    'Isolir',
    ...LIST_BULAN,
  ];
  const rows = clients.map((c) => {
    const rawWa = String(c.wa || '').trim().replace(/^'+/, '');
    const sheetWa =
      rawWa && (rawWa.startsWith('0') || rawWa.startsWith('+')) ? `'${rawWa}` : rawWa;
    return [
      c.id,
      c.name,
      c.ip,
      c.tipeAkun,
      sheetWa,
      c.tglPasang ? c.tglPasang.trim() : '',
      c.package,
      Number(c.price) || 0,
      c.period || String(new Date().getFullYear()),
      Number(c.usedGb) || 0,
      c.maxUpload || '10M',
      c.maxDownload || '20M',
      c.isOnline ? 'ONLINE' : 'OFFLINE',
      c.isIsolated ? 'YA' : 'TIDAK',
      ...LIST_BULAN.map((m) => (c.months?.[m] === 'Lunas' ? 'Lunas' : 'Belum Lunas')),
    ];
  });
  return [header, ...rows];
}

function buildTicketRows(tickets: TicketRecord[]): (string | number)[][] {
  const header = [
    'ID Tiket',
    'ID Pelanggan',
    'Nama Pelanggan',
    'Jenis Keluhan',
    'Tanggal Lapor',
    'Status',
    'Keterangan',
    'Solusi',
  ];
  const rows = tickets.map((t) => [
    t.ticketId,
    t.clientId,
    t.clientName,
    t.jenisKeluhan,
    t.tglLapor,
    t.status,
    t.keterangan || '',
    t.solusi || '',
  ]);
  return [header, ...rows];
}

function buildExpenseRows(expenses: ExpenseRecord[]): (string | number)[][] {
  const header = ['ID', 'Tanggal', 'Deskripsi', 'Nominal'];
  const rows = expenses.map((e) => [e.id, e.date, e.desc, Number(e.amount) || 0]);
  return [header, ...rows];
}

function buildOdpRows(odps: OdpNode[]): (string | number)[][] {
  const header = ['ID ODP', 'Nama ODP', 'Latitude', 'Longitude', 'Total Port', 'Port Terpakai'];
  const rows = odps.map((o) => [
    o.id,
    o.name,
    Number(o.lat) || 0,
    Number(o.lng) || 0,
    Number(o.totalPort) || 0,
    Number(o.usedPort) || 0,
  ]);
  return [header, ...rows];
}

export async function createBillingSpreadsheet(
  token: string,
  appName: string
): Promise<LinkedSpreadsheetInfo> {
  const title = `${appName || 'GUNZ BILLING'} — Data Sinkronisasi`;
  const created = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>('', token, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: SYNC_SHEET_TABS.map((tabTitle, idx) => ({
        properties: {
          sheetId: idx + 1,
          title: tabTitle,
          gridProperties: {
            frozenRowCount: 1,
          },
        },
      })),
    }),
  });

  const styleRequests = (created.sheets || []).map((s) => ({
    repeatCell: {
      range: {
        sheetId: s.properties?.sheetId,
        startRowIndex: 0,
        endRowIndex: 1,
      },
      cell: {
        userEnteredFormat: {
          backgroundColor: { red: 0.06, green: 0.09, blue: 0.16 },
          textFormat: {
            foregroundColor: { red: 1, green: 1, blue: 1 },
            bold: true,
          },
        },
      },
      fields: 'userEnteredFormat(backgroundColor,textFormat)',
    },
  }));

  if (styleRequests.length > 0) {
    await sheetsFetch(`/${encodeURIComponent(created.spreadsheetId)}:batchUpdate`, token, {
      method: 'POST',
      body: JSON.stringify({ requests: styleRequests }),
    }).catch(() => {
      // Styling is optional — do not fail creation if styling fails
    });
  }

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
    title: created.properties?.title || title,
    existingTabs: [...SYNC_SHEET_TABS],
  };
}

export async function verifyAndEnsureTabs(
  token: string,
  spreadsheetId: string
): Promise<LinkedSpreadsheetInfo> {
  const encodedId = encodeURIComponent(spreadsheetId);
  const meta = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  }>(`/${encodedId}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties.title`, token);

  const existingTabs = (meta.sheets || [])
    .map((s) => s.properties?.title || '')
    .filter(Boolean);

  const missingTabs = SYNC_SHEET_TABS.filter((tab) => !existingTabs.includes(tab));

  if (missingTabs.length > 0) {
    await sheetsFetch(`/${encodedId}:batchUpdate`, token, {
      method: 'POST',
      body: JSON.stringify({
        requests: missingTabs.map((tabTitle) => ({
          addSheet: {
            properties: {
              title: tabTitle,
              gridProperties: { frozenRowCount: 1 },
            },
          },
        })),
      }),
    });
  }

  return {
    spreadsheetId: meta.spreadsheetId,
    spreadsheetUrl:
      meta.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${meta.spreadsheetId}/edit`,
    title: meta.properties?.title || 'Google Spreadsheet',
    existingTabs: [...new Set([...existingTabs, ...missingTabs])],
  };
}

export async function pushAllDataToSheet(
  token: string,
  spreadsheetId: string,
  data: SheetSyncPayload
): Promise<{ syncedAt: string; updatedCells: number }> {
  const encodedId = encodeURIComponent(spreadsheetId);
  await verifyAndEnsureTabs(token, spreadsheetId);

  await sheetsFetch(`/${encodedId}/values:batchClear`, token, {
    method: 'POST',
    body: JSON.stringify({
      ranges: ['Pelanggan!A1:Z1000', 'Tiket!A1:H1000', 'Pengeluaran!A1:D1000', 'ODP!A1:F500'],
    }),
  });

  const resp = await sheetsFetch<{ totalUpdatedCells?: number }>(
    `/${encodedId}/values:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          { range: 'Pelanggan!A1', values: buildClientRows(data.clients) },
          { range: 'Tiket!A1', values: buildTicketRows(data.tickets) },
          { range: 'Pengeluaran!A1', values: buildExpenseRows(data.expenses) },
          { range: 'ODP!A1', values: buildOdpRows(data.odps) },
        ],
      }),
    }
  );

  return {
    syncedAt: new Date().toLocaleTimeString('id-ID'),
    updatedCells: resp.totalUpdatedCells || 0,
  };
}

export async function pullAllDataFromSheet(
  token: string,
  spreadsheetId: string
): Promise<SheetPullResult> {
  const encodedId = encodeURIComponent(spreadsheetId);
  const ranges = [
    'Pelanggan!A1:Z500',
    'Tiket!A1:H500',
    'Pengeluaran!A1:D500',
    'ODP!A1:F200',
  ]
    .map((r) => `ranges=${encodeURIComponent(r)}`)
    .join('&');

  const resp = await sheetsFetch<{
    valueRanges?: Array<{ range?: string; values?: (string | number)[][] }>;
  }>(`/${encodedId}/values:batchGet?${ranges}&valueRenderOption=UNFORMATTED_VALUE`, token);

  const vr = resp.valueRanges || [];
  const clientSheet = vr[0]?.values || [];
  const ticketSheet = vr[1]?.values || [];
  const expenseSheet = vr[2]?.values || [];
  const odpSheet = vr[3]?.values || [];

  const sanitizedIds: SheetSanitizedId[] = [];
  const skippedInvalidRows: SheetSyncFailure[] = [];
  const rowNumbers: SheetPullResult['rowNumbers'] = {
    clients: {},
    tickets: {},
    expenses: {},
    odps: {},
  };

  const cHead = clientSheet[0];
  const clientRows = clientSheet.slice(1);
  const cId = findHeaderCol(cHead, ['id'], 0);
  const cName = findHeaderCol(cHead, ['nama', 'name'], 1);
  const cIp = findHeaderCol(cHead, ['akun / ip', 'akun/ip', 'ip', 'akun'], 2);
  const cTipe = findHeaderCol(cHead, ['tipe akun', 'tipe'], 3);
  const cWa = findHeaderCol(cHead, ['whatsapp', 'wa', 'no wa', 'no. wa', 'whatsapp / wa'], 4);
  const cTgl = findHeaderCol(cHead, ['tgl pasang', 'tanggal pasang'], 5);
  const cPkg = findHeaderCol(cHead, ['paket', 'package'], 6);
  const cPrice = findHeaderCol(cHead, ['harga', 'price', 'tarif', 'biaya'], 7);
  const cPeriod = findHeaderCol(cHead, ['periode', 'tahun'], 8);
  const cUsed = findHeaderCol(cHead, ['trafik (gb)', 'trafik', 'usedgb'], 9);
  const cUp = findHeaderCol(cHead, ['max upload', 'upload'], 10);
  const cDown = findHeaderCol(cHead, ['max download', 'download'], 11);
  const cOnline = findHeaderCol(cHead, ['status online', 'status'], 12);
  const cIsolir = findHeaderCol(cHead, ['isolir'], 13);

  const usedClientIds = new Set<string>();
  const clients: ClientRecord[] = [];
  clientRows.forEach((r, idx) => {
    const sheetRow = idx + 2;
    const rawIdVal = String(r[cId] ?? '').trim();
    const rawNameVal = String(r[cName] ?? '').trim();
    if (!rawIdVal && !rawNameVal) return;
    if (!rawIdVal || !rawNameVal) {
      skippedInvalidRows.push({
        tab: 'Pelanggan',
        row: sheetRow,
        id: rawIdVal || '(kosong)',
        reason: !rawIdVal ? 'Kolom ID kosong' : 'Kolom Nama kosong',
      });
      return;
    }
    const san = sanitizeSheetId(rawIdVal);
    if (!san.id) {
      skippedInvalidRows.push({
        tab: 'Pelanggan',
        row: sheetRow,
        id: rawIdVal,
        reason: 'ID hanya berisi simbol tanpa huruf/angka',
      });
      return;
    }
    const finalId = makeUniqueSheetId(san.id, sheetRow, usedClientIds);
    if (san.wasCleaned || finalId !== san.original) {
      sanitizedIds.push({
        tab: 'Pelanggan',
        row: sheetRow,
        originalId: san.original,
        cleanedId: finalId,
      });
    }
    rowNumbers.clients[finalId] = sheetRow;

    const months: Record<string, PaymentStatus> = {};
    LIST_BULAN.forEach((m, mIdx) => {
      const mCol = findHeaderCol(cHead, [m], 14 + mIdx);
      const rawVal = String(r[mCol] ?? '').trim().toLowerCase();
      months[m] = rawVal === 'lunas' ? 'Lunas' : 'Belum Lunas';
    });
    const tipeRaw = String(r[cTipe] ?? '').trim();
    const tipeAkun: AccountType =
      tipeRaw === 'PPPoE' || tipeRaw === 'Hotspot' ? tipeRaw : 'Static';
    clients.push({
      id: finalId,
      name: rawNameVal.slice(0, 120),
      ip: (String(r[cIp] ?? '').trim() || '-').slice(0, 100),
      tipeAkun,
      wa: normalizeWaFromSheet(r[cWa]).slice(0, 32),
      tglPasang: formatSheetDateValue(r[cTgl]).slice(0, 32),
      package: (String(r[cPkg] ?? '').trim() || 'Home Lite 10 Mbps').slice(0, 120),
      price: Math.max(0, Math.round(parseFlexibleNumber(r[cPrice]))),
      period: (String(r[cPeriod] ?? '').trim() || String(new Date().getFullYear())).slice(0, 16),
      usedGb: Math.max(0, parseFlexibleNumber(r[cUsed])),
      maxUpload: (String(r[cUp] ?? '').trim() || '10M').slice(0, 32),
      maxDownload: (String(r[cDown] ?? '').trim() || '20M').slice(0, 32),
      isOnline: String(r[cOnline] ?? 'ONLINE').trim().toUpperCase() !== 'OFFLINE',
      isIsolated: String(r[cIsolir] ?? '').trim().toUpperCase() === 'YA',
      months,
    });
  });

  const tHead = ticketSheet[0];
  const ticketRows = ticketSheet.slice(1);
  const tId = findHeaderCol(tHead, ['id tiket', 'ticketid'], 0);
  const tCid = findHeaderCol(tHead, ['id pelanggan', 'clientid'], 1);
  const tCname = findHeaderCol(tHead, ['nama pelanggan', 'clientname'], 2);
  const tJenis = findHeaderCol(tHead, ['jenis keluhan', 'keluhan'], 3);
  const tTgl = findHeaderCol(tHead, ['tanggal lapor', 'tgllapor'], 4);
  const tStatus = findHeaderCol(tHead, ['status'], 5);
  const tKet = findHeaderCol(tHead, ['keterangan'], 6);
  const tSol = findHeaderCol(tHead, ['solusi'], 7);

  const usedTicketIds = new Set<string>();
  const tickets: TicketRecord[] = [];
  ticketRows.forEach((r, idx) => {
    const sheetRow = idx + 2;
    const rawIdVal = String(r[tId] ?? '').trim();
    const rawNameVal = String(r[tCname] ?? '').trim();
    if (!rawIdVal && !rawNameVal) return;
    if (!rawIdVal || !rawNameVal) {
      skippedInvalidRows.push({
        tab: 'Tiket',
        row: sheetRow,
        id: rawIdVal || '(kosong)',
        reason: !rawIdVal ? 'Kolom ID Tiket kosong' : 'Kolom Nama Pelanggan kosong',
      });
      return;
    }
    const san = sanitizeSheetId(rawIdVal);
    if (!san.id) {
      skippedInvalidRows.push({
        tab: 'Tiket',
        row: sheetRow,
        id: rawIdVal,
        reason: 'ID Tiket hanya berisi simbol tanpa huruf/angka',
      });
      return;
    }
    const finalId = makeUniqueSheetId(san.id, sheetRow, usedTicketIds);
    if (san.wasCleaned || finalId !== san.original) {
      sanitizedIds.push({
        tab: 'Tiket',
        row: sheetRow,
        originalId: san.original,
        cleanedId: finalId,
      });
    }
    rowNumbers.tickets[finalId] = sheetRow;

    const stRaw = String(r[tStatus] ?? '').trim();
    const status: TicketStatus =
      stRaw === 'Dikerjakan' || stRaw === 'Selesai' ? stRaw : 'Menunggu';
    tickets.push({
      ticketId: finalId,
      clientId: (String(r[tCid] ?? '').trim() || '-').slice(0, 128),
      clientName: rawNameVal.slice(0, 120),
      jenisKeluhan: (String(r[tJenis] ?? '').trim() || 'Lainnya').slice(0, 100),
      tglLapor: formatSheetDateValue(r[tTgl]).slice(0, 64),
      status,
      keterangan: String(r[tKet] ?? '').trim().slice(0, 1000),
      solusi: String(r[tSol] ?? '').trim().slice(0, 1000),
    });
  });

  const eHead = expenseSheet[0];
  const expenseRows = expenseSheet.slice(1);
  const eId = findHeaderCol(eHead, ['id'], 0);
  const eDate = findHeaderCol(eHead, ['tanggal', 'date'], 1);
  const eDesc = findHeaderCol(eHead, ['deskripsi', 'desc', 'keterangan'], 2);
  const eAmt = findHeaderCol(eHead, ['nominal', 'jumlah', 'harga', 'amount'], 3);

  const usedExpenseIds = new Set<string>();
  const expenses: ExpenseRecord[] = [];
  expenseRows.forEach((r, idx) => {
    const sheetRow = idx + 2;
    const rawIdVal = String(r[eId] ?? '').trim();
    const rawDescVal = String(r[eDesc] ?? '').trim();
    if (!rawIdVal && !rawDescVal) return;
    if (!rawIdVal || !rawDescVal) {
      skippedInvalidRows.push({
        tab: 'Pengeluaran',
        row: sheetRow,
        id: rawIdVal || '(kosong)',
        reason: !rawIdVal ? 'Kolom ID kosong' : 'Kolom Deskripsi kosong',
      });
      return;
    }
    const san = sanitizeSheetId(rawIdVal);
    if (!san.id) {
      skippedInvalidRows.push({
        tab: 'Pengeluaran',
        row: sheetRow,
        id: rawIdVal,
        reason: 'ID hanya berisi simbol tanpa huruf/angka',
      });
      return;
    }
    const finalId = makeUniqueSheetId(san.id, sheetRow, usedExpenseIds);
    if (san.wasCleaned || finalId !== san.original) {
      sanitizedIds.push({
        tab: 'Pengeluaran',
        row: sheetRow,
        originalId: san.original,
        cleanedId: finalId,
      });
    }
    rowNumbers.expenses[finalId] = sheetRow;

    expenses.push({
      id: finalId,
      date: formatSheetDateValue(r[eDate]).slice(0, 32),
      desc: rawDescVal.slice(0, 200),
      amount: Math.max(0, Math.round(parseFlexibleNumber(r[eAmt]))),
    });
  });

  const oHead = odpSheet[0];
  const odpRows = odpSheet.slice(1);
  const oId = findHeaderCol(oHead, ['id odp', 'id'], 0);
  const oName = findHeaderCol(oHead, ['nama odp', 'nama'], 1);
  const oLat = findHeaderCol(oHead, ['latitude', 'lat'], 2);
  const oLng = findHeaderCol(oHead, ['longitude', 'lng'], 3);
  const oTot = findHeaderCol(oHead, ['total port', 'totalport'], 4);
  const oUsed = findHeaderCol(oHead, ['port terpakai', 'usedport'], 5);

  const usedOdpIds = new Set<string>();
  const odps: OdpNode[] = [];
  odpRows.forEach((r, idx) => {
    const sheetRow = idx + 2;
    const rawIdVal = String(r[oId] ?? '').trim();
    const rawNameVal = String(r[oName] ?? '').trim();
    if (!rawIdVal && !rawNameVal) return;
    if (!rawIdVal || !rawNameVal) {
      skippedInvalidRows.push({
        tab: 'ODP',
        row: sheetRow,
        id: rawIdVal || '(kosong)',
        reason: !rawIdVal ? 'Kolom ID ODP kosong' : 'Kolom Nama ODP kosong',
      });
      return;
    }
    const san = sanitizeSheetId(rawIdVal);
    if (!san.id) {
      skippedInvalidRows.push({
        tab: 'ODP',
        row: sheetRow,
        id: rawIdVal,
        reason: 'ID ODP hanya berisi simbol tanpa huruf/angka',
      });
      return;
    }
    const finalId = makeUniqueSheetId(san.id, sheetRow, usedOdpIds);
    if (san.wasCleaned || finalId !== san.original) {
      sanitizedIds.push({
        tab: 'ODP',
        row: sheetRow,
        originalId: san.original,
        cleanedId: finalId,
      });
    }
    rowNumbers.odps[finalId] = sheetRow;

    const rawPort = Math.round(parseFlexibleNumber(r[oTot]));
    const clampedPort = Math.min(256, Math.max(1, rawPort > 0 ? rawPort : 8));
    const parsedLat = parseFlexibleNumber(r[oLat]);
    const parsedLng = parseFlexibleNumber(r[oLng]);
    odps.push({
      id: finalId,
      name: rawNameVal.slice(0, 120),
      lat: Number.isFinite(parsedLat) && parsedLat !== 0 ? parsedLat : -7.9494694,
      lng: Number.isFinite(parsedLng) && parsedLng !== 0 ? parsedLng : 112.6588612,
      totalPort: clampedPort,
      usedPort: Math.max(0, Math.round(parseFlexibleNumber(r[oUsed]))),
    });
  });

  return {
    clients,
    tickets,
    expenses,
    odps,
    rowNumbers,
    sanitizedIds,
    skippedInvalidRows,
  };
}
