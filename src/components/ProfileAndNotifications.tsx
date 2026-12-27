import { useEffect, useRef, useState } from 'react';
import { collection, doc, getDocs, limit, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import {
  Award,
  BadgeCheck,
  Banknote,
  Bell,
  Camera,
  Check,
  ChevronRight,
  Copy,
  Crown,
  Gift,
  Globe,
  Heart,
  Megaphone,
  Settings,
  Shield,
  Shirt,
  ShoppingCart,
  Store,
  Wallet,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { db } from '../lib/firebase';
import { getLevelBadgeClasses, getLevelProgress } from '../lib/levels';
import type { AppTab, CallDoc } from '../lib/types';
import { Avatar } from './Avatar';
import { LevelDashboardModal } from './LevelDashboardModal';

export function ProfileView({
  onEdit,
  onNavigate,
  onOpenBackpack,
}: {
  onEdit: () => void;
  onNavigate: (tab: AppTab) => void;
  onOpenBackpack?: () => void;
}) {
  const {
    firebaseUser,
    userDoc,
    profileDoc,
    walletDoc,
    isAdmin,
    refreshUserDocs,
    showToast,
  } = useApp();
  const [showLevelModal, setShowLevelModal] = useState(false);
  const [uploadingDp, setUploadingDp] = useState(false);
  const dpInputRef = useRef<HTMLInputElement | null>(null);
  const [, setRecentCallCount] = useState(0);

  useEffect(() => {
    if (!firebaseUser) return;
    getDocs(
      query(collection(db, 'calls'), where('calleeId', '==', firebaseUser.uid), limit(15))
    )
      .then((s) => setRecentCallCount(s.size))
      .catch(() => {});
  }, [firebaseUser]);

  const handleDpChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please select a valid image file.', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('Image must be smaller than 5 MB.', 'error');
      return;
    }
    setUploadingDp(true);
    try {
      const token = await firebaseUser.getIdToken();
      const buf = await file.arrayBuffer();
      const res = await fetch('/api/media/upload-image', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': file.type || 'image/jpeg',
        },
        body: buf,
      });
      const data = await res.json().catch(() => ({}));
      const uploadedUrl = String(data.imageUrl || data.url || '');
      if (!res.ok || !uploadedUrl) {
        showToast(data.error || 'Could not upload DP.', 'error');
        return;
      }
      await updateDoc(doc(db, 'profiles', firebaseUser.uid), {
        photoURL: uploadedUrl.slice(0, 600),
        updatedAt: serverTimestamp(),
      });
      await refreshUserDocs();
      showToast('Profile DP updated!', 'success');
    } catch {
      showToast('Failed to update DP. Please try again.', 'error');
    } finally {
      setUploadingDp(false);
      if (dpInputRef.current) dpInputRef.current.value = '';
    }
  };

  if (!profileDoc || !userDoc) return null;

  const copyId = () => {
    navigator.clipboard?.writeText(profileDoc.uniqueId);
    showToast('ID copied!', 'success');
  };

  const levelInfo = getLevelProgress(
    profileDoc.xpCoins ?? walletDoc?.totalSpentCoins ?? 0
  );

  const primaryRows: Array<{
    key: string;
    label: string;
    icon: typeof Wallet;
    iconColor: string;
    rightBadge?: React.ReactNode;
    onClick: () => void;
  }> = [
    {
      key: 'wallet',
      label: 'Wallet',
      icon: Wallet,
      iconColor: 'text-amber-400',
      rightBadge: (
        <span className="text-[11px] font-mono font-bold text-amber-300 tabular-nums">
          {(walletDoc?.coinBalance || 0).toLocaleString()}
        </span>
      ),
      onClick: () => onNavigate('wallet'),
    },
    {
      key: 'invite',
      label: 'Invite Friends',
      icon: Gift,
      iconColor: 'text-rose-400',
      rightBadge: (
        <span className="px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-200 text-[10px] font-bold">
          Earn Coins
        </span>
      ),
      onClick: () => onNavigate('invite'),
    },
    {
      key: 'host',
      label: 'Earn Cash / Agency',
      icon: Banknote,
      iconColor: 'text-emerald-400',
      onClick: () => onNavigate('host'),
    },
    {
      key: 'sellers',
      label: 'Offline Coin Seller',
      icon: Store,
      iconColor: 'text-yellow-400',
      onClick: () => onNavigate('sellers'),
    },
    ...(isAdmin
      ? [
          {
            key: 'admin',
            label: 'Admin Panel',
            icon: Shield,
            iconColor: 'text-purple-400',
            rightBadge: (
              <span className="px-2 py-0.5 rounded-full bg-purple-500/25 text-purple-200 text-[10px] font-bold">
                Super
              </span>
            ),
            onClick: () => onNavigate('admin'),
          },
        ]
      : []),
    {
      key: 'vip',
      label: 'VIP',
      icon: Crown,
      iconColor: 'text-amber-300',
      rightBadge: profileDoc.svipLevel ? (
        <span className="px-2.5 py-0.5 rounded-full bg-gradient-to-r from-sky-500 to-indigo-500 text-white text-[10px] font-extrabold">
          VIP {profileDoc.svipLevel}
        </span>
      ) : undefined,
      onClick: () => onNavigate('svip'),
    },
    {
      key: 'level',
      label: 'Level',
      icon: Award,
      iconColor: 'text-orange-400',
      rightBadge: (
        <span
          className={`px-2 py-0.5 rounded-full text-[10px] font-bold font-mono tabular-nums ${getLevelBadgeClasses(
            levelInfo.level
          )}`}
        >
          Lv.{levelInfo.level}
        </span>
      ),
      onClick: () => setShowLevelModal(true),
    },
    {
      key: 'cp',
      label: 'CP / Friend',
      icon: Heart,
      iconColor: 'text-pink-400',
      onClick: () => onNavigate('cp'),
    },
    {
      key: 'store',
      label: 'Store',
      icon: ShoppingCart,
      iconColor: 'text-sky-400',
      onClick: () => onNavigate('store'),
    },
    {
      key: 'items',
      label: 'My Items',
      icon: Shirt,
      iconColor: 'text-violet-400',
      onClick: () => (onOpenBackpack ? onOpenBackpack() : onNavigate('store')),
    },
  ];

  return (
    <div dir="ltr" className="max-w-md mx-auto space-y-4 pb-8 text-left">
      {/* Top User Header (Dark HUMSAFAR theme matching screenshot layout) */}
      <div
        role="button"
        tabIndex={0}
        onClick={onEdit}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onEdit();
          }
        }}
        className="w-full flex items-center justify-between gap-3 pt-2 pb-1 px-1 cursor-pointer"
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="relative shrink-0">
            <input
              ref={dpInputRef}
              type="file"
              accept="image/*"
              onChange={handleDpChange}
              className="hidden"
            />
            <Avatar
              src={profileDoc.photoURL}
              name={profileDoc.fullName}
              size="lg"
              frameId={profileDoc.equippedFrame}
              online
            />
            <button
              type="button"
              aria-label="Change DP"
              title="Change Profile DP"
              onClick={(e) => {
                e.stopPropagation();
                if (!uploadingDp) dpInputRef.current?.click();
              }}
              className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-gradient-to-br from-pink-500 to-purple-600 border-2 border-[#0b0618] flex items-center justify-center text-white shadow cursor-pointer"
            >
              <Camera className="w-3 h-3" />
            </button>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h1 className="font-display text-lg font-bold text-white truncate">
                {profileDoc.fullName}
              </h1>
              {profileDoc.isVerified && (
                <BadgeCheck className="w-4 h-4 text-sky-400 shrink-0" />
              )}
              {profileDoc.isCoinSeller && (
                <span className="px-1.5 py-0.5 rounded-md bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 text-[9px] font-extrabold leading-none">
                  {profileDoc.sellerLabel || 'COIN SELLER'}
                </span>
              )}
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-400 font-mono">
              <span>id:{profileDoc.uniqueId}</span>
              <button
                type="button"
                aria-label="Copy ID"
                onClick={(e) => {
                  e.stopPropagation();
                  copyId();
                }}
                className="text-slate-300 hover:text-white cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5 inline" />
              </button>
            </div>
          </div>
        </div>
        <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
      </div>

      {/* 3-Column Stats Row: Followers | Following | Likes */}
      <div className="grid grid-cols-3 text-center py-2">
        <div>
          <p className="font-mono text-lg font-bold text-white tabular-nums">
            {profileDoc.followersCount}
          </p>
          <p className="text-[11px] text-slate-400">Followers</p>
        </div>
        <div>
          <p className="font-mono text-lg font-bold text-white tabular-nums">
            {profileDoc.followingCount}
          </p>
          <p className="text-[11px] text-slate-400">Following</p>
        </div>
        <div>
          <p className="font-mono text-lg font-bold text-white tabular-nums">
            {profileDoc.likesCount}
          </p>
          <p className="text-[11px] text-slate-400">Likes</p>
        </div>
      </div>

      {/* Group 1 Card (Wallet, Invite, Agency, Seller, VIP, Level, CP, Store, My Items) */}
      <div className="rounded-3xl bg-[#160e2a] border border-white/10 overflow-hidden shadow-xl">
        {primaryRows.map((row) => {
          const Icon = row.icon;
          return (
            <button
              key={row.key}
              type="button"
              onClick={row.onClick}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-white/5 transition-colors cursor-pointer text-left"
            >
              <span className="flex items-center gap-3.5 min-w-0">
                <Icon className={`w-5 h-5 shrink-0 ${row.iconColor}`} />
                <span className="text-sm font-medium text-white truncate">{row.label}</span>
              </span>
              <span className="flex items-center gap-2 shrink-0">
                {row.rightBadge}
                <ChevronRight className="w-4 h-4 text-slate-500" />
              </span>
            </button>
          );
        })}
      </div>

      {/* Group 2 Card (Notice Board, Language, Settings) */}
      <div className="rounded-3xl bg-[#160e2a] border border-white/10 overflow-hidden shadow-xl">
        <button
          type="button"
          onClick={() => onNavigate('notice')}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-white/5 transition-colors cursor-pointer text-left"
        >
          <span className="flex items-center gap-3.5">
            <Megaphone className="w-5 h-5 text-sky-400 shrink-0" />
            <span className="text-sm font-medium text-white">Official Notice</span>
          </span>
          <ChevronRight className="w-4 h-4 text-slate-500" />
        </button>

        <button
          type="button"
          onClick={onEdit}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-white/5 transition-colors cursor-pointer text-left"
        >
          <span className="flex items-center gap-3.5">
            <Globe className="w-5 h-5 text-slate-300 shrink-0" />
            <span className="text-sm font-medium text-white">Language</span>
          </span>
          <span className="flex items-center gap-2">
            <span className="text-xs text-slate-400">English</span>
            <ChevronRight className="w-4 h-4 text-slate-500" />
          </span>
        </button>

        <button
          type="button"
          onClick={onEdit}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-white/5 transition-colors cursor-pointer text-left"
        >
          <span className="flex items-center gap-3.5">
            <Settings className="w-5 h-5 text-slate-300 shrink-0" />
            <span className="text-sm font-medium text-white">Settings</span>
          </span>
          <ChevronRight className="w-4 h-4 text-slate-500" />
        </button>
      </div>

      {showLevelModal && (
        <LevelDashboardModal
          name={profileDoc.fullName}
          photoURL={profileDoc.photoURL}
          frameId={profileDoc.equippedFrame}
          uniqueId={profileDoc.uniqueId}
          xpCoins={profileDoc.xpCoins ?? walletDoc?.totalSpentCoins ?? 0}
          onClose={() => setShowLevelModal(false)}
        />
      )}
    </div>
  );
}

export function NotificationsView() {
  const { notifications } = useApp();

  const markRead = async (id: string) => {
    try {
      await updateDoc(doc(db, 'notifications', id), { isRead: true });
    } catch {
      // ignore
    }
  };

  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl font-bold text-white">Notifications</h1>
        <span className="text-xs text-slate-400 tabular-nums">
          {notifications.filter((n) => !n.isRead).length} unread
        </span>
      </div>

      <div className="rounded-2xl border border-white/10 bg-[#160e2a] divide-y divide-white/5 overflow-hidden">
        {notifications.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400 flex flex-col items-center gap-2">
            <Bell className="w-6 h-6 text-slate-500" />
            <span>You&apos;re all caught up.</span>
          </div>
        ) : (
          notifications.map((n) => (
            <div
              key={n.id}
              className={`p-4 flex items-start justify-between gap-4 ${
                n.isRead ? '' : 'bg-purple-500/10'
              }`}
            >
              <div>
                <p className="text-sm font-semibold text-white">{n.title}</p>
                <p className="text-xs text-slate-300 mt-0.5">{n.body}</p>
                <p className="text-[11px] text-slate-500 mt-1 capitalize">{n.type}</p>
              </div>
              {!n.isRead && (
                <button
                  type="button"
                  onClick={() => markRead(n.id)}
                  className="px-2.5 py-1.5 rounded-lg text-xs text-sky-300 hover:bg-white/10 flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  Read
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
