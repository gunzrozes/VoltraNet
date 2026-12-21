import React, { useEffect, useRef, useState } from 'react';
import html2canvas from 'html2canvas';
import QRious from 'qrious';
import {
  CheckCircle2,
  Crown,
  Download,
  Gauge,
  MessageCircle,
  QrCode,
  Rocket,
  ShieldCheck,
  Sparkles,
  Wifi,
} from 'lucide-react';
import { AppConfig } from '../types/billing';
import { formatPhoneID, formatRupiah } from '../lib/utils';

type BrochureTheme = 'enterprise' | 'glass' | 'neon' | 'sunset' | 'eco' | 'gold';
type BrochureIcon = 'rocket' | 'wifi' | 'tachometer' | 'shield' | 'crown';
type BrochureFormat = 'poster' | 'story';

interface BrosurTabProps {
  config: AppConfig;
  notify: (type: 'success' | 'error' | 'info' | 'warning', text: string) => void;
}

const TEMPLATE_META: Array<{
  id: BrochureTheme;
  name: string;
  subtitle: string;
  swatchBg: string;
  accentHex: string;
}> = [
  {
    id: 'enterprise',
    name: 'Corporate Slate',
    subtitle: 'Arsitektur Navy & Cyan',
    swatchBg: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)',
    accentHex: '#38bdf8',
  },
  {
    id: 'glass',
    name: 'Frosted Noir',
    subtitle: 'Obsidian & Platinum',
    swatchBg: 'linear-gradient(135deg, #09090b 0%, #312e81 100%)',
    accentHex: '#c084fc',
  },
  {
    id: 'neon',
    name: 'Metro Tech',
    subtitle: 'Sirkuit Magenta & Cyan',
    swatchBg: 'linear-gradient(135deg, #050508 0%, #831843 100%)',
    accentHex: '#22d3ee',
  },
  {
    id: 'sunset',
    name: 'Aurora Sunset',
    subtitle: 'Gradien Plum & Amber',
    swatchBg: 'linear-gradient(135deg, #311042 0%, #9d174d 100%)',
    accentHex: '#fbbf24',
  },
  {
    id: 'eco',
    name: 'Fiber Emerald',
    subtitle: 'Gelombang Optik Hijau',
    swatchBg: 'linear-gradient(135deg, #022c22 0%, #065f46 100%)',
    accentHex: '#34d399',
  },
  {
    id: 'gold',
    name: 'Atelier Gold',
    subtitle: 'Edisi VIP Emas Metalik',
    swatchBg: 'linear-gradient(135deg, #0b0f19 0%, #78350f 100%)',
    accentHex: '#fbbf24',
  },
];

export const BrosurTab: React.FC<BrosurTabProps> = ({ config, notify }) => {
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [theme, setTheme] = useState<BrochureTheme>('enterprise');
  const [format, setFormat] = useState<BrochureFormat>('poster');
  const [iconType, setIconType] = useState<BrochureIcon>('rocket');
  const [badgeText, setBadgeText] = useState('PENAWARAN FIBER OPTIK');
  const [title, setTitle] = useState('INTERNET RUMAH SUPER CEPAT');
  const [speed, setSpeed] = useState('50 Mbps');
  const [price, setPrice] = useState('Rp 250.000');
  const [promoRibbon, setPromoRibbon] = useState('Gratis Biaya Instalasi & Modem Wi-Fi');
  const [featuresRaw, setFeaturesRaw] = useState(
    'Unlimited Kuota Tanpa Batas, Koneksi Stabil 24 Jam, Dukungan Teknisi Lokal Cepat, Latensi Rendah Gaming & Streaming'
  );
  const [contact, setContact] = useState(
    config.payment.walletNum ? `WhatsApp: ${config.payment.walletNum}` : 'WhatsApp: 0812-3456-7890'
  );
  const [showQr, setShowQr] = useState(true);
  const [downloading, setDownloading] = useState(false);

  const features = featuresRaw
    .split(',')
    .map((f) => f.trim())
    .filter(Boolean);

  // Sync embedded QR code on brochure
  useEffect(() => {
    if (!showQr || !qrCanvasRef.current) return;
    const phoneDigits = formatPhoneID(contact);
    const qrValue = phoneDigits
      ? `https://api.whatsapp.com/send?phone=${phoneDigits}&text=${encodeURIComponent(
          `Halo ${config.appName}, saya tertarik pasang paket ${speed} (${price}/bulan).`
        )}`
      : `${window.location.origin}?portal=client`;

    new QRious({
      element: qrCanvasRef.current,
      value: qrValue,
      size: 132,
      level: 'M',
      background: '#ffffff',
      foreground: '#0f172a',
    });
  }, [showQr, contact, speed, price, config.appName]);

  const applyPackagePreset = (pkgName: string) => {
    const found = config.packages.find((p) => p.name === pkgName);
    if (!found) return;
    setTitle(found.name.toUpperCase());
    setSpeed(found.maxDownload ? `${found.maxDownload.replace(/M$/i, '')} Mbps` : '20 Mbps');
    setPrice(formatRupiah(found.price));
    setPromoRibbon(`Tanpa Batas Kuota · Upload ${found.maxUpload || '10M'}`);
    notify('info', `Konten brosur diisi dari paket ${found.name}.`);
  };

  const renderIcon = (className: string) => {
    switch (iconType) {
      case 'wifi':
        return <Wifi className={className} />;
      case 'tachometer':
        return <Gauge className={className} />;
      case 'shield':
        return <ShieldCheck className={className} />;
      case 'crown':
        return <Crown className={className} />;
      default:
        return <Rocket className={className} />;
    }
  };

  const handleDownload = async () => {
    if (!canvasRef.current) return;
    setDownloading(true);
    notify('info', 'Merender poster HD...');
    try {
      const rendered = await html2canvas(canvasRef.current, {
        scale: 3,
        useCORS: true,
        allowTaint: true,
        logging: false,
        backgroundColor: null,
      });
      const link = document.createElement('a');
      link.download = `Brosur_${config.appName.replace(/\s+/g, '_')}_${theme}_${Date.now()}.png`;
      link.href = rendered.toDataURL('image/png');
      link.click();
      notify('success', 'Poster brosur HD (.PNG) berhasil diunduh!');
    } catch {
      notify('error', 'Gagal memproses gambar brosur.');
    } finally {
      setDownloading(false);
    }
  };

  // Pure hex/gradient surface styles inside captured canvas for 100% html2canvas fidelity
  const themeStyles: Record<
    BrochureTheme,
    {
      containerBg: string;
      borderHex: string;
      cardBg: string;
      cardBorder: string;
      accentText: string;
      speedText: string;
      priceText: string;
      ctaBg: string;
      ctaText: string;
      badgeBg: string;
      badgeText: string;
    }
  > = {
    enterprise: {
      containerBg: 'linear-gradient(155deg, #0b1120 0%, #0f172a 55%, #172554 100%)',
      borderHex: '#3b82f6',
      cardBg: 'rgba(15, 23, 42, 0.88)',
      cardBorder: 'rgba(56, 189, 248, 0.35)',
      accentText: '#38bdf8',
      speedText: '#ffffff',
      priceText: '#34d399',
      ctaBg: 'linear-gradient(90deg, #2563eb 0%, #0284c7 100%)',
      ctaText: '#ffffff',
      badgeBg: 'rgba(56, 189, 248, 0.16)',
      badgeText: '#bae6fd',
    },
    glass: {
      containerBg: 'linear-gradient(155deg, #09090b 0%, #18181b 52%, #1e1b4b 100%)',
      borderHex: '#a855f7',
      cardBg: 'rgba(24, 24, 27, 0.86)',
      cardBorder: 'rgba(255, 255, 255, 0.18)',
      accentText: '#e9d5ff',
      speedText: '#ffffff',
      priceText: '#f0abfc',
      ctaBg: '#ffffff',
      ctaText: '#0f172a',
      badgeBg: 'rgba(255, 255, 255, 0.12)',
      badgeText: '#f5d0fe',
    },
    neon: {
      containerBg: 'linear-gradient(160deg, #050508 0%, #09090b 60%, #1f091d 100%)',
      borderHex: '#ec4899',
      cardBg: 'rgba(9, 9, 11, 0.92)',
      cardBorder: '#22d3ee',
      accentText: '#22d3ee',
      speedText: '#67e8f9',
      priceText: '#f472b6',
      ctaBg: 'linear-gradient(90deg, #db2777 0%, #0891b2 100%)',
      ctaText: '#ffffff',
      badgeBg: 'rgba(236, 72, 153, 0.18)',
      badgeText: '#f9a8d4',
    },
    sunset: {
      containerBg: 'linear-gradient(150deg, #1e1b4b 0%, #4c0519 52%, #831843 100%)',
      borderHex: '#fb7185',
      cardBg: 'rgba(15, 23, 42, 0.8)',
      cardBorder: 'rgba(251, 191, 36, 0.35)',
      accentText: '#fcd34d',
      speedText: '#fde68a',
      priceText: '#fda4af',
      ctaBg: 'linear-gradient(90deg, #fbbf24 0%, #f43f5e 100%)',
      ctaText: '#0f172a',
      badgeBg: 'rgba(251, 191, 36, 0.2)',
      badgeText: '#fde68a',
    },
    eco: {
      containerBg: 'linear-gradient(155deg, #022c22 0%, #064e3b 50%, #0f172a 100%)',
      borderHex: '#10b981',
      cardBg: 'rgba(2, 44, 34, 0.85)',
      cardBorder: 'rgba(52, 211, 153, 0.35)',
      accentText: '#34d399',
      speedText: '#ffffff',
      priceText: '#6ee7b7',
      ctaBg: 'linear-gradient(90deg, #10b981 0%, #0d9488 100%)',
      ctaText: '#ffffff',
      badgeBg: 'rgba(16, 185, 129, 0.18)',
      badgeText: '#a7f3d0',
    },
    gold: {
      containerBg: 'linear-gradient(155deg, #090d16 0%, #111827 55%, #271a06 100%)',
      borderHex: '#d97706',
      cardBg: 'rgba(17, 24, 39, 0.9)',
      cardBorder: 'rgba(245, 158, 11, 0.45)',
      accentText: '#fbbf24',
      speedText: '#fef3c7',
      priceText: '#f59e0b',
      ctaBg: 'linear-gradient(90deg, #d97706 0%, #fbbf24 50%, #b45309 100%)',
      ctaText: '#0f172a',
      badgeBg: 'rgba(245, 158, 11, 0.18)',
      badgeText: '#fde68a',
    },
  };

  const s = themeStyles[theme];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-black tracking-tight">
            Brosur Studio Pro
          </h2>
          <p className="text-sm theme-text-muted mt-1 font-medium">
            Rancang poster promosi ISP beresolusi tinggi dengan QR pendaftaran instan dan ekspor PNG presisi.
          </p>
        </div>

        {/* Aspect Ratio Segmented Switcher */}
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 border theme-border self-start">
          <button
            type="button"
            onClick={() => setFormat('poster')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              format === 'poster'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'theme-text-muted'
            }`}
          >
            Poster 4:5 (Feed)
          </button>
          <button
            type="button"
            onClick={() => setFormat('story')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              format === 'story'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'theme-text-muted'
            }`}
          >
            Story 9:16 (Status WA)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
        {/* Left Workbench Controls */}
        <div className="lg:col-span-5 theme-card border theme-border p-6 rounded-[1.5rem] space-y-5">
          {/* Quick Package Autofill */}
          {config.packages.length > 0 && (
            <div className="space-y-2">
              <span className="block text-[11px] font-bold uppercase tracking-wider theme-text-muted">
                Isi Cepat dari Paket Layanan
              </span>
              <div className="flex flex-wrap gap-1.5">
                {config.packages.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => applyPackagePreset(p.name)}
                    className="px-3 py-1.5 rounded-xl border theme-border text-xs font-bold hover:border-[var(--primary)] hover:text-[var(--primary)] transition-colors cursor-pointer"
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Visual Template Swatches */}
          <div className="space-y-2">
            <span className="block text-[11px] font-bold uppercase tracking-wider theme-text-muted">
              Pilih Gaya Visual Studio
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {TEMPLATE_META.map((tpl) => {
                const active = theme === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setTheme(tpl.id)}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      active
                        ? 'border-[var(--primary)] ring-2 ring-blue-500/30 bg-blue-500/5'
                        : 'theme-border hover:border-slate-400'
                    }`}
                  >
                    <div
                      className="w-full h-5 rounded-md mb-2 border border-white/10 flex items-center justify-end px-1.5"
                      style={{ background: tpl.swatchBg }}
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: tpl.accentHex }}
                      />
                    </div>
                    <div className="text-xs font-black truncate">{tpl.name}</div>
                    <div className="text-[10px] theme-text-muted truncate">{tpl.subtitle}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider mb-1 theme-text-muted">
                Ikon Hero
              </label>
              <select
                value={iconType}
                onChange={(e) => setIconType(e.target.value as BrochureIcon)}
                className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-xs font-bold cursor-pointer"
              >
                <option value="rocket">Roket (Kecepatan)</option>
                <option value="wifi">Sinyal Wi-Fi</option>
                <option value="tachometer">Speedometer</option>
                <option value="shield">Perisai (Koneksi Stabil)</option>
                <option value="crown">Mahkota VIP</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider mb-1 theme-text-muted">
                Label Kicker Atas
              </label>
              <input
                type="text"
                value={badgeText}
                onChange={(e) => setBadgeText(e.target.value)}
                className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-xs font-bold"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider mb-1 theme-text-muted">
              Judul Utama Poster
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm font-black"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider mb-1 theme-text-muted">
                Kecepatan
              </label>
              <input
                type="text"
                value={speed}
                onChange={(e) => setSpeed(e.target.value)}
                className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm font-black text-blue-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider mb-1 theme-text-muted">
                Harga / Bulan
              </label>
              <input
                type="text"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-sm font-black text-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider mb-1 theme-text-muted">
              Sorotan Promo Tambahan
            </label>
            <input
              type="text"
              value={promoRibbon}
              onChange={(e) => setPromoRibbon(e.target.value)}
              className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-xs font-bold"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider mb-1 theme-text-muted">
              Keunggulan Layanan (Pisahkan Koma)
            </label>
            <textarea
              rows={2}
              value={featuresRaw}
              onChange={(e) => setFeaturesRaw(e.target.value)}
              className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-xs font-medium"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider mb-1 theme-text-muted">
                Kontak Pemasangan
              </label>
              <input
                type="text"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                className="w-full p-2.5 border theme-border rounded-xl bg-slate-100 dark:bg-slate-900 text-xs font-bold"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-bold pt-4 cursor-pointer">
              <input
                type="checkbox"
                checked={showQr}
                onChange={(e) => setShowQr(e.target.checked)}
                className="w-4 h-4 accent-blue-600 cursor-pointer"
              />
              <QrCode className="w-4 h-4 text-blue-500" /> Sertakan QR Daftar WA
            </label>
          </div>

          <button
            type="button"
            disabled={downloading}
            onClick={handleDownload}
            className="w-full py-3.5 rounded-xl text-white font-extrabold bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:opacity-95 transition-opacity shadow-lg shadow-indigo-600/25 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 text-sm"
          >
            <Download className="w-4 h-4" />
            {downloading ? 'Merender Gambar 3x HD...' : 'Unduh Brosur Studio HD (.PNG)'}
          </button>
        </div>

        {/* Right Live Studio Stage */}
        <div className="lg:col-span-7 flex justify-center items-center p-4 sm:p-8 rounded-[2rem] border theme-border bg-slate-950/90 relative overflow-x-auto min-h-[640px]">
          <div
            ref={canvasRef}
            style={{
              background: s.containerBg,
              borderColor: s.borderHex,
            }}
            className={`w-[375px] sm:w-[410px] ${
              format === 'story' ? 'min-h-[670px]' : 'min-h-[560px]'
            } rounded-[2rem] p-7 flex flex-col justify-between shadow-2xl relative overflow-hidden border-2 shrink-0 text-white`}
          >
            {/* Precision Vector Background Artwork */}
            <svg
              aria-hidden="true"
              className="absolute inset-0 w-full h-full pointer-events-none opacity-25"
              viewBox="0 0 400 600"
              fill="none"
            >
              <circle cx="350" cy="40" r="140" stroke={s.accentText} strokeWidth="0.75" strokeDasharray="4 6" />
              <circle cx="350" cy="40" r="95" stroke={s.accentText} strokeWidth="0.75" />
              <path
                d="M-20 440 C 80 390, 220 500, 420 420"
                stroke={s.accentText}
                strokeWidth="1.2"
              />
              <path
                d="M-20 465 C 110 415, 250 525, 420 450"
                stroke={s.accentText}
                strokeWidth="0.7"
                strokeOpacity="0.6"
              />
            </svg>

            {/* Brand Header */}
            <div className="relative z-10 flex items-center justify-between gap-3 pb-4 border-b border-white/15">
              <div className="flex items-center gap-2.5 min-w-0">
                {config.logoUrl ? (
                  <img
                    src={config.logoUrl}
                    crossOrigin="anonymous"
                    referrerPolicy="no-referrer"
                    alt={config.appName}
                    className="w-9 h-9 rounded-xl object-cover border border-white/25"
                  />
                ) : (
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center font-black text-xs text-white border border-white/25"
                    style={{ background: s.cardBg }}
                  >
                    {config.appName.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <span className="font-black text-xs uppercase tracking-wider truncate">
                  {config.appName}
                </span>
              </div>
              <span
                className="px-2.5 py-1 rounded-lg text-[9px] font-extrabold uppercase tracking-wider whitespace-nowrap"
                style={{ backgroundColor: s.badgeBg, color: s.badgeText }}
              >
                {badgeText}
              </span>
            </div>

            {/* Editorial Hero Block */}
            <div className="relative z-10 text-center my-4 space-y-2.5">
              <div className="flex justify-center">
                <div
                  className="w-14 h-14 rounded-2xl flex items-center justify-center border shadow-lg"
                  style={{
                    backgroundColor: s.cardBg,
                    borderColor: s.cardBorder,
                    color: s.accentText,
                  }}
                >
                  {renderIcon('w-7 h-7')}
                </div>
              </div>
              <h3 className="text-2xl font-black leading-tight tracking-tight uppercase px-2">
                {title}
              </h3>
              {promoRibbon.trim() && (
                <p className="text-[11px] font-bold tracking-wide" style={{ color: s.accentText }}>
                  {promoRibbon}
                </p>
              )}
            </div>

            {/* Architectural Speed & Price Focal Anchor */}
            <div
              className="relative z-10 rounded-3xl p-5 text-center border shadow-xl"
              style={{
                backgroundColor: s.cardBg,
                borderColor: s.cardBorder,
              }}
            >
              <p
                className="text-[10px] font-bold uppercase tracking-widest mb-1"
                style={{ color: s.accentText }}
              >
                Kecepatan Simetris Fiber
              </p>
              <div
                className="text-4xl font-black tracking-tight tabular-nums"
                style={{ color: s.speedText }}
              >
                {speed}
              </div>
              <div className="my-2.5 border-t border-white/10 w-3/4 mx-auto" />
              <div
                className="text-2xl font-black tabular-nums"
                style={{ color: s.priceText }}
              >
                {price}{' '}
                <span className="text-xs text-slate-300 font-medium">/bulan</span>
              </div>
            </div>

            {/* Features Stack */}
            <ul
              className="relative z-10 space-y-2 my-4 p-4 rounded-2xl border"
              style={{
                backgroundColor: 'rgba(15, 23, 42, 0.55)',
                borderColor: 'rgba(255, 255, 255, 0.1)',
              }}
            >
              {features.map((f, idx) => (
                <li key={idx} className="flex items-start gap-2.5 text-xs font-semibold text-slate-100">
                  <CheckCircle2
                    className="w-4 h-4 shrink-0 mt-0.5"
                    style={{ color: s.accentText }}
                  />
                  <span>{f}</span>
                </li>
              ))}
            </ul>

            {/* Footer CTA + Optional Embedded QR */}
            <div className="relative z-10 flex items-center gap-3">
              <div
                className="flex-1 rounded-2xl py-3.5 px-4 font-black text-xs flex items-center justify-center gap-2 shadow-lg"
                style={{
                  background: s.ctaBg,
                  color: s.ctaText,
                }}
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span className="truncate">{contact}</span>
              </div>

              {showQr && (
                <div className="p-1.5 rounded-xl bg-white shrink-0 shadow-lg flex flex-col items-center">
                  <canvas ref={qrCanvasRef} className="w-12 h-12" />
                  <span className="text-[7px] font-black text-slate-900 uppercase mt-0.5 tracking-tighter">
                    Scan Daftar
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
