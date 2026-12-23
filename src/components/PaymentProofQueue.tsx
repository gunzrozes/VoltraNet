import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  Clock,
  Eye,
  MessageCircle,
  ReceiptText,
  ShieldAlert,
  Trash2,
  Unlock,
  X,
  XCircle,
} from 'lucide-react';
import {
  AppConfig,
  ClientRecord,
  PaymentProofRecord,
} from '../types/billing';
import {
  authorizedFetch,
  formatPhoneID,
  formatRupiah,
} from '../lib/utils';

interface PaymentProofQueueProps {
  config: AppConfig;
  clients: ClientRecord[];
  proofs: PaymentProofRecord[];
  sessionToken: string | null;
  portalBaseUrl: string;
  onSaveClient: (client: ClientRecord) => Promise<void> | void;
  onReviewProof: (
    proofId: string,
    status: 'Disetujui' | 'Ditolak',
    adminNote?: string
  ) => Promise<void>;
  onDeleteProof: (proofId: string) => Promise<void>;
  onLogAudit: (
    type: 'proof' | 'payment' | 'isolir',
    title: string,
    detail?: string
  ) => Promise<void>;
  notify: (type: 'success' | 'error' | 'info' | 'warning', text: string) => void;
}

type ProofFilter = 'Menunggu' | 'Disetujui' | 'Ditolak' | 'Semua';

export const PaymentProofQueue: React.FC<PaymentProofQueueProps> = ({
  config,
  clients,
  proofs,
  sessionToken,
  portalBaseUrl,
  onSaveClient,
  onReviewProof,
  onDeleteProof,
  onLogAudit,
  notify,
}) => {
  const [filter, setFilter] = useState<ProofFilter>('Menunggu');
  const [previewProof, setPreviewProof] = useState<PaymentProofRecord | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [waFollowup, setWaFollowup] = useState<{
    proofId: string;
    label: string;
    url: string;
  } | null>(null);

  const counts = useMemo(
    () => ({
      pending: proofs.filter((p) => p.status === 'Menunggu').length,
      approved: proofs.filter((p) => p.status === 'Disetujui').length,
      rejected: proofs.filter((p) => p.status === 'Ditolak').length,
    }),
    [proofs]
  );

  const filtered = useMemo(() => {
    if (filter === 'Semua') return proofs;
    return proofs.filter((p) => p.status === filter);
  }, [proofs, filter]);

  const buildWaReplyUrl = (
    client: ClientRecord | undefined,
    proof: PaymentProofRecord,
    approved: boolean,
    note = ''
  ) => {
    const phone = formatPhoneID(client?.wa || '');
    if (!phone) return '';
    const link = `${portalBaseUrl}?portal=client&id=${encodeURIComponent(proof.clientId)}`;
    const text = approved
      ? `Halo Bpk/Ibu *${proof.clientName}*,\n\nBukti pembayaran sebesar *${formatRupiah(proof.amount)}* untuk periode *${proof.months.join(', ')}* (ID: *${proof.clientId}*) telah kami *VERIFIKASI & LUNAS*.\nLayanan internet Anda aktif normal.\n\nLihat kwitansi resmi:\n${link}\n\nTerima kasih,\n*${config.appName}*`
      : `Halo Bpk/Ibu *${proof.clientName}*,\n\nMohon maaf, bukti pembayaran sebesar *${formatRupiah(proof.amount)}* (ID: *${proof.clientId}*) *belum dapat kami setujui*${note ? ` dengan catatan: _${note}_` : ''}.\n\nSilakan kirim ulang bukti yang jelas melalui:\n${link}\n\nTerima kasih,\n*${config.appName}*`;
    return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
  };

  const handleApprove = async (proof: PaymentProofRecord) => {
    setBusyId(proof.proofId);
    try {
      const targetClient = clients.find((c) => c.id === proof.clientId);
      await onReviewProof(proof.proofId, 'Disetujui', 'Diverifikasi oleh Admin');

      let unisolatedMsg = '';
      if (targetClient) {
        const nextMonths = { ...(targetClient.months || {}) };
        proof.months.forEach((m) => {
          if (m) nextMonths[m] = 'Lunas';
        });
        const wasIsolated = targetClient.isIsolated;
        await onSaveClient({
          ...targetClient,
          months: nextMonths,
          isIsolated: false,
        });

        // Auto un-isolate MikroTik if configured & client was isolated
        const canPush =
          (config.mikrotik.mode === 'push' && Boolean(config.mikrotik.pushToken)) ||
          Boolean(config.mikrotik.host);
        if (wasIsolated && canPush) {
          try {
            const resp = await authorizedFetch('/api/mikrotik/isolir', sessionToken, {
              method: 'POST',
              body: JSON.stringify({
                config: config.mikrotik,
                clientId: targetClient.id,
                tipeAkun: targetClient.tipeAkun,
                ipOrUser: targetClient.ip,
                actionTarget: 'UNISOLIR',
              }),
            });
            const json = await resp.json().catch(() => null);
            if (resp.ok && json?.success) {
              unisolatedMsg = ' & isolir MikroTik otomatis dibuka';
              await onLogAudit(
                'isolir',
                `Buka isolir otomatis: ${targetClient.name}`,
                `Pasca verifikasi bukti ${proof.proofId}`
              );
            }
          } catch {
            // keep approval successful even if router unreachable
          }
        }
      }

      await onLogAudit(
        'proof',
        `Bukti bayar disetujui: ${proof.clientName}`,
        `${formatRupiah(proof.amount)} · ${proof.months.join(', ')} · ${proof.method}${unisolatedMsg}`
      );

      const waUrl = buildWaReplyUrl(targetClient, proof, true);
      if (waUrl) {
        setWaFollowup({
          proofId: proof.proofId,
          label: `Kirim Kwitansi WA (${proof.clientName})`,
          url: waUrl,
        });
      }

      notify('success', `Pembayaran ${proof.clientName} disetujui${unisolatedMsg}!`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyetujui bukti pembayaran.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (proof: PaymentProofRecord) => {
    setBusyId(proof.proofId);
    try {
      const cleanNote = rejectNote.trim();
      await onReviewProof(proof.proofId, 'Ditolak', cleanNote || 'Bukti belum sesuai');
      await onLogAudit(
        'proof',
        `Bukti bayar ditolak: ${proof.clientName}`,
        cleanNote || 'Bukti belum sesuai'
      );
      const targetClient = clients.find((c) => c.id === proof.clientId);
      const waUrl = buildWaReplyUrl(targetClient, proof, false, cleanNote);
      if (waUrl) {
        setWaFollowup({
          proofId: proof.proofId,
          label: `Kabari WA (${proof.clientName})`,
          url: waUrl,
        });
      }
      setRejectingId(null);
      setRejectNote('');
      notify('warning', `Bukti pembayaran ${proof.clientName} ditolak.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menolak bukti pembayaran.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (proofId: string) => {
    if (confirmDeleteId !== proofId) {
      setConfirmDeleteId(proofId);
      window.setTimeout(() => setConfirmDeleteId((curr) => (curr === proofId ? null : curr)), 3500);
      return;
    }
    setConfirmDeleteId(null);
    setBusyId(proofId);
    try {
      await onDeleteProof(proofId);
    } finally {
      setBusyId(null);
    }
  };

  if (proofs.length === 0) return null;

  return (
    <div className="theme-card border theme-border rounded-[1.5rem] p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b theme-border">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
            <ReceiptText className="w-4.5 h-4.5" />
          </div>
          <div>
            <h3 className="font-bold text-sm sm:text-base flex items-center gap-2">
              Verifikasi Bukti Pembayaran
              {counts.pending > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black tabular-nums">
                  {counts.pending} Baru
                </span>
              )}
            </h3>
            <p className="text-[11px] theme-text-muted">
              Setujui 1-klik untuk otomatis menandai Lunas &amp; membuka isolir MikroTik.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(['Menunggu', 'Disetujui', 'Ditolak', 'Semua'] as ProofFilter[]).map((f) => {
            const active = filter === f;
            const badge =
              f === 'Menunggu'
                ? counts.pending
                : f === 'Disetujui'
                ? counts.approved
                : f === 'Ditolak'
                ? counts.rejected
                : proofs.length;
            return (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[var(--primary)] text-white shadow-sm'
                    : 'bg-slate-500/10 theme-text-muted hover:bg-slate-500/15'
                }`}
              >
                {f} ({badge})
              </button>
            );
          })}
        </div>
      </div>

      {waFollowup && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
          <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            Status berhasil diperbarui. Kirim konfirmasi ke WhatsApp pelanggan sekarang?
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={waFollowup.url}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" /> {waFollowup.label}
            </a>
            <button
              type="button"
              onClick={() => setWaFollowup(null)}
              className="p-1.5 rounded-lg theme-text-muted hover:bg-slate-500/10 cursor-pointer"
              aria-label="Tutup tombol WA"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="py-8 text-center text-xs theme-text-muted">
          Tidak ada bukti pembayaran dengan status <strong>{filter}</strong>.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filtered.map((proof) => {
            const client = clients.find((c) => c.id === proof.clientId);
            const busy = busyId === proof.proofId;
            return (
              <div
                key={proof.proofId}
                className="rounded-2xl border theme-border bg-slate-500/[0.03] p-3.5 flex gap-3"
              >
                <button
                  type="button"
                  onClick={() => setPreviewProof(proof)}
                  className="relative w-20 h-24 rounded-xl overflow-hidden border theme-border bg-white shrink-0 group cursor-pointer"
                  aria-label={`Lihat bukti ${proof.clientName}`}
                >
                  <img
                    src={proof.proofImage}
                    alt={`Bukti ${proof.clientName}`}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                    <Eye className="w-4 h-4" />
                  </span>
                </button>

                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-xs sm:text-sm truncate">{proof.clientName}</p>
                      <p className="text-[11px] font-mono theme-text-muted truncate">
                        {proof.clientId} · {proof.method}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 inline-flex items-center gap-1 ${
                        proof.status === 'Menunggu'
                          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                          : proof.status === 'Disetujui'
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {proof.status === 'Menunggu' && <Clock className="w-3 h-3" />}
                      {proof.status === 'Disetujui' && <CheckCircle2 className="w-3 h-3" />}
                      {proof.status === 'Ditolak' && <XCircle className="w-3 h-3" />}
                      {proof.status}
                    </span>
                  </div>

                  <p className="text-xs font-extrabold text-[var(--primary)] tabular-nums">
                    {formatRupiah(proof.amount)}{' '}
                    <span className="font-semibold theme-text-muted">
                      ({proof.months.join(', ')})
                    </span>
                  </p>
                  {proof.senderName && (
                    <p className="text-[11px] theme-text-muted truncate">
                      Pengirim: <strong>{proof.senderName}</strong>
                    </p>
                  )}
                  {proof.note && (
                    <p className="text-[11px] theme-text-muted line-clamp-2">{proof.note}</p>
                  )}
                  {client?.isIsolated && proof.status === 'Menunggu' && (
                    <p className="text-[10px] font-bold text-rose-500 inline-flex items-center gap-1">
                      <ShieldAlert className="w-3 h-3" /> Saat ini terisolir — akan dibuka otomatis
                    </p>
                  )}
                  <p className="text-[10px] theme-text-muted font-mono">{proof.createdAtLabel}</p>

                  {proof.status === 'Menunggu' && rejectingId === proof.proofId ? (
                    <div className="pt-1 space-y-1.5">
                      <input
                        type="text"
                        value={rejectNote}
                        onChange={(e) => setRejectNote(e.target.value)}
                        placeholder="Alasan penolakan (opsional)..."
                        className="w-full px-2.5 py-1.5 rounded-lg border theme-border bg-white dark:bg-slate-900 text-xs focus:outline-none"
                      />
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleReject(proof)}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer disabled:opacity-60"
                        >
                          Konfirmasi Tolak
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectingId(null);
                            setRejectNote('');
                          }}
                          className="px-2.5 py-1.5 rounded-lg border theme-border text-[11px] font-semibold cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {proof.status === 'Menunggu' && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleApprove(proof)}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                          >
                            <Unlock className="w-3 h-3" />
                            {busy ? 'Memproses...' : 'Setujui & Lunas'}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setRejectingId(proof.proofId);
                              setRejectNote('');
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-rose-500/35 text-rose-500 hover:bg-rose-500/10 text-[11px] font-bold cursor-pointer"
                          >
                            Tolak
                          </button>
                        </>
                      )}
                      {client?.wa && (
                        <a
                          href={buildWaReplyUrl(
                            client,
                            proof,
                            proof.status !== 'Ditolak',
                            proof.adminNote || ''
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2 py-1.5 rounded-lg border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 text-[11px] font-bold inline-flex items-center gap-1"
                        >
                          <MessageCircle className="w-3 h-3" /> WA
                        </a>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDelete(proof.proofId)}
                        className={`ml-auto px-2 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                          confirmDeleteId === proof.proofId
                            ? 'bg-rose-600 text-white'
                            : 'theme-text-muted hover:text-rose-500 hover:bg-rose-500/10'
                        }`}
                        title="Hapus bukti"
                      >
                        <Trash2 className="w-3 h-3" />
                        {confirmDeleteId === proof.proofId ? 'Yakin?' : ''}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Zoom Modal */}
      <AnimatePresence>
        {previewProof && (
          <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setPreviewProof(null)}
              className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative z-10 w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl theme-card border theme-border p-4 shadow-2xl space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h4 className="font-bold text-sm truncate">
                    Bukti Transfer — {previewProof.clientName}
                  </h4>
                  <p className="text-[11px] theme-text-muted">
                    {formatRupiah(previewProof.amount)} · {previewProof.months.join(', ')} ·{' '}
                    {previewProof.method}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewProof(null)}
                  className="p-2 rounded-xl theme-text-muted hover:bg-slate-500/10 cursor-pointer"
                  aria-label="Tutup pratinjau"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="rounded-xl overflow-hidden border theme-border bg-white flex items-center justify-center">
                <img
                  src={previewProof.proofImage}
                  alt={`Bukti ${previewProof.clientName}`}
                  className="max-h-[65dvh] w-auto object-contain"
                />
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
