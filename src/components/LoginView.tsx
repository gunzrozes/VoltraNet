import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { InteractiveParticleBackground } from './InteractiveParticleBackground';
import { BrandLogo } from './BrandLogo';
import {
  ArrowRight,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Lock,
  Search,
  ShieldCheck,
  Sparkles,
  Wifi,
} from 'lucide-react';
import {
  getStoredBiometricMeta,
  isWebAuthnSupported,
  signInWithGooglePopup,
  verifyBiometricPasskey,
} from '../lib/firebase';

interface LoginViewProps {
  appName: string;
  logoUrl?: string;
  onAdminTokenLogin: (token: string) => void;
  onGoogleSuccess: () => void;
  onGoToPortal: () => void;
  notify: (type: 'success' | 'error' | 'info' | 'warning', text: string) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  appName,
  logoUrl,
  onAdminTokenLogin,
  onGoogleSuccess,
  onGoToPortal,
  notify,
}) => {
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [showPasscodeForm, setShowPasscodeForm] = useState(false);
  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [loadingBiometric, setLoadingBiometric] = useState(false);
  const [loadingPass, setLoadingPass] = useState(false);
  const [adminStatus, setAdminStatus] = useState<{ envConfigured: boolean; claimed: boolean }>({
    envConfigured: false,
    claimed: true,
  });

  const biometricMeta = getStoredBiometricMeta();
  const webAuthnReady = isWebAuthnSupported();

  useEffect(() => {
    fetch('/api/auth/admin-status')
      .then((r) => r.json())
      .then((d) => {
        if (typeof d?.claimed === 'boolean') {
          setAdminStatus({ envConfigured: Boolean(d.envConfigured), claimed: d.claimed });
        }
      })
      .catch(() => {});
  }, []);

  const handleGoogleLogin = async () => {
    setLoadingGoogle(true);
    try {
      await signInWithGooglePopup();
      notify('success', 'Login Google berhasil! Sinkronisasi Cloud aktif.');
      onGoogleSuccess();
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'Login Google dibatalkan.';
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/unauthorized-domain' || rawMsg.includes('auth/unauthorized-domain')) {
        notify(
          'error',
          `Domain "${window.location.hostname}" belum diizinkan di Firebase Authentication. Tambahkan di Firebase Console → Authentication → Settings → Authorized domains.`
        );
      } else {
        notify('error', rawMsg);
      }
    } finally {
      setLoadingGoogle(false);
    }
  };

  const handleBiometricLogin = async () => {
    setLoadingBiometric(true);
    try {
      const meta = await verifyBiometricPasskey();
      const resp = await fetch('/api/auth/biometric-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          credentialId: meta.credentialId,
          uid: meta.uid,
          email: meta.email,
        }),
      });
      const json = await resp.json();
      if (!resp.ok || !json.token) {
        throw new Error(json.error || 'Gagal memverifikasi sesi biometrik.');
      }
      notify('success', `Selamat datang kembali, ${meta.displayName}!`);
      onAdminTokenLogin(json.token);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Verifikasi Face ID / Sidik Jari gagal.');
    } finally {
      setLoadingBiometric(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      notify('error', 'Masukkan kata sandi admin.');
      return;
    }
    setLoadingPass(true);
    try {
      const endpoint = adminStatus.claimed ? '/api/auth/verify-admin' : '/api/auth/claim-admin';
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const json = await resp.json();
      if (!resp.ok || !json.token) {
        if (json.needsClaim) {
          setAdminStatus({ envConfigured: false, claimed: false });
          notify('info', 'Buat sandi admin pertama kali untuk mengklaim akses lokal.');
          return;
        }
        throw new Error(json.error || 'Sandi admin tidak cocok.');
      }
      notify('success', adminStatus.claimed ? 'Otorisasi Berhasil.' : 'Sandi admin pertama berhasil dibuat!');
      onAdminTokenLogin(json.token);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal otorisasi.');
    } finally {
      setLoadingPass(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950 overflow-y-auto p-4">
      <InteractiveParticleBackground isDark density="normal" />
      {/* Animated Floating Aura Blobs */}
      <div className="absolute top-1/4 left-1/4 w-80 h-80 bg-blue-600/30 rounded-full blur-[120px] pointer-events-none animate-blob" />
      <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-indigo-600/25 rounded-full blur-[140px] pointer-events-none animate-blob-delayed" />
      <div className="absolute top-1/2 right-1/3 w-64 h-64 bg-cyan-500/20 rounded-full blur-[110px] pointer-events-none animate-pulse" />

      <motion.div
        initial={{ opacity: 0, y: 28, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-md p-7 sm:p-10 rounded-[2.25rem] glass-login-card text-white relative z-10 my-auto"
      >
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
          className="flex justify-center mb-5"
        >
          <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-[11px] font-bold tracking-wide bg-blue-500/15 text-blue-300 border border-blue-400/25">
            <ShieldCheck className="w-3.5 h-3.5 text-blue-400" />
            Portal Terenkripsi · Cloud Sync
          </span>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.2, duration: 0.45 }}
          className="text-center mb-7"
        >
          <div className="relative inline-block group mb-4">
            <div className="absolute -inset-1.5 bg-gradient-to-r from-blue-500 to-indigo-500 rounded-3xl blur opacity-35 group-hover:opacity-75 transition duration-500" />
            <BrandLogo
              logoUrl={logoUrl}
              alt={appName}
              className="relative w-20 h-20 mx-auto rounded-2xl shadow-2xl border border-white/20 transition-transform duration-300 group-hover:scale-105"
              imgClassName="p-1 object-contain bg-white"
              fallback={
                <div className="relative w-20 h-20 mx-auto rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center shadow-2xl border border-white/20 transition-transform duration-300 group-hover:scale-105">
                  <Wifi className="w-10 h-10 text-white" />
                </div>
              }
            />
          </div>
          <h2 className="text-3xl sm:text-4xl font-black tracking-tight bg-gradient-to-r from-white via-slate-100 to-slate-400 gradient-text">
            {appName}
          </h2>
          <p className="text-xs font-semibold tracking-widest uppercase mt-1.5 text-slate-400">
            Enterprise ISP & MikroTik Control
          </p>
        </motion.div>

        <div className="space-y-3.5">
          {/* Primary Google Sign-In */}
          <motion.button
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.98 }}
            type="button"
            disabled={loadingGoogle}
            onClick={handleGoogleLogin}
            className="w-full py-3.5 px-4 rounded-2xl bg-white text-slate-900 hover:bg-slate-100 font-bold text-sm shadow-xl transition-all flex items-center justify-center gap-3 cursor-pointer disabled:opacity-60"
          >
            <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            <span>{loadingGoogle ? 'Menghubungkan Google...' : 'Masuk Cepat dengan Google'}</span>
          </motion.button>

          {/* Biometric Face ID / Fingerprint Unlock */}
          {webAuthnReady && biometricMeta && (
            <motion.button
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              type="button"
              disabled={loadingBiometric}
              onClick={handleBiometricLogin}
              className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-sm shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60"
            >
              <Fingerprint className="w-5 h-5" />
              <span>
                {loadingBiometric
                  ? 'Memindai Biometrik...'
                  : `Buka dengan Face ID / Sidik Jari (${biometricMeta.displayName})`}
              </span>
            </motion.button>
          )}

          {/* Toggle Admin Passcode Fallback */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowPasscodeForm((v) => !v)}
              className="w-full py-2.5 text-xs font-semibold text-slate-400 hover:text-white transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>
                {showPasscodeForm
                  ? 'Sembunyikan Login Sandi Admin'
                  : adminStatus.claimed
                  ? 'Atau Masuk dengan Sandi Admin'
                  : 'Atur Sandi Admin Pertama Kali'}
              </span>
            </button>

            {showPasscodeForm && (
              <motion.form
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                onSubmit={handlePasswordSubmit}
                className="mt-3 space-y-3 overflow-hidden"
              >
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    placeholder={
                      adminStatus.claimed
                        ? 'Masukkan Sandi Otorisasi Admin'
                        : 'Buat Sandi Admin Baru (min 4 karakter)'
                    }
                    className="w-full pl-11 pr-12 py-3.5 rounded-2xl border border-slate-700/80 bg-slate-900/70 text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                    aria-label="Toggle password"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={loadingPass}
                  className="w-full py-3.5 rounded-2xl text-white font-bold text-sm bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 shadow-lg shadow-blue-600/30 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>{loadingPass ? 'Memverifikasi...' : adminStatus.claimed ? 'Masuk Dashboard' : 'Simpan & Masuk'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </motion.form>
            )}
          </div>

          <div className="relative flex py-2 items-center text-[10px] uppercase font-bold text-slate-500 tracking-widest">
            <div className="flex-grow border-t border-slate-800" />
            <span className="flex-shrink mx-4">Akses Publik</span>
            <div className="flex-grow border-t border-slate-800" />
          </div>

          <motion.button
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.98 }}
            type="button"
            onClick={onGoToPortal}
            className="w-full py-3.5 rounded-2xl border border-slate-700/80 bg-slate-900/40 hover:bg-slate-800/80 text-slate-200 font-semibold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <Search className="w-4 h-4 text-blue-400" />
            Portal Cek Tagihan & Gangguan
          </motion.button>
        </div>

        <p className="text-[11px] text-center text-slate-500 mt-6 flex items-center justify-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-blue-400" />
          Sinkronisasi lintas perangkat & autosave aktif otomatis setelah masuk.
        </p>
      </motion.div>
    </div>
  );
};
