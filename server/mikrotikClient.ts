import net from 'net';
import tls from 'tls';
import http from 'http';
import https from 'https';
import crypto from 'crypto';

export type MikroTikMode = 'rest' | 'api' | 'push';

export interface MikroTikConfig {
  mode: MikroTikMode;
  host: string;
  port: number;
  useTls: boolean;
  allowSelfSignedTls?: boolean;
  username: string;
  password?: string;
  wanInterface: string;
}

export interface TelemetryOnlineUser {
  name: string;
  ip: string;
  tipe: 'Static' | 'PPPoE' | 'Hotspot';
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

// Strip optional http(s):// prefix & trailing path when users paste full URL
export function normalizeMikroTikHost(raw: string): string {
  let clean = (raw || '').trim();
  clean = clean.replace(/^https?:\/\//i, '');
  clean = clean.split('/')[0] || '';
  // Remove port suffix if user pasted host:port
  if (clean.includes(':') && !clean.startsWith('[')) {
    clean = clean.split(':')[0] || '';
  }
  return clean.trim().toLowerCase();
}

// Validate host against SSRF (block loopback, link-local metadata, empty)
export function validateMikroTikHost(host: string): { valid: boolean; host: string; reason?: string } {
  const clean = normalizeMikroTikHost(host);
  if (!clean || clean.length > 253) {
    return { valid: false, host: '', reason: 'Host router tidak valid.' };
  }
  if (
    clean === 'localhost' ||
    clean === '::1' ||
    clean === '0.0.0.0' ||
    clean.startsWith('127.') ||
    clean.startsWith('169.254.') ||
    clean === 'metadata.google.internal' ||
    clean.endsWith('.internal')
  ) {
    return { valid: false, host: clean, reason: 'Host loopback atau metadata internal tidak diizinkan.' };
  }
  const hostPattern = /^[a-z0-9.-]+$/;
  if (!hostPattern.test(clean)) {
    return { valid: false, host: clean, reason: 'Format hostname/IP tidak valid (gunakan domain atau IP saja).' };
  }
  return { valid: true, host: clean };
}

function formatRouterError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const code = (err as { code?: string })?.code || '';
  if (code === 'ECONNREFUSED' || raw.includes('ECONNREFUSED')) {
    return 'Koneksi ditolak (ECONNREFUSED). Pastikan service /ip service www (HTTP) atau www-ssl (HTTPS) aktif di RouterOS.';
  }
  if (code === 'ETIMEDOUT' || raw.toLowerCase().includes('timeout')) {
    return 'Koneksi timeout. Periksa Firewall Filter RouterOS, port forwarding, atau VPN/Tunnel (Cloudflare/ZeroTier).';
  }
  if (code === 'ENOTFOUND' || raw.includes('ENOTFOUND')) {
    return 'Hostname tidak ditemukan (DNS gagal). Periksa kembali penulisan domain atau gunakan IP publik.';
  }
  if (
    code === 'DEPTH_ZERO_SELF_SIGNED_CERT' ||
    code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
    code === 'SELF_SIGNED_CERT_IN_CHAIN' ||
    code === 'CERT_HAS_EXPIRED' ||
    raw.toLowerCase().includes('self-signed') ||
    raw.toLowerCase().includes('unable to verify')
  ) {
    return 'Sertifikat SSL self-signed terdeteksi. Aktifkan opsi "Izinkan SSL Self-Signed" di Pengaturan MikroTik.';
  }
  return raw;
}

// Encode RouterOS API sentence word length
function encodeLength(len: number): Buffer {
  if (len < 0x80) return Buffer.from([len]);
  if (len < 0x4000) return Buffer.from([(len >> 8) | 0x80, len & 0xff]);
  if (len < 0x200000) return Buffer.from([(len >> 16) | 0xc0, (len >> 8) & 0xff, len & 0xff]);
  if (len < 0x10000000) {
    return Buffer.from([(len >> 24) | 0xe0, (len >> 16) & 0xff, (len >> 8) & 0xff, len & 0xff]);
  }
  return Buffer.from([0xf0, (len >> 24) & 0xff, (len >> 16) & 0xff, (len >> 8) & 0xff, len & 0xff]);
}

function encodeSentence(words: string[]): Buffer {
  const chunks: Buffer[] = [];
  for (const w of words) {
    const wb = Buffer.from(w, 'utf8');
    chunks.push(encodeLength(wb.length), wb);
  }
  chunks.push(Buffer.from([0]));
  return Buffer.concat(chunks);
}

function decodeSentences(buf: Buffer): { sentences: string[][]; remaining: Buffer } {
  const sentences: string[][] = [];
  let offset = 0;
  let current: string[] = [];

  while (offset < buf.length) {
    const startOffset = offset;
    const b0 = buf[offset];
    let len = 0;
    let headerLen = 1;

    if ((b0 & 0x80) === 0) {
      len = b0;
    } else if ((b0 & 0xc0) === 0x80) {
      if (offset + 1 >= buf.length) {
        offset = startOffset;
        break;
      }
      len = ((b0 & 0x3f) << 8) | buf[offset + 1];
      headerLen = 2;
    } else if ((b0 & 0xe0) === 0xc0) {
      if (offset + 2 >= buf.length) {
        offset = startOffset;
        break;
      }
      len = ((b0 & 0x1f) << 16) | (buf[offset + 1] << 8) | buf[offset + 2];
      headerLen = 3;
    } else if ((b0 & 0xf0) === 0xe0) {
      if (offset + 3 >= buf.length) {
        offset = startOffset;
        break;
      }
      len = ((b0 & 0x0f) << 24) | (buf[offset + 1] << 16) | (buf[offset + 2] << 8) | buf[offset + 3];
      headerLen = 4;
    } else {
      if (offset + 4 >= buf.length) {
        offset = startOffset;
        break;
      }
      len = (buf[offset + 1] << 24) | (buf[offset + 2] << 16) | (buf[offset + 3] << 8) | buf[offset + 4];
      headerLen = 5;
    }

    if (offset + headerLen + len > buf.length) {
      offset = startOffset;
      break;
    }

    offset += headerLen;
    if (len === 0) {
      if (current.length > 0) {
        sentences.push(current);
        current = [];
      }
    } else {
      current.push(buf.subarray(offset, offset + len).toString('utf8'));
      offset += len;
    }
  }

  return { sentences, remaining: buf.subarray(offset) };
}

function parseSentenceRecord(words: string[]): Record<string, string> {
  const rec: Record<string, string> = {};
  for (const w of words) {
    if (w.startsWith('=')) {
      const idx = w.indexOf('=', 1);
      if (idx > 1) {
        rec[w.slice(1, idx)] = w.slice(idx + 1);
      }
    }
  }
  return rec;
}

// Binary RouterOS API command runner (supports RouterOS 6.43+ plaintext & legacy challenge login)
export async function runRouterOsBinaryCommands(
  cfg: MikroTikConfig,
  commands: string[][],
  timeoutMs = 5500
): Promise<Record<string, string>[][]> {
  const hostCheck = validateMikroTikHost(cfg.host);
  if (!hostCheck.valid) throw new Error(hostCheck.reason);

  const port = Number(cfg.port) || (cfg.useTls ? 8729 : 8728);
  if (port < 1 || port > 65535) throw new Error('Port MikroTik tidak valid');

  return new Promise((resolve, reject) => {
    let buffer = Buffer.alloc(0);
    let settled = false;
    const socket: net.Socket | tls.TLSSocket = cfg.useTls
      ? tls.connect({
          host: hostCheck.host,
          port,
          rejectUnauthorized: !cfg.allowSelfSignedTls,
          timeout: timeoutMs,
        })
      : net.createConnection({ host: hostCheck.host, port, timeout: timeoutMs });

    const done = (err: Error | null, res?: Record<string, string>[][]) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (err) reject(new Error(formatRouterError(err)));
      else resolve(res || []);
    };

    socket.setTimeout(timeoutMs, () => done(new Error('Koneksi ke MikroTik API timeout')));
    socket.on('error', (err) => done(err));

    let phase: 'login' | 'challenge' | 'commands' = 'login';
    let cmdIdx = 0;
    const allResults: Record<string, string>[][] = [];
    let currentRows: Record<string, string>[] = [];

    const sendNextCommand = () => {
      if (cmdIdx >= commands.length) {
        done(null, allResults);
        return;
      }
      currentRows = [];
      socket.write(encodeSentence(commands[cmdIdx]));
    };

    socket.on('connect', () => {
      socket.write(encodeSentence(['/login', `=name=${cfg.username}`, `=password=${cfg.password || ''}`]));
    });

    socket.on('data', (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);
      const { sentences, remaining } = decodeSentences(buffer);
      buffer = Buffer.from(remaining);

      for (const s of sentences) {
        const reply = s[0];
        const parsed = parseSentenceRecord(s);

        if (reply === '!trap' || reply === '!fatal') {
          done(new Error(parsed.message || 'Perintah MikroTik ditolak (!trap)'));
          return;
        }

        if (phase === 'login') {
          if (reply === '!done') {
            if (parsed.ret) {
              phase = 'challenge';
              const challenge = Buffer.from(parsed.ret, 'hex');
              const md5 = crypto.createHash('md5');
              md5.update(Buffer.from([0]));
              md5.update(Buffer.from(cfg.password || '', 'utf8'));
              md5.update(challenge);
              socket.write(encodeSentence(['/login', `=name=${cfg.username}`, `=response=00${md5.digest('hex')}`]));
            } else {
              phase = 'commands';
              sendNextCommand();
            }
          }
        } else if (phase === 'challenge') {
          if (reply === '!done') {
            phase = 'commands';
            sendNextCommand();
          }
        } else if (phase === 'commands') {
          if (reply === '!re') {
            currentRows.push(parsed);
          } else if (reply === '!done') {
            allResults.push(currentRows);
            cmdIdx++;
            sendNextCommand();
          }
        }
      }
    });
  });
}

// RouterOS v7 REST API helper using native http/https (supports optional self-signed TLS certs)
export async function callRouterOsRest(
  cfg: MikroTikConfig,
  path: string,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' = 'GET',
  body?: unknown,
  timeoutMs = 6000
): Promise<unknown> {
  const hostCheck = validateMikroTikHost(cfg.host);
  if (!hostCheck.valid) throw new Error(hostCheck.reason);

  const port = Number(cfg.port) || (cfg.useTls ? 443 : 80);
  if (port < 1 || port > 65535) throw new Error('Port MikroTik tidak valid.');

  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const fullPath = `/rest${cleanPath}`;
  const authHeader = 'Basic ' + Buffer.from(`${cfg.username}:${cfg.password || ''}`).toString('base64');
  const payload = body !== undefined ? JSON.stringify(body) : undefined;
  const transport = cfg.useTls ? https : http;

  return new Promise((resolve, reject) => {
    const req = transport.request(
      {
        hostname: hostCheck.host,
        port,
        path: fullPath,
        method,
        timeout: timeoutMs,
        rejectUnauthorized: cfg.useTls ? !cfg.allowSelfSignedTls : undefined,
        headers: {
          Authorization: authHeader,
          Accept: 'application/json',
          ...(payload
            ? {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(payload),
              }
            : {}),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          const status = res.statusCode || 500;
          if (status === 401) {
            reject(new Error('HTTP 401 Unauthorized — Username atau Password API salah, atau user belum memiliki izin policy rest-api.'));
            return;
          }
          if (status === 403) {
            reject(new Error('HTTP 403 Forbidden — Grup user RouterOS tidak diizinkan mengakses endpoint ini.'));
            return;
          }
          if (status === 404) {
            reject(new Error(`HTTP 404 Not Found (${fullPath}) — Pastikan RouterOS versi 7.1+ (REST API tidak tersedia di RouterOS v6).`));
            return;
          }
          if (status < 200 || status >= 300) {
            let detail = text || res.statusMessage || 'Request failed';
            try {
              const parsedErr = JSON.parse(text) as { message?: string; detail?: string };
              detail = parsedErr.detail || parsedErr.message || detail;
            } catch {
              // keep raw text
            }
            reject(new Error(`RouterOS REST HTTP ${status}: ${detail}`));
            return;
          }
          if (!text.trim()) {
            resolve({});
            return;
          }
          try {
            resolve(JSON.parse(text));
          } catch {
            resolve(text);
          }
        });
      }
    );

    req.on('timeout', () => {
      req.destroy();
      reject(new Error(formatRouterError(new Error('timeout'))));
    });
    req.on('error', (err) => {
      reject(new Error(formatRouterError(err)));
    });

    if (payload) req.write(payload);
    req.end();
  });
}

export async function fetchRouterInterfaces(cfg: MikroTikConfig): Promise<string[]> {
  if (cfg.mode === 'rest') {
    const rows = (await callRouterOsRest(cfg, '/interface', 'GET')) as Array<{ name?: string; disabled?: string }>;
    return (Array.isArray(rows) ? rows : [])
      .filter((r) => r.name && r.disabled !== 'true')
      .map((r) => String(r.name))
      .slice(0, 64);
  }
  const results = await runRouterOsBinaryCommands(cfg, [['/interface/print']]);
  return (results[0] || [])
    .filter((r) => r.name && r.disabled !== 'true')
    .map((r) => String(r.name))
    .slice(0, 64);
}

export async function fetchLiveRouterTelemetry(cfg: MikroTikConfig): Promise<MikroTikTelemetry> {
  const startedAt = Date.now();

  if (cfg.mode === 'rest') {
    const [resource, queues, pppActive, hotspotActive, traffic, ifaceList, queueTypeList] = await Promise.all([
      callRouterOsRest(cfg, '/system/resource', 'GET') as Promise<Record<string, string>>,
      callRouterOsRest(cfg, '/queue/simple', 'GET').catch(() => []) as Promise<Record<string, string>[]>,
      callRouterOsRest(cfg, '/ppp/active', 'GET').catch(() => []) as Promise<Record<string, string>[]>,
      callRouterOsRest(cfg, '/ip/hotspot/active', 'GET').catch(() => []) as Promise<Record<string, string>[]>,
      callRouterOsRest(cfg, '/interface/monitor-traffic', 'POST', {
        interface: cfg.wanInterface || 'ether1',
        once: true,
      }).catch(() => []) as Promise<Record<string, string>[]>,
      callRouterOsRest(cfg, '/interface', 'GET').catch(() => []) as Promise<Array<{ name?: string }>>,
      callRouterOsRest(cfg, '/queue/type', 'GET').catch(() => []) as Promise<Array<{ name?: string }>>,
    ]);

    const latencyMs = Math.max(1, Date.now() - startedAt);
    const totalMem = Number(resource['total-memory']) || 1;
    const freeMem = Number(resource['free-memory']) || 0;
    const memPct = Math.round(((totalMem - freeMem) / totalMem) * 100);
    const tFirst = Array.isArray(traffic) ? traffic[0] : (traffic as unknown as Record<string, string>);

    const onlineUsers: TelemetryOnlineUser[] = [
      ...(Array.isArray(pppActive) ? pppActive : []).map((p) => ({
        name: p.name || 'pppoe-user',
        ip: p.address || '-',
        tipe: 'PPPoE' as const,
        status: 'ONLINE' as const,
        uptime: p.uptime || '-',
        bytesRx: Number(p['bytes-in']) || 0,
        bytesTx: Number(p['bytes-out']) || 0,
      })),
      ...(Array.isArray(hotspotActive) ? hotspotActive : []).map((h) => ({
        name: h.user || 'hotspot-user',
        ip: h.address || '-',
        tipe: 'Hotspot' as const,
        status: 'ONLINE' as const,
        uptime: h.uptime || '-',
        bytesRx: Number(h['bytes-in']) || 0,
        bytesTx: Number(h['bytes-out']) || 0,
      })),
    ];

    const simpleQueues: SimpleQueueItem[] = (Array.isArray(queues) ? queues : []).map((q) => {
      const [maxUp = '0', maxDown = '0'] = (q['max-limit'] || '0/0').split('/');
      const [bUp = '0', bDown = '0'] = (q.bytes || '0/0').split('/');
      return {
        id: q['.id'],
        name: q.name || 'Queue',
        target: q.target || '-',
        maxUpload: maxUp,
        maxDownload: maxDown,
        parent: q.parent || 'none',
        queueType: q.queue || 'default',
        bytesTx: Number(bUp) || 0,
        bytesRx: Number(bDown) || 0,
        disabled: q.disabled === 'true',
      };
    });

    const interfaces = (Array.isArray(ifaceList) ? ifaceList : [])
      .map((i) => i.name || '')
      .filter(Boolean)
      .slice(0, 64);

    const queueTypes = (Array.isArray(queueTypeList) ? queueTypeList : [])
      .map((t) => t.name || '')
      .filter(Boolean)
      .slice(0, 32);

    return {
      cpu: Number(resource['cpu-load']) || 0,
      mem: Math.max(0, Math.min(100, memPct)),
      uptime: resource.uptime || '-',
      boardName: resource['board-name'],
      version: resource.version,
      rx: Number(tFirst?.['rx-bits-per-second']) || 0,
      tx: Number(tFirst?.['tx-bits-per-second']) || 0,
      onlineUsers,
      simpleQueues,
      queueTypes:
        queueTypes.length > 0
          ? queueTypes
          : ['default', 'default-small', 'pcq-upload-default', 'pcq-download-default', 'cake-default'],
      sosmedTraffic: { youtube: 0, tiktok: 0, facebook: 0, instagram: 0, games: 0 },
      lastUpdate: Date.now(),
      latencyMs,
      interfaces,
      isConnected: true,
      source: 'live-rest',
    };
  }

  // Binary API mode
  const results = await runRouterOsBinaryCommands(cfg, [
    ['/system/resource/print'],
    ['/queue/simple/print'],
    ['/ppp/active/print'],
    ['/ip/hotspot/active/print'],
    ['/interface/monitor-traffic', `=interface=${cfg.wanInterface || 'ether1'}`, '=once='],
  ]);

  const latencyMs = Math.max(1, Date.now() - startedAt);
  const resRow = results[0]?.[0] || {};
  const qRows = results[1] || [];
  const pppRows = results[2] || [];
  const hsRows = results[3] || [];
  const trafRow = results[4]?.[0] || {};

  const totalMem = Number(resRow['total-memory']) || 1;
  const freeMem = Number(resRow['free-memory']) || 0;
  const memPct = Math.round(((totalMem - freeMem) / totalMem) * 100);

  const onlineUsers: TelemetryOnlineUser[] = [
    ...pppRows.map((p) => ({
      name: p.name || 'pppoe-user',
      ip: p.address || '-',
      tipe: 'PPPoE' as const,
      status: 'ONLINE' as const,
      uptime: p.uptime || '-',
      bytesRx: Number(p['bytes-in']) || 0,
      bytesTx: Number(p['bytes-out']) || 0,
    })),
    ...hsRows.map((h) => ({
      name: h.user || 'hotspot-user',
      ip: h.address || '-',
      tipe: 'Hotspot' as const,
      status: 'ONLINE' as const,
      uptime: h.uptime || '-',
      bytesRx: Number(h['bytes-in']) || 0,
      bytesTx: Number(h['bytes-out']) || 0,
    })),
  ];

  const simpleQueues: SimpleQueueItem[] = qRows.map((q) => {
    const [maxUp = '0', maxDown = '0'] = (q['max-limit'] || '0/0').split('/');
    const [bUp = '0', bDown = '0'] = (q.bytes || '0/0').split('/');
    return {
      id: q['.id'],
      name: q.name || 'Queue',
      target: q.target || '-',
      maxUpload: maxUp,
      maxDownload: maxDown,
      parent: q.parent || 'none',
      queueType: q.queue || 'default',
      bytesTx: Number(bUp) || 0,
      bytesRx: Number(bDown) || 0,
      disabled: q.disabled === 'true',
    };
  });

  return {
    cpu: Number(resRow['cpu-load']) || 0,
    mem: Math.max(0, Math.min(100, memPct)),
    uptime: resRow.uptime || '-',
    boardName: resRow['board-name'],
    version: resRow.version,
    rx: Number(trafRow['rx-bits-per-second']) || 0,
    tx: Number(trafRow['tx-bits-per-second']) || 0,
    onlineUsers,
    simpleQueues,
    queueTypes: ['default', 'default-small', 'pcq-upload-default', 'pcq-download-default', 'cake-default'],
    sosmedTraffic: { youtube: 0, tiktok: 0, facebook: 0, instagram: 0, games: 0 },
    lastUpdate: Date.now(),
    latencyMs,
    isConnected: true,
    source: 'live-api',
  };
}
