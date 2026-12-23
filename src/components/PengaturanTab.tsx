import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import QRious from 'qrious';
import {
  AlertCircle,
  Bell,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  Fingerprint,
  Globe,
  IdCard,
  Lock,
  MoonStar,
  Palette,
  Plus,
  QrCode,
  RefreshCw,
  Router,
  Send,
  ShieldCheck,
  Terminal,
  Trash2,
  Upload,
  Wallet,
  Wifi,
  Zap,
} from 'lucide-react';
import {
  AppConfig,
  BackupInterval,
  ClientRecord,
  CloudBackupRecord,
  ExpenseRecord,
  GisClientMarker,
  OdpNode,
  PackagePlan,
  ThemeName,
  TicketRecord,
} from '../types/billing';
import { BrandLogo } from './BrandLogo';
import {
  clearBiometricPasskey,
  db,
  enrollBiometricPasskey,
  getStoredBiometricMeta,
  isWebAuthnSupported,
} from '../lib/firebase';
import { authorizedFetch, compressImageToDataUrl, formatRupiah } from '../lib/utils';
import { manualClearCacheAndUpdate } from '../lib/autoUpdater';
import {
  applyClientHeadBranding,
  downloadGeneratedPwaIcon,
  fetchServerPwaMeta,
  isServerBrandingApiAvailable,
  syncPwaBrandingToServer,
} from '../lib/pwaBranding';
import { convertStaticQrisToDynamic, validateStaticQris } from '../lib/invoicePdf';
import {
  buildPushAgentBody,
  buildPushSchedulerCommand,
  buildPushTerminalInstaller,
} from '../lib/mikrotikPushScript';
import { GoogleSheetsPanel, SheetsSyncConfig } from './GoogleSheetsPanel';

interface PengaturanTabProps {
  config: AppConfig;
  clients: ClientRecord[];
  tickets: TicketRecord[];
  expenses: ExpenseRecord[];
  odps: OdpNode[];
  gisClients: GisClientMarker[];
  backups: CloudBackupRecord[];
  firebaseUser: User | null;
  sessionToken: string | null;
  isDarkActive: boolean;
  onToggleManualDark: () => void;
  onUpdateConfig: (updater: Partial<AppConfig> | ((prev: AppConfig) => AppConfig)) => void;
  onCreateCloudBackup: (backupType: 'auto' | 'manual', label?: string) => Promise<void>;
  onRestoreCloudBackup: (backup: CloudBackupRecord) => Promise<void>;
  onDeleteCloudBackup: (backupId: string) => Promise<void>;
  onSeedDemoToCloud: () => Promise<void>;
  onImportJsonWorkspace: (payload: {
    config?: AppConfig;
    clients?: ClientRecord[];
    tickets?: TicketRecord[];
    expenses?: ExpenseRecord[];
    odps?: OdpNode[];
    gisClients?: GisClientMarker[];
  }) => Promise<void>;
  sheetsProps: {
    connectedEmail: string;
    isConnected: boolean;
    syncConfig: SheetsSyncConfig;
    syncing: boolean;
    errorMsg: string | null;
    onConnect: () => Promise<void>;
    onDisconnect: () => void;
    onCreateSpreadsheet: () => Promise<void>;
    onLinkSpreadsheet: (spreadsheetId: string) => Promise<void>;
    onToggleAutoSync: (enabled: boolean) => void;
    onPushNow: () => Promise<void>;
    onPullNow: () => Promise<void>;
  };
  notify: (type: 'success' | 'error' | 'info' | 'warning', text: string) => void;
}

export const PengaturanTab: React.FC<PengaturanTabProps> = ({
  config,
  clients,
  tickets,
  expenses,
  odps,
  gisClients,
  backups,
  firebaseUser,
  sessionToken,
  isDarkActive,
  onToggleManualDark,
  onUpdateConfig,
  onCreateCloudBackup,
  onRestoreCloudBackup,
  onDeleteCloudBackup,
  onSeedDemoToCloud,
  onImportJsonWorkspace,
  sheetsProps,
  notify,
}) => {
  // Local controlled drafts for explicit Save buttons
  const [appName, setAppName] = useState(config.appName);
  const [logoUrl, setLogoUrl] = useState(config.logoUrl);
  const [publicLogoUrl, setPublicLogoUrl] = useState(config.publicLogoUrl || '');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [syncingApkIcon, setSyncingApkIcon] = useState(false);
  const [apkIconState, setApkIconState] = useState<{
    mode: 'checking' | 'server' | 'local';
    hasCustomIcons: boolean;
    version: number;
    error?: string;
  }>({ mode: 'checking', hasCustomIcons: false, version: 0 });
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    fetchServerPwaMeta().then((res) => {
      if (!active) return;
      if (res?.meta) {
        setApkIconState({
          mode: res.mode,
          hasCustomIcons: Boolean(res.meta.hasCustomIcons),
          version: Number(res.meta.version) || 0,
        });
      } else if (isServerBrandingApiAvailable() === false) {
        setApkIconState({
          mode: 'local',
          hasCustomIcons: Boolean(config.logoUrl?.trim()),
          version: 0,
        });
      }
    });
    const onUpdated = (e: Event) => {
      const detail = (
        e as CustomEvent<{ version?: number; hasCustomIcons?: boolean; mode?: 'server' | 'local' }>
      ).detail;
      if (!detail) return;
      setApkIconState({
        mode: detail.mode || 'server',
        hasCustomIcons: Boolean(detail.hasCustomIcons),
        version: Number(detail.version) || Date.now(),
      });
    };
    window.addEventListener('gunz-pwa-branding-updated', onUpdated);
    return () => {
      active = false;
      window.removeEventListener('gunz-pwa-branding-updated', onUpdated);
    };
  }, []);

  useEffect(() => {
    setLogoUrl(config.logoUrl);
  }, [config.logoUrl]);

  useEffect(() => {
    setPublicLogoUrl(config.publicLogoUrl || '');
  }, [config.publicLogoUrl]);

  useEffect(() => {
    setAppName(config.appName);
  }, [config.appName]);

  const [bankName, setBankName] = useState(config.payment.bankName);
  const [bankAcc, setBankAcc] = useState(config.payment.bankAcc);
  const [bankAn, setBankAn] = useState(config.payment.bankAn);
  const [walletName, setWalletName] = useState(config.payment.walletName);
  const [walletNum, setWalletNum] = useState(config.payment.walletNum);
  const [staticQris, setStaticQris] = useState(config.payment.staticQris || '');
  const [merchantCity, setMerchantCity] = useState(config.payment.merchantCity || 'INDONESIA');
  const [qrisTestAmount, setQrisTestAmount] = useState(200000);
  const qrisPreviewRef = useRef<HTMLCanvasElement | null>(null);

  const qrisValidation = useMemo(() => validateStaticQris(staticQris), [staticQris]);

  useEffect(() => {
    if (!qrisPreviewRef.current || !qrisValidation.valid || !staticQris.trim()) return;
    try {
      const converted = convertStaticQrisToDynamic(staticQris, qrisTestAmount, 'TEST-INV');
      new QRious({
        element: qrisPreviewRef.current,
        value: converted,
        size: 168,
        level: 'M',
      });
    } catch {
      // ignore invalid interim input
    }
  }, [staticQris, qrisTestAmount, qrisValidation.valid]);

  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPass, setSavingPass] = useState(false);

  // Biometric state
  const [biometricMeta, setBiometricMeta] = useState(() => getStoredBiometricMeta());
  const [enrollingBio, setEnrollingBio] = useState(false);

  // Package addition
  const [pkgName, setPkgName] = useState('');
  const [pkgPrice, setPkgPrice] = useState('');
  const [pkgDown, setPkgDown] = useState('20M');

  // MikroTik draft & diagnostics
  const [mtDraft, setMtDraft] = useState(config.mikrotik);
  const [testingMt, setTestingMt] = useState(false);
  const [showMtPass, setShowMtPass] = useState(false);
  const [loadingInterfaces, setLoadingInterfaces] = useState(false);
  const [mtInterfaces, setMtInterfaces] = useState<string[]>([]);
  const [showRestGuide, setShowRestGuide] = useState(config.mikrotik.mode === 'rest');
  const [copiedSnippet, setCopiedSnippet] = useState<string | null>(null);
  const [mtTestResult, setMtTestResult] = useState<{
    ok: boolean;
    message: string;
    boardName?: string;
    version?: string;
    cpu?: number;
    mem?: number;
    uptime?: string;
    latencyMs?: number;
    onlineCount?: number;
    queueCount?: number;
  } | null>(null);

  const restPreviewUrl = useMemo(() => {
    const rawHost = (mtDraft.host || '103.xxx.xxx.xxx')
      .trim()
      .replace(/^https?:\/\//i, '')
      .replace(/\/.*$/, '')
      .replace(/:\d+$/, '');
    const proto = mtDraft.useTls ? 'https' : 'http';
    const port = mtDraft.port || (mtDraft.useTls ? 443 : 80);
    const defaultPort = mtDraft.useTls ? 443 : 80;
    const portPart = port === defaultPort ? '' : `:${port}`;
    return `${proto}://${rawHost}${portPart}/rest/system/resource`;
  }, [mtDraft.host, mtDraft.port, mtDraft.useTls]);

  // Push NAT Agent Studio state
  const [pushInterval, setPushInterval] = useState<15 | 30 | 60>(30);
  const [pushCheckCertNo, setPushCheckCertNo] = useState(false);
  const [pushEnableExec, setPushEnableExec] = useState(true);
  const [pushScriptTab, setPushScriptTab] = useState<'installer' | 'body' | 'scheduler'>('installer');
  const [pushStatus, setPushStatus] = useState<{
    workspaceId: string;
    active: boolean;
    lastUpdate: number | null;
    boardName: string | null;
    version: string | null;
    cpu: number | null;
    mem: number | null;
    rx: number | null;
    tx: number | null;
    onlineCount: number;
    queueCount: number;
    pendingCommands: Array<{ command: string; createdAt: number }>;
    recentDispatched: Array<{ command: string; dispatchedAt: number }>;
  } | null>(null);

  const fetchPushStatus = useMemo(
    () => async () => {
      try {
        const resp = await authorizedFetch('/api/mikrotik/push-status', sessionToken, {
          method: 'GET',
        });
        if (!resp.ok) return;
        const json = await resp.json();
        if (json.success) {
          setPushStatus({
            workspaceId: json.workspaceId,
            active: Boolean(json.active),
            lastUpdate: json.lastUpdate || null,
            boardName: json.boardName || null,
            version: json.version || null,
            cpu: json.cpu ?? null,
            mem: json.mem ?? null,
            rx: json.rx ?? null,
            tx: json.tx ?? null,
            onlineCount: json.onlineCount ?? 0,
            queueCount: json.queueCount ?? 0,
            pendingCommands: Array.isArray(json.pendingCommands) ? json.pendingCommands : [],
            recentDispatched: Array.isArray(json.recentDispatched) ? json.recentDispatched : [],
          });
        }
      } catch {
        // silent poll failure
      }
    },
    [sessionToken]
  );

  useEffect(() => {
    if (mtDraft.mode !== 'push') return;
    fetchPushStatus();
    const timer = window.setInterval(fetchPushStatus, 8000);
    return () => window.clearInterval(timer);
  }, [mtDraft.mode, fetchPushStatus]);

  const effectiveWorkspaceId = pushStatus?.workspaceId || firebaseUser?.uid || 'default';

  const generatedPushScript = useMemo(() => {
    const opts = {
      origin: typeof window !== 'undefined' ? window.location.origin : '',
      workspaceId: effectiveWorkspaceId,
      token: mtDraft.pushToken?.trim() || 'GANTI_TOKEN_RAHASIA_ANDA',
      wanInterface: mtDraft.wanInterface || 'ether1',
      intervalSeconds: pushInterval,
      includeCheckCertNo: pushCheckCertNo,
      enableRemoteCommands: pushEnableExec,
    };
    if (pushScriptTab === 'body') return buildPushAgentBody(opts);
    if (pushScriptTab === 'scheduler') return buildPushSchedulerCommand(pushInterval);
    return buildPushTerminalInstaller(opts);
  }, [
    effectiveWorkspaceId,
    mtDraft.pushToken,
    mtDraft.wanInterface,
    pushInterval,
    pushCheckCertNo,
    pushEnableExec,
    pushScriptTab,
  ]);

  // Telegram draft
  const [tgToken, setTgToken] = useState(config.telegram.botToken);
  const [tgChatId, setTgChatId] = useState(config.telegram.chatId);
  const [tgOnTicket, setTgOnTicket] = useState(config.telegram.notifyOnTicket);
  const [testingTg, setTestingTg] = useState(false);

  // Push Notification permission state
  const [notifPerm, setNotifPerm] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  // Restore file input
  const [restoreJsonFile, setRestoreJsonFile] = useState<File | null>(null);
  const [backingUp, setBackingUp] = useState(false);

  const readFileAsDataUrl = (file: File) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
      reader.readAsDataURL(file);
    });

  const handleSyncApkIconNow = async (sourceLogoUrl?: string, targetAppName?: string) => {
    const src = (sourceLogoUrl ?? logoUrl).trim();
    const name = (targetAppName ?? appName).trim() || config.appName;
    if (!src) {
      notify('warning', 'Upload logo terlebih dahulu sebelum menyinkronkan ikon APK.');
      return;
    }
    setSyncingApkIcon(true);
    try {
      const res = await syncPwaBrandingToServer(name, src, sessionToken);
      const nextMode = res.mode || 'server';
      if (res.meta) {
        setApkIconState({
          mode: nextMode,
          hasCustomIcons: Boolean(res.meta.hasCustomIcons),
          version: Number(res.meta.version) || Date.now(),
        });
        applyClientHeadBranding(name, src, nextMode === 'server' ? res.meta.version : undefined);
      }
      if (nextMode === 'local') {
        notify(
          'success',
          'Logo aktif untuk tampilan aplikasi, favicon, iOS & splash screen! (Mode hosting statis).'
        );
      } else {
        notify(
          'success',
          'Ikon APK/PWA di server sudah diperbarui! Jika ikon lama masih muncul di HP, hapus lalu Install ulang.'
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyinkronkan ikon APK.';
      setApkIconState((prev) => ({ ...prev, error: msg }));
      notify('error', msg);
    } finally {
      setSyncingApkIcon(false);
    }
  };

  const handleDownloadIconAsset = async (kind: '192' | '512' | 'apple') => {
    const src = logoUrl.trim();
    if (!src) return;
    try {
      await downloadGeneratedPwaIcon(src, kind);
      notify('success', `Ikon PNG ${kind === 'apple' ? '180px (iOS)' : `${kind}px`} berhasil diunduh.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal membuat file ikon PNG.');
    }
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingLogo(true);
    try {
      const [compressedDataUrl, originalDataUrl] = await Promise.all([
        compressImageToDataUrl(file, 256, 140000),
        readFileAsDataUrl(file).catch(() => ''),
      ]);
      setLogoUrl(compressedDataUrl);
      onUpdateConfig({ logoUrl: compressedDataUrl });
      const approxKb = Math.max(1, Math.round((compressedDataUrl.length * 0.75) / 1024));

      // Push crisp 512/192/maskable/apple-touch PNG icons straight to server manifest (or local fallback on 405)
      try {
        const res = await syncPwaBrandingToServer(
          appName.trim() || config.appName,
          originalDataUrl || compressedDataUrl,
          sessionToken
        );
        const nextMode = res.mode || 'server';
        if (res.meta) {
          setApkIconState({
            mode: nextMode,
            hasCustomIcons: Boolean(res.meta.hasCustomIcons),
            version: Number(res.meta.version) || Date.now(),
          });
          applyClientHeadBranding(
            appName.trim() || config.appName,
            compressedDataUrl,
            nextMode === 'server' ? res.meta.version : undefined
          );
        }
        if (nextMode === 'local') {
          notify(
            'success',
            `Logo berhasil diperbarui (${approxKb} KB) & aktif di aplikasi, favicon, dan splash screen!`
          );
        } else {
          notify(
            'success',
            `Logo & ikon APK diperbarui (${approxKb} KB)! Hapus ikon lama di layar HP lalu Install ulang agar langsung berubah.`
          );
        }
      } catch (syncErr) {
        const syncMsg = syncErr instanceof Error ? syncErr.message : 'Sinkronisasi ikon APK gagal.';
        setApkIconState((prev) => ({ ...prev, error: syncMsg }));
        notify('warning', `Logo tersimpan (${approxKb} KB), tapi ikon APK gagal disinkronkan: ${syncMsg}`);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengunggah file logo.');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleRemoveLogo = async () => {
    setLogoUrl('');
    onUpdateConfig({ logoUrl: '' });
    try {
      const res = await syncPwaBrandingToServer(
        appName.trim() || config.appName,
        '',
        sessionToken,
        { clearLogo: true }
      );
      if (res.meta) {
        setApkIconState({
          mode: res.mode || 'local',
          hasCustomIcons: false,
          version: Number(res.meta.version) || Date.now(),
        });
      }
    } catch {
      // ignore
    }
    notify('info', 'Logo dihapus. Menggunakan ikon default aplikasi.');
  };

  const handleSaveBranding = async () => {
    if (!appName.trim()) {
      notify('error', 'Nama aplikasi tidak boleh kosong.');
      return;
    }
    const trimmedPublicLogo = publicLogoUrl.trim();
    if (trimmedPublicLogo && !trimmedPublicLogo.startsWith('https://')) {
      notify('error', 'URL Logo Publik harus diawali https:// (atau kosongkan).');
      return;
    }
    onUpdateConfig({
      appName: appName.trim(),
      logoUrl,
      publicLogoUrl: trimmedPublicLogo,
    });
    if (logoUrl.trim()) {
      await handleSyncApkIconNow(logoUrl, appName.trim());
    } else {
      notify('success', 'Identitas bisnis disimpan & disinkronkan.');
    }
  };

  const handleSavePayment = () => {
    const trimmedQris = staticQris.replace(/\r?\n/g, '').trim();
    if (trimmedQris) {
      const check = validateStaticQris(trimmedQris);
      if (!check.valid) {
        notify('error', `QRIS statis tidak valid: ${check.reason}`);
        return;
      }
    }
    onUpdateConfig({
      payment: {
        bankName: bankName.trim(),
        bankAcc: bankAcc.trim(),
        bankAn: bankAn.trim(),
        walletName: walletName.trim(),
        walletNum: walletNum.trim(),
        staticQris: trimmedQris,
        merchantCity: merchantCity.trim() || 'INDONESIA',
      },
    });
    notify(
      'success',
      trimmedQris
        ? 'Rekening & QRIS statis asli tersimpan! Semua invoice otomatis memakai nominal dinamis.'
        : 'Informasi rekening pembayaran disimpan.'
    );
  };

  const handleChangePassword = async () => {
    if (newPassword.trim().length < 4) {
      notify('error', 'Sandi baru minimal 4 karakter.');
      return;
    }
    setSavingPass(true);
    try {
      const resp = await authorizedFetch('/api/auth/change-admin-password', sessionToken, {
        method: 'POST',
        body: JSON.stringify({ oldPassword, newPassword }),
      });
      const json = await resp.json();
      if (!resp.ok || !json.success) {
        throw new Error(json.error || 'Gagal memperbarui sandi admin.');
      }
      setOldPassword('');
      setNewPassword('');
      notify('success', 'Sandi otorisasi admin berhasil diperbarui!');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memperbarui sandi.');
    } finally {
      setSavingPass(false);
    }
  };

  const handleEnrollBiometric = async () => {
    if (!isWebAuthnSupported()) {
      notify('error', 'Perangkat atau browser ini tidak mendukung Face ID / Sidik Jari.');
      return;
    }
    setEnrollingBio(true);
    try {
      const userObj = {
        uid: firebaseUser?.uid || 'local-admin',
        email: firebaseUser?.email || 'admin@gunzbilling.local',
        displayName: firebaseUser?.displayName || config.appName || 'Admin GUNZ',
      };
      const meta = await enrollBiometricPasskey(userObj);
      setBiometricMeta(meta);
      if (firebaseUser) {
        await setDoc(
          doc(db, 'users', firebaseUser.uid),
          {
            uid: firebaseUser.uid,
            email: firebaseUser.email || '',
            biometricEnabled: true,
            biometricCredentialId: meta.credentialId,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      }
      notify('success', 'Face ID / Sidik Jari berhasil didaftarkan untuk login cepat!');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mendaftarkan biometrik.');
    } finally {
      setEnrollingBio(false);
    }
  };

  const handleClearBiometric = () => {
    clearBiometricPasskey();
    setBiometricMeta(null);
    notify('info', 'Kredensial Face ID / Sidik Jari pada perangkat ini dihapus.');
  };

  const handleAddPackage = () => {
    const priceNum = Number(pkgPrice);
    if (!pkgName.trim() || Number.isNaN(priceNum) || priceNum <= 0) {
      notify('error', 'Isi nama paket dan harga yang valid.');
      return;
    }
    const newPkg: PackagePlan = {
      name: pkgName.trim(),
      price: priceNum,
      maxDownload: pkgDown.trim() || '20M',
      maxUpload: '10M',
    };
    onUpdateConfig((prev) => ({
      ...prev,
      packages: [...prev.packages, newPkg],
    }));
    setPkgName('');
    setPkgPrice('');
    notify('success', `Paket "${newPkg.name}" ditambahkan.`);
  };

  const handleDeletePackage = (idx: number) => {
    onUpdateConfig((prev) => ({
      ...prev,
      packages: prev.packages.filter((_, i) => i !== idx),
    }));
    notify('info', 'Paket layanan dihapus.');
  };

  const handleSaveMikrotik = async () => {
    const cleanedHost = mtDraft.host
      .trim()
      .replace(/^https?:\/\//i, '')
      .replace(/\/.*$/, '');
    const nextDraft = {
      ...mtDraft,
      host: cleanedHost,
      pushToken: (mtDraft.pushToken || '').trim(),
    };
    setMtDraft(nextDraft);
    onUpdateConfig({ mikrotik: nextDraft });
    try {
      await authorizedFetch('/api/mikrotik/push-token', sessionToken, {
        method: 'POST',
        body: JSON.stringify({ token: nextDraft.pushToken }),
      });
    } catch {
      // non-fatal; also synced on telemetry poll
    }
    notify('success', 'Konfigurasi MikroTik berhasil disimpan.');
  };

  const handleGeneratePushToken = async () => {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    const token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    const nextDraft = { ...mtDraft, pushToken: token };
    setMtDraft(nextDraft);
    onUpdateConfig({ mikrotik: nextDraft });
    try {
      await authorizedFetch('/api/mikrotik/push-token', sessionToken, {
        method: 'POST',
        body: JSON.stringify({ token }),
      });
    } catch {
      // ignore
    }
    notify('success', 'Token rahasia Push Agent baru dibuat & disimpan.');
  };

  const handleClearPushCommands = async () => {
    try {
      const resp = await authorizedFetch('/api/mikrotik/push-commands/clear', sessionToken, {
        method: 'POST',
      });
      const json = await resp.json();
      if (resp.ok && json.success) {
        notify('info', json.message || 'Antrean perintah dikosongkan.');
        fetchPushStatus();
      }
    } catch {
      notify('error', 'Gagal mengosongkan antrean perintah.');
    }
  };

  const handleSelectMtMode = (mode: 'rest' | 'api' | 'push') => {
    setMtTestResult(null);
    setMtDraft((p) => {
      let nextPort = p.port;
      if (mode === 'rest') nextPort = p.useTls ? 443 : 80;
      else if (mode === 'api') nextPort = p.useTls ? 8729 : 8728;
      return { ...p, mode, port: nextPort };
    });
    if (mode === 'rest') setShowRestGuide(true);
  };

  const handleToggleMtTls = (useTls: boolean) => {
    setMtDraft((p) => {
      let nextPort = p.port;
      if (p.mode === 'rest' && (p.port === 80 || p.port === 443)) {
        nextPort = useTls ? 443 : 80;
      } else if (p.mode === 'api' && (p.port === 8728 || p.port === 8729)) {
        nextPort = useTls ? 8729 : 8728;
      }
      return { ...p, useTls, port: nextPort };
    });
  };

  const handleTestMikrotik = async () => {
    setTestingMt(true);
    setMtTestResult(null);
    try {
      const resp = await authorizedFetch('/api/mikrotik/test', sessionToken, {
        method: 'POST',
        body: JSON.stringify({ config: mtDraft }),
      });
      const json = await resp.json();
      if (!resp.ok || !json.success) {
        throw new Error(json.error || 'Gagal menghubungi router MikroTik.');
      }
      const tele = json.telemetry;
      if (Array.isArray(tele?.interfaces) && tele.interfaces.length > 0) {
        setMtInterfaces(tele.interfaces);
      }
      setMtTestResult({
        ok: true,
        message: json.message || 'Koneksi MikroTik berhasil!',
        boardName: tele?.boardName,
        version: tele?.version,
        cpu: tele?.cpu,
        mem: tele?.mem,
        uptime: tele?.uptime,
        latencyMs: tele?.latencyMs,
        onlineCount: Array.isArray(tele?.onlineUsers) ? tele.onlineUsers.length : undefined,
        queueCount: Array.isArray(tele?.simpleQueues) ? tele.simpleQueues.length : undefined,
      });
      notify('success', json.message || 'Koneksi MikroTik berhasil!');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Koneksi MikroTik gagal.';
      setMtTestResult({ ok: false, message: msg });
      notify('error', msg);
    } finally {
      setTestingMt(false);
    }
  };

  const handleDetectInterfaces = async () => {
    if (!mtDraft.host.trim() || !mtDraft.username.trim()) {
      notify('warning', 'Isi Host dan Username API terlebih dahulu.');
      return;
    }
    setLoadingInterfaces(true);
    try {
      const resp = await authorizedFetch('/api/mikrotik/interfaces', sessionToken, {
        method: 'POST',
        body: JSON.stringify({ config: mtDraft }),
      });
      const json = await resp.json();
      if (!resp.ok || !json.success) {
        throw new Error(json.error || 'Gagal membaca interface router.');
      }
      const list = Array.isArray(json.interfaces) ? json.interfaces : [];
      setMtInterfaces(list);
      if (list.length > 0) {
        notify('success', `Terdeteksi ${list.length} interface dari router.`);
      } else {
        notify('info', 'Tidak ada interface yang dikembalikan router.');
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal membaca daftar interface.');
    } finally {
      setLoadingInterfaces(false);
    }
  };

  const handleCopySnippet = (key: string, text: string, label: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedSnippet(key);
    notify('success', `${label} disalin ke clipboard.`);
    window.setTimeout(() => setCopiedSnippet((prev) => (prev === key ? null : prev)), 2000);
  };

  const handleCopyPushScript = () => {
    const label =
      pushScriptTab === 'body'
        ? 'Isi Script Push Agent (GUI)'
        : pushScriptTab === 'scheduler'
        ? 'Perintah Scheduler MikroTik'
        : 'Installer Push NAT Lengkap';
    handleCopySnippet('push-script', generatedPushScript, label);
  };

  const handleSaveTelegram = () => {
    onUpdateConfig({
      telegram: {
        botToken: tgToken.trim(),
        chatId: tgChatId.trim(),
        notifyOnTicket: tgOnTicket,
      },
    });
    notify('success', 'Pengaturan Bot Telegram disimpan.');
  };

  const handleTestTelegram = async () => {
    if (!tgToken.trim() || !tgChatId.trim()) {
      notify('error', 'Isi Bot Token & Chat ID terlebih dahulu.');
      return;
    }
    setTestingTg(true);
    try {
      const resp = await authorizedFetch('/api/telegram/send', sessionToken, {
        method: 'POST',
        body: JSON.stringify({
          token: tgToken.trim(),
          chatId: tgChatId.trim(),
          message: `✅ <b>TEST NOTIFIKASI ${config.appName}</b>\nIntegrasi Telegram Bot aktif & siap mengirim notifikasi tiket gangguan!`,
        }),
      });
      const json = await resp.json();
      if (!resp.ok || !json.success) throw new Error(json.error || 'Gagal mengirim pesan.');
      notify('success', 'Pesan uji coba berhasil dikirim ke Telegram!');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal tes bot Telegram.');
    } finally {
      setTestingTg(false);
    }
  };

  const handleRequestPushPermission = async () => {
    if (typeof Notification === 'undefined') {
      notify('error', 'Browser ini tidak mendukung Web Push Notification.');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setNotifPerm(result);
      if (result === 'granted') {
        notify('success', 'Notifikasi Push Browser diaktifkan untuk peringatan kuota!');
      } else {
        notify('warning', 'Izin notifikasi belum diberikan.');
      }
    } catch {
      notify('error', 'Gagal meminta izin notifikasi.');
    }
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      config,
      clients,
      tickets,
      expenses,
      odps,
      gisClients,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Backup_${config.appName.replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify('success', 'Backup JSON berhasil diunduh ke perangkat.');
  };

  const handleRestoreJson = async () => {
    if (!restoreJsonFile) {
      notify('error', 'Pilih file .json terlebih dahulu.');
      return;
    }
    try {
      const text = await restoreJsonFile.text();
      const parsed = JSON.parse(text);
      await onImportJsonWorkspace(parsed);
      setRestoreJsonFile(null);
      notify('success', 'Data JSON berhasil di-restore ke workspace!');
    } catch {
      notify('error', 'Format file JSON tidak valid.');
    }
  };

  const themes: Array<{ id: ThemeName; label: string; dot: string; cardCls: string }> = [
    { id: 'default', label: 'Azure', dot: 'bg-gradient-to-br from-blue-500 to-cyan-400', cardCls: 'border-blue-400 bg-gradient-to-br from-sky-50 to-white text-blue-950' },
    { id: 'enterprise', label: 'Indigo', dot: 'bg-gradient-to-br from-indigo-500 to-pink-500', cardCls: 'border-indigo-400 bg-gradient-to-br from-indigo-50 to-fuchsia-50 text-indigo-950' },
    { id: 'emerald', label: 'Mint', dot: 'bg-gradient-to-br from-emerald-500 to-sky-400', cardCls: 'border-emerald-400 bg-gradient-to-br from-emerald-50 to-teal-50 text-emerald-950' },
    { id: 'cyberpunk', label: 'Cyber', dot: 'bg-gradient-to-br from-pink-500 to-cyan-400', cardCls: 'border-pink-500 bg-zinc-900 text-white' },
    { id: 'luxury', label: 'Gold', dot: 'bg-gradient-to-br from-amber-400 to-orange-500', cardCls: 'border-amber-500 bg-slate-900 text-white' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl sm:text-3xl font-black">Pengaturan Inti &amp; Integrasi</h2>
        <p className="text-sm theme-text-muted mt-1 font-medium">
          Kelola identitas, pembayaran, tema &amp; mode gelap otomatis, biometrik, MikroTik API, dan backup cloud.
        </p>
      </div>

      {/* Row 1: Branding, Payment, Theme & Auto Dark, Security & Biometric */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
        {/* Branding */}
        <div className="theme-card border theme-border p-6 rounded-[1.5rem] space-y-4">
          <h3 className="font-bold text-base border-b theme-border pb-3 flex items-center gap-2">
            <IdCard className="w-4 h-4 text-[var(--primary)]" /> Branding Bisnis
          </h3>
          <div>
            <label className="block text-xs font-bold uppercase theme-text-muted mb-1.5">
              Nama Aplikasi
            </label>
            <input
              type="text"
              value={appName}
              onChange={(e) => setAppName(e.target.value)}
              className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase theme-text-muted mb-1.5">
              Logo Aplikasi (Upload Gambar)
            </label>
            <input
              ref={logoInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              onChange={handleLogoFileChange}
              className="hidden"
            />
            <div className="flex items-center gap-3 p-2.5 rounded-xl border border-dashed theme-border bg-slate-100/70 dark:bg-slate-900/60">
              <BrandLogo
                logoUrl={logoUrl}
                alt="Preview Logo"
                className="w-12 h-12 rounded-xl"
                imgClassName="p-0.5 object-contain border theme-border bg-white dark:bg-slate-950"
                fallback={
                  <div className="w-12 h-12 rounded-xl bg-blue-600/10 text-blue-500 border border-blue-500/20 flex items-center justify-center shrink-0">
                    <Wifi className="w-5 h-5" />
                  </div>
                }
              />
              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={uploadingLogo}
                    onClick={() => logoInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-lg bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingLogo ? 'Memproses...' : logoUrl ? 'Ganti Logo' : 'Upload Logo'}
                  </button>
                  {logoUrl && (
                    <button
                      type="button"
                      onClick={handleRemoveLogo}
                      className="px-2.5 py-1.5 rounded-lg border border-rose-500/30 text-rose-500 hover:bg-rose-500/10 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" /> Hapus
                    </button>
                  )}
                </div>
                <p className="text-[10px] theme-text-muted leading-tight">
                  PNG/JPG/WebP/SVG · Otomatis disinkronkan ke <strong>ikon APK/PWA</strong> &amp; favicon.
                </p>
              </div>
            </div>

            {/* Live Server / Local APK Icon Preview & Status */}
            <div className="mt-2 p-2.5 rounded-xl border theme-border bg-slate-50/80 dark:bg-slate-900/50 space-y-2">
              <div className="flex items-center gap-3">
                <BrandLogo
                  logoUrl={
                    apkIconState.mode === 'server' && apkIconState.version
                      ? `/api/pwa/icon-192.png?v=${apkIconState.version}`
                      : logoUrl || '/pwa-192x192.png'
                  }
                  alt="Ikon APK aktif"
                  className="w-10 h-10 rounded-xl"
                  imgClassName="border theme-border bg-white object-contain p-0.5 shrink-0"
                  fallback={
                    <img
                      src="/pwa-192x192.png"
                      alt="Ikon default"
                      className="w-10 h-10 rounded-xl border theme-border bg-white object-contain p-0.5 shrink-0"
                    />
                  }
                />
                <div className="flex-1 min-w-0">
                  <p
                    className={`text-[11px] font-bold flex items-center gap-1 ${
                      apkIconState.error
                        ? 'text-rose-500'
                        : apkIconState.mode === 'server' && apkIconState.hasCustomIcons
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : apkIconState.mode === 'local' && logoUrl
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {apkIconState.error ? (
                      <>Gagal sinkron ke APK</>
                    ) : apkIconState.mode === 'server' && apkIconState.hasCustomIcons ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> Ikon APK Aktif (Custom)
                      </>
                    ) : apkIconState.mode === 'local' && logoUrl ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> Aktif di App, Favicon &amp; Splash
                      </>
                    ) : (
                      <>Masih Menggunakan Ikon Default</>
                    )}
                  </p>
                  <p className="text-[10px] theme-text-muted leading-tight mt-0.5">
                    {apkIconState.error
                      ? apkIconState.error
                      : apkIconState.mode === 'local'
                      ? 'Hosting statis tidak menerima upload ikon server langsung. Logo sudah dipakai di tampilan, tab, iOS & splash screen.'
                      : 'Android/Samsung menyimpan ikon di APK lama. Hapus aplikasi lama di layar HP lalu Install App lagi agar ikon berganti.'}
                  </p>
                </div>
                {logoUrl && (
                  <button
                    type="button"
                    disabled={syncingApkIcon || uploadingLogo}
                    onClick={() => handleSyncApkIconNow()}
                    className="px-2.5 py-1.5 rounded-lg border theme-border bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-[10px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3 h-3 ${syncingApkIcon ? 'animate-spin' : ''}`} />
                    Sync
                  </button>
                )}
              </div>

              {apkIconState.mode === 'local' && logoUrl && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t theme-border">
                  <span className="text-[10px] theme-text-muted font-semibold mr-1">
                    Unduh paket PNG:
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDownloadIconAsset('192')}
                    className="px-2 py-1 rounded-md border theme-border bg-white dark:bg-slate-800 text-[10px] font-bold inline-flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    <Download className="w-3 h-3" /> 192px
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadIconAsset('512')}
                    className="px-2 py-1 rounded-md border theme-border bg-white dark:bg-slate-800 text-[10px] font-bold inline-flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    <Download className="w-3 h-3" /> 512px
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadIconAsset('apple')}
                    className="px-2 py-1 rounded-md border theme-border bg-white dark:bg-slate-800 text-[10px] font-bold inline-flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    <Download className="w-3 h-3" /> iOS 180px
                  </button>
                </div>
              )}
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">
              URL Logo Publik HTTPS (opsional)
            </label>
            <input
              type="url"
              value={publicLogoUrl}
              onChange={(e) => setPublicLogoUrl(e.target.value)}
              placeholder="https://domain-anda.com/logo.png"
              maxLength={500}
              className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-xs focus:outline-none"
            />
            <p className="text-[10px] theme-text-muted mt-1 leading-tight">
              Agar logo bisnis ikut tampil saat pelanggan membuka halaman tagihan publik di HP lain.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSaveBranding}
            className="py-2.5 w-full rounded-xl bg-[var(--primary)] text-white text-sm font-bold hover:opacity-90 shadow cursor-pointer"
          >
            Simpan Identitas
          </button>
        </div>

        {/* Payment */}
        <div className="theme-card border theme-border p-6 rounded-[1.5rem] space-y-3">
          <h3 className="font-bold text-base border-b theme-border pb-3 flex items-center gap-2">
            <Wallet className="w-4 h-4 text-emerald-500" /> Rekening Tagihan
          </h3>
          <div>
            <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">
              Bank Utama
            </label>
            <input
              type="text"
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              className="w-full p-2 border theme-border rounded-lg bg-slate-100 dark:bg-slate-900 text-sm focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">
                No. Rekening
              </label>
              <input
                type="text"
                value={bankAcc}
                onChange={(e) => setBankAcc(e.target.value)}
                className="w-full p-2 border theme-border rounded-lg bg-slate-100 dark:bg-slate-900 text-sm focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">
                Atas Nama
              </label>
              <input
                type="text"
                value={bankAn}
                onChange={(e) => setBankAn(e.target.value)}
                className="w-full p-2 border theme-border rounded-lg bg-slate-100 dark:bg-slate-900 text-sm focus:outline-none"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">
                E-Wallet
              </label>
              <input
                type="text"
                value={walletName}
                onChange={(e) => setWalletName(e.target.value)}
                className="w-full p-2 border theme-border rounded-lg bg-slate-100 dark:bg-slate-900 text-sm focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">
                No. HP / WA Admin
              </label>
              <input
                type="text"
                value={walletNum}
                onChange={(e) => setWalletNum(e.target.value)}
                className="w-full p-2 border theme-border rounded-lg bg-slate-100 dark:bg-slate-900 text-sm focus:outline-none"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={handleSavePayment}
            className="py-2.5 w-full rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 shadow cursor-pointer"
          >
            Simpan Rekening
          </button>
        </div>

        {/* UI Theme + Auto Dark Mode */}
        <div className="theme-card border theme-border p-6 rounded-[1.5rem] space-y-4">
          <h3 className="font-bold text-base border-b theme-border pb-3 flex items-center gap-2">
            <Palette className="w-4 h-4 text-pink-500" /> Tema UI &amp; Mode Gelap
          </h3>
          <div className="grid grid-cols-2 gap-2.5">
            {themes.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  onUpdateConfig({ theme: t.id });
                  notify('success', `Tema ${t.label} diaktifkan.`);
                }}
                className={`p-2.5 rounded-xl border text-left text-xs font-bold shadow-sm hover:scale-[1.03] transition-transform cursor-pointer ${
                  t.cardCls
                } ${config.theme === t.id ? 'ring-2 ring-blue-500' : ''}`}
              >
                {t.label}
                <span className={`w-3 h-3 rounded-full ${t.dot} block mt-1.5`} />
              </button>
            ))}
          </div>

          <div className="border-t theme-border pt-3 space-y-2.5">
            <label className="flex items-center justify-between gap-2 text-xs font-bold cursor-pointer">
              <span className="flex items-center gap-1.5">
                <MoonStar className="w-4 h-4 text-indigo-400" /> Mode Gelap Otomatis (18:00–06:00)
              </span>
              <input
                type="checkbox"
                checked={config.autoDarkMode}
                onChange={(e) => onUpdateConfig({ autoDarkMode: e.target.checked })}
                className="w-4 h-4 accent-indigo-600 cursor-pointer"
              />
            </label>
            <button
              type="button"
              onClick={onToggleManualDark}
              className="w-full py-2 rounded-xl border theme-border text-xs font-bold hover:bg-slate-500/10 cursor-pointer"
            >
              Mode Saat Ini: {isDarkActive ? 'Gelap (Dark)' : 'Terang (Light)'} · Ubah Manual
            </button>
          </div>
        </div>

        {/* Security & Biometric */}
        <div className="theme-card border theme-border p-6 rounded-[1.5rem] space-y-3">
          <h3 className="font-bold text-base border-b theme-border pb-3 flex items-center gap-2">
            <Lock className="w-4 h-4 text-rose-500" /> Keamanan &amp; Biometrik
          </h3>
          <div>
            <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">
              Sandi Lama
            </label>
            <input
              type="password"
              value={oldPassword}
              onChange={(e) => setOldPassword(e.target.value)}
              autoComplete="current-password"
              className="w-full p-2 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">
              Sandi Baru
            </label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
              className="w-full p-2 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm focus:outline-none"
            />
          </div>
          <button
            type="button"
            disabled={savingPass}
            onClick={handleChangePassword}
            className="py-2 w-full rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 shadow cursor-pointer disabled:opacity-60"
          >
            {savingPass ? 'Menyimpan...' : 'Update Sandi Admin'}
          </button>

          <div className="border-t theme-border pt-3 space-y-2">
            <p className="text-[11px] font-bold uppercase theme-text-muted flex items-center gap-1.5">
              <Fingerprint className="w-3.5 h-3.5 text-emerald-500" /> Face ID / Sidik Jari (WebAuthn)
            </p>
            {biometricMeta ? (
              <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs">
                <span className="font-bold text-emerald-500 truncate">
                  Aktif: {biometricMeta.displayName}
                </span>
                <button
                  type="button"
                  onClick={handleClearBiometric}
                  className="text-rose-400 hover:text-rose-500 font-bold shrink-0 cursor-pointer"
                >
                  Hapus
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={enrollingBio}
                onClick={handleEnrollBiometric}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Fingerprint className="w-4 h-4" />
                {enrollingBio ? 'Mendaftarkan...' : 'Daftarkan Face ID / Sidik Jari'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Row 1.5: Real Static QRIS -> Dynamic Converter */}
      <div className="theme-card border theme-border p-5 sm:p-6 rounded-2xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b theme-border pb-3">
          <div>
            <h3 className="font-bold text-base flex items-center gap-2">
              <QrCode className="w-5 h-5 text-[var(--primary)]" />
              Konversi QRIS Statis Asli ke Nominal Dinamis
            </h3>
            <p className="text-xs theme-text-muted mt-0.5">
              Tempel string EMVCo dari QRIS statis merchant Anda (berawalan 000201) agar setiap invoice PDF &amp; portal otomatis mengunci nominal tagihan dan checksum CRC16 resmi.
            </p>
          </div>
          <span
            className={`text-xs font-semibold flex items-center gap-1.5 ${
              qrisValidation.valid
                ? 'text-emerald-600 dark:text-emerald-400'
                : staticQris.trim()
                ? 'text-rose-600 dark:text-rose-400'
                : 'theme-text-muted'
            }`}
          >
            {qrisValidation.valid ? (
              <>
                <CheckCircle2 className="w-4 h-4" /> CRC16 Valid
              </>
            ) : staticQris.trim() ? (
              <>
                <AlertCircle className="w-4 h-4" /> Format Tidak Valid
              </>
            ) : (
              'Mode Fallback EMVCo'
            )}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-8 space-y-3">
            <div>
              <label className="block text-xs font-semibold theme-text-muted mb-1.5">
                String QRIS Statis Merchant (EMVCo Raw Payload)
              </label>
              <textarea
                rows={3}
                value={staticQris}
                onChange={(e) => setStaticQris(e.target.value)}
                placeholder="Tempel teks hasil scan QRIS statis Anda di sini (cth: 00020101021126610014COM.GO-JEK.WWW...6304XXXX)"
                className="w-full p-3 border theme-border rounded-xl bg-slate-50 dark:bg-slate-900/70 text-xs font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold theme-text-muted mb-1">
                  Kota Merchant (Fallback)
                </label>
                <input
                  type="text"
                  value={merchantCity}
                  onChange={(e) => setMerchantCity(e.target.value)}
                  placeholder="Contoh: MALANG"
                  className="w-full p-2.5 border theme-border rounded-xl bg-slate-50 dark:bg-slate-900/70 text-xs focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold theme-text-muted mb-1">
                  Uji Nominal Konversi (Rp)
                </label>
                <input
                  type="number"
                  min={1000}
                  step={5000}
                  value={qrisTestAmount}
                  onChange={(e) => setQrisTestAmount(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full p-2.5 border theme-border rounded-xl bg-slate-50 dark:bg-slate-900/70 text-xs font-mono tabular-nums focus:outline-none"
                />
              </div>
            </div>

            {staticQris.trim() && (
              <div
                className={`p-3 rounded-xl border text-xs ${
                  qrisValidation.valid
                    ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/25 text-rose-700 dark:text-rose-300'
                }`}
              >
                {qrisValidation.valid ? (
                  <div className="space-y-0.5">
                    <p className="font-bold">
                      Merchant terdeteksi: {qrisValidation.merchantName || '-'} · {qrisValidation.merchantCity || '-'}
                    </p>
                    <p className="text-[11px] opacity-90 font-mono">
                      Tipe asal: {qrisValidation.isStatic ? 'Statis (11) → dikonversi ke Dinamis (12)' : 'Dinamis (12)'}
                      {qrisValidation.nmid ? ` · ID: ${qrisValidation.nmid}` : ''}
                    </p>
                  </div>
                ) : (
                  <p className="font-semibold">{qrisValidation.reason}</p>
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleSavePayment}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                Simpan QRIS &amp; Rekening
              </button>
              {staticQris.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    setStaticQris('');
                    onUpdateConfig({
                      payment: {
                        ...config.payment,
                        staticQris: '',
                      },
                    });
                    notify('info', 'QRIS statis dihapus, kembali ke mode fallback.');
                  }}
                  className="px-4 py-2.5 rounded-xl border theme-border text-xs font-semibold hover:bg-slate-500/10 cursor-pointer whitespace-nowrap"
                >
                  Hapus QRIS Statis
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-4 flex flex-col items-center justify-center p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border theme-border text-center">
            {qrisValidation.valid ? (
              <>
                <canvas
                  ref={qrisPreviewRef}
                  className="w-40 h-40 rounded-lg border border-slate-200 bg-white p-1.5"
                />
                <p className="text-xs font-bold mt-2.5 tabular-nums text-[var(--primary)]">
                  Preview: {formatRupiah(qrisTestAmount)}
                </p>
                <p className="text-[11px] theme-text-muted mt-0.5">
                  Siap dipindai e-Wallet &amp; m-Banking Indonesia
                </p>
              </>
            ) : (
              <div className="py-8 space-y-2">
                <QrCode className="w-10 h-10 mx-auto theme-text-muted opacity-50" />
                <p className="text-xs font-semibold theme-text-muted">
                  Tempel QRIS statis yang valid untuk melihat preview dinamis
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Row 2: MikroTik API Integration & Push Quota Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 theme-card border theme-border p-6 rounded-[1.5rem] space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b theme-border pb-3">
            <div>
              <h3 className="font-bold text-lg flex items-center gap-2">
                <Router className="w-5 h-5 text-blue-500" /> Integrasi MikroTik RouterOS API
              </h3>
              <p className="text-xs theme-text-muted mt-0.5">
                Dukung RouterOS v7 REST API (HTTP/HTTPS), Binary API, dan Push Agent NAT.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowRestGuide((v) => !v)}
              className="px-3 py-1.5 rounded-xl border theme-border text-xs font-semibold hover:bg-slate-500/10 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Terminal className="w-3.5 h-3.5 text-blue-500" />
              Panduan CLI v7
              {showRestGuide ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>

          {/* Mode Segmented Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border theme-border">
            {[
              { id: 'rest' as const, label: 'REST API v7', desc: 'HTTP / HTTPS' },
              { id: 'api' as const, label: 'Binary API', desc: 'Port 8728 / 8729' },
              { id: 'push' as const, label: 'Push Agent', desc: 'Aman di balik NAT' },
            ].map((m) => {
              const active = mtDraft.mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleSelectMtMode(m.id)}
                  className={`px-3 py-2 rounded-lg text-left transition cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-slate-800 shadow-sm border theme-border'
                      : 'hover:bg-white/50 dark:hover:bg-slate-800/50 border border-transparent'
                  }`}
                >
                  <div className={`text-xs font-bold ${active ? 'text-blue-600 dark:text-blue-400' : ''}`}>
                    {m.label}
                  </div>
                  <div className="text-[11px] theme-text-muted">{m.desc}</div>
                </button>
              );
            })}
          </div>

          {mtDraft.mode === 'push' ? (
            <div className="space-y-4">
              {/* Live Push Agent Status */}
              <div
                className={`rounded-xl border p-3.5 text-xs space-y-2 ${
                  pushStatus?.active
                    ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30'
                    : 'theme-border bg-slate-50/70 dark:bg-slate-900/50'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        pushStatus?.active ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                      }`}
                    />
                    {pushStatus?.active
                      ? `Router Terhubung (${pushStatus.boardName || 'MikroTik'} · ${pushStatus.version || ''})`
                      : 'Menunggu Sinyal Push dari Router'}
                  </div>
                  <button
                    type="button"
                    onClick={fetchPushStatus}
                    className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" /> Cek Status
                  </button>
                </div>

                {pushStatus?.active && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 tabular-nums">
                    <div className="rounded-lg bg-white/75 dark:bg-slate-900/50 border theme-border px-2.5 py-1.5">
                      <div className="text-[10px] uppercase theme-text-muted">CPU / RAM</div>
                      <div className="font-mono font-bold">
                        {pushStatus.cpu ?? 0}% / {pushStatus.mem ?? 0}%
                      </div>
                    </div>
                    <div className="rounded-lg bg-white/75 dark:bg-slate-900/50 border theme-border px-2.5 py-1.5">
                      <div className="text-[10px] uppercase theme-text-muted">Live Rx / Tx</div>
                      <div className="font-mono font-bold">
                        {((pushStatus.rx || 0) / 1_000_000).toFixed(1)} / {((pushStatus.tx || 0) / 1_000_000).toFixed(1)} Mbps
                      </div>
                    </div>
                    <div className="rounded-lg bg-white/75 dark:bg-slate-900/50 border theme-border px-2.5 py-1.5">
                      <div className="text-[10px] uppercase theme-text-muted">User Aktif</div>
                      <div className="font-mono font-bold">{pushStatus.onlineCount}</div>
                    </div>
                    <div className="rounded-lg bg-white/75 dark:bg-slate-900/50 border theme-border px-2.5 py-1.5">
                      <div className="text-[10px] uppercase theme-text-muted">Simple Queue</div>
                      <div className="font-mono font-bold">{pushStatus.queueCount}</div>
                    </div>
                  </div>
                )}

                {pushStatus?.lastUpdate && (
                  <div className="text-[11px] theme-text-muted tabular-nums">
                    Terakhir diterima: {new Date(pushStatus.lastUpdate).toLocaleTimeString('id-ID')}
                    {' · '}Workspace ID: <code className="font-mono">{effectiveWorkspaceId}</code>
                  </div>
                )}
              </div>

              {/* WAN Interface + Secret Push Token */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-4">
                  <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">
                    WAN Interface
                  </label>
                  <input
                    type="text"
                    value={mtDraft.wanInterface}
                    onChange={(e) => setMtDraft((p) => ({ ...p, wanInterface: e.target.value }))}
                    placeholder="ether1 atau pppoe-out1"
                    className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm font-mono"
                  />
                </div>
                <div className="sm:col-span-8">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-bold uppercase theme-text-muted">
                      Token Rahasia Push Agent
                    </label>
                    <button
                      type="button"
                      onClick={handleGeneratePushToken}
                      className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      Buat Token Acak
                    </button>
                  </div>
                  <input
                    type="text"
                    value={mtDraft.pushToken || ''}
                    onChange={(e) => setMtDraft((p) => ({ ...p, pushToken: e.target.value }))}
                    placeholder="Klik Buat Token Acak untuk keamanan webhook"
                    className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm font-mono"
                  />
                </div>
              </div>

              {/* Script Options */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-semibold theme-text-muted">Interval:</span>
                  {([15, 30, 60] as const).map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setPushInterval(sec)}
                      className={`px-2.5 py-1 rounded-lg font-mono font-bold border cursor-pointer transition ${
                        pushInterval === sec
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'theme-border hover:bg-slate-500/10'
                      }`}
                    >
                      {sec}d
                    </button>
                  ))}
                </div>
                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pushEnableExec}
                    onChange={(e) => setPushEnableExec(e.target.checked)}
                    className="w-4 h-4 accent-blue-600"
                  />
                  Eksekusi isolir &amp; queue otomatis
                </label>
                <label className="flex items-center gap-2 font-semibold cursor-pointer text-amber-700 dark:text-amber-400">
                  <input
                    type="checkbox"
                    checked={pushCheckCertNo}
                    onChange={(e) => setPushCheckCertNo(e.target.checked)}
                    className="w-4 h-4 accent-amber-500"
                  />
                  Sertakan check-certificate=no (RouterOS v6)
                </label>
              </div>

              {/* Script Preview & Tabs */}
              <div className="rounded-xl border theme-border bg-slate-50/70 dark:bg-slate-900/60 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b theme-border">
                  <div className="flex items-center gap-1">
                    {[
                      { id: 'installer' as const, label: 'Installer Terminal' },
                      { id: 'body' as const, label: 'Isi Script (GUI)' },
                      { id: 'scheduler' as const, label: 'Scheduler Saja' },
                    ].map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setPushScriptTab(t.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                          pushScriptTab === t.id
                            ? 'bg-white dark:bg-slate-800 shadow-sm border theme-border text-blue-600 dark:text-blue-400'
                            : 'theme-text-muted hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyPushScript}
                    className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {copiedSnippet === 'push-script' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedSnippet === 'push-script' ? 'Tersalin!' : 'Salin Script'}
                  </button>
                </div>
                <pre className="p-3 bg-slate-950 text-slate-100 font-mono text-[11px] leading-relaxed overflow-x-auto max-h-60">
                  {generatedPushScript}
                </pre>
              </div>

              <p className="text-[11px] theme-text-muted leading-relaxed">
                Cocok untuk <strong>IP Dinamis &amp; CGNAT</strong> (tidak perlu IP publik atau port forwarding).
                Tempel <strong>Installer Terminal</strong> sekali ke Winbox → Terminal. Router otomatis mengirim
                CPU, RAM asli, trafik Rx/Tx live WAN, daftar PPPoE/Hotspot aktif, Simple Queue, dan menjalankan
                perintah isolir/queue setiap <strong>{pushInterval} detik</strong>.
              </p>

              {/* Pending & Recent Remote Commands */}
              {(pushStatus?.pendingCommands.length || 0) > 0 || (pushStatus?.recentDispatched.length || 0) > 0 ? (
                <div className="rounded-xl border theme-border p-3 space-y-2 text-[11px]">
                  {(pushStatus?.pendingCommands.length || 0) > 0 && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-amber-600 dark:text-amber-400">
                          Antrean Pending ({pushStatus?.pendingCommands.length}) — menunggu router mengambil
                        </span>
                        <button
                          type="button"
                          onClick={handleClearPushCommands}
                          className="text-rose-600 dark:text-rose-400 font-semibold hover:underline cursor-pointer"
                        >
                          Kosongkan
                        </button>
                      </div>
                      {pushStatus?.pendingCommands.slice(0, 4).map((item, idx) => (
                        <div key={idx} className="font-mono bg-amber-500/10 rounded px-2 py-1 truncate">
                          {item.command}
                        </div>
                      ))}
                    </div>
                  )}
                  {(pushStatus?.recentDispatched.length || 0) > 0 && (
                    <div className="space-y-1">
                      <div className="font-bold theme-text-muted">Perintah Terakhir Diambil Router:</div>
                      {pushStatus?.recentDispatched.slice(0, 3).map((item, idx) => (
                        <div key={idx} className="font-mono theme-text-muted bg-slate-500/5 rounded px-2 py-1 truncate">
                          [{new Date(item.dispatchedAt).toLocaleTimeString('id-ID')}] {item.command}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          ) : (
            <>
              {/* Host / Port / WAN */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-6">
                  <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">
                    Host / IP Publik / Domain Tunnel
                  </label>
                  <input
                    type="text"
                    value={mtDraft.host}
                    onChange={(e) => setMtDraft((p) => ({ ...p, host: e.target.value }))}
                    placeholder="abc123.sn.mynetname.net atau 103.x.x.x"
                    className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">
                    Port
                  </label>
                  <input
                    type="number"
                    value={mtDraft.port}
                    onChange={(e) =>
                      setMtDraft((p) => ({
                        ...p,
                        port: Number(e.target.value) || (p.mode === 'rest' ? (p.useTls ? 443 : 80) : 8728),
                      }))
                    }
                    className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm font-mono tabular-nums"
                  />
                </div>
                <div className="sm:col-span-4">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-bold uppercase theme-text-muted">
                      WAN Interface
                    </label>
                    <button
                      type="button"
                      disabled={loadingInterfaces}
                      onClick={handleDetectInterfaces}
                      className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <RefreshCw className={`w-3 h-3 ${loadingInterfaces ? 'animate-spin' : ''}`} />
                      Deteksi
                    </button>
                  </div>
                  <input
                    type="text"
                    list="mikrotik-interface-list"
                    value={mtDraft.wanInterface}
                    onChange={(e) => setMtDraft((p) => ({ ...p, wanInterface: e.target.value }))}
                    placeholder="ether1"
                    className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm font-mono"
                  />
                  {mtInterfaces.length > 0 && (
                    <datalist id="mikrotik-interface-list">
                      {mtInterfaces.map((iface) => (
                        <option key={iface} value={iface} />
                      ))}
                    </datalist>
                  )}
                </div>
              </div>

              {/* REST Endpoint Preview */}
              {mtDraft.mode === 'rest' && (
                <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900/70 border theme-border text-xs">
                  <Globe className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                  <span className="theme-text-muted shrink-0">Endpoint:</span>
                  <code className="font-mono text-slate-800 dark:text-slate-200 truncate">{restPreviewUrl}</code>
                </div>
              )}

              {/* Credentials */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">
                    Username API
                  </label>
                  <input
                    type="text"
                    value={mtDraft.username}
                    onChange={(e) => setMtDraft((p) => ({ ...p, username: e.target.value }))}
                    placeholder="api-billing"
                    className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">
                    Password API (Hanya Sesi Ini)
                  </label>
                  <div className="relative">
                    <input
                      type={showMtPass ? 'text' : 'password'}
                      value={mtDraft.password || ''}
                      onChange={(e) => setMtDraft((p) => ({ ...p, password: e.target.value }))}
                      placeholder="Tidak disimpan ke database"
                      className="w-full p-2.5 pr-10 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowMtPass((v) => !v)}
                      aria-label="Tampilkan atau sembunyikan password"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 theme-text-muted hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      {showMtPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              {/* TLS Options */}
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-0.5 text-xs font-semibold">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mtDraft.useTls}
                    onChange={(e) => handleToggleMtTls(e.target.checked)}
                    className="w-4 h-4 accent-blue-600"
                  />
                  Gunakan HTTPS / TLS (SSL)
                </label>
                {mtDraft.useTls && (
                  <label className="flex items-center gap-2 cursor-pointer text-amber-700 dark:text-amber-400">
                    <input
                      type="checkbox"
                      checked={Boolean(mtDraft.allowSelfSignedTls)}
                      onChange={(e) =>
                        setMtDraft((p) => ({ ...p, allowSelfSignedTls: e.target.checked }))
                      }
                      className="w-4 h-4 accent-amber-500"
                    />
                    Izinkan Sertifikat Self-Signed RouterOS
                  </label>
                )}
              </div>
            </>
          )}

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t theme-border">
            <button
              type="button"
              onClick={handleCopyPushScript}
              className="px-3.5 py-2 rounded-xl border theme-border text-xs font-bold hover:bg-slate-500/10 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              {copiedSnippet === 'push-script' ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              Salin Script Push NAT
            </button>
            <div className="flex flex-wrap gap-2">
              {mtDraft.mode !== 'push' && (
                <button
                  type="button"
                  disabled={testingMt}
                  onClick={handleTestMikrotik}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 dark:bg-slate-700 text-white text-xs font-bold hover:opacity-90 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Zap className={`w-3.5 h-3.5 ${testingMt ? 'animate-pulse' : ''}`} />
                  {testingMt ? 'Menguji...' : 'Tes Koneksi'}
                </button>
              )}
              <button
                type="button"
                onClick={handleSaveMikrotik}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
              >
                Simpan MikroTik
              </button>
            </div>
          </div>

          {/* Live Test Diagnostics Banner */}
          {mtTestResult && (
            <div
              className={`rounded-xl border p-3.5 text-xs space-y-2 ${
                mtTestResult.ok
                  ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                  : 'border-rose-200 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/30 text-rose-900 dark:text-rose-200'
              }`}
            >
              <div className="flex items-start gap-2 font-semibold">
                {mtTestResult.ok ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                )}
                <span className="leading-relaxed">{mtTestResult.message}</span>
              </div>
              {mtTestResult.ok && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 tabular-nums">
                  <div className="rounded-lg bg-white/70 dark:bg-slate-900/50 border border-emerald-200/70 dark:border-emerald-800/50 px-2.5 py-1.5">
                    <div className="text-[10px] uppercase opacity-70">Latency</div>
                    <div className="font-bold font-mono">{mtTestResult.latencyMs ?? 0} ms</div>
                  </div>
                  <div className="rounded-lg bg-white/70 dark:bg-slate-900/50 border border-emerald-200/70 dark:border-emerald-800/50 px-2.5 py-1.5">
                    <div className="text-[10px] uppercase opacity-70">CPU / RAM</div>
                    <div className="font-bold font-mono">
                      {mtTestResult.cpu ?? 0}% / {mtTestResult.mem ?? 0}%
                    </div>
                  </div>
                  <div className="rounded-lg bg-white/70 dark:bg-slate-900/50 border border-emerald-200/70 dark:border-emerald-800/50 px-2.5 py-1.5">
                    <div className="text-[10px] uppercase opacity-70">User Aktif</div>
                    <div className="font-bold font-mono">{mtTestResult.onlineCount ?? 0}</div>
                  </div>
                  <div className="rounded-lg bg-white/70 dark:bg-slate-900/50 border border-emerald-200/70 dark:border-emerald-800/50 px-2.5 py-1.5">
                    <div className="text-[10px] uppercase opacity-70">Simple Queue</div>
                    <div className="font-bold font-mono">{mtTestResult.queueCount ?? 0}</div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Expandable RouterOS v7 REST API Setup Guide */}
          {showRestGuide && (
            <div className="rounded-xl border theme-border bg-slate-50/70 dark:bg-slate-900/60 p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h4 className="font-bold flex items-center gap-1.5 text-slate-900 dark:text-slate-100">
                  <Terminal className="w-4 h-4 text-blue-500" />
                  Setup Cepat RouterOS v7 REST API (Terminal Winbox)
                </h4>
                <span className="text-[11px] theme-text-muted">Minimal v7.1+</span>
              </div>

              {[
                {
                  key: 'cli-user',
                  title: '1. Buat Group & User Khusus REST API',
                  code: `/user group add name=rest-api-billing policy=read,write,api,rest-api,test\n/user add name=api-billing group=rest-api-billing password="GantiPasswordKuat123!"`,
                },
                {
                  key: 'cli-ssl',
                  title: '2. Aktifkan HTTPS (www-ssl) dengan Sertifikat Self-Signed',
                  code: `/certificate add name=api-cert common-name=router-api days-valid=3650 key-usage=digital-signature,key-encipherment,tls-server\n/certificate sign api-cert\n/ip service set www-ssl certificate=api-cert port=443 disabled=no`,
                },
                {
                  key: 'cli-http',
                  title: 'Atau Aktifkan HTTP (www) jika lewat VPN / Tunnel Privat',
                  code: `/ip service set www port=80 disabled=no`,
                },
              ].map((item) => (
                <div key={item.key} className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">{item.title}</span>
                    <button
                      type="button"
                      onClick={() => handleCopySnippet(item.key, item.code, item.title)}
                      className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {copiedSnippet === item.key ? (
                        <Check className="w-3 h-3 text-emerald-500" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      {copiedSnippet === item.key ? 'Tersalin' : 'Salin'}
                    </button>
                  </div>
                  <pre className="p-2.5 rounded-lg bg-slate-900 text-slate-100 font-mono text-[11px] overflow-x-auto leading-relaxed">
                    {item.code}
                  </pre>
                </div>
              ))}

              <p className="text-[11px] theme-text-muted leading-relaxed">
                <strong>Catatan NAT / IP Dinamis:</strong> Karena server cloud berjalan di internet, IP lokal seperti{' '}
                <code className="font-mono">192.168.88.1</code> tidak dapat diakses langsung. Gunakan IP Publik statis,
                Cloudflare Tunnel, WireGuard/VPN, atau pilih mode <strong>Push Agent (NAT)</strong>. Jangan lupa aktifkan{' '}
                <em>Izinkan Sertifikat Self-Signed</em> jika memakai sertifikat buatan sendiri di RouterOS.
              </p>
            </div>
          )}
        </div>

        {/* Telegram & Web Push Alert Config */}
        <div className="lg:col-span-5 theme-card border theme-border p-6 rounded-[1.5rem] space-y-4">
          <div className="flex items-center justify-between border-b theme-border pb-3">
            <h3 className="font-bold text-base flex items-center gap-2">
              <Bell className="w-4 h-4 text-sky-500" /> Notifikasi Push &amp; Telegram Bot
            </h3>
            <span className="text-[11px] text-sky-600 dark:text-sky-400 font-semibold">
              Alert Tiket &amp; Sistem
            </span>
          </div>

          <div className="p-3 rounded-xl bg-slate-500/5 border theme-border space-y-2">
            <p className="text-xs theme-text-muted">
              Aktifkan notifikasi browser untuk menerima pembaruan tiket gangguan &amp; status router.
            </p>
            <button
              type="button"
              onClick={handleRequestPushPermission}
              className="w-full py-2 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 border border-sky-500/30 text-xs font-bold hover:bg-sky-600 hover:text-white transition-colors cursor-pointer"
            >
              {notifPerm === 'granted'
                ? 'Push Notifikasi Browser Sudah Aktif'
                : 'Aktifkan Push Notifikasi Browser'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">
                Telegram Bot Token
              </label>
              <input
                type="password"
                value={tgToken}
                onChange={(e) => setTgToken(e.target.value)}
                placeholder="123456:ABC..."
                className="w-full p-2 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">
                Chat ID Admin / Grup
              </label>
              <input
                type="text"
                value={tgChatId}
                onChange={(e) => setTgChatId(e.target.value)}
                placeholder="-100123456789"
                className="w-full p-2 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-xs font-mono"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-4 text-xs font-semibold">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={tgOnTicket}
                onChange={(e) => setTgOnTicket(e.target.checked)}
                className="accent-sky-500"
              />
              Alert Tiket Baru
            </label>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleSaveTelegram}
              className="flex-1 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
            >
              Simpan Telegram
            </button>
            <button
              type="button"
              disabled={testingTg}
              onClick={handleTestTelegram}
              className="px-3.5 py-2.5 rounded-xl border theme-border hover:bg-sky-500 hover:text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" /> Tes Bot
            </button>
          </div>
        </div>
      </div>

      {/* Row 3: Packages CRUD & Periodic Cloud Backup */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Internet Packages */}
        <div className="lg:col-span-6 theme-card border theme-border p-6 rounded-[1.5rem] space-y-4">
          <h3 className="font-bold text-lg flex items-center gap-2">
            <Wifi className="w-5 h-5 text-blue-500" /> Manajemen Paket Internet
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              value={pkgName}
              onChange={(e) => setPkgName(e.target.value)}
              placeholder="Nama Paket (cth: Home 20M)"
              className="sm:col-span-5 border theme-border bg-slate-50 dark:bg-slate-900/50 p-2.5 rounded-xl text-sm"
            />
            <input
              type="number"
              value={pkgPrice}
              onChange={(e) => setPkgPrice(e.target.value)}
              placeholder="Harga (Rp)"
              className="sm:col-span-3 border theme-border bg-slate-50 dark:bg-slate-900/50 p-2.5 rounded-xl text-sm tabular-nums"
            />
            <input
              type="text"
              value={pkgDown}
              onChange={(e) => setPkgDown(e.target.value)}
              placeholder="Speed (20M)"
              className="sm:col-span-3 border theme-border bg-slate-50 dark:bg-slate-900/50 p-2.5 rounded-xl text-sm font-mono"
            />
            <button
              type="button"
              onClick={handleAddPackage}
              className="sm:col-span-1 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold flex items-center justify-center p-2.5 cursor-pointer"
              aria-label="Tambah paket"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <div className="overflow-x-auto rounded-xl border theme-border">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-100 dark:bg-slate-800/80 text-xs">
                <tr>
                  <th className="p-3 font-bold">Nama Paket</th>
                  <th className="p-3 font-bold">Kecepatan</th>
                  <th className="p-3 font-bold">Harga</th>
                  <th className="p-3 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y theme-border">
                {config.packages.map((p, idx) => (
                  <tr key={`${p.name}-${idx}`}>
                    <td className="p-3 font-bold">{p.name}</td>
                    <td className="p-3 text-xs font-mono theme-text-muted">
                      {p.maxUpload || '10M'} / {p.maxDownload || '20M'}
                    </td>
                    <td className="p-3 font-black text-emerald-500 tabular-nums">
                      {formatRupiah(p.price)}
                    </td>
                    <td className="p-3 text-center">
                      <button
                        type="button"
                        onClick={() => handleDeletePackage(idx)}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                        aria-label="Hapus paket"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Cloud Backup & JSON Restore */}
        <div className="lg:col-span-6 theme-card border theme-border p-6 rounded-[1.5rem] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b theme-border pb-3">
            <h3 className="font-bold text-lg flex items-center gap-2">
              <Database className="w-5 h-5 text-amber-500" /> Backup Cloud Berkala &amp; Restore
            </h3>
            <select
              value={config.autoBackupInterval}
              onChange={(e) => {
                onUpdateConfig({ autoBackupInterval: e.target.value as BackupInterval });
                notify('info', 'Jadwal backup cloud berkala diperbarui.');
              }}
              className="p-2 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-xs font-bold cursor-pointer"
            >
              <option value="off">Backup Otomatis: Nonaktif</option>
              <option value="hourly">Otomatis Setiap Jam</option>
              <option value="daily">Otomatis Harian</option>
              <option value="weekly">Otomatis Mingguan</option>
            </select>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={backingUp}
              onClick={async () => {
                setBackingUp(true);
                await onCreateCloudBackup('manual');
                setBackingUp(false);
              }}
              className="flex-1 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow cursor-pointer disabled:opacity-60"
            >
              <Cloud className="w-4 h-4" />{' '}
              {backingUp ? 'Menyimpan...' : 'Backup Cloud Sekarang'}
            </button>

            <button
              type="button"
              onClick={handleExportJson}
              className="py-2.5 px-4 rounded-xl bg-slate-800 dark:bg-slate-200 dark:text-slate-900 text-white font-bold text-xs flex items-center justify-center gap-2 shadow cursor-pointer"
            >
              <Download className="w-4 h-4" /> Export JSON
            </button>

            {firebaseUser && (
              <button
                type="button"
                onClick={onSeedDemoToCloud}
                className="py-2.5 px-3.5 rounded-xl border border-emerald-500/40 text-emerald-500 hover:bg-emerald-500/10 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" /> Sinkronkan Data Awal
              </button>
            )}
          </div>

          {/* Cloud Backup History */}
          <div className="space-y-2 max-h-[160px] overflow-y-auto pr-1">
            {backups.length === 0 ? (
              <p className="text-xs theme-text-muted py-3 text-center border border-dashed theme-border rounded-xl">
                Belum ada snapshot backup cloud. Klik &quot;Backup Cloud Sekarang&quot; untuk membuat snapshot.
              </p>
            ) : (
              backups.map((b) => (
                <div
                  key={b.id}
                  className="p-2.5 rounded-xl border theme-border bg-slate-500/5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold truncate">{b.label}</p>
                    <p className="text-[10px] theme-text-muted">
                      {b.createdAtLabel} · {b.clientCount} Klien ·{' '}
                      <span className="uppercase font-bold">{b.backupType}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onRestoreCloudBackup(b)}
                      className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 text-amber-500 hover:bg-amber-500 hover:text-white font-bold cursor-pointer"
                    >
                      Restore
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteCloudBackup(b.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer"
                      aria-label="Hapus snapshot"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Local JSON Restore */}
          <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t theme-border">
            <input
              type="file"
              accept=".json"
              onChange={(e) => setRestoreJsonFile(e.target.files?.[0] || null)}
              className="border theme-border p-2 rounded-xl w-full text-xs bg-slate-50 dark:bg-slate-900/50 cursor-pointer"
            />
            <button
              type="button"
              onClick={handleRestoreJson}
              className="bg-amber-500 hover:bg-amber-600 text-white font-bold px-4 py-2 rounded-xl text-xs flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" /> Restore JSON
            </button>
          </div>

          <div className="pt-2 border-t theme-border flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <p className="text-[11px] theme-text-muted">
              Bersihkan cache aset &amp; paksa pembaruan aplikasi tanpa menghapus sesi login.
            </p>
            <button
              type="button"
              onClick={async () => {
                notify('info', 'Membersihkan cache & memeriksa pembaruan terbaru...');
                await manualClearCacheAndUpdate();
              }}
              className="px-3.5 py-2 rounded-xl border theme-border hover:bg-slate-500/10 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5 text-blue-500" /> Cek Update &amp; Bersihkan Cache
            </button>
          </div>
        </div>
      </div>

      {/* Row 4: Google Sheets Auto-Sync */}
      <GoogleSheetsPanel
        {...sheetsProps}
        clientCount={clients.length}
        ticketCount={tickets.length}
        expenseCount={expenses.length}
        odpCount={odps.length}
      />
    </div>
  );
};
