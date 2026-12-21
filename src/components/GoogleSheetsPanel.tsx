import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeftRight,
  CheckCircle2,
  DownloadCloud,
  ExternalLink,
  FilePlus2,
  Link2,
  LogOut,
  RefreshCw,
  Sheet,
  UploadCloud,
} from 'lucide-react';
import { extractSpreadsheetId } from '../lib/googleSheets';

export interface SheetsSyncConfig {
  spreadsheetId: string;
  spreadsheetUrl: string;
  spreadsheetTitle: string;
  autoSync: boolean;
  lastSyncAt: string;
  lastSyncDir?: 'push' | 'pull' | '';
}

interface GoogleSheetsPanelProps {
  connectedEmail: string;
  isConnected: boolean;
  syncConfig: SheetsSyncConfig;
  syncing: boolean;
  errorMsg: string | null;
  clientCount: number;
  ticketCount: number;
  expenseCount: number;
  odpCount: number;
  onConnect: () => Promise<void>;
  onDisconnect: () => void;
  onCreateSpreadsheet: () => Promise<void>;
  onLinkSpreadsheet: (spreadsheetId: string) => Promise<void>;
  onToggleAutoSync: (enabled: boolean) => void;
  onPushNow: () => Promise<void>;
  onPullNow: () => Promise<void>;
}

export const GoogleSheetsPanel: React.FC<GoogleSheetsPanelProps> = ({
  connectedEmail,
  isConnected,
  syncConfig,
  syncing,
  errorMsg,
  clientCount,
  ticketCount,
  expenseCount,
  odpCount,
  onConnect,
  onDisconnect,
  onCreateSpreadsheet,
  onLinkSpreadsheet,
  onToggleAutoSync,
  onPushNow,
  onPullNow,
}) => {
  const [linkInput, setLinkInput] = useState(syncConfig.spreadsheetUrl || syncConfig.spreadsheetId);
  const [confirmAction, setConfirmAction] = useState<'push' | 'pull' | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);

  useEffect(() => {
    if (syncConfig.spreadsheetUrl || syncConfig.spreadsheetId) {
      setLinkInput(syncConfig.spreadsheetUrl || syncConfig.spreadsheetId);
    }
  }, [syncConfig.spreadsheetUrl, syncConfig.spreadsheetId]);

  const handleLinkSubmit = async () => {
    const id = extractSpreadsheetId(linkInput);
    if (!id) {
      setInputError('Tempel URL Google Sheets lengkap atau ID spreadsheet yang valid.');
      return;
    }
    setInputError(null);
    await onLinkSpreadsheet(id);
  };

  const hasLinkedSheet = Boolean(syncConfig.spreadsheetId);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28 }}
      className="theme-card border theme-border p-6 rounded-[1.5rem] space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b theme-border pb-3">
        <div>
          <h3 className="font-bold text-base flex items-center gap-2">
            <Sheet className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            Sinkronisasi Otomatis 2 Arah Google Sheets
          </h3>
          <p className="text-xs theme-text-muted mt-0.5">
            Setiap edit di <b>Aplikasi</b> maupun di <b>Google Sheets</b> (tab Pelanggan, Tiket,
            Pengeluaran, ODP) disinkronkan otomatis dua arah.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {syncing && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-blue-500">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Menyinkronkan...
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-bold whitespace-nowrap ${
              isConnected
                ? 'text-emerald-600 dark:text-emerald-400'
                : hasLinkedSheet
                ? 'text-amber-600 dark:text-amber-400'
                : 'theme-text-muted'
            }`}
          >
            {isConnected && (
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
              </span>
            )}
            {isConnected
              ? `Terhubung${connectedEmail ? ` · ${connectedEmail}` : ''}`
              : hasLinkedSheet
              ? 'Perlu Izin Sesi Ulang'
              : 'Belum Terhubung'}
          </span>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="flex-1 space-y-1.5">
            <p className="font-semibold">{errorMsg}</p>
            <button
              type="button"
              onClick={onConnect}
              className="underline font-bold cursor-pointer"
            >
              Sambungkan ulang sekarang
            </button>
          </div>
        </div>
      )}

      {!isConnected ? (
        <div className="space-y-3">
          {hasLinkedSheet && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-xl bg-emerald-500/5 border border-emerald-500/25 text-xs">
              <div className="min-w-0">
                <p className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 truncate">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span className="truncate">
                    Spreadsheet tertaut: {syncConfig.spreadsheetTitle || syncConfig.spreadsheetId}
                  </span>
                </p>
                <p className="text-[11px] theme-text-muted mt-0.5">
                  {syncConfig.lastSyncAt
                    ? `Sinkron terakhir: ${syncConfig.lastSyncAt}`
                    : 'Siap dilanjutkan'}
                  {syncConfig.autoSync ? ' · Auto-sync 2 arah siap aktif' : ''}
                </p>
              </div>
              {syncConfig.spreadsheetUrl && (
                <a
                  href={syncConfig.spreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  Buka Sheet <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-900/50 border theme-border">
            <div className="text-xs theme-text-muted space-y-1 max-w-xl">
              <p className="font-semibold text-slate-800 dark:text-slate-100">
                {hasLinkedSheet
                  ? 'Konfirmasi ulang izin Google untuk melanjutkan sinkronisasi otomatis 2 arah.'
                  : 'Izinkan akses ke Google Sheets untuk mulai menyinkronkan data secara otomatis.'}
              </p>
              <p>
                Demi keamanan akun Google Anda, token akses hanya disimpan di memori sesi aktif
                sehingga perlu 1 klik konfirmasi ulang bila halaman di-refresh.
              </p>
            </div>
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              type="button"
              disabled={syncing}
              onClick={onConnect}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60 shadow-sm"
            >
              <Sheet className="w-4 h-4" />
              {syncing
                ? 'Menghubungkan...'
                : hasLinkedSheet
                ? 'Sambungkan Ulang'
                : 'Sambungkan Google Sheets'}
            </motion.button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Linked Spreadsheet or Create New */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
            <div className="lg:col-span-7 space-y-1">
              <label className="block text-[11px] font-bold uppercase theme-text-muted">
                URL atau ID Spreadsheet Tujuan
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={linkInput}
                  onChange={(e) => {
                    setLinkInput(e.target.value);
                    setInputError(null);
                  }}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="flex-1 min-w-0 p-2.5 rounded-xl border theme-border bg-slate-50 dark:bg-slate-900/60 text-xs font-mono"
                />
                <button
                  type="button"
                  disabled={syncing}
                  onClick={handleLinkSubmit}
                  className="px-3.5 py-2.5 rounded-xl border theme-border hover:bg-slate-500/10 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Link2 className="w-3.5 h-3.5" /> Tautkan
                </button>
              </div>
              {inputError && <p className="text-[11px] text-rose-500 font-semibold">{inputError}</p>}
            </div>

            <div className="lg:col-span-5 flex flex-wrap gap-2 lg:justify-end">
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                type="button"
                disabled={syncing}
                onClick={onCreateSpreadsheet}
                className="px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <FilePlus2 className="w-3.5 h-3.5" /> Buat Spreadsheet Baru
              </motion.button>
              <button
                type="button"
                onClick={onDisconnect}
                className="px-3 py-2.5 rounded-xl border theme-border text-xs font-bold theme-text-muted hover:text-rose-500 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                title="Hapus token sesi Google Sheets"
              >
                <LogOut className="w-3.5 h-3.5" /> Putuskan
              </button>
            </div>
          </div>

          {/* Active Spreadsheet Info & Sync Controls */}
          {syncConfig.spreadsheetId && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/50 border theme-border space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold flex items-center gap-1.5 truncate">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span className="truncate">{syncConfig.spreadsheetTitle || 'Spreadsheet Tertaut'}</span>
                  </p>
                  <p className="text-[11px] theme-text-muted font-mono tabular-nums mt-0.5">
                    {clientCount} klien · {ticketCount} tiket · {expenseCount} pengeluaran · {odpCount} ODP
                    {syncConfig.lastSyncAt
                      ? ` · Sinkron ${
                          syncConfig.lastSyncDir === 'pull'
                            ? 'Sheets→App'
                            : syncConfig.lastSyncDir === 'push'
                            ? 'App→Sheets'
                            : ''
                        } ${syncConfig.lastSyncAt}`
                      : ''}
                  </p>
                </div>
                <a
                  href={syncConfig.spreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  Buka Spreadsheet <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t theme-border">
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={syncConfig.autoSync}
                    onChange={(e) => onToggleAutoSync(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600 cursor-pointer"
                  />
                  <ArrowLeftRight className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>
                    Auto-sync 2 arah (edit di App atau di Google Sheets langsung tersinkron tiap ~8 dtk)
                  </span>
                </label>

                <div className="flex flex-wrap gap-2">
                  <motion.button
                    whileTap={{ scale: 0.96 }}
                    type="button"
                    disabled={syncing}
                    onClick={() => setConfirmAction('push')}
                    className="px-3.5 py-2 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
                  >
                    {syncing ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <UploadCloud className="w-3.5 h-3.5" />
                    )}
                    Kirim ke Sheets
                  </motion.button>
                  <motion.button
                    whileTap={{ scale: 0.96 }}
                    type="button"
                    disabled={syncing}
                    onClick={() => void onPullNow()}
                    className="px-3.5 py-2 rounded-xl border theme-border hover:bg-slate-500/10 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
                  >
                    {syncing ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <DownloadCloud className="w-3.5 h-3.5" />
                    )}
                    Tarik dari Sheets
                  </motion.button>
                </div>
              </div>

              {/* Explicit Confirmation Before Overwriting Sheet or App Data */}
              {confirmAction && (
                <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <p className="font-semibold text-amber-800 dark:text-amber-200">
                    {confirmAction === 'push'
                      ? `Perbarui tab Pelanggan, Tiket, Pengeluaran, dan ODP pada "${syncConfig.spreadsheetTitle}" dengan data aplikasi saat ini?`
                      : `Tarik data dari "${syncConfig.spreadsheetTitle}" dan simpan pembaruannya ke aplikasi?`}
                  </p>
                  <div className="flex gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmAction(null)}
                      className="px-3 py-1.5 rounded-lg border theme-border text-xs font-bold cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={syncing}
                      onClick={async () => {
                        const action = confirmAction;
                        setConfirmAction(null);
                        if (action === 'push') await onPushNow();
                        else await onPullNow();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                    >
                      {confirmAction === 'push' ? 'Ya, Kirim Sekarang' : 'Ya, Tarik Sekarang'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </motion.div>
  );
};
