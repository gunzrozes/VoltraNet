import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Cloud,
  CloudOff,
  Headset,
  Info,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  Palette,
  RefreshCw,
  Search,
  Settings,
  Sun,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import {
  AppConfig,
  ClientRecord,
  ExpenseRecord,
  GisClientMarker,
  MikroTikTelemetry,
  OdpNode,
  TabId,
  TicketRecord,
  ToastMessage,
} from './types/billing';
import {
  clearSheetsAccessToken,
  connectGoogleSheetsPopup,
  signOutFirebase,
} from './lib/firebase';
import {
  SheetsApiError,
  SheetPullResult,
  SheetSanitizedId,
  SheetSyncFailure,
  SheetSyncPayload,
  createBillingSpreadsheet,
  pullAllDataFromSheet,
  pushAllDataToSheet,
  verifyAndEnsureTabs,
} from './lib/googleSheets';

function formatSheetFailureSummary(items: SheetSyncFailure[]): string {
  if (items.length === 0) return '';
  const shown = items
    .slice(0, 3)
    .map((item) => {
      const reasonPart = item.reason ? ` - ${item.reason}` : '';
      return `${item.tab} baris ${item.row} (ID: "${item.id}"${reasonPart})`;
    })
    .join(', ');
  const rest = items.length > 3 ? `, +${items.length - 3} lainnya` : '';
  return `${shown}${rest}`;
}

function formatSanitizedIdSummary(items: SheetSanitizedId[]): string {
  if (items.length === 0) return '';
  const shown = items
    .slice(0, 2)
    .map((item) => `${item.tab} baris ${item.row}: "${item.originalId}" → "${item.cleanedId}"`)
    .join(', ');
  const rest = items.length > 2 ? `, +${items.length - 2} lainnya` : '';
  return `${shown}${rest}`;
}
import { SheetsSyncConfig } from './components/GoogleSheetsPanel';
import { BrandLogo } from './components/BrandLogo';
import { MobileSplashScreen } from './components/MobileSplashScreen';
import { YearPeriodSelect } from './components/YearPeriodSelect';
import {
  applyClientHeadBranding,
  fetchServerPwaMeta,
  isServerBrandingApiAvailable,
  syncPwaBrandingToServer,
} from './lib/pwaBranding';
import { authorizedFetch, extractRecordYear, isNightTimeForAutoDark } from './lib/utils';

function computeSheetsSnapshotHash(data: SheetSyncPayload): string {
  const norm = {
    clients: [...data.clients]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((c) => ({
        id: c.id,
        name: c.name,
        ip: c.ip,
        tipeAkun: c.tipeAkun,
        wa: c.wa,
        tglPasang: c.tglPasang,
        package: c.package,
        price: Number(c.price) || 0,
        period: c.period,
        usedGb: Number(c.usedGb) || 0,
        maxUpload: c.maxUpload,
        maxDownload: c.maxDownload,
        isOnline: Boolean(c.isOnline),
        isIsolated: Boolean(c.isIsolated),
        months: c.months || {},
      })),
    tickets: [...data.tickets]
      .sort((a, b) => a.ticketId.localeCompare(b.ticketId))
      .map((t) => ({
        ticketId: t.ticketId,
        clientId: t.clientId,
        clientName: t.clientName,
        jenisKeluhan: t.jenisKeluhan,
        tglLapor: t.tglLapor,
        status: t.status,
        keterangan: t.keterangan,
        solusi: t.solusi || '',
      })),
    expenses: [...data.expenses]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((e) => ({
        id: e.id,
        date: e.date,
        desc: e.desc,
        amount: Number(e.amount) || 0,
      })),
    odps: [...data.odps]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((o) => ({
        id: o.id,
        name: o.name,
        lat: Number(o.lat) || 0,
        lng: Number(o.lng) || 0,
        totalPort: Number(o.totalPort) || 0,
        usedPort: Number(o.usedPort) || 0,
      })),
  };
  return JSON.stringify(norm);
}
import { useWorkspaceSync } from './hooks/useWorkspaceSync';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { AiAssistantDrawer } from './components/AiAssistantDrawer';
import { OfflineIndicator, PWAInstallButton, PWAInstallPopup } from './components/PWAInstallPrompt';
import { CommandPalette } from './components/CommandPalette';
import { NotificationCenter } from './components/NotificationCenter';
import { InteractiveParticleBackground } from './components/InteractiveParticleBackground';
import { InteractiveMascot } from './components/InteractiveMascot';
import { logActivity } from './lib/activityLog';

const DashboardTab = lazy(() =>
  import('./components/DashboardTab').then((m) => ({ default: m.DashboardTab }))
);
const PelangganTab = lazy(() =>
  import('./components/PelangganTab').then((m) => ({ default: m.PelangganTab }))
);
const BroadcastTab = lazy(() =>
  import('./components/BroadcastTab').then((m) => ({ default: m.BroadcastTab }))
);
const TicketingTab = lazy(() =>
  import('./components/TicketingTab').then((m) => ({ default: m.TicketingTab }))
);
const LaporanTab = lazy(() =>
  import('./components/LaporanTab').then((m) => ({ default: m.LaporanTab }))
);
const BrosurTab = lazy(() =>
  import('./components/BrosurTab').then((m) => ({ default: m.BrosurTab }))
);
const PengaturanTab = lazy(() =>
  import('./components/PengaturanTab').then((m) => ({ default: m.PengaturanTab }))
);
const PublicPortalView = lazy(() =>
  import('./components/PublicPortalView').then((m) => ({ default: m.PublicPortalView }))
);

const TabLoadingFallback: React.FC = () => (
  <div className="space-y-4 py-6 animate-pulse">
    <div className="h-8 w-56 rounded-xl bg-slate-200/70 dark:bg-slate-800/70" />
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {[0, 1, 2, 3].map((k) => (
        <div
          key={k}
          className="h-24 rounded-2xl border theme-border bg-slate-100/80 dark:bg-slate-900/60"
        />
      ))}
    </div>
    <div className="h-64 rounded-2xl border theme-border bg-slate-100/60 dark:bg-slate-900/40" />
  </div>
);

const PAGE_TRANSITION_VARIANTS = {
  enter: (direction: 1 | -1) => ({
    opacity: 0,
    x: direction * 24,
    y: 6,
  }),
  center: {
    opacity: 1,
    x: 0,
    y: 0,
    transition: {
      duration: 0.28,
      ease: [0.22, 1, 0.36, 1] as const,
      opacity: { duration: 0.2 },
    },
    transitionEnd: {
      transform: 'none',
    },
  },
  exit: (direction: 1 | -1) => ({
    opacity: 0,
    x: -direction * 18,
    y: -4,
    transition: {
      duration: 0.16,
      ease: [0.4, 0, 1, 1] as const,
    },
  }),
};

const TAB_ORDER: Array<{
  id: TabId;
  label: string;
  shortLabel: string;
  icon: React.ReactNode;
  gradient: string;
  softBg: string;
  iconColor: string;
  shadow: string;
}> = [
  {
    id: 'dashboard',
    label: 'Dashboard Operasional',
    shortLabel: 'Beranda',
    icon: <LayoutDashboard className="w-4 h-4" />,
    gradient: 'from-blue-500 via-sky-500 to-cyan-400',
    softBg: 'bg-sky-500/12',
    iconColor: 'text-sky-600 dark:text-sky-400',
    shadow: 'shadow-blue-500/35',
  },
  {
    id: 'pelanggan',
    label: 'Database Klien',
    shortLabel: 'Klien',
    icon: <Users className="w-4 h-4" />,
    gradient: 'from-emerald-500 via-teal-500 to-cyan-400',
    softBg: 'bg-emerald-500/12',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
    shadow: 'shadow-emerald-500/35',
  },
  {
    id: 'broadcast',
    label: 'Broadcast & Isolir',
    shortLabel: 'Tagih',
    icon: <Megaphone className="w-4 h-4" />,
    gradient: 'from-violet-500 via-purple-500 to-fuchsia-500',
    softBg: 'bg-violet-500/12',
    iconColor: 'text-violet-600 dark:text-violet-400',
    shadow: 'shadow-violet-500/35',
  },
  {
    id: 'ticketing',
    label: 'Tiket Gangguan',
    shortLabel: 'Tiket',
    icon: <Headset className="w-4 h-4" />,
    gradient: 'from-rose-500 via-pink-500 to-orange-400',
    softBg: 'bg-rose-500/12',
    iconColor: 'text-rose-600 dark:text-rose-400',
    shadow: 'shadow-rose-500/35',
  },
  {
    id: 'laporan',
    label: 'Keuangan & ROI',
    shortLabel: 'Laporan',
    icon: <BarChart3 className="w-4 h-4" />,
    gradient: 'from-indigo-500 via-blue-500 to-sky-400',
    softBg: 'bg-indigo-500/12',
    iconColor: 'text-indigo-600 dark:text-indigo-400',
    shadow: 'shadow-indigo-500/35',
  },
  {
    id: 'brosur',
    label: 'Brosur Studio HD',
    shortLabel: 'Brosur',
    icon: <Palette className="w-4 h-4" />,
    gradient: 'from-pink-500 via-rose-400 to-amber-400',
    softBg: 'bg-pink-500/12',
    iconColor: 'text-pink-600 dark:text-pink-400',
    shadow: 'shadow-pink-500/35',
  },
  {
    id: 'pengaturan',
    label: 'Pengaturan Sistem',
    shortLabel: 'Setelan',
    icon: <Settings className="w-4 h-4" />,
    gradient: 'from-amber-500 via-orange-500 to-yellow-400',
    softBg: 'bg-amber-500/12',
    iconColor: 'text-amber-600 dark:text-amber-400',
    shadow: 'shadow-amber-500/35',
  },
];

const INITIAL_TELEMETRY: MikroTikTelemetry = {
  cpu: 0,
  mem: 0,
  uptime: '-',
  boardName: 'Belum Terhubung',
  version: '-',
  rx: 0,
  tx: 0,
  onlineUsers: [],
  simpleQueues: [],
  queueTypes: ['default', 'pcq-upload-default', 'pcq-download-default'],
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

function MainApplication() {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const notify = useCallback(
    (type: 'success' | 'error' | 'info' | 'warning', text: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  // URL Portal detection (?portal=client&id=...)
  const initialQuery = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return {
      isPortal: params.get('portal') === 'client',
      clientId: params.get('id') || '',
    };
  }, []);

  const [portalMode, setPortalMode] = useState(initialQuery.isPortal);
  const [portalClientId] = useState(initialQuery.clientId);

  const [sessionToken, setSessionToken] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem('gunz_admin_session_token');
    } catch {
      return null;
    }
  });

  const handleSetSessionToken = useCallback((token: string | null) => {
    setSessionToken(token);
    try {
      if (token) sessionStorage.setItem('gunz_admin_session_token', token);
      else sessionStorage.removeItem('gunz_admin_session_token');
    } catch {
      // ignore
    }
  }, []);

  const {
    firebaseUser,
    authReady,
    syncState,
    lastSyncedAt,
    config,
    clients,
    tickets,
    expenses,
    odps,
    gisClients,
    backups,
    auditLogs,
    paymentProofs,
    updateConfig,
    saveClient,
    deleteClient,
    saveTicket,
    deleteTicket,
    saveExpense,
    deleteExpense,
    saveOdp,
    deleteOdp,
    saveGisClient,
    deleteGisClient,
    createCloudBackup,
    restoreCloudBackup,
    deleteCloudBackup,
    seedDemoDataToCloud,
    logCloudAudit,
    clearCloudAuditLogs,
    reviewPaymentProof,
    deletePaymentProof,
  } = useWorkspaceSync(sessionToken, notify);

  const isAuthenticated = Boolean(firebaseUser || sessionToken);

  // Navigation & Responsive Drawer State
  const [activeTab, setActiveTab] = useState<TabId>('dashboard');
  const [tabDirection, setTabDirection] = useState<1 | -1>(1);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [selectedYear, setSelectedYear] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('gunz_selected_year_v1');
      if (saved === 'all' || (saved && /^\d{4}$/.test(saved))) return saved;
    } catch {
      // ignore
    }
    return 'all';
  });

  const handleChangeYear = useCallback((year: string) => {
    setSelectedYear(year);
    try {
      localStorage.setItem('gunz_selected_year_v1', year);
    } catch {
      // ignore
    }
  }, []);

  const availableYears = useMemo(() => {
    const nowYear = new Date().getFullYear();
    const set = new Set<string>([String(nowYear - 1), String(nowYear), String(nowYear + 1)]);
    clients.forEach((c) => {
      const y = extractRecordYear(c.period);
      if (y) set.add(y);
    });
    expenses.forEach((e) => {
      const y = extractRecordYear(e.date);
      if (y) set.add(y);
    });
    tickets.forEach((t) => {
      const y = extractRecordYear(t.tglLapor);
      if (y) set.add(y);
    });
    return Array.from(set).sort((a, b) => Number(b) - Number(a));
  }, [clients, expenses, tickets]);

  const lastPwaSyncKeyRef = useRef<string>('');
  const pwaVersionRef = useRef<number | undefined>(undefined);
  const serverHasCustomIconsRef = useRef<boolean | null>(null);
  const [pwaMetaTick, setPwaMetaTick] = useState(0);

  // Sync browser tab title, favicon, apple-touch-icon & manifest URL with uploaded logo
  useEffect(() => {
    applyClientHeadBranding(config.appName, config.logoUrl, pwaVersionRef.current);
  }, [config.appName, config.logoUrl]);

  // Listen for immediate PWA branding sync events (e.g., from PengaturanTab uploads)
  useEffect(() => {
    const onUpdated = (e: Event) => {
      const meta = (
        e as CustomEvent<{ version?: number; hasCustomIcons?: boolean; mode?: 'server' | 'local' }>
      ).detail;
      if (meta?.version) {
        pwaVersionRef.current = Number(meta.version);
      }
      if (meta?.mode === 'server' && typeof meta?.hasCustomIcons === 'boolean') {
        serverHasCustomIconsRef.current = meta.hasCustomIcons;
      } else if (meta?.mode === 'local') {
        serverHasCustomIconsRef.current = null;
      }
      applyClientHeadBranding(config.appName, config.logoUrl, pwaVersionRef.current);
    };
    window.addEventListener('gunz-pwa-branding-updated', onUpdated);
    return () => window.removeEventListener('gunz-pwa-branding-updated', onUpdated);
  }, [config.appName, config.logoUrl]);

  // Fetch initial server PWA icon meta on mount so we know whether server still holds custom icons
  useEffect(() => {
    let active = true;
    const refreshMeta = () => {
      if (isServerBrandingApiAvailable() === false) return;
      fetchServerPwaMeta().then((res) => {
        if (!active || !res?.meta) return;
        pwaVersionRef.current = Number(res.meta.version) || undefined;
        serverHasCustomIconsRef.current = Boolean(res.meta.hasCustomIcons);
        applyClientHeadBranding(config.appName, config.logoUrl, pwaVersionRef.current);
        setPwaMetaTick((t) => t + 1);
      });
    };
    refreshMeta();
    const onFocus = () => refreshMeta();
    window.addEventListener('focus', onFocus);
    return () => {
      active = false;
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  // Automatically push custom logo & appName PNG icons (192/512/maskable/apple-touch) to server manifest.
  // Never wipes existing server icons when config.logoUrl is still empty during initial hydration.
  useEffect(() => {
    if (!authReady || !isAuthenticated) return;
    if (isServerBrandingApiAvailable() === false) return;
    const cleanLogo = config.logoUrl.trim();
    if (!cleanLogo) return;

    const key = `${config.appName.trim()}::${cleanLogo.length}::${cleanLogo.slice(0, 48)}::${cleanLogo.slice(-24)}`;
    const serverMissingCustom = serverHasCustomIconsRef.current === false;
    if (lastPwaSyncKeyRef.current === key && !serverMissingCustom) return;

    const timer = window.setTimeout(async () => {
      try {
        const res = await syncPwaBrandingToServer(config.appName, cleanLogo, sessionToken);
        lastPwaSyncKeyRef.current = key;
        if (res.mode === 'server' && res.meta?.version) {
          pwaVersionRef.current = res.meta.version;
          serverHasCustomIconsRef.current = Boolean(res.meta.hasCustomIcons);
          applyClientHeadBranding(config.appName, cleanLogo, res.meta.version);
        }
      } catch (err) {
        console.warn('PWA branding sync warning:', err);
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [authReady, isAuthenticated, config.appName, config.logoUrl, sessionToken, pwaMetaTick]);

  // Global Ctrl+K / Cmd+K shortcut for Command Palette
  useEffect(() => {
    if (!isAuthenticated || portalMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAuthenticated, portalMode]);

  // Logged wrappers so real changes appear in NotificationCenter (local + cloud audit log)
  const loggedSaveClient = useCallback(
    async (c: ClientRecord) => {
      await saveClient(c);
      logActivity('client', `Pelanggan disimpan: ${c.name}`, `${c.id} · ${c.package}`);
      void logCloudAudit('client', `Pelanggan disimpan: ${c.name}`, `${c.id} · ${c.package}`);
    },
    [saveClient, logCloudAudit]
  );

  const loggedDeleteClient = useCallback(
    async (id: string) => {
      await deleteClient(id);
      logActivity('client', `Pelanggan dihapus`, `ID: ${id}`);
      void logCloudAudit('client', `Pelanggan dihapus`, `ID: ${id}`);
    },
    [deleteClient, logCloudAudit]
  );

  const loggedSaveTicket = useCallback(
    async (t: TicketRecord) => {
      await saveTicket(t);
      logActivity('ticket', `Tiket ${t.status}: ${t.ticketId}`, `${t.clientName} · ${t.jenisKeluhan}`);
      void logCloudAudit('ticket', `Tiket ${t.status}: ${t.ticketId}`, `${t.clientName} · ${t.jenisKeluhan}`);
    },
    [saveTicket, logCloudAudit]
  );

  const loggedDeleteTicket = useCallback(
    async (ticketId: string) => {
      await deleteTicket(ticketId);
      logActivity('ticket', `Tiket dihapus`, `ID: ${ticketId}`);
      void logCloudAudit('ticket', `Tiket dihapus`, `ID: ${ticketId}`);
    },
    [deleteTicket, logCloudAudit]
  );

  const loggedSaveExpense = useCallback(
    async (exp: ExpenseRecord) => {
      await saveExpense(exp);
      const detail = `${exp.desc} (-Rp ${Number(exp.amount || 0).toLocaleString('id-ID')})`;
      logActivity('finance', `Pengeluaran dicatat`, detail);
      void logCloudAudit('finance', `Pengeluaran dicatat`, detail);
    },
    [saveExpense, logCloudAudit]
  );

  const loggedDeleteExpense = useCallback(
    async (id: string) => {
      await deleteExpense(id);
      logActivity('finance', `Pengeluaran dihapus`, `ID: ${id}`);
      void logCloudAudit('finance', `Pengeluaran dihapus`, `ID: ${id}`);
    },
    [deleteExpense, logCloudAudit]
  );

  const switchTab = useCallback(
    (nextTab: TabId) => {
      if (nextTab === activeTab) {
        setMobileMenuOpen(false);
        return;
      }
      const currIdx = TAB_ORDER.findIndex((t) => t.id === activeTab);
      const nextIdx = TAB_ORDER.findIndex((t) => t.id === nextTab);
      setTabDirection(nextIdx >= currIdx ? 1 : -1);
      setActiveTab(nextTab);
      setMobileMenuOpen(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [activeTab]
  );

  // Theme & Auto Dark Mode by Time of Day
  const [manualDarkOverride, setManualDarkOverride] = useState<boolean | null>(null);
  const [isDarkActive, setIsDarkActive] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', config.theme || 'default');
  }, [config.theme]);

  useEffect(() => {
    const syncDarkClass = () => {
      const shouldDark =
        manualDarkOverride !== null
          ? manualDarkOverride
          : config.autoDarkMode
          ? isNightTimeForAutoDark()
          : config.theme === 'cyberpunk' || config.theme === 'luxury';
      setIsDarkActive(shouldDark);
      document.documentElement.classList.toggle('dark', shouldDark);
    };
    syncDarkClass();
    const interval = window.setInterval(syncDarkClass, 60_000);
    return () => window.clearInterval(interval);
  }, [config.autoDarkMode, config.theme, manualDarkOverride]);

  const handleToggleDark = () => {
    setManualDarkOverride((prev) => (prev !== null ? !prev : !isDarkActive));
  };

  // Telemetry & Traffic History Polling (starts flat at 0 Mbps until MikroTik connects)
  const [telemetry, setTelemetry] = useState<MikroTikTelemetry>(INITIAL_TELEMETRY);
  const [trafficHistory, setTrafficHistory] = useState<Array<{ label: string; rx: number; tx: number }>>(() => {
    const nowLabel = new Date().toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    return [{ label: nowLabel, rx: 0, tx: 0 }];
  });

  const refreshTelemetry = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const resp = await authorizedFetch('/api/mikrotik/telemetry', sessionToken, {
        method: 'POST',
        body: JSON.stringify({
          config: config.mikrotik,
          clients: clients.map((c) => ({
            id: c.id,
            name: c.name,
            ip: c.ip,
            tipeAkun: c.tipeAkun,
            maxUpload: c.maxUpload,
            maxDownload: c.maxDownload,
            isIsolated: c.isIsolated,
            usedGb: c.usedGb,
          })),
        }),
      });
      if (!resp.ok) return;
      const json = await resp.json();
      if (json.success && json.telemetry) {
        const nextTel: MikroTikTelemetry = json.telemetry;
        setTelemetry(nextTel);
        const nowLabel = new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
        const rxMbps = nextTel.isConnected ? Number((nextTel.rx / 1_000_000).toFixed(2)) : 0;
        const txMbps = nextTel.isConnected ? Number((nextTel.tx / 1_000_000).toFixed(2)) : 0;
        setTrafficHistory((prev) => [...prev.slice(-23), { label: nowLabel, rx: rxMbps, tx: txMbps }]);
      }
    } catch {
      setTelemetry((prev) => ({
        ...prev,
        cpu: 0,
        mem: 0,
        rx: 0,
        tx: 0,
        uptime: '-',
        isConnected: false,
        source: 'standby',
      }));
    }
  }, [isAuthenticated, sessionToken, config.mikrotik, clients]);

  useEffect(() => {
    if (!isAuthenticated) return;
    refreshTelemetry();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      refreshTelemetry();
    }, 6000);
    return () => window.clearInterval(timer);
  }, [isAuthenticated, refreshTelemetry]);

  // Gesture-Based Navigation (Touch Swipe Left/Right & Edge Drawer)
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    // Ignore horizontal swipes inside Leaflet map or scrollable horizontal tables
    const target = e.target as HTMLElement | null;
    if (target?.closest('.leaflet-container, .overflow-x-auto, input[type="range"]')) {
      touchStartRef.current = null;
      return;
    }
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      time: Date.now(),
    };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStartRef.current || e.changedTouches.length !== 1) return;
    const start = touchStartRef.current;
    touchStartRef.current = null;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    const dt = Date.now() - start.time;

    if (dt > 600 || Math.abs(dy) > 60) return;

    // Edge swipe from left opens mobile sidebar
    if (start.x < 28 && dx > 65) {
      setMobileMenuOpen(true);
      return;
    }

    // Horizontal tab swipe
    if (Math.abs(dx) > 80) {
      const idx = TAB_ORDER.findIndex((t) => t.id === activeTab);
      if (dx < 0 && idx < TAB_ORDER.length - 1) {
        switchTab(TAB_ORDER[idx + 1].id);
      } else if (dx > 0 && idx > 0) {
        switchTab(TAB_ORDER[idx - 1].id);
      }
    }
  };

  const handleLogout = async () => {
    handleSetSessionToken(null);
    clearSheetsAccessToken();
    setSheetsToken(null);
    setSheetsEmail('');
    try {
      await signOutFirebase();
    } catch {
      // ignore
    }
    notify('info', 'Sesi admin ditutup.');
  };

  // --- GOOGLE SHEETS 2-WAY AUTO-SYNC (token strictly in memory; metadata only in localStorage) ---
  const sheetsMetaKey = `gunz_sheets_meta_v1_${firebaseUser?.uid || 'local'}`;
  const [sheetsToken, setSheetsToken] = useState<string | null>(null);
  const [sheetsEmail, setSheetsEmail] = useState<string>('');
  const [sheetsSyncing, setSheetsSyncing] = useState(false);
  const [sheetsError, setSheetsError] = useState<string | null>(null);
  const [sheetsConfig, setSheetsConfig] = useState<SheetsSyncConfig>({
    spreadsheetId: '',
    spreadsheetUrl: '',
    spreadsheetTitle: '',
    autoSync: true,
    lastSyncAt: '',
    lastSyncDir: '',
  });
  const sheetsTimerRef = useRef<number | null>(null);
  const sheetsBusyRef = useRef<boolean>(false);
  const lastSyncedHashRef = useRef<string>('');
  const lastAutoPullFailureSigRef = useRef<string>('');
  const sheetsConfigRef = useRef<SheetsSyncConfig>(sheetsConfig);
  const localDataRef = useRef<SheetSyncPayload>({ clients, tickets, expenses, odps });

  useEffect(() => {
    sheetsConfigRef.current = sheetsConfig;
  }, [sheetsConfig]);

  useEffect(() => {
    localDataRef.current = { clients, tickets, expenses, odps };
  }, [clients, tickets, expenses, odps]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(sheetsMetaKey);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<SheetsSyncConfig>;
        setSheetsConfig({
          spreadsheetId: String(parsed.spreadsheetId || ''),
          spreadsheetUrl: String(parsed.spreadsheetUrl || ''),
          spreadsheetTitle: String(parsed.spreadsheetTitle || ''),
          autoSync: parsed.autoSync !== undefined ? Boolean(parsed.autoSync) : true,
          lastSyncAt: String(parsed.lastSyncAt || ''),
          lastSyncDir: parsed.lastSyncDir || '',
        });
      }
    } catch {
      // ignore storage errors
    }
  }, [sheetsMetaKey]);

  const persistSheetsMeta = useCallback(
    (next: SheetsSyncConfig) => {
      sheetsConfigRef.current = next;
      setSheetsConfig(next);
      try {
        localStorage.setItem(sheetsMetaKey, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
    },
    [sheetsMetaKey]
  );

  // Clear in-memory Sheets token when Firebase user explicitly signs out
  useEffect(() => {
    if (!firebaseUser && !sessionToken) {
      clearSheetsAccessToken();
      setSheetsToken(null);
      setSheetsEmail('');
    }
  }, [firebaseUser, sessionToken]);

  const handleSheetsError = useCallback(
    (err: unknown, fallback: string, silent = false) => {
      const msg = err instanceof Error ? err.message : fallback;
      setSheetsError(msg);
      if (err instanceof SheetsApiError && (err.status === 401 || err.status === 403)) {
        clearSheetsAccessToken();
        setSheetsToken(null);
      }
      if (!silent) {
        notify('error', msg);
      }
    },
    [notify]
  );

  const applyPulledSheetData = useCallback(
    async (
      data: SheetPullResult
    ): Promise<{
      changed: number;
      failed: number;
      failedItems: SheetSyncFailure[];
      sanitizedIds: SheetSanitizedId[];
    }> => {
      const current = localDataRef.current;
      let changed = 0;
      const failedItems: SheetSyncFailure[] = [...(data.skippedInvalidRows || [])];

      const normClient = (c: ClientRecord) =>
        JSON.stringify({
          id: c.id,
          name: c.name,
          ip: c.ip,
          tipeAkun: c.tipeAkun,
          wa: c.wa || '',
          tglPasang: c.tglPasang || '',
          package: c.package,
          price: Number(c.price) || 0,
          period: c.period,
          usedGb: Number(c.usedGb) || 0,
          maxUpload: c.maxUpload,
          maxDownload: c.maxDownload,
          isOnline: Boolean(c.isOnline),
          isIsolated: Boolean(c.isIsolated),
          months: c.months || {},
        });

      const clientMap = new Map(current.clients.map((c) => [c.id, normClient(c)]));
      for (const c of data.clients) {
        if (clientMap.get(c.id) !== normClient(c)) {
          try {
            await saveClient(c);
            changed++;
          } catch (err) {
            failedItems.push({
              tab: 'Pelanggan',
              row: data.rowNumbers?.clients?.[c.id] || 0,
              id: c.id,
              reason: err instanceof Error ? err.message.slice(0, 80) : 'Ditolak database',
            });
          }
        }
      }

      const normTicket = (t: TicketRecord) =>
        JSON.stringify({
          ticketId: t.ticketId,
          clientId: t.clientId,
          clientName: t.clientName,
          jenisKeluhan: t.jenisKeluhan,
          tglLapor: t.tglLapor,
          status: t.status,
          keterangan: t.keterangan || '',
          solusi: t.solusi || '',
        });

      const ticketMap = new Map(current.tickets.map((t) => [t.ticketId, normTicket(t)]));
      for (const t of data.tickets) {
        if (ticketMap.get(t.ticketId) !== normTicket(t)) {
          try {
            await saveTicket(t);
            changed++;
          } catch (err) {
            failedItems.push({
              tab: 'Tiket',
              row: data.rowNumbers?.tickets?.[t.ticketId] || 0,
              id: t.ticketId,
              reason: err instanceof Error ? err.message.slice(0, 80) : 'Ditolak database',
            });
          }
        }
      }

      const normExpense = (e: ExpenseRecord) =>
        JSON.stringify({
          id: e.id,
          date: e.date,
          desc: e.desc,
          amount: Number(e.amount) || 0,
        });

      const expMap = new Map(current.expenses.map((e) => [e.id, normExpense(e)]));
      for (const e of data.expenses) {
        if (expMap.get(e.id) !== normExpense(e)) {
          try {
            await saveExpense(e);
            changed++;
          } catch (err) {
            failedItems.push({
              tab: 'Pengeluaran',
              row: data.rowNumbers?.expenses?.[e.id] || 0,
              id: e.id,
              reason: err instanceof Error ? err.message.slice(0, 80) : 'Ditolak database',
            });
          }
        }
      }

      const normOdp = (o: OdpNode) =>
        JSON.stringify({
          id: o.id,
          name: o.name,
          lat: Number(o.lat) || 0,
          lng: Number(o.lng) || 0,
          totalPort: Number(o.totalPort) || 0,
          usedPort: Number(o.usedPort) || 0,
        });

      const odpMap = new Map(current.odps.map((o) => [o.id, normOdp(o)]));
      for (const o of data.odps) {
        if (odpMap.get(o.id) !== normOdp(o)) {
          try {
            await saveOdp(o);
            changed++;
          } catch (err) {
            failedItems.push({
              tab: 'ODP',
              row: data.rowNumbers?.odps?.[o.id] || 0,
              id: o.id,
              reason: err instanceof Error ? err.message.slice(0, 80) : 'Ditolak database',
            });
          }
        }
      }

      return {
        changed,
        failed: failedItems.length,
        failedItems,
        sanitizedIds: data.sanitizedIds || [],
      };
    },
    [saveClient, saveTicket, saveExpense, saveOdp]
  );

  const handleConnectSheets = useCallback(async () => {
    setSheetsSyncing(true);
    setSheetsError(null);
    try {
      const { token, email } = await connectGoogleSheetsPopup();
      setSheetsToken(token);
      setSheetsEmail(email);
      lastSyncedHashRef.current = computeSheetsSnapshotHash(localDataRef.current);

      const linkedId = sheetsConfigRef.current.spreadsheetId;
      if (linkedId) {
        try {
          const info = await verifyAndEnsureTabs(token, linkedId);
          persistSheetsMeta({
            ...sheetsConfigRef.current,
            spreadsheetTitle: info.title || sheetsConfigRef.current.spreadsheetTitle,
            spreadsheetUrl: info.spreadsheetUrl || sheetsConfigRef.current.spreadsheetUrl,
          });
        } catch (verifyErr) {
          handleSheetsError(
            verifyErr,
            'Terhubung, tetapi spreadsheet lama tidak dapat diakses.',
            true
          );
        }
      }

      notify(
        'success',
        `Google Sheets terhubung (${email || 'akun Google'}). Sinkronisasi 2 arah siap!`
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghubungkan Google Sheets.');
    } finally {
      setSheetsSyncing(false);
    }
  }, [notify, persistSheetsMeta, handleSheetsError]);

  const handleDisconnectSheets = useCallback(() => {
    if (sheetsTimerRef.current) {
      window.clearTimeout(sheetsTimerRef.current);
      sheetsTimerRef.current = null;
    }
    clearSheetsAccessToken();
    setSheetsToken(null);
    setSheetsEmail('');
    setSheetsError(null);
    notify('info', 'Koneksi sesi Google Sheets diputus.');
  }, [notify]);

  const handleCreateSpreadsheet = useCallback(async () => {
    if (!sheetsToken) return;
    setSheetsSyncing(true);
    sheetsBusyRef.current = true;
    setSheetsError(null);
    try {
      const created = await createBillingSpreadsheet(sheetsToken, config.appName);
      const snapshot = localDataRef.current;
      const res = await pushAllDataToSheet(sheetsToken, created.spreadsheetId, snapshot);
      lastSyncedHashRef.current = computeSheetsSnapshotHash(snapshot);
      persistSheetsMeta({
        spreadsheetId: created.spreadsheetId,
        spreadsheetUrl: created.spreadsheetUrl,
        spreadsheetTitle: created.title,
        autoSync: true,
        lastSyncAt: res.syncedAt,
        lastSyncDir: 'push',
      });
      notify(
        'success',
        `Spreadsheet "${created.title}" dibuat & auto-sync 2 arah aktif!`
      );
    } catch (err) {
      handleSheetsError(err, 'Gagal membuat Google Spreadsheet baru.');
    } finally {
      sheetsBusyRef.current = false;
      setSheetsSyncing(false);
    }
  }, [sheetsToken, config.appName, persistSheetsMeta, handleSheetsError, notify]);

  const handleLinkSpreadsheet = useCallback(
    async (spreadsheetId: string) => {
      if (!sheetsToken) return;
      setSheetsSyncing(true);
      setSheetsError(null);
      try {
        const info = await verifyAndEnsureTabs(sheetsToken, spreadsheetId);
        lastSyncedHashRef.current = computeSheetsSnapshotHash(localDataRef.current);
        persistSheetsMeta({
          spreadsheetId: info.spreadsheetId,
          spreadsheetUrl: info.spreadsheetUrl,
          spreadsheetTitle: info.title,
          autoSync: true,
          lastSyncAt: '',
          lastSyncDir: '',
        });
        notify(
          'success',
          `Spreadsheet "${info.title}" ditautkan dengan auto-sync 2 arah aktif.`
        );
      } catch (err) {
        handleSheetsError(err, 'Gagal menautkan spreadsheet.');
      } finally {
        setSheetsSyncing(false);
      }
    },
    [sheetsToken, persistSheetsMeta, handleSheetsError, notify]
  );

  const handleToggleSheetsAutoSync = useCallback(
    (enabled: boolean) => {
      if (enabled) {
        lastSyncedHashRef.current = computeSheetsSnapshotHash(localDataRef.current);
      }
      persistSheetsMeta({ ...sheetsConfigRef.current, autoSync: enabled });
      notify(
        'info',
        enabled
          ? 'Auto-sync 2 arah Google Sheets diaktifkan (App ⇄ Sheets).'
          : 'Auto-sync 2 arah Google Sheets dimatikan.'
      );
    },
    [persistSheetsMeta, notify]
  );

  const handlePushSheetsNow = useCallback(async () => {
    const cfg = sheetsConfigRef.current;
    if (!sheetsToken || !cfg.spreadsheetId) return;
    if (sheetsTimerRef.current) {
      window.clearTimeout(sheetsTimerRef.current);
      sheetsTimerRef.current = null;
    }
    setSheetsSyncing(true);
    sheetsBusyRef.current = true;
    setSheetsError(null);
    try {
      const snapshot = localDataRef.current;
      const res = await pushAllDataToSheet(sheetsToken, cfg.spreadsheetId, snapshot);
      lastSyncedHashRef.current = computeSheetsSnapshotHash(snapshot);
      persistSheetsMeta({ ...cfg, lastSyncAt: res.syncedAt, lastSyncDir: 'push' });
      notify('success', `Data berhasil dikirim ke Google Sheets (${res.updatedCells} sel).`);
    } catch (err) {
      handleSheetsError(err, 'Gagal mengirim data ke Google Sheets.');
    } finally {
      sheetsBusyRef.current = false;
      setSheetsSyncing(false);
    }
  }, [sheetsToken, persistSheetsMeta, handleSheetsError, notify]);

  const handlePullSheetsNow = useCallback(async () => {
    const cfg = sheetsConfigRef.current;
    if (!sheetsToken || !cfg.spreadsheetId) return;
    if (sheetsTimerRef.current) {
      window.clearTimeout(sheetsTimerRef.current);
      sheetsTimerRef.current = null;
    }
    setSheetsSyncing(true);
    sheetsBusyRef.current = true;
    setSheetsError(null);
    try {
      const data = await pullAllDataFromSheet(sheetsToken, cfg.spreadsheetId);
      const result = await applyPulledSheetData(data);
      const syncedHash = computeSheetsSnapshotHash(data);
      if (result.failed === 0) {
        lastSyncedHashRef.current = syncedHash;
        lastAutoPullFailureSigRef.current = '';
        setSheetsError(null);
      }
      const syncedAt = new Date().toLocaleTimeString('id-ID');
      persistSheetsMeta({ ...cfg, lastSyncAt: syncedAt, lastSyncDir: 'pull' });
      const cleanedNote =
        result.sanitizedIds.length > 0
          ? ` ID dirapikan: ${formatSanitizedIdSummary(result.sanitizedIds)}.`
          : '';
      if (result.failed > 0) {
        const failDetail = formatSheetFailureSummary(result.failedItems);
        const msg = `Tarik selesai: ${result.changed} diperbarui, ${result.failed} gagal disimpan (${failDetail}).${cleanedNote}`;
        setSheetsError(msg);
        notify('warning', msg);
      } else {
        notify(
          'success',
          `Tersinkron dari Sheets: ${result.changed} perubahan diterapkan (${data.clients.length} klien).${cleanedNote}`
        );
      }
    } catch (err) {
      handleSheetsError(err, 'Gagal menarik data dari Google Sheets.');
    } finally {
      sheetsBusyRef.current = false;
      setSheetsSyncing(false);
    }
  }, [sheetsToken, applyPulledSheetData, persistSheetsMeta, handleSheetsError, notify]);

  // 1) App -> Google Sheets: debounced auto-push whenever local data changes
  useEffect(() => {
    if (!sheetsToken || !sheetsConfig.spreadsheetId || !sheetsConfig.autoSync) return;
    const currentHash = computeSheetsSnapshotHash({ clients, tickets, expenses, odps });
    if (!lastSyncedHashRef.current) {
      lastSyncedHashRef.current = currentHash;
      return;
    }
    if (currentHash === lastSyncedHashRef.current || sheetsBusyRef.current) return;

    if (sheetsTimerRef.current) window.clearTimeout(sheetsTimerRef.current);
    sheetsTimerRef.current = window.setTimeout(async () => {
      sheetsTimerRef.current = null;
      const cfg = sheetsConfigRef.current;
      if (!sheetsToken || !cfg.spreadsheetId || !cfg.autoSync || sheetsBusyRef.current) return;
      const latestSnapshot = localDataRef.current;
      const latestHash = computeSheetsSnapshotHash(latestSnapshot);
      if (latestHash === lastSyncedHashRef.current) return;

      sheetsBusyRef.current = true;
      setSheetsSyncing(true);
      try {
        const res = await pushAllDataToSheet(sheetsToken, cfg.spreadsheetId, latestSnapshot);
        lastSyncedHashRef.current = latestHash;
        persistSheetsMeta({ ...cfg, lastSyncAt: res.syncedAt, lastSyncDir: 'push' });
        setSheetsError(null);
      } catch (err) {
        handleSheetsError(err, 'Sinkron otomatis ke Google Sheets gagal.', true);
      } finally {
        sheetsBusyRef.current = false;
        setSheetsSyncing(false);
      }
    }, 1200);

    return () => {
      if (sheetsTimerRef.current) {
        window.clearTimeout(sheetsTimerRef.current);
        sheetsTimerRef.current = null;
      }
    };
  }, [
    clients,
    tickets,
    expenses,
    odps,
    sheetsToken,
    sheetsConfig.spreadsheetId,
    sheetsConfig.autoSync,
    persistSheetsMeta,
    handleSheetsError,
  ]);

  // 2) Google Sheets -> App: immediate pull on connect/mount + periodic poll (8s) + on focus/visibility
  useEffect(() => {
    if (!sheetsToken || !sheetsConfig.spreadsheetId || !sheetsConfig.autoSync) return;

    const runAutoPull = async () => {
      const cfg = sheetsConfigRef.current;
      if (
        !sheetsToken ||
        !cfg.spreadsheetId ||
        !cfg.autoSync ||
        sheetsBusyRef.current ||
        sheetsTimerRef.current !== null ||
        document.visibilityState === 'hidden'
      ) {
        return;
      }
      sheetsBusyRef.current = true;
      setSheetsSyncing(true);
      try {
        const data = await pullAllDataFromSheet(sheetsToken, cfg.spreadsheetId);
        // Never overwrite with an empty pull if local has records (prevents accidental wipe while editing)
        if (
          data.clients.length === 0 &&
          data.tickets.length === 0 &&
          data.expenses.length === 0 &&
          data.odps.length === 0 &&
          localDataRef.current.clients.length > 0
        ) {
          return;
        }
        const remoteHash = computeSheetsSnapshotHash(data);
        const currentHash = computeSheetsSnapshotHash(localDataRef.current);
        if (remoteHash !== currentHash || (data.skippedInvalidRows?.length || 0) > 0) {
          const result = await applyPulledSheetData(data);
          if (result.failed === 0) {
            lastSyncedHashRef.current = remoteHash;
            lastAutoPullFailureSigRef.current = '';
            setSheetsError(null);
          }
          const cleanedNote =
            result.sanitizedIds.length > 0 && result.changed > 0
              ? ` ID dirapikan: ${formatSanitizedIdSummary(result.sanitizedIds)}.`
              : '';
          if (result.failed > 0) {
            const failDetail = formatSheetFailureSummary(result.failedItems);
            const sig = JSON.stringify(result.failedItems.map((f) => [f.tab, f.row, f.id, f.reason]));
            const warnMsg = `Auto-sync: ${result.failed} baris gagal disimpan — ${failDetail}.`;
            setSheetsError(warnMsg);
            if (result.changed > 0) {
              const syncedAt = new Date().toLocaleTimeString('id-ID');
              persistSheetsMeta({ ...cfg, lastSyncAt: syncedAt, lastSyncDir: 'pull' });
            }
            if (sig !== lastAutoPullFailureSigRef.current) {
              lastAutoPullFailureSigRef.current = sig;
              notify('warning', `${warnMsg}${cleanedNote}`);
            }
          } else if (result.changed > 0) {
            const syncedAt = new Date().toLocaleTimeString('id-ID');
            persistSheetsMeta({ ...cfg, lastSyncAt: syncedAt, lastSyncDir: 'pull' });
            notify(
              'info',
              `Auto-sync: ${result.changed} perubahan dari Google Sheets diterapkan.${cleanedNote}`
            );
          }
        } else {
          lastSyncedHashRef.current = remoteHash;
          lastAutoPullFailureSigRef.current = '';
        }
      } catch (err) {
        handleSheetsError(err, 'Gagal memeriksa perubahan di Google Sheets.', true);
      } finally {
        sheetsBusyRef.current = false;
        setSheetsSyncing(false);
      }
    };

    // Pull immediately when connected/enabled so edits made in Sheets while away appear right away
    void runAutoPull();

    const interval = window.setInterval(runAutoPull, 6_000);
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void runAutoPull();
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [
    sheetsToken,
    sheetsConfig.spreadsheetId,
    sheetsConfig.autoSync,
    applyPulledSheetData,
    persistSheetsMeta,
    handleSheetsError,
    notify,
  ]);

  const handleImportJsonWorkspace = async (payload: {
    config?: AppConfig;
    clients?: ClientRecord[];
    tickets?: TicketRecord[];
    expenses?: ExpenseRecord[];
    odps?: OdpNode[];
    gisClients?: GisClientMarker[];
  }) => {
    if (payload.config) updateConfig(payload.config);
    if (Array.isArray(payload.clients)) {
      for (const c of payload.clients) await saveClient(c);
    }
    if (Array.isArray(payload.tickets)) {
      for (const t of payload.tickets) await saveTicket(t);
    }
    if (Array.isArray(payload.expenses)) {
      for (const e of payload.expenses) await saveExpense(e);
    }
    if (Array.isArray(payload.odps)) {
      for (const o of payload.odps) await saveOdp(o);
    }
    if (Array.isArray(payload.gisClients)) {
      for (const g of payload.gisClients) await saveGisClient(g);
    }
  };

  const portalBaseUrl = `${window.location.origin}${window.location.pathname}`;

  // Global Toast Overlay (positioned below mobile header with accurate status icons)
  const toastOverlay = (
    <div className="fixed top-[calc(4.1rem+env(safe-area-inset-top))] sm:top-4 left-3 right-3 sm:left-auto sm:right-4 z-[100] flex flex-col gap-2 sm:max-w-sm pointer-events-none">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            initial={{ opacity: 0, y: -12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.96 }}
            className={`pointer-events-auto px-4 py-3 rounded-2xl shadow-2xl border text-xs font-bold flex items-center gap-2.5 backdrop-blur-md ${
              t.type === 'success'
                ? 'bg-emerald-600/95 text-white border-emerald-400/40'
                : t.type === 'error'
                ? 'bg-rose-600/95 text-white border-rose-400/40'
                : t.type === 'warning'
                ? 'bg-amber-500/95 text-slate-950 border-amber-300/50'
                : 'bg-slate-900/95 text-white border-slate-700'
            }`}
          >
            {t.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : t.type === 'error' ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : t.type === 'warning' ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <Info className="w-4 h-4 shrink-0" />
            )}
            <span className="min-w-0 leading-snug">{t.text}</span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );

  const mobileSplash = !portalMode ? (
    <MobileSplashScreen
      ready={authReady}
      appName={config.appName}
      logoUrl={config.logoUrl}
    />
  ) : null;

  if (portalMode) {
    return (
      <>
        {toastOverlay}
        <Suspense
          fallback={
            <div className="min-h-screen bg-sky-50 flex items-center justify-center text-slate-700">
              <div className="flex items-center gap-2.5 text-sm font-bold animate-pulse">
                <Wifi className="w-5 h-5 text-blue-600" /> Memuat portal pelanggan...
              </div>
            </div>
          }
        >
          <PublicPortalView
            initialClientId={portalClientId}
            config={config}
            clients={clients}
            tickets={tickets}
            onSaveLocalTicket={saveTicket}
            onExitPortal={() => {
              setPortalMode(false);
              if (window.location.search) {
                window.history.replaceState({}, '', window.location.pathname);
              }
            }}
            notify={notify}
          />
        </Suspense>
      </>
    );
  }

  if (!authReady) {
    return (
      <>
        {mobileSplash}
        <div className="min-h-screen bg-slate-950 flex items-center justify-center text-white">
          <div className="flex items-center gap-3 text-sm font-bold animate-pulse">
            <Wifi className="w-5 h-5 text-blue-500" /> Memuat sesi workspace...
          </div>
        </div>
      </>
    );
  }

  if (!isAuthenticated) {
    return (
      <>
        {mobileSplash}
        {toastOverlay}
        <OfflineIndicator />
        <PWAInstallPopup appName={config.appName} logoUrl={config.logoUrl} />
        <LoginView
          appName={config.appName}
          logoUrl={config.logoUrl}
          onAdminTokenLogin={(tok) => handleSetSessionToken(tok)}
          onGoogleSuccess={() => {}}
          onGoToPortal={() => setPortalMode(true)}
          notify={notify}
        />
      </>
    );
  }

  const currentTabMeta = TAB_ORDER.find((t) => t.id === activeTab) || TAB_ORDER[0];
  const openTicketsCount = tickets.filter((t) => t.status !== 'Selesai').length;
  const pendingProofsCount = paymentProofs.filter((p) => p.status === 'Menunggu').length;

  return (
    <>
      {mobileSplash}
      <div
        className="min-h-[100dvh] flex flex-col lg:flex-row relative"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <InteractiveParticleBackground isDark={isDarkActive} themeKey={config.theme} density="subtle" />
        {toastOverlay}
        <OfflineIndicator />
        <PWAInstallPopup appName={config.appName} logoUrl={config.logoUrl} />

      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col border-r theme-border bg-white/90 dark:bg-slate-900/92 backdrop-blur-xl shrink-0 sticky top-0 h-[100dvh] transition-all duration-300 z-20 shadow-[4px_0_30px_-14px_rgba(37,99,235,0.16)] ${
          sidebarCollapsed ? 'w-[84px]' : 'w-[272px]'
        }`}
      >
        {/* Animated rainbow top accent strip */}
        <div
          aria-hidden="true"
          className="h-1 w-full bg-gradient-to-r from-blue-500 via-cyan-400 to-fuchsia-500 animate-rainbow-bar shrink-0"
        />

        <div className="p-4 border-b theme-border flex items-center justify-between gap-2 relative">
          <div className="flex items-center gap-3 min-w-0">
            <motion.div whileHover={{ rotate: [0, -6, 6, 0], scale: 1.06 }} transition={{ duration: 0.45 }}>
              <BrandLogo
                logoUrl={config.logoUrl}
                alt={config.appName}
                className="w-10 h-10 rounded-xl shadow-md"
                imgClassName="p-0.5 object-contain bg-white dark:bg-slate-900 border theme-border"
                fallbackClassName="bg-gradient-to-br from-blue-600 via-cyan-500 to-indigo-600 text-white shadow"
                iconClassName="w-5 h-5"
              />
            </motion.div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <h1 className="font-black text-sm truncate bg-gradient-to-r from-blue-700 via-indigo-600 to-cyan-600 dark:from-white dark:to-cyan-300 gradient-text">
                  {config.appName}
                </h1>
                <p className="text-[10px] theme-text-muted uppercase tracking-widest font-bold">
                  Enterprise ISP
                </p>
              </div>
            )}
          </div>
          <motion.button
            type="button"
            whileHover={{ scale: 1.12, rotate: 90 }}
            whileTap={{ scale: 0.9 }}
            onClick={() => setSidebarCollapsed((v) => !v)}
            className="w-8 h-8 rounded-xl border theme-border bg-sky-50/90 dark:bg-slate-800 hover:bg-blue-500 hover:text-white hover:border-blue-500 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer transition-colors shrink-0 shadow-xs"
            aria-label="Toggle sidebar"
          >
            <Menu className="w-4 h-4" />
          </motion.button>
        </div>

        <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto overflow-x-hidden">
          {TAB_ORDER.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <motion.button
                key={tab.id}
                type="button"
                whileHover={{ x: sidebarCollapsed ? 0 : 4, scale: 1.015 }}
                whileTap={{ scale: 0.96 }}
                transition={{ type: 'spring', stiffness: 460, damping: 28 }}
                onClick={() => switchTab(tab.id)}
                title={sidebarCollapsed ? tab.label : undefined}
                aria-label={tab.label}
                className={`group w-full flex items-center ${
                  sidebarCollapsed ? 'justify-center px-2' : 'gap-3 px-2.5'
                } py-2 rounded-2xl text-xs font-extrabold transition-colors cursor-pointer relative overflow-hidden ${
                  active
                    ? 'text-white'
                    : 'theme-text-muted hover:bg-sky-50/90 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="sidebarActivePill"
                    transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                    className={`absolute inset-0 rounded-2xl bg-gradient-to-r ${tab.gradient} shadow-lg ${tab.shadow} -z-0`}
                  />
                )}
                {active && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-2xl bg-gradient-to-r from-white/0 via-white/25 to-white/0 animate-rainbow-bar opacity-60"
                  />
                )}
                <motion.span
                  whileHover={{ rotate: [0, -10, 10, 0] }}
                  transition={{ duration: 0.35 }}
                  className={`shrink-0 relative z-10 w-9 h-9 rounded-xl flex items-center justify-center transition-all ${
                    active
                      ? 'bg-white/22 text-white shadow-inner ring-1 ring-white/30'
                      : `${tab.softBg} ${tab.iconColor} group-hover:scale-110`
                  }`}
                >
                  {tab.icon}
                </motion.span>
                {!sidebarCollapsed && (
                  <span className="truncate relative z-10 text-left flex-1">{tab.label}</span>
                )}
                {tab.id === 'broadcast' && pendingProofsCount > 0 && (
                  <span
                    className={`relative z-10 ${
                      sidebarCollapsed ? 'absolute top-1.5 right-1.5 w-2.5 h-2.5 p-0 ring-2 ring-white' : 'px-2 py-0.5'
                    } rounded-full bg-emerald-500 text-white text-[10px] font-black tabular-nums animate-bounce`}
                  >
                    {sidebarCollapsed ? '' : pendingProofsCount}
                  </span>
                )}
                {tab.id === 'ticketing' && openTicketsCount > 0 && (
                  <span
                    className={`relative z-10 ${
                      sidebarCollapsed ? 'absolute top-1.5 right-1.5 w-2.5 h-2.5 p-0 ring-2 ring-white' : 'px-2 py-0.5'
                    } rounded-full bg-rose-500 text-white text-[10px] font-black tabular-nums animate-pulse`}
                  >
                    {sidebarCollapsed ? '' : openTicketsCount}
                  </span>
                )}
              </motion.button>
            );
          })}
        </nav>

        <div className="p-3 border-t theme-border space-y-2.5">
          {/* Interactive Cartoon Human Companion */}
          <InteractiveMascot
            activeTab={activeTab}
            pendingProofsCount={pendingProofsCount}
            openTicketsCount={openTicketsCount}
            onNavigateTab={switchTab}
            variant={sidebarCollapsed ? 'compact' : 'sidebar'}
          />

          {!sidebarCollapsed && (
            <div className="px-3 py-2 rounded-xl bg-slate-500/5 border theme-border text-[11px] flex items-center gap-2">
              {firebaseUser ? (
                <Cloud className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              ) : (
                <CloudOff className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              )}
              <span className="truncate font-semibold">
                {firebaseUser
                  ? firebaseUser.email || 'Cloud Terhubung'
                  : 'Mode Sesi Lokal'}
              </span>
            </div>
          )}
          <motion.button
            type="button"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.96 }}
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-rose-500/10 text-rose-500 hover:bg-rose-500 hover:text-white font-bold text-xs transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!sidebarCollapsed && <span>Keluar</span>}
          </motion.button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-[60] flex lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 300 }}
              className="relative w-72 max-w-[85vw] h-[100dvh] bg-white dark:bg-slate-900 border-r theme-border p-4 pt-[max(1rem,env(safe-area-inset-top))] flex flex-col z-10 shadow-2xl"
            >
              <div className="flex items-center justify-between pb-3 border-b theme-border shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <BrandLogo
                    logoUrl={config.logoUrl}
                    alt={config.appName}
                    className="w-9 h-9 rounded-xl"
                    imgClassName="p-0.5 object-contain bg-white dark:bg-slate-900 border theme-border"
                    fallbackClassName="bg-blue-600 text-white"
                    iconClassName="w-4 h-4"
                  />
                  <span className="font-black text-sm truncate">{config.appName}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Tutup menu"
                  className="p-2 rounded-xl theme-text-muted hover:text-rose-500 cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="pt-3 pb-1 shrink-0">
                <YearPeriodSelect
                  selectedYear={selectedYear}
                  availableYears={availableYears}
                  onChangeYear={handleChangeYear}
                  variant="full"
                />
              </div>
              <nav className="flex-1 min-h-0 py-3 space-y-1.5 overflow-y-auto">
                {TAB_ORDER.map((tab, idx) => {
                  const active = activeTab === tab.id;
                  return (
                    <motion.button
                      key={tab.id}
                      type="button"
                      initial={{ opacity: 0, x: -16 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: idx * 0.035, type: 'spring', stiffness: 420, damping: 28 }}
                      whileTap={{ scale: 0.96 }}
                      onClick={() => switchTab(tab.id)}
                      className={`w-full flex items-center gap-3 px-2.5 py-2 min-h-[48px] rounded-2xl text-xs font-extrabold transition-all cursor-pointer ${
                        active
                          ? `bg-gradient-to-r ${tab.gradient} text-white shadow-lg ${tab.shadow}`
                          : 'theme-text-muted hover:bg-sky-50 dark:hover:bg-slate-800/80'
                      }`}
                    >
                      <span
                        className={`shrink-0 w-9 h-9 rounded-xl flex items-center justify-center ${
                          active ? 'bg-white/22 text-white ring-1 ring-white/30' : `${tab.softBg} ${tab.iconColor}`
                        }`}
                      >
                        {tab.icon}
                      </span>
                      <span className="truncate">{tab.label}</span>
                      {tab.id === 'broadcast' && pendingProofsCount > 0 && (
                        <span className="ml-auto px-2 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-black tabular-nums">
                          {pendingProofsCount}
                        </span>
                      )}
                      {tab.id === 'ticketing' && openTicketsCount > 0 && (
                        <span className="ml-auto px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black tabular-nums">
                          {openTicketsCount}
                        </span>
                      )}
                    </motion.button>
                  );
                })}
              </nav>
              <div className="shrink-0 pt-2 pb-1">
                <InteractiveMascot
                  activeTab={activeTab}
                  pendingProofsCount={pendingProofsCount}
                  openTicketsCount={openTicketsCount}
                  onNavigateTab={switchTab}
                  variant="sidebar"
                />
              </div>
              <div className="shrink-0 pt-3 border-t theme-border space-y-2 pb-[max(0.85rem,env(safe-area-inset-bottom))]">
                <PWAInstallButton appName={config.appName} logoUrl={config.logoUrl} />
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full py-3 rounded-xl bg-rose-500/10 text-rose-500 hover:bg-rose-500 hover:text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <LogOut className="w-4 h-4 shrink-0" /> Keluar Sesi
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area (no z-index trap so header popovers & fixed modals always stay on top) */}
      <div className="flex-1 flex flex-col min-w-0 relative pb-[calc(9rem+env(safe-area-inset-bottom))] lg:pb-0">
        {/* Compact Sticky Top Header */}
        <header className="sticky top-0 z-[45] border-b theme-border bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-2.5 sm:px-6 pt-[max(0.55rem,env(safe-area-inset-top))] pb-2 flex items-center justify-between gap-1.5 sm:gap-3 overflow-visible shadow-[0_1px_12px_-6px_rgba(15,23,42,0.12)]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-gradient-to-r from-blue-500/60 via-cyan-400/70 to-violet-500/60"
          />
          {/* Animated Route Transition Progress Beam */}
          <motion.div
            key={`beam-${activeTab}`}
            aria-hidden="true"
            initial={{ scaleX: 0, opacity: 0.95 }}
            animate={{ scaleX: [0, 0.72, 1], opacity: [0.95, 0.85, 0] }}
            transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: 'left center' }}
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] bg-gradient-to-r from-blue-500 via-cyan-400 to-violet-500"
          />
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl border theme-border bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              aria-label="Buka menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0 flex-1 overflow-hidden">
              <AnimatePresence mode="wait" custom={tabDirection}>
                <motion.h2
                  key={activeTab}
                  custom={tabDirection}
                  initial={{ opacity: 0, y: tabDirection * 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -tabDirection * 8 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  className="font-black text-sm sm:text-base truncate"
                >
                  {currentTabMeta.label}
                </motion.h2>
              </AnimatePresence>
              <p className="text-[10px] theme-text-muted hidden sm:block lg:hidden">
                Geser kiri/kanan pada layar sentuh untuk berpindah halaman
              </p>
              <p className="text-[10px] theme-text-muted hidden lg:block">
                {config.appName} · Panel Operasional &amp; Billing ISP
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {/* Global Year Period Selector (desktop header; mobile uses drawer & tab toolbars) */}
            <YearPeriodSelect
              selectedYear={selectedYear}
              availableYears={availableYears}
              onChangeYear={handleChangeYear}
              variant="compact"
              className="hidden lg:inline-flex"
            />

            {/* Global Command Palette Trigger */}
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              onClick={() => setCommandOpen(true)}
              className="min-w-[36px] min-h-[36px] px-1.5 sm:px-3 flex items-center justify-center gap-2 rounded-xl border theme-border hover:bg-slate-500/10 transition-colors cursor-pointer shrink-0 text-xs theme-text-muted"
              title="Pencarian cepat (Ctrl+K)"
              aria-label="Cari cepat"
            >
              <Search className="w-4 h-4 shrink-0" />
              <span className="hidden xl:inline font-medium">Cari...</span>
              <kbd className="hidden xl:inline px-1.5 py-0.5 rounded border theme-border bg-slate-100/70 dark:bg-slate-800/70 font-mono text-[10px]">
                ⌘K
              </kbd>
            </motion.button>

            {/* Real-time Autosave Indicator */}
            <div
              className={`hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[11px] font-bold ${
                syncState === 'saving'
                  ? 'border-blue-500/30 bg-blue-500/10 text-blue-500'
                  : syncState === 'error'
                  ? 'border-rose-500/30 bg-rose-500/10 text-rose-500'
                  : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500'
              }`}
            >
              {syncState === 'saving' ? (
                <>
                  <RefreshCw className="w-3 h-3 animate-spin" /> Menyimpan...
                </>
              ) : syncState === 'synced-local' ? (
                <>
                  <CloudOff className="w-3 h-3" /> Tersimpan Lokal
                </>
              ) : (
                <>
                  <Cloud className="w-3 h-3" />{' '}
                  {lastSyncedAt ? `Autosave ${lastSyncedAt}` : 'Cloud Sinkron'}
                </>
              )}
            </div>

            <NotificationCenter
              clients={clients}
              tickets={tickets}
              telemetry={telemetry}
              auditLogs={auditLogs}
              pendingProofsCount={pendingProofsCount}
              onClearCloudAudit={clearCloudAuditLogs}
              onNavigateTab={switchTab}
            />

            <PWAInstallButton appName={config.appName} logoUrl={config.logoUrl} compact />

            <motion.button
              type="button"
              whileHover={{ scale: 1.07, rotate: isDarkActive ? 15 : -12 }}
              whileTap={{ scale: 0.9 }}
              onClick={handleToggleDark}
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl border theme-border hover:bg-slate-500/10 transition-colors cursor-pointer shrink-0"
              title={isDarkActive ? 'Ubah ke Mode Terang' : 'Ubah ke Mode Gelap'}
              aria-label="Toggle mode gelap"
            >
              {isDarkActive ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-slate-600" />
              )}
            </motion.button>

            {firebaseUser?.photoURL && (
              <img
                src={firebaseUser.photoURL}
                referrerPolicy="no-referrer"
                alt={firebaseUser.displayName || 'Admin'}
                className="w-8 h-8 rounded-xl object-cover border theme-border hidden sm:block"
              />
            )}
          </div>
        </header>

        {/* Animated Page View */}
        <main className="flex-1 p-3.5 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto overflow-x-clip">
          <AnimatePresence mode="wait" custom={tabDirection}>
            <motion.div
              key={activeTab}
              custom={tabDirection}
              variants={PAGE_TRANSITION_VARIANTS}
              initial="enter"
              animate="center"
              exit="exit"
            >
              <Suspense fallback={<TabLoadingFallback />}>
                {activeTab === 'dashboard' && (
                  <DashboardTab
                    config={config}
                    clients={clients}
                    tickets={tickets}
                    odps={odps}
                    gisClients={gisClients}
                    telemetry={telemetry}
                    trafficHistory={trafficHistory}
                    sessionToken={sessionToken}
                    portalUrl={`${portalBaseUrl}?portal=client`}
                    selectedYear={selectedYear}
                    availableYears={availableYears}
                    onChangeYear={handleChangeYear}
                    onRefresh={refreshTelemetry}
                    onSaveClient={loggedSaveClient}
                    onSaveOdp={saveOdp}
                    onDeleteOdp={deleteOdp}
                    onSaveGisClient={saveGisClient}
                    onDeleteGisClient={deleteGisClient}
                    onNavigateTab={switchTab}
                    pendingProofsCount={pendingProofsCount}
                    notify={notify}
                  />
                )}

                {activeTab === 'pelanggan' && (
                  <PelangganTab
                    config={config}
                    clients={clients}
                    sessionToken={sessionToken}
                    portalBaseUrl={portalBaseUrl}
                    selectedYear={selectedYear}
                    availableYears={availableYears}
                    onChangeYear={handleChangeYear}
                    onSaveClient={loggedSaveClient}
                    onDeleteClient={loggedDeleteClient}
                    onUpdateConfig={updateConfig}
                    notify={notify}
                  />
                )}

                {activeTab === 'broadcast' && (
                  <BroadcastTab
                    config={config}
                    clients={clients}
                    sessionToken={sessionToken}
                    portalBaseUrl={portalBaseUrl}
                    paymentProofs={paymentProofs}
                    selectedYear={selectedYear}
                    availableYears={availableYears}
                    onChangeYear={handleChangeYear}
                    onSaveClient={loggedSaveClient}
                    onReviewProof={reviewPaymentProof}
                    onDeleteProof={deletePaymentProof}
                    onLogAudit={logCloudAudit}
                    notify={notify}
                  />
                )}

                {activeTab === 'ticketing' && (
                  <TicketingTab
                    clients={clients}
                    tickets={tickets}
                    selectedYear={selectedYear}
                    availableYears={availableYears}
                    onChangeYear={handleChangeYear}
                    onSaveTicket={loggedSaveTicket}
                    onDeleteTicket={loggedDeleteTicket}
                    notify={notify}
                  />
                )}

                {activeTab === 'laporan' && (
                  <LaporanTab
                    clients={clients}
                    expenses={expenses}
                    auditLogs={auditLogs}
                    selectedYear={selectedYear}
                    availableYears={availableYears}
                    onChangeYear={handleChangeYear}
                    onSaveExpense={loggedSaveExpense}
                    onDeleteExpense={loggedDeleteExpense}
                    notify={notify}
                  />
                )}

                {activeTab === 'brosur' && (
                  <BrosurTab config={config} sessionToken={sessionToken} notify={notify} />
                )}

                {activeTab === 'pengaturan' && (
                  <PengaturanTab
                    config={config}
                    clients={clients}
                    tickets={tickets}
                    expenses={expenses}
                    odps={odps}
                    gisClients={gisClients}
                    backups={backups}
                    firebaseUser={firebaseUser}
                    sessionToken={sessionToken}
                    isDarkActive={isDarkActive}
                    onToggleManualDark={handleToggleDark}
                    onUpdateConfig={updateConfig}
                    onCreateCloudBackup={createCloudBackup}
                    onRestoreCloudBackup={restoreCloudBackup}
                    onDeleteCloudBackup={deleteCloudBackup}
                    onSeedDemoToCloud={seedDemoDataToCloud}
                    onImportJsonWorkspace={handleImportJsonWorkspace}
                    sheetsProps={{
                      connectedEmail: sheetsEmail,
                      isConnected: Boolean(sheetsToken),
                      syncConfig: sheetsConfig,
                      syncing: sheetsSyncing,
                      errorMsg: sheetsError,
                      onConnect: handleConnectSheets,
                      onDisconnect: handleDisconnectSheets,
                      onCreateSpreadsheet: handleCreateSpreadsheet,
                      onLinkSpreadsheet: handleLinkSpreadsheet,
                      onToggleAutoSync: handleToggleSheetsAutoSync,
                      onPushNow: handlePushSheetsNow,
                      onPullNow: handlePullSheetsNow,
                    }}
                    notify={notify}
                  />
                )}
              </Suspense>
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Floating Mobile & Tablet Interactive Human Mascot (left side, clear of AI drawer & dock) */}
      <InteractiveMascot
        activeTab={activeTab}
        pendingProofsCount={pendingProofsCount}
        openTicketsCount={openTicketsCount}
        onNavigateTab={switchTab}
        variant="floating"
      />

      {/* Adaptive Floating Mobile & Tablet Bottom Dock (5 elevated color-coded buttons + safe area) */}
      <nav
        aria-label="Navigasi utama"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 flex justify-center px-2.5 pb-[max(0.55rem,env(safe-area-inset-bottom))] pointer-events-none"
      >
        <div className="pointer-events-auto relative w-full max-w-md rounded-3xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-blue-200/80 dark:border-slate-700/80 px-1.5 pt-2 pb-1.5 grid grid-cols-5 gap-0.5 shadow-[0_14px_34px_-10px_rgba(37,99,235,0.34)]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-6 top-0 h-[2.5px] rounded-b-full bg-gradient-to-r from-blue-500 via-cyan-400 to-fuchsia-500 animate-rainbow-bar"
          />
          {TAB_ORDER.slice(0, 4).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <motion.button
                key={tab.id}
                type="button"
                whileTap={{ scale: 0.88 }}
                onClick={() => switchTab(tab.id)}
                className="relative flex flex-col items-center justify-center gap-0.5 min-h-[54px] px-0.5 rounded-2xl text-[10px] font-extrabold transition-colors cursor-pointer"
              >
                <motion.span
                  animate={active ? { y: -8, scale: 1.1 } : { y: 0, scale: 1 }}
                  transition={{ type: 'spring', stiffness: 460, damping: 24 }}
                  className={`relative z-10 w-9 h-9 rounded-2xl flex items-center justify-center transition-all ${
                    active
                      ? `bg-gradient-to-br ${tab.gradient} text-white shadow-lg ${tab.shadow} ring-4 ring-white dark:ring-slate-900`
                      : `${tab.softBg} ${tab.iconColor}`
                  }`}
                >
                  {tab.icon}
                  {tab.id === 'broadcast' && pendingProofsCount > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-emerald-500 text-white text-[9px] font-black flex items-center justify-center tabular-nums ring-2 ring-white dark:ring-slate-900 animate-bounce">
                      {pendingProofsCount}
                    </span>
                  )}
                  {tab.id === 'ticketing' && openTicketsCount > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center tabular-nums ring-2 ring-white dark:ring-slate-900 animate-pulse">
                      {openTicketsCount}
                    </span>
                  )}
                </motion.span>
                <span
                  className={`truncate max-w-full leading-none relative z-10 transition-colors ${
                    active ? 'text-[var(--primary)] font-black -mt-1' : 'theme-text-muted'
                  }`}
                >
                  {tab.shortLabel}
                </span>
              </motion.button>
            );
          })}
          <motion.button
            type="button"
            whileTap={{ scale: 0.88 }}
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Menu lainnya"
            className="relative flex flex-col items-center justify-center gap-0.5 min-h-[54px] px-0.5 rounded-2xl text-[10px] font-extrabold transition-colors cursor-pointer"
          >
            <span
              className={`relative z-10 w-9 h-9 rounded-2xl flex items-center justify-center transition-all ${
                !TAB_ORDER.slice(0, 4).some((t) => t.id === activeTab)
                  ? 'bg-gradient-to-br from-indigo-500 to-fuchsia-500 text-white shadow-lg shadow-indigo-500/35 ring-4 ring-white dark:ring-slate-900 -translate-y-2'
                  : 'bg-slate-500/10 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Menu className="w-4 h-4 shrink-0" />
            </span>
            <span
              className={`leading-none ${
                !TAB_ORDER.slice(0, 4).some((t) => t.id === activeTab)
                  ? 'text-[var(--primary)] font-black -mt-1'
                  : 'theme-text-muted'
              }`}
            >
              Menu
            </span>
          </motion.button>
        </div>
      </nav>

      {/* AI Network & Billing Assistant Drawer */}
      <AiAssistantDrawer
        config={config}
        sessionToken={sessionToken}
        clients={clients}
        tickets={tickets}
        telemetry={telemetry}
        onNavigateTab={switchTab}
        onSaveClient={loggedSaveClient}
        notify={notify}
      />

      {/* Global Quick Search / Command Palette (Ctrl+K) */}
      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        clients={clients}
        tickets={tickets}
        portalBaseUrl={portalBaseUrl}
        isDarkActive={isDarkActive}
        onNavigateTab={switchTab}
        onRefreshTelemetry={refreshTelemetry}
        onToggleDark={handleToggleDark}
        onOpenPortalGlobal={() => setPortalMode(true)}
        notify={notify}
      />
      </div>
    </>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <MainApplication />
      </ErrorBoundary>
    </MotionConfig>
  );
}
