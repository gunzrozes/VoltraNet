import React, { useEffect, useRef, useState } from 'react';
import { motion, useMotionTemplate, useMotionValue, useSpring } from 'motion/react';
import html2canvas from 'html2canvas';
import QRious from 'qrious';
import {
  Box,
  CheckCircle2,
  Crown,
  Download,
  Gauge,
  Layers,
  Loader2,
  MessageCircle,
  QrCode,
  Rocket,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Wand2,
  Wifi,
} from 'lucide-react';
import { AppConfig } from '../types/billing';
import {
  authorizedFetch,
  formatPhoneID,
  formatRupiah,
  safeParseJsonResponse,
} from '../lib/utils';

type BrochureTheme = 'enterprise' | 'glass' | 'neon' | 'sunset' | 'eco' | 'gold';
type BrochureIcon = 'rocket' | 'wifi' | 'tachometer' | 'shield' | 'crown';
type BrochureFormat = 'poster' | 'story';

interface BrosurTabProps {
  config: AppConfig;
  sessionToken: string | null;
  notify: (type: 'success' | 'error' | 'info' | 'warning', text: string) => void;
}

const CAMPAIGN_GOALS = [
  'Promo Pasang Baru',
  'Internet Rumah & Keluarga',
  'Gaming Low Latency',
  'Bisnis & UMKM 24 Jam',
  'Edisi VIP Fiber Premium',
];

const TEMPLATE_META: Array<{
  id: BrochureTheme;
  name: string;
  subtitle: string;
  swatchBg: string;
  accentHex: string;
}> = [
  {
    id: 'enterprise',
    name: 'Sapphire 3D',
    subtitle: 'Arsitektur Navy & Cyan',
    swatchBg: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)',
    accentHex: '#38bdf8',
  },
  {
    id: 'glass',
    name: 'Obsidian Glass',
    subtitle: 'Platinum & Violet',
    swatchBg: 'linear-gradient(135deg, #09090b 0%, #312e81 100%)',
    accentHex: '#c084fc',
  },
  {
    id: 'neon',
    name: 'Cyber Optic',
    subtitle: 'Magenta & Cyan Neon',
    swatchBg: 'linear-gradient(135deg, #050508 0%, #831843 100%)',
    accentHex: '#22d3ee',
  },
  {
    id: 'sunset',
    name: 'Aurora Prism',
    subtitle: 'Plum, Rose & Amber',
    swatchBg: 'linear-gradient(135deg, #311042 0%, #9d174d 100%)',
    accentHex: '#fbbf24',
  },
  {
    id: 'eco',
    name: 'Emerald Fiber',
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

export const BrosurTab: React.FC<BrosurTabProps> = ({ config, sessionToken, notify }) => {
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const [theme, setTheme] = useState<BrochureTheme>('enterprise');
  const [format, setFormat] = useState<BrochureFormat>('poster');
  const [view3D, setView3D] = useState(true);
  const [iconType, setIconType] = useState<BrochureIcon>('rocket');
  const [badgeText, setBadgeText] = useState('PENAWARAN FIBER OPTIK');
  const [title, setTitle] = useState('INTERNET RUMAH SUPER CEPAT');
  const [speed, setSpeed] = useState('50 Mbps');
  const [price, setPrice] = useState('Rp 250.000');
  const [promoRibbon, setPromoRibbon] = useState('Gratis Biaya Instalasi & Modem Wi-Fi');
  const [featuresRaw, setFeaturesRaw] = useState(
    'Unlimited Kuota Tanpa Batas, Koneksi Stabil 24 Jam, Dukungan Teknisi Lokal Cepat, Latensi Rendah Gaming & Streaming'
  );
  const [ctaText, setCtaText] = useState('Pasang Sekarang via WA');
  const [contact, setContact] = useState(
    config.payment.walletNum ? `WhatsApp: ${config.payment.walletNum}` : 'WhatsApp: 0812-3456-7890'
  );
  const [showQr, setShowQr] = useState(true);
  const [downloading, setDownloading] = useState(false);

  // AI Brochure Generator State
  const [selectedPkgName, setSelectedPkgName] = useState(config.packages[0]?.name || '');
  const [campaignGoal, setCampaignGoal] = useState(CAMPAIGN_GOALS[0]);
  const [customNote, setCustomNote] = useState('');
  const [generatingAi, setGeneratingAi] = useState(false);
  const [aiHighlightPulse, setAiHighlightPulse] = useState(0);

  // Interactive 3D tilt spring values
  const rawRotateX = useMotionValue(0);
  const rawRotateY = useMotionValue(0);
  const rawGlareX = useMotionValue(50);
  const rawGlareY = useMotionValue(35);

  const rotateX = useSpring(rawRotateX, { stiffness: 180, damping: 20, mass: 0.6 });
  const rotateY = useSpring(rawRotateY, { stiffness: 180, damping: 20, mass: 0.6 });
  const glareX = useSpring(rawGlareX, { stiffness: 150, damping: 24 });
  const glareY = useSpring(rawGlareY, { stiffness: 150, damping: 24 });

  const glareBackground = useMotionTemplate`radial-gradient(circle at ${glareX}% ${glareY}%, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.06) 28%, transparent 62%)`;

  const handleStageMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!view3D || downloading || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const px = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const py = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    rawRotateY.set((px - 0.5) * 20);
    rawRotateX.set((0.5 - py) * 16);
    rawGlareX.set(px * 100);
    rawGlareY.set(py * 100);
  };

  const resetTilt = () => {
    rawRotateX.set(0);
    rawRotateY.set(0);
    rawGlareX.set(50);
    rawGlareY.set(35);
  };

  useEffect(() => {
    if (!view3D) resetTilt();
  }, [view3D]);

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
    setSelectedPkgName(found.name);
    setTitle(found.name.toUpperCase());
    setSpeed(found.maxDownload ? `${found.maxDownload.replace(/M$/i, '')} Mbps` : '20 Mbps');
    setPrice(formatRupiah(found.price));
    setPromoRibbon(`Tanpa Batas Kuota · Upload ${found.maxUpload || '10M'}`);
    notify('info', `Konten brosur diisi dari paket ${found.name}.`);
  };

  const handleGenerateWithAI = async () => {
    setGeneratingAi(true);
    const pkg = config.packages.find((p) => p.name === selectedPkgName);
    try {
      const resp = await authorizedFetch('/api/ai/brochure', sessionToken, {
        method: 'POST',
        body: JSON.stringify({
          appName: config.appName,
          packageName: pkg?.name || title,
          speed: pkg?.maxDownload ? `${pkg.maxDownload.replace(/M$/i, '')} Mbps` : speed,
          upload: pkg?.maxUpload || 'Simetris',
          price: pkg ? formatRupiah(pkg.price) : price,
          campaignGoal,
          customNote,
          contact,
        }),
      });
      const json = await safeParseJsonResponse<{
        success?: boolean;
        error?: string;
        brochure?: {
          badge: string;
          title: string;
          speed: string;
          price: string;
          promoRibbon: string;
          features: string[];
          theme: BrochureTheme;
          iconType: BrochureIcon;
          ctaText: string;
        };
      }>(resp, 'Gagal memproses respons AI Brosur.');

      if (!resp.ok || !json.success || !json.brochure) {
        throw new Error(json.error || 'Gagal membuat konsep brosur dengan AI.');
      }

      const b = json.brochure;
      setBadgeText(b.badge);
      setTitle(b.title);
      setSpeed(b.speed);
      setPrice(b.price);
      setPromoRibbon(b.promoRibbon);
      setFeaturesRaw(b.features.join(', '));
      setTheme(b.theme);
      setIconType(b.iconType);
      setCtaText(b.ctaText);
      setView3D(true);
      setAiHighlightPulse((n) => n + 1);
      // Gentle playful 3D showcase nudge
      rawRotateY.set(10);
      rawRotateX.set(-6);
      window.setTimeout(() => resetTilt(), 700);
      notify('success', 'Brosur 3D premium berhasil dirancang oleh AI!');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal membuat brosur AI.');
    } finally {
      setGeneratingAi(false);
    }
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
    const was3D = view3D;
    setView3D(false);
    rawRotateX.set(0);
    rawRotateY.set(0);
    notify('info', 'Merender poster 3D HD datar siap cetak...');
    try {
      // Wait 1 frame so tilt transform settles cleanly to flat plane before capture
      await new Promise((r) => window.requestAnimationFrame(() => window.setTimeout(r, 80)));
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
      setView3D(was3D);
      setDownloading(false);
    }
  };

  const themeStyles: Record<
    BrochureTheme,
    {
      containerBg: string;
      borderHex: string;
      glowColor: string;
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
      containerBg: 'linear-gradient(145deg, #070d1c 0%, #0f172a 48%, #1e3a8a 100%)',
      borderHex: '#38bdf8',
      glowColor: 'rgba(56, 189, 248, 0.35)',
      cardBg: 'rgba(15, 23, 42, 0.88)',
      cardBorder: 'rgba(56, 189, 248, 0.42)',
      accentText: '#38bdf8',
      speedText: '#ffffff',
      priceText: '#34d399',
      ctaBg: 'linear-gradient(90deg, #2563eb 0%, #06b6d4 100%)',
      ctaText: '#ffffff',
      badgeBg: 'rgba(56, 189, 248, 0.18)',
      badgeText: '#bae6fd',
    },
    glass: {
      containerBg: 'linear-gradient(145deg, #09090b 0%, #18181b 45%, #312e81 100%)',
      borderHex: '#c084fc',
      glowColor: 'rgba(192, 132, 252, 0.35)',
      cardBg: 'rgba(24, 24, 27, 0.86)',
      cardBorder: 'rgba(233, 213, 255, 0.28)',
      accentText: '#e9d5ff',
      speedText: '#ffffff',
      priceText: '#f0abfc',
      ctaBg: 'linear-gradient(90deg, #f8fafc 0%, #e9d5ff 100%)',
      ctaText: '#0f172a',
      badgeBg: 'rgba(255, 255, 255, 0.14)',
      badgeText: '#f5d0fe',
    },
    neon: {
      containerBg: 'linear-gradient(155deg, #050508 0%, #0c0a18 55%, #4a044e 100%)',
      borderHex: '#ec4899',
      glowColor: 'rgba(236, 72, 153, 0.38)',
      cardBg: 'rgba(9, 9, 14, 0.92)',
      cardBorder: '#22d3ee',
      accentText: '#22d3ee',
      speedText: '#67e8f9',
      priceText: '#f472b6',
      ctaBg: 'linear-gradient(90deg, #db2777 0%, #0891b2 100%)',
      ctaText: '#ffffff',
      badgeBg: 'rgba(236, 72, 153, 0.2)',
      badgeText: '#f9a8d4',
    },
    sunset: {
      containerBg: 'linear-gradient(145deg, #1e1b4b 0%, #4c0519 48%, #9d174d 100%)',
      borderHex: '#fbbf24',
      glowColor: 'rgba(251, 146, 60, 0.36)',
      cardBg: 'rgba(15, 23, 42, 0.82)',
      cardBorder: 'rgba(251, 191, 36, 0.42)',
      accentText: '#fcd34d',
      speedText: '#fde68a',
      priceText: '#fda4af',
      ctaBg: 'linear-gradient(90deg, #fbbf24 0%, #f43f5e 100%)',
      ctaText: '#0f172a',
      badgeBg: 'rgba(251, 191, 36, 0.22)',
      badgeText: '#fde68a',
    },
    eco: {
      containerBg: 'linear-gradient(145deg, #022c22 0%, #064e3b 48%, #0f172a 100%)',
      borderHex: '#34d399',
      glowColor: 'rgba(16, 185, 129, 0.34)',
      cardBg: 'rgba(2, 44, 34, 0.86)',
      cardBorder: 'rgba(52, 211, 153, 0.42)',
      accentText: '#34d399',
      speedText: '#ffffff',
      priceText: '#6ee7b7',
      ctaBg: 'linear-gradient(90deg, #10b981 0%, #0d9488 100%)',
      ctaText: '#ffffff',
      badgeBg: 'rgba(16, 185, 129, 0.2)',
      badgeText: '#a7f3d0',
    },
    gold: {
      containerBg: 'linear-gradient(145deg, #090d16 0%, #17171f 48%, #451a03 100%)',
      borderHex: '#fbbf24',
      glowColor: 'rgba(245, 158, 11, 0.4)',
      cardBg: 'rgba(17, 24, 39, 0.92)',
      cardBorder: 'rgba(251, 191, 36, 0.5)',
      accentText: '#fbbf24',
      speedText: '#fef3c7',
      priceText: '#fbbf24',
      ctaBg: 'linear-gradient(90deg, #d97706 0%, #fde047 52%, #b45309 100%)',
      ctaText: '#0f172a',
      badgeBg: 'rgba(245, 158, 11, 0.22)',
      badgeText: '#fef08a',
    },
  };

  const s = themeStyles[theme];
  const depthStyle = (zPx: number): React.CSSProperties =>
    view3D ? { transform: `translateZ(${zPx}px)` } : {};

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-black tracking-tight flex items-center gap-2.5">
            <span>Brosur Studio 3D AI</span>
            <Sparkles className="w-6 h-6 text-amber-400 shrink-0" />
          </h2>
          <p className="text-sm theme-text-muted mt-1 font-medium">
            Rancang poster promosi ISP premium dengan AI, pratinjau 3D interaktif, QR daftar cepat,
            dan ekspor PNG HD siap cetak.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          {/* 3D vs Flat Switcher */}
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 border theme-border">
            <button
              type="button"
              onClick={() => setView3D(true)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                view3D
                  ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'theme-text-muted'
              }`}
            >
              <Box className="w-3.5 h-3.5" /> 3D
            </button>
            <button
              type="button"
              onClick={() => setView3D(false)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                !view3D
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'theme-text-muted'
              }`}
            >
              <Layers className="w-3.5 h-3.5" /> Datar
            </button>
          </div>

          {/* Aspect Ratio Switcher */}
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 border theme-border">
            <button
              type="button"
              onClick={() => setFormat('poster')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                format === 'poster'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'theme-text-muted'
              }`}
            >
              Poster 4:5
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
              Story 9:16
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
        {/* Left Workbench Controls */}
        <div className="lg:col-span-5 theme-card border theme-border p-6 rounded-[1.5rem] space-y-5">
          {/* AI Brochure Designer Box */}
          <div className="p-4 rounded-2xl border border-indigo-500/30 bg-gradient-to-br from-blue-600/10 via-indigo-600/10 to-purple-600/10 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5 text-indigo-600 dark:text-indigo-300">
                <Wand2 className="w-4 h-4" /> Buat Brosur dengan AI
              </h3>
              <span className="text-[10px] font-bold theme-text-muted">Otomatis Isi &amp; Tema</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] font-bold uppercase theme-text-muted mb-1">
                  Basis Paket
                </label>
                <select
                  value={selectedPkgName}
                  onChange={(e) => {
                    setSelectedPkgName(e.target.value);
                    applyPackagePreset(e.target.value);
                  }}
                  className="w-full p-2 border theme-border rounded-xl bg-white/90 dark:bg-slate-900 text-xs font-bold cursor-pointer"
                >
                  <option value="">Paket Kustom Saat Ini</option>
                  {config.packages.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.name} ({formatRupiah(p.price)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase theme-text-muted mb-1">
                  Gaya Kampanye
                </label>
                <select
                  value={campaignGoal}
                  onChange={(e) => setCampaignGoal(e.target.value)}
                  className="w-full p-2 border theme-border rounded-xl bg-white/90 dark:bg-slate-900 text-xs font-bold cursor-pointer"
                >
                  {CAMPAIGN_GOALS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <input
              type="text"
              value={customNote}
              onChange={(e) => setCustomNote(e.target.value)}
              placeholder="Catatan promo opsional (mis. Gratis pasang bulan ini, router dual-band)"
              className="w-full p-2.5 border theme-border rounded-xl bg-white/90 dark:bg-slate-900 text-xs"
            />

            <motion.button
              whileHover={{ scale: 1.015 }}
              whileTap={{ scale: 0.97 }}
              type="button"
              disabled={generatingAi}
              onClick={handleGenerateWithAI}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 via-blue-600 to-cyan-600 text-white font-extrabold text-xs flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/20 cursor-pointer disabled:opacity-60"
            >
              {generatingAi ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Merancang Brosur 3D...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" /> Generate Brosur AI Premium
                </>
              )}
            </motion.button>
          </div>

          {/* Visual Template Swatches */}
          <div className="space-y-2">
            <span className="block text-[11px] font-bold uppercase tracking-wider theme-text-muted">
              Pilih Gaya Material 3D
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {TEMPLATE_META.map((tpl) => {
                const active = theme === tpl.id;
                return (
                  <motion.button
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.97 }}
                    key={tpl.id}
                    type="button"
                    onClick={() => setTheme(tpl.id)}
                    className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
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
                  </motion.button>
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
                <option value="shield">Perisai (Stabil)</option>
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

          <motion.button
            whileHover={{ scale: 1.015 }}
            whileTap={{ scale: 0.97 }}
            type="button"
            disabled={downloading}
            onClick={handleDownload}
            className="w-full py-3.5 rounded-xl text-white font-extrabold bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:opacity-95 transition-opacity shadow-lg shadow-indigo-600/25 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 text-sm"
          >
            <Download className="w-4 h-4" />
            {downloading ? 'Merender Gambar 3x HD...' : 'Unduh Brosur Studio HD (.PNG)'}
          </motion.button>
        </div>

        {/* Right Interactive 3D Stage */}
        <div
          ref={stageRef}
          onPointerMove={handleStageMove}
          onPointerLeave={resetTilt}
          style={{ perspective: '1250px' }}
          className="lg:col-span-7 flex flex-col justify-center items-center p-5 sm:p-10 rounded-[2rem] border theme-border bg-slate-950 relative overflow-hidden min-h-[680px] select-none"
        >
          {/* Ambient radial studio glow */}
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none transition-all duration-700"
            style={{
              background: `radial-gradient(circle at 50% 45%, ${s.glowColor} 0%, transparent 62%)`,
            }}
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none opacity-25"
            style={{
              backgroundImage:
                'radial-gradient(rgba(148,163,184,0.35) 1px, transparent 1px)',
              backgroundSize: '24px 24px',
            }}
          />

          {/* Stage Hint Bar */}
          <div className="relative z-20 w-full flex items-center justify-between gap-2 mb-5 text-[11px] font-bold text-slate-300/90">
            <span>
              {view3D
                ? 'Arahkan kursor / sentuh area panggung untuk memutar efek 3D'
                : 'Mode datar aktif · siap ekspor PNG presisi'}
            </span>
            {view3D && (
              <button
                type="button"
                onClick={resetTilt}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3 h-3" /> Reset Sudut
              </button>
            )}
          </div>

          {/* 3D Tilt Wrapper */}
          <motion.div
            key={aiHighlightPulse}
            initial={aiHighlightPulse > 0 ? { scale: 0.94, opacity: 0.6 } : false}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 220, damping: 20 }}
            style={
              view3D
                ? {
                    rotateX,
                    rotateY,
                    transformStyle: 'preserve-3d',
                  }
                : undefined
            }
            className="relative z-10 shrink-0"
          >
            {/* Floating soft ground shadow when 3D */}
            {view3D && (
              <div
                aria-hidden="true"
                className="absolute -bottom-8 inset-x-8 h-10 rounded-full blur-2xl pointer-events-none"
                style={{ backgroundColor: s.glowColor }}
              />
            )}

            {/* Actual Capturable Brochure Canvas */}
            <div
              ref={canvasRef}
              style={{
                background: s.containerBg,
                borderColor: s.borderHex,
                transformStyle: view3D ? 'preserve-3d' : 'flat',
                boxShadow: view3D
                  ? `0 30px 70px -18px rgba(0,0,0,0.8), 0 0 40px -12px ${s.glowColor}`
                  : '0 20px 50px -15px rgba(0,0,0,0.65)',
              }}
              className={`w-[340px] sm:w-[410px] ${
                format === 'story' ? 'min-h-[670px]' : 'min-h-[560px]'
              } rounded-[2rem] p-6 sm:p-7 flex flex-col justify-between relative overflow-hidden border-2 shrink-0 text-white`}
            >
              {/* Precision 3D Wireframe / Optic Wave Background Artwork */}
              <svg
                aria-hidden="true"
                className="absolute inset-0 w-full h-full pointer-events-none opacity-30"
                viewBox="0 0 400 600"
                fill="none"
              >
                <defs>
                  <linearGradient id="opticWaveGrad" x1="0" y1="0" x2="400" y2="600">
                    <stop offset="0%" stopColor={s.accentText} stopOpacity="0.9" />
                    <stop offset="100%" stopColor={s.borderHex} stopOpacity="0.1" />
                  </linearGradient>
                </defs>
                <circle cx="355" cy="45" r="165" stroke="url(#opticWaveGrad)" strokeWidth="0.8" strokeDasharray="5 7" />
                <circle cx="355" cy="45" r="110" stroke={s.accentText} strokeWidth="0.8" />
                <circle cx="355" cy="45" r="62" stroke={s.accentText} strokeWidth="0.6" strokeOpacity="0.55" />
                <ellipse cx="200" cy="310" rx="220" ry="70" stroke={s.accentText} strokeWidth="0.6" strokeOpacity="0.35" transform="rotate(-12 200 310)" />
                <path
                  d="M-30 435 C 85 375, 225 505, 430 410"
                  stroke={s.accentText}
                  strokeWidth="1.4"
                />
                <path
                  d="M-30 468 C 110 408, 255 535, 430 448"
                  stroke={s.accentText}
                  strokeWidth="0.8"
                  strokeOpacity="0.6"
                />
              </svg>

              {/* Specular Dynamic Glare Overlay (only shown in 3D view, never captured flat) */}
              {view3D && !downloading && (
                <motion.div
                  aria-hidden="true"
                  className="absolute inset-0 pointer-events-none z-20 rounded-[2rem]"
                  style={{ background: glareBackground }}
                />
              )}

              {/* Brand Header */}
              <div
                style={depthStyle(16)}
                className="relative z-10 flex items-center justify-between gap-3 pb-4 border-b border-white/15"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {config.logoUrl ? (
                    <img
                      src={config.logoUrl}
                      crossOrigin="anonymous"
                      referrerPolicy="no-referrer"
                      alt={config.appName}
                      className="w-9 h-9 rounded-xl object-cover border border-white/30 shadow-md"
                    />
                  ) : (
                    <div
                      className="w-9 h-9 rounded-xl flex items-center justify-center font-black text-xs text-white border border-white/30"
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
                  className="px-2.5 py-1 rounded-lg text-[9px] font-extrabold uppercase tracking-wider whitespace-nowrap border border-white/15"
                  style={{ backgroundColor: s.badgeBg, color: s.badgeText }}
                >
                  {badgeText}
                </span>
              </div>

              {/* Editorial Hero Block */}
              <div
                style={depthStyle(26)}
                className="relative z-10 text-center my-4 space-y-2.5"
              >
                <div className="flex justify-center">
                  <div
                    className="w-16 h-16 rounded-2xl flex items-center justify-center border shadow-2xl"
                    style={{
                      backgroundColor: s.cardBg,
                      borderColor: s.cardBorder,
                      color: s.accentText,
                      boxShadow: `0 12px 30px -8px ${s.glowColor}`,
                    }}
                  >
                    {renderIcon('w-8 h-8')}
                  </div>
                </div>
                <h3 className="text-2xl font-black leading-tight tracking-tight uppercase px-1">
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
                style={{
                  ...depthStyle(36),
                  backgroundColor: s.cardBg,
                  borderColor: s.cardBorder,
                  boxShadow: `0 20px 40px -15px rgba(0,0,0,0.65), inset 0 1px 0 rgba(255,255,255,0.22)`,
                }}
                className="relative z-10 rounded-3xl p-5 text-center border"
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
                style={{
                  ...depthStyle(20),
                  backgroundColor: 'rgba(15, 23, 42, 0.58)',
                  borderColor: 'rgba(255, 255, 255, 0.14)',
                }}
                className="relative z-10 space-y-2 my-4 p-4 rounded-2xl border"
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
              <div
                style={depthStyle(28)}
                className="relative z-10 flex items-center gap-3"
              >
                <div
                  className="flex-1 rounded-2xl py-3 px-4 font-black text-xs flex flex-col justify-center shadow-lg"
                  style={{
                    background: s.ctaBg,
                    color: s.ctaText,
                  }}
                >
                  <span className="text-[9px] uppercase tracking-wider opacity-85">
                    {ctaText}
                  </span>
                  <span className="flex items-center gap-1.5 mt-0.5 truncate">
                    <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{contact}</span>
                  </span>
                </div>

                {showQr && (
                  <div className="p-1.5 rounded-xl bg-white shrink-0 shadow-xl flex flex-col items-center">
                    <canvas ref={qrCanvasRef} className="w-12 h-12" />
                    <span className="text-[7px] font-black text-slate-900 uppercase mt-0.5 tracking-tighter">
                      Scan Daftar
                    </span>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  );
};
