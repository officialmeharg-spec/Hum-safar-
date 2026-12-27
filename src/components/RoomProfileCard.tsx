import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import {
  BadgeCheck,
  ChevronRight,
  Copy,
  Flame,
  Gift,
  MessageCircle,
  UserPlus,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { db } from '../lib/firebase';
import { STORE_FRAMES } from '../lib/store';
import type { ProfileDoc } from '../lib/types';
import { Avatar } from './Avatar';
import { LevelDashboardModal } from './LevelDashboardModal';

function getCountryFlag(country?: string): string {
  const c = (country || '').toLowerCase();
  if (c.includes('pakistan')) return '🇵🇰';
  if (c.includes('india')) return '🇮🇳';
  if (c.includes('uae') || c.includes('emirates') || c.includes('dubai')) return '🇦🇪';
  if (c.includes('saudi')) return '🇸🇦';
  if (c.includes('uk') || c.includes('united kingdom')) return '🇬🇧';
  if (c.includes('usa') || c.includes('united states')) return '🇺🇸';
  if (c.includes('canada')) return '🇨🇦';
  if (c.includes('bangladesh')) return '🇧🇩';
  if (c.includes('turkey')) return '🇹🇷';
  if (c.includes('nepal')) return '🇳🇵';
  return '🌍';
}

export function RoomProfileCard({
  targetUid,
  fallbackName,
  fallbackPhoto,
  fallbackFrame,
  fallbackLevel,
  fallbackIsSeller,
  fallbackSellerLabel,
  onClose,
  onSendGift,
  onOpenChat,
  onOpenStore,
}: {
  targetUid: string;
  fallbackName: string;
  fallbackPhoto?: string;
  fallbackFrame?: string;
  fallbackLevel?: number;
  fallbackIsSeller?: boolean;
  fallbackSellerLabel?: string;
  onClose: () => void;
  onSendGift: (peer: { uid: string; name: string }) => void;
  onOpenChat?: (peer: ProfileDoc) => void;
  onOpenStore?: () => void;
}) {
  const { firebaseUser, toggleFollow, showToast } = useApp();
  const [profile, setProfile] = useState<ProfileDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const [followed, setFollowed] = useState(false);
  const [showLevelDashboard, setShowLevelDashboard] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    getDoc(doc(db, 'profiles', targetUid))
      .then((snap) => {
        if (!active) return;
        if (snap.exists()) setProfile(snap.data() as ProfileDoc);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [targetUid]);

  const name = profile?.fullName || fallbackName;
  const photo = profile?.photoURL || fallbackPhoto || '';
  const frameId = profile?.equippedFrame || fallbackFrame || '';
  const level = profile?.level ?? fallbackLevel ?? 0;
  const country = profile?.country || 'Pakistan';
  const city = profile?.city || '';
  const uniqueId = profile?.uniqueId || targetUid.slice(0, 6).toUpperCase();
  const isSeller = Boolean(profile?.isCoinSeller ?? fallbackIsSeller);
  const sellerLabel = profile?.sellerLabel || fallbackSellerLabel || 'COIN SELLER';
  const isMe = targetUid === firebaseUser?.uid;
  const genderSymbol =
    profile?.gender === 'female' ? '♀' : profile?.gender === 'male' ? '♂' : '★';
  const genderBg =
    profile?.gender === 'female' ? 'bg-pink-400' : 'bg-sky-400';

  const copyId = () => {
    navigator.clipboard?.writeText(uniqueId);
    showToast(`Copied ID: ${uniqueId}`, 'success');
  };

  const handleFollow = async () => {
    if (isMe) return;
    await toggleFollow(targetUid, name, followed);
    setFollowed((v) => !v);
  };

  return (
    <div
      dir="ltr"
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md pt-14"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Overlapping Circular DP centered on top edge */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 z-20 p-1 rounded-full bg-white shadow-xl">
          <Avatar
            src={photo}
            name={name}
            size="lg"
            frameId={frameId}
          />
        </div>

        {/* Soft Mint-White Bottom Sheet matching reference screenshot */}
        <div className="relative rounded-t-[32px] sm:rounded-[32px] bg-gradient-to-b from-[#e4fbf6] via-[#f1fcf9] to-white px-5 pt-16 pb-6 text-slate-900 shadow-2xl border border-white">
          <button
            type="button"
            aria-label="Close profile"
            onClick={onClose}
            className="absolute top-4 right-4 w-8 h-8 rounded-full bg-black/5 hover:bg-black/10 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Name + Gender Pill + Badges */}
          <div className="flex flex-col items-center text-center">
            <div className="flex items-center justify-center gap-2 flex-wrap">
              <h3 className="font-display text-xl font-extrabold tracking-tight text-slate-900">
                {name}
              </h3>
              {profile?.isVerified && (
                <BadgeCheck className="w-5 h-5 text-sky-500 shrink-0" />
              )}
              <span
                className={`px-2 py-0.5 rounded-full ${genderBg} text-white text-[11px] font-bold leading-none`}
              >
                {genderSymbol} {level >= 18 ? level : 22}
              </span>
            </div>

            {isSeller && (
              <span className="mt-1.5 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 text-[10px] font-extrabold uppercase tracking-wide shadow-sm">
                {sellerLabel}
              </span>
            )}

            <p className="mt-2 text-xs text-slate-600 font-medium">
              IP : {getCountryFlag(country)} {city ? `${city}, ` : ''}
              {country}
            </p>
            <button
              type="button"
              onClick={copyId}
              className="mt-0.5 inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800 font-mono cursor-pointer"
            >
              <span>ID : {uniqueId}</span>
              <Copy className="w-3 h-3" />
            </button>

            {/* Blue Hexagon Level Badge (Clickable → Opens ID Level Dashboard) */}
            <button
              type="button"
              onClick={() => setShowLevelDashboard(true)}
              title="Open ID Level Dashboard"
              className="mt-2.5 inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-gradient-to-r from-blue-700 via-indigo-600 to-sky-500 text-white text-xs font-extrabold font-mono shadow-md hover:brightness-110 cursor-pointer"
            >
              <span className="inline-block w-2 h-2 rotate-45 bg-sky-200 rounded-[1px]" />
              <span>Lv.{level}</span>
            </button>
          </div>

          {/* Info Rows */}
          <div className="mt-5 space-y-2.5">
            {/* Recent Gifting */}
            <button
              type="button"
              onClick={() => {
                onSendGift({ uid: targetUid, name });
                onClose();
              }}
              className="w-full rounded-2xl bg-white/80 hover:bg-white border border-emerald-100 px-4 py-3 flex items-center justify-between gap-3 shadow-sm cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-4">
                <span className="text-xs font-semibold text-slate-700 text-left leading-tight">
                  Recent
                  <br />
                  Gifting
                </span>
                <div className="flex items-center gap-2">
                  <Avatar src={photo} name={name} size="sm" frameId={frameId} />
                  <span className="text-[11px] font-mono font-bold text-amber-600">
                    {(profile?.giftsReceivedCount ?? 0).toLocaleString()} gifts
                  </span>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            {/* Friends Row */}
            <div className="w-full rounded-2xl bg-white/80 border border-emerald-100 px-4 py-3 flex items-center justify-between gap-3 shadow-sm">
              <div className="flex items-center gap-3">
                <span className="text-xs font-semibold text-slate-700">Friends</span>
                <span className="text-[11px] font-mono text-slate-500">
                  {profile?.followersCount ?? 0} Followers · {profile?.followingCount ?? 0} Following
                </span>
              </div>
              <div className="flex items-center gap-1">
                <Flame className="w-4 h-4 text-orange-500 fill-orange-400" />
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </div>
            </div>

            {/* Frame Gallery & Gift Gallery Side-by-Side Pastel Cards */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  onOpenStore?.();
                  onClose();
                }}
                className="rounded-2xl bg-gradient-to-br from-[#fff1e6] to-[#ffe4d6] border border-amber-200/70 p-3 text-left flex items-center justify-between gap-2 shadow-sm hover:brightness-98 cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-extrabold text-slate-800 truncate">
                    Frame Gallery ({STORE_FRAMES.length})
                  </p>
                  <div className="mt-1.5 flex items-center gap-1">
                    {STORE_FRAMES.slice(0, 3).map((f) => (
                      <span
                        key={f.id}
                        className={`w-6 h-6 rounded-full border-2 border-white shadow-sm bg-gradient-to-br ${f.accentGradient}`}
                      />
                    ))}
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-amber-700/60 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => {
                  onSendGift({ uid: targetUid, name });
                  onClose();
                }}
                className="rounded-2xl bg-gradient-to-br from-[#ffeaf7] to-[#f8d7f0] border border-pink-200/70 p-3 text-left flex items-center justify-between gap-2 shadow-sm hover:brightness-98 cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-extrabold text-slate-800 truncate">
                    Gift Gallery ({profile?.giftsReceivedCount ?? 0})
                  </p>
                  <div className="mt-1.5 flex items-center gap-1.5 text-sm">
                    <span>🎁</span>
                    <span>👑</span>
                    <span>🌹</span>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-pink-700/60 shrink-0" />
              </button>
            </div>
          </div>

          {/* Action Buttons */}
          {!isMe && (
            <div className="mt-4 grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={handleFollow}
                className={`h-10 rounded-xl text-xs font-bold flex items-center justify-center gap-1 cursor-pointer ${
                  followed
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-sky-500 hover:bg-sky-600 text-white'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                {followed ? 'Followed' : 'Follow'}
              </button>
              <button
                type="button"
                disabled={loading || !profile || !onOpenChat}
                onClick={() => {
                  if (profile && onOpenChat) {
                    onOpenChat(profile);
                    onClose();
                  }
                }}
                className="h-10 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-50 cursor-pointer"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Chat
              </button>
              <button
                type="button"
                onClick={() => {
                  onSendGift({ uid: targetUid, name });
                  onClose();
                }}
                className="h-10 rounded-xl bg-gradient-to-r from-amber-500 to-pink-500 text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
              >
                <Gift className="w-3.5 h-3.5" />
                Gift
              </button>
            </div>
          )}
        </div>
      </div>
      {showLevelDashboard && (
        <LevelDashboardModal
          name={name}
          photoURL={photo}
          frameId={frameId}
          uniqueId={uniqueId}
          xpCoins={profile?.xpCoins ?? 0}
          onClose={() => setShowLevelDashboard(false)}
        />
      )}
    </div>
  );
}
