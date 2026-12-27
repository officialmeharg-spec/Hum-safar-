import { useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { Check, ChevronLeft, Copy, Crown, Gift, Hash, HelpCircle, RefreshCw, Share2, ShoppingBag, Sparkles, UserPlus } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { CUSTOM_4DIGIT_ID_COST } from '../lib/catalog';
import { db, handleFirestoreError, makeSafeId, OperationType } from '../lib/firebase';
import {
  STORE_ENTRIES,
  STORE_FRAMES,
  SVIP_TIERS,
  type StoreCatalogItem,
} from '../lib/store';
import type { InventoryItemDoc } from '../lib/types';
import { Avatar } from './Avatar';

export function StoreAndSvipView({
  initialTab = 'frames',
  onOpenWallet,
}: {
  initialTab?: 'frames' | 'entries' | 'svip' | 'custom_id' | 'backpack';
  onOpenWallet: () => void;
}) {
  const { firebaseUser, profileDoc, walletDoc, refreshUserDocs, showToast } = useApp();
  const [subTab, setSubTab] = useState<'frames' | 'entries' | 'svip' | 'custom_id' | 'backpack'>(initialTab);
  const [ownedIds, setOwnedIds] = useState<Set<string>>(new Set());
  const [inventory, setInventory] = useState<InventoryItemDoc[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewEntry, setPreviewEntry] = useState<StoreCatalogItem | null>(null);

  // Custom 4-digit ID state
  const [desiredId, setDesiredId] = useState('');
  const [idAvailability, setIdAvailability] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [buyingId, setBuyingId] = useState(false);

  const checkCustomId = async () => {
    const clean = desiredId.replace(/\D/g, '').slice(0, 4);
    setDesiredId(clean);
    if (!/^\d{4}$/.test(clean)) {
      showToast('Enter exactly 4 digits (e.g. 1111, 7777, 0007).', 'error');
      return;
    }
    setIdAvailability('checking');
    try {
      const snap = await getDoc(doc(db, 'custom_id_claims', clean));
      setIdAvailability(snap.exists() ? 'taken' : 'available');
    } catch {
      setIdAvailability('idle');
    }
  };

  const buyCustomId = async () => {
    if (!firebaseUser) return;
    const clean = desiredId.replace(/\D/g, '').slice(0, 4);
    if (!/^\d{4}$/.test(clean)) {
      showToast('Enter exactly 4 digits (0000–9999).', 'error');
      return;
    }
    if ((walletDoc?.coinBalance || 0) < CUSTOM_4DIGIT_ID_COST) {
      showToast('You need 1,000,000 coins (1M) to buy a Custom 4-Digit ID.', 'error');
      return;
    }
    setBuyingId(true);
    const ledgerId = makeSafeId('cid');
    try {
      await runTransaction(db, async (tx) => {
        const claimRef = doc(db, 'custom_id_claims', clean);
        const claimSnap = await tx.get(claimRef);
        if (claimSnap.exists()) throw new Error('TAKEN');
        const wRef = doc(db, 'wallets', firebaseUser.uid);
        const wSnap = await tx.get(wRef);
        if (!wSnap.exists()) throw new Error('NO_WALLET');
        const bal = Number(wSnap.data().coinBalance || 0);
        if (bal < CUSTOM_4DIGIT_ID_COST) throw new Error('INSUFFICIENT');

        tx.set(claimRef, {
          customId: clean,
          ownerId: firebaseUser.uid,
          priceCoins: CUSTOM_4DIGIT_ID_COST,
          createdAt: serverTimestamp(),
        });
        tx.update(wRef, {
          coinBalance: bal - CUSTOM_4DIGIT_ID_COST,
          totalSpentCoins: Number(wSnap.data().totalSpentCoins || 0) + CUSTOM_4DIGIT_ID_COST,
          lastLedgerTxnId: ledgerId,
          updatedAt: serverTimestamp(),
        });
        tx.update(doc(db, 'users', firebaseUser.uid), {
          uniqueId: clean,
          updatedAt: serverTimestamp(),
        });
        tx.update(doc(db, 'profiles', firebaseUser.uid), {
          uniqueId: clean,
          updatedAt: serverTimestamp(),
        });
        tx.set(doc(db, 'notifications', makeSafeId('ntf')), {
          userId: firebaseUser.uid,
          type: 'official',
          title: 'HUMSAFAR Official · Custom ID Unlocked',
          body: `Congratulations! Your new VIP 4-digit ID (${clean}) is now active on your profile.`,
          isRead: false,
          createdAt: serverTimestamp(),
        });
      });
      await refreshUserDocs();
      setIdAvailability('taken');
      showToast(`VIP 4-Digit ID "${clean}" is now yours!`, 'success');
    } catch (err) {
      if (err instanceof Error && err.message === 'TAKEN') {
        setIdAvailability('taken');
        showToast('That 4-digit ID is already taken. Try another.', 'error');
      } else if (err instanceof Error && err.message === 'INSUFFICIENT') {
        showToast('Insufficient coins (1,000,000 required).', 'error');
      } else {
        handleFirestoreError(err, OperationType.WRITE, `custom_id_claims/${clean}`);
      }
    } finally {
      setBuyingId(false);
    }
  };

  useEffect(() => {
    setSubTab(initialTab);
  }, [initialTab]);

  const loadInventory = async () => {
    if (!firebaseUser) return;
    try {
      const snap = await getDocs(
        query(
          collection(db, 'user_inventory'),
          where('userId', '==', firebaseUser.uid),
          limit(100)
        )
      );
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<InventoryItemDoc, 'id'>),
      }));
      setInventory(list);
      setOwnedIds(new Set(list.map((i) => i.itemId)));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'user_inventory');
    }
  };

  useEffect(() => {
    loadInventory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser]);

  const handlePurchase = async (item: StoreCatalogItem) => {
    if (!firebaseUser) return;
    if (ownedIds.has(item.id)) {
      await handleEquip(item);
      return;
    }
    const bal = walletDoc?.coinBalance || 0;
    if (bal < item.priceCoins) {
      showToast('Not enough coins. Please recharge your wallet.', 'error');
      return;
    }

    setBusyId(item.id);
    const invId = `${firebaseUser.uid}_${item.id}`.replace(/[^a-zA-Z0-9_-]/g, '');
    const ledgerId = makeSafeId('stxn');
    try {
      await runTransaction(db, async (tx) => {
        const wRef = doc(db, 'wallets', firebaseUser.uid);
        const wSnap = await tx.get(wRef);
        if (!wSnap.exists()) throw new Error('Wallet not found.');
        const currentCoins = Number(wSnap.data().coinBalance || 0);
        if (currentCoins < item.priceCoins) throw new Error('INSUFFICIENT');

        tx.update(wRef, {
          coinBalance: currentCoins - item.priceCoins,
          totalSpentCoins: Number(wSnap.data().totalSpentCoins || 0) + item.priceCoins,
          lastLedgerTxnId: ledgerId,
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(db, 'user_inventory', invId), {
          userId: firebaseUser.uid,
          itemId: item.id,
          itemType: item.itemType,
          name: item.name,
          priceCoins: item.priceCoins,
          purchasedAt: serverTimestamp(),
        });

        const profileUpdate: Record<string, unknown> = { updatedAt: serverTimestamp() };
        if (item.itemType === 'frame') profileUpdate.equippedFrame = item.id;
        if (item.itemType === 'entry') profileUpdate.equippedEntry = item.id;
        if (item.itemType === 'svip' && item.svipLevel) profileUpdate.svipLevel = item.svipLevel;
        tx.update(doc(db, 'profiles', firebaseUser.uid), profileUpdate);
      });
      await loadInventory();
      await refreshUserDocs();
      showToast(`${item.name} unlocked and equipped!`, 'success');
    } catch (err) {
      if (err instanceof Error && err.message === 'INSUFFICIENT') {
        showToast('Insufficient coin balance.', 'error');
      } else {
        handleFirestoreError(err, OperationType.WRITE, `user_inventory/${invId}`);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleEquip = async (item: StoreCatalogItem) => {
    if (!firebaseUser) return;
    setBusyId(item.id);
    try {
      const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (item.itemType === 'frame') {
        updates.equippedFrame = profileDoc?.equippedFrame === item.id ? '' : item.id;
      } else if (item.itemType === 'entry') {
        updates.equippedEntry = profileDoc?.equippedEntry === item.id ? '' : item.id;
      } else if (item.itemType === 'svip' && item.svipLevel) {
        updates.svipLevel = item.svipLevel;
      }
      await updateDoc(doc(db, 'profiles', firebaseUser.uid), updates);
      await refreshUserDocs();
      showToast(
        item.itemType === 'frame'
          ? profileDoc?.equippedFrame === item.id
            ? 'Frame unequipped.'
            : `${item.name} equipped!`
          : item.itemType === 'entry'
          ? profileDoc?.equippedEntry === item.id
            ? 'Entry effect unequipped.'
            : `${item.name} equipped!`
          : `${item.name} active!`,
        'success'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `profiles/${firebaseUser.uid}`);
    } finally {
      setBusyId(null);
    }
  };

  const renderCard = (item: StoreCatalogItem) => {
    const owned = ownedIds.has(item.id);
    const equipped =
      (item.itemType === 'frame' && profileDoc?.equippedFrame === item.id) ||
      (item.itemType === 'entry' && profileDoc?.equippedEntry === item.id) ||
      (item.itemType === 'svip' && profileDoc?.svipLevel === item.svipLevel);

    return (
      <article
        key={item.id}
        className="rounded-2xl bg-[#1a1130] border border-white/10 p-4 flex flex-col justify-between gap-4"
      >
        <div>
          <div className="flex items-center justify-center h-28 rounded-xl bg-[#0e081f] relative overflow-hidden">
            {item.itemType === 'frame' ? (
              <Avatar
                src={profileDoc?.photoURL}
                name={profileDoc?.fullName || 'You'}
                size="lg"
                frameId={item.id}
              />
            ) : (
              <div
                className={`w-full h-full bg-gradient-to-r ${item.accentGradient} flex flex-col items-center justify-center text-white px-3 text-center`}
              >
                {item.itemType === 'svip' ? (
                  <Crown className="w-8 h-8 mb-1 text-amber-200" />
                ) : (
                  <Sparkles className="w-8 h-8 mb-1 text-white" />
                )}
                <span className="text-xs font-semibold tracking-wide">
                  {item.badgeText || `VIP ${item.svipLevel}`}
                </span>
              </div>
            )}
          </div>

          <h3 className="mt-3 text-sm font-semibold text-white">{item.name}</h3>
          <p className="mt-1 text-xs text-slate-300 leading-relaxed">{item.description}</p>
        </div>

        <div className="space-y-2">
          {item.itemType === 'entry' && (
            <button
              type="button"
              onClick={() => {
                setPreviewEntry(item);
                window.setTimeout(() => setPreviewEntry(null), 3500);
              }}
              className="w-full py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-medium text-slate-200 cursor-pointer"
            >
              Preview Entry Effect
            </button>
          )}

          <button
            type="button"
            disabled={busyId !== null}
            onClick={() => handlePurchase(item)}
            className={`w-full h-10 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              equipped
                ? 'bg-emerald-600/25 border border-emerald-500/60 text-emerald-300'
                : owned
                ? 'bg-purple-600 hover:bg-purple-700 text-white'
                : 'bg-gradient-to-r from-pink-600 via-purple-600 to-blue-600 text-white hover:opacity-95'
            }`}
          >
            {busyId === item.id
              ? 'Processing...'
              : equipped
              ? 'Equipped (Tap to remove)'
              : owned
              ? 'Equip Now'
              : `${item.priceCoins.toLocaleString()} Coins`}
          </button>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-6">
      {/* Entry Effect Live Preview */}
      {previewEntry && (
        <div className="fixed top-20 left-0 right-0 z-50 pointer-events-none flex justify-center px-4">
          <div
            className={`animate-entry-banner px-6 py-3 rounded-2xl bg-gradient-to-r ${previewEntry.accentGradient} text-white shadow-2xl border border-white/30 flex items-center gap-3`}
          >
            <Avatar
              src={profileDoc?.photoURL}
              name={profileDoc?.fullName || 'Member'}
              size="sm"
              frameId={profileDoc?.equippedFrame}
            />
            <div>
              <p className="text-xs font-bold">{profileDoc?.fullName || 'You'} entered the room</p>
              <p className="text-[11px] text-white/90">{previewEntry.name}</p>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2">
            <ShoppingBag className="w-6 h-6 text-pink-500" />
            HUMSAFAR Store &amp; VIP
          </h1>
          <p className="text-xs text-slate-300 mt-0.5">
            Avatar frames, room entry effects, and VIP prestige badges.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenWallet}
          className="px-4 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-mono font-semibold text-amber-300 tabular-nums cursor-pointer"
        >
          {(walletDoc?.coinBalance || 0).toLocaleString()} Coins +
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1.5 p-1 bg-[#160d2a] rounded-xl border border-white/10 overflow-x-auto">
        {(
          [
            ['frames', 'Avatar Frames'],
            ['entries', 'Entry Effects'],
            ['svip', 'VIP Center'],
            ['custom_id', 'Custom 4-Digit ID'],
            ['backpack', `Backpack (${inventory.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSubTab(key)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === key
                ? 'bg-gradient-to-r from-pink-600 to-purple-600 text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Grid */}
      {subTab === 'frames' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {STORE_FRAMES.map(renderCard)}
        </div>
      )}
      {subTab === 'entries' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {STORE_ENTRIES.map(renderCard)}
        </div>
      )}
      {subTab === 'svip' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {SVIP_TIERS.map(renderCard)}
        </div>
      )}
      {subTab === 'custom_id' && (
        <div className="max-w-lg rounded-3xl bg-gradient-to-br from-[#231244] via-[#1a0f33] to-[#120824] border border-amber-400/35 p-6 text-white space-y-5 shadow-2xl">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 text-[10px] font-extrabold uppercase">
                <Hash className="w-3 h-3" />
                VIP Unique ID
              </span>
              <h2 className="mt-2 font-display text-xl font-bold">Custom 4-Digit ID</h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Pick any available 4-digit ID (e.g. 1111, 7777, 0007). Price:{' '}
                <span className="font-mono font-bold text-amber-300">
                  {CUSTOM_4DIGIT_ID_COST.toLocaleString()} Coins
                </span>{' '}
                (1 Million).
              </p>
            </div>
            <div className="text-right shrink-0">
              <p className="text-[10px] text-slate-400">Your Current ID</p>
              <p className="font-mono text-sm font-bold text-sky-300">
                {profileDoc?.uniqueId}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              value={desiredId}
              onChange={(e) => {
                setDesiredId(e.target.value.replace(/\D/g, '').slice(0, 4));
                setIdAvailability('idle');
              }}
              maxLength={4}
              inputMode="numeric"
              placeholder="e.g. 7777"
              className="flex-1 h-12 px-4 rounded-xl bg-black/40 border border-white/20 text-lg font-mono font-extrabold tracking-[0.35em] text-amber-300 text-center focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
            <button
              type="button"
              onClick={checkCustomId}
              disabled={idAvailability === 'checking'}
              className="px-4 h-12 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold cursor-pointer"
            >
              {idAvailability === 'checking' ? 'Checking...' : 'Check'}
            </button>
          </div>

          {idAvailability === 'available' && (
            <p className="text-xs font-semibold text-emerald-400">
              ✅ ID &quot;{desiredId}&quot; is available! You can claim it now.
            </p>
          )}
          {idAvailability === 'taken' && (
            <p className="text-xs font-semibold text-rose-400">
              ❌ ID &quot;{desiredId}&quot; is already claimed. Try another 4-digit number.
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            {['1111', '2222', '5555', '7777', '9999', '0007', '1234', '8888'].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setDesiredId(preset);
                  setIdAvailability('idle');
                }}
                className="px-3 py-1 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 font-mono text-xs text-amber-200 cursor-pointer"
              >
                {preset}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={buyingId || desiredId.length !== 4}
            onClick={buyCustomId}
            className="w-full h-12 rounded-xl bg-gradient-to-r from-amber-400 via-orange-500 to-pink-500 text-slate-950 text-sm font-extrabold disabled:opacity-50 cursor-pointer shadow-lg"
          >
            {buyingId
              ? 'Activating Custom ID...'
              : `Buy Custom ID (${CUSTOM_4DIGIT_ID_COST.toLocaleString()} Coins)`}
          </button>
        </div>
      )}
      {subTab === 'backpack' && (
        inventory.length === 0 ? (
          <div className="rounded-2xl bg-[#1a1130] border border-white/10 p-10 text-center">
            <p className="text-sm font-medium text-white">Your Backpack is empty</p>
            <p className="text-xs text-slate-400 mt-1">
              Unlock Avatar Frames, Entry Effects, or VIP tiers from the Store to equip them.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {inventory.map((inv) => {
              const meta =
                [...STORE_FRAMES, ...STORE_ENTRIES, ...SVIP_TIERS].find(
                  (i) => i.id === inv.itemId
                ) || {
                  id: inv.itemId,
                  itemType: inv.itemType,
                  name: inv.name,
                  description: 'Unlocked item',
                  priceCoins: inv.priceCoins,
                  accentGradient: 'from-purple-600 to-indigo-800',
                };
              return renderCard(meta);
            })}
          </div>
        )
      )}
    </div>
  );
}

export function InviteView({ onBack }: { onBack?: () => void }) {
  const { profileDoc, showToast } = useApp();
  const [copied, setCopied] = useState(false);
  const [inviteTab, setInviteTab] = useState<'coins' | 'privileges'>('coins');
  const [countdown, setCountdown] = useState({ d: 4, h: 22, m: 21, s: 23 });

  useEffect(() => {
    const t = window.setInterval(() => {
      setCountdown((prev) => {
        let { d, h, m, s } = prev;
        if (s > 0) s -= 1;
        else {
          s = 59;
          if (m > 0) m -= 1;
          else {
            m = 59;
            if (h > 0) h -= 1;
            else {
              h = 23;
              if (d > 0) d -= 1;
            }
          }
        }
        return { d, h, m, s };
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, []);

  const inviteLink =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?ref=${encodeURIComponent(profileDoc?.uniqueId || 'HUMSAFAR')}`
      : '';

  const copy = (value: string, label: string) => {
    navigator.clipboard?.writeText(value);
    setCopied(true);
    showToast(`${label} copied!`, 'success');
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleShare = () => {
    if (navigator.share) {
      navigator
        .share({
          title: 'Join me on HUMSAFAR!',
          text: `Join HUMSAFAR with my ID ${profileDoc?.uniqueId} for Live Camera & Voice Party Rooms!`,
          url: inviteLink,
        })
        .catch(() => copy(inviteLink, 'Invite link'));
    } else {
      copy(inviteLink, 'Invite link');
    }
  };

  return (
    <div
      dir="ltr"
      className="max-w-md mx-auto rounded-3xl overflow-hidden shadow-2xl text-white relative text-left"
      style={{
        background:
          'radial-gradient(circle at 20% 10%, rgba(255,214,102,0.22), transparent 40%), repeating-linear-gradient(45deg, rgba(255,255,255,0.06) 0, rgba(255,255,255,0.06) 2px, transparent 2px, transparent 14px), linear-gradient(180deg, #ff7452 0%, #ff8c52 55%, #ffb35c 100%)',
      }}
    >
      {/* Top Bar */}
      <div className="px-4 pt-4 pb-2 flex items-center justify-between">
        <button
          type="button"
          onClick={() => onBack?.()}
          aria-label="Back"
          className="w-9 h-9 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5 text-white" />
        </button>
        <h1 className="font-display text-lg font-bold">Invite users</h1>
        <button
          type="button"
          onClick={() => showToast('Invite status refreshed.', 'info')}
          aria-label="Refresh"
          className="w-9 h-9 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center cursor-pointer"
        >
          <RefreshCw className="w-4 h-4 text-white" />
        </button>
      </div>

      {/* Segmented Pill Toggle */}
      <div className="px-6 mt-2">
        <div className="rounded-full bg-white p-1 grid grid-cols-2 shadow">
          <button
            type="button"
            onClick={() => setInviteTab('coins')}
            className={`py-2 rounded-full text-xs font-extrabold transition-all cursor-pointer ${
              inviteTab === 'coins'
                ? 'bg-gradient-to-r from-[#ffd018] to-[#ffb300] text-slate-900 shadow-sm'
                : 'text-[#8b4513]'
            }`}
          >
            7 Lakh Coins
          </button>
          <button
            type="button"
            onClick={() => setInviteTab('privileges')}
            className={`py-2 rounded-full text-xs font-extrabold transition-all cursor-pointer ${
              inviteTab === 'privileges'
                ? 'bg-gradient-to-r from-[#ffd018] to-[#ffb300] text-slate-900 shadow-sm'
                : 'text-[#8b4513]'
            }`}
          >
            Privileges
          </button>
        </div>
      </div>

      <div className="px-4 pt-4 pb-6 space-y-4">
        <div className="flex justify-end -mb-2">
          <HelpCircle className="w-5 h-5 text-white/90" />
        </div>

        {/* Teal Reward Banner */}
        <div className="rounded-3xl bg-gradient-to-r from-[#19c4b0] via-[#27d3b4] to-[#5eead4] p-4 shadow-lg border border-white/40 flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold text-emerald-50">Invite friend to create ID</p>
            <p className="font-display text-2xl font-extrabold leading-tight text-white">
              Earn<br />per ID
            </p>
          </div>
          <div className="text-right">
            <p className="font-display text-2xl font-extrabold text-[#fef08a] drop-shadow">
              7 Lakh
            </p>
            <p className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/25 text-xs font-bold text-slate-900 mt-0.5">
              700,000 Coins
            </p>
          </div>
        </div>

        {/* Gift Graphic Strip */}
        <div className="flex items-center justify-center gap-4 py-1">
          <span className="w-8 h-8 rounded-full bg-amber-300 border-2 border-yellow-100 flex items-center justify-center text-amber-800 shadow">
            <Crown className="w-4 h-4" />
          </span>
          <span className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-300 to-orange-500 border-2 border-rose-500 flex items-center justify-center shadow-lg">
            <Gift className="w-8 h-8 text-rose-600" />
          </span>
          <span className="w-8 h-8 rounded-full bg-amber-300 border-2 border-yellow-100 flex items-center justify-center text-amber-800 shadow">
            <Sparkles className="w-4 h-4" />
          </span>
        </div>

        {/* Event Cycle Countdown */}
        <div className="text-center space-y-2">
          <p className="text-xs font-bold text-[#612706]">Event cycle countdown</p>
          <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-[#5c2505]">
            <span className="px-2 py-1 rounded-lg bg-[#ff4b4b] text-white font-mono">
              {String(countdown.d).padStart(2, '0')}
            </span>
            <span>d</span>
            <span className="px-2 py-1 rounded-lg bg-[#ff4b4b] text-white font-mono">
              {String(countdown.h).padStart(2, '0')}
            </span>
            <span>Hour</span>
            <span className="px-2 py-1 rounded-lg bg-[#ff4b4b] text-white font-mono">
              {String(countdown.m).padStart(2, '0')}
            </span>
            <span>Min</span>
            <span className="px-2 py-1 rounded-lg bg-[#ff4b4b] text-white font-mono">
              {String(countdown.s).padStart(2, '0')}
            </span>
            <span>Sec</span>
          </div>
          <div className="rounded-full bg-black/10 border border-white/25 px-3 py-1.5 text-[11px] font-semibold text-[#5e2704] truncate">
            Get 700,000 Coins (7 Lakh) every time a friend creates a new ID!
          </div>
        </div>

        {inviteTab === 'coins' ? (
          <>
            {/* White User ID Card */}
            <div className="rounded-3xl bg-white text-slate-900 p-4 shadow-xl space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar
                    src={profileDoc?.photoURL}
                    name={profileDoc?.fullName || 'Member'}
                    size="sm"
                    frameId={profileDoc?.equippedFrame}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">
                      {profileDoc?.fullName}
                    </p>
                    <p className="font-mono text-sm font-extrabold text-orange-600">
                      ID: {profileDoc?.uniqueId}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => copy(profileDoc?.uniqueId || '', 'Invite ID')}
                  className="px-3 py-1.5 rounded-full bg-amber-50 hover:bg-amber-100 border border-amber-200 text-xs font-bold text-amber-800 flex items-center gap-1 cursor-pointer shrink-0"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  Copy
                </button>
              </div>

              <div className="rounded-2xl bg-[#fff8e6] border border-amber-200 px-3.5 py-2.5 flex items-center justify-between text-xs">
                <span className="font-semibold text-amber-950">Reward per new ID signup</span>
                <span className="font-mono font-extrabold text-amber-600">700,000 (7 Lakh)</span>
              </div>

              <p className="text-[11px] text-slate-500 leading-relaxed">
                Share your invite link below. When a friend opens your link and joins{' '}
                <span className="font-bold text-slate-700">HUMSAFAR</span> with a new ID, you receive{' '}
                <span className="font-semibold text-orange-600">700,000 Coins (7 Lakh)</span> directly in your account.
              </p>
            </div>

            {/* Personal Invite Link Card */}
            <button
              type="button"
              onClick={() => copy(inviteLink, 'Invite link')}
              className="w-full rounded-2xl bg-gradient-to-r from-[#ff7a18] to-[#ff5e14] p-3.5 text-center shadow-lg border border-white/25 cursor-pointer"
            >
              <p className="text-xs font-bold text-white">
                Your Personal Invite Link (ID: {profileDoc?.uniqueId})
              </p>
              <p className="mt-1 text-[11px] font-mono text-white/95 truncate">{inviteLink}</p>
            </button>
          </>
        ) : (
          <div className="rounded-3xl bg-white text-slate-900 p-5 shadow-xl space-y-3 text-xs">
            <h3 className="font-display text-sm font-bold text-slate-900">Invite Privileges</h3>
            <div className="space-y-2 text-slate-600">
              <p>• 700,000 Coins (7 Lakh) reward for every verified new member signup.</p>
              <p>• Rate reference: <span className="font-bold text-amber-600">$1 USD = 3,000,000 Coins</span>.</p>
              <p>• Extra bonus frames and VIP points when you invite 5+ friends.</p>
              <p>• Instant Official notification delivered straight to your HUMSAFAR Inbox.</p>
            </div>
          </div>
        )}

        {/* Bottom CTA */}
        <button
          type="button"
          onClick={handleShare}
          className="w-full h-12 rounded-full bg-gradient-to-r from-[#ff6a4f] via-[#ff8052] to-[#ff9b50] border border-white/40 text-white text-sm font-extrabold flex items-center justify-center gap-2 shadow-xl cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          Invite users
          <Share2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
