import { MikroTikTelemetry, SimpleQueueItem, TelemetryOnlineUser } from '../src/types/billing';

function parseBandwidthPair(raw: string): [number, number] {
  const parts = String(raw || '').split('/');
  const rx = Number(parts[0]) || 0;
  const tx = Number(parts[1]) || 0;
  return [rx, tx];
}

function parseLimitPair(raw: string): [string, string] {
  const parts = String(raw || '').split('/');
  return [parts[0]?.trim() || '0', parts[1]?.trim() || '0'];
}

function formatBpsCompact(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '0';
  if (/[kmg]/i.test(trimmed)) return trimmed;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 1_000_000) return `${Math.round((n / 1_000_000) * 10) / 10}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
  return String(n);
}

/**
 * Parses pipe-delimited plain-text telemetry sent by the MikroTik RouterOS Push NAT script.
 * Format per line:
 *   META|<cpu>|<totalMemBytes>|<freeMemBytes>|<uptime>|<boardName>|<version>|<rxBps>|<txBps>
 *   PPP|<name>|<address>|<uptime>
 *   HS|<user>|<address>|<uptime>|<bytesIn>|<bytesOut>
 *   Q|<name>|<target>|<maxLimit>|<parent>|<queueType>|<bytes>|<disabled>
 */
export function parseRouterOsPushPayload(rawText: string): MikroTikTelemetry | null {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return null;

  let hasMeta = false;
  let cpu = 0;
  let mem = 0;
  let uptime = '-';
  let boardName: string | undefined;
  let version: string | undefined;
  let rx = 0;
  let tx = 0;

  const onlineUsers: TelemetryOnlineUser[] = [];
  const simpleQueues: SimpleQueueItem[] = [];
  const queueTypesSet = new Set<string>();

  for (const line of lines) {
    const parts = line.split('|');
    const tag = parts[0];

    if (tag === 'META') {
      hasMeta = true;
      cpu = Math.min(100, Math.max(0, Number(parts[1]) || 0));
      const totalMem = Number(parts[2]) || 0;
      const freeMem = Number(parts[3]) || 0;
      mem = totalMem > 0 ? Math.min(100, Math.max(0, Math.round(((totalMem - freeMem) / totalMem) * 100))) : 0;
      uptime = (parts[4] || '-').slice(0, 64);
      boardName = parts[5] ? parts[5].slice(0, 80) : undefined;
      version = parts[6] ? parts[6].slice(0, 64) : undefined;
      rx = Math.max(0, Number(parts[7]) || 0);
      tx = Math.max(0, Number(parts[8]) || 0);
    } else if (tag === 'PPP' && parts[1]) {
      onlineUsers.push({
        name: parts[1].slice(0, 80),
        ip: (parts[2] || '').slice(0, 64),
        tipe: 'PPPoE',
        status: 'ONLINE',
        uptime: (parts[3] || '-').slice(0, 64),
        bytesRx: 0,
        bytesTx: 0,
      });
    } else if (tag === 'HS' && parts[1]) {
      onlineUsers.push({
        name: parts[1].slice(0, 80),
        ip: (parts[2] || '').slice(0, 64),
        tipe: 'Hotspot',
        status: 'ONLINE',
        uptime: (parts[3] || '-').slice(0, 64),
        bytesRx: Math.max(0, Number(parts[4]) || 0),
        bytesTx: Math.max(0, Number(parts[5]) || 0),
      });
    } else if (tag === 'Q' && parts[1]) {
      const [maxUpRaw, maxDownRaw] = parseLimitPair(parts[3] || '');
      const [bytesTx, bytesRx] = parseBandwidthPair(parts[6] || '');
      const qType = (parts[5] || 'default').slice(0, 80);
      if (qType) queueTypesSet.add(qType);
      const disabledFlag = String(parts[7] || '').toLowerCase();
      simpleQueues.push({
        name: parts[1].slice(0, 100),
        target: (parts[2] || '').slice(0, 120),
        maxUpload: formatBpsCompact(maxUpRaw),
        maxDownload: formatBpsCompact(maxDownRaw),
        parent: (parts[4] || 'none').slice(0, 80),
        queueType: qType,
        bytesRx,
        bytesTx,
        disabled: disabledFlag === 'true' || disabledFlag === 'yes',
      });
    }
  }

  if (!hasMeta && onlineUsers.length === 0 && simpleQueues.length === 0) {
    return null;
  }

  return {
    cpu,
    mem,
    uptime,
    boardName,
    version,
    rx,
    tx,
    onlineUsers,
    simpleQueues,
    queueTypes: Array.from(queueTypesSet),
    sosmedTraffic: { youtube: 0, tiktok: 0, facebook: 0, instagram: 0, games: 0 },
    lastUpdate: Date.now(),
    isConnected: true,
    source: 'push-agent',
  };
}

/**
 * Splits compound RouterOS CLI commands joined by "; " into individual safe lines
 * so RouterOS `:parse $line` can run every command independently on v6 and v7.
 */
export function splitRouterOsCommandLines(commands: Array<{ command: string }>): string[] {
  const out: string[] = [];
  for (const item of commands) {
    const raw = String(item.command || '');
    const segments = raw
      .split(/;\s*|\r?\n/)
      .map((s) => s.trim())
      .filter((s) => s.length > 5 && /^\/(ip|ppp|queue|system|interface)\b/.test(s));
    out.push(...segments);
  }
  return out;
}
