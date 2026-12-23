import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCheck,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Headset,
  Play,
  PlusCircle,
  Search,
  Send,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { ClientRecord, TicketRecord, TicketStatus } from '../types/billing';
import { extractRecordYear, formatPhoneID } from '../lib/utils';
import { YearPeriodSelect } from './YearPeriodSelect';

function getTicketPriority(jenis: string): { label: string; className: string } {
  const j = (jenis || '').toLowerCase();
  if (j.includes('loss') || j.includes('putus')) {
    return {
      label: 'DARURAT',
      className: 'text-rose-600 dark:text-rose-400 bg-rose-500/10',
    };
  }
  if (j.includes('router') || j.includes('modem') || j.includes('mati')) {
    return {
      label: 'TINGGI',
      className: 'text-amber-600 dark:text-amber-400 bg-amber-500/10',
    };
  }
  return {
    label: 'NORMAL',
    className: 'text-blue-600 dark:text-blue-400 bg-blue-500/10',
  };
}

interface TicketingTabProps {
  clients: ClientRecord[];
  tickets: TicketRecord[];
  selectedYear?: string;
  availableYears?: string[];
  onChangeYear?: (year: string) => void;
  onSaveTicket: (ticket: TicketRecord) => Promise<void> | void;
  onDeleteTicket?: (ticketId: string) => Promise<void> | void;
  notify: (type: 'success' | 'error' | 'info' | 'warning', text: string) => void;
}

export const TicketingTab: React.FC<TicketingTabProps> = ({
  clients,
  tickets,
  selectedYear = 'all',
  availableYears = [],
  onChangeYear,
  onSaveTicket,
  onDeleteTicket,
  notify,
}) => {
  const [filterStatus, setFilterStatus] = useState<'Semua' | TicketStatus>('Semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [editingTicket, setEditingTicket] = useState<TicketRecord | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [newClientId, setNewClientId] = useState(clients[0]?.id || '');
  const [newJenis, setNewJenis] = useState('Loss Merah');
  const [newKet, setNewKet] = useState('');

  const [editStatus, setEditStatus] = useState<TicketStatus>('Menunggu');
  const [editSolusi, setEditSolusi] = useState('');

  const yearScopedTickets = useMemo(() => {
    if (selectedYear === 'all') return tickets;
    return tickets.filter((t) => extractRecordYear(t.tglLapor) === selectedYear);
  }, [tickets, selectedYear]);

  const stats = useMemo(() => {
    return {
      waiting: yearScopedTickets.filter((t) => t.status === 'Menunggu').length,
      process: yearScopedTickets.filter((t) => t.status === 'Dikerjakan').length,
      done: yearScopedTickets.filter((t) => t.status === 'Selesai').length,
    };
  }, [yearScopedTickets]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return yearScopedTickets.filter((t) => {
      if (filterStatus !== 'Semua' && t.status !== filterStatus) return false;
      if (!q) return true;
      return (
        t.ticketId.toLowerCase().includes(q) ||
        t.clientName.toLowerCase().includes(q) ||
        t.jenisKeluhan.toLowerCase().includes(q) ||
        t.keterangan.toLowerCase().includes(q)
      );
    });
  }, [yearScopedTickets, filterStatus, searchQuery]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetClient = clients.find((c) => c.id === (newClientId || clients[0]?.id));
    if (!targetClient || !newKet.trim()) {
      notify('error', 'Pilih pelanggan dan isi rincian keluhan.');
      return;
    }
    const ticketId = `TKT-${Math.floor(100000 + Math.random() * 900000)}`;
    await onSaveTicket({
      ticketId,
      clientId: targetClient.id,
      clientName: targetClient.name,
      jenisKeluhan: newJenis,
      tglLapor: new Date().toLocaleString('id-ID'),
      status: 'Menunggu',
      keterangan: newKet.trim(),
      solusi: '',
    });
    notify('success', `Tiket ${ticketId} berhasil dibuat!`);
    setNewKet('');
    setCreateOpen(false);
  };

  const handleSaveUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTicket) return;
    await onSaveTicket({
      ...editingTicket,
      status: editStatus,
      solusi: editSolusi.trim(),
    });
    notify('success', 'Status perbaikan tiket diperbarui!');
    setEditingTicket(null);
  };

  const handleQuickAdvanceStatus = async (t: TicketRecord) => {
    const nextStatus: TicketStatus = t.status === 'Menunggu' ? 'Dikerjakan' : 'Selesai';
    await onSaveTicket({ ...t, status: nextStatus });
    notify('success', `Tiket ${t.ticketId} dipindahkan ke "${nextStatus}".`);
  };

  const handleDeleteClick = async (t: TicketRecord) => {
    if (!onDeleteTicket) return;
    if (confirmDeleteId !== t.ticketId) {
      setConfirmDeleteId(t.ticketId);
      notify('warning', `Ketuk hapus sekali lagi untuk menghapus tiket ${t.ticketId}.`);
      window.setTimeout(() => {
        setConfirmDeleteId((prev) => (prev === t.ticketId ? null : prev));
      }, 4500);
      return;
    }
    setConfirmDeleteId(null);
    await onDeleteTicket(t.ticketId);
    notify('info', `Tiket ${t.ticketId} berhasil dihapus.`);
  };

  const getClientWa = (clientId: string) =>
    clients.find((c) => c.id === clientId)?.wa || '';

  const handleSendWaUpdate = (t: TicketRecord) => {
    const rawWa = getClientWa(t.clientId);
    if (!rawWa.trim()) {
      notify('warning', `Nomor WhatsApp untuk ${t.clientName} belum diisi.`);
      return;
    }
    const text = [
      `Halo Bpk/Ibu *${t.clientName}*,`,
      ``,
      `Update status tiket gangguan Anda:`,
      `• ID Tiket: *${t.ticketId}*`,
      `• Keluhan: ${t.jenisKeluhan}`,
      `• Status: *${t.status}*`,
      t.solusi ? `• Catatan Teknisi: ${t.solusi}` : '',
      ``,
      `Terima kasih atas kesabarannya.`,
    ]
      .filter(Boolean)
      .join('\n');
    const a = document.createElement('a');
    a.href = `https://api.whatsapp.com/send?phone=${formatPhoneID(rawWa)}&text=${encodeURIComponent(text)}`;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
  };

  const handleExportTicketsCsv = () => {
    if (tickets.length === 0) {
      notify('warning', 'Belum ada tiket gangguan untuk diekspor.');
      return;
    }
    const esc = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = ['ID Tiket', 'ID Klien', 'Nama Klien', 'Keluhan', 'Prioritas', 'Tgl Lapor', 'Status', 'Keterangan', 'Solusi'];
    const rows = tickets.map((t) =>
      [t.ticketId, t.clientId, t.clientName, t.jenisKeluhan, getTicketPriority(t.jenisKeluhan).label, t.tglLapor, t.status, t.keterangan, t.solusi || '']
        .map(esc)
        .join(',')
    );
    const blob = new Blob([`\uFEFF${headers.map(esc).join(',')}\n${rows.join('\n')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Tiket_Gangguan_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify('success', 'Data tiket gangguan CSV berhasil diunduh!');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Tiket Gangguan &amp; Perbaikan
          </h2>
          <p className="text-sm theme-text-muted mt-1">
            Pencatatan keluhan teknis (Loss Merah, Kabel Putus, Internet Lambat), prioritas, dan update langsung via WA.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportTicketsCsv}
            className="px-3.5 py-2.5 rounded-xl border theme-border bg-slate-50/90 dark:bg-slate-900/70 hover:bg-slate-100 dark:hover:bg-slate-800 font-bold text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-emerald-500" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setNewClientId(clients[0]?.id || '');
              setCreateOpen(true);
            }}
            className="px-4 py-2.5 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <PlusCircle className="w-4 h-4" /> Buat Tiket Manual
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-gradient-to-br from-amber-50 to-white dark:from-amber-950/30 dark:to-slate-900 border border-amber-200/80 dark:border-amber-500/25 p-5 rounded-2xl flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-amber-700 dark:text-amber-300 uppercase">Tiket Menunggu</p>
            <h3 className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1 tabular-nums">{stats.waiting}</h3>
          </div>
          <div className="w-11 h-11 bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-sm rounded-xl flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-gradient-to-br from-sky-50 to-white dark:from-sky-950/30 dark:to-slate-900 border border-sky-200/80 dark:border-sky-500/25 p-5 rounded-2xl flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-sky-700 dark:text-sky-300 uppercase">Sedang Dikerjakan</p>
            <h3 className="text-2xl font-black text-sky-600 dark:text-sky-400 mt-1 tabular-nums">{stats.process}</h3>
          </div>
          <div className="w-11 h-11 bg-gradient-to-br from-blue-500 to-cyan-500 text-white shadow-sm rounded-xl flex items-center justify-center">
            <Wrench className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-gradient-to-br from-emerald-50 to-white dark:from-emerald-950/30 dark:to-slate-900 border border-emerald-200/80 dark:border-emerald-500/25 p-5 rounded-2xl flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300 uppercase">Perbaikan Selesai</p>
            <h3 className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">{stats.done}</h3>
          </div>
          <div className="w-11 h-11 bg-gradient-to-br from-emerald-500 to-teal-500 text-white shadow-sm rounded-xl flex items-center justify-center">
            <CheckCheck className="w-5 h-5" />
          </div>
        </div>
      </div>

      <div className="theme-card border theme-border p-3 rounded-2xl flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari ID tiket, nama pelanggan, atau keluhan..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-900 border theme-border text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
          />
        </div>
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          {onChangeYear && availableYears.length > 0 && (
            <YearPeriodSelect
              selectedYear={selectedYear}
              availableYears={availableYears}
              onChangeYear={onChangeYear}
              variant="inline"
            />
          )}
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl overflow-x-auto">
          {(['Semua', 'Menunggu', 'Dikerjakan', 'Selesai'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilterStatus(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                filterStatus === st
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'theme-text-muted'
              }`}
            >
              {st}
            </button>
          ))}
          </div>
        </div>
      </div>

      {/* Mobile Cards (< md) */}
      <div className="grid grid-cols-1 gap-3 md:hidden">
        {filtered.length === 0 ? (
          <div className="theme-card border theme-border rounded-2xl p-8 text-center text-sm theme-text-muted">
            Tidak ada tiket gangguan pada kategori ini.
          </div>
        ) : (
          filtered.map((t) => {
            const prio = getTicketPriority(t.jenisKeluhan);
            return (
              <div key={t.ticketId} className="theme-card border theme-border rounded-2xl p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="font-mono text-xs font-bold text-rose-500">{t.ticketId}</p>
                      <span className={`text-[9px] font-black px-1.5 py-0.5 rounded ${prio.className}`}>
                        {prio.label}
                      </span>
                    </div>
                    <p className="font-bold text-sm truncate mt-0.5">{t.clientName}</p>
                    <p className="text-[11px] theme-text-muted">
                      {t.jenisKeluhan} · {t.tglLapor}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-bold shrink-0 ${
                      t.status === 'Selesai'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : t.status === 'Dikerjakan'
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {t.status}
                  </span>
                </div>
                <p className="text-xs leading-relaxed">{t.keterangan}</p>
                {t.solusi && (
                  <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    Solusi: {t.solusi}
                  </p>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  {t.status !== 'Selesai' && (
                    <button
                      type="button"
                      onClick={() => handleQuickAdvanceStatus(t)}
                      className={`flex-1 min-w-[100px] py-2 rounded-xl text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                        t.status === 'Menunggu'
                          ? 'bg-sky-600 hover:bg-sky-700'
                          : 'bg-teal-600 hover:bg-teal-700'
                      }`}
                    >
                      {t.status === 'Menunggu' ? (
                        <>
                          <Play className="w-3.5 h-3.5" /> Kerjakan
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" /> Selesai
                        </>
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTicket(t);
                      setEditStatus(t.status);
                      setEditSolusi(t.solusi || '');
                    }}
                    className="flex-1 min-w-[90px] py-2 rounded-xl bg-[var(--primary)] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" /> Update
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSendWaUpdate(t)}
                    className="flex-1 min-w-[90px] py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" /> WA
                  </button>
                  {onDeleteTicket && (
                    <button
                      type="button"
                      onClick={() => handleDeleteClick(t)}
                      className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                        confirmDeleteId === t.ticketId
                          ? 'bg-rose-600 text-white'
                          : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20'
                      }`}
                      aria-label="Hapus tiket"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {confirmDeleteId === t.ticketId ? 'Yakin?' : ''}
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table (md+) */}
      <div className="hidden md:block theme-card border theme-border rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm whitespace-nowrap min-w-[850px]">
            <thead className="bg-slate-50/70 dark:bg-slate-800/40 border-b theme-border">
              <tr>
                <th className="p-4 font-bold text-[11px] uppercase theme-text-muted">ID Tiket</th>
                <th className="p-4 font-bold text-[11px] uppercase theme-text-muted">Pelanggan</th>
                <th className="p-4 font-bold text-[11px] uppercase theme-text-muted">Jenis Keluhan</th>
                <th className="p-4 font-bold text-[11px] uppercase theme-text-muted">Tgl Lapor</th>
                <th className="p-4 font-bold text-[11px] uppercase theme-text-muted">Detail & Solusi</th>
                <th className="p-4 font-bold text-[11px] uppercase theme-text-muted">Status</th>
                <th className="p-4 font-bold text-[11px] uppercase theme-text-muted text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y theme-border">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center theme-text-muted">
                    Tidak ada tiket gangguan pada kategori ini.
                  </td>
                </tr>
              ) : (
                filtered.map((t) => {
                  const prio = getTicketPriority(t.jenisKeluhan);
                  return (
                    <tr key={t.ticketId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="p-4">
                        <div className="font-mono font-bold text-rose-500">{t.ticketId}</div>
                        <span className={`inline-block mt-1 text-[9px] font-black px-1.5 py-0.5 rounded ${prio.className}`}>
                          {prio.label}
                        </span>
                      </td>
                      <td className="p-4 font-bold">
                        {t.clientName}
                        <div className="text-[11px] theme-text-muted font-mono font-normal">ID: {t.clientId}</div>
                      </td>
                      <td className="p-4 font-bold text-rose-500 text-xs">{t.jenisKeluhan}</td>
                      <td className="p-4 text-xs theme-text-muted">{t.tglLapor}</td>
                      <td className="p-4 max-w-xs whitespace-normal">
                        <p className="text-xs font-medium">{t.keterangan}</p>
                        {t.solusi && (
                          <p className="text-[11px] text-emerald-500 font-bold mt-1">Solusi: {t.solusi}</p>
                        )}
                      </td>
                      <td className="p-4">
                        <span
                          className={`text-xs font-bold ${
                            t.status === 'Selesai'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : t.status === 'Dikerjakan'
                              ? 'text-blue-600 dark:text-blue-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {t.status}
                        </span>
                      </td>
                      <td className="p-4 text-center space-x-1.5">
                        {t.status !== 'Selesai' && (
                          <button
                            type="button"
                            onClick={() => handleQuickAdvanceStatus(t)}
                            className={`px-2.5 py-1.5 text-white rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                              t.status === 'Menunggu'
                                ? 'bg-sky-600 hover:bg-sky-700'
                                : 'bg-teal-600 hover:bg-teal-700'
                            }`}
                            title={t.status === 'Menunggu' ? 'Mulai kerjakan tiket' : 'Tandai tiket selesai'}
                          >
                            {t.status === 'Menunggu' ? (
                              <>
                                <Play className="w-3.5 h-3.5" /> Kerjakan
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" /> Selesai
                              </>
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTicket(t);
                            setEditStatus(t.status);
                            setEditSolusi(t.solusi || '');
                          }}
                          className="px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> Update
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSendWaUpdate(t)}
                          className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          title="Kirim update status via WhatsApp"
                        >
                          <Send className="w-3.5 h-3.5" /> WA
                        </button>
                        {onDeleteTicket && (
                          <button
                            type="button"
                            onClick={() => handleDeleteClick(t)}
                            className={`px-2 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                              confirmDeleteId === t.ticketId
                                ? 'bg-rose-600 text-white'
                                : 'text-slate-400 hover:text-rose-500 hover:bg-rose-500/10'
                            }`}
                            title="Hapus tiket gangguan"
                            aria-label="Hapus tiket"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {confirmDeleteId === t.ticketId ? 'Yakin?' : ''}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* CREATE TICKET MODAL */}
      <AnimatePresence>
      {createOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={(e) => { if (e.target === e.currentTarget) setCreateOpen(false); }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-4 overflow-y-auto"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
            className="w-full max-w-md max-h-[92dvh] overflow-y-auto theme-card border theme-border rounded-[2rem] shadow-2xl p-6 space-y-4 my-auto"
          >
            <div className="flex justify-between items-center border-b theme-border pb-3">
              <h3 className="font-bold text-lg text-rose-500 flex items-center gap-2">
                <Headset className="w-5 h-5" /> Buat Tiket Gangguan
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase theme-text-muted mb-1">Pilih Pelanggan</label>
                <select
                  value={newClientId}
                  onChange={(e) => setNewClientId(e.target.value)}
                  className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm cursor-pointer"
                >
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.id} - {c.ip})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase theme-text-muted mb-1">Jenis Keluhan</label>
                <select
                  value={newJenis}
                  onChange={(e) => setNewJenis(e.target.value)}
                  className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm cursor-pointer"
                >
                  <option value="Loss Merah">Loss Merah (Kabel PON/FO bermasalah)</option>
                  <option value="Kabel Putus">Kabel Fiber Putus</option>
                  <option value="Internet Lambat">Internet Lambat / High Ping</option>
                  <option value="Router Problem">Modem ONT/Router Restart/Mati</option>
                  <option value="Lainnya">Lainnya</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase theme-text-muted mb-1">Detail Laporan</label>
                <textarea
                  rows={3}
                  required
                  value={newKet}
                  onChange={(e) => setNewKet(e.target.value)}
                  placeholder="Isikan rincian keluhan pelanggan..."
                  className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t theme-border">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 border theme-border text-xs font-bold rounded-xl cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-rose-600 text-white text-xs font-bold rounded-xl cursor-pointer"
                >
                  Simpan Tiket
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>

      {/* UPDATE TICKET MODAL */}
      <AnimatePresence>
      {editingTicket && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={(e) => { if (e.target === e.currentTarget) setEditingTicket(null); }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-4 overflow-y-auto"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
            className="w-full max-w-md max-h-[92dvh] overflow-y-auto theme-card border theme-border rounded-[2rem] shadow-2xl p-6 space-y-4 my-auto"
          >
            <div className="flex justify-between items-center border-b theme-border pb-3">
              <h3 className="font-bold text-lg text-blue-500 flex items-center gap-2">
                <Wrench className="w-5 h-5" /> Update Status Perbaikan
              </h3>
              <button
                type="button"
                onClick={() => setEditingTicket(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveUpdate} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase theme-text-muted mb-1">Status Baru</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as TicketStatus)}
                  className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm font-bold cursor-pointer"
                >
                  <option value="Menunggu">Menunggu</option>
                  <option value="Dikerjakan">Dikerjakan</option>
                  <option value="Selesai">Selesai</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase theme-text-muted mb-1">
                  Solusi / Catatan Teknisi
                </label>
                <textarea
                  rows={3}
                  value={editSolusi}
                  onChange={(e) => setEditSolusi(e.target.value)}
                  placeholder="Contoh: Splicing ulang kabel FO, koneksi normal kembali."
                  className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t theme-border">
                <button
                  type="button"
                  onClick={() => setEditingTicket(null)}
                  className="px-4 py-2 border theme-border text-xs font-bold rounded-xl cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-600 text-white text-xs font-bold rounded-xl cursor-pointer"
                >
                  Simpan Perubahan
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
