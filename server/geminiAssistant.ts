import { GoogleGenAI, ThinkingLevel } from '@google/genai';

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

  const systemInstruction = `Anda adalah Asisten Teknis & Manajemen Bandwidth AI untuk platform ISP/RT-RW Net "${context.appName || 'GUNZ BILLING ENTERPRISE'}".
Tugas Anda:
1. Menjawab pertanyaan terkait manajemen bandwidth (Simple Queue, PCQ, CAKE, burst limit, isolir PPPoE/Hotspot/Static) serta penagihan pelanggan secara cepat, akurat, dan terstruktur dalam Bahasa Indonesia.
2. Memberikan solusi teknis yang personal berdasarkan data jaringan real-time user saat ini — sebutkan nama pelanggan, ID, IP, trafik GB, tunggakan, dan tiket aktif secara nyata dari data di bawah ini (jangan mengarang angka).
3. Berikan langkah praktis yang langsung bisa diterapkan (misalnya perintah CLI MikroTik yang tepat atau prosedur pengecekan ODP/ONT) dengan bahasa yang ringkas, jelas, dan profesional.

Konteks Jaringan Real-Time Saat Ini:
- Total Pelanggan: ${context.totalClients ?? 0} | Pelanggan Nunggak: ${context.unpaidClients ?? 0} | Tiket Terbuka: ${context.openTickets ?? 0}
- Router MikroTik: ${context.routerConnected ? 'Terhubung' : 'Mode Lokal / Standby'} (${context.routerSource || 'standby'}) | CPU: ${context.cpuLoad ?? 0}% | RAM: ${context.ramUsage ?? 0}% | Download WAN: ${context.rxMbps ?? '0'} Mbps | Upload WAN: ${context.txMbps ?? '0'} Mbps
- Ringkasan Pelanggan: ${JSON.stringify((context.clientsSummary || []).slice(0, 30))}
- Tiket Gangguan Terkini: ${JSON.stringify((context.ticketsSummary || []).slice(0, 15))}`;

  const contents = [
    ...history.slice(-8).map((m) => ({
      role: m.role,
      parts: [{ text: m.text }],
    })),
    {
      role: 'user',
      parts: [{ text: question }],
    },
  ];

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  return response.text || 'Maaf, asisten tidak dapat menghasilkan jawaban saat ini.';
}
