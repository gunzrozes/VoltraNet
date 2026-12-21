import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BarChart3,
  CheckCircle2,
  Cloud,
  CloudOff,
  Headset,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  Palette,
  RefreshCw,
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
  createBillingSpreadsheet,
  pullAllDataFromSheet,
  pushAllDataToSheet,
  verifyAndEnsureTabs,
} from './lib/googleSheets';
import { SheetsSyncConfig } from './components/GoogleSheetsPanel';
import { authorizedFetch, isNightTimeForAutoDark } from './lib/utils';
import { useWorkspaceSync } from './hooks/useWorkspaceSync';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { DashboardTab } from './components/DashboardTab';
import { PelangganTab } from './components/PelangganTab';
import { BroadcastTab } from './components/BroadcastTab';
import { TicketingTab } from './components/TicketingTab';
import { LaporanTab } from './components/LaporanTab';
import { BrosurTab } from './components/BrosurTab';
import { PengaturanTab } from './components/PengaturanTab';
import { PublicPortalView } from './components/PublicPortalView';
import { AiAssistantDrawer } from './components/AiAssistantDrawer';
import { OfflineIndicator, PWAInstallButton, PWAInstallPopup } from './components/PWAInstallPrompt';

const TAB_ORDER: Array<{ id: TabId; label: string; shortLabel: string; icon: React.ReactNode }> = [
  { id: 'dashboard', label: 'Dashboard Operasional', shortLabel: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
  { id: 'pelanggan', label: 'Database Klien', shortLabel: 'Klien', icon: <Users className="w-4 h-4" /> },
  { id: 'broadcast', label: 'Broadcast & Isolir', shortLabel: 'Broadcast', icon: <Megaphone className="w-4 h-4" /> },
  { id: 'ticketing', label: 'Tiket Gangguan', shortLabel: 'Tiket', icon: <Headset className="w-4 h-4" /> },
  { id: 'laporan', label: 'Keuangan & ROI', shortLabel: 'Laporan', icon: <BarChart3 className="w-4 h-4" /> },
  { id: 'brosur', label: 'Brosur Studio HD', shortLabel: 'Brosur', icon: <Palette className="w-4 h-4" /> },
  { id: 'pengaturan', label: 'Pengaturan Sistem', shortLabel: 'Setelan', icon: <Settings className="w-4 h-4" /> },
];

const INITIAL_TELEMETRY: MikroTikTelemetry = {
  cpu: 22,
  mem: 41,
  uptime: '14d 06:42:19',
  boardName: 'RB4011iGS+ (Sync Ready)',
  version: '7.16.1 (stable)',
  rx: 38_500_000,
  tx: 14_200_000,
  onlineUsers: [],
  simpleQueues: [],
  queueTypes: ['default', 'pcq-upload-default', 'pcq-download-default'],
  sosmedTraffic: {
    youtube: 48 * 1024 * 1024 * 1024,
    tiktok: 32 * 1024 * 1024 * 1024,
    facebook: 14 * 1024 * 1024 * 1024,
    instagram: 19 * 1024 * 1024 * 1024,
    games: 24 * 1024 * 1024 * 1024,
  },
  lastUpdate: Date.now(),
  isConnected: true,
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
    updateConfig,
    saveClient,
    deleteClient,
    saveTicket,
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
  } = useWorkspaceSync(sessionToken, notify);

  const isAuthenticated = Boolean(firebaseUser || sessionToken);

  // Navigation & Responsive Drawer State
  const [activeTab, setActiveTab] = useState<TabId>('dashboard');
  const [tabDirection, setTabDirection] = useState<1 | -1>(1);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const switchTab = useCallback(
    (nextTab: TabId) => {
      const currIdx = TAB_ORDER.findIndex((t) => t.id === activeTab);
      const nextIdx = TAB_ORDER.findIndex((t) => t.id === nextTab);
      setTabDirection(nextIdx >= currIdx ? 1 : -1);
      setActiveTab(nextTab);
      setMobileMenuOpen(false);
    },
    [activeTab]
  );

  // Theme & Auto Dark Mode by Time of Day
  const [manualDarkOverride, setManualDarkOverride] = useState<boolean | null>(null);
  const [isDarkActive, setIsDarkActive] = useState<boolean>(() => isNightTimeForAutoDark());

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

  // Telemetry & Traffic History Polling
  const [telemetry, setTelemetry] = useState<MikroTikTelemetry>(INITIAL_TELEMETRY);
  const [trafficHistory, setTrafficHistory] = useState<Array<{ label: string; rx: number; tx: number }>>(() => [
    { label: '00:00', rx: 32, tx: 11 },
    { label: '00:05', rx: 36, tx: 13 },
    { label: '00:10', rx: 38.5, tx: 14.2 },
  ]);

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
        const rxMbps = Number((nextTel.rx / 1_000_000).toFixed(2));
        const txMbps = Number((nextTel.tx / 1_000_000).toFixed(2));
        setTrafficHistory((prev) => [...prev.slice(-19), { label: nowLabel, rx: rxMbps, tx: txMbps }]);
      }
    } catch {
      // keep existing telemetry smoothly
    }
  }, [isAuthenticated, sessionToken, config.mikrotik, clients]);

  useEffect(() => {
    if (!isAuthenticated) return;
    refreshTelemetry();
    const timer = window.setInterval(refreshTelemetry, 5000);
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

  // --- GOOGLE SHEETS AUTO-SYNC (token strictly in memory; metadata only in localStorage) ---
  const sheetsMetaKey = `gunz_sheets_meta_v1_${firebaseUser?.uid || 'local'}`;
  const [sheetsToken, setSheetsToken] = useState<string | null>(null);
  const [sheetsEmail, setSheetsEmail] = useState<string>('');
  const [sheetsSyncing, setSheetsSyncing] = useState(false);
  const [sheetsError, setSheetsError] = useState<string | null>(null);
  const [sheetsConfig, setSheetsConfig] = useState<SheetsSyncConfig>({
    spreadsheetId: '',
    spreadsheetUrl: '',
    spreadsheetTitle: '',
    autoSync: false,
    lastSyncAt: '',
  });
  const sheetsTimerRef = useRef<number | null>(null);
  const sheetsSkipNextAutoRef = useRef<boolean>(true);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(sheetsMetaKey);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<SheetsSyncConfig>;
        setSheetsConfig({
          spreadsheetId: String(parsed.spreadsheetId || ''),
          spreadsheetUrl: String(parsed.spreadsheetUrl || ''),
          spreadsheetTitle: String(parsed.spreadsheetTitle || ''),
          autoSync: Boolean(parsed.autoSync),
          lastSyncAt: String(parsed.lastSyncAt || ''),
        });
      }
    } catch {
      // ignore storage errors
    }
  }, [sheetsMetaKey]);

  const persistSheetsMeta = useCallback(
    (next: SheetsSyncConfig) => {
      setSheetsConfig(next);
      try {
        localStorage.setItem(sheetsMetaKey, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
    },
    [sheetsMetaKey]
  );

  // Clear in-memory Sheets token when Firebase user signs out
  useEffect(() => {
    if (!firebaseUser) {
      clearSheetsAccessToken();
      setSheetsToken(null);
      setSheetsEmail('');
    }
  }, [firebaseUser]);

  const handleSheetsError = useCallback(
    (err: unknown, fallback: string) => {
      const msg = err instanceof Error ? err.message : fallback;
      setSheetsError(msg);
      if (err instanceof SheetsApiError && (err.status === 401 || err.status === 403)) {
        clearSheetsAccessToken();
        setSheetsToken(null);
      }
      notify('error', msg);
    },
    [notify]
  );

  const handleConnectSheets = useCallback(async () => {
    setSheetsSyncing(true);
    setSheetsError(null);
    try {
      const { token, email } = await connectGoogleSheetsPopup();
      setSheetsToken(token);
      setSheetsEmail(email);
      sheetsSkipNextAutoRef.current = true;
      notify('success', `Google Sheets terhubung (${email || 'akun Google'}).`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghubungkan Google Sheets.');
    } finally {
      setSheetsSyncing(false);
    }
  }, [notify]);

  const handleDisconnectSheets = useCallback(() => {
    clearSheetsAccessToken();
    setSheetsToken(null);
    setSheetsEmail('');
    setSheetsError(null);
    notify('info', 'Koneksi sesi Google Sheets diputus.');
  }, [notify]);

  const handleCreateSpreadsheet = useCallback(async () => {
    if (!sheetsToken) return;
    setSheetsSyncing(true);
    setSheetsError(null);
    try {
      const created = await createBillingSpreadsheet(sheetsToken, config.appName);
      const res = await pushAllDataToSheet(sheetsToken, created.spreadsheetId, {
        clients,
        tickets,
        expenses,
        odps,
      });
      persistSheetsMeta({
        spreadsheetId: created.spreadsheetId,
        spreadsheetUrl: created.spreadsheetUrl,
        spreadsheetTitle: created.title,
        autoSync: true,
        lastSyncAt: res.syncedAt,
      });
      sheetsSkipNextAutoRef.current = true;
      notify('success', `Spreadsheet "${created.title}" dibuat & data awal tersinkron!`);
    } catch (err) {
      handleSheetsError(err, 'Gagal membuat Google Spreadsheet baru.');
    } finally {
      setSheetsSyncing(false);
    }
  }, [sheetsToken, config.appName, clients, tickets, expenses, odps, persistSheetsMeta, handleSheetsError, notify]);

  const handleLinkSpreadsheet = useCallback(
    async (spreadsheetId: string) => {
      if (!sheetsToken) return;
      setSheetsSyncing(true);
      setSheetsError(null);
      try {
        const info = await verifyAndEnsureTabs(sheetsToken, spreadsheetId);
        persistSheetsMeta({
          spreadsheetId: info.spreadsheetId,
          spreadsheetUrl: info.spreadsheetUrl,
          spreadsheetTitle: info.title,
          autoSync: false,
          lastSyncAt: '',
        });
        sheetsSkipNextAutoRef.current = true;
        notify(
          'success',
          `Spreadsheet "${info.title}" ditautkan. Klik "Kirim ke Sheets" atau aktifkan Sinkron Otomatis.`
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
      sheetsSkipNextAutoRef.current = true;
      persistSheetsMeta({ ...sheetsConfig, autoSync: enabled });
      notify(
        'info',
        enabled
          ? 'Sinkronisasi otomatis Google Sheets diaktifkan.'
          : 'Sinkronisasi otomatis Google Sheets dimatikan.'
      );
    },
    [sheetsConfig, persistSheetsMeta, notify]
  );

  const handlePushSheetsNow = useCallback(async () => {
    if (!sheetsToken || !sheetsConfig.spreadsheetId) return;
    setSheetsSyncing(true);
    setSheetsError(null);
    try {
      const res = await pushAllDataToSheet(sheetsToken, sheetsConfig.spreadsheetId, {
        clients,
        tickets,
        expenses,
        odps,
      });
      persistSheetsMeta({ ...sheetsConfig, lastSyncAt: res.syncedAt });
      sheetsSkipNextAutoRef.current = true;
      notify('success', `Data berhasil disinkronkan ke Google Sheets (${res.updatedCells} sel).`);
    } catch (err) {
      handleSheetsError(err, 'Gagal mengirim data ke Google Sheets.');
    } finally {
      setSheetsSyncing(false);
    }
  }, [sheetsToken, sheetsConfig, clients, tickets, expenses, odps, persistSheetsMeta, handleSheetsError, notify]);

  const handlePullSheetsNow = useCallback(async () => {
    if (!sheetsToken || !sheetsConfig.spreadsheetId) return;
    setSheetsSyncing(true);
    setSheetsError(null);
    try {
      const data = await pullAllDataFromSheet(sheetsToken, sheetsConfig.spreadsheetId);
      sheetsSkipNextAutoRef.current = true;
      for (const c of data.clients) await saveClient(c);
      for (const t of data.tickets) await saveTicket(t);
      for (const e of data.expenses) await saveExpense(e);
      for (const o of data.odps) await saveOdp(o);
      const syncedAt = new Date().toLocaleTimeString('id-ID');
      persistSheetsMeta({ ...sheetsConfig, lastSyncAt: syncedAt });
      notify(
        'success',
        `Berhasil menarik ${data.clients.length} klien, ${data.tickets.length} tiket, ${data.expenses.length} pengeluaran, & ${data.odps.length} ODP.`
      );
    } catch (err) {
      handleSheetsError(err, 'Gagal menarik data dari Google Sheets.');
    } finally {
      setSheetsSyncing(false);
    }
  }, [sheetsToken, sheetsConfig, saveClient, saveTicket, saveExpense, saveOdp, persistSheetsMeta, handleSheetsError, notify]);

  // Debounced auto-sync to Google Sheets on data changes while connected & enabled
  useEffect(() => {
    if (!sheetsToken || !sheetsConfig.spreadsheetId || !sheetsConfig.autoSync) return;
    if (sheetsSkipNextAutoRef.current) {
      sheetsSkipNextAutoRef.current = false;
      return;
    }
    if (sheetsTimerRef.current) window.clearTimeout(sheetsTimerRef.current);
    sheetsTimerRef.current = window.setTimeout(async () => {
      try {
        setSheetsSyncing(true);
        const res = await pushAllDataToSheet(sheetsToken, sheetsConfig.spreadsheetId, {
          clients,
          tickets,
          expenses,
          odps,
        });
        persistSheetsMeta({ ...sheetsConfig, lastSyncAt: res.syncedAt });
        setSheetsError(null);
      } catch (err) {
        handleSheetsError(err, 'Sinkron otomatis Google Sheets gagal.');
      } finally {
        setSheetsSyncing(false);
      }
    }, 2500);

    return () => {
      if (sheetsTimerRef.current) window.clearTimeout(sheetsTimerRef.current);
    };
  }, [clients, tickets, expenses, odps, sheetsToken, sheetsConfig.spreadsheetId, sheetsConfig.autoSync]);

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

  // Global Toast Overlay
  const toastOverlay = (
    <div className="fixed top-4 right-4 z-[100] flex flex-col gap-2 max-w-sm pointer-events-none">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            initial={{ opacity: 0, x: 40, scale: 0.94 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 40, scale: 0.94 }}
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
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{t.text}</span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );

  if (portalMode) {
    return (
      <>
        {toastOverlay}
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
      </>
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-white">
        <div className="flex items-center gap-3 text-sm font-bold animate-pulse">
          <Wifi className="w-5 h-5 text-blue-500" /> Memuat sesi workspace...
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <>
        {toastOverlay}
        <OfflineIndicator />
        <PWAInstallPopup appName={config.appName} />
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

  return (
    <div
      className="min-h-screen flex flex-col lg:flex-row relative"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {toastOverlay}
      <OfflineIndicator />
      <PWAInstallPopup appName={config.appName} />

      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col border-r theme-border theme-card shrink-0 sticky top-0 h-screen transition-all duration-300 z-20 ${
          sidebarCollapsed ? 'w-20' : 'w-64'
        }`}
      >
        <div className="p-4 border-b theme-border flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            {config.logoUrl ? (
              <img
                src={config.logoUrl}
                referrerPolicy="no-referrer"
                alt={config.appName}
                className="w-10 h-10 rounded-xl object-cover shrink-0 border theme-border"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shrink-0 shadow">
                <Wifi className="w-5 h-5" />
              </div>
            )}
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <h1 className="font-black text-sm truncate">{config.appName}</h1>
                <p className="text-[10px] theme-text-muted uppercase tracking-widest font-bold">
                  Enterprise ISP
                </p>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((v) => !v)}
            className="p-1.5 rounded-lg hover:bg-slate-500/10 theme-text-muted cursor-pointer"
            aria-label="Toggle sidebar"
          >
            <Menu className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto">
          {TAB_ORDER.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => switchTab(tab.id)}
                title={sidebarCollapsed ? tab.label : undefined}
                aria-label={tab.label}
                className={`w-full flex items-center ${
                  sidebarCollapsed ? 'justify-center px-2' : 'gap-3 px-3.5'
                } py-3 rounded-2xl text-xs font-bold transition-all cursor-pointer relative ${
                  active
                    ? 'bg-[var(--primary)] text-white shadow-lg shadow-blue-500/20'
                    : 'hover:bg-slate-500/10 theme-text-muted hover:text-[var(--text-main)]'
                }`}
              >
                <span className="shrink-0">{tab.icon}</span>
                {!sidebarCollapsed && <span className="truncate">{tab.label}</span>}
                {tab.id === 'ticketing' && openTicketsCount > 0 && (
                  <span
                    className={`${
                      sidebarCollapsed ? 'absolute top-1.5 right-1.5 w-2 h-2 p-0' : 'ml-auto px-2 py-0.5'
                    } rounded-full bg-rose-500 text-white text-[10px] font-black tabular-nums`}
                  >
                    {sidebarCollapsed ? '' : openTicketsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t theme-border space-y-2">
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
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-rose-500/10 text-rose-500 hover:bg-rose-500 hover:text-white font-bold text-xs transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!sidebarCollapsed && <span>Keluar</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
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
              className="relative w-72 max-w-[85vw] h-full theme-card border-r theme-border p-4 flex flex-col z-10"
            >
              <div className="flex items-center justify-between pb-4 border-b theme-border">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center">
                    <Wifi className="w-4 h-4" />
                  </div>
                  <span className="font-black text-sm">{config.appName}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-2 rounded-xl theme-text-muted hover:text-rose-500 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="flex-1 py-4 space-y-1.5 overflow-y-auto">
                {TAB_ORDER.map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => switchTab(tab.id)}
                      className={`w-full flex items-center gap-3 px-4 py-3.5 min-h-[48px] rounded-2xl text-xs font-bold transition-all cursor-pointer ${
                        active
                          ? 'bg-[var(--primary)] text-white shadow'
                          : 'theme-text-muted hover:bg-slate-500/10'
                      }`}
                    >
                      <span className="shrink-0">{tab.icon}</span>
                      <span className="truncate">{tab.label}</span>
                      {tab.id === 'ticketing' && openTicketsCount > 0 && (
                        <span className="ml-auto px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black tabular-nums">
                          {openTicketsCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
              <div className="space-y-2 pb-[env(safe-area-inset-bottom)]">
                <PWAInstallButton appName={config.appName} />
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full py-3 rounded-xl bg-rose-500/10 text-rose-500 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" /> Keluar Sesi
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:pb-0">
        {/* Compact Sticky Top Header */}
        <header className="sticky top-0 z-10 border-b theme-border theme-card px-3 sm:px-6 pt-[max(0.65rem,env(safe-area-inset-top))] pb-2.5 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border theme-border hover:bg-slate-500/10 cursor-pointer shrink-0"
              aria-label="Buka menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h2 className="font-black text-sm sm:text-base truncate">
                {currentTabMeta.label}
              </h2>
              <p className="text-[10px] theme-text-muted hidden sm:block lg:hidden">
                Geser kiri/kanan pada layar sentuh untuk berpindah halaman
              </p>
              <p className="text-[10px] theme-text-muted hidden lg:block">
                {config.appName} · Panel Operasional &amp; Billing ISP
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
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

            <PWAInstallButton appName={config.appName} compact />

            <button
              type="button"
              onClick={handleToggleDark}
              className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl border theme-border hover:bg-slate-500/10 transition-colors cursor-pointer shrink-0"
              title={isDarkActive ? 'Ubah ke Mode Terang' : 'Ubah ke Mode Gelap'}
              aria-label="Toggle mode gelap"
            >
              {isDarkActive ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-slate-600" />
              )}
            </button>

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
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, x: tabDirection * 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -tabDirection * 24 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            >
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
                  onRefresh={refreshTelemetry}
                  onSaveClient={saveClient}
                  onSaveOdp={saveOdp}
                  onDeleteOdp={deleteOdp}
                  onSaveGisClient={saveGisClient}
                  onDeleteGisClient={deleteGisClient}
                  notify={notify}
                />
              )}

              {activeTab === 'pelanggan' && (
                <PelangganTab
                  config={config}
                  clients={clients}
                  sessionToken={sessionToken}
                  portalBaseUrl={portalBaseUrl}
                  onSaveClient={saveClient}
                  onDeleteClient={deleteClient}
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
                  onSaveClient={saveClient}
                  notify={notify}
                />
              )}

              {activeTab === 'ticketing' && (
                <TicketingTab
                  clients={clients}
                  tickets={tickets}
                  onSaveTicket={saveTicket}
                  notify={notify}
                />
              )}

              {activeTab === 'laporan' && (
                <LaporanTab
                  clients={clients}
                  expenses={expenses}
                  onSaveExpense={saveExpense}
                  onDeleteExpense={deleteExpense}
                  notify={notify}
                />
              )}

              {activeTab === 'brosur' && (
                <BrosurTab config={config} notify={notify} />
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
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Adaptive Mobile & Tablet Bottom Navigation (5 roomy buttons + safe area) */}
      <nav
        aria-label="Navigasi utama"
        className="lg:hidden fixed bottom-0 inset-x-0 z-20 flex justify-center pointer-events-none"
      >
        <div className="pointer-events-auto w-full md:max-w-lg md:rounded-t-2xl md:border-x theme-card border-t theme-border px-1.5 pt-1.5 pb-[max(0.45rem,env(safe-area-inset-bottom))] grid grid-cols-5 gap-1 shadow-[0_-4px_20px_-8px_rgba(15,23,42,0.2)]">
          {TAB_ORDER.slice(0, 4).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => switchTab(tab.id)}
                className={`relative flex flex-col items-center justify-center gap-1 min-h-[50px] px-1 rounded-xl text-[10px] font-bold transition-colors cursor-pointer ${
                  active
                    ? 'text-[var(--primary)] bg-[color-mix(in_srgb,var(--primary)_10%,transparent)]'
                    : 'theme-text-muted hover:bg-slate-500/10'
                }`}
              >
                <span className="shrink-0">{tab.icon}</span>
                <span className="truncate max-w-full leading-none">{tab.shortLabel}</span>
                {tab.id === 'ticketing' && openTicketsCount > 0 && (
                  <span className="absolute top-1.5 right-2 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center tabular-nums">
                    {openTicketsCount}
                  </span>
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className={`flex flex-col items-center justify-center gap-1 min-h-[50px] px-1 rounded-xl text-[10px] font-bold transition-colors cursor-pointer ${
              !TAB_ORDER.slice(0, 4).some((t) => t.id === activeTab)
                ? 'text-[var(--primary)] bg-[color-mix(in_srgb,var(--primary)_10%,transparent)]'
                : 'theme-text-muted hover:bg-slate-500/10'
            }`}
          >
            <Menu className="w-4 h-4 shrink-0" />
            <span className="leading-none">Menu</span>
          </button>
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
        onSaveClient={saveClient}
        notify={notify}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApplication />
    </ErrorBoundary>
  );
}
