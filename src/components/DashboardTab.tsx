import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import Chart from 'chart.js/auto';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Ban,
  CheckCircle2,
  Copy,
  Cpu,
  Flame,
  Gauge,
  HardDrive,
  Headset,
  KeyRound,
  Network,
  Pause,
  Play,
  Plus,
  Power,
  RefreshCw,
  Router,
  Share2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  AppConfig,
  ClientRecord,
  GisClientMarker,
  LIST_BULAN,
  MikroTikTelemetry,
  OdpNode,
  TicketRecord,
} from '../types/billing';
import { authorizedFetch, formatBytes, formatRupiah, getUnpaidMonthsUntilNow } from '../lib/utils';
import { GisMapSection } from './GisMapSection';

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
  onRefresh: () => void;
  onSaveClient: (client: ClientRecord) => Promise<void> | void;
  onSaveOdp: (odp: OdpNode) => Promise<void> | void;
  onDeleteOdp: (id: string) => Promise<void> | void;
  onSaveGisClient: (marker: GisClientMarker) => Promise<void> | void;
  onDeleteGisClient: (id: string) => Promise<void> | void;
  notify: (type: 'success' | 'error' | 'info' | 'warning', text: string) => void;
}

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
  onRefresh,
  onSaveClient,
  onSaveOdp,
  onDeleteOdp,
  onSaveGisClient,
  onDeleteGisClient,
  notify,
}) => {
  const chartCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartInstanceRef = useRef<Chart | null>(null);

  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ONLINE' | 'OFFLINE'>('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'Static' | 'PPPoE' | 'Hotspot'>('ALL');
  const [queueModalOpen, setQueueModalOpen] = useState(false);

  const [qName, setQName] = useState('');
  const [qTarget, setQTarget] = useState('');
  const [qMaxUp, setQMaxUp] = useState('5M');
  const [qMaxDown, setQMaxDown] = useState('10M');
  const [qParent, setQParent] = useState('none');
  const [qType, setQType] = useState('default');
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [busyQueueKey, setBusyQueueKey] = useState<string | null>(null);
  const [confirmDeleteQueueKey, setConfirmDeleteQueueKey] = useState<string | null>(null);

  // Initialize / update Chart.js traffic line chart
  useEffect(() => {
    if (!chartCanvasRef.current) return;
    const ctx = chartCanvasRef.current.getContext('2d');
    if (!ctx) return;

    if (!chartInstanceRef.current) {
      chartInstanceRef.current = new Chart(ctx, {
        type: 'line',
        data: {
          labels: trafficHistory.map((p) => p.label),
          datasets: [
            {
              label: 'Download / RX (Mbps)',
              data: trafficHistory.map((p) => p.rx),
              borderColor: '#10b981',
              backgroundColor: 'rgba(16, 185, 129, 0.12)',
              borderWidth: 2,
              fill: true,
              tension: 0.35,
              pointRadius: 0,
            },
            {
              label: 'Upload / TX (Mbps)',
              data: trafficHistory.map((p) => p.tx),
              borderColor: '#3b82f6',
              backgroundColor: 'rgba(59, 130, 246, 0.12)',
              borderWidth: 2,
              fill: true,
              tension: 0.35,
              pointRadius: 0,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          scales: {
            x: { grid: { display: false }, ticks: { font: { size: 10 } } },
            y: {
              beginAtZero: true,
              ticks: { callback: (v) => `${v} Mbps` },
            },
          },
          plugins: {
            legend: {
              position: 'top',
              labels: { usePointStyle: true, font: { weight: 'bold', size: 11 } },
            },
          },
        },
      });
    } else {
      const chart = chartInstanceRef.current;
      chart.data.labels = trafficHistory.map((p) => p.label);
      chart.data.datasets[0].data = trafficHistory.map((p) => p.rx);
      chart.data.datasets[1].data = trafficHistory.map((p) => p.tx);
      chart.update('none');
    }
  }, [trafficHistory]);

  useEffect(() => {
    return () => {
      chartInstanceRef.current?.destroy();
      chartInstanceRef.current = null;
    };
  }, []);

  const kpis = useMemo(() => {
    const curMonth = LIST_BULAN[new Date().getMonth()];
    let paidThisMonth = 0;
    let totalUnpaidMonths = 0;
    let allocatedMbps = 0;

    clients.forEach((c) => {
      const unpaid = getUnpaidMonthsUntilNow(c);
      totalUnpaidMonths += unpaid.length;
      if (c.months?.[curMonth] === 'Lunas') paidThisMonth++;
      const m = c.package.match(/(\d+)\s*Mbps/i);
      allocatedMbps += m ? parseInt(m[1], 10) : 10;
    });

    const pendingTickets = tickets.filter((t) => t.status === 'Menunggu').length;
    return {
      totalClients: clients.length,
      paidThisMonth,
      totalUnpaidMonths,
      pendingTickets,
      allocatedMbps,
    };
  }, [clients, tickets]);

  // Combine database clients with live MikroTik telemetry users
  const combinedUsers = useMemo(() => {
    const tele = telemetry.onlineUsers || [];
    const list = clients.map((c) => {
      const matched = tele.find(
        (u) =>
          (u.ip && c.ip && u.ip.trim() === c.ip.trim()) ||
          (u.name && (u.name.trim() === c.id.trim() || u.name.trim() === c.name.trim()))
      );
      const isOnline = matched ? matched.status === 'ONLINE' : c.isOnline;
      return {
        client: c,
        name: c.id || c.name,
        displayName: c.name,
        ip: c.ip,
        tipe: c.tipeAkun,
        isOnline,
        uptime: matched?.uptime || (isOnline ? 'Active' : 'Inactive'),
        bytesRx: matched?.bytesRx ?? Math.round((c.usedGb || 0) * 0.8 * 1024 ** 3),
        bytesTx: matched?.bytesTx ?? Math.round((c.usedGb || 0) * 0.2 * 1024 ** 3),
        usedGb: c.usedGb || 0,
        maxUpload: c.maxUpload || '10M',
        maxDownload: c.maxDownload || '20M',
      };
    });

    return list.filter((u) => {
      if (typeFilter !== 'ALL' && u.tipe !== typeFilter) return false;
      if (statusFilter === 'ONLINE' && !u.isOnline) return false;
      if (statusFilter === 'OFFLINE' && u.isOnline) return false;
      return true;
    });
  }, [clients, telemetry.onlineUsers, typeFilter, statusFilter]);

  const handleMikrotikControl = async (action: 'FLUSH_DNS' | 'RESTART_ROUTER') => {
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

  const handleDirectIsolir = async (
    c: ClientRecord,
    actionTarget: 'ISOLIR' | 'UNISOLIR'
  ) => {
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
        isOnline: actionTarget !== 'ISOLIR',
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
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menambahkan Simple Queue.');
    }
  };

  const rxMbps = (telemetry.rx / 1_000_000).toFixed(2);
  const txMbps = (telemetry.tx / 1_000_000).toFixed(2);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl sm:text-3xl font-black flex items-center gap-3">
            Operasional Harian
            <button
              type="button"
              onClick={onRefresh}
              className="px-3 py-1.5 bg-blue-500/10 text-blue-500 hover:bg-blue-500 hover:text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Sync
            </button>
          </h2>
          <p className="text-sm theme-text-muted mt-1">
            Monitoring aktivitas jaringan MikroTik real-time, bandwidth, GIS ODP & penagihan RT/RW Net.
          </p>
        </div>
      </div>

      {/* MIKROTIK LIVE ROUTEROS TELEMETRY */}
      <div className="theme-card border theme-border rounded-[1.5rem] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b theme-border pb-4">
          <div>
            <h3 className="font-bold text-lg flex items-center gap-2 text-blue-500">
              <Router className="w-5 h-5" />
              MikroTik Live RouterOS Telemetry
            </h3>
            <p className="text-xs theme-text-muted mt-0.5">
              Sumber: {telemetry.source === 'live-api' ? 'RouterOS Binary API' : telemetry.source === 'live-rest' ? 'RouterOS v7 REST API' : telemetry.source === 'push-agent' ? 'MikroTik Cloud Push Agent' : 'Live Telemetry Engine (Siap Hubungkan Router)'}
            </p>
          </div>
          <div className="flex items-center gap-3 flex-wrap text-xs">
            <span
              className={`font-semibold flex items-center gap-1.5 ${
                telemetry.isConnected
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  telemetry.isConnected
                    ? telemetry.source !== 'standby'
                      ? 'bg-emerald-500 animate-pulse'
                      : 'bg-emerald-500'
                    : 'bg-rose-500'
                }`}
              />
              {telemetry.isConnected
                ? telemetry.source !== 'standby'
                  ? 'Live Connected'
                  : 'Standby Ready'
                : 'Disconnected'}
            </span>
            <span aria-hidden="true" className="theme-text-muted">·</span>
            <span className="font-mono font-semibold theme-text-muted tabular-nums">
              Uptime {telemetry.uptime}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <motion.div
            whileHover={{ y: -3 }}
            transition={{ type: 'spring', stiffness: 360, damping: 24 }}
            className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border theme-border transition-shadow hover:shadow-lg"
          >
            <div className="flex justify-between items-center text-xs font-bold theme-text-muted">
              <span>Beban CPU</span>
              <Cpu className="w-4 h-4 text-blue-500" />
            </div>
            <div className="text-3xl font-black mt-2 tabular-nums">{telemetry.cpu}%</div>
            <div className="w-full bg-slate-200 dark:bg-slate-800 h-2 rounded-full mt-2 overflow-hidden">
              <div
                className="bg-blue-500 h-full rounded-full transition-all duration-500"
                style={{ width: `${Math.min(100, telemetry.cpu)}%` }}
              />
            </div>
          </motion.div>

          <motion.div
            whileHover={{ y: -3 }}
            transition={{ type: 'spring', stiffness: 360, damping: 24 }}
            className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border theme-border transition-shadow hover:shadow-lg"
          >
            <div className="flex justify-between items-center text-xs font-bold theme-text-muted">
              <span>Penggunaan RAM</span>
              <HardDrive className="w-4 h-4 text-purple-500" />
            </div>
            <div className="text-3xl font-black mt-2 tabular-nums">{telemetry.mem}%</div>
            <div className="w-full bg-slate-200 dark:bg-slate-800 h-2 rounded-full mt-2 overflow-hidden">
              <div
                className="bg-purple-500 h-full rounded-full transition-all duration-500"
                style={{ width: `${Math.min(100, telemetry.mem)}%` }}
              />
            </div>
          </motion.div>

          <motion.div
            whileHover={{ y: -3 }}
            transition={{ type: 'spring', stiffness: 360, damping: 24 }}
            className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 transition-shadow hover:shadow-lg hover:shadow-emerald-500/10"
          >
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-500">
              <ArrowDown className="w-4 h-4" /> Traffic Download (RX)
            </div>
            <div className="text-2xl font-black text-emerald-500 mt-2 tabular-nums">{rxMbps} Mbps</div>
            <span className="text-[11px] theme-text-muted">Inbound Traffic WAN</span>
          </motion.div>

          <motion.div
            whileHover={{ y: -3 }}
            transition={{ type: 'spring', stiffness: 360, damping: 24 }}
            className="p-4 rounded-2xl bg-blue-500/10 border border-blue-500/20 transition-shadow hover:shadow-lg hover:shadow-blue-500/10"
          >
            <div className="flex items-center gap-1.5 text-xs font-bold text-blue-500">
              <ArrowUp className="w-4 h-4" /> Traffic Upload (TX)
            </div>
            <div className="text-2xl font-black text-blue-500 mt-2 tabular-nums">{txMbps} Mbps</div>
            <span className="text-[11px] theme-text-muted">Outbound Traffic WAN</span>
          </motion.div>
        </div>

        <div className="w-full h-[230px] sm:h-[260px]">
          <canvas ref={chartCanvasRef} />
        </div>
      </div>

      {/* ROUTER ACTIONS & SOSMED MONITORING */}
      <div className="theme-card border theme-border rounded-[1.5rem] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b theme-border pb-4">
          <div className="flex items-center gap-3">
            <Activity className="w-5 h-5 text-emerald-500 shrink-0" />
            <div>
              <h3 className="font-bold text-base">Kontrol RouterOS MikroTik</h3>
              <p className="text-xs theme-text-muted">
                Eksekusi cepat Flush DNS Cache atau Reboot Router langsung ke perangkat MikroTik.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => handleMikrotikControl('FLUSH_DNS')}
              className="px-3.5 py-2 rounded-xl bg-amber-500/10 hover:bg-amber-500 text-amber-600 hover:text-white border border-amber-500/30 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
            >
              <Flame className="w-3.5 h-3.5" /> Flush DNS Cache
            </button>
            <button
              type="button"
              onClick={() => handleMikrotikControl('RESTART_ROUTER')}
              className="px-3.5 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500 text-rose-500 hover:text-white border border-rose-500/30 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
            >
              <Power className="w-3.5 h-3.5" /> Restart MikroTik
            </button>
          </div>
        </div>

        <div>
          <h4 className="text-sm font-bold mb-3">Monitoring Konsumsi Aplikasi & Sosmed</h4>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {[
              { label: 'YouTube', val: telemetry.sosmedTraffic.youtube, color: 'text-red-500' },
              { label: 'TikTok', val: telemetry.sosmedTraffic.tiktok, color: 'text-cyan-500' },
              { label: 'Facebook', val: telemetry.sosmedTraffic.facebook, color: 'text-blue-500' },
              { label: 'Instagram', val: telemetry.sosmedTraffic.instagram, color: 'text-pink-500' },
              { label: 'Online Games', val: telemetry.sosmedTraffic.games, color: 'text-emerald-500' },
            ].map((app) => (
              <div
                key={app.label}
                className="p-3.5 bg-slate-50 dark:bg-slate-900/60 rounded-2xl border theme-border text-center"
              >
                <p className={`text-xs font-bold ${app.color}`}>{app.label}</p>
                <p className="font-mono font-black text-base mt-1 tabular-nums">{formatBytes(app.val)}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* REALTIME ONLINE/OFFLINE USERS TABLE */}
      <div className="theme-card border theme-border rounded-[1.5rem] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b theme-border pb-3">
          <div>
            <h3 className="font-bold text-lg">Status User Real-Time &amp; Trafik Bandwidth</h3>
            <p className="text-xs theme-text-muted">
              Akumulasi trafik In/Out &amp; profil kecepatan per pelanggan. Klik Isolir/Buka untuk eksekusi langsung ke MikroTik.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ONLINE' | 'OFFLINE')}
              className="px-3 py-1.5 rounded-xl border theme-border bg-slate-100 dark:bg-slate-900 text-xs font-bold"
            >
              <option value="ALL">Semua Status</option>
              <option value="ONLINE">Hanya Online</option>
              <option value="OFFLINE">Hanya Offline</option>
            </select>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'ALL' | 'Static' | 'PPPoE' | 'Hotspot')}
              className="px-3 py-1.5 rounded-xl border theme-border bg-slate-100 dark:bg-slate-900 text-xs font-bold"
            >
              <option value="ALL">Semua Tipe</option>
              <option value="Static">Static IP</option>
              <option value="PPPoE">PPPoE</option>
              <option value="Hotspot">Hotspot</option>
            </select>
          </div>
        </div>

        {/* Mobile User Cards (< md) */}
        <div className="grid grid-cols-1 gap-3 md:hidden">
          {combinedUsers.length === 0 ? (
            <p className="p-6 text-center text-xs theme-text-muted">
              Tidak ada user pada kategori ini.
            </p>
          ) : (
            combinedUsers.map((u) => (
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
                      className={`text-xs font-bold shrink-0 ${
                        u.isOnline
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {u.isOnline ? 'Online' : 'Offline'}
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px] font-mono theme-text-muted tabular-nums">
                    <span>Profil: {u.maxUpload}/{u.maxDownload}</span>
                    <span>Trafik: {u.usedGb} GB</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                    <span className="text-emerald-600 dark:text-emerald-400">
                      ↓ {formatBytes(u.bytesRx)}
                    </span>
                    <span className="text-blue-600 dark:text-blue-400">
                      ↑ {formatBytes(u.bytesTx)}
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
                      <KeyRound className="w-3.5 h-3.5" /> Buka Isolir
                    </button>
                  </div>
                </div>
            ))
          )}
        </div>

        {/* Desktop Table (md+) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs whitespace-nowrap min-w-[780px]">
            <thead className="bg-slate-100/80 dark:bg-slate-800/50 theme-text-muted border-b theme-border">
              <tr>
                <th className="p-3 font-bold uppercase">User / IP</th>
                <th className="p-3 font-bold uppercase">Tipe</th>
                <th className="p-3 font-bold uppercase">Status</th>
                <th className="p-3 font-bold uppercase">Uptime</th>
                <th className="p-3 font-bold uppercase">Profil / Trafik</th>
                <th className="p-3 font-bold uppercase">Download / Upload</th>
                <th className="p-3 font-bold uppercase text-center">Aksi MikroTik</th>
              </tr>
            </thead>
            <tbody className="divide-y theme-border">
              {combinedUsers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center theme-text-muted">
                    Tidak ada user pada kategori ini.
                  </td>
                </tr>
              ) : (
                combinedUsers.map((u) => (
                    <tr key={u.client.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="p-3">
                        <div className="font-bold text-blue-500 font-mono">{u.displayName}</div>
                        <div className="text-[11px] theme-text-muted font-mono">{u.ip}</div>
                      </td>
                      <td className="p-3">
                        <span className="font-bold text-[11px]">{u.tipe}</span>
                      </td>
                      <td className="p-3">
                        <span
                          className={`font-bold text-xs ${
                            u.isOnline
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {u.isOnline ? 'Online' : 'Offline'}
                        </span>
                      </td>
                      <td className="p-3 font-mono">{u.uptime}</td>
                      <td className="p-3 font-mono text-[11px] tabular-nums">
                        <div className="font-bold">{u.maxUpload}/{u.maxDownload}</div>
                        <div className="theme-text-muted">{u.usedGb} GB</div>
                      </td>
                      <td className="p-3 font-mono text-[11px]">
                        <span className="text-emerald-500 font-bold">{formatBytes(u.bytesRx)}</span>
                        {' / '}
                        <span className="text-blue-500 font-bold">{formatBytes(u.bytesTx)}</span>
                      </td>
                      <td className="p-3 text-center space-x-1.5">
                        <button
                          type="button"
                          onClick={() => handleDirectIsolir(u.client, 'ISOLIR')}
                          className="px-2.5 py-1 bg-rose-500 hover:bg-rose-600 text-white rounded-lg text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Ban className="w-3 h-3" /> Isolir
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDirectIsolir(u.client, 'UNISOLIR')}
                          className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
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
      </div>

      {/* SIMPLE QUEUE MIKROTIK TABLE */}
      <div className="theme-card border theme-border rounded-[1.5rem] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b theme-border pb-3">
          <div>
            <h3 className="font-bold text-lg">Rekap Bandwidth & Simple Queue MikroTik</h3>
            <p className="text-xs theme-text-muted">
              Alokasi limitasi bandwidth, parent queue, dan queue type aktif.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setQueueModalOpen(true)}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" /> Add Simple Queue
          </button>
        </div>

        {/* Mobile Simple Queue Cards */}
        <div className="md:hidden space-y-2.5">
          {telemetry.simpleQueues.length === 0 ? (
            <p className="py-5 text-center text-xs theme-text-muted">Belum ada Simple Queue aktif.</p>
          ) : (
            telemetry.simpleQueues.map((q, i) => {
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
                      className={`text-[11px] font-semibold shrink-0 ${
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
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-50 ${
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
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-50 ${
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

        {/* Desktop Simple Queue Table */}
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
              {telemetry.simpleQueues.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-5 text-center theme-text-muted">
                    Belum ada Simple Queue aktif.
                  </td>
                </tr>
              ) : (
                telemetry.simpleQueues.map((q, i) => {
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
                      <td className="p-3 font-mono text-blue-600 dark:text-blue-400">{q.target}</td>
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
                      <td className="p-3 font-semibold">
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
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-50 ${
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
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-50 ${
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
      </div>

      {/* NETWORK HEALTH & OLT NODES */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="theme-card border theme-border rounded-[1.5rem] p-5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase theme-text-muted">Core Router / MikroTik</p>
            <h4 className="font-bold text-sm mt-1 truncate">
              {config.mikrotik.host || 'Belum Dikonfigurasi'}
            </h4>
            <p className="text-[11px] theme-text-muted mt-0.5">
              {telemetry.source === 'live-rest'
                ? 'REST API v7 Live'
                : telemetry.source === 'live-api'
                ? 'Binary API Live'
                : telemetry.source === 'push-agent'
                ? 'Push Agent NAT Live'
                : telemetry.isConnected
                ? 'Mode Standby / Simulasi'
                : 'Terputus — Cek Pengaturan'}
            </p>
          </div>
          <span
            className={`text-xs font-mono font-bold px-2.5 py-1 rounded-lg shrink-0 tabular-nums ${
              telemetry.source === 'live-rest' || telemetry.source === 'live-api'
                ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10'
                : telemetry.isConnected
                ? 'text-blue-600 dark:text-blue-400 bg-blue-500/10'
                : 'text-rose-600 dark:text-rose-400 bg-rose-500/10'
            }`}
          >
            {typeof telemetry.latencyMs === 'number'
              ? `${telemetry.latencyMs} ms`
              : telemetry.source === 'push-agent'
              ? 'Push'
              : 'Standby'}
          </span>
        </div>

        <div className="theme-card border theme-border rounded-[1.5rem] p-5 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase theme-text-muted">OLT Fiber Node</p>
            <h4 className="font-bold text-sm mt-1">EPON / GPON Main Node ({odps.length} ODP)</h4>
          </div>
          <span className="text-xs font-mono font-bold text-blue-500 bg-blue-500/10 px-2.5 py-1 rounded-lg">
            99.8% Online
          </span>
        </div>

        <div className="theme-card border theme-border rounded-[1.5rem] p-5 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase theme-text-muted">Estimasi Bandwidth</p>
            <h4 className="font-bold text-sm mt-1 tabular-nums">{kpis.allocatedMbps} Mbps Allocated</h4>
          </div>
          <Gauge className="w-6 h-6 text-purple-500" />
        </div>
      </div>

      {/* 4 KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <motion.div
          whileHover={{ y: -4, scale: 1.01 }}
          transition={{ type: 'spring', stiffness: 360, damping: 24 }}
          className="theme-card border theme-border p-5 rounded-[1.5rem] flex items-center justify-between transition-shadow hover:shadow-xl"
        >
          <div>
            <p className="text-xs font-bold theme-text-muted uppercase">Total Klien</p>
            <h3 className="text-3xl font-black mt-1 tabular-nums">{kpis.totalClients}</h3>
          </div>
          <div className="w-12 h-12 bg-blue-500/10 text-blue-500 rounded-2xl flex items-center justify-center">
            <Users className="w-6 h-6" />
          </div>
        </motion.div>

        <motion.div
          whileHover={{ y: -4, scale: 1.01 }}
          transition={{ type: 'spring', stiffness: 360, damping: 24 }}
          className="theme-card border theme-border p-5 rounded-[1.5rem] flex items-center justify-between transition-shadow hover:shadow-xl"
        >
          <div>
            <p className="text-xs font-bold theme-text-muted uppercase">Lunas (Bulan Ini)</p>
            <h3 className="text-3xl font-black text-emerald-500 mt-1 tabular-nums">{kpis.paidThisMonth}</h3>
          </div>
          <div className="w-12 h-12 bg-emerald-500/10 text-emerald-500 rounded-2xl flex items-center justify-center">
            <CheckCircle2 className="w-6 h-6" />
          </div>
        </motion.div>

        <motion.div
          whileHover={{ y: -4, scale: 1.01 }}
          transition={{ type: 'spring', stiffness: 360, damping: 24 }}
          className="theme-card border theme-border p-5 rounded-[1.5rem] flex items-center justify-between transition-shadow hover:shadow-xl"
        >
          <div>
            <p className="text-xs font-bold theme-text-muted uppercase">Tunggakan Aktif</p>
            <h3 className="text-3xl font-black text-rose-500 mt-1 tabular-nums">{kpis.totalUnpaidMonths}</h3>
          </div>
          <div className="w-12 h-12 bg-rose-500/10 text-rose-500 rounded-2xl flex items-center justify-center">
            <AlertTriangle className="w-6 h-6" />
          </div>
        </motion.div>

        <motion.div
          whileHover={{ y: -4, scale: 1.01 }}
          transition={{ type: 'spring', stiffness: 360, damping: 24 }}
          className="theme-card border theme-border p-5 rounded-[1.5rem] flex items-center justify-between transition-shadow hover:shadow-xl"
        >
          <div>
            <p className="text-xs font-bold theme-text-muted uppercase">Tiket Menunggu</p>
            <h3 className="text-3xl font-black text-amber-500 mt-1 tabular-nums">{kpis.pendingTickets}</h3>
          </div>
          <div className="w-12 h-12 bg-amber-500/10 text-amber-500 rounded-2xl flex items-center justify-center">
            <Headset className="w-6 h-6" />
          </div>
        </motion.div>
      </div>

      {/* RECENT CLIENTS & PORTAL CARD */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 theme-card border theme-border rounded-[1.5rem] p-6 space-y-4">
          <h4 className="font-bold text-lg border-b theme-border pb-3">Riwayat Klien Terbaru</h4>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="theme-text-muted text-[11px] uppercase">
                  <th className="pb-3 font-semibold">ID / Nama</th>
                  <th className="pb-3 font-semibold">Tipe / Akun</th>
                  <th className="pb-3 font-semibold">Total Tagihan</th>
                  <th className="pb-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y theme-border">
                {clients
                  .slice(-5)
                  .reverse()
                  .map((c) => {
                    const unpaid = getUnpaidMonthsUntilNow(c);
                    const total = unpaid.length * Number(c.price);
                    return (
                      <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-3 font-semibold">
                          <div className="text-[11px] font-mono theme-text-muted">{c.id}</div>
                          <div>{c.name}</div>
                        </td>
                        <td className="py-3 font-mono text-xs">
                          <span className="font-bold">{c.tipeAkun}</span>
                          <div className="text-blue-500">{c.ip}</div>
                        </td>
                        <td className="py-3 font-black tabular-nums">{formatRupiah(total)}</td>
                        <td className="py-3">
                          <span
                            className={`px-2 py-1 rounded text-[10px] font-bold uppercase ${
                              unpaid.length === 0
                                ? 'bg-emerald-500/15 text-emerald-500'
                                : 'bg-rose-500/15 text-rose-500'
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
        </div>

        <div className="theme-card border theme-border rounded-[1.5rem] p-6 flex flex-col justify-between space-y-4">
          <div>
            <div className="w-11 h-11 bg-blue-600 text-white rounded-xl flex items-center justify-center mb-4">
              <Share2 className="w-5 h-5" />
            </div>
            <h4 className="font-bold text-lg mb-1.5">Portal Mandiri Pelanggan</h4>
            <p className="text-xs theme-text-muted leading-relaxed">
              Bagikan tautan ini ke pelanggan untuk pengecekan tagihan dan pelaporan gangguan teknis secara online.
            </p>
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1.5">
              Tautan Publik Global
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                readOnly
                value={portalUrl}
                className="flex-1 text-[11px] p-2.5 rounded-xl bg-slate-100 dark:bg-slate-900 border theme-border font-mono"
              />
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(portalUrl);
                  notify('success', 'Link Portal Global disalin!');
                }}
                className="px-3.5 rounded-xl bg-[var(--primary)] text-white cursor-pointer"
              >
                <Copy className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* GIS MAP SECTION */}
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

      {/* ADD SIMPLE QUEUE MODAL */}
      {queueModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md theme-card border theme-border rounded-3xl p-6 space-y-4 shadow-2xl">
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
                <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">Nama Queue</label>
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
                <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">Target IP / Subnet</label>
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
                  <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">Max Upload</label>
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
                  <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">Max Download</label>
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
                <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">Parent Queue</label>
                <select
                  value={qParent}
                  onChange={(e) => setQParent(e.target.value)}
                  className="w-full p-2.5 rounded-xl border theme-border bg-slate-100 dark:bg-slate-900 text-xs font-semibold"
                >
                  <option value="none">none (Tanpa Parent)</option>
                  {telemetry.simpleQueues.map((q) => (
                    <option key={q.name} value={q.name}>
                      {q.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase theme-text-muted mb-1">Queue Type</label>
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
          </div>
        </div>
      )}
    </div>
  );
};
