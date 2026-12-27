import React, { useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  BadgeCheck,
  ChevronLeft,
  Coins,
  Copy,
  KeyRound,
  Link2,
  Lock,
  MessageCircle,
  Search,
  Send,
  Smartphone,
  Store,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { db, handleFirestoreError, makeSafeId, OperationType } from '../lib/firebase';
import { getLevelBadgeClasses } from '../lib/levels';
import type { ProfileDoc } from '../lib/types';
import { Avatar } from './Avatar';

interface SellerTransferDoc {
  id: string;
  sellerId: string;
  sellerName: string;
  recipientId: string;
  recipientName: string;
  amountCoins: number;
  note?: string;
  createdAt?: { toMillis?: () => number };
}

const COUNTRY_FLAGS: Record<string, string> = {
  Pakistan: '🇵🇰',
  PK: '🇵🇰',
  India: '🇮🇳',
  IN: '🇮🇳',
  UAE: '🇦🇪',
  AE: '🇦🇪',
  'United Arab Emirates': '🇦🇪',
  'Saudi Arabia': '🇸🇦',
  SA: '🇸🇦',
  UK: '🇬🇧',
  GB: '🇬🇧',
  'United Kingdom': '🇬🇧',
  USA: '🇺🇸',
  US: '🇺🇸',
  'United States': '🇺🇸',
  Canada: '🇨🇦',
  Turkey: '🇹🇷',
  Bangladesh: '🇧🇩',
  Malaysia: '🇲🇾',
};

function flagForCountry(country?: string): string {
  if (!country) return '🌍';
  return COUNTRY_FLAGS[country] || '🌍';
}

function sanitizeWhatsappUrl(raw?: string): string {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  return `https://wa.me/${digits}`;
}

const QUICK_SELLER_AMOUNTS = [
  { label: '1M', value: 1_000_000 },
  { label: '3M ($1)', value: 3_000_000 },
  { label: '6M ($2)', value: 6_000_000 },
  { label: '15M ($5)', value: 15_000_000 },
  { label: '30M ($10)', value: 30_000_000 },
];

export function CoinSellerAgentView({
  initialTab = 'list',
  onBack,
  onOpenChat,
}: {
  initialTab?: 'list' | 'dashboard';
  onBack?: () => void;
  onOpenChat: (peer: ProfileDoc) => void;
}) {
  const { firebaseUser, profileDoc, walletDoc, refreshUserDocs, wsSend, showToast } = useApp();

  const [tab, setTab] = useState<'list' | 'dashboard'>(initialTab);
  const [sellers, setSellers] = useState<ProfileDoc[]>([]);
  const [allProfiles, setAllProfiles] = useState<ProfileDoc[]>([]);
  const [loadingSellers, setLoadingSellers] = useState(true);

  // Seller Dashboard password state
  const [hasPassword, setHasPassword] = useState<boolean | null>(null);
  const [sellerUnlocked, setSellerUnlocked] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem('hms_seller_unlocked') === '1';
    } catch {
      return false;
    }
  });
  const [pwdInput, setPwdInput] = useState('');
  const [pwdConfirm, setPwdConfirm] = useState('');
  const [currentPwdForChange, setCurrentPwdForChange] = useState('');
  const [showChangePwd, setShowChangePwd] = useState(false);
  const [pwdError, setPwdError] = useState('');
  const [pwdBusy, setPwdBusy] = useState(false);

  // Transfer coins state
  const [recipientQuery, setRecipientQuery] = useState('');
  const [selectedRecipient, setSelectedRecipient] = useState<ProfileDoc | null>(null);
  const [amountCoins, setAmountCoins] = useState<number>(3_000_000);
  const [transferNote, setTransferNote] = useState('');
  const [transferring, setTransferring] = useState(false);
  const [myTransfers, setMyTransfers] = useState<SellerTransferDoc[]>([]);

  const loadSellers = async () => {
    if (!firebaseUser) return;
    setLoadingSellers(true);
    try {
      const [sellersSnap, discoverySnap] = await Promise.all([
        getDocs(query(collection(db, 'profiles'), where('isCoinSeller', '==', true), limit(60))),
        getDocs(query(collection(db, 'profiles'), where('showInDiscovery', '==', true), limit(120))),
      ]);
      const sellerList = sellersSnap.docs.map((d) => d.data() as ProfileDoc);
      const discoveryList = discoverySnap.docs.map((d) => d.data() as ProfileDoc);
      const merged = new Map<string, ProfileDoc>();
      for (const p of [...sellerList, ...discoveryList]) {
        if (p?.uid) merged.set(p.uid, p);
      }
      setSellers(sellerList);
      setAllProfiles(Array.from(merged.values()));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'profiles');
    } finally {
      setLoadingSellers(false);
    }
  };

  const loadTransfers = async () => {
    if (!firebaseUser || !profileDoc?.isCoinSeller) return;
    try {
      const snap = await getDocs(
        query(
          collection(db, 'seller_transfers'),
          where('sellerId', '==', firebaseUser.uid),
          limit(30)
        )
      );
      setMyTransfers(
        snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<SellerTransferDoc, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
      );
    } catch {
      // ignore if index/rules warming
    }
  };

  const checkPasswordStatus = async () => {
    if (!firebaseUser) return;
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/seller/password-status', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { hasPassword: boolean };
        setHasPassword(Boolean(data.hasPassword));
      } else {
        setHasPassword(false);
      }
    } catch {
      setHasPassword(false);
    }
  };

  useEffect(() => {
    loadSellers();
    checkPasswordStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser]);

  useEffect(() => {
    if (tab === 'dashboard') {
      void refreshUserDocs();
    }
    if (tab === 'dashboard' && sellerUnlocked && profileDoc?.isCoinSeller) {
      loadTransfers();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, sellerUnlocked, profileDoc?.isCoinSeller]);

  const copyText = (value: string, label: string) => {
    navigator.clipboard?.writeText(value);
    showToast(`${label} copied!`, 'success');
  };

  const handleSetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setPwdError('');
    if (pwdInput.trim().length < 4) {
      setPwdError('Password must be at least 4 characters.');
      return;
    }
    if (!showChangePwd && pwdInput !== pwdConfirm) {
      setPwdError('Passwords do not match.');
      return;
    }
    setPwdBusy(true);
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/seller/set-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          password: pwdInput.trim(),
          ...(hasPassword ? { currentPassword: currentPwdForChange.trim() } : {}),
        }),
      });
      const data = await res.json().catch(() => ({ ok: false }));
      if (!res.ok || !data.ok) {
        setPwdError(data.error || 'Could not save seller password.');
        return;
      }
      setHasPassword(true);
      setSellerUnlocked(true);
      setShowChangePwd(false);
      setPwdInput('');
      setPwdConfirm('');
      setCurrentPwdForChange('');
      try {
        window.sessionStorage.setItem('hms_seller_unlocked', '1');
      } catch {
        // ignore
      }
      showToast('Seller Dashboard password saved & unlocked!', 'success');
    } catch {
      setPwdError('Network error saving password.');
    } finally {
      setPwdBusy(false);
    }
  };

  const handleUnlockSeller = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !pwdInput.trim()) return;
    setPwdError('');
    setPwdBusy(true);
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/seller/verify-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ password: pwdInput.trim() }),
      });
      const data = await res.json().catch(() => ({ ok: false }));
      if (!res.ok || !data.ok) {
        setPwdError(data.error || 'Incorrect seller password.');
        return;
      }
      setSellerUnlocked(true);
      setPwdInput('');
      try {
        window.sessionStorage.setItem('hms_seller_unlocked', '1');
      } catch {
        // ignore
      }
      showToast('Seller Dashboard unlocked!', 'success');
    } catch {
      setPwdError('Could not verify seller password.');
    } finally {
      setPwdBusy(false);
    }
  };

  const handleFindRecipient = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const raw = recipientQuery.trim();
    const q = raw.toLowerCase();
    if (!q) return;
    let found = allProfiles.find(
      (p) =>
        p.uniqueId?.toLowerCase() === q ||
        p.uid.toLowerCase() === q ||
        p.username?.toLowerCase() === q ||
        p.fullName?.toLowerCase().includes(q)
    );
    if (!found && profileDoc && (
      profileDoc.uniqueId?.toLowerCase() === q ||
      profileDoc.uid.toLowerCase() === q ||
      profileDoc.username?.toLowerCase() === q ||
      profileDoc.fullName?.toLowerCase().includes(q)
    )) {
      found = profileDoc;
    }
    if (!found && firebaseUser) {
      try {
        const [byUnique, byUid] = await Promise.all([
          getDocs(
            query(
              collection(db, 'profiles'),
              where('showInDiscovery', '==', true),
              where('uniqueId', '==', raw.toUpperCase()),
              limit(1)
            )
          ).catch(() => null),
          /^[a-zA-Z0-9_-]{1,128}$/.test(raw)
            ? getDoc(doc(db, 'profiles', raw)).catch(() => null)
            : Promise.resolve(null),
        ]);
        const remote =
          (byUnique?.docs?.[0]?.data() as ProfileDoc | undefined) ||
          (byUid?.exists() ? (byUid.data() as ProfileDoc) : undefined);
        if (remote) {
          found = remote;
        }
      } catch {
        // ignore lookup failure
      }
    }
    if (!found) {
      setSelectedRecipient(null);
      showToast('No verified user found matching that ID or name.', 'error');
      return;
    }
    setSelectedRecipient(found);
    showToast(`ID Verified: ${found.fullName} (${found.uniqueId})`, 'success');
  };

  const handleSellerTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profileDoc || !selectedRecipient) return;
    if (!profileDoc.isCoinSeller) {
      showToast('Only approved Offline Coin Sellers can transfer coins.', 'error');
      return;
    }
    const amt = Math.floor(Number(amountCoins));
    if (!Number.isFinite(amt) || amt < 1) {
      showToast('Enter a valid coin amount.', 'error');
      return;
    }
    if ((walletDoc?.coinBalance || 0) < amt) {
      showToast('Insufficient coin balance in your seller wallet.', 'error');
      return;
    }
    setTransferring(true);
    const txnId = makeSafeId('slr');
    const notifId = makeSafeId('ntf');
    try {
      const isSelfTransfer = selectedRecipient.uid === firebaseUser.uid;
      await runTransaction(db, async (tx) => {
        const sellerWalletRef = doc(db, 'wallets', firebaseUser.uid);
        const sellerProfRef = doc(db, 'profiles', firebaseUser.uid);

        const sSnap = await tx.get(sellerWalletRef);
        const sProfSnap = await tx.get(sellerProfRef);
        if (!sSnap.exists()) throw new Error('Seller wallet not found.');

        const sellerBal = Number(sSnap.data().coinBalance || 0);
        if (sellerBal < amt) throw new Error('INSUFFICIENT_COINS');

        const sellerOrders = Number(sProfSnap.data()?.sellerOrdersCount || 0);

        if (isSelfTransfer) {
          // Self-transfer records ledger + receipt without double-writing or inflating balance
          tx.set(doc(db, 'seller_transfers', txnId), {
            sellerId: firebaseUser.uid,
            sellerName: profileDoc.fullName,
            recipientId: selectedRecipient.uid,
            recipientName: selectedRecipient.fullName,
            amountCoins: amt,
            ...(transferNote.trim() ? { note: transferNote.trim().slice(0, 160) } : { note: 'Self transfer' }),
            createdAt: serverTimestamp(),
          });

          if (sProfSnap.exists()) {
            tx.update(sellerProfRef, {
              sellerOrdersCount: sellerOrders + 1,
              updatedAt: serverTimestamp(),
            });
          }

          tx.set(doc(db, 'notifications', notifId), {
            userId: selectedRecipient.uid,
            type: 'official',
            title: 'HUMSAFAR Official · Self Transfer Recorded',
            body: `Self-transfer of ${amt.toLocaleString()} coins verified on your Seller ID (${profileDoc.uniqueId}). Net wallet balance unchanged (${sellerBal.toLocaleString()} coins).${
              transferNote.trim() ? ` Note: ${transferNote.trim()}` : ''
            }`,
            refId: txnId,
            isRead: false,
            createdAt: serverTimestamp(),
          });
          return;
        }

        const buyerWalletRef = doc(db, 'wallets', selectedRecipient.uid);
        const bSnap = await tx.get(buyerWalletRef);
        if (!bSnap.exists()) throw new Error('Recipient wallet not found.');

        const buyerBal = Number(bSnap.data().coinBalance || 0);
        const buyerRecharged = Number(bSnap.data().totalRechargedCoins || 0);
        const sellerSpent = Number(sSnap.data().totalSpentCoins || 0);
        const nextSellerBal = Math.max(0, sellerBal - amt);

        tx.set(doc(db, 'seller_transfers', txnId), {
          sellerId: firebaseUser.uid,
          sellerName: profileDoc.fullName,
          recipientId: selectedRecipient.uid,
          recipientName: selectedRecipient.fullName,
          amountCoins: amt,
          ...(transferNote.trim() ? { note: transferNote.trim().slice(0, 160) } : {}),
          createdAt: serverTimestamp(),
        });

        tx.update(sellerWalletRef, {
          coinBalance: nextSellerBal,
          totalSpentCoins: sellerSpent + amt,
          lastLedgerTxnId: txnId,
          updatedAt: serverTimestamp(),
        });

        tx.update(buyerWalletRef, {
          coinBalance: buyerBal + amt,
          totalRechargedCoins: buyerRecharged + amt,
          lastLedgerTxnId: txnId,
          updatedAt: serverTimestamp(),
        });

        if (sProfSnap.exists()) {
          const existingDisp = Number(sProfSnap.data()?.sellerBalanceDisplay);
          const nextDisp = Number.isFinite(existingDisp)
            ? Math.min(existingDisp, nextSellerBal)
            : nextSellerBal;
          tx.update(sellerProfRef, {
            sellerOrdersCount: sellerOrders + 1,
            sellerBalanceDisplay: Math.max(0, nextDisp),
            updatedAt: serverTimestamp(),
          });
        }

        tx.set(doc(db, 'notifications', notifId), {
          userId: selectedRecipient.uid,
          type: 'official',
          title: 'HUMSAFAR Official · Coins Added',
          body: `${amt.toLocaleString()} coins have been added to your wallet by Official Coin Seller ${profileDoc.fullName} (ID: ${profileDoc.uniqueId}).${
            transferNote.trim() ? ` Note: ${transferNote.trim()}` : ''
          }`,
          refId: txnId,
          isRead: false,
          createdAt: serverTimestamp(),
        });
      });

      // Notify recipient in real-time via WebSocket
      wsSend({
        type: 'notify:push',
        toUid: selectedRecipient.uid,
        title: 'HUMSAFAR Official · Coins Added',
        body: `+${amt.toLocaleString()} coins received from ${profileDoc.fullName}`,
      });

      // Best-effort direct Inbox conversation ping if desired
      await refreshUserDocs();
      await loadTransfers();
      await loadSellers();
      setTransferNote('');
      showToast(
        `Sent ${amt.toLocaleString()} coins to ${selectedRecipient.fullName}!`,
        'success'
      );
    } catch (err) {
      if (err instanceof Error && err.message === 'INSUFFICIENT_COINS') {
        showToast('Insufficient coin balance in your seller wallet.', 'error');
      } else {
        handleFirestoreError(err, OperationType.WRITE, `seller_transfers/${txnId}`);
      }
    } finally {
      setTransferring(false);
    }
  };

  const quickSendSellerMessage = async (peer: ProfileDoc, text: string) => {
    if (!firebaseUser || !profileDoc) return;
    const convId = [firebaseUser.uid, peer.uid].sort().join('_').replace(/[^a-zA-Z0-9_-]/g, '');
    const [participantA, participantB] = [firebaseUser.uid, peer.uid].sort();
    try {
      const convRef = doc(db, 'conversations', convId);
      const convSnap = await getDoc(convRef);
      if (!convSnap.exists()) {
        await setDoc(convRef, {
          participantA,
          participantB,
          lastMessageText: text.slice(0, 200),
          lastSenderId: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // opening chat still works
    }
    onOpenChat(peer);
  };

  return (
    <div dir="ltr" className="min-h-[78vh] bg-[#130a26] text-white rounded-3xl overflow-hidden shadow-2xl border border-white/10 text-left">
      {/* Top Bar */}
      <div className="px-3 pt-4 pb-3 bg-[#190e33] border-b border-white/10 flex items-center justify-between">
        <button
          type="button"
          onClick={() => onBack?.()}
          aria-label="Back"
          className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5 text-white" />
        </button>
        <h1 className="font-display text-base sm:text-lg font-bold text-white">
          Offline Coin Seller Agent
        </h1>
        <div className="w-9" />
      </div>

      {/* Segmented Toggle */}
      <div className="px-3.5 py-3 bg-[#160d2c] grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => setTab('list')}
          className={`h-10 rounded-full text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            tab === 'list'
              ? 'bg-gradient-to-r from-[#8b2cff] via-[#a82dff] to-[#c026d3] text-white shadow-md'
              : 'bg-[#221540] border border-white/10 text-slate-200 hover:bg-[#2b1a50]'
          }`}
        >
          <Store className="w-4 h-4" />
          Coin Seller List ({sellers.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('dashboard')}
          className={`h-10 rounded-full text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            tab === 'dashboard'
              ? 'bg-gradient-to-r from-[#8b2cff] via-[#a82dff] to-[#c026d3] text-white shadow-md'
              : 'bg-[#221540] border border-white/10 text-slate-200 hover:bg-[#2b1a50]'
          }`}
        >
          <Link2 className="w-4 h-4" />
          Seller Dashboard
        </button>
      </div>

      {/* Advisory Strip */}
      <div className="bg-amber-500/15 px-4 py-2.5 border-y border-amber-400/25">
        <p className="text-xs font-medium text-amber-200 leading-snug">
          Consult the official agent for free, and buy coins with more discounts · Official Rate:{' '}
          <span className="font-bold text-amber-300">$1 = 3,000,000 Coins</span>
        </p>
      </div>

      {/* TAB 1: COIN SELLER LIST */}
      {tab === 'list' ? (
        <div className="divide-y divide-white/10 bg-[#130a26]">
          {loadingSellers ? (
            <div className="p-8 text-center text-xs text-slate-400">
              Loading verified coin sellers...
            </div>
          ) : sellers.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Store className="w-10 h-10 text-amber-400 mx-auto" />
              <p className="text-sm font-semibold text-white">No offline coin sellers listed yet</p>
              <p className="text-xs text-slate-400">
                When Admin transfers coins to a seller ID or assigns them in Admin Panel, they appear here automatically.
              </p>
            </div>
          ) : (
            sellers.map((s) => {
              const waUrl = sanitizeWhatsappUrl(s.sellerWhatsapp);
              const orders = s.sellerOrdersCount ?? 0;
              const bal = s.sellerBalanceDisplay ?? 0;
              return (
                <div
                  key={s.uid}
                  className="px-4 py-4 flex items-center justify-between gap-3 bg-[#130a26] hover:bg-[#1a1030]"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <Avatar
                      src={s.photoURL}
                      name={s.fullName}
                      size="md"
                      frameId={s.equippedFrame}
                      online={Boolean(s.isOnline)}
                    />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-display text-sm sm:text-base font-bold text-white truncate">
                          {s.fullName}
                        </span>
                        <span className="text-sm" title={s.sellerCountry || s.country}>
                          {flagForCountry(s.sellerCountry || s.country)}
                        </span>
                        <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 text-slate-950 text-[9px] font-extrabold uppercase tracking-wide shadow-sm">
                          <BadgeCheck className="w-3 h-3" />
                          {s.sellerLabel || 'COIN SELLER'}
                        </span>
                      </div>

                      <p className="text-xs font-mono text-purple-200/80">
                        ID: {s.uniqueId || s.uid.slice(0, 8)}
                      </p>

                      <p className="text-[11px] text-slate-400 leading-snug">
                        {orders} orders have been dealt in the last 3 days
                      </p>

                      {bal > 0 && (
                        <p className="text-[11px] font-semibold text-amber-300 tabular-nums">
                          Balance {bal.toLocaleString()}+ coins
                        </p>
                      )}

                      {s.sellerWhatsapp && (
                        <div className="flex items-center gap-1.5 pt-0.5">
                          <span className="text-xs font-semibold text-slate-200 truncate">
                            Whatsapp: {s.sellerWhatsapp}
                          </span>
                          <button
                            type="button"
                            aria-label="Copy WhatsApp number"
                            onClick={() => copyText(s.sellerWhatsapp || '', 'WhatsApp number')}
                            className="p-0.5 text-slate-400 hover:text-white cursor-pointer shrink-0"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 shrink-0 w-[104px]">
                    <button
                      type="button"
                      onClick={() => quickSendSellerMessage(s, 'Hello! I want to buy coins.')}
                      className="w-full h-8 rounded-full bg-gradient-to-r from-[#8b3dff] to-[#c026d3] hover:brightness-110 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      Chat
                    </button>
                    {waUrl ? (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full h-8 rounded-full bg-[#1976f2] hover:bg-[#1565d8] text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm"
                      >
                        <Smartphone className="w-3.5 h-3.5" />
                        WhatsApp
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => copyText(s.uniqueId || '', 'Seller ID')}
                        className="w-full h-8 rounded-full bg-[#1976f2] hover:bg-[#1565d8] text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Copy ID
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        /* TAB 2: SELLER DASHBOARD */
        <div className="p-4 sm:p-6 space-y-5 bg-[#130a26] min-h-[55vh]">
          {!profileDoc?.isCoinSeller ? (
            <div className="rounded-2xl bg-[#1b1033] border border-amber-400/30 p-6 text-center space-y-2.5">
              <Store className="w-10 h-10 text-amber-400 mx-auto" />
              <h2 className="font-display text-base font-bold text-white">
                Seller Dashboard Locked
              </h2>
              <p className="text-xs text-slate-300 max-w-sm mx-auto">
                Your ID ({profileDoc?.uniqueId}) is not currently listed as an Official Offline Coin Seller. Ask the Super Admin to transfer seller stock or assign the <span className="font-bold text-amber-300">COIN SELLER</span> tag in the Admin Panel.
              </p>
            </div>
          ) : !sellerUnlocked || showChangePwd ? (
            <div className="max-w-sm mx-auto rounded-3xl bg-[#1b1033] border border-purple-400/30 p-6 shadow-xl space-y-4">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-purple-600 to-pink-600 flex items-center justify-center text-white">
                {hasPassword && !showChangePwd ? (
                  <Lock className="w-5 h-5" />
                ) : (
                  <KeyRound className="w-5 h-5" />
                )}
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-white">
                  {showChangePwd
                    ? 'Change Seller Password'
                    : hasPassword
                    ? 'Unlock Seller Dashboard'
                    : 'Set Your Seller Password'}
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  {showChangePwd
                    ? 'Update the password protecting your coin transfers.'
                    : hasPassword
                    ? 'Enter your seller password to transfer coins and view orders.'
                    : 'Create a private password (4+ chars) to protect your Offline Coin Seller Dashboard.'}
                </p>
              </div>

              {hasPassword === null ? (
                <p className="text-xs text-slate-400">Checking password status...</p>
              ) : hasPassword && !showChangePwd ? (
                <form onSubmit={handleUnlockSeller} className="space-y-3">
                  <input
                    type="password"
                    required
                    value={pwdInput}
                    onChange={(e) => setPwdInput(e.target.value)}
                    placeholder="Enter seller password"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#221540] border border-white/15 text-sm text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                  {pwdError && <p className="text-xs text-rose-400 font-medium">{pwdError}</p>}
                  <button
                    type="submit"
                    disabled={pwdBusy}
                    className="w-full h-11 rounded-xl bg-gradient-to-r from-[#8b2cff] to-[#c026d3] text-white text-sm font-bold disabled:opacity-60 cursor-pointer"
                  >
                    {pwdBusy ? 'Verifying...' : 'Unlock Seller Dashboard'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleSetPassword} className="space-y-3">
                  {hasPassword && (
                    <input
                      type="password"
                      required
                      value={currentPwdForChange}
                      onChange={(e) => setCurrentPwdForChange(e.target.value)}
                      placeholder="Current seller password"
                      className="w-full h-10 px-3.5 rounded-xl bg-[#221540] border border-white/15 text-xs text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-purple-500"
                    />
                  )}
                  <input
                    type="password"
                    required
                    minLength={4}
                    maxLength={64}
                    value={pwdInput}
                    onChange={(e) => setPwdInput(e.target.value)}
                    placeholder="New seller password (min 4 chars)"
                    className="w-full h-10 px-3.5 rounded-xl bg-[#221540] border border-white/15 text-xs text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                  {!showChangePwd && (
                    <input
                      type="password"
                      required
                      minLength={4}
                      maxLength={64}
                      value={pwdConfirm}
                      onChange={(e) => setPwdConfirm(e.target.value)}
                      placeholder="Confirm seller password"
                      className="w-full h-10 px-3.5 rounded-xl bg-[#221540] border border-white/15 text-xs text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-purple-500"
                    />
                  )}
                  {pwdError && <p className="text-xs text-rose-400 font-medium">{pwdError}</p>}
                  <div className="flex gap-2">
                    {showChangePwd && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowChangePwd(false);
                          setPwdError('');
                        }}
                        className="px-4 h-10 rounded-xl border border-white/15 text-xs font-semibold text-slate-200 hover:bg-white/10 cursor-pointer"
                      >
                        Cancel
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={pwdBusy}
                      className="flex-1 h-10 rounded-xl bg-gradient-to-r from-[#8b2cff] to-[#c026d3] text-white text-xs font-bold disabled:opacity-60 cursor-pointer"
                    >
                      {pwdBusy ? 'Saving...' : 'Save Password'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          ) : (
            /* Unlocked Seller Console */
            <div className="space-y-5">
              {/* Seller Balance Card */}
              <div className="rounded-2xl bg-gradient-to-r from-[#5b21b6] via-[#86198f] to-[#be185d] text-white p-5 flex flex-wrap items-center justify-between gap-4 shadow-lg border border-white/15">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full bg-gradient-to-r from-amber-300 to-yellow-500 text-slate-950 text-[9px] font-extrabold uppercase">
                      {profileDoc.sellerLabel || 'COIN SELLER'}
                    </span>
                    <span className="text-[11px] font-mono text-white/85">
                      ID: {profileDoc.uniqueId}
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-2xl sm:text-3xl font-extrabold tabular-nums text-amber-200">
                    {(walletDoc?.coinBalance || 0).toLocaleString()}
                  </p>
                  <p className="text-[11px] text-white/85">
                    Available Stock · ≈ $
                    {((walletDoc?.coinBalance || 0) / 3_000_000).toFixed(2)} USD ($1 = 3M Coins)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowChangePwd(true);
                    setPwdError('');
                  }}
                  className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Change Password
                </button>
              </div>

              {/* Transfer Coins to User ID Form */}
              <div className="rounded-2xl bg-[#1b1033] border border-white/10 p-4 sm:p-5 space-y-4">
                <div>
                  <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                    <Coins className="w-5 h-5 text-amber-400" />
                    Transfer Coins to User ID
                  </h3>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Enter any user ID (including your own Seller ID). Coins are deducted from your stock and a{' '}
                    <span className="font-semibold text-amber-300">HUMSAFAR Official</span> message is sent to the Inbox.
                  </p>
                </div>

                <form onSubmit={handleFindRecipient} className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={recipientQuery}
                      onChange={(e) => setRecipientQuery(e.target.value)}
                      placeholder="HMS-XXXXXX, username, or name"
                      className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#221540] border border-white/15 text-xs text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-pink-500/40"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-4 h-10 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    Verify ID
                  </button>
                </form>

                {selectedRecipient && (
                  <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/10 p-4 space-y-3">
                    <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500 text-slate-950 text-[10px] font-bold">
                      <BadgeCheck className="w-3.5 h-3.5" /> ID Verified · Ready to Transfer Coins
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar
                          src={selectedRecipient.photoURL}
                          name={selectedRecipient.fullName}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="text-sm font-bold text-white truncate">
                              {selectedRecipient.fullName}
                            </p>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${getLevelBadgeClasses(
                                selectedRecipient.level ?? 0
                              )}`}
                            >
                              Lv.{selectedRecipient.level ?? 0}
                            </span>
                          </div>
                          <p className="text-[11px] font-mono text-emerald-200/80">
                            ID: {selectedRecipient.uniqueId}
                            {selectedRecipient.uid === firebaseUser?.uid ? ' (Your ID)' : ''}
                          </p>
                        </div>
                      </div>
                      {selectedRecipient.uid !== firebaseUser?.uid && (
                        <button
                          type="button"
                          onClick={() => onOpenChat(selectedRecipient)}
                          className="px-3 py-1.5 rounded-full bg-gradient-to-r from-[#8b3dff] to-[#c026d3] text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          Inbox Msg
                        </button>
                      )}
                    </div>

                    <form onSubmit={handleSellerTransfer} className="space-y-3 pt-2 border-t border-white/10">
                      <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                        {QUICK_SELLER_AMOUNTS.map((item) => (
                          <button
                            key={item.value}
                            type="button"
                            onClick={() => setAmountCoins(item.value)}
                            className={`py-1.5 rounded-lg text-[10px] font-mono font-bold border cursor-pointer ${
                              amountCoins === item.value
                                ? 'bg-gradient-to-r from-purple-600 to-pink-600 border-pink-400/50 text-white'
                                : 'bg-[#221540] border-white/15 text-slate-200'
                            }`}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                      <input
                        type="number"
                        min={1}
                        required
                        value={amountCoins}
                        onChange={(e) => setAmountCoins(Number(e.target.value))}
                        className="w-full h-10 px-3 rounded-xl bg-[#221540] border border-white/15 font-mono text-sm text-white"
                      />
                      <input
                        value={transferNote}
                        onChange={(e) => setTransferNote(e.target.value)}
                        maxLength={160}
                        placeholder="Optional note (e.g. Paid via JazzCash)"
                        className="w-full h-10 px-3 rounded-xl bg-[#221540] border border-white/15 text-xs text-white placeholder-slate-400"
                      />
                      <button
                        type="submit"
                        disabled={transferring}
                        className="w-full h-11 rounded-xl bg-gradient-to-r from-[#8b2cff] to-[#c026d3] text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                      >
                        <Send className="w-4 h-4" />
                        {transferring
                          ? 'Transferring...'
                          : `Send ${Number(amountCoins || 0).toLocaleString()} Coins`}
                      </button>
                    </form>
                  </div>
                )}
              </div>

              {/* Recent Seller Transfers */}
              <div className="rounded-2xl bg-[#1b1033] border border-white/10 overflow-hidden">
                <div className="px-4 py-3 border-b border-white/10 text-xs font-bold text-white">
                  Recent Seller Transfers ({myTransfers.length})
                </div>
                {myTransfers.length === 0 ? (
                  <p className="p-5 text-center text-xs text-slate-400">
                    No coin transfers sent yet.
                  </p>
                ) : (
                  <div className="divide-y divide-white/10">
                    {myTransfers.map((tr) => (
                      <div
                        key={tr.id}
                        className="px-4 py-2.5 flex items-center justify-between text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-white truncate">
                            To {tr.recipientName}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {tr.note || tr.id}
                          </p>
                        </div>
                        <span className="font-mono font-bold text-emerald-400 tabular-nums shrink-0">
                          +{tr.amountCoins.toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
