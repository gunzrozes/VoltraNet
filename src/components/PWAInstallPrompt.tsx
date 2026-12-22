import React, { useEffect, useState } from 'react';
import { Download, MoreVertical, PlusSquare, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { BrandLogo } from './BrandLogo';

interface InstallGuideModalProps {
  open: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  appName: string;
  logoUrl?: string;
  onClose: () => void;
}

const InstallGuideModal: React.FC<InstallGuideModalProps> = ({
  open,
  isIOS,
  isAndroid,
  appName,
  logoUrl,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl theme-card border theme-border p-5 sm:p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo
              logoUrl={logoUrl}
              alt={appName}
              className="w-11 h-11 rounded-xl"
              imgClassName="p-0.5 object-contain bg-white border theme-border"
              fallback={
                <img
                  src="/pwa-192x192.png"
                  alt={appName}
                  className="w-11 h-11 rounded-xl border theme-border shrink-0"
                />
              }
            />
            <div className="min-w-0">
              <h3 className="font-bold text-base truncate">Pasang {appName}</h3>
              <p className="text-xs theme-text-muted">
                {isIOS
                  ? 'Panduan cepat untuk iPhone / iPad (Safari)'
                  : isAndroid
                  ? 'Panduan cepat untuk Android (Chrome / Edge)'
                  : 'Panduan cepat untuk Desktop / Laptop'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panduan install"
            className="p-2 rounded-xl theme-text-muted hover:bg-slate-500/10 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isIOS ? (
          <ol className="space-y-3 text-sm">
            <li className="flex items-start gap-3 p-3 rounded-xl bg-slate-500/5 border theme-border">
              <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                1
              </span>
              <div className="leading-snug">
                Ketuk tombol <strong>Bagikan / Share</strong>{' '}
                <Share className="inline w-4 h-4 text-blue-500 mx-0.5 -mt-0.5" /> di bilah bawah Safari.
              </div>
            </li>
            <li className="flex items-start gap-3 p-3 rounded-xl bg-slate-500/5 border theme-border">
              <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                2
              </span>
              <div className="leading-snug">
                Gulir ke bawah lalu pilih <strong>Tambah ke Layar Utama</strong>{' '}
                <PlusSquare className="inline w-4 h-4 text-blue-500 mx-0.5 -mt-0.5" />.
              </div>
            </li>
            <li className="flex items-start gap-3 p-3 rounded-xl bg-slate-500/5 border theme-border">
              <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                3
              </span>
              <div className="leading-snug">
                Ketuk <strong>Tambah</strong> di pojok kanan atas. Ikon aplikasi siap dipakai layar penuh.
              </div>
            </li>
          </ol>
        ) : isAndroid ? (
          <ol className="space-y-3 text-sm">
            <li className="flex items-start gap-3 p-3 rounded-xl bg-slate-500/5 border theme-border">
              <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                1
              </span>
              <div className="leading-snug">
                Ketuk menu titik tiga{' '}
                <MoreVertical className="inline w-4 h-4 text-blue-500 mx-0.5 -mt-0.5" /> di pojok kanan atas Chrome / Edge.
              </div>
            </li>
            <li className="flex items-start gap-3 p-3 rounded-xl bg-slate-500/5 border theme-border">
              <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                2
              </span>
              <div className="leading-snug">
                Pilih <strong>Instal aplikasi</strong> atau <strong>Tambahkan ke layar utama</strong>.
              </div>
            </li>
            <li className="flex items-start gap-3 p-3 rounded-xl bg-slate-500/5 border theme-border">
              <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                3
              </span>
              <div className="leading-snug">
                Konfirmasi <strong>Instal</strong> dan aplikasi akan muncul di daftar aplikasi HP Anda.
              </div>
            </li>
          </ol>
        ) : (
          <ol className="space-y-3 text-sm">
            <li className="flex items-start gap-3 p-3 rounded-xl bg-slate-500/5 border theme-border">
              <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                1
              </span>
              <div className="leading-snug">
                Buka halaman ini di <strong>Google Chrome</strong> atau <strong>Microsoft Edge</strong>.
              </div>
            </li>
            <li className="flex items-start gap-3 p-3 rounded-xl bg-slate-500/5 border theme-border">
              <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                2
              </span>
              <div className="leading-snug">
                Klik ikon <strong>Install</strong>{' '}
                <Download className="inline w-4 h-4 text-blue-500 mx-0.5 -mt-0.5" /> di sisi kanan bilah alamat browser.
              </div>
            </li>
            <li className="flex items-start gap-3 p-3 rounded-xl bg-slate-500/5 border theme-border">
              <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                3
              </span>
              <div className="leading-snug">
                Klik <strong>Install</strong> agar aplikasi terbuka cepat seperti aplikasi desktop mandiri.
              </div>
            </li>
          </ol>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm cursor-pointer transition-colors"
        >
          Mengerti
        </button>
      </div>
    </div>
  );
};

interface PWAInstallButtonProps {
  appName: string;
  logoUrl?: string;
  compact?: boolean;
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  appName,
  logoUrl,
  compact = false,
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setGuideOpen(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center justify-center gap-1.5 rounded-xl font-bold text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
          compact
            ? 'h-9 px-2.5 sm:px-3 bg-blue-600 hover:bg-blue-700 text-white shadow-sm'
            : 'w-full py-2.5 px-3.5 bg-blue-600 hover:bg-blue-700 text-white shadow-sm'
        } ${className}`}
        title="Install Aplikasi ke Perangkat"
        aria-label="Install Aplikasi"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className={compact ? 'hidden sm:inline' : ''}>Install App</span>
      </button>

      <InstallGuideModal
        open={guideOpen}
        isIOS={isIOS}
        isAndroid={isAndroid}
        appName={appName}
        logoUrl={logoUrl}
        onClose={() => setGuideOpen(false)}
      />
    </>
  );
};

export const PWAInstallPopup: React.FC<{ appName: string; logoUrl?: string }> = ({
  appName,
  logoUrl,
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, isDismissed, install, dismissPopup } =
    usePWAInstall();
  const [visible, setVisible] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    if (isInstalled || isDismissed) {
      setVisible(false);
      return;
    }
    // Show gently after initial paint so user isn't interrupted mid-login
    const delay = isInstallable ? 1200 : 2500;
    const timer = window.setTimeout(() => setVisible(true), delay);
    return () => window.clearTimeout(timer);
  }, [isInstalled, isDismissed, isInstallable]);

  if (isInstalled) return null;

  const handleInstallNow = async () => {
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'accepted') {
        setVisible(false);
        return;
      }
      return;
    }
    setGuideOpen(true);
    setVisible(false);
  };

  return (
    <>
      {visible && !guideOpen && (
        <div
          role="dialog"
          aria-label={`Install ${appName}`}
          className="fixed z-40 top-[4.5rem] left-3 right-3 lg:top-auto lg:bottom-6 lg:left-6 lg:right-auto lg:w-[340px] max-w-md mx-auto lg:mx-0 rounded-2xl theme-card border theme-border p-4 shadow-2xl"
        >
          <div className="flex items-start gap-3">
            <BrandLogo
              logoUrl={logoUrl}
              alt={appName}
              className="w-11 h-11 rounded-xl"
              imgClassName="p-0.5 object-contain bg-white border theme-border"
              fallback={
                <img
                  src="/pwa-192x192.png"
                  alt={appName}
                  className="w-11 h-11 rounded-xl border theme-border shrink-0"
                />
              }
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h4 className="font-bold text-sm truncate">Install {appName}</h4>
                  <p className="text-[11px] theme-text-muted leading-snug mt-0.5">
                    {isInstallable
                      ? 'Pasang langsung di layar utama untuk akses cepat & mode offline.'
                      : isIOS
                      ? 'Tambahkan ke Layar Utama iPhone / iPad agar terbuka layar penuh.'
                      : 'Pasang aplikasi ke perangkat untuk akses cepat tanpa bilah browser.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setVisible(false);
                    dismissPopup();
                  }}
                  aria-label="Tutup pop up install"
                  className="p-1 rounded-lg theme-text-muted hover:bg-slate-500/10 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex items-center gap-2 mt-3">
                <button
                  type="button"
                  onClick={handleInstallNow}
                  className="flex-1 h-9 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                >
                  {isInstallable ? (
                    <Download className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Smartphone className="w-3.5 h-3.5 shrink-0" />
                  )}
                  Install Sekarang
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVisible(false);
                    dismissPopup();
                  }}
                  className="h-9 px-3 rounded-xl border theme-border text-xs font-semibold theme-text-muted hover:bg-slate-500/10 cursor-pointer whitespace-nowrap shrink-0"
                >
                  Nanti
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <InstallGuideModal
        open={guideOpen}
        isIOS={isIOS}
        isAndroid={isAndroid}
        appName={appName}
        logoUrl={logoUrl}
        onClose={() => setGuideOpen(false)}
      />
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-2 rounded-full bg-amber-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-lg whitespace-nowrap">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      Mode Offline — menampilkan data tersimpan
    </div>
  );
};
