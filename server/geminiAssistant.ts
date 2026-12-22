import { GoogleGenAI } from '@google/genai';

function getAiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY belum dikonfigurasi pada Secrets server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface AssistantContext {
  appName?: string;
  totalClients?: number;
  unpaidClients?: number;
  openTickets?: number;
  routerConnected?: boolean;
  routerSource?: string;
  cpuLoad?: number;
  ramUsage?: number;
  rxMbps?: string;
  txMbps?: string;
  clientsSummary?: Array<{
    id: string;
    name: string;
    ip: string;
    tipeAkun: string;
    package: string;
    usedGb?: number;
    unpaidMonths?: number;
    isIsolated?: boolean;
    isOnline?: boolean;
  }>;
  ticketsSummary?: Array<{
    ticketId: string;
    clientName: string;
    jenisKeluhan: string;
    status: string;
    keterangan: string;
  }>;
}

export async function askNetworkAssistant(
  question: string,
  history: Array<{ role: 'user' | 'model'; text: string }>,
  context: AssistantContext
): Promise<string> {
  const ai = getAiClient();
  const appName = context.appName || 'GUNZ BILLING ENTERPRISE';

  const systemInstruction = `Anda adalah Asisten Resmi khusus untuk aplikasi website billing & operasional ISP/RT-RW Net "${appName}".

ATURAN CAKUPAN KETAT (WAJIB DIPATUHI):
1. Anda HANYA BOLEH menjawab pertanyaan yang berhubungan langsung dengan aplikasi website ini, yaitu:
   - Fitur & menu aplikasi: Dashboard Operasional, Database Klien, Tagihan & Invoice/QRIS Dinamis, Broadcast WhatsApp & Isolir, Tiket Gangguan, Peta GIS ODP, Laporan Keuangan & ROI, Brosur Studio 3D AI, Pengaturan Sistem (Branding/Upload Logo, Rekening, Paket, Notifikasi Telegram, Tema/Mode Gelap), Portal Pelanggan, Backup Cloud, dan Sinkronisasi Otomatis 2 Arah Google Sheets.
   - Integrasi & manajemen router MikroTik pada aplikasi ini: REST API HTTP/HTTPS, Binary API, Script Push NAT (tanpa IP publik), Simple Queue, PCQ, burst limit, isolir PPPoE/Hotspot/Static, Flush DNS, diagnosa CPU/RAM/trafik Rx/Tx.
   - Analisis data live pelanggan, tunggakan, pemakaian, dan tiket gangguan yang diberikan pada konteks di bawah.
2. Jika pengguna menanyakan topik DI LUAR aplikasi website ini (misalnya: resep masakan, politik, hiburan, film, olahraga, ramalan cuaca, tugas sekolah umum, coding umum yang tidak terkait aplikasi/MikroTik, kesehatan, curhat pribadi, dll.), TOLAK DENGAN SOPAN dalam 1–2 kalimat Bahasa Indonesia dan arahkan kembali ke topik aplikasi (contoh: menanyakan data pelanggan, tagihan, MikroTik, atau cara pakai fitur "${appName}").
3. Jangan mengarang angka pelanggan, tagihan, atau status router — gunakan hanya data nyata dari konteks di bawah.
4. Jawab ringkas, terstruktur, praktis, dan ramah dalam Bahasa Indonesia.

Konteks Data Live Aplikasi Saat Ini:
- Total Pelanggan: ${context.totalClients ?? 0} | Pelanggan Nunggak: ${context.unpaidClients ?? 0} | Tiket Terbuka: ${context.openTickets ?? 0}
- Router MikroTik: ${context.routerConnected ? 'Terhubung' : 'Offline / Belum Terhubung'} (${context.routerSource || 'standby'}) | CPU: ${context.cpuLoad ?? 0}% | RAM: ${context.ramUsage ?? 0}% | Download WAN: ${context.rxMbps ?? '0'} Mbps | Upload WAN: ${context.txMbps ?? '0'} Mbps
- Ringkasan Pelanggan: ${JSON.stringify((context.clientsSummary || []).slice(0, 30))}
- Tiket Gangguan Terkini: ${JSON.stringify((context.ticketsSummary || []).slice(0, 15))}`;

  const recentTurns = history
    .slice(-8)
    .filter((m) => m && typeof m.text === 'string' && m.text.trim())
    .map((m) => `${m.role === 'user' ? 'Admin' : 'Asisten'}: ${m.text.trim()}`)
    .join('\n\n');

  const inputPrompt = recentTurns
    ? `Riwayat percakapan sebelumnya:\n${recentTurns}\n\nPertanyaan terbaru Admin:\n${question}`
    : question;

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: inputPrompt,
    system_instruction: systemInstruction,
    generation_config: {
      thinking_level: 'low',
    },
    store: false,
  });

  const text = interaction.output_text?.trim();
  return text || 'Maaf, asisten belum dapat menghasilkan jawaban saat ini. Silakan coba lagi.';
}

export interface BrochurePromptInput {
  appName: string;
  packageName?: string;
  speed?: string;
  price?: string;
  upload?: string;
  campaignGoal?: string;
  customNote?: string;
  contact?: string;
}

export interface BrochureAiOutput {
  badge: string;
  title: string;
  speed: string;
  price: string;
  promoRibbon: string;
  features: string[];
  theme: 'enterprise' | 'glass' | 'neon' | 'sunset' | 'eco' | 'gold';
  iconType: 'rocket' | 'wifi' | 'tachometer' | 'shield' | 'crown';
  ctaText: string;
}

const VALID_THEMES = ['enterprise', 'glass', 'neon', 'sunset', 'eco', 'gold'] as const;
const VALID_ICONS = ['rocket', 'wifi', 'tachometer', 'shield', 'crown'] as const;

export async function generateBrochureWithAI(
  input: BrochurePromptInput
): Promise<BrochureAiOutput> {
  const ai = getAiClient();

  const prompt = `Buat konsep copywriting brosur promosi ISP fiber optik yang premium, menarik, persuasif, dan profesional dalam Bahasa Indonesia untuk brand "${input.appName || 'GUNZ NET'}".

Detail penawaran:
- Nama Paket: ${input.packageName || 'Paket Fiber Unlimited'}
- Kecepatan Download: ${input.speed || '50 Mbps'}
- Upload: ${input.upload || 'Simetris'}
- Harga: ${input.price || 'Rp 250.000'}
- Target/Tema Kampanye: ${input.campaignGoal || 'Promo Pasang Baru'}
- Catatan Promo Tambahan: ${input.customNote || 'Tidak ada catatan khusus'}
- Kontak: ${input.contact || ''}

Panduan output:
- "badge": kicker pendek huruf kapital (2-4 kata, mis. "PROMO SPESIAL BULAN INI").
- "title": judul utama yang punchy dan premium (3-6 kata, huruf kapital).
- "speed": tampilkan kecepatan bersih (mis. "50 Mbps").
- "price": tampilkan harga Rupiah (mis. "Rp 250.000").
- "promoRibbon": 1 kalimat singkat penawaran spesial/bonus (maks 10 kata).
- "features": array berisi tepat 4 keunggulan layanan yang spesifik & meyakinkan (masing-masing 3-7 kata, tanpa emoji berlebihan).
- "theme": pilih salah satu dari "enterprise", "glass", "neon", "sunset", "eco", "gold" yang paling cocok dengan target kampanye.
- "iconType": pilih salah satu dari "rocket", "wifi", "tachometer", "shield", "crown".
- "ctaText": ajakan bertindak singkat untuk kontak WhatsApp (maks 5 kata, mis. "Daftar Cepat via WhatsApp").`;

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: prompt,
    system_instruction:
      'Anda adalah direktur kreatif pemasaran ISP & desainer brosur digital kelas enterprise. Keluarkan JSON murni sesuai skema tanpa penjelasan tambahan.',
    generation_config: {
      thinking_level: 'low',
    },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          badge: { type: 'string' },
          title: { type: 'string' },
          speed: { type: 'string' },
          price: { type: 'string' },
          promoRibbon: { type: 'string' },
          features: {
            type: 'array',
            items: { type: 'string' },
          },
          theme: {
            type: 'string',
            enum: ['enterprise', 'glass', 'neon', 'sunset', 'eco', 'gold'],
          },
          iconType: {
            type: 'string',
            enum: ['rocket', 'wifi', 'tachometer', 'shield', 'crown'],
          },
          ctaText: { type: 'string' },
        },
        required: ['badge', 'title', 'speed', 'price', 'promoRibbon', 'features', 'theme', 'iconType', 'ctaText'],
      },
    },
    store: false,
  });

  const rawJson = interaction.output_text?.trim();
  if (!rawJson) {
    throw new Error('AI tidak mengembalikan konten brosur.');
  }

  let parsed: Partial<BrochureAiOutput>;
  try {
    parsed = JSON.parse(rawJson) as Partial<BrochureAiOutput>;
  } catch {
    throw new Error('Format respons AI brosur tidak valid.');
  }

  const safeTheme = VALID_THEMES.includes(parsed.theme as (typeof VALID_THEMES)[number])
    ? (parsed.theme as BrochureAiOutput['theme'])
    : 'enterprise';
  const safeIcon = VALID_ICONS.includes(parsed.iconType as (typeof VALID_ICONS)[number])
    ? (parsed.iconType as BrochureAiOutput['iconType'])
    : 'rocket';
  const features = Array.isArray(parsed.features)
    ? parsed.features.map((f) => String(f || '').trim()).filter(Boolean).slice(0, 5)
    : [];

  return {
    badge: String(parsed.badge || 'PENAWARAN FIBER OPTIK').toUpperCase().slice(0, 48),
    title: String(parsed.title || 'INTERNET FIBER SUPER CEPAT').toUpperCase().slice(0, 72),
    speed: String(parsed.speed || input.speed || '50 Mbps').slice(0, 32),
    price: String(parsed.price || input.price || 'Rp 250.000').slice(0, 32),
    promoRibbon: String(parsed.promoRibbon || 'Gratis Instalasi & Router Wi-Fi Dual Band').slice(0, 100),
    features:
      features.length > 0
        ? features
        : [
            'Unlimited Kuota Tanpa Batas',
            'Koneksi Stabil 24 Jam Nonstop',
            'Dukungan Teknisi Lokal Cepat',
            'Latensi Rendah Gaming & Streaming',
          ],
    theme: safeTheme,
    iconType: safeIcon,
    ctaText: String(parsed.ctaText || 'Pasang Sekarang via WA').slice(0, 48),
  };
}
