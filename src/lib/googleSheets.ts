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

export interface SheetSyncPayload {
  clients: ClientRecord[];
  tickets: TicketRecord[];
  expenses: ExpenseRecord[];
  odps: OdpNode[];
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
): Promise<SheetSyncPayload> {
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

  const clients: ClientRecord[] = clientRows
    .filter((r) => String(r[cId] ?? '').trim() && String(r[cName] ?? '').trim())
    .map((r) => {
      const months: Record<string, PaymentStatus> = {};
      LIST_BULAN.forEach((m, idx) => {
        const mCol = findHeaderCol(cHead, [m], 14 + idx);
        const rawVal = String(r[mCol] ?? '').trim().toLowerCase();
        months[m] = rawVal === 'lunas' ? 'Lunas' : 'Belum Lunas';
      });
      const tipeRaw = String(r[cTipe] ?? '').trim();
      const tipeAkun: AccountType =
        tipeRaw === 'PPPoE' || tipeRaw === 'Hotspot' ? tipeRaw : 'Static';
      return {
        id: String(r[cId] ?? '').trim(),
        name: String(r[cName] ?? '').trim(),
        ip: String(r[cIp] ?? '-').trim(),
        tipeAkun,
        wa: normalizeWaFromSheet(r[cWa]),
        tglPasang: formatSheetDateValue(r[cTgl]),
        package: String(r[cPkg] ?? 'Home Lite 10 Mbps').trim(),
        price: Math.max(0, Math.round(parseFlexibleNumber(r[cPrice]))),
        period: String(r[cPeriod] ?? new Date().getFullYear()).trim(),
        usedGb: Math.max(0, parseFlexibleNumber(r[cUsed])),
        maxUpload: String(r[cUp] ?? '10M').trim(),
        maxDownload: String(r[cDown] ?? '20M').trim(),
        isOnline: String(r[cOnline] ?? 'ONLINE').trim().toUpperCase() !== 'OFFLINE',
        isIsolated: String(r[cIsolir] ?? '').trim().toUpperCase() === 'YA',
        months,
      };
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

  const tickets: TicketRecord[] = ticketRows
    .filter((r) => String(r[tId] ?? '').trim() && String(r[tCname] ?? '').trim())
    .map((r) => {
      const stRaw = String(r[tStatus] ?? '').trim();
      const status: TicketStatus =
        stRaw === 'Dikerjakan' || stRaw === 'Selesai' ? stRaw : 'Menunggu';
      return {
        ticketId: String(r[tId] ?? '').trim(),
        clientId: String(r[tCid] ?? '-').trim(),
        clientName: String(r[tCname] ?? '').trim(),
        jenisKeluhan: String(r[tJenis] ?? 'Lainnya').trim(),
        tglLapor: formatSheetDateValue(r[tTgl]),
        status,
        keterangan: String(r[tKet] ?? '').trim(),
        solusi: String(r[tSol] ?? '').trim(),
      };
    });

  const eHead = expenseSheet[0];
  const expenseRows = expenseSheet.slice(1);
  const eId = findHeaderCol(eHead, ['id'], 0);
  const eDate = findHeaderCol(eHead, ['tanggal', 'date'], 1);
  const eDesc = findHeaderCol(eHead, ['deskripsi', 'desc', 'keterangan'], 2);
  const eAmt = findHeaderCol(eHead, ['nominal', 'jumlah', 'harga', 'amount'], 3);

  const expenses: ExpenseRecord[] = expenseRows
    .filter((r) => String(r[eId] ?? '').trim() && String(r[eDesc] ?? '').trim())
    .map((r) => ({
      id: String(r[eId] ?? '').trim(),
      date: formatSheetDateValue(r[eDate]),
      desc: String(r[eDesc] ?? '').trim(),
      amount: Math.max(0, Math.round(parseFlexibleNumber(r[eAmt]))),
    }));

  const oHead = odpSheet[0];
  const odpRows = odpSheet.slice(1);
  const oId = findHeaderCol(oHead, ['id odp', 'id'], 0);
  const oName = findHeaderCol(oHead, ['nama odp', 'nama'], 1);
  const oLat = findHeaderCol(oHead, ['latitude', 'lat'], 2);
  const oLng = findHeaderCol(oHead, ['longitude', 'lng'], 3);
  const oTot = findHeaderCol(oHead, ['total port', 'totalport'], 4);
  const oUsed = findHeaderCol(oHead, ['port terpakai', 'usedport'], 5);

  const odps: OdpNode[] = odpRows
    .filter((r) => String(r[oId] ?? '').trim() && String(r[oName] ?? '').trim())
    .map((r) => ({
      id: String(r[oId] ?? '').trim(),
      name: String(r[oName] ?? '').trim(),
      lat: parseFlexibleNumber(r[oLat]) || -7.9494694,
      lng: parseFlexibleNumber(r[oLng]) || 112.6588612,
      totalPort: Math.max(0, Math.round(parseFlexibleNumber(r[oTot]))) || 8,
      usedPort: Math.max(0, Math.round(parseFlexibleNumber(r[oUsed]))),
    }));

  return { clients, tickets, expenses, odps };
}
