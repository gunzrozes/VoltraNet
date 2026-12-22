import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  CheckCircle2,
  Compass,
  Crosshair,
  MapPin,
  Plus,
  Radar,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import { ClientRecord, GisClientMarker, OdpNode } from '../types/billing';
import {
  NetworkCoverageScanResult,
  OdpPlacementSuggestion,
  scanNetworkAndSuggestOdps,
} from '../lib/odpPlanner';

interface GisMapSectionProps {
  odps: OdpNode[];
  gisClients: GisClientMarker[];
  billingClients?: ClientRecord[];
  onSaveOdp: (odp: OdpNode) => Promise<void> | void;
  onDeleteOdp: (id: string) => Promise<void> | void;
  onSaveGisClient: (marker: GisClientMarker) => Promise<void> | void;
  onDeleteGisClient: (id: string) => Promise<void> | void;
  notify: (type: 'success' | 'error' | 'info' | 'warning', text: string) => void;
}

type GisFilter = 'ALL' | 'ODP' | 'ONLINE' | 'OFFLINE' | 'UNCOVERED';

export const GisMapSection: React.FC<GisMapSectionProps> = ({
  odps,
  gisClients,
  billingClients = [],
  onSaveOdp,
  onDeleteOdp,
  onSaveGisClient,
  onDeleteGisClient,
  notify,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const layersRef = useRef<L.LayerGroup | null>(null);

  const [filter, setFilter] = useState<GisFilter>('ALL');
  const [refreshing, setRefreshing] = useState(false);

  // Auto-Scan & ODP Density Planner state
  const [scanRadius, setScanRadius] = useState<number>(150);
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState<NetworkCoverageScanResult | null>(null);
  const [deployingId, setDeployingId] = useState<string | null>(null);

  // Modal state for Add / Edit
  const [modalOpen, setModalOpen] = useState(false);
  const [modalType, setModalType] = useState<'ODP' | 'CLIENT'>('ODP');
  const [editId, setEditId] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formLat, setFormLat] = useState('-7.9494694');
  const [formLng, setFormLng] = useState('112.6588612');
  const [formTotalPort, setFormTotalPort] = useState('8');
  const [formIp, setFormIp] = useState('');
  const [formStatus, setFormStatus] = useState<'ONLINE' | 'OFFLINE'>('ONLINE');
  const [formOdpId, setFormOdpId] = useState('');

  // Keep a ref to latest deploySuggestion for Leaflet popup clicks
  const deployHandlerRef = useRef<(s: OdpPlacementSuggestion) => void>(() => {});

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      zoomControl: true,
      fadeAnimation: true,
    }).setView([-7.9494694, 112.6594], 17);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap',
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;
    layersRef.current = group;

    const timers = [150, 500, 1200].map((ms) => window.setTimeout(() => map.invalidateSize(), ms));

    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(mapContainerRef.current);

    map.on('contextmenu', (e: L.LeafletMouseEvent) => {
      const lat = e.latlng.lat.toFixed(7);
      const lng = e.latlng.lng.toFixed(7);
      const container = document.createElement('div');
      container.className = 'p-1 text-center space-y-2 min-w-[165px]';
      container.innerHTML = `
        <p style="font-size:11px;color:#64748b;font-family:monospace;margin:0 0 6px 0;">${lat}, ${lng}</p>
      `;

      const btnOdp = document.createElement('button');
      btnOdp.textContent = '+ Tambah ODP Baru';
      btnOdp.className =
        'w-full px-3 py-1.5 text-xs font-bold bg-purple-600 text-white rounded-lg hover:bg-purple-700 cursor-pointer block mb-1.5';
      btnOdp.onclick = () => {
        map.closePopup();
        openCreateModal('ODP', lat, lng);
      };

      const btnClient = document.createElement('button');
      btnClient.textContent = '+ Tambah Klien Baru';
      btnClient.className =
        'w-full px-3 py-1.5 text-xs font-bold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 cursor-pointer block';
      btnClient.onclick = () => {
        map.closePopup();
        openCreateModal('CLIENT', lat, lng);
      };

      container.appendChild(btnOdp);
      container.appendChild(btnClient);

      L.popup().setLatLng(e.latlng).setContent(container).openOn(map);
    });

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      observer.disconnect();
      map.remove();
      mapInstanceRef.current = null;
      layersRef.current = null;
    };
  }, []);

  const openCreateModal = (type: 'ODP' | 'CLIENT', lat: string, lng: string) => {
    setModalType(type);
    setEditId(null);
    setFormName('');
    setFormLat(lat);
    setFormLng(lng);
    setFormTotalPort('8');
    setFormIp('');
    setFormStatus('ONLINE');
    setFormOdpId(odps[0]?.id || '');
    setModalOpen(true);
  };

  const runNetworkScan = (radiusOverride?: number) => {
    const r = radiusOverride ?? scanRadius;
    setScanning(true);
    window.setTimeout(() => {
      const result = scanNetworkAndSuggestOdps(odps, gisClients, billingClients, r);
      setScanResult(result);
      setScanning(false);

      if (result.suggestions.length > 0) {
        const top = result.suggestions[0];
        mapInstanceRef.current?.flyTo([top.lat, top.lng], 17, { duration: 0.6 });
        notify(
          'info',
          `Scan selesai: Ditemukan ${result.uncoveredClients.length} klien belum tercover & ${result.suggestions.length} saran titik ODP baru.`
        );
      } else {
        notify('success', `Scan selesai: Seluruh ${result.totalGisClients} titik klien sudah tercover ODP dalam radius ${r}m.`);
      }
    }, 320);
  };

  const handleDeploySuggestion = async (suggestion: OdpPlacementSuggestion) => {
    setDeployingId(suggestion.id);
    try {
      const newOdpId = `ODP-${Math.floor(1000 + Math.random() * 9000)}`;
      const newOdp: OdpNode = {
        id: newOdpId,
        name: suggestion.suggestedName,
        lat: suggestion.lat,
        lng: suggestion.lng,
        totalPort: suggestion.recommendedPorts,
        usedPort: suggestion.uncoveredClientIds.length,
      };
      await onSaveOdp(newOdp);

      // Connect uncovered GIS clients in this cluster to the new ODP
      for (const clientId of suggestion.uncoveredClientIds) {
        const marker = gisClients.find((c) => c.id === clientId);
        if (marker) {
          await onSaveGisClient({ ...marker, odpId: newOdpId });
        }
      }

      notify(
        'success',
        `${suggestion.suggestedName} (${suggestion.recommendedPorts} Port) dipasang & ${suggestion.uncoveredClientIds.length} klien otomatis terhubung!`
      );

      // Refresh scan on next tick after state settles
      window.setTimeout(() => {
        const updatedOdps = [...odps, newOdp];
        const updatedGis = gisClients.map((m) =>
          suggestion.uncoveredClientIds.includes(m.id) ? { ...m, odpId: newOdpId } : m
        );
        setScanResult(scanNetworkAndSuggestOdps(updatedOdps, updatedGis, billingClients, scanRadius));
      }, 150);
    } finally {
      setDeployingId(null);
    }
  };

  deployHandlerRef.current = handleDeploySuggestion;

  const handleAutoPlotUnmapped = async () => {
    if (!scanResult || scanResult.unmappedBillingClients.length === 0) return;
    const baseLat = odps[0]?.lat ?? -7.9494694;
    const baseLng = odps[0]?.lng ?? 112.6588612;
    let plotted = 0;

    for (let i = 0; i < scanResult.unmappedBillingClients.length; i++) {
      const bc = scanResult.unmappedBillingClients[i];
      const angle = (i * 1.9) + 0.6;
      const offsetDist = 0.0014 + (i % 3) * 0.00045; // ~150-220m offset
      await onSaveGisClient({
        id: `GIS-${bc.id}`,
        name: bc.name,
        ip: bc.ip,
        lat: Number((baseLat + Math.sin(angle) * offsetDist).toFixed(7)),
        lng: Number((baseLng + Math.cos(angle) * offsetDist).toFixed(7)),
        status: bc.isOnline ? 'ONLINE' : 'OFFLINE',
        odpId: '',
      });
      plotted++;
    }
    notify('success', `${plotted} klien dari database dipetakan ke GIS sebagai kandidat cakupan ODP.`);
  };

  // Re-render markers, polylines, and ODP placement suggestions
  useEffect(() => {
    const group = layersRef.current;
    const map = mapInstanceRef.current;
    if (!group || !map) return;

    group.clearLayers();

    const odpIcon = L.divIcon({
      className: 'custom-div-icon',
      html: `<div style="background-color:#7c3aed;" class="w-8 h-8 rounded-lg shadow-lg flex items-center justify-center text-white border-2 border-white font-bold text-[10px]">ODP</div>`,
      iconSize: [32, 32],
      iconAnchor: [16, 16],
    });

    const portCounts = new Map<string, number>();
    gisClients.forEach((c) => {
      if (c.odpId) portCounts.set(c.odpId, (portCounts.get(c.odpId) || 0) + 1);
    });

    if (filter === 'ALL' || filter === 'ODP') {
      odps.forEach((odp) => {
        const used = portCounts.get(odp.id) ?? odp.usedPort ?? 0;
        const sisa = Math.max(0, odp.totalPort - used);
        const marker = L.marker([odp.lat, odp.lng], { icon: odpIcon });

        const wrap = document.createElement('div');
        wrap.className = 'p-1 min-w-[190px] text-slate-900';
        wrap.innerHTML = `
          <span class="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-700">BOX ODP</span>
          <h4 class="font-bold text-sm mt-1">${odp.name}</h4>
          <p class="text-xs text-slate-500">ID: ${odp.id}</p>
          <hr class="my-2 border-slate-200" />
          <div class="text-xs mb-2">
            <b>Port Terpakai:</b> ${used} / ${odp.totalPort}<br/>
            <b class="${sisa > 0 ? 'text-emerald-600' : 'text-rose-600'}">Sisa Port: ${sisa}</b>
          </div>
        `;
        const actions = document.createElement('div');
        actions.className = 'flex gap-1.5 pt-2 border-t border-slate-200';

        const editBtn = document.createElement('button');
        editBtn.textContent = 'Edit';
        editBtn.className = 'flex-1 px-2 py-1 bg-amber-500 text-white text-xs font-bold rounded hover:bg-amber-600 cursor-pointer';
        editBtn.onclick = () => {
          map.closePopup();
          setModalType('ODP');
          setEditId(odp.id);
          setFormName(odp.name);
          setFormLat(String(odp.lat));
          setFormLng(String(odp.lng));
          setFormTotalPort(String(odp.totalPort));
          setModalOpen(true);
        };

        const delBtn = document.createElement('button');
        delBtn.textContent = 'Hapus';
        delBtn.className = 'flex-1 px-2 py-1 bg-rose-500 text-white text-xs font-bold rounded hover:bg-rose-600 cursor-pointer';
        delBtn.onclick = () => {
          map.closePopup();
          onDeleteOdp(odp.id);
          notify('info', `Box ODP "${odp.name}" dihapus.`);
        };

        actions.appendChild(editBtn);
        actions.appendChild(delBtn);
        wrap.appendChild(actions);

        marker.bindPopup(wrap);
        group.addLayer(marker);
      });
    }

    const uncoveredIdSet = new Set(scanResult?.uncoveredClients.map((u) => u.marker.id) || []);

    gisClients.forEach((client) => {
      const isUncovered = !client.odpId || !odps.some((o) => o.id === client.odpId) || uncoveredIdSet.has(client.id);
      if (filter === 'UNCOVERED' && !isUncovered) return;
      if (filter !== 'ALL' && filter !== 'UNCOVERED' && filter !== client.status) return;

      const isOnline = client.status === 'ONLINE';
      const badgeBg = isUncovered ? '#f59e0b' : isOnline ? '#10b981' : '#f43f5e';
      const badgeLabel = isUncovered ? 'NO' : isOnline ? 'ON' : 'OF';

      const clientIcon = L.divIcon({
        className: 'custom-div-icon',
        html: `<div style="background-color:${badgeBg};" class="w-6 h-6 rounded-full shadow-md flex items-center justify-center text-white border-2 border-white text-[9px] font-bold">${badgeLabel}</div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });

      const marker = L.marker([client.lat, client.lng], { icon: clientIcon });
      const wrap = document.createElement('div');
      wrap.className = 'p-1 min-w-[195px] text-slate-900';
      wrap.innerHTML = `
        <span class="px-2 py-0.5 rounded text-[10px] font-bold ${
          isUncovered
            ? 'bg-amber-100 text-amber-800'
            : isOnline
            ? 'bg-emerald-100 text-emerald-700'
            : 'bg-rose-100 text-rose-700'
        }">${isUncovered ? 'BELUM TERCOVER ODP' : client.status}</span>
        <h4 class="font-bold text-sm mt-1">${client.name}</h4>
        <p class="text-xs text-slate-500">IP: ${client.ip || '-'}</p>
        <p class="text-xs text-indigo-600 font-semibold mt-1 mb-2">ODP: ${client.odpId || 'Belum Terhubung'}</p>
      `;

      const actions = document.createElement('div');
      actions.className = 'flex gap-1.5 pt-2 border-t border-slate-200';

      const editBtn = document.createElement('button');
      editBtn.textContent = 'Edit';
      editBtn.className = 'flex-1 px-2 py-1 bg-amber-500 text-white text-xs font-bold rounded hover:bg-amber-600 cursor-pointer';
      editBtn.onclick = () => {
        map.closePopup();
        setModalType('CLIENT');
        setEditId(client.id);
        setFormName(client.name);
        setFormIp(client.ip);
        setFormLat(String(client.lat));
        setFormLng(String(client.lng));
        setFormStatus(client.status);
        setFormOdpId(client.odpId);
        setModalOpen(true);
      };

      const delBtn = document.createElement('button');
      delBtn.textContent = 'Hapus';
      delBtn.className = 'flex-1 px-2 py-1 bg-rose-500 text-white text-xs font-bold rounded hover:bg-rose-600 cursor-pointer';
      delBtn.onclick = () => {
        map.closePopup();
        onDeleteGisClient(client.id);
        notify('info', `Titik klien "${client.name}" dihapus.`);
      };

      actions.appendChild(editBtn);
      actions.appendChild(delBtn);
      wrap.appendChild(actions);

      marker.bindPopup(wrap);
      group.addLayer(marker);

      const targetOdp = odps.find((o) => o.id === client.odpId);
      if (targetOdp) {
        const line = L.polyline(
          [
            [client.lat, client.lng],
            [targetOdp.lat, targetOdp.lng],
          ],
          {
            color: isOnline ? '#10b981' : '#f43f5e',
            weight: 2.5,
            dashArray: '5, 5',
            opacity: 0.78,
          }
        );
        group.addLayer(line);
      }
    });

    // Draw ODP Placement Suggestions from Scan Result
    if (scanResult && scanResult.suggestions.length > 0) {
      scanResult.suggestions.forEach((sug) => {
        const circle = L.circle([sug.lat, sug.lng], {
          radius: scanResult.maxRadiusMeters,
          color: '#f59e0b',
          weight: 2,
          dashArray: '6, 6',
          fillColor: '#f59e0b',
          fillOpacity: 0.12,
        });
        group.addLayer(circle);

        const sugIcon = L.divIcon({
          className: 'custom-div-icon',
          html: `<div style="background:linear-gradient(135deg,#f59e0b,#ea580c);" class="px-2 py-1 rounded-lg shadow-xl flex items-center justify-center text-white border-2 border-white font-black text-[9px] whitespace-nowrap">+ ${sug.suggestedName}</div>`,
          iconSize: [96, 26],
          iconAnchor: [48, 13],
        });

        const sugMarker = L.marker([sug.lat, sug.lng], { icon: sugIcon });
        const popWrap = document.createElement('div');
        popWrap.className = 'p-1 min-w-[210px] text-slate-900 space-y-2';
        popWrap.innerHTML = `
          <span class="px-2 py-0.5 rounded text-[10px] font-black bg-amber-100 text-amber-800">SARAN TITIK ODP BARU</span>
          <h4 class="font-black text-sm">${sug.suggestedName} (${sug.recommendedPorts} Port)</h4>
          <p class="text-xs text-slate-600">
            Menjangkau <b>${sug.uncoveredCount} klien</b> belum tercover.<br/>
            Rata-rata kabel drop: <b>${sug.avgDropDistanceMeters}m</b><br/>
            ${sug.nearestExistingOdp ? `Uplink terdekat: ${sug.nearestExistingOdp.name} (${sug.nearestExistingOdp.distanceMeters}m)` : ''}
          </p>
        `;
        const deployBtn = document.createElement('button');
        deployBtn.textContent = 'Pasang ODP di Titik Ini';
        deployBtn.className =
          'w-full px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-lg cursor-pointer';
        deployBtn.onclick = () => {
          map.closePopup();
          deployHandlerRef.current(sug);
        };
        popWrap.appendChild(deployBtn);
        sugMarker.bindPopup(popWrap);
        group.addLayer(sugMarker);
      });
    }
  }, [odps, gisClients, filter, scanResult]);

  const handleRefresh = () => {
    setRefreshing(true);
    mapInstanceRef.current?.invalidateSize();
    window.setTimeout(() => {
      setRefreshing(false);
      notify('success', 'Peta GIS & jalur ODP diperbarui.');
    }, 350);
  };

  const handleSubmitModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const lat = parseFloat(formLat);
    const lng = parseFloat(formLng);
    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      notify('error', 'Koordinat Latitude/Longitude tidak valid.');
      return;
    }

    if (modalType === 'ODP') {
      const id = editId || `ODP-${Math.floor(1000 + Math.random() * 9000)}`;
      await onSaveOdp({
        id,
        name: formName.trim(),
        lat,
        lng,
        totalPort: parseInt(formTotalPort, 10) || 8,
        usedPort: gisClients.filter((c) => c.odpId === id).length,
      });
      notify('success', editId ? 'Data ODP diperbarui.' : 'Box ODP baru ditambahkan ke peta!');
    } else {
      const id = editId || `GIS-${Date.now()}`;
      await onSaveGisClient({
        id,
        name: formName.trim(),
        ip: formIp.trim() || '-',
        lat,
        lng,
        status: formStatus,
        odpId: formOdpId,
      });
      notify('success', editId ? 'Titik klien diperbarui.' : 'Titik klien baru ditambahkan ke peta!');
    }
    setModalOpen(false);
  };

  return (
    <div className="theme-card border theme-border rounded-[1.5rem] p-5 sm:p-6 space-y-4">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-bold flex items-center gap-2">
            <MapPin className="w-5 h-5 text-indigo-500" />
            Peta Sebaran ODP &amp; Perencana Cakupan (GIS)
          </h3>
          <p className="text-xs theme-text-muted mt-0.5">
            Klik kanan di peta untuk menambah ODP/klien, atau jalankan Scan Otomatis untuk saran titik ODP baru berdasarkan densitas klien.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={scanRadius}
            onChange={(e) => {
              const r = Number(e.target.value) || 150;
              setScanRadius(r);
              if (scanResult) runNetworkScan(r);
            }}
            className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 border theme-border cursor-pointer"
            title="Radius Jangkauan ODP"
          >
            <option value={100}>Radius 100m</option>
            <option value={150}>Radius 150m</option>
            <option value={250}>Radius 250m</option>
          </select>

          <button
            type="button"
            disabled={scanning}
            onClick={() => runNetworkScan()}
            className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-white shadow-md shadow-amber-500/20 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Radar className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
            {scanning ? 'Memindai...' : 'Scan Jaringan Sekitar'}
          </button>

          <button
            type="button"
            onClick={handleRefresh}
            className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-800 text-white hover:bg-slate-900 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => openCreateModal('ODP', '-7.9494694', '112.6588612')}
            className="px-3 py-1.5 rounded-xl text-xs font-bold bg-purple-600 text-white hover:bg-purple-700 cursor-pointer whitespace-nowrap"
          >
            + ODP
          </button>
          {(['ALL', 'ODP', 'ONLINE', 'OFFLINE', 'UNCOVERED'] as GisFilter[]).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                filter === f
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-slate-100 dark:bg-slate-800 theme-text-muted hover:text-[var(--text-main)]'
              }`}
            >
              {f === 'ALL'
                ? 'Semua'
                : f === 'ODP'
                ? 'Box ODP'
                : f === 'ONLINE'
                ? 'Online'
                : f === 'OFFLINE'
                ? 'Offline'
                : 'Belum Tercover'}
            </button>
          ))}
        </div>
      </div>

      {/* Scan Analysis & Placement Suggestions Panel */}
      {scanResult && (
        <div className="p-4 sm:p-5 rounded-2xl border border-amber-500/35 bg-amber-500/5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-500/20 pb-3">
            <div>
              <h4 className="font-black text-sm flex items-center gap-2 text-amber-500">
                <Sparkles className="w-4 h-4" /> Hasil Scan Otomatis Cakupan &amp; Densitas Jaringan
              </h4>
              <p className="text-xs theme-text-muted mt-0.5 tabular-nums">
                Dipindai pukul {scanResult.scannedAt} · Radius {scanResult.maxRadiusMeters}m ·{' '}
                <span className="text-emerald-500 font-bold">{scanResult.coveredCount} Tercover</span> ·{' '}
                <span className="text-amber-500 font-bold">
                  {scanResult.uncoveredClients.length} Belum Tercover
                </span>
              </p>
            </div>
            <div className="flex items-center gap-2">
              {scanResult.unmappedBillingClients.length > 0 && (
                <button
                  type="button"
                  onClick={handleAutoPlotUnmapped}
                  className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                >
                  Plot {scanResult.unmappedBillingClients.length} Klien Belum di Peta
                </button>
              )}
              <button
                type="button"
                onClick={() => setScanResult(null)}
                className="p-1.5 rounded-lg theme-text-muted hover:text-rose-500 cursor-pointer"
                aria-label="Tutup hasil scan"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {scanResult.suggestions.length === 0 ? (
            <div className="flex items-center gap-2.5 text-xs font-bold text-emerald-500 py-2">
              <CheckCircle2 className="w-4 h-4" />
              Semua titik klien pada peta sudah terjangkau ODP dengan port tersedia.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {scanResult.suggestions.map((sug, idx) => (
                <div
                  key={sug.id}
                  className="p-4 rounded-2xl theme-card border theme-border space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-black uppercase text-amber-500">
                        Prioritas #{idx + 1} · {sug.recommendedPorts} Port
                      </span>
                      <h5 className="font-black text-sm mt-0.5">{sug.suggestedName}</h5>
                    </div>
                    <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-500 text-[11px] font-black tabular-nums">
                      {sug.uncoveredCount} Klien
                    </span>
                  </div>

                  <div className="text-[11px] theme-text-muted space-y-1 font-mono">
                    <div>
                      Koordinat: {sug.lat}, {sug.lng}
                    </div>
                    <div>
                      Avg Drop: {sug.avgDropDistanceMeters}m · Max: {sug.maxDropDistanceMeters}m
                    </div>
                    {sug.nearestExistingOdp && (
                      <div className="text-blue-500">
                        Uplink: {sug.nearestExistingOdp.name} ({sug.nearestExistingOdp.distanceMeters}m)
                      </div>
                    )}
                  </div>

                  <p className="text-[11px] theme-text-muted truncate" title={sug.uncoveredClientNames.join(', ')}>
                    Klien: {sug.uncoveredClientNames.join(', ')}
                  </p>

                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        mapInstanceRef.current?.flyTo([sug.lat, sug.lng], 18, { duration: 0.5 })
                      }
                      className="px-3 py-1.5 rounded-xl border theme-border text-xs font-bold hover:bg-slate-500/10 flex items-center gap-1 cursor-pointer"
                    >
                      <Crosshair className="w-3.5 h-3.5" /> Fokus
                    </button>
                    <button
                      type="button"
                      disabled={deployingId === sug.id}
                      onClick={() => handleDeploySuggestion(sug)}
                      className="flex-1 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {deployingId === sug.id ? 'Memasang...' : 'Pasang ODP di Sini'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div ref={mapContainerRef} className="w-full h-[420px] sm:h-[460px] rounded-2xl border theme-border z-0 overflow-hidden" />

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="theme-card border theme-border rounded-3xl w-full max-w-md max-h-[92dvh] overflow-y-auto my-auto p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b theme-border">
              <h4 className="font-bold text-base flex items-center gap-2">
                <Compass className="w-4 h-4 text-indigo-500" />
                {editId ? 'Edit' : 'Tambah'} {modalType === 'ODP' ? 'Box ODP' : 'Titik Klien GIS'}
              </h4>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitModal} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold uppercase theme-text-muted block mb-1">Latitude</label>
                  <input
                    type="text"
                    value={formLat}
                    onChange={(e) => setFormLat(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-slate-100 dark:bg-slate-900 border theme-border"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold uppercase theme-text-muted block mb-1">Longitude</label>
                  <input
                    type="text"
                    value={formLng}
                    onChange={(e) => setFormLng(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-slate-100 dark:bg-slate-900 border theme-border"
                  />
                </div>
              </div>
              <div>
                <label className="text-[11px] font-bold uppercase theme-text-muted block mb-1">
                  {modalType === 'ODP' ? 'Nama / Kode ODP' : 'Nama Pelanggan'}
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder={modalType === 'ODP' ? 'Contoh: ODP-JAT-03' : 'Contoh: Rumah Pak Budi'}
                  className="w-full px-3 py-2.5 rounded-xl text-xs bg-slate-100 dark:bg-slate-900 border theme-border"
                />
              </div>

              {modalType === 'ODP' ? (
                <div>
                  <label className="text-[11px] font-bold uppercase theme-text-muted block mb-1">Kapasitas Port</label>
                  <select
                    value={formTotalPort}
                    onChange={(e) => setFormTotalPort(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl text-xs bg-slate-100 dark:bg-slate-900 border theme-border"
                  >
                    <option value="4">4 Port</option>
                    <option value="8">8 Port</option>
                    <option value="16">16 Port</option>
                    <option value="24">24 Port</option>
                    <option value="32">32 Port</option>
                  </select>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-bold uppercase theme-text-muted block mb-1">IP / Username</label>
                      <input
                        type="text"
                        value={formIp}
                        onChange={(e) => setFormIp(e.target.value)}
                        placeholder="192.168.10.XX"
                        className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-slate-100 dark:bg-slate-900 border theme-border"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold uppercase theme-text-muted block mb-1">Status</label>
                      <select
                        value={formStatus}
                        onChange={(e) => setFormStatus(e.target.value as 'ONLINE' | 'OFFLINE')}
                        className="w-full px-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-slate-900 border theme-border"
                      >
                        <option value="ONLINE">ONLINE</option>
                        <option value="OFFLINE">OFFLINE</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold uppercase theme-text-muted block mb-1">Terhubung ke ODP</label>
                    <select
                      value={formOdpId}
                      onChange={(e) => setFormOdpId(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl text-xs bg-slate-100 dark:bg-slate-900 border theme-border"
                    >
                      <option value="">-- Belum Terhubung ODP --</option>
                      {odps.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name} ({o.id})
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t theme-border">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold border theme-border cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
                >
                  Simpan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
