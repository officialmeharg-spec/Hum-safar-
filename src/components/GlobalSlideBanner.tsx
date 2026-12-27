import { useEffect } from 'react';
import { Coins, Gamepad2, Gift } from 'lucide-react';
import type { GiftAnimationType } from '../lib/types';
import { Avatar } from './Avatar';
import { GiftArtwork } from './GiftStage';

export interface GlobalSlideEvent {
  id: string;
  kind: 'gift' | 'game';
  senderName: string;
  senderPhoto?: string;
  receiverName?: string;
  giftName?: string;
  animationType?: GiftAnimationType;
  gameName?: string;
  coins: number;
  timestamp?: number;
}

const PATTI_GIF_URL = '/assets/aistudio/RUMI_STAR_animated_patti_cc60b61c.gif';

function formatMillions(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 2)}M`;
  return n.toLocaleString();
}

export function GlobalSlideBanner({
  slide,
  onDone,
}: {
  slide: GlobalSlideEvent | null;
  onDone: () => void;
}) {
  useEffect(() => {
    if (!slide) return;
    const t = window.setTimeout(onDone, 5600);
    return () => window.clearTimeout(t);
  }, [slide, onDone]);

  if (!slide) return null;

  return (
    <div
      dir="ltr"
      aria-live="polite"
      className="fixed top-3 left-0 right-0 z-[80] pointer-events-none flex justify-center px-3"
    >
      <div
        key={slide.id}
        className="animate-global-patti relative w-full max-w-[420px] h-[64px] rounded-2xl overflow-hidden shadow-[0_10px_30px_rgba(0,0,0,0.55)] border border-amber-300/60 flex items-center px-3 gap-2.5"
      >
        {/* Animated Gold-Ruby Patti GIF Background */}
        <img
          src={PATTI_GIF_URL}
          alt=""
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        {/* Subtle readability scrim keeping the gold/ruby animation rich and vibrant */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#240615]/80 via-[#3b0c22]/55 to-[#240615]/85" />

        {/* Sender / Winner DP */}
        <div className="relative z-10 shrink-0 rounded-full ring-2 ring-amber-300/90 shadow-lg">
          <Avatar src={slide.senderPhoto} name={slide.senderName} size="sm" />
        </div>

        {/* Text Details */}
        <div className="relative z-10 min-w-0 flex-1 leading-tight">
          {slide.kind === 'gift' ? (
            <>
              <p className="text-[11px] font-extrabold text-amber-200 truncate drop-shadow">
                {slide.senderName}{' '}
                <span className="font-semibold text-white/90">sent</span>{' '}
                <span className="text-pink-200">{slide.giftName || 'Luxury Gift'}</span>
              </p>
              <p className="text-[10px] text-white/90 truncate mt-0.5 flex items-center gap-1 drop-shadow">
                <span>to</span>
                <span className="font-bold text-amber-300 truncate">{slide.receiverName || 'Host'}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-0.5 font-mono font-extrabold text-yellow-200 tabular-nums shrink-0">
                  <Coins className="w-3 h-3 text-amber-300" />
                  {formatMillions(slide.coins)}
                </span>
              </p>
            </>
          ) : (
            <>
              <p className="text-[11px] font-extrabold text-amber-200 truncate drop-shadow flex items-center gap-1">
                <Gamepad2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span className="truncate">{slide.senderName}</span>
                <span className="font-semibold text-white/90">won big!</span>
              </p>
              <p className="text-[10px] text-white/95 truncate mt-0.5 flex items-center gap-1 drop-shadow">
                <span className="font-bold text-sky-200">{slide.gameName || 'Room Game'}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-0.5 font-mono font-extrabold text-yellow-200 tabular-nums shrink-0">
                  <Coins className="w-3 h-3 text-amber-300" />+{formatMillions(slide.coins)} Coins
                </span>
              </p>
            </>
          )}
        </div>

        {/* Right Gift Artwork or Game Coin Icon */}
        <div className="relative z-10 shrink-0 w-10 h-10 rounded-xl bg-black/35 border border-amber-300/45 flex items-center justify-center shadow">
          {slide.kind === 'gift' ? (
            slide.animationType ? (
              <GiftArtwork type={slide.animationType} className="w-8 h-8" />
            ) : (
              <Gift className="w-5 h-5 text-amber-300" />
            )
          ) : (
            <Coins className="w-5 h-5 text-amber-300 drop-shadow" />
          )}
        </div>
      </div>
    </div>
  );
}
