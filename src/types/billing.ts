export const LIST_BULAN = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

export type BulanKey = (typeof LIST_BULAN)[number];
export type ThemeName = 'default' | 'enterprise' | 'cyberpunk' | 'luxury' | 'emerald';
export type TabId = 'dashboard' | 'pelanggan' | 'broadcast' | 'ticketing' | 'laporan' | 'brosur' | 'pengaturan';
export type PaymentStatus = 'Lunas' | 'Belum Lunas';
export type AccountType = 'Static' | 'PPPoE' | 'Hotspot';
export type TicketStatus = 'Menunggu' | 'Dikerjakan' | 'Selesai';
export type BackupInterval = 'off' | 'hourly' | 'daily' | 'weekly';

export interface PackagePlan {
  name: string;
  price: number;
  maxUpload?: string;
  maxDownload?: string;
}

export interface PaymentSettings {
  bankName: string;
  bankAcc: string;
  bankAn: string;
  walletName: string;
  walletNum: string;
  staticQris?: string;
  merchantCity?: string;
}

export interface WaTemplate {
  id: string;
  name: string;
  category: 'tagihan' | 'pengingat' | 'isolir' | 'lunas' | 'kustom';
  body: string;
}

export const DEFAULT_WA_TEMPLATES: WaTemplate[] = [
  {
    id: 'reminder_h3',
    name: 'Pengingat Jatuh Tempo',
    category: 'pengingat',
    body:
      'Halo Bpk/Ibu *{nama}*,\n\nSekadar mengingatkan bahwa tagihan layanan internet *{paket}* (ID: *{id}*) periode *{bulan}* sebesar *{total}* akan segera jatuh tempo.\n\nPembayaran dapat melalui:\n{bank} - {rekening}\nAtau scan QRIS dinamis melalui tautan invoice:\n{link_invoice}\n\nTerima kasih atas kerja samanya.\n*{nama_isp}*',
  },
  {
    id: 'overdue',
    name: 'Tagihan Tertunggak',
    category: 'tagihan',
    body:
      'Yth. Bpk/Ibu *{nama}*,\n\nTagihan internet *{paket}* (Akun: {ip}) periode *{bulan}* sebesar *{total}* tercatat belum terbayar.\n\nMohon segera melakukan pembayaran agar koneksi tetap lancar. Cek invoice & QRIS resmi di:\n{link_invoice}\n\nSalam,\n*{nama_isp}*',
  },
  {
    id: 'isolir_notice',
    name: 'Pemberitahuan Isolir',
    category: 'isolir',
    body:
      'Yth. Bpk/Ibu *{nama}*,\n\nKami informasikan layanan internet ID *{id}* ({ip}) saat ini dinonaktifkan sementara (isolir) karena tunggakan periode *{bulan}* sebesar *{total}*.\n\nSetelah pembayaran dikonfirmasi, koneksi akan segera dibuka kembali secara otomatis. Rincian tagihan:\n{link_invoice}\n\nTerima kasih.\n*{nama_isp}*',
  },
  {
    id: 'receipt',
    name: 'Konfirmasi Lunas',
    category: 'lunas',
    body:
      'Terima kasih Bpk/Ibu *{nama}*!\n\nPembayaran layanan internet *{paket}* (ID: *{id}*) telah kami terima. Status koneksi Anda saat ini aktif normal.\n\nLihat bukti pembayaran resmi di:\n{link_invoice}\n\nSelamat menikmati layanan kami.\n*{nama_isp}*',
  },
];

export interface MikroTikSettings {
  mode: 'rest' | 'api' | 'push';
  host: string;
  port: number;
  useTls: boolean;
  allowSelfSignedTls?: boolean;
  username: string;
  password?: string;
  wanInterface: string;
  pushToken?: string;
}

export interface TelegramSettings {
  botToken: string;
  chatId: string;
  notifyOnTicket: boolean;
}

export interface AppConfig {
  appName: string;
  logoUrl: string;
  publicLogoUrl?: string;
  theme: ThemeName;
  autoDarkMode: boolean;
  autoBackupInterval: BackupInterval;
  payment: PaymentSettings;
  packages: PackagePlan[];
  mikrotik: MikroTikSettings;
  telegram: TelegramSettings;
}

export interface ClientRecord {
  id: string;
  name: string;
  ip: string;
  wa: string;
  tglPasang: string;
  package: string;
  price: number;
  period: string;
  tipeAkun: AccountType;
  months: Record<string, PaymentStatus>;
  usedGb: number;
  maxUpload: string;
  maxDownload: string;
  isOnline: boolean;
  isIsolated: boolean;
}

export interface TicketRecord {
  ticketId: string;
  clientId: string;
  clientName: string;
  jenisKeluhan: string;
  tglLapor: string;
  status: TicketStatus;
  keterangan: string;
  solusi: string;
}

export interface ExpenseRecord {
  id: string;
  date: string;
  desc: string;
  amount: number;
}

export interface OdpNode {
  id: string;
  name: string;
  lat: number;
  lng: number;
  totalPort: number;
  usedPort: number;
}

export interface GisClientMarker {
  id: string;
  name: string;
  ip: string;
  lat: number;
  lng: number;
  status: 'ONLINE' | 'OFFLINE';
  odpId: string;
}

export interface CloudBackupRecord {
  id: string;
  label: string;
  backupType: 'auto' | 'manual';
  clientCount: number;
  ticketCount: number;
  createdAtLabel: string;
  payload: {
    config: AppConfig;
    clients: ClientRecord[];
    tickets: TicketRecord[];
    expenses: ExpenseRecord[];
    odps: OdpNode[];
    gisClients: GisClientMarker[];
  };
}

export interface TelemetryOnlineUser {
  name: string;
  ip: string;
  tipe: AccountType;
  status: 'ONLINE' | 'OFFLINE';
  uptime: string;
  bytesRx: number;
  bytesTx: number;
}

export interface SimpleQueueItem {
  id?: string;
  name: string;
  target: string;
  maxUpload: string;
  maxDownload: string;
  parent: string;
  queueType: string;
  bytesRx: number;
  bytesTx: number;
  disabled?: boolean;
}

export interface MikroTikTelemetry {
  cpu: number;
  mem: number;
  uptime: string;
  boardName?: string;
  version?: string;
  rx: number;
  tx: number;
  onlineUsers: TelemetryOnlineUser[];
  simpleQueues: SimpleQueueItem[];
  queueTypes: string[];
  sosmedTraffic: {
    youtube: number;
    tiktok: number;
    facebook: number;
    instagram: number;
    games: number;
  };
  lastUpdate: number;
  latencyMs?: number;
  interfaces?: string[];
  isConnected: boolean;
  source: 'live-api' | 'live-rest' | 'push-agent' | 'standby';
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  text: string;
}

export type PaymentProofStatus = 'Menunggu' | 'Disetujui' | 'Ditolak';
export type PaymentProofMethod = 'QRIS' | 'Transfer Bank' | 'E-Wallet' | 'Tunai';

export interface PaymentProofRecord {
  proofId: string;
  ownerId: string;
  clientId: string;
  clientName: string;
  months: string[];
  amount: number;
  method: PaymentProofMethod;
  senderName: string;
  note: string;
  proofImage: string;
  status: PaymentProofStatus;
  adminNote?: string;
  createdAtLabel: string;
  reviewedAtLabel?: string;
}

export type AuditLogType =
  | 'client'
  | 'payment'
  | 'proof'
  | 'isolir'
  | 'ticket'
  | 'finance'
  | 'config';

export interface AuditLogRecord {
  id: string;
  ownerId: string;
  type: AuditLogType;
  title: string;
  detail: string;
  actor: string;
  createdAtMs: number;
  createdAtLabel: string;
}

export const DEFAULT_CONFIG: AppConfig = {
  appName: 'GUNZ BILLING',
  logoUrl: '',
  theme: 'default',
  autoDarkMode: false,
  autoBackupInterval: 'daily',
  payment: {
    bankName: 'BCA',
    bankAcc: '1234567890',
    bankAn: 'GUNZ NETWORK',
    walletName: 'DANA / QRIS',
    walletNum: '081234567890',
  },
  packages: [
    { name: 'Home Lite 10 Mbps', price: 150000, maxUpload: '5M', maxDownload: '10M' },
    { name: 'Home Regular 20 Mbps', price: 200000, maxUpload: '10M', maxDownload: '20M' },
    { name: 'Home Premium 30 Mbps', price: 250000, maxUpload: '15M', maxDownload: '30M' },
    { name: 'Business Pro 50 Mbps', price: 400000, maxUpload: '25M', maxDownload: '50M' },
  ],
  mikrotik: {
    mode: 'push',
    host: '',
    port: 8728,
    useTls: false,
    username: 'admin',
    password: '',
    wanInterface: 'ether1',
    pushToken: '',
  },
  telegram: {
    botToken: '',
    chatId: '',
    notifyOnTicket: true,
  },
};

export function createStarterMonths(paidUntilIndex = 5): Record<string, PaymentStatus> {
  const m: Record<string, PaymentStatus> = {};
  LIST_BULAN.forEach((b, i) => {
    m[b] = i <= paidUntilIndex ? 'Lunas' : 'Belum Lunas';
  });
  return m;
}

export const SEED_CLIENTS: ClientRecord[] = [
  {
    id: 'Budi-15',
    name: 'Budi Santoso',
    ip: '192.168.10.15',
    wa: '081234567890',
    tglPasang: '2026-01-05',
    package: 'Home Regular 20 Mbps',
    price: 200000,
    period: '2026',
    tipeAkun: 'Static',
    months: createStarterMonths(9),
    usedGb: 268,
    maxUpload: '10M',
    maxDownload: '20M',
    isOnline: true,
    isIsolated: false,
  },
  {
    id: 'Siti-22',
    name: 'Siti Aminah',
    ip: 'user_siti',
    wa: '085712345678',
    tglPasang: '2026-02-12',
    package: 'Home Lite 10 Mbps',
    price: 150000,
    period: '2026',
    tipeAkun: 'PPPoE',
    months: createStarterMonths(11),
    usedGb: 132,
    maxUpload: '5M',
    maxDownload: '10M',
    isOnline: true,
    isIsolated: false,
  },
  {
    id: 'Andi-31',
    name: 'Andi Wijaya',
    ip: 'hotspot_andi',
    wa: '082198765432',
    tglPasang: '2026-03-18',
    package: 'Home Premium 30 Mbps',
    price: 250000,
    period: '2026',
    tipeAkun: 'Hotspot',
    months: createStarterMonths(10),
    usedGb: 184,
    maxUpload: '15M',
    maxDownload: '30M',
    isOnline: false,
    isIsolated: false,
  },
];

export const SEED_TICKETS: TicketRecord[] = [
  {
    ticketId: 'TKT-102938',
    clientId: 'Budi-15',
    clientName: 'Budi Santoso',
    jenisKeluhan: 'Loss Merah',
    tglLapor: '2026-12-06 10:30:00',
    status: 'Menunggu',
    keterangan: 'Lampu PON merah kedip-kedip sejak pagi hari',
    solusi: '',
  },
];

export const SEED_ODPS: OdpNode[] = [
  { id: 'ODP-1001', name: 'ODP-JAT-01 (Utama)', lat: -7.9494694, lng: 112.6588612, totalPort: 16, usedPort: 2 },
  { id: 'ODP-1002', name: 'ODP-JAT-02 (Selatan)', lat: -7.95012, lng: 112.6596, totalPort: 8, usedPort: 1 },
];

export const SEED_GIS_CLIENTS: GisClientMarker[] = [
  { id: 'GIS-Budi-15', name: 'Budi Santoso', ip: '192.168.10.15', lat: -7.94902, lng: 112.65845, status: 'ONLINE', odpId: 'ODP-1001' },
  { id: 'GIS-Siti-22', name: 'Siti Aminah', ip: 'user_siti', lat: -7.94985, lng: 112.6583, status: 'ONLINE', odpId: 'ODP-1001' },
  { id: 'GIS-Andi-31', name: 'Andi Wijaya', ip: 'hotspot_andi', lat: -7.95045, lng: 112.65995, status: 'OFFLINE', odpId: 'ODP-1002' },
  { id: 'GIS-Rina-41', name: 'Rina Kusuma (Area Timur)', ip: '192.168.10.41', lat: -7.94895, lng: 112.66065, status: 'OFFLINE', odpId: '' },
  { id: 'GIS-Dedi-42', name: 'Dedi Pratama (Area Timur)', ip: '192.168.10.42', lat: -7.94922, lng: 112.66088, status: 'OFFLINE', odpId: '' },
  { id: 'GIS-Fajar-43', name: 'Fajar Nugroho (Area Timur)', ip: '192.168.10.43', lat: -7.94941, lng: 112.66048, status: 'OFFLINE', odpId: '' },
];
