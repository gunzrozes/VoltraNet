import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import Chart from 'chart.js/auto';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Ban,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Copy,
  Cpu,
  Download,
  Flame,
  Gamepad2,
  Gauge,
  HardDrive,
  Headset,
  KeyRound,
  Layers,
  MapPin,
  Megaphone,
  Network,
  Pause,
  Play,
  Plus,
  Power,
  RefreshCw,
  Router,
  Search,
  Send,
  Settings2,
  Share2,
  ShieldCheck,
  Trash2,
  Tv,
  UserPlus,
  Users,
  Wallet,
  WifiOff,
  X,
} from 'lucide-react';
import {
  AppConfig,
  ClientRecord,
  GisClientMarker,
  LIST_BULAN,
  MikroTikTelemetry,
  OdpNode,
  TabId,
  TicketRecord,
} from '../types/billing';
import {
  authorizedFetch,
  extractRecordYear,
  formatBytes,
  formatPhoneID,
  formatRupiah,
  getUnpaidMonthsUntilNow,
} from '../lib/utils';
import { GisMapSection } from './GisMapSection';
import { YearPeriodSelect } from './YearPeriodSelect';

interface DashboardTabProps {
  config: AppConfig;
  clients: ClientRecord[];
  tickets: TicketRecord[];
  odps: OdpNode[];
  gisClients: GisClientMarker[];
  telemetry: MikroTikTelemetry;
  trafficHistory: Array<{ label: string; rx: number; tx: number }>;
  sessionToken: string | null;
  portalUrl: string;
  selectedYear?: string;
  availableYears?: string[];
  onChangeYear?: (year: string) => void;
  onRefresh: () => void;
  onSaveClient: (client: ClientRecord) => Promise<void> | void;
  onSaveOdp: (odp: OdpNode) => Promise<void> | void;
  onDeleteOdp: (id: string) => Promise<void> | void;
  onSaveGisClient: (marker: GisClientMarker) => Promise<void> | void;
  onDeleteGisClient: (id: string) => Promise<void> | void;
  onNavigateTab?: (tab: TabId) => void;
  pendingProofsCount?: number;
  notify: (type: 'success' | 'error' | 'info' | 'warning', text: string) => void;
}

type SubTabId = 'users' | 'queues' | 'apps' | 'gis';

const SPRING_FAST = { type: 'spring' as const, stiffness: 380, damping: 28 };

export const DashboardTab: React.FC<DashboardTabProps> = ({
  config,
  clients,
  tickets,
  odps,
  gisClients,
  telemetry,
  trafficHistory,
  sessionToken,
  portalUrl,
  selectedYear = 'all',
  availableYears = [],
  onChangeYear,
  onRefresh,
  onSaveClient,
  onSaveOdp,
  onDeleteOdp,
  onSaveGisClient,
  onDeleteGisClient,
  onNavigateTab,
  pendingProofsCount = 0,
  notify,
}) => {
  const chartCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartInstanceRef = useRef<Chart | null>(null);

  const [activeSubTab, setActiveSubTab] = useState<SubTabId>('users');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ONLINE' | 'OFFLINE'>('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'Static' | 'PPPoE' | 'Hotspot'>('ALL');
  const [queueModalOpen, setQueueModalOpen] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [copiedNoc, setCopiedNoc] = useState(false);
  const [copiedPortal, setCopiedPortal] = useState(false);

  const [qName, setQName] = useState('');
  const [qTarget, setQTarget] = useState('');
  const [qMaxUp, setQMaxUp] = useState('5M');
  const [qMaxDown, setQMaxDown] = useState('10M');
  const [qParent, setQParent] = useState('none');
  const [qType, setQType] = useState('default');
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [busyQueueKey, setBusyQueueKey] = useState<string | null>(null);
  const [confirmDeleteQueueKey, setConfirmDeleteQueueKey] = useState<string | null>(null);

  // Strict honesty: only treat router as online when live source is connected
  const routerOnline = Boolean(telemetry.isConnected && telemetry.source !== 'standby');

  const safeCpu = routerOnline ? Math.min(100, Math.max(0, Number(telemetry.cpu) || 0)) : 0;
  const safeMem = routerOnline ? Math.min(100, Math.max(0, Number(telemetry.mem) || 0)) : 0;
  const safeRx = routerOnline ? Math.max(0, Number(telemetry.rx) || 0) : 0;
  const safeTx = routerOnline ? Math.max(0, Number(telemetry.tx) || 0) : 0;
  const rxMbps = (safeRx / 1_000_000).toFixed(2);
  const txMbps = (safeTx / 1_000_000).toFixed(2);
  const safeUptime = routerOnline && telemetry.uptime ? telemetry.uptime : '-';
  const safeBoard =
    routerOnline && telemetry.boardName && telemetry.boardName !== 'Belum Terhubung'
      ? telemetry.boardName
      : 'Belum Terhubung';
  const safeVersion = routerOnline && telemetry.version ? telemetry.version : '-';

  const safeSosmed = useMemo(
    () =>
      routerOnline
        ? {
            youtube: Math.max(0, Number(telemetry.sosmedTraffic?.youtube) || 0),
            tiktok: Math.max(0, Number(telemetry.sosmedTraffic?.tiktok) || 0),
            facebook: Math.max(0, Number(telemetry.sosmedTraffic?.facebook) || 0),
            instagram: Math.max(0, Number(telemetry.sosmedTraffic?.instagram) || 0),
            games: Math.max(0, Number(telemetry.sosmedTraffic?.games) || 0),
          }
        : { youtube: 0, tiktok: 0, facebook: 0, instagram: 0, games: 0 },
    [routerOnline, telemetry.sosmedTraffic]
  );

  const safeQueues = useMemo(
    () => (routerOnline && Array.isArray(telemetry.simpleQueues) ? telemetry.simpleQueues : []),
    [routerOnline, telemetry.simpleQueues]
  );

  // Strictly flat 0 Mbps points when router is disconnected
  const chartPoints = useMemo(() => {
    if (!routerOnline) {
      if (trafficHistory.length === 0) {
        return [
          { label: '-', rx: 0, tx: 0 },
          { label: 'Offline', rx: 0, tx: 0 },
        ];
      }
      if (trafficHistory.length === 1) {
        return [
          { label: trafficHistory[0].label, rx: 0, tx: 0 },
          { label: 'Offline', rx: 0, tx: 0 },
        ];
      }
      return trafficHistory.map((p) => ({ label: p.label, rx: 0, tx: 0 }));
    }
    if (trafficHistory.length === 1) {
      return [trafficHistory[0], { ...trafficHistory[0] }];
    }
    return trafficHistory;
  }, [routerOnline, trafficHistory]);

  const peakTraffic = useMemo(() => {
    let maxRx = 0;
    let maxTx = 0;
    for (const p of chartPoints) {
      if (p.rx > maxRx) maxRx = p.rx;
      if (p.tx > maxTx) maxTx = p.tx;
    }
    return { maxRx, maxTx };
  }, [chartPoints]);

  // Lightweight Chart.js render (animation: false for zero jank)
  useEffect(() => {
    if (!chartCanvasRef.current) return;
    const ctx = chartCanvasRef.current.getContext('2d');
    if (!ctx) return;

    const labels = chartPoints.map((p) => p.label);
    const rxData = chartPoints.map((p) => p.rx);
    const txData = chartPoints.map((p) => p.tx);

    if (!chartInstanceRef.current) {
      const rxGrad = ctx.createLinearGradient(0, 0, 0, 260);
      rxGrad.addColorStop(0, 'rgba(16, 185, 129, 0.24)');
      rxGrad.addColorStop(1, 'rgba(16, 185, 129, 0.0)');

      const txGrad = ctx.createLinearGradient(0, 0, 0, 260);
      txGrad.addColorStop(0, 'rgba(37, 99, 235, 0.20)');
      txGrad.addColorStop(1, 'rgba(37, 99, 235, 0.0)');

      chartInstanceRef.current = new Chart(ctx, {
        type: 'line',
        data: {
          labels,
          datasets: [
            {
              label: 'Download / RX (Mbps)',
              data: rxData,
              borderColor: routerOnline ? '#10b981' : '#94a3b8',
              backgroundColor: routerOnline ? rxGrad : 'rgba(148, 163, 184, 0.06)',
              borderWidth: 2,
              borderDash: routerOnline ? [] : [5, 5],
              fill: true,
              tension: routerOnline ? 0.32 : 0,
              pointRadius: 0,
              pointHoverRadius: 4,
            },
            {
              label: 'Upload / TX (Mbps)',
              data: txData,
              borderColor: routerOnline ? '#2563eb' : '#cbd5e1',
              backgroundColor: routerOnline ? txGrad : 'rgba(148, 163, 184, 0.03)',
              borderWidth: 2,
              borderDash: routerOnline ? [] : [3, 4],
              fill: true,
              tension: routerOnline ? 0.32 : 0,
              pointRadius: 0,
              pointHoverRadius: 4,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          interaction: { mode: 'index', intersect: false },
          scales: {
            x: {
              grid: { display: false },
              ticks: { font: { size: 10 }, color: '#64748b', maxTicksLimit: 8 },
            },
            y: {
              beginAtZero: true,
              suggestedMax: 10,
              grid: { color: 'rgba(148, 163, 184, 0.16)' },
              ticks: {
                font: { size: 10 },
                color: '#64748b',
                callback: (v) => `${v} Mbps`,
              },
            },
          },
          plugins: {
            legend: {
              display: false,
            },
            tooltip: {
              enabled: true,
              backgroundColor: 'rgba(15, 23, 42, 0.92)',
              titleFont: { size: 11, weight: 'bold' },
              bodyFont: { size: 11 },
              padding: 10,
              cornerRadius: 10,
              callbacks: {
                label: (item) => `${item.dataset.label}: ${Number(item.raw || 0).toFixed(2)} Mbps`,
              },
            },
          },
        },
      });
    } else {
      const chart = chartInstanceRef.current;
      chart.data.labels = labels;
      chart.data.datasets[0].data = rxData;
      chart.data.datasets[1].data = txData;
      chart.data.datasets[0].borderColor = routerOnline ? '#10b981' : '#94a3b8';
      chart.data.datasets[1].borderColor = routerOnline ? '#2563eb' : '#cbd5e1';
      (chart.data.datasets[0] as unknown as { borderDash: number[]; tension: number }).borderDash =
        routerOnline ? [] : [5, 5];
      (chart.data.datasets[1] as unknown as { borderDash: number[]; tension: number }).borderDash =
        routerOnline ? [] : [3, 4];
      (chart.data.datasets[0] as unknown as { tension: number }).tension = routerOnline ? 0.32 : 0;
      (chart.data.datasets[1] as unknown as { tension: number }).tension = routerOnline ? 0.32 : 0;
      chart.update('none');
    }
  }, [chartPoints, routerOnline]);

  useEffect(() => {
    return () => {
      chartInstanceRef.current?.destroy();
      chartInstanceRef.current = null;
    };
  }, []);

  const currentMonthLabel = LIST_BULAN[new Date().getMonth()];
  const currentYear = new Date().getFullYear();

  const scopedClients = useMemo(() => {
    if (selectedYear === 'all') return clients;
    return clients.filter((c) => (extractRecordYear(c.period) || String(currentYear)) === selectedYear);
  }, [clients, selectedYear, currentYear]);

  const scopedTickets = useMemo(() => {
    if (selectedYear === 'all') return tickets;
    return tickets.filter((t) => extractRecordYear(t.tglLapor) === selectedYear);
  }, [tickets, selectedYear]);

  const kpis = useMemo(() => {
    let paidThisMonth = 0;
    let collectedThisMonth = 0;
    let potentialThisMonth = 0;
    let totalUnpaidMonths = 0;
    let totalDebt = 0;
    let allocatedMbps = 0;
    let staticCount = 0;
    let pppoeCount = 0;
    let hotspotCount = 0;

    scopedClients.forEach((c) => {
      const price = Number(c.price) || 0;
      potentialThisMonth += price;
      const unpaid = getUnpaidMonthsUntilNow(c);
      totalUnpaidMonths += unpaid.length;
      totalDebt += unpaid.length * price;

      if (c.months?.[currentMonthLabel] === 'Lunas') {
        paidThisMonth++;
        collectedThisMonth += price;
      }

      if (c.tipeAkun === 'PPPoE') pppoeCount++;
      else if (c.tipeAkun === 'Hotspot') hotspotCount++;
      else staticCount++;

      const m = (c.package || '').match(/(\d+)\s*Mbps/i);
      allocatedMbps += m ? parseInt(m[1], 10) : 0;
    });

    const collectionRate =
      potentialThisMonth > 0 ? Math.round((collectedThisMonth / potentialThisMonth) * 100) : 0;
    const pendingTickets = scopedTickets.filter((t) => t.status === 'Menunggu').length;
    const activeTickets = scopedTickets.filter((t) => t.status !== 'Selesai').length;

    const totalPorts = odps.reduce((sum, o) => sum + (Number(o.totalPort) || 0), 0);
    const usedPorts = odps.reduce((sum, o) => sum + (Number(o.usedPort) || 0), 0);

    return {
      totalClients: scopedClients.length,
      paidThisMonth,
      collectedThisMonth,
      potentialThisMonth,
      collectionRate,
      totalUnpaidMonths,
      totalDebt,
      allocatedMbps,
      staticCount,
      pppoeCount,
      hotspotCount,
      pendingTickets,
      activeTickets,
      totalPorts,
      usedPorts,
    };
  }, [scopedClients, scopedTickets, odps, currentMonthLabel]);

  const topOverdueClients = useMemo(() => {
    return scopedClients
      .map((c) => {
        const unpaid = getUnpaidMonthsUntilNow(c);
        const debt = unpaid.length * (Number(c.price) || 0);
        return { client: c, unpaid, debt };
      })
      .filter((x) => x.unpaid.length > 0)
      .sort((a, b) => b.debt - a.debt || b.unpaid.length - a.unpaid.length)
      .slice(0, 5);
  }, [scopedClients]);

  // Honest user telemetry mapping: strictly OFFLINE & 0 B when router disconnected
  const allUsers = useMemo(() => {
    const tele = routerOnline && Array.isArray(telemetry.onlineUsers) ? telemetry.onlineUsers : [];
    return clients.map((c) => {
      if (!routerOnline) {
        return {
          client: c,
          name: c.id || c.name,
          displayName: c.name,
          ip: c.ip,
          tipe: c.tipeAkun,
          isOnline: false,
          uptime: 'Offline',
          bytesRx: 0,
          bytesTx: 0,
          maxUpload: c.maxUpload || '-',
          maxDownload: c.maxDownload || '-',
        };
      }
      const matched = tele.find(
        (u) =>
          (u.ip && c.ip && u.ip.trim() === c.ip.trim()) ||
          (u.name && (u.name.trim() === c.id.trim() || u.name.trim() === c.name.trim()))
      );
      const isOnline = matched ? matched.status === 'ONLINE' : false;
      return {
        client: c,
        name: c.id || c.name,
        displayName: c.name,
        ip: c.ip,
        tipe: c.tipeAkun,
        isOnline,
        uptime: isOnline ? matched?.uptime || 'Aktif' : 'Offline',
        bytesRx: isOnline ? Math.max(0, Number(matched?.bytesRx) || 0) : 0,
        bytesTx: isOnline ? Math.max(0, Number(matched?.bytesTx) || 0) : 0,
        maxUpload: c.maxUpload || '-',
        maxDownload: c.maxDownload || '-',
      };
    });
  }, [clients, telemetry.onlineUsers, routerOnline]);

  const liveOnlineCount = useMemo(
    () => allUsers.filter((u) => u.isOnline).length,
    [allUsers]
  );
  const liveOfflineCount = allUsers.length - liveOnlineCount;

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allUsers.filter((u) => {
      if (typeFilter !== 'ALL' && u.tipe !== typeFilter) return false;
      if (statusFilter === 'ONLINE' && !u.isOnline) return false;
      if (statusFilter === 'OFFLINE' && u.isOnline) return false;
      if (q) {
        const hay = `${u.displayName} ${u.name} ${u.ip} ${u.client.package}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allUsers, typeFilter, statusFilter, searchQuery]);

  // Real package distribution from client records
  const packageDistribution = useMemo(() => {
    if (clients.length === 0) return [];
    const map = new Map<string, { name: string; count: number; revenue: number }>();
    clients.forEach((c) => {
      const key = (c.package || 'Lainnya').trim();
      const prev = map.get(key) || { name: key, count: 0, revenue: 0 };
      prev.count += 1;
      prev.revenue += Number(c.price) || 0;
      map.set(key, prev);
    });
    return Array.from(map.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }, [clients]);

  const sosmedRows = useMemo(() => {
    const items = [
      { label: 'YouTube', val: safeSosmed.youtube, color: 'text-rose-500', bar: 'bg-rose-500', icon: Tv },
      { label: 'TikTok', val: safeSosmed.tiktok, color: 'text-cyan-500', bar: 'bg-cyan-500', icon: Activity },
      { label: 'Facebook', val: safeSosmed.facebook, color: 'text-blue-500', bar: 'bg-blue-500', icon: Users },
      { label: 'Instagram', val: safeSosmed.instagram, color: 'text-fuchsia-500', bar: 'bg-fuchsia-500', icon: Layers },
      { label: 'Online Games', val: safeSosmed.games, color: 'text-emerald-500', bar: 'bg-emerald-500', icon: Gamepad2 },
    ];
    const total = items.reduce((s, x) => s + x.val, 0);
    return { items, total };
  }, [safeSosmed]);

  const handleManualSync = () => {
    setIsSyncing(true);
    onRefresh();
    window.setTimeout(() => setIsSyncing(false), 650);
  };

  const handleExportCsv = () => {
    if (clients.length === 0) {
      notify('warning', 'Belum ada data pelanggan untuk diekspor.');
      return;
    }
    const headers = [
      'ID',
      'Nama',
      'Akun/IP',
      'Tipe',
      'Paket',
      'Harga',
      'Status Koneksi',
      'Isolir',
      `Status ${currentMonthLabel}`,
      'Bln Tunggakan',
      'Total Tunggakan',
    ];
    const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = allUsers.map((u) => {
      const unpaid = getUnpaidMonthsUntilNow(u.client);
      const debt = unpaid.length * (Number(u.client.price) || 0);
      return [
        u.client.id,
        u.client.name,
        u.client.ip,
        u.client.tipeAkun,
        u.client.package,
        u.client.price,
        u.isOnline ? 'ONLINE' : 'OFFLINE',
        u.client.isIsolated ? 'YA' : 'TIDAK',
        u.client.months?.[currentMonthLabel] || 'Belum Lunas',
        unpaid.length,
        debt,
      ]
        .map(esc)
        .join(',');
    });
    const csv = `\uFEFF${headers.map(esc).join(',')}\n${rows.join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Ringkasan-NOC-${(config.appName || 'ISP').replace(/\s+/g, '-')}-${currentMonthLabel}-${currentYear}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify('success', 'Ringkasan operasional CSV berhasil diunduh.');
  };

  const handleCopyNocSummary = async () => {
    const sourceLabel =
      telemetry.source === 'live-api'
        ? 'RouterOS Binary API'
        : telemetry.source === 'live-rest'
        ? 'RouterOS v7 REST API'
        : telemetry.source === 'push-agent'
        ? 'Push Agent Live'
        : 'Offline (Router belum terhubung)';
    const text = [
      `📊 *LAPORAN NOC & BILLING — ${config.appName || 'ISP'}*`,
      `Periode: ${currentMonthLabel} ${currentYear}`,
      `Status Router: ${routerOnline ? 'ONLINE' : 'OFFLINE'} (${sourceLabel})`,
      `Traffic WAN: ↓ ${rxMbps} Mbps | ↑ ${txMbps} Mbps`,
      `CPU / RAM: ${safeCpu}% / ${safeMem}% | Uptime: ${safeUptime}`,
      `Pelanggan: ${kpis.totalClients} total (${liveOnlineCount} Online, ${liveOfflineCount} Offline)`,
      `Terkumpul ${currentMonthLabel}: ${formatRupiah(kpis.collectedThisMonth)} (${kpis.collectionRate}%)`,
      `Tunggakan Aktif: ${formatRupiah(kpis.totalDebt)} (${kpis.totalUnpaidMonths} bln)`,
      `Tiket Menunggu: ${kpis.pendingTickets} | Node ODP: ${odps.length} (${kpis.usedPorts}/${kpis.totalPorts} port)`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopiedNoc(true);
      notify('success', 'Ringkasan NOC disalin ke clipboard!');
      window.setTimeout(() => setCopiedNoc(false), 1800);
    } catch {
      notify('error', 'Gagal menyalin ke clipboard.');
    }
  };

  const handleMikrotikControl = async (action: 'FLUSH_DNS' | 'RESTART_ROUTER') => {
    if (!routerOnline) {
      notify('warning', 'Router MikroTik belum terhubung. Hubungkan terlebih dahulu di Pengaturan.');
      return;
    }
    if (action === 'RESTART_ROUTER' && !confirmRestart) {
      setConfirmRestart(true);
      notify('warning', 'Klik sekali lagi tombol Restart Router untuk konfirmasi.');
      window.setTimeout(() => setConfirmRestart(false), 5000);
      return;
    }
    setConfirmRestart(false);
    notify('info', `Mengirim perintah ${action} ke MikroTik...`);
    try {
      const resp = await authorizedFetch('/api/mikrotik/control', sessionToken, {
        method: 'POST',
        body: JSON.stringify({ config: config.mikrotik, action }),
      });
      const json = await resp.json();
      if (!resp.ok || !json.success) throw new Error(json.error || 'Gagal eksekusi');
      notify('success', json.message);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghubungi server MikroTik.');
    }
  };

  const handleDirectIsolir = async (c: ClientRecord, actionTarget: 'ISOLIR' | 'UNISOLIR') => {
    notify('info', `Memproses ${actionTarget} untuk ${c.name}...`);
    try {
      const resp = await authorizedFetch('/api/mikrotik/isolir', sessionToken, {
        method: 'POST',
        body: JSON.stringify({
          config: config.mikrotik,
          clientId: c.id,
          tipeAkun: c.tipeAkun,
          ipOrUser: c.ip,
          actionTarget,
        }),
      });
      const json = await resp.json();
      if (!resp.ok || !json.success) throw new Error(json.error || 'Gagal eksekusi');
      await onSaveClient({
        ...c,
        isIsolated: actionTarget === 'ISOLIR',
        isOnline: actionTarget !== 'ISOLIR' && routerOnline,
      });
      notify('success', json.message);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengeksekusi isolir.');
    }
  };

  const handleToggleQueue = async (
    q: MikroTikTelemetry['simpleQueues'][number],
    key: string
  ) => {
    const nextDisabled = !q.disabled;
    setBusyQueueKey(key);
    try {
      const resp = await authorizedFetch('/api/mikrotik/queue/toggle', sessionToken, {
        method: 'POST',
        body: JSON.stringify({
          config: config.mikrotik,
          queueId: q.id,
          queueName: q.name,
          disabled: nextDisabled,
        }),
      });
      const json = await resp.json();
      if (!resp.ok || !json.success) {
        throw new Error(json.error || 'Gagal mengubah status Simple Queue.');
      }
      notify('success', json.message);
      onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengubah status Simple Queue.');
    } finally {
      setBusyQueueKey(null);
    }
  };

  const handleDeleteQueue = async (
    q: MikroTikTelemetry['simpleQueues'][number],
    key: string
  ) => {
    if (confirmDeleteQueueKey !== key) {
      setConfirmDeleteQueueKey(key);
      notify('warning', `Klik lagi tombol hapus pada "${q.name}" untuk konfirmasi.`);
      window.setTimeout(() => {
        setConfirmDeleteQueueKey((prev) => (prev === key ? null : prev));
      }, 4500);
      return;
    }
    setConfirmDeleteQueueKey(null);
    setBusyQueueKey(key);
    try {
      const resp = await authorizedFetch('/api/mikrotik/queue/delete', sessionToken, {
        method: 'POST',
        body: JSON.stringify({
          config: config.mikrotik,
          queueId: q.id,
          queueName: q.name,
        }),
      });
      const json = await resp.json();
      if (!resp.ok || !json.success) {
        throw new Error(json.error || 'Gagal menghapus Simple Queue.');
      }
      notify('success', json.message);
      onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghapus Simple Queue.');
    } finally {
      setBusyQueueKey(null);
    }
  };

  const handleAddQueue = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const resp = await authorizedFetch('/api/mikrotik/queue/add', sessionToken, {
        method: 'POST',
        body: JSON.stringify({
          config: config.mikrotik,
          queue: {
            name: qName,
            target: qTarget,
            maxUpload: qMaxUp,
            maxDownload: qMaxDown,
            parent: qParent,
            queueType: qType,
          },
        }),
      });
      const json = await resp.json();
      if (!resp.ok || !json.success) throw new Error(json.error || 'Gagal menambah queue');
      notify('success', json.message);
      setQueueModalOpen(false);
      setQName('');
      setQTarget('');
      onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menambahkan Simple Queue.');
    }
  };

  const subTabs: Array<{ id: SubTabId; label: string; badge?: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'users', label: 'Monitoring User', badge: `${allUsers.length}`, icon: Users },
    { id: 'queues', label: 'Simple Queue', badge: `${safeQueues.length}`, icon: Network },
    { id: 'apps', label: 'Aplikasi & Sosmed', icon: Activity },
    { id: 'gis', label: 'Peta GIS ODP', badge: `${odps.length}`, icon: MapPin },
  ];

  const sourceLabel =
    telemetry.source === 'live-api'
      ? 'RouterOS Binary API'
      : telemetry.source === 'live-rest'
      ? 'RouterOS v7 REST API'
      : telemetry.source === 'push-agent'
      ? 'MikroTik Cloud Push Agent'
      : 'Router belum terhubung';

  return (
    <div className="space-y-5">
      {/* EXECUTIVE COMMAND HEADER */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        className="relative overflow-hidden border border-blue-200/80 dark:border-slate-700/80 bg-gradient-to-br from-sky-50 via-white to-indigo-50/90 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950/60 rounded-[1.5rem] p-5 sm:p-6 shadow-sm"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-16 w-72 h-72 rounded-full bg-cyan-400/20 blur-3xl animate-ambient-pulse"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-16 w-64 h-64 rounded-full bg-violet-400/15 blur-3xl"
        />
        <div className="relative flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span
                className={`inline-flex items-center gap-1.5 font-bold tracking-wide ${
                  routerOnline
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    routerOnline ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'
                  }`}
                />
                {routerOnline ? 'LIVE CONNECTED' : 'OFFLINE'}
              </span>
              <span className="theme-text-muted">·</span>
              <span className="font-mono font-semibold theme-text-muted tabular-nums">
                Periode {currentMonthLabel} {currentYear}
              </span>
              <span className="theme-text-muted hidden sm:inline">·</span>
              <span className="text-xs theme-text-muted hidden sm:inline truncate">
                {sourceLabel}
              </span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight truncate">
              NOC &amp; Billing Command Center
            </h2>
            <p className="text-xs sm:text-sm theme-text-muted max-w-2xl">
              {routerOnline
                ? `Terhubung ke ${safeBoard}${safeVersion !== '-' ? ` (v${safeVersion})` : ''} · Uptime ${safeUptime} · Sinkronisasi otomatis aktif.`
                : 'Belum terhubung ke MikroTik — grafik traffic, pemakaian data, dan status user menampilkan nilai offline (0) secara akurat.'}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap xl:shrink-0">
            {onChangeYear && availableYears.length > 0 && (
              <YearPeriodSelect
                selectedYear={selectedYear}
                availableYears={availableYears}
                onChangeYear={onChangeYear}
                variant="inline"
              />
            )}
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={handleManualSync}
              className="px-3.5 py-2 rounded-xl border theme-border bg-slate-50/90 dark:bg-slate-900/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-blue-500 ${isSyncing ? 'animate-spin' : ''}`} />
              Sync
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={handleExportCsv}
              className="px-3.5 py-2 rounded-xl border theme-border bg-slate-50/90 dark:bg-slate-900/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-emerald-500" />
              Export CSV
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={handleCopyNocSummary}
              className="px-3.5 py-2 rounded-xl border theme-border bg-slate-50/90 dark:bg-slate-900/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              {copiedNoc ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <ClipboardCopy className="w-3.5 h-3.5 text-indigo-500" />
              )}
              {copiedNoc ? 'Disalin' : 'Salin NOC'}
            </motion.button>
            {onNavigateTab && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => onNavigateTab('pengaturan')}
                className={`shimmer-btn px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors text-white ${
                  routerOnline
                    ? 'bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700'
                    : 'bg-blue-600 hover:bg-blue-700 shadow-lg shadow-blue-500/20'
                }`}
              >
                {routerOnline ? (
                  <>
                    <Settings2 className="w-3.5 h-3.5" /> Pengaturan
                  </>
                ) : (
                  <>
                    <Router className="w-3.5 h-3.5" /> Hubungkan MikroTik
                  </>
                )}
              </motion.button>
            )}
          </div>
        </div>
      </motion.section>

      {/* 4-COLUMN EXECUTIVE FINANCIAL & OPERATIONS KPI STRIP */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...SPRING_FAST, delay: 0.03 }}
          whileHover={{ y: -3 }}
          onClick={() => onNavigateTab?.('pelanggan')}
          className={`bg-gradient-to-br from-sky-50/90 to-white dark:from-blue-950/35 dark:to-slate-900/90 border border-sky-200/80 dark:border-blue-500/25 rounded-[1.35rem] p-5 flex flex-col justify-between gap-3 transition-shadow hover:shadow-lg ${
            onNavigateTab ? 'cursor-pointer' : ''
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                Total Pelanggan
              </p>
              <h3 className="text-3xl font-black mt-1 text-slate-900 dark:text-white tabular-nums">
                {kpis.totalClients}
              </h3>
            </div>
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-cyan-500 text-white shadow-sm flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-mono theme-text-muted tabular-nums pt-2 border-t border-sky-200/60 dark:border-slate-800">
            <span>Static {kpis.staticCount}</span>
            <span>·</span>
            <span>PPPoE {kpis.pppoeCount}</span>
            <span>·</span>
            <span>HS {kpis.hotspotCount}</span>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...SPRING_FAST, delay: 0.07 }}
          whileHover={{ y: -3 }}
          onClick={() => onNavigateTab?.('laporan')}
          className={`bg-gradient-to-br from-emerald-50/90 to-white dark:from-emerald-950/35 dark:to-slate-900/90 border border-emerald-200/80 dark:border-emerald-500/25 rounded-[1.35rem] p-5 flex flex-col justify-between gap-3 transition-shadow hover:shadow-lg ${
            onNavigateTab ? 'cursor-pointer' : ''
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                Terkumpul ({currentMonthLabel})
              </p>
              <h3 className="text-2xl font-black mt-1 text-emerald-600 dark:text-emerald-400 tabular-nums truncate">
                {formatRupiah(kpis.collectedThisMonth)}
              </h3>
            </div>
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-500 text-white shadow-sm flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>
          <div className="space-y-1.5 pt-1">
            <div className="w-full h-1.5 rounded-full bg-emerald-100 dark:bg-slate-800 overflow-hidden">
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: kpis.collectionRate / 100 }}
                transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
                style={{ transformOrigin: 'left' }}
                className="h-full w-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400"
              />
            </div>
            <div className="flex justify-between text-[11px] font-mono theme-text-muted tabular-nums">
              <span>{kpis.paidThisMonth}/{kpis.totalClients} lunas</span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400">
                {kpis.collectionRate}%
              </span>
            </div>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...SPRING_FAST, delay: 0.11 }}
          whileHover={{ y: -3 }}
          onClick={() => onNavigateTab?.('pelanggan')}
          className={`bg-gradient-to-br from-rose-50/90 to-white dark:from-rose-950/35 dark:to-slate-900/90 border border-rose-200/80 dark:border-rose-500/25 rounded-[1.35rem] p-5 flex flex-col justify-between gap-3 transition-shadow hover:shadow-lg ${
            onNavigateTab ? 'cursor-pointer' : ''
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
                Tunggakan Aktif
              </p>
              <h3 className="text-2xl font-black mt-1 text-rose-600 dark:text-rose-400 tabular-nums truncate">
                {formatRupiah(kpis.totalDebt)}
              </h3>
            </div>
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-rose-500 to-orange-500 text-white shadow-sm flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono theme-text-muted tabular-nums pt-2 border-t border-rose-200/60 dark:border-slate-800">
            <span>{kpis.totalUnpaidMonths} bln tertunggak</span>
            {onNavigateTab && (
              <span className="font-sans font-bold text-rose-600 dark:text-rose-400 inline-flex items-center gap-0.5">
                Cek <ArrowRight className="w-3 h-3" />
              </span>
            )}
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...SPRING_FAST, delay: 0.15 }}
          whileHover={{ y: -3 }}
          onClick={() => onNavigateTab?.('ticketing')}
          className={`bg-gradient-to-br from-amber-50/90 to-white dark:from-amber-950/35 dark:to-slate-900/90 border border-amber-200/80 dark:border-amber-500/25 rounded-[1.35rem] p-5 flex flex-col justify-between gap-3 transition-shadow hover:shadow-lg ${
            onNavigateTab ? 'cursor-pointer' : ''
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                Status Koneksi
              </p>
              <div className="flex items-baseline gap-2 mt-1 tabular-nums">
                <h3
                  className={`text-3xl font-black ${
                    liveOnlineCount > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {liveOnlineCount}
                </h3>
                <span className="text-xs font-bold theme-text-muted">
                  / {kpis.totalClients} ONLINE
                </span>
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-yellow-500 text-white shadow-sm flex items-center justify-center shrink-0">
              <Headset className="w-5 h-5" />
            </div>
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono theme-text-muted tabular-nums pt-2 border-t border-amber-200/60 dark:border-slate-800">
            <span>{liveOfflineCount} Offline</span>
            <span className={kpis.pendingTickets > 0 ? 'font-bold text-amber-600 dark:text-amber-400' : ''}>
              {kpis.pendingTickets} tiket menunggu
            </span>
          </div>
        </motion.div>
      </div>

      {/* QUICK ACTION LAUNCHER */}
      {onNavigateTab && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => onNavigateTab('pelanggan')}
            className="theme-card border theme-border hover:border-blue-400/70 rounded-2xl p-3.5 flex items-center gap-3 text-left transition-all hover:-translate-y-0.5 hover:shadow-md cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-blue-500/12 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <UserPlus className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-extrabold truncate">Kelola Klien</p>
              <p className="text-[11px] theme-text-muted truncate">Tambah &amp; filter nunggak</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('broadcast')}
            className="theme-card border theme-border hover:border-emerald-400/70 rounded-2xl p-3.5 flex items-center gap-3 text-left transition-all hover:-translate-y-0.5 hover:shadow-md cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-extrabold truncate flex items-center gap-1.5">
                Verifikasi Bukti
                {pendingProofsCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-emerald-500 text-white text-[9px] font-black tabular-nums">
                    {pendingProofsCount}
                  </span>
                )}
              </p>
              <p className="text-[11px] theme-text-muted truncate">Antrian konfirmasi bayar</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('broadcast')}
            className="theme-card border theme-border hover:border-violet-400/70 rounded-2xl p-3.5 flex items-center gap-3 text-left transition-all hover:-translate-y-0.5 hover:shadow-md cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-violet-500/12 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
              <Megaphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-extrabold truncate">Tagih WA Massal</p>
              <p className="text-[11px] theme-text-muted truncate">Broadcast &amp; auto-isolir</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('ticketing')}
            className="theme-card border theme-border hover:border-rose-400/70 rounded-2xl p-3.5 flex items-center gap-3 text-left transition-all hover:-translate-y-0.5 hover:shadow-md cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-rose-500/12 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <Headset className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-extrabold truncate flex items-center gap-1.5">
                Tiket Gangguan
                {kpis.activeTickets > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[9px] font-black tabular-nums">
                    {kpis.activeTickets}
                  </span>
                )}
              </p>
              <p className="text-[11px] theme-text-muted truncate">Pantau &amp; selesaikan keluhan</p>
            </div>
          </button>
        </div>
      )}

      {/* TOP OVERDUE PRIORITY REMINDER WIDGET */}
      {topOverdueClients.length > 0 && (
        <section className="theme-card border border-rose-200/80 dark:border-rose-500/25 rounded-[1.5rem] p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b theme-border pb-3">
            <div>
              <h3 className="font-bold text-sm sm:text-base flex items-center gap-2 text-rose-600 dark:text-rose-400">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Prioritas Tagihan &amp; Tunggakan ({selectedYear === 'all' ? 'Semua Tahun' : selectedYear})
              </h3>
              <p className="text-[11px] theme-text-muted mt-0.5">
                5 pelanggan dengan nominal tunggakan terbesar — kirim pengingat WhatsApp dalam 1 ketukan.
              </p>
            </div>
            {onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab('pelanggan')}
                className="text-xs font-bold text-rose-600 dark:text-rose-400 hover:underline flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                Lihat Semua <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
            {topOverdueClients.map(({ client: c, unpaid, debt }) => {
              const cleanPhone = c.wa ? formatPhoneID(c.wa) : '';
              const waText = encodeURIComponent(
                `Halo Bpk/Ibu *${c.name}*,\n\nKami mengingatkan tagihan internet *${config.appName || 'ISP'}* untuk bulan *${unpaid.join(', ')}* (${c.period || currentYear}) sebesar *${formatRupiah(debt)}*.\n\nMohon konfirmasi setelah pembayaran. Terima kasih.`
              );
              return (
                <div
                  key={c.id}
                  className="p-3.5 rounded-2xl bg-gradient-to-br from-rose-50/70 to-white dark:from-rose-950/25 dark:to-slate-900/70 border border-rose-200/70 dark:border-rose-500/20 flex flex-col justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-xs truncate">{c.name}</p>
                    <p className="text-[10px] font-mono theme-text-muted truncate mt-0.5">
                      {unpaid.length} bln: {unpaid.slice(0, 3).join(', ')}
                      {unpaid.length > 3 ? ` +${unpaid.length - 3}` : ''}
                    </p>
                    <p className="text-base font-black text-rose-600 dark:text-rose-400 tabular-nums mt-1.5">
                      {formatRupiah(debt)}
                    </p>
                  </div>
                  {cleanPhone ? (
                    <a
                      href={`https://api.whatsapp.com/send?phone=${cleanPhone}&text=${waText}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-1.5 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Send className="w-3 h-3" /> Ingatkan WA
                    </a>
                  ) : (
                    <span className="w-full py-1.5 px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold theme-text-muted text-center">
                      No. WA kosong
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* LIVE ROUTEROS NOC PANEL */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Traffic Chart (8 cols) */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.08 }}
          className="lg:col-span-8 theme-card border theme-border rounded-[1.5rem] p-5 sm:p-6 flex flex-col gap-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b theme-border pb-3.5">
            <div>
              <h3 className="font-bold text-base sm:text-lg flex items-center gap-2">
                <Activity className={`w-5 h-5 ${routerOnline ? 'text-emerald-500' : 'text-slate-400'}`} />
                Grafik Trafik WAN ({config.mikrotik.wanInterface || 'ether1'})
              </h3>
              <p className="text-xs theme-text-muted mt-0.5">
                {routerOnline
                  ? 'Streaming real-time Download (RX) dan Upload (TX) dalam Mbps.'
                  : 'Router belum terhubung — garis grafik lurus di 0.00 Mbps.'}
              </p>
            </div>
            <div className="flex items-center gap-4 text-[11px] font-mono tabular-nums shrink-0">
              <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-bold">
                <span className="w-2.5 h-0.5 rounded-full bg-emerald-500" />
                RX {rxMbps} Mbps
                <span className="font-normal theme-text-muted hidden sm:inline">
                  (Puncak {peakTraffic.maxRx.toFixed(1)})
                </span>
              </span>
              <span className="flex items-center gap-1.5 text-blue-600 dark:text-blue-400 font-bold">
                <span className="w-2.5 h-0.5 rounded-full bg-blue-500" />
                TX {txMbps} Mbps
                <span className="font-normal theme-text-muted hidden sm:inline">
                  (Puncak {peakTraffic.maxTx.toFixed(1)})
                </span>
              </span>
            </div>
          </div>

          {!routerOnline && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl bg-slate-100/90 dark:bg-slate-900/70 border theme-border px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-2 theme-text-muted">
                <WifiOff className="w-4 h-4 text-rose-500 shrink-0" />
                <span>
                  Belum ada koneksi ke MikroTik. Semua metrik telemetri ditampilkan <strong className="text-slate-700 dark:text-slate-200">0</strong> dan status user <strong className="text-rose-500">OFFLINE</strong>.
                </span>
              </div>
              {onNavigateTab && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('pengaturan')}
                  className="font-bold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer text-left sm:text-right"
                >
                  Atur Koneksi →
                </button>
              )}
            </div>
          )}

          <div className="w-full h-[230px] sm:h-[265px] relative">
            <canvas ref={chartCanvasRef} />
          </div>
        </motion.div>

        {/* Core Router Specs & Controls (4 cols) */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.12 }}
          className="lg:col-span-4 theme-card border theme-border rounded-[1.5rem] p-5 sm:p-6 flex flex-col justify-between gap-4"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b theme-border pb-3.5">
              <div className="min-w-0">
                <h3 className="font-bold text-base flex items-center gap-2">
                  <Router className="w-4.5 h-4.5 text-blue-500 shrink-0" />
                  Core RouterOS
                </h3>
                <p className="text-[11px] font-mono theme-text-muted truncate mt-0.5">
                  {config.mikrotik.host || 'Host belum diatur'}
                </p>
              </div>
              <span
                className={`text-[11px] font-mono font-bold tabular-nums px-2 py-0.5 rounded-md ${
                  routerOnline
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                    : 'bg-slate-200/70 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                }`}
              >
                {routerOnline
                  ? typeof telemetry.latencyMs === 'number'
                    ? `${telemetry.latencyMs} ms`
                    : telemetry.source === 'push-agent'
                    ? 'Push'
                    : 'Live'
                  : 'Offline'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border theme-border">
                <div className="flex items-center justify-between text-[11px] font-bold theme-text-muted">
                  <span>CPU Load</span>
                  <Cpu className="w-3.5 h-3.5 text-blue-500" />
                </div>
                <div className="text-xl font-black mt-1 tabular-nums">{safeCpu}%</div>
                <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 mt-1.5 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      safeCpu > 80 ? 'bg-rose-500' : safeCpu > 55 ? 'bg-amber-500' : 'bg-blue-500'
                    }`}
                    style={{ width: `${safeCpu}%` }}
                  />
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border theme-border">
                <div className="flex items-center justify-between text-[11px] font-bold theme-text-muted">
                  <span>RAM Usage</span>
                  <HardDrive className="w-3.5 h-3.5 text-purple-500" />
                </div>
                <div className="text-xl font-black mt-1 tabular-nums">{safeMem}%</div>
                <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 mt-1.5 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      safeMem > 85 ? 'bg-rose-500' : 'bg-purple-500'
                    }`}
                    style={{ width: `${safeMem}%` }}
                  />
                </div>
              </div>

              <div className="p-3 rounded-xl bg-emerald-500/8 border border-emerald-500/20">
                <div className="flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                  <ArrowDown className="w-3.5 h-3.5" /> RX WAN
                </div>
                <div className="text-lg font-black text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">
                  {rxMbps} <span className="text-[11px] font-semibold">Mbps</span>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-blue-500/8 border border-blue-500/20">
                <div className="flex items-center gap-1 text-[11px] font-bold text-blue-600 dark:text-blue-400">
                  <ArrowUp className="w-3.5 h-3.5" /> TX WAN
                </div>
                <div className="text-lg font-black text-blue-600 dark:text-blue-400 mt-0.5 tabular-nums">
                  {txMbps} <span className="text-[11px] font-semibold">Mbps</span>
                </div>
              </div>
            </div>

            <div className="space-y-2 text-xs pt-1">
              <div className="flex justify-between items-center gap-2">
                <span className="theme-text-muted">Perangkat</span>
                <span className="font-mono font-bold truncate">{safeBoard}</span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="theme-text-muted">Uptime</span>
                <span className="font-mono font-bold tabular-nums">{safeUptime}</span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="theme-text-muted">Alokasi Paket</span>
                <span className="font-mono font-bold tabular-nums flex items-center gap-1">
                  <Gauge className="w-3.5 h-3.5 text-indigo-500" />
                  {kpis.allocatedMbps} Mbps
                </span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="theme-text-muted">Node ODP</span>
                <span className="font-mono font-bold tabular-nums">
                  {odps.length > 0
                    ? `${odps.length} ODP (${kpis.usedPorts}/${kpis.totalPorts} port)`
                    : 'Belum ada ODP'}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-3 border-t theme-border">
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => handleMikrotikControl('FLUSH_DNS')}
              className={`px-3 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border cursor-pointer transition-colors ${
                routerOnline
                  ? 'bg-amber-500/10 hover:bg-amber-500 text-amber-600 dark:text-amber-400 hover:text-white border-amber-500/30'
                  : 'bg-slate-100 dark:bg-slate-900/60 theme-text-muted theme-border opacity-75'
              }`}
            >
              <Flame className="w-3.5 h-3.5" /> Flush DNS
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => handleMikrotikControl('RESTART_ROUTER')}
              className={`px-3 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border cursor-pointer transition-colors ${
                routerOnline
                  ? confirmRestart
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-rose-500/10 hover:bg-rose-500 text-rose-600 dark:text-rose-400 hover:text-white border-rose-500/30'
                  : 'bg-slate-100 dark:bg-slate-900/60 theme-text-muted theme-border opacity-75'
              }`}
            >
              <Power className="w-3.5 h-3.5" /> {confirmRestart ? 'Yakin Reboot?' : 'Reboot'}
            </motion.button>
          </div>
        </motion.div>
      </section>

      {/* INTERACTIVE ANIMATED SUB-TABS (keeps initial load ultra lightweight!) */}
      <section className="theme-card border theme-border rounded-[1.5rem] p-4 sm:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b theme-border pb-4">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
            {subTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeSubTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveSubTab(tab.id)}
                  className={`relative px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                    isActive
                      ? 'text-white'
                      : 'theme-text-muted hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="dashboardSubTabPill"
                      transition={SPRING_FAST}
                      className="absolute inset-0 rounded-xl bg-blue-600 shadow-sm shadow-blue-500/30"
                    />
                  )}
                  <Icon className="relative z-10 w-3.5 h-3.5" />
                  <span className="relative z-10">{tab.label}</span>
                  {typeof tab.badge === 'string' && (
                    <span
                      className={`relative z-10 font-mono text-[10px] px-1.5 py-0.5 rounded-md tabular-nums ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-200/70 dark:bg-slate-800 theme-text-muted'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {activeSubTab === 'users' && (
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative flex-1 sm:w-52">
                <Search className="w-3.5 h-3.5 theme-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama, ID, IP..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl border theme-border bg-slate-50 dark:bg-slate-900/70 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ONLINE' | 'OFFLINE')}
                className="px-2.5 py-1.5 rounded-xl border theme-border bg-slate-50 dark:bg-slate-900/70 text-xs font-bold cursor-pointer"
              >
                <option value="ALL">Semua Status</option>
                <option value="ONLINE">Online</option>
                <option value="OFFLINE">Offline</option>
              </select>
              <select
                value={typeFilter}
                onChange={(e) =>
                  setTypeFilter(e.target.value as 'ALL' | 'Static' | 'PPPoE' | 'Hotspot')
                }
                className="px-2.5 py-1.5 rounded-xl border theme-border bg-slate-50 dark:bg-slate-900/70 text-xs font-bold cursor-pointer"
              >
                <option value="ALL">Semua Tipe</option>
                <option value="Static">Static</option>
                <option value="PPPoE">PPPoE</option>
                <option value="Hotspot">Hotspot</option>
              </select>
            </div>
          )}

          {activeSubTab === 'queues' && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => setQueueModalOpen(true)}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap self-start md:self-auto"
            >
              <Plus className="w-3.5 h-3.5" /> Add Simple Queue
            </motion.button>
          )}
        </div>

        <AnimatePresence mode="wait">
          {activeSubTab === 'users' && (
            <motion.div
              key="sub-users"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
            >
              {/* Mobile Cards */}
              <div className="grid grid-cols-1 gap-3 md:hidden">
                {filteredUsers.length === 0 ? (
                  <div className="p-8 text-center rounded-2xl bg-slate-50 dark:bg-slate-900/40 border theme-border space-y-2">
                    <Users className="w-8 h-8 mx-auto theme-text-muted opacity-50" />
                    <p className="text-xs font-bold theme-text-muted">
                      {clients.length === 0
                        ? 'Belum ada data pelanggan tersimpan.'
                        : 'Tidak ada user yang cocok dengan filter.'}
                    </p>
                  </div>
                ) : (
                  filteredUsers.map((u) => (
                    <div
                      key={u.client.id}
                      className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border theme-border space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-sm truncate">{u.displayName}</p>
                          <p className="text-[11px] font-mono theme-text-muted truncate">
                            {u.ip} · {u.tipe} · {u.uptime}
                          </p>
                        </div>
                        <span
                          className={`text-[11px] font-bold inline-flex items-center gap-1 shrink-0 ${
                            u.isOnline
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              u.isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'
                            }`}
                          />
                          {u.isOnline ? 'ONLINE' : 'OFFLINE'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums theme-text-muted">
                        <span>Limit: {u.maxUpload}/{u.maxDownload}</span>
                        <span>
                          <span className="text-emerald-600 dark:text-emerald-400">
                            ↓{formatBytes(u.bytesRx)}
                          </span>
                          {' / '}
                          <span className="text-blue-600 dark:text-blue-400">
                            ↑{formatBytes(u.bytesTx)}
                          </span>
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleDirectIsolir(u.client, 'ISOLIR')}
                          className="py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5" /> Isolir
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDirectIsolir(u.client, 'UNISOLIR')}
                          className="py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <KeyRound className="w-3.5 h-3.5" /> Buka
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs whitespace-nowrap min-w-[780px]">
                  <thead className="bg-slate-100/80 dark:bg-slate-800/50 theme-text-muted border-b theme-border">
                    <tr>
                      <th className="p-3 font-bold uppercase">User / IP</th>
                      <th className="p-3 font-bold uppercase">Tipe</th>
                      <th className="p-3 font-bold uppercase">Status Live</th>
                      <th className="p-3 font-bold uppercase">Uptime</th>
                      <th className="p-3 font-bold uppercase">Limit Profil</th>
                      <th className="p-3 font-bold uppercase">Trafik Live (RX / TX)</th>
                      <th className="p-3 font-bold uppercase text-center">Aksi MikroTik</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y theme-border">
                    {filteredUsers.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="p-8 text-center theme-text-muted">
                          {clients.length === 0
                            ? 'Belum ada data pelanggan. Tambahkan pelanggan di menu Database Klien atau hubungkan Google Sheets.'
                            : 'Tidak ada user yang cocok dengan filter pencarian.'}
                        </td>
                      </tr>
                    ) : (
                      filteredUsers.map((u) => (
                        <tr
                          key={u.client.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="p-3">
                            <div className="font-bold text-slate-900 dark:text-slate-100">
                              {u.displayName}
                            </div>
                            <div className="text-[11px] font-mono text-blue-600 dark:text-blue-400">
                              {u.name} · {u.ip}
                            </div>
                          </td>
                          <td className="p-3 font-semibold">{u.tipe}</td>
                          <td className="p-3">
                            <span
                              className={`font-bold text-[11px] inline-flex items-center gap-1.5 ${
                                u.isOnline
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  u.isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'
                                }`}
                              />
                              {u.isOnline ? 'ONLINE' : 'OFFLINE'}
                            </span>
                            {u.client.isIsolated && (
                              <span className="ml-2 text-[10px] font-bold text-amber-600 dark:text-amber-400">
                                (Isolir)
                              </span>
                            )}
                          </td>
                          <td className="p-3 font-mono tabular-nums theme-text-muted">
                            {u.uptime}
                          </td>
                          <td className="p-3 font-mono font-bold tabular-nums">
                            {u.maxUpload} / {u.maxDownload}
                          </td>
                          <td className="p-3 font-mono text-[11px] tabular-nums">
                            <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                              {formatBytes(u.bytesRx)}
                            </span>
                            {' / '}
                            <span className="text-blue-600 dark:text-blue-400 font-bold">
                              {formatBytes(u.bytesTx)}
                            </span>
                          </td>
                          <td className="p-3 text-center space-x-1.5">
                            <button
                              type="button"
                              onClick={() => handleDirectIsolir(u.client, 'ISOLIR')}
                              className="px-2.5 py-1 bg-rose-500 hover:bg-rose-600 text-white rounded-lg text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <Ban className="w-3 h-3" /> Isolir
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDirectIsolir(u.client, 'UNISOLIR')}
                              className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <KeyRound className="w-3 h-3" /> Buka
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </motion.div>
          )}

          {activeSubTab === 'queues' && (
            <motion.div
              key="sub-queues"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
            >
              {/* Mobile Queue Cards */}
              <div className="md:hidden space-y-2.5">
                {safeQueues.length === 0 ? (
                  <div className="p-8 text-center rounded-2xl bg-slate-50 dark:bg-slate-900/40 border theme-border space-y-2">
                    <Network className="w-8 h-8 mx-auto theme-text-muted opacity-50" />
                    <p className="text-xs font-bold theme-text-muted">
                      {routerOnline
                        ? 'Belum ada Simple Queue aktif di router.'
                        : 'MikroTik offline — Simple Queue akan tampil otomatis saat router terhubung.'}
                    </p>
                  </div>
                ) : (
                  safeQueues.map((q, i) => {
                    const qKey = q.id || `${q.name}-${i}`;
                    const isBusy = busyQueueKey === qKey;
                    const confirming = confirmDeleteQueueKey === qKey;
                    return (
                      <div
                        key={qKey}
                        className={`rounded-xl border theme-border p-3.5 space-y-2.5 ${
                          q.disabled ? 'opacity-70 bg-slate-50/50 dark:bg-slate-900/40' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-sm truncate">{q.name}</div>
                            <div className="font-mono text-xs text-blue-600 dark:text-blue-400 truncate">
                              {q.target}
                            </div>
                          </div>
                          <span
                            className={`text-[11px] font-bold shrink-0 ${
                              q.disabled
                                ? 'text-slate-500 dark:text-slate-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {q.disabled ? 'Nonaktif' : 'Aktif'}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                          <div>
                            <div className="text-[10px] uppercase theme-text-muted">Max Limit</div>
                            <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                              {q.maxUpload} / {q.maxDownload}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] uppercase theme-text-muted">Usage</div>
                            <div className="font-mono font-bold">
                              {formatBytes((q.bytesRx || 0) + (q.bytesTx || 0))}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-2 border-t theme-border">
                          <span className="text-[11px] theme-text-muted truncate">
                            {q.parent || 'none'} · {q.queueType || 'default'}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleToggleQueue(q, qKey)}
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                                q.disabled
                                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                  : 'bg-amber-500 hover:bg-amber-600 text-white'
                              }`}
                            >
                              {q.disabled ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                              {q.disabled ? 'Aktifkan' : 'Pause'}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDeleteQueue(q, qKey)}
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                                confirming
                                  ? 'bg-rose-600 text-white'
                                  : 'border theme-border text-rose-600 dark:text-rose-400 hover:bg-rose-500/10'
                              }`}
                            >
                              <Trash2 className="w-3 h-3" />
                              {confirming ? 'Yakin?' : 'Hapus'}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Desktop Queue Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs whitespace-nowrap min-w-[780px]">
                  <thead className="bg-slate-100/80 dark:bg-slate-800/50 theme-text-muted border-b theme-border">
                    <tr>
                      <th className="p-3 font-bold uppercase">Nama Queue</th>
                      <th className="p-3 font-bold uppercase">Target IP / Subnet</th>
                      <th className="p-3 font-bold uppercase">Max Limit (Up/Down)</th>
                      <th className="p-3 font-bold uppercase">Parent Queue</th>
                      <th className="p-3 font-bold uppercase">Queue Type</th>
                      <th className="p-3 font-bold uppercase">Total Usage</th>
                      <th className="p-3 font-bold uppercase">Status</th>
                      <th className="p-3 font-bold uppercase text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y theme-border tabular-nums">
                    {safeQueues.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="p-8 text-center theme-text-muted">
                          {routerOnline
                            ? 'Belum ada Simple Queue aktif di router.'
                            : 'MikroTik offline — hubungkan router untuk membaca & mengelola Simple Queue real-time.'}
                        </td>
                      </tr>
                    ) : (
                      safeQueues.map((q, i) => {
                        const qKey = q.id || `${q.name}-${i}`;
                        const isBusy = busyQueueKey === qKey;
                        const confirming = confirmDeleteQueueKey === qKey;
                        return (
                          <tr
                            key={qKey}
                            className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/40 ${
                              q.disabled ? 'opacity-65' : ''
                            }`}
                          >
                            <td className="p-3 font-bold">{q.name}</td>
                            <td className="p-3 font-mono text-blue-600 dark:text-blue-400">
                              {q.target}
                            </td>
                            <td className="p-3 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                              {q.maxUpload} / {q.maxDownload}
                            </td>
                            <td className="p-3 theme-text-muted">{q.parent || 'none'}</td>
                            <td className="p-3 font-mono text-purple-600 dark:text-purple-400">
                              {q.queueType || 'default'}
                            </td>
                            <td className="p-3 font-mono font-bold">
                              {formatBytes((q.bytesRx || 0) + (q.bytesTx || 0))}
                            </td>
                            <td className="p-3 font-bold">
                              <span
                                className={
                                  q.disabled
                                    ? 'text-slate-500 dark:text-slate-400'
                                    : 'text-emerald-600 dark:text-emerald-400'
                                }
                              >
                                {q.disabled ? 'Nonaktif' : 'Aktif'}
                              </span>
                            </td>
                            <td className="p-3 text-right space-x-1.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleToggleQueue(q, qKey)}
                                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                                  q.disabled
                                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                    : 'bg-amber-500 hover:bg-amber-600 text-white'
                                }`}
                              >
                                {q.disabled ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                                {q.disabled ? 'Aktifkan' : 'Pause'}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDeleteQueue(q, qKey)}
                                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                                  confirming
                                    ? 'bg-rose-600 text-white'
                                    : 'border theme-border text-rose-600 dark:text-rose-400 hover:bg-rose-500/10'
                                }`}
                              >
                                <Trash2 className="w-3 h-3" />
                                {confirming ? 'Yakin?' : 'Hapus'}
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </motion.div>
          )}

          {activeSubTab === 'apps' && (
            <motion.div
              key="sub-apps"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              className="space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <p className="theme-text-muted">
                  {routerOnline
                    ? 'Akumulasi konsumsi bandwidth per aplikasi dari rule/mangle MikroTik.'
                    : 'Router belum terhubung — seluruh statistik konsumsi aplikasi bernilai 0 B.'}
                </p>
                <span className="font-mono font-bold tabular-nums">
                  Total Terukur: {formatBytes(sosmedRows.total)}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {sosmedRows.items.map((app) => {
                  const Icon = app.icon;
                  const pct = sosmedRows.total > 0 ? Math.round((app.val / sosmedRows.total) * 100) : 0;
                  return (
                    <div
                      key={app.label}
                      className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border theme-border space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className={`text-xs font-bold ${app.color}`}>{app.label}</span>
                        <Icon className={`w-4 h-4 ${app.color}`} />
                      </div>
                      <p className="font-mono font-black text-lg tabular-nums">
                        {formatBytes(app.val)}
                      </p>
                      <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${app.bar} transition-all duration-500`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <p className="text-[10px] font-mono theme-text-muted tabular-nums">
                        {pct}% dari total
                      </p>
                    </div>
                  );
                })}
              </div>
            </motion.div>
          )}

          {activeSubTab === 'gis' && (
            <motion.div
              key="sub-gis"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
            >
              <GisMapSection
                odps={odps}
                gisClients={gisClients}
                billingClients={clients}
                onSaveOdp={onSaveOdp}
                onDeleteOdp={onDeleteOdp}
                onSaveGisClient={onSaveGisClient}
                onDeleteGisClient={onDeleteGisClient}
                notify={notify}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {/* BOTTOM EXECUTIVE ROW: RECENT BILLING + PACKAGE DISTRIBUTION & PORTAL */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Recent Clients & Invoices (7 cols) */}
        <div className="lg:col-span-7 theme-card border theme-border rounded-[1.5rem] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between border-b theme-border pb-3">
            <div>
              <h4 className="font-bold text-base sm:text-lg">Tagihan &amp; Klien Terbaru</h4>
              <p className="text-xs theme-text-muted">
                Ringkasan status pembayaran 5 pelanggan terakhir di database.
              </p>
            </div>
            {onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab('pelanggan')}
                className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                Semua Klien <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {clients.length === 0 ? (
            <div className="p-8 text-center rounded-2xl bg-slate-50 dark:bg-slate-900/40 border theme-border space-y-2.5">
              <ShieldCheck className="w-8 h-8 mx-auto text-blue-500/70" />
              <p className="text-sm font-bold">Database masih bersih</p>
              <p className="text-xs theme-text-muted max-w-sm mx-auto">
                Tidak ada data dummy. Tambahkan pelanggan baru atau hubungkan Google Sheets Anda untuk mulai sinkronisasi otomatis.
              </p>
              {onNavigateTab && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('pelanggan')}
                  className="mt-1 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Tambah Pelanggan
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs whitespace-nowrap min-w-[460px]">
                <thead>
                  <tr className="theme-text-muted text-[11px] uppercase border-b theme-border">
                    <th className="pb-2.5 font-bold">ID / Nama</th>
                    <th className="pb-2.5 font-bold">Paket / Akun</th>
                    <th className="pb-2.5 font-bold">Total Tagihan</th>
                    <th className="pb-2.5 font-bold text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y theme-border">
                  {clients
                    .slice(-5)
                    .reverse()
                    .map((c) => {
                      const unpaid = getUnpaidMonthsUntilNow(c);
                      const total = unpaid.length * (Number(c.price) || 0);
                      return (
                        <tr
                          key={c.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-3 pr-3">
                            <div className="font-bold text-slate-900 dark:text-slate-100">
                              {c.name}
                            </div>
                            <div className="text-[11px] font-mono theme-text-muted">{c.id}</div>
                          </td>
                          <td className="py-3 pr-3">
                            <div className="font-semibold">{c.package}</div>
                            <div className="text-[11px] font-mono text-blue-600 dark:text-blue-400">
                              {c.tipeAkun} · {c.ip}
                            </div>
                          </td>
                          <td className="py-3 pr-3 font-mono font-black tabular-nums">
                            {formatRupiah(total)}
                          </td>
                          <td className="py-3 text-right">
                            <span
                              className={`text-[11px] font-bold uppercase ${
                                unpaid.length === 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {unpaid.length === 0 ? 'LUNAS' : `Nunggak ${unpaid.length} Bln`}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right Column: Package Distribution + Portal Card (5 cols) */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          <div className="theme-card border theme-border rounded-[1.5rem] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b theme-border pb-3">
              <h4 className="font-bold text-base">Distribusi Paket</h4>
              <span className="text-[11px] font-mono theme-text-muted tabular-nums">
                {packageDistribution.length} paket aktif
              </span>
            </div>

            {packageDistribution.length === 0 ? (
              <p className="text-xs theme-text-muted py-4 text-center">
                Belum ada pelanggan untuk menampilkan distribusi paket.
              </p>
            ) : (
              <div className="space-y-3">
                {packageDistribution.map((pkg, idx) => {
                  const pct =
                    kpis.totalClients > 0 ? Math.round((pkg.count / kpis.totalClients) * 100) : 0;
                  const barColors = [
                    'bg-blue-600',
                    'bg-emerald-500',
                    'bg-indigo-500',
                    'bg-amber-500',
                    'bg-purple-500',
                  ];
                  return (
                    <div key={pkg.name} className="space-y-1">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="font-bold truncate">{pkg.name}</span>
                        <span className="font-mono theme-text-muted tabular-nums shrink-0">
                          {pkg.count} user ({pct}%)
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                        <motion.div
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: pct / 100 }}
                          transition={{ duration: 0.55, delay: idx * 0.05, ease: [0.16, 1, 0.3, 1] }}
                          style={{ transformOrigin: 'left' }}
                          className={`h-full w-full rounded-full ${barColors[idx % barColors.length]}`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="theme-card border theme-border rounded-[1.5rem] p-5 sm:p-6 space-y-3.5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 bg-blue-600 text-white rounded-xl flex items-center justify-center shrink-0">
                <Share2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h4 className="font-bold text-base">Portal Mandiri Pelanggan</h4>
                <p className="text-xs theme-text-muted leading-relaxed">
                  Bagikan tautan ini agar pelanggan bisa cek tagihan, bayar QRIS dinamis, dan kirim tiket gangguan.
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                readOnly
                value={portalUrl}
                aria-label="Tautan Portal Mandiri Pelanggan"
                className="flex-1 min-w-0 text-[11px] px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-900 border theme-border font-mono"
              />
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={() => {
                  navigator.clipboard.writeText(portalUrl);
                  setCopiedPortal(true);
                  notify('success', 'Link Portal Global disalin!');
                  window.setTimeout(() => setCopiedPortal(false), 1800);
                }}
                className="px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white cursor-pointer flex items-center justify-center shrink-0 transition-colors"
                aria-label="Salin Link Portal"
              >
                {copiedPortal ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              </motion.button>
            </div>
          </div>
        </div>
      </section>

      {/* ADD SIMPLE QUEUE MODAL */}
      <AnimatePresence>
        {queueModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setQueueModalOpen(false);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-4 overflow-y-auto"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={SPRING_FAST}
              className="w-full max-w-md max-h-[92dvh] overflow-y-auto my-auto theme-card border theme-border rounded-3xl p-6 space-y-4 shadow-2xl"
            >
              <div className="flex justify-between items-center border-b theme-border pb-3">
                <h3 className="font-bold text-base flex items-center gap-2">
                  <Network className="w-5 h-5 text-blue-500" /> Tambah Simple Queue MikroTik
                </h3>
                <button
                  type="button"
                  onClick={() => setQueueModalOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleAddQueue} className="space-y-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">
                    Nama Queue
                  </label>
                  <input
                    type="text"
                    required
                    value={qName}
                    onChange={(e) => setQName(e.target.value)}
                    placeholder="cth: Queue-Budi"
                    className="w-full p-2.5 rounded-xl border theme-border bg-slate-100 dark:bg-slate-900 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">
                    Target IP / Subnet
                  </label>
                  <input
                    type="text"
                    required
                    value={qTarget}
                    onChange={(e) => setQTarget(e.target.value)}
                    placeholder="cth: 192.168.10.15/32"
                    className="w-full p-2.5 rounded-xl border theme-border bg-slate-100 dark:bg-slate-900 text-xs font-mono"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">
                      Max Upload
                    </label>
                    <input
                      type="text"
                      required
                      value={qMaxUp}
                      onChange={(e) => setQMaxUp(e.target.value)}
                      placeholder="5M"
                      className="w-full p-2.5 rounded-xl border theme-border bg-slate-100 dark:bg-slate-900 text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">
                      Max Download
                    </label>
                    <input
                      type="text"
                      required
                      value={qMaxDown}
                      onChange={(e) => setQMaxDown(e.target.value)}
                      placeholder="10M"
                      className="w-full p-2.5 rounded-xl border theme-border bg-slate-100 dark:bg-slate-900 text-xs font-semibold"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">
                    Parent Queue
                  </label>
                  <select
                    value={qParent}
                    onChange={(e) => setQParent(e.target.value)}
                    className="w-full p-2.5 rounded-xl border theme-border bg-slate-100 dark:bg-slate-900 text-xs font-semibold"
                  >
                    <option value="none">none (Tanpa Parent)</option>
                    {safeQueues.map((q) => (
                      <option key={q.name} value={q.name}>
                        {q.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">
                    Queue Type
                  </label>
                  <select
                    value={qType}
                    onChange={(e) => setQType(e.target.value)}
                    className="w-full p-2.5 rounded-xl border theme-border bg-slate-100 dark:bg-slate-900 text-xs font-semibold"
                  >
                    {(telemetry.queueTypes.length
                      ? telemetry.queueTypes
                      : ['default', 'default-small', 'pcq-upload-default', 'pcq-download-default']
                    ).map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex justify-end gap-2 pt-3 border-t theme-border">
                  <button
                    type="button"
                    onClick={() => setQueueModalOpen(false)}
                    className="px-4 py-2 border theme-border rounded-xl text-xs font-bold cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold cursor-pointer"
                  >
                    Simpan Queue
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
