import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX, X } from 'lucide-react';
import { playGiftSound } from '../lib/sound';
import type { GiftAnimationType, GiftSoundType } from '../lib/types';

export interface ActiveGiftEvent {
  id: string;
  giftName: string;
  animationType: GiftAnimationType;
  soundType?: GiftSoundType;
  senderName: string;
  receiverName: string;
  coins: number;
  videoUrl?: string;
}

export function GiftArtwork({
  type,
  className = 'w-12 h-12',
}: {
  type: GiftAnimationType;
  className?: string;
}) {
  switch (type) {
    case 'rose':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          <defs>
            <radialGradient id="roseGrad" cx="50%" cy="40%" r="55%">
              <stop offset="0%" stopColor="#fb7185" />
              <stop offset="65%" stopColor="#e11d74" />
              <stop offset="100%" stopColor="#881337" />
            </radialGradient>
          </defs>
          <path d="M32 34v22" stroke="#15803d" strokeWidth="4" strokeLinecap="round" />
          <path d="M32 45c-6 0-11-3-12-8 6 0 11 3 12 8Z" fill="#22c55e" />
          <path d="M32 49c6 0 11-3 12-8-6 0-11 3-12 8Z" fill="#16a34a" />
          <circle cx="32" cy="24" r="14" fill="url(#roseGrad)" />
          <path
            d="M24 22c2-6 14-6 16 0-2 5-14 5-16 0Z"
            fill="#fda4af"
            fillOpacity="0.65"
          />
          <path
            d="M28 21c1.5-3 6.5-3 8 0-1 3-7 3-8 0Z"
            fill="#9f1239"
          />
        </svg>
      );
    case 'heart':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          <defs>
            <linearGradient id="heartGrad" x1="12" y1="10" x2="52" y2="54">
              <stop offset="0%" stopColor="#f472b6" />
              <stop offset="50%" stopColor="#e11d74" />
              <stop offset="100%" stopColor="#7c3aed" />
            </linearGradient>
          </defs>
          <path
            d="M32 54s-20-12.5-20-27C12 18 19 12 26 12c3.8 0 6 2.2 6 4.5C32 14.2 34.2 12 38 12c7 0 14 6 14 15 0 14.5-20 27-20 27Z"
            fill="url(#heartGrad)"
          />
          <ellipse cx="23" cy="22" rx="4.5" ry="2.5" transform="rotate(-25 23 22)" fill="#fff" fillOpacity="0.45" />
        </svg>
      );
    case 'teddy':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          <circle cx="19" cy="18" r="7" fill="#92400e" />
          <circle cx="45" cy="18" r="7" fill="#92400e" />
          <circle cx="19" cy="18" r="4" fill="#d97706" />
          <circle cx="45" cy="18" r="4" fill="#d97706" />
          <ellipse cx="32" cy="45" rx="15" ry="13" fill="#b45309" />
          <ellipse cx="32" cy="46" rx="9" ry="8" fill="#fde68a" />
          <circle cx="32" cy="27" r="14" fill="#b45309" />
          <ellipse cx="32" cy="31" rx="6.5" ry="5" fill="#fde68a" />
          <circle cx="27" cy="24" r="2.2" fill="#1e293b" />
          <circle cx="37" cy="24" r="2.2" fill="#1e293b" />
          <circle cx="32" cy="29.5" r="2.2" fill="#451a03" />
          <path d="M24 38l8 5 8-5" stroke="#e11d74" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'lovebox':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          <defs>
            <linearGradient id="boxGrad" x1="10" y1="22" x2="54" y2="54">
              <stop offset="0%" stopColor="#9333ea" />
              <stop offset="100%" stopColor="#e11d74" />
            </linearGradient>
          </defs>
          <rect x="12" y="26" width="40" height="28" rx="4" fill="url(#boxGrad)" />
          <rect x="9" y="18" width="46" height="10" rx="3" fill="#ec4899" />
          <rect x="28" y="18" width="8" height="36" fill="#fde047" />
          <path d="M32 18c-8-10-18-6-14 0h14ZM32 18c8-10 18-6 14 0H32Z" fill="#facc15" />
        </svg>
      );
    case 'crown':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          <defs>
            <linearGradient id="crownGrad" x1="8" y1="16" x2="56" y2="48">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="50%" stopColor="#eab308" />
              <stop offset="100%" stopColor="#b45309" />
            </linearGradient>
          </defs>
          <path d="M8 46L12 19l12 12 8-17 8 17 12-12 4 27H8Z" fill="url(#crownGrad)" />
          <rect x="8" y="45" width="48" height="8" rx="3" fill="#92400e" />
          <circle cx="32" cy="37" r="4" fill="#e11d74" />
          <circle cx="19" cy="39" r="3" fill="#2563eb" />
          <circle cx="45" cy="39" r="3" fill="#2563eb" />
        </svg>
      );
    case 'diamond':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          <defs>
            <linearGradient id="diaGrad" x1="10" y1="12" x2="54" y2="52">
              <stop offset="0%" stopColor="#e0f2fe" />
              <stop offset="45%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#1d4ed8" />
            </linearGradient>
          </defs>
          <polygon points="18,14 46,14 58,28 32,54 6,28" fill="url(#diaGrad)" />
          <polygon points="18,14 32,28 6,28" fill="#bae6fd" fillOpacity="0.7" />
          <polygon points="46,14 58,28 32,28" fill="#0284c7" fillOpacity="0.55" />
          <polygon points="32,28 46,14 18,14" fill="#ffffff" fillOpacity="0.7" />
        </svg>
      );
    case 'car':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          <defs>
            <linearGradient id="carGrad" x1="6" y1="24" x2="58" y2="48">
              <stop offset="0%" stopColor="#3b82f6" />
              <stop offset="55%" stopColor="#1d4ed8" />
              <stop offset="100%" stopColor="#7c3aed" />
            </linearGradient>
          </defs>
          <path d="M10 38l8-13h22l12 9 6 4v8H6v-8h4Z" fill="url(#carGrad)" />
          <path d="M20 28h16l7 7H17l3-7Z" fill="#bfdbfe" />
          <circle cx="19" cy="45" r="7" fill="#0f172a" />
          <circle cx="19" cy="45" r="3" fill="#e2e8f0" />
          <circle cx="47" cy="45" r="7" fill="#0f172a" />
          <circle cx="47" cy="45" r="3" fill="#e2e8f0" />
          <rect x="52" y="38" width="5" height="3" rx="1" fill="#fef08a" />
        </svg>
      );
    case 'castle':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          <defs>
            <linearGradient id="casGrad" x1="12" y1="8" x2="52" y2="56">
              <stop offset="0%" stopColor="#c084fc" />
              <stop offset="50%" stopColor="#7c3aed" />
              <stop offset="100%" stopColor="#1e3a8a" />
            </linearGradient>
          </defs>
          <rect x="14" y="28" width="36" height="28" fill="url(#casGrad)" />
          <rect x="10" y="18" width="10" height="38" fill="#5b21b6" />
          <rect x="44" y="18" width="10" height="38" fill="#5b21b6" />
          <polygon points="15,8 7,20 23,20" fill="#ec4899" />
          <polygon points="49,8 41,20 57,20" fill="#ec4899" />
          <polygon points="32,12 22,28 42,28" fill="#f472b6" />
          <path d="M27 56V44a5 5 0 0 1 10 0v12H27Z" fill="#fde047" />
        </svg>
      );
    case 'universe':
    default:
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none">
          <defs>
            <radialGradient id="uniGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#f472b6" />
              <stop offset="45%" stopColor="#7c3aed" />
              <stop offset="100%" stopColor="#1e3a8a" />
            </radialGradient>
          </defs>
          <ellipse cx="32" cy="32" rx="28" ry="10" transform="rotate(-20 32 32)" stroke="#fde047" strokeWidth="3" fill="none" />
          <circle cx="32" cy="32" r="14" fill="url(#uniGrad)" />
          <circle cx="18" cy="14" r="2.2" fill="#fff" />
          <circle cx="50" cy="18" r="2" fill="#fde047" />
          <circle cx="48" cy="48" r="2.5" fill="#fff" />
          <circle cx="16" cy="46" r="1.8" fill="#f472b6" />
        </svg>
      );
  }
}

export function GiftStageOverlay({
  gift,
  onDone,
}: {
  gift: ActiveGiftEvent | null;
  onDone: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    if (!gift) return;
    if (!gift.videoUrl) {
      playGiftSound(gift.soundType || 'sparkle');
    }

    const canvas = canvasRef.current;
    let raf = 0;
    if (canvas && !gift.videoUrl) {
      const ctx = canvas.getContext('2d');
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      if (ctx) {
        const colors = ['#1d4ed8', '#7c3aed', '#e11d74', '#facc15', '#ffffff'];
        const particles = Array.from({ length: 42 }, () => {
          const angle = Math.random() * Math.PI * 2;
          const speed = 2 + Math.random() * 5.5;
          return {
            x: canvas.width / 2,
            y: canvas.height / 2,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 1.5,
            size: 2.5 + Math.random() * 4.5,
            color: colors[Math.floor(Math.random() * colors.length)],
            alpha: 1,
          };
        });
        const tick = () => {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          let alive = false;
          for (const p of particles) {
            p.x += p.vx;
            p.y += p.vy;
            p.vy += 0.08;
            p.alpha -= 0.014;
            if (p.alpha > 0) {
              alive = true;
              ctx.globalAlpha = p.alpha;
              ctx.fillStyle = p.color;
              ctx.beginPath();
              ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          ctx.globalAlpha = 1;
          if (alive) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      }
    }

    const timer = window.setTimeout(onDone, gift.videoUrl ? 12000 : 3500);
    return () => {
      window.clearTimeout(timer);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [gift, onDone]);

  if (!gift) return null;

  if (gift.videoUrl) {
    return (
      <div
        className="fixed inset-0 z-[70] bg-black flex items-center justify-center overflow-hidden"
        aria-live="polite"
      >
        <video
          src={gift.videoUrl}
          autoPlay
          playsInline
          muted={muted}
          onEnded={onDone}
          onError={onDone}
          className="w-full h-full object-cover"
        />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/70 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-36 bg-gradient-to-t from-black/80 to-transparent" />

        <div className="absolute top-4 right-4 z-10 flex items-center gap-2">
          <button
            type="button"
            aria-label={muted ? 'Unmute video gift' : 'Mute video gift'}
            onClick={() => setMuted((v) => !v)}
            className="w-10 h-10 rounded-full bg-black/55 backdrop-blur-md border border-white/25 text-white flex items-center justify-center cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            aria-label="Close video gift"
            onClick={onDone}
            className="w-10 h-10 rounded-full bg-black/55 backdrop-blur-md border border-white/25 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="pointer-events-none absolute bottom-10 left-4 right-4 text-center text-white">
          <span className="inline-block px-3 py-1 rounded-full bg-gradient-to-r from-amber-400 to-pink-500 text-slate-950 text-[10px] font-extrabold uppercase tracking-wider shadow">
            FULL HD CUSTOM GIFT
          </span>
          <p className="mt-2 font-display text-2xl font-extrabold drop-shadow-lg">
            {gift.giftName}
          </p>
          <p className="mt-0.5 text-sm text-white/90 drop-shadow">
            {gift.senderName} sent to {gift.receiverName} ·{' '}
            <span className="font-mono text-amber-300 font-bold">
              {gift.coins.toLocaleString()} coins
            </span>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center overflow-hidden"
      aria-live="polite"
    >
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
      <div className="animate-gift-stage relative flex flex-col items-center rounded-3xl bg-slate-950/85 backdrop-blur-md px-10 py-8 text-center text-white shadow-2xl border border-white/15">
        <div className="mb-3 drop-shadow-2xl">
          <GiftArtwork type={gift.animationType} className="w-28 h-28" />
        </div>
        <p className="font-display text-2xl font-bold tracking-tight">
          {gift.giftName}
        </p>
        <p className="mt-1 text-sm text-slate-200">
          {gift.senderName} sent to {gift.receiverName}
        </p>
        <p className="mt-2 font-mono text-xs tabular-nums text-amber-300">
          {gift.coins.toLocaleString()} coins
        </p>
      </div>
    </div>
  );
}
