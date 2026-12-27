import React, { useState } from 'react';
import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { Clapperboard, Film, Gift, Sparkles, Upload, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import {
  CUSTOM_VIDEO_GIFT_CREATE_COST,
  CUSTOM_VIDEO_GIFT_MIN_PRICE,
  CUSTOM_VIDEO_GIFT_TTL_DAYS,
} from '../lib/catalog';
import { auth, db, handleFirestoreError, makeSafeId, OperationType } from '../lib/firebase';
import { GiftArtwork } from './GiftStage';
import type { GiftDoc } from '../lib/types';

function formatShortCoins(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n % 1_000 === 0 ? 0 : 1)}K`;
  return String(n);
}

export function GiftPickerModal({
  receiverId,
  receiverName,
  roomId,
  onClose,
  onOpenWallet,
}: {
  receiverId: string;
  receiverName: string;
  roomId?: string;
  onClose: () => void;
  onOpenWallet?: () => void;
}) {
  const {
    firebaseUser,
    profileDoc,
    gifts,
    walletDoc,
    sendGift,
    refreshCatalog,
    refreshUserDocs,
    isAdmin,
    seedInitialCatalog,
    showToast,
  } = useApp();

  const [tab, setTab] = useState<'gifts' | 'custom'>('gifts');
  const [sendingId, setSendingId] = useState<string | null>(null);

  // Custom Video Gift Creation state
  const [customName, setCustomName] = useState('');
  const [customPrice, setCustomPrice] = useState(CUSTOM_VIDEO_GIFT_MIN_PRICE);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoDuration, setVideoDuration] = useState<number>(0);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState('');
  const [creating, setCreating] = useState(false);

  const now = Date.now();
  const activeGifts = gifts.filter(
    (g) => g.isActive && (!g.expiresAtMs || g.expiresAtMs > now)
  );

  const handleSend = async (gift: GiftDoc) => {
    setSendingId(gift.id);
    try {
      const ok = await sendGift({ receiverId, receiverName, gift, roomId });
      if (ok) onClose();
    } finally {
      setSendingId(null);
    }
  };

  const handleVideoPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      showToast('Video file must be smaller than 25 MB.', 'error');
      return;
    }
    const url = URL.createObjectURL(file);
    const probe = document.createElement('video');
    probe.preload = 'metadata';
    probe.src = url;
    probe.onloadedmetadata = () => {
      const dur = probe.duration || 0;
      if (dur > 11) {
        URL.revokeObjectURL(url);
        showToast('Custom gift video must be 8–10 seconds long.', 'error');
        return;
      }
      setVideoFile(file);
      setVideoDuration(Math.min(10, Math.max(1, Math.round(dur))));
      setVideoPreviewUrl(url);
    };
    probe.onerror = () => {
      URL.revokeObjectURL(url);
      showToast('Could not read video file. Please pick MP4/WebM/MOV.', 'error');
    };
  };

  const handleCreateCustomGift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profileDoc || !videoFile) {
      showToast('Please select an 8–10 second HD video first.', 'error');
      return;
    }
    const cleanName = customName.trim().slice(0, 50);
    if (cleanName.length < 2) {
      showToast('Enter a gift name (at least 2 characters).', 'error');
      return;
    }
    const price = Math.floor(Number(customPrice));
    if (!Number.isFinite(price) || price < CUSTOM_VIDEO_GIFT_MIN_PRICE) {
      showToast(`Custom gift price must be at least ${CUSTOM_VIDEO_GIFT_MIN_PRICE.toLocaleString()} coins (1M).`, 'error');
      return;
    }
    if ((walletDoc?.coinBalance || 0) < CUSTOM_VIDEO_GIFT_CREATE_COST) {
      showToast(
        `Creating a custom HD video gift costs ${CUSTOM_VIDEO_GIFT_CREATE_COST.toLocaleString()} coins (10M).`,
        'error'
      );
      return;
    }

    setCreating(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('Not authenticated');
      const uploadRes = await fetch('/api/gifts/upload-video', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': videoFile.type || 'video/mp4',
        },
        body: videoFile,
      });
      const uploadJson = await uploadRes.json();
      if (!uploadRes.ok || !uploadJson.videoUrl) {
        throw new Error(uploadJson.error || 'Video upload failed.');
      }

      const giftId = makeSafeId('cgift');
      const txnId = makeSafeId('cgfee');
      await runTransaction(db, async (tx) => {
        const wRef = doc(db, 'wallets', firebaseUser.uid);
        const wSnap = await tx.get(wRef);
        if (!wSnap.exists()) throw new Error('Wallet not found.');
        const bal = Number(wSnap.data().coinBalance || 0);
        if (bal < CUSTOM_VIDEO_GIFT_CREATE_COST) {
          throw new Error('INSUFFICIENT_COINS');
        }
        tx.update(wRef, {
          coinBalance: bal - CUSTOM_VIDEO_GIFT_CREATE_COST,
          totalSpentCoins: Number(wSnap.data().totalSpentCoins || 0) + CUSTOM_VIDEO_GIFT_CREATE_COST,
          lastLedgerTxnId: txnId,
          updatedAt: serverTimestamp(),
        });
        tx.set(doc(db, 'gifts', giftId), {
          name: cleanName,
          priceCoins: price,
          animationType: 'universe',
          soundType: 'royal',
          isActive: true,
          sortOrder: 900,
          videoUrl: String(uploadJson.videoUrl),
          isCustom: true,
          createdBy: firebaseUser.uid,
          creatorName: profileDoc.fullName,
          expiresAtMs: Number(uploadJson.expiresAtMs || Date.now() + CUSTOM_VIDEO_GIFT_TTL_DAYS * 86400000),
          durationSec: videoDuration || 10,
          updatedAt: serverTimestamp(),
        });
      });

      await refreshCatalog();
      await refreshUserDocs();
      setCustomName('');
      setVideoFile(null);
      setVideoPreviewUrl('');
      setTab('gifts');
      showToast(
        `Custom HD video gift "${cleanName}" created! Active for ${CUSTOM_VIDEO_GIFT_TTL_DAYS} days.`,
        'success'
      );
    } catch (err) {
      if (err instanceof Error && err.message === 'INSUFFICIENT_COINS') {
        showToast('Not enough coins (10,000,000 required).', 'error');
      } else if (err instanceof Error) {
        showToast(err.message, 'error');
      } else {
        handleFirestoreError(err, OperationType.WRITE, 'gifts');
      }
    } finally {
      setCreating(false);
    }
  };

  return (
    <div dir="ltr" className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-lg p-5 sm:p-6 border border-slate-200 shadow-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900">
              Send Gift to {receiverName}
            </h3>
            <p className="text-xs text-slate-500 font-mono tabular-nums">
              Balance: {(walletDoc?.coinBalance || 0).toLocaleString()} coins
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="mt-3 grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100">
          <button
            type="button"
            onClick={() => setTab('gifts')}
            className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
              tab === 'gifts' ? 'bg-white text-purple-700 shadow-sm' : 'text-slate-500'
            }`}
          >
            <Gift className="w-3.5 h-3.5" />
            All Gifts ({activeGifts.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('custom')}
            className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
              tab === 'custom'
                ? 'bg-gradient-to-r from-purple-600 to-pink-600 text-white shadow-sm'
                : 'text-slate-500'
            }`}
          >
            <Clapperboard className="w-3.5 h-3.5" />
            Create Video Gift
          </button>
        </div>

        {tab === 'gifts' ? (
          activeGifts.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm text-slate-600">
                The virtual gift catalog has not been configured yet.
              </p>
              {isAdmin && (
                <button
                  type="button"
                  onClick={async () => {
                    await seedInitialCatalog();
                  }}
                  className="mt-4 px-4 py-2 rounded-xl bg-blue-700 text-white text-sm font-medium cursor-pointer"
                >
                  Initialize Default Gifts
                </button>
              )}
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-3 gap-2.5 overflow-y-auto pr-0.5 flex-1 max-h-[52vh]">
              {activeGifts.map((gift) => {
                const canAfford = (walletDoc?.coinBalance || 0) >= gift.priceCoins;
                const daysLeft = gift.expiresAtMs
                  ? Math.max(1, Math.ceil((gift.expiresAtMs - now) / 86400000))
                  : null;
                return (
                  <button
                    key={gift.id}
                    type="button"
                    disabled={sendingId !== null}
                    onClick={() => handleSend(gift)}
                    className={`relative p-2.5 rounded-2xl border text-center transition-all flex flex-col items-center cursor-pointer ${
                      gift.videoUrl
                        ? 'border-pink-300 bg-gradient-to-b from-purple-50 to-pink-50 hover:border-pink-500'
                        : canAfford
                        ? 'border-slate-200 hover:border-purple-500 hover:bg-purple-50/40'
                        : 'border-slate-100 opacity-65 hover:opacity-95'
                    }`}
                  >
                    {gift.videoUrl && (
                      <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-gradient-to-r from-pink-600 to-purple-600 text-white text-[8px] font-extrabold leading-none">
                        HD
                      </span>
                    )}
                    {gift.videoUrl ? (
                      <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-purple-600 to-pink-600 flex items-center justify-center text-white shadow">
                        <Film className="w-6 h-6" />
                      </div>
                    ) : (
                      <GiftArtwork type={gift.animationType} className="w-12 h-12" />
                    )}
                    <span className="mt-1.5 text-[11px] font-semibold text-slate-900 truncate w-full">
                      {gift.name}
                    </span>
                    <span className="mt-0.5 font-mono text-[10px] font-bold tabular-nums text-amber-700">
                      {sendingId === gift.id ? 'Sending...' : `${formatShortCoins(gift.priceCoins)} c`}
                    </span>
                    {daysLeft !== null && (
                      <span className="text-[8px] text-rose-600 font-semibold mt-0.5">
                        {daysLeft}d left
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )
        ) : (
          <form onSubmit={handleCreateCustomGift} className="mt-4 space-y-3 overflow-y-auto flex-1">
            <div className="rounded-xl bg-gradient-to-r from-purple-50 to-pink-50 border border-purple-200 p-3 text-xs text-purple-900 space-y-1">
              <p className="font-bold flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-pink-600" />
                Full HD Custom Video Gift
              </p>
              <p>• Creation Fee: <span className="font-mono font-bold">10,000,000 coins</span> (10M)</p>
              <p>• Gift Send Price: Minimum <span className="font-mono font-bold">1,000,000 coins</span> (1M)</p>
              <p>• Video: <span className="font-bold">8–10 seconds HD</span> · Plays full-screen in room</p>
              <p>• Auto-removes automatically after <span className="font-bold">60 days</span></p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Custom Gift Name
              </label>
              <input
                required
                maxLength={50}
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="e.g. Royal King Entry"
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Gift Price (Min 1,000,000 Coins)
              </label>
              <input
                type="number"
                required
                min={CUSTOM_VIDEO_GIFT_MIN_PRICE}
                max={100000000}
                value={customPrice}
                onChange={(e) => setCustomPrice(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-purple-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Upload 8–10s HD Video (MP4 / WebM / MOV, max 25MB)
              </label>
              <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-purple-300 bg-purple-50/40 hover:bg-purple-50 py-4 px-3 cursor-pointer">
                <Upload className="w-5 h-5 text-purple-600 mb-1" />
                <span className="text-xs font-semibold text-purple-800">
                  {videoFile ? `${videoFile.name} (${videoDuration}s)` : 'Choose HD Video'}
                </span>
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  onChange={handleVideoPick}
                  className="hidden"
                />
              </label>
              {videoPreviewUrl && (
                <video
                  src={videoPreviewUrl}
                  controls
                  playsInline
                  className="mt-2 w-full max-h-36 rounded-xl bg-black object-cover"
                />
              )}
            </div>

            <button
              type="submit"
              disabled={creating || !videoFile}
              className="w-full h-11 rounded-xl bg-gradient-to-r from-purple-600 via-fuchsia-600 to-pink-600 text-white text-sm font-extrabold disabled:opacity-50 cursor-pointer shadow-lg"
            >
              {creating ? 'Uploading HD Video...' : 'Create Gift (10,000,000 Coins)'}
            </button>
          </form>
        )}

        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
          <span className="text-[11px] text-slate-500">
            100K–1M Luxury Gifts &amp; Full HD Video Gifts
          </span>
          {onOpenWallet && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenWallet();
              }}
              className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
            >
              Recharge Coins
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
