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
  const rows = clients.map((c) => [
    c.id,
    c.name,
    c.ip,
    c.tipeAkun,
    c.wa || '',
    c.tglPasang || '',
    c.package,
    Number(c.price) || 0,
    c.period || String(new Date().getFullYear()),
    Number(c.usedGb) || 0,
    c.maxUpload || '10M',
    c.maxDownload || '20M',
    c.isOnline ? 'ONLINE' : 'OFFLINE',
    c.isIsolated ? 'YA' : 'TIDAK',
    ...LIST_BULAN.map((m) => (c.months?.[m] === 'Lunas' ? 'Lunas' : 'Belum Lunas')),
  ]);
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

  // Style header rows with crisp dark slate fill + white bold text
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

  // Clear existing data ranges so deleted records don't linger at the bottom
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
    'Pelanggan!A2:Z500',
    'Tiket!A2:H500',
    'Pengeluaran!A2:D500',
    'ODP!A2:F200',
  ]
    .map((r) => `ranges=${encodeURIComponent(r)}`)
    .join('&');

  const resp = await sheetsFetch<{
    valueRanges?: Array<{ range?: string; values?: string[][] }>;
  }>(`/${encodedId}/values:batchGet?${ranges}`, token);

  const vr = resp.valueRanges || [];
  const clientRows = vr[0]?.values || [];
  const ticketRows = vr[1]?.values || [];
  const expenseRows = vr[2]?.values || [];
  const odpRows = vr[3]?.values || [];

  const clients: ClientRecord[] = clientRows
    .filter((r) => (r[0] || '').trim() && (r[1] || '').trim())
    .map((r) => {
      const months: Record<string, PaymentStatus> = {};
      LIST_BULAN.forEach((m, idx) => {
        const rawVal = (r[14 + idx] || '').trim().toLowerCase();
        months[m] = rawVal === 'lunas' ? 'Lunas' : 'Belum Lunas';
      });
      const tipeRaw = (r[3] || '').trim();
      const tipeAkun: AccountType =
        tipeRaw === 'PPPoE' || tipeRaw === 'Hotspot' ? tipeRaw : 'Static';
      return {
        id: String(r[0]).trim(),
        name: String(r[1]).trim(),
        ip: String(r[2] || '-').trim(),
        tipeAkun,
        wa: String(r[4] || '').trim(),
        tglPasang: String(r[5] || '').trim(),
        package: String(r[6] || 'Home Lite 10 Mbps').trim(),
        price: Number(String(r[7] || '0').replace(/[^\d.-]/g, '')) || 0,
        period: String(r[8] || new Date().getFullYear()).trim(),
        usedGb: Number(r[9]) || 0,
        maxUpload: String(r[10] || '10M').trim(),
        maxDownload: String(r[11] || '20M').trim(),
        isOnline: String(r[12] || 'ONLINE').trim().toUpperCase() !== 'OFFLINE',
        isIsolated: String(r[13] || '').trim().toUpperCase() === 'YA',
        months,
      };
    });

  const tickets: TicketRecord[] = ticketRows
    .filter((r) => (r[0] || '').trim() && (r[2] || '').trim())
    .map((r) => {
      const stRaw = (r[5] || '').trim();
      const status: TicketStatus =
        stRaw === 'Dikerjakan' || stRaw === 'Selesai' ? stRaw : 'Menunggu';
      return {
        ticketId: String(r[0]).trim(),
        clientId: String(r[1] || '-').trim(),
        clientName: String(r[2]).trim(),
        jenisKeluhan: String(r[3] || 'Lainnya').trim(),
        tglLapor: String(r[4] || '').trim(),
        status,
        keterangan: String(r[6] || '').trim(),
        solusi: String(r[7] || '').trim(),
      };
    });

  const expenses: ExpenseRecord[] = expenseRows
    .filter((r) => (r[0] || '').trim() && (r[2] || '').trim())
    .map((r) => ({
      id: String(r[0]).trim(),
      date: String(r[1] || '').trim(),
      desc: String(r[2]).trim(),
      amount: Number(String(r[3] || '0').replace(/[^\d.-]/g, '')) || 0,
    }));

  const odps: OdpNode[] = odpRows
    .filter((r) => (r[0] || '').trim() && (r[1] || '').trim())
    .map((r) => ({
      id: String(r[0]).trim(),
      name: String(r[1]).trim(),
      lat: Number(r[2]) || -7.9494694,
      lng: Number(r[3]) || 112.6588612,
      totalPort: Number(r[4]) || 8,
      usedPort: Number(r[5]) || 0,
    }));

  return { clients, tickets, expenses, odps };
}
