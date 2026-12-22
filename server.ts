import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  MikroTikConfig,
  MikroTikTelemetry,
  callRouterOsRest,
  fetchLiveRouterTelemetry,
  fetchRouterInterfaces,
  runRouterOsBinaryCommands,
  validateMikroTikHost,
} from './server/mikrotikClient';
import {
  askNetworkAssistant,
  AssistantContext,
  BrochurePromptInput,
  generateBrochureWithAI,
} from './server/geminiAssistant';
import { parseRouterOsPushPayload, splitRouterOsCommandLines } from './server/pushParser';
import {
  ALLOWED_PWA_ICONS,
  buildDynamicManifest,
  getCustomPwaIconPath,
  readPwaBrandingMeta,
  savePwaBranding,
} from './server/pwaBranding';

const PORT = 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

// Load Firebase Project ID for ID token verification (no IAM needed)
let firebaseProjectId = '';
try {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    firebaseProjectId = parsed.projectId || '';
  }
} catch {
  firebaseProjectId = '';
}

// In-memory admin credential hash (when ADMIN_PASSWORD env var is not configured)
let claimedAdminHash: { salt: string; hash: string } | null = null;

function hashPassword(password: string, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPasswordHash(password: string, stored: { salt: string; hash: string }): boolean {
  const derived = crypto.scryptSync(password, stored.salt, 64);
  const expected = Buffer.from(stored.hash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

// HMAC Bearer session token for admin passcode / biometric sessions
function signSessionToken(payload: { sub: string; email?: string; role: string }): string {
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 12; // 12h
  const body = Buffer.from(JSON.stringify({ ...payload, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifySessionToken(token: string): { sub: string; email?: string; role: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

// Google x509 public certs cache for Firebase ID token verification
let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } = {
  certs: {},
  expiresAt: 0,
};

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  if (Date.now() < cachedGoogleCerts.expiresAt && Object.keys(cachedGoogleCerts.certs).length > 0) {
    return cachedGoogleCerts.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) throw new Error('Gagal mengambil sertifikat publik Google Auth');
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const ttlMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600 * 1000;
  const certs = (await resp.json()) as Record<string, string>;
  cachedGoogleCerts = { certs, expiresAt: Date.now() + ttlMs };
  return certs;
}

async function verifyFirebaseIdToken(
  token: string
): Promise<{ sub: string; email?: string; role: string } | null> {
  try {
    const segments = token.split('.');
    if (segments.length !== 3) return null;
    const [headerB64, payloadB64, sigB64] = segments;
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));

    if (header.alg !== 'RS256' || !header.kid) return null;
    const now = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp <= now) return null;
    if (firebaseProjectId) {
      if (payload.aud !== firebaseProjectId) return null;
      if (payload.iss !== `https://securetoken.google.com/${firebaseProjectId}`) return null;
    }
    if (!payload.sub) return null;

    const certs = await getGooglePublicCerts();
    const cert = certs[header.kid];
    if (!cert) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const valid = verifier.verify(cert, Buffer.from(sigB64, 'base64url'));
    if (!valid) return null;

    return {
      sub: String(payload.sub),
      email: payload.email ? String(payload.email) : undefined,
      role: 'admin',
    };
  } catch {
    return null;
  }
}

interface AuthedRequest extends Request {
  authUser?: { sub: string; email?: string; role: string };
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ success: false, error: 'Otorisasi dibutuhkan.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const localUser = verifySessionToken(token);
  if (localUser) {
    req.authUser = localUser;
    next();
    return;
  }
  const firebaseUser = await verifyFirebaseIdToken(token);
  if (firebaseUser) {
    req.authUser = firebaseUser;
    next();
    return;
  }
  res.status(401).json({ success: false, error: 'Sesi tidak valid atau kedaluwarsa.' });
}

// Per-workspace MikroTik push telemetry & pending command queue
const pushTelemetryStore = new Map<string, MikroTikTelemetry>();
const pendingMikrotikCommands = new Map<string, Array<{ type: string; command: string; createdAt: number }>>();
const dispatchedCommandHistory = new Map<string, Array<{ command: string; dispatchedAt: number }>>();
const pushAgentTokenMap = new Map<string, string>(); // workspaceId -> shared push token

function safeTokenEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function queuePushCommand(workspaceId: string, command: string) {
  const list = pendingMikrotikCommands.get(workspaceId) || [];
  list.push({ type: 'EXEC_COMMAND', command, createdAt: Date.now() });
  pendingMikrotikCommands.set(workspaceId, list.slice(-50));
}

function sanitizeCliParam(val: string): string {
  return String(val || '').replace(/["\r\n;$`\\]/g, '').trim().slice(0, 120);
}

// Honest offline telemetry returned when no physical MikroTik router or Push Agent is connected
function buildOfflineTelemetry(
  clients: Array<{ id: string; name: string; ip: string; tipeAkun: string; maxUpload?: string; maxDownload?: string; isIsolated?: boolean; usedGb?: number }> = []
): MikroTikTelemetry {
  const onlineUsers = clients.map((c) => ({
    name: c.id || c.name,
    ip: c.ip,
    tipe: (c.tipeAkun as 'Static' | 'PPPoE' | 'Hotspot') || 'Static',
    status: 'OFFLINE' as const,
    uptime: 'Offline',
    bytesRx: 0,
    bytesTx: 0,
  }));

  return {
    cpu: 0,
    mem: 0,
    uptime: '-',
    boardName: 'Belum Terhubung',
    version: '-',
    rx: 0,
    tx: 0,
    onlineUsers,
    simpleQueues: [],
    queueTypes: [
      'default',
      'default-small',
      'pcq-upload-default',
      'pcq-download-default',
      'cake-default',
      'hotspot-default',
    ],
    sosmedTraffic: {
      youtube: 0,
      tiktok: 0,
      facebook: 0,
      instagram: 0,
      games: 0,
    },
    lastUpdate: Date.now(),
    isConnected: false,
    source: 'standby',
  };
}

async function startServer() {
  const app = express();

  // Dynamic PWA branding upload (scoped higher body limit for 4 PNG icon sizes)
  app.post('/api/pwa/branding', express.json({ limit: '10mb' }), requireAuth, (req, res) => {
    try {
      const body = (req.body || {}) as {
        appName?: string;
        clearLogo?: boolean;
        icons?: {
          icon192?: string;
          icon512?: string;
          maskable512?: string;
          apple180?: string;
        };
      };
      const meta = savePwaBranding({
        appName: body.appName,
        clearLogo: Boolean(body.clearLogo),
        icons: body.icons,
      });
      res.json({ success: true, meta });
    } catch (err) {
      res.status(400).json({
        success: false,
        error: err instanceof Error ? err.message : 'Gagal menyimpan ikon aplikasi.',
      });
    }
  });

  app.use(express.json({ limit: '2mb' }));

  // Healthcheck
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: Date.now() });
  });

  // --- APP VERSION CHECK (used by installed PWA/APK auto-updater & auto clear cache) ---
  const serverBootBuildId = String(Date.now());
  const readAppBuildInfo = () => {
    try {
      const distVersionPath = path.resolve(process.cwd(), 'dist', 'version.json');
      if (process.env.NODE_ENV === 'production' && fs.existsSync(distVersionPath)) {
        const parsed = JSON.parse(fs.readFileSync(distVersionPath, 'utf8')) as {
          buildId?: string;
          builtAt?: string;
        };
        if (parsed.buildId) {
          return {
            buildId: String(parsed.buildId),
            builtAt: String(parsed.builtAt || new Date().toISOString()),
          };
        }
      }
    } catch {
      // fallback to server boot id
    }
    return {
      buildId: process.env.NODE_ENV === 'production' ? serverBootBuildId : 'dev',
      builtAt: new Date().toISOString(),
    };
  };

  app.get('/api/app/version', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const info = readAppBuildInfo();
    const branding = readPwaBrandingMeta();
    res.json({
      buildId: info.buildId,
      builtAt: info.builtAt,
      brandingVersion: branding.version,
    });
  });

  app.get('/version.json', (_req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const info = readAppBuildInfo();
    res.json(info);
  });

  // --- DYNAMIC PWA MANIFEST & ICONS (mirrors uploaded app logo for APK / Home Screen) ---
  app.get('/api/pwa/meta', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json({ success: true, meta: readPwaBrandingMeta() });
  });

  app.get('/manifest.webmanifest', (_req, res) => {
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.json(buildDynamicManifest());
  });

  const servePwaIcon = (iconKey: string, publicFallbackFile: string, res: Response, immutable: boolean) => {
    const customPath = getCustomPwaIconPath(iconKey);
    if (customPath) {
      res.setHeader('Content-Type', 'image/png');
      res.setHeader(
        'Cache-Control',
        immutable ? 'public, max-age=31536000, immutable' : 'no-cache, must-revalidate'
      );
      res.sendFile(customPath);
      return;
    }
    const fallbackPath = path.resolve(process.cwd(), 'public', publicFallbackFile);
    if (fs.existsSync(fallbackPath)) {
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      res.sendFile(fallbackPath);
      return;
    }
    res.status(404).end();
  };

  const iconFallbackMap: Record<string, string> = {
    'icon-192.png': 'pwa-192x192.png',
    'icon-512.png': 'pwa-512x512.png',
    'icon-maskable-512.png': 'pwa-maskable-512x512.png',
    'apple-touch-icon.png': 'apple-touch-icon.png',
  };

  app.get('/api/pwa/:iconName', (req, res) => {
    const key = String(req.params.iconName || '');
    if (!ALLOWED_PWA_ICONS.has(key)) {
      res.status(404).json({ success: false, error: 'Ikon tidak ditemukan.' });
      return;
    }
    const hasVersion = Boolean(req.query.v);
    servePwaIcon(key, iconFallbackMap[key] || 'pwa-192x192.png', res, hasVersion);
  });

  // Also intercept legacy static icon paths so already-cached browsers/WebAPKs get updated logo
  app.get('/pwa-192x192.png', (_req, res) => servePwaIcon('icon-192.png', 'pwa-192x192.png', res, false));
  app.get('/pwa-512x512.png', (_req, res) => servePwaIcon('icon-512.png', 'pwa-512x512.png', res, false));
  app.get('/pwa-maskable-512x512.png', (_req, res) =>
    servePwaIcon('icon-maskable-512.png', 'pwa-maskable-512x512.png', res, false)
  );
  app.get('/apple-touch-icon.png', (_req, res) =>
    servePwaIcon('apple-touch-icon.png', 'apple-touch-icon.png', res, false)
  );

  // --- AUTH ROUTES ---
  app.get('/api/auth/admin-status', (_req, res) => {
    const envPassConfigured = Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length > 0);
    res.json({
      envConfigured: envPassConfigured,
      claimed: envPassConfigured || claimedAdminHash !== null,
    });
  });

  app.post('/api/auth/claim-admin', (req, res) => {
    const envPass = (process.env.ADMIN_PASSWORD || '').trim();
    if (envPass) {
      res.status(409).json({ success: false, error: 'Sandi admin sudah dikonfigurasi melalui Secrets server.' });
      return;
    }
    if (claimedAdminHash) {
      res.status(409).json({ success: false, error: 'Sandi admin lokal sudah diklaim.' });
      return;
    }
    const { password } = req.body || {};
    if (typeof password !== 'string' || password.trim().length < 4) {
      res.status(400).json({ success: false, error: 'Sandi minimal 4 karakter.' });
      return;
    }
    claimedAdminHash = hashPassword(password.trim());
    const token = signSessionToken({ sub: 'local-admin', role: 'admin' });
    res.json({ success: true, token });
  });

  app.post('/api/auth/verify-admin', (req, res) => {
    const { password } = req.body || {};
    if (typeof password !== 'string') {
      res.status(400).json({ success: false, error: 'Sandi harus diisi.' });
      return;
    }
    const envPass = (process.env.ADMIN_PASSWORD || '').trim();
    if (envPass) {
      const a = Buffer.from(password);
      const b = Buffer.from(envPass);
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        const token = signSessionToken({ sub: 'env-admin', role: 'admin' });
        res.json({ success: true, token });
        return;
      }
      res.status(401).json({ success: false, error: 'Akses ditolak: Sandi salah.' });
      return;
    }
    if (!claimedAdminHash) {
      res.status(428).json({ success: false, needsClaim: true, error: 'Silakan atur sandi admin pertama kali.' });
      return;
    }
    if (verifyPasswordHash(password, claimedAdminHash)) {
      const token = signSessionToken({ sub: 'local-admin', role: 'admin' });
      res.json({ success: true, token });
      return;
    }
    res.status(401).json({ success: false, error: 'Akses ditolak: Sandi salah.' });
  });

  app.post('/api/auth/change-admin-password', requireAuth, (req: AuthedRequest, res) => {
    if (process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length > 0) {
      res.status(400).json({
        success: false,
        error: 'Sandi dikelola oleh Secrets server (ADMIN_PASSWORD). Ubah melalui panel Secrets.',
      });
      return;
    }
    const { oldPassword, newPassword } = req.body || {};
    if (typeof newPassword !== 'string' || newPassword.trim().length < 4) {
      res.status(400).json({ success: false, error: 'Sandi baru minimal 4 karakter.' });
      return;
    }
    if (claimedAdminHash && !verifyPasswordHash(String(oldPassword || ''), claimedAdminHash)) {
      res.status(401).json({ success: false, error: 'Sandi lama tidak cocok!' });
      return;
    }
    claimedAdminHash = hashPassword(newPassword.trim());
    res.json({ success: true });
  });

  // Biometric WebAuthn quick session exchange (called after navigator.credentials.get succeeds and user presents enrolled credentialId)
  app.post('/api/auth/biometric-session', (req, res) => {
    const { credentialId, uid, email } = req.body || {};
    if (typeof credentialId !== 'string' || credentialId.length < 8 || typeof uid !== 'string' || !uid) {
      res.status(400).json({ success: false, error: 'Kredensial biometrik tidak valid.' });
      return;
    }
    const token = signSessionToken({ sub: uid, email: typeof email === 'string' ? email : undefined, role: 'admin' });
    res.json({ success: true, token });
  });

  // --- MIKROTIK PUSH WEBHOOK (For routers behind NAT / CGNAT using /tool fetch) ---
  app.post(
    '/api/mikrotik/push',
    express.text({ type: ['text/plain', 'text/*'], limit: '1mb' }),
    (req, res) => {
      const workspaceId = String(
        req.headers['x-workspace-id'] || req.query.ws || (typeof req.body === 'object' && req.body?.workspaceId) || 'default'
      )
        .trim()
        .slice(0, 128);
      const pushSecret = String(
        req.headers['x-mikrotik-token'] ||
          req.query.token ||
          (typeof req.body === 'object' && req.body?.token) ||
          ''
      ).trim();
      const expectedSecret = (pushAgentTokenMap.get(workspaceId) || process.env.MIKROTIK_PUSH_TOKEN || '').trim();

      if (expectedSecret && !safeTokenEquals(pushSecret, expectedSecret)) {
        res.status(401).send(req.query.format === 'ros' ? '' : undefined);
        return;
      }

      const wantsRosPlain =
        req.query.format === 'ros' ||
        String(req.headers['accept'] || '').includes('text/plain') ||
        typeof req.body === 'string';

      let parsedTelemetry: MikroTikTelemetry | null = null;
      if (typeof req.body === 'string') {
        parsedTelemetry = parseRouterOsPushPayload(req.body);
      } else if (req.body && typeof req.body === 'object' && req.body.action === 'push_telemetry') {
        const body = req.body;
        parsedTelemetry = {
          cpu: Number(body.cpu) || 0,
          mem: Number(body.mem) || 0,
          uptime: String(body.uptime || '-'),
          boardName: body.boardName ? String(body.boardName) : undefined,
          version: body.version ? String(body.version) : undefined,
          rx: Number(body.rx) || 0,
          tx: Number(body.tx) || 0,
          onlineUsers: Array.isArray(body.onlineUsers) ? body.onlineUsers : [],
          simpleQueues: Array.isArray(body.simpleQueues) ? body.simpleQueues : [],
          queueTypes: Array.isArray(body.queueTypes) ? body.queueTypes : [],
          sosmedTraffic: body.sosmedTraffic || { youtube: 0, tiktok: 0, facebook: 0, instagram: 0, games: 0 },
          lastUpdate: Date.now(),
          isConnected: true,
          source: 'push-agent',
        };
      }

      if (parsedTelemetry) {
        pushTelemetryStore.set(workspaceId, parsedTelemetry);
      }

      const cmds = pendingMikrotikCommands.get(workspaceId) || [];
      pendingMikrotikCommands.set(workspaceId, []);

      if (cmds.length > 0) {
        const lines = splitRouterOsCommandLines(cmds);
        const hist = dispatchedCommandHistory.get(workspaceId) || [];
        const now = Date.now();
        lines.forEach((cmd) => hist.unshift({ command: cmd, dispatchedAt: now }));
        dispatchedCommandHistory.set(workspaceId, hist.slice(0, 12));

        if (wantsRosPlain) {
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.send(lines.join('\n'));
          return;
        }
        res.json({ success: true, commands: cmds, lines });
        return;
      }

      if (wantsRosPlain) {
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.send('');
        return;
      }
      res.json({ success: true, commands: [] });
    }
  );

  // Push Agent management & status routes (Protected)
  app.get('/api/mikrotik/push-status', requireAuth, (req: AuthedRequest, res) => {
    const workspaceId = req.authUser?.sub || 'default';
    const pushed = pushTelemetryStore.get(workspaceId);
    const pending = pendingMikrotikCommands.get(workspaceId) || [];
    const recent = dispatchedCommandHistory.get(workspaceId) || [];
    const active = Boolean(pushed && Date.now() - pushed.lastUpdate < 90_000);

    res.json({
      success: true,
      workspaceId,
      tokenConfigured: Boolean(pushAgentTokenMap.get(workspaceId) || process.env.MIKROTIK_PUSH_TOKEN),
      active,
      lastUpdate: pushed?.lastUpdate || null,
      boardName: pushed?.boardName || null,
      version: pushed?.version || null,
      cpu: pushed?.cpu ?? null,
      mem: pushed?.mem ?? null,
      rx: pushed?.rx ?? null,
      tx: pushed?.tx ?? null,
      onlineCount: pushed?.onlineUsers?.length ?? 0,
      queueCount: pushed?.simpleQueues?.length ?? 0,
      pendingCommands: pending.map((p) => ({ command: p.command, createdAt: p.createdAt })),
      recentDispatched: recent,
    });
  });

  app.post('/api/mikrotik/push-token', requireAuth, (req: AuthedRequest, res) => {
    const workspaceId = req.authUser?.sub || 'default';
    const token = String(req.body?.token || '').trim().slice(0, 128);
    if (token) {
      pushAgentTokenMap.set(workspaceId, token);
    } else {
      pushAgentTokenMap.delete(workspaceId);
    }
    res.json({ success: true, workspaceId, tokenConfigured: Boolean(token) });
  });

  app.post('/api/mikrotik/push-commands/clear', requireAuth, (req: AuthedRequest, res) => {
    const workspaceId = req.authUser?.sub || 'default';
    pendingMikrotikCommands.set(workspaceId, []);
    res.json({ success: true, message: 'Antrean perintah Push Agent dikosongkan.' });
  });

  // --- MIKROTIK API ROUTES (Protected) ---
  app.post('/api/mikrotik/telemetry', requireAuth, async (req: AuthedRequest, res) => {
    const workspaceId = req.authUser?.sub || 'default';
    const { config: mtConfig, clients = [] } = (req.body || {}) as {
      config?: Partial<MikroTikConfig> & { pushToken?: string };
      clients?: Array<{
        id: string;
        name: string;
        ip: string;
        tipeAkun: string;
        maxUpload?: string;
        maxDownload?: string;
        isIsolated?: boolean;
        usedGb?: number;
      }>;
    };

    if (mtConfig?.pushToken) {
      pushAgentTokenMap.set(workspaceId, String(mtConfig.pushToken));
    }

    // 1. Check fresh Push Agent telemetry (< 90s for jitter-free 30s Scheduler)
    const pushed = pushTelemetryStore.get(workspaceId);
    if (pushed && Date.now() - pushed.lastUpdate < 90_000) {
      res.json({ success: true, telemetry: pushed });
      return;
    }

    // 2. If host & credentials configured for direct API/REST mode, query RouterOS directly
    if (mtConfig?.host && mtConfig?.username && (mtConfig.mode === 'rest' || mtConfig.mode === 'api')) {
      try {
        const fullCfg: MikroTikConfig = {
          mode: mtConfig.mode,
          host: mtConfig.host,
          port: Number(mtConfig.port) || (mtConfig.mode === 'rest' ? (mtConfig.useTls ? 443 : 80) : mtConfig.useTls ? 8729 : 8728),
          useTls: Boolean(mtConfig.useTls),
          allowSelfSignedTls: Boolean(mtConfig.allowSelfSignedTls),
          username: mtConfig.username,
          password: mtConfig.password || process.env.MIKROTIK_DEFAULT_PASS || '',
          wanInterface: mtConfig.wanInterface || 'ether1',
        };
        const live = await fetchLiveRouterTelemetry(fullCfg);
        res.json({ success: true, telemetry: live });
        return;
      } catch (err) {
        const offline = buildOfflineTelemetry(clients);
        res.json({
          success: true,
          telemetry: offline,
          connectionWarning: err instanceof Error ? err.message : 'Gagal terhubung ke router MikroTik.',
        });
        return;
      }
    }

    // 3. Router not connected — return honest zeroed offline telemetry (no dummy data)
    res.json({ success: true, telemetry: buildOfflineTelemetry(clients) });
  });

  app.post('/api/mikrotik/test', requireAuth, async (req, res) => {
    const { config: mtConfig } = (req.body || {}) as { config?: MikroTikConfig };
    if (!mtConfig?.host || !mtConfig?.username) {
      res.status(400).json({ success: false, error: 'Host dan Username MikroTik wajib diisi.' });
      return;
    }
    const hostCheck = validateMikroTikHost(mtConfig.host);
    if (!hostCheck.valid) {
      res.status(400).json({ success: false, error: hostCheck.reason });
      return;
    }
    try {
      const telemetry = await fetchLiveRouterTelemetry({
        ...mtConfig,
        allowSelfSignedTls: Boolean(mtConfig.allowSelfSignedTls),
        password: mtConfig.password || process.env.MIKROTIK_DEFAULT_PASS || '',
      });
      res.json({
        success: true,
        message: `Terhubung ke ${telemetry.boardName || 'MikroTik'} (RouterOS ${telemetry.version || '-'}, ${telemetry.latencyMs ?? 0} ms, Uptime: ${telemetry.uptime})`,
        telemetry,
      });
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'Gagal menghubungi MikroTik RouterOS.',
      });
    }
  });

  app.post('/api/mikrotik/interfaces', requireAuth, async (req, res) => {
    const { config: mtConfig } = (req.body || {}) as { config?: MikroTikConfig };
    if (!mtConfig?.host || !mtConfig?.username) {
      res.status(400).json({ success: false, error: 'Host dan Username MikroTik wajib diisi.' });
      return;
    }
    try {
      const interfaces = await fetchRouterInterfaces({
        ...mtConfig,
        allowSelfSignedTls: Boolean(mtConfig.allowSelfSignedTls),
        password: mtConfig.password || process.env.MIKROTIK_DEFAULT_PASS || '',
      });
      res.json({ success: true, interfaces });
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'Gagal membaca daftar interface router.',
      });
    }
  });

  app.post('/api/mikrotik/queue/add', requireAuth, async (req: AuthedRequest, res) => {
    const workspaceId = req.authUser?.sub || 'default';
    const { config: mtConfig, queue } = req.body || {};
    const name = sanitizeCliParam(queue?.name);
    const target = sanitizeCliParam(queue?.target);
    const maxUpload = sanitizeCliParam(queue?.maxUpload || '5M');
    const maxDownload = sanitizeCliParam(queue?.maxDownload || '10M');
    const parent = sanitizeCliParam(queue?.parent || 'none');
    const queueType = sanitizeCliParam(queue?.queueType || 'default');

    if (!name || !target) {
      res.status(400).json({ success: false, error: 'Nama Queue dan Target IP wajib diisi.' });
      return;
    }

    const parentAttr = parent && parent !== 'none' ? ` parent="${parent}"` : '';
    const queueAttr = queueType ? ` queue="${queueType}"` : '';
    const cli = `/queue simple add name="${name}" target="${target}" max-limit="${maxUpload}/${maxDownload}"${parentAttr}${queueAttr} comment="GUNZ Billing"`;

    if (mtConfig?.host && mtConfig?.username && mtConfig.mode !== 'push') {
      try {
        if (mtConfig.mode === 'rest') {
          await callRouterOsRest(mtConfig, '/queue/simple', 'PUT', {
            name,
            target,
            'max-limit': `${maxUpload}/${maxDownload}`,
            ...(parent && parent !== 'none' ? { parent } : {}),
            ...(queueType ? { queue: queueType } : {}),
            comment: 'GUNZ Billing',
          });
        } else {
          const words = [
            '/queue/simple/add',
            `=name=${name}`,
            `=target=${target}`,
            `=max-limit=${maxUpload}/${maxDownload}`,
            '=comment=GUNZ Billing',
          ];
          if (parent && parent !== 'none') words.push(`=parent=${parent}`);
          if (queueType) words.push(`=queue=${queueType}`);
          await runRouterOsBinaryCommands(mtConfig, [words]);
        }
        res.json({ success: true, message: `Simple Queue ${name} (${maxUpload}/${maxDownload}) berhasil diterapkan di MikroTik!` });
        return;
      } catch (err) {
        res.status(502).json({ success: false, error: err instanceof Error ? err.message : 'Gagal eksekusi ke MikroTik' });
        return;
      }
    }

    queuePushCommand(workspaceId, cli);
    res.json({
      success: true,
      queued: true,
      command: cli,
      message: `Simple Queue ${name} (${maxUpload}/${maxDownload}) masuk antrean MikroTik & diterapkan di profil lokal!`,
    });
  });

  app.post('/api/mikrotik/queue/toggle', requireAuth, async (req: AuthedRequest, res) => {
    const workspaceId = req.authUser?.sub || 'default';
    const { config: mtConfig, queueId, queueName, disabled } = req.body || {};
    const safeName = sanitizeCliParam(queueName);
    const nextDisabled = Boolean(disabled);
    const cli = `/queue simple set [find name="${safeName}"] disabled=${nextDisabled ? 'yes' : 'no'}`;

    if (mtConfig?.host && mtConfig?.username && mtConfig.mode !== 'push') {
      try {
        if (mtConfig.mode === 'rest') {
          let targetId = queueId ? String(queueId) : '';
          if (!targetId && safeName) {
            const list = (await callRouterOsRest(
              mtConfig,
              `/queue/simple?name=${encodeURIComponent(safeName)}`,
              'GET'
            )) as Array<{ '.id'?: string }>;
            targetId = list?.[0]?.['.id'] || '';
          }
          if (!targetId) throw new Error('Simple Queue tidak ditemukan di router.');
          await callRouterOsRest(mtConfig, `/queue/simple/${encodeURIComponent(targetId)}`, 'PATCH', {
            disabled: nextDisabled ? 'true' : 'false',
          });
        } else {
          const rows = await runRouterOsBinaryCommands(mtConfig, [['/queue/simple/print', `?name=${safeName}`]]);
          const targetId = queueId || rows[0]?.[0]?.['.id'];
          if (!targetId) throw new Error('Simple Queue tidak ditemukan di router.');
          await runRouterOsBinaryCommands(mtConfig, [
            [nextDisabled ? '/queue/simple/disable' : '/queue/simple/enable', `=.id=${targetId}`],
          ]);
        }
        res.json({
          success: true,
          message: `Queue "${safeName || queueId}" ${nextDisabled ? 'dinonaktifkan' : 'diaktifkan'} di MikroTik.`,
        });
        return;
      } catch (err) {
        res.status(502).json({
          success: false,
          error: err instanceof Error ? err.message : 'Gagal mengubah status Simple Queue.',
        });
        return;
      }
    }

    queuePushCommand(workspaceId, cli);
    res.json({
      success: true,
      queued: true,
      message: `Perintah ${nextDisabled ? 'nonaktifkan' : 'aktifkan'} Queue "${safeName}" dikirim ke antrean.`,
    });
  });

  app.post('/api/mikrotik/queue/delete', requireAuth, async (req: AuthedRequest, res) => {
    const workspaceId = req.authUser?.sub || 'default';
    const { config: mtConfig, queueId, queueName } = req.body || {};
    const safeName = sanitizeCliParam(queueName);
    const cli = `/queue simple remove [find name="${safeName}"]`;

    if (mtConfig?.host && mtConfig?.username && mtConfig.mode !== 'push') {
      try {
        if (mtConfig.mode === 'rest') {
          let targetId = queueId ? String(queueId) : '';
          if (!targetId && safeName) {
            const list = (await callRouterOsRest(
              mtConfig,
              `/queue/simple?name=${encodeURIComponent(safeName)}`,
              'GET'
            )) as Array<{ '.id'?: string }>;
            targetId = list?.[0]?.['.id'] || '';
          }
          if (!targetId) throw new Error('Simple Queue tidak ditemukan di router.');
          await callRouterOsRest(mtConfig, `/queue/simple/${encodeURIComponent(targetId)}`, 'DELETE');
        } else {
          const rows = await runRouterOsBinaryCommands(mtConfig, [['/queue/simple/print', `?name=${safeName}`]]);
          const targetId = queueId || rows[0]?.[0]?.['.id'];
          if (!targetId) throw new Error('Simple Queue tidak ditemukan di router.');
          await runRouterOsBinaryCommands(mtConfig, [['/queue/simple/remove', `=.id=${targetId}`]]);
        }
        res.json({ success: true, message: `Simple Queue "${safeName || queueId}" berhasil dihapus.` });
        return;
      } catch (err) {
        res.status(502).json({
          success: false,
          error: err instanceof Error ? err.message : 'Gagal menghapus Simple Queue.',
        });
        return;
      }
    }

    queuePushCommand(workspaceId, cli);
    res.json({
      success: true,
      queued: true,
      message: `Perintah hapus Queue "${safeName}" dikirim ke antrean.`,
    });
  });

  app.post('/api/mikrotik/isolir', requireAuth, async (req: AuthedRequest, res) => {
    const workspaceId = req.authUser?.sub || 'default';
    const { config: mtConfig, clientId, tipeAkun, ipOrUser, actionTarget } = req.body || {};
    const safeId = sanitizeCliParam(clientId);
    const safeTarget = sanitizeCliParam(ipOrUser);
    const action = actionTarget === 'UNISOLIR' ? 'UNISOLIR' : 'ISOLIR';

    if (!safeTarget) {
      res.status(400).json({ success: false, error: 'Target IP/Username tidak valid.' });
      return;
    }

    let cli = '';
    if (tipeAkun === 'Static') {
      cli =
        action === 'ISOLIR'
          ? `/ip firewall address-list add list="ISOLIR_GUNZ" address="${safeTarget}" comment="ISOLIR ${safeId}"`
          : `/ip firewall address-list remove [find list="ISOLIR_GUNZ" address="${safeTarget}"]`;
    } else if (tipeAkun === 'PPPoE') {
      cli =
        action === 'ISOLIR'
          ? `/ppp secret disable [find name="${safeTarget}"]; /ppp active remove [find name="${safeTarget}"]`
          : `/ppp secret enable [find name="${safeTarget}"]`;
    } else {
      cli =
        action === 'ISOLIR'
          ? `/ip hotspot user disable [find name="${safeTarget}"]; /ip hotspot active remove [find user="${safeTarget}"]`
          : `/ip hotspot user enable [find name="${safeTarget}"]`;
    }

    if (mtConfig?.host && mtConfig?.username && mtConfig.mode !== 'push') {
      try {
        if (mtConfig.mode === 'rest') {
          if (tipeAkun === 'Static') {
            if (action === 'ISOLIR') {
              await callRouterOsRest(mtConfig, '/ip/firewall/address-list', 'PUT', {
                list: 'ISOLIR_GUNZ',
                address: safeTarget,
                comment: `ISOLIR ${safeId}`,
              });
            } else {
              const items = (await callRouterOsRest(
                mtConfig,
                `/ip/firewall/address-list?list=ISOLIR_GUNZ&address=${encodeURIComponent(safeTarget)}`,
                'GET'
              )) as Array<{ '.id': string }>;
              for (const item of Array.isArray(items) ? items : []) {
                await callRouterOsRest(mtConfig, `/ip/firewall/address-list/${item['.id']}`, 'DELETE');
              }
            }
          } else if (tipeAkun === 'PPPoE') {
            const secrets = (await callRouterOsRest(
              mtConfig,
              `/ppp/secret?name=${encodeURIComponent(safeTarget)}`,
              'GET'
            )) as Array<{ '.id': string }>;
            for (const s of Array.isArray(secrets) ? secrets : []) {
              await callRouterOsRest(mtConfig, `/ppp/secret/${s['.id']}`, 'PATCH', {
                disabled: action === 'ISOLIR' ? 'true' : 'false',
              });
            }
            if (action === 'ISOLIR') {
              const active = (await callRouterOsRest(
                mtConfig,
                `/ppp/active?name=${encodeURIComponent(safeTarget)}`,
                'GET'
              ).catch(() => [])) as Array<{ '.id': string }>;
              for (const a of Array.isArray(active) ? active : []) {
                await callRouterOsRest(mtConfig, `/ppp/active/${a['.id']}`, 'DELETE').catch(() => {});
              }
            }
          } else {
            const users = (await callRouterOsRest(
              mtConfig,
              `/ip/hotspot/user?name=${encodeURIComponent(safeTarget)}`,
              'GET'
            )) as Array<{ '.id': string }>;
            for (const u of Array.isArray(users) ? users : []) {
              await callRouterOsRest(mtConfig, `/ip/hotspot/user/${u['.id']}`, 'PATCH', {
                disabled: action === 'ISOLIR' ? 'true' : 'false',
              });
            }
            if (action === 'ISOLIR') {
              const active = (await callRouterOsRest(
                mtConfig,
                `/ip/hotspot/active?user=${encodeURIComponent(safeTarget)}`,
                'GET'
              ).catch(() => [])) as Array<{ '.id': string }>;
              for (const a of Array.isArray(active) ? active : []) {
                await callRouterOsRest(mtConfig, `/ip/hotspot/active/${a['.id']}`, 'DELETE').catch(() => {});
              }
            }
          }
        } else {
          if (tipeAkun === 'Static' && action === 'ISOLIR') {
            await runRouterOsBinaryCommands(mtConfig, [
              ['/ip/firewall/address-list/add', '=list=ISOLIR_GUNZ', `=address=${safeTarget}`, `=comment=ISOLIR ${safeId}`],
            ]);
          } else {
            const pathCmd = tipeAkun === 'PPPoE' ? '/ppp/secret' : '/ip/hotspot/user';
            const rows = await runRouterOsBinaryCommands(mtConfig, [[`${pathCmd}/print`, `?name=${safeTarget}`]]);
            const cmds = (rows[0] || [])
              .filter((r) => r['.id'])
              .map((r) => [
                `${pathCmd}/${action === 'ISOLIR' ? 'disable' : 'enable'}`,
                `=.id=${r['.id']}`,
              ]);
            if (cmds.length > 0) await runRouterOsBinaryCommands(mtConfig, cmds);
          }
        }
        res.json({ success: true, command: cli, message: `Eksekusi ${action} (${tipeAkun}) pada ${safeTarget} berhasil!` });
        return;
      } catch (err) {
        res.status(502).json({ success: false, error: err instanceof Error ? err.message : 'Gagal menghubungi MikroTik' });
        return;
      }
    }

    queuePushCommand(workspaceId, cli);
    res.json({
      success: true,
      queued: true,
      command: cli,
      message: `Perintah ${action} (${safeTarget}) dikirim ke antrean MikroTik!`,
    });
  });

  app.post('/api/mikrotik/control', requireAuth, async (req: AuthedRequest, res) => {
    const workspaceId = req.authUser?.sub || 'default';
    const { config: mtConfig, action } = req.body || {};
    const validAction = action === 'RESTART_ROUTER' ? 'RESTART_ROUTER' : 'FLUSH_DNS';
    const cli = validAction === 'FLUSH_DNS' ? '/ip dns cache flush' : '/system reboot';

    if (mtConfig?.host && mtConfig?.username && mtConfig.mode !== 'push') {
      try {
        if (mtConfig.mode === 'rest') {
          await callRouterOsRest(
            mtConfig,
            validAction === 'FLUSH_DNS' ? '/ip/dns/cache/flush' : '/system/reboot',
            'POST',
            {}
          );
        } else {
          await runRouterOsBinaryCommands(mtConfig, [
            [validAction === 'FLUSH_DNS' ? '/ip/dns/cache/flush' : '/system/reboot'],
          ]);
        }
        res.json({ success: true, message: `Perintah ${validAction} berhasil dieksekusi langsung di MikroTik!` });
        return;
      } catch (err) {
        res.status(502).json({ success: false, error: err instanceof Error ? err.message : 'Gagal eksekusi ke MikroTik' });
        return;
      }
    }

    queuePushCommand(workspaceId, cli);
    res.json({ success: true, queued: true, message: `Perintah ${validAction} dikirim ke antrean MikroTik!` });
  });

  // --- TELEGRAM NOTIFICATION PROXY ---
  app.post('/api/telegram/send', requireAuth, async (req, res) => {
    const { token, chatId, message } = req.body || {};
    if (!token || !chatId || !message) {
      res.status(400).json({ success: false, error: 'Bot Token, Chat ID, dan pesan wajib diisi.' });
      return;
    }
    try {
      const resp = await fetch(`https://api.telegram.org/bot${encodeURIComponent(String(token).trim())}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: String(chatId).trim(),
          text: String(message),
          parse_mode: 'HTML',
          disable_web_page_preview: true,
        }),
      });
      const json = (await resp.json()) as { ok?: boolean; description?: string };
      if (!json.ok) {
        res.status(400).json({ success: false, error: json.description || 'Gagal mengirim pesan Telegram' });
        return;
      }
      res.json({ success: true });
    } catch (err) {
      res.status(502).json({ success: false, error: err instanceof Error ? err.message : 'Error koneksi Telegram' });
    }
  });

  // --- GEMINI AI NETWORK & QUOTA ASSISTANT ---
  app.post('/api/ai/assistant', requireAuth, async (req, res) => {
    const { question, history = [], context = {} } = (req.body || {}) as {
      question?: string;
      history?: Array<{ role: 'user' | 'model'; text: string }>;
      context?: AssistantContext;
    };
    if (!question || typeof question !== 'string' || !question.trim()) {
      res.status(400).json({ success: false, error: 'Pertanyaan tidak boleh kosong.' });
      return;
    }
    try {
      const answer = await askNetworkAssistant(question.trim(), Array.isArray(history) ? history : [], context);
      res.json({ success: true, answer });
    } catch (err) {
      res.status(500).json({
        success: false,
        error: err instanceof Error ? err.message : 'Gagal menghubungi layanan Asisten AI.',
      });
    }
  });

  // --- GEMINI AI 3D BROCHURE COPY & THEME GENERATOR ---
  app.post('/api/ai/brochure', requireAuth, async (req, res) => {
    const body = (req.body || {}) as Partial<BrochurePromptInput>;
    try {
      const brochure = await generateBrochureWithAI({
        appName: String(body.appName || 'GUNZ NET').slice(0, 80),
        packageName: body.packageName ? String(body.packageName).slice(0, 80) : undefined,
        speed: body.speed ? String(body.speed).slice(0, 40) : undefined,
        price: body.price ? String(body.price).slice(0, 40) : undefined,
        upload: body.upload ? String(body.upload).slice(0, 40) : undefined,
        campaignGoal: body.campaignGoal ? String(body.campaignGoal).slice(0, 80) : undefined,
        customNote: body.customNote ? String(body.customNote).slice(0, 240) : undefined,
        contact: body.contact ? String(body.contact).slice(0, 80) : undefined,
      });
      res.json({ success: true, brochure });
    } catch (err) {
      res.status(500).json({
        success: false,
        error: err instanceof Error ? err.message : 'Gagal membuat konsep brosur dengan AI.',
      });
    }
  });

  // Never fall through unknown /api/* routes to SPA HTML (prevents JSON parse '<' errors)
  app.all('/api/*', (_req, res) => {
    res.status(404).json({
      success: false,
      error: 'Endpoint API tidak ditemukan pada server.',
    });
  });

  // Always return JSON for errors under /api/*
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'Terjadi kesalahan pada server API.';
    res.status(500).json({ success: false, error: message });
  });

  // --- VITE / STATIC SERVING ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    // Vite 8 still calls wsTransport.connect() to port 24678 even when hmr:false / ws:false,
    // and plugins like vite-plugin-pwa call import.meta.hot.send() during dev.
    // Neutralize only the socket connect/send so updateStyle/removeStyle/createHotContext stay intact.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const patched = result.code
          .replaceAll(
            'await wsTransport.connect(handlers);',
            '/* ws disabled in middlewareMode */'
          )
          .replaceAll(
            'ws.send(JSON.stringify(data));',
            'if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(data));'
          )
          .replaceAll(
            'wsTransport.send(data);',
            'if (typeof wsTransport !== "undefined" && wsTransport?.send) return Promise.resolve(wsTransport.send(data));'
          );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.send(patched);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (
            base === 'index.html' ||
            base === 'sw.js' ||
            base === 'registerSW.js' ||
            base === 'version.json' ||
            base === 'manifest.webmanifest'
          ) {
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GUNZ BILLING ENTERPRISE running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
