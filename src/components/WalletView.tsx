import { useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  AlertCircle,
  BadgeCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Info,
  Store,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { DEFAULT_COIN_PACKAGES } from '../lib/catalog';
import { db, handleFirestoreError, makeSafeId, OperationType } from '../lib/firebase';
import { formatMoney } from '../lib/i18n';
import type {
  CoinPackageDoc,
  CurrencyCode,
  GiftTransactionDoc,
  RechargeTransactionDoc,
} from '../lib/types';

function GoldStarCoin({ size = 72 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 80 80"
      fill="none"
      aria-hidden="true"
      className="drop-shadow-[0_6px_14px_rgba(217,119,6,0.45)]"
    >
      <circle cx="40" cy="40" r="36" fill="url(#gcOuter)" />
      <circle cx="40" cy="40" r="30" fill="url(#gcInner)" stroke="#fde68a" strokeWidth="2.5" />
      <circle cx="40" cy="40" r="24" fill="url(#gcFace)" stroke="#f59e0b" strokeWidth="1.5" />
      <path
        d="M40 23L44.6 33.4L56 34.4L47.3 41.8L49.9 53L40 47.1L30.1 53L32.7 41.8L24 34.4L35.4 33.4L40 23Z"
        fill="#f59e0b"
        stroke="#fef08a"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <defs>
        <linearGradient id="gcOuter" x1="10" y1="8" x2="70" y2="72" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fde047" />
          <stop offset="0.5" stopColor="#facc15" />
          <stop offset="1" stopColor="#d97706" />
        </linearGradient>
        <linearGradient id="gcInner" x1="16" y1="14" x2="64" y2="66" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fef08a" />
          <stop offset="1" stopColor="#eab308" />
        </linearGradient>
        <linearGradient id="gcFace" x1="20" y1="20" x2="60" y2="60" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fde047" />
          <stop offset="1" stopColor="#f59e0b" />
        </linearGradient>
      </defs>
    </svg>
  );
}

function CoinStackIcon({ tierIndex }: { tierIndex: number }) {
  const count = Math.min(4, Math.max(0, tierIndex));
  return (
    <div className="h-14 flex items-center justify-center relative select-none">
      {count === 0 && (
        <div className="flex items-end -space-x-2">
          <GoldStarCoin size={30} />
          <GoldStarCoin size={24} />
        </div>
      )}
      {count === 1 && (
        <div className="flex items-end -space-x-2.5">
          <GoldStarCoin size={28} />
          <div className="flex flex-col -space-y-4">
            <GoldStarCoin size={26} />
            <GoldStarCoin size={26} />
          </div>
        </div>
      )}
      {count === 2 && (
        <div className="flex items-end -space-x-2">
          <GoldStarCoin size={24} />
          <div className="flex flex-col -space-y-4.5">
            <GoldStarCoin size={26} />
            <GoldStarCoin size={26} />
            <GoldStarCoin size={26} />
          </div>
          <GoldStarCoin size={24} />
        </div>
      )}
      {count === 3 && (
        <div className="flex items-end -space-x-2.5">
          <div className="flex flex-col -space-y-4.5">
            <GoldStarCoin size={24} />
            <GoldStarCoin size={24} />
          </div>
          <div className="flex flex-col -space-y-5 z-10">
            <GoldStarCoin size={28} />
            <GoldStarCoin size={28} />
            <GoldStarCoin size={28} />
          </div>
          <GoldStarCoin size={26} />
        </div>
      )}
      {count >= 4 && (
        <div className="flex items-end -space-x-3">
          <div className="flex flex-col -space-y-4.5">
            <GoldStarCoin size={24} />
            <GoldStarCoin size={24} />
          </div>
          <div className="flex flex-col -space-y-5 z-10">
            <GoldStarCoin size={26} />
            <GoldStarCoin size={26} />
            <GoldStarCoin size={26} />
          </div>
          <div className="flex flex-col -space-y-5 z-20">
            <GoldStarCoin size={28} />
            <GoldStarCoin size={28} />
          </div>
          <GoldStarCoin size={24} />
        </div>
      )}
    </div>
  );
}

function formatCoinShort(val: number): string {
  if (val >= 1_000_000) {
    const m = val / 1_000_000;
    return `${Number.isInteger(m) ? m : m.toFixed(1)}M`;
  }
  return val.toLocaleString();
}

export function WalletView({
  onBack,
  onFileDispute,
  onOpenSellers,
}: {
  onBack?: () => void;
  onFileDispute?: () => void;
  onOpenSellers?: () => void;
}) {
  const {
    firebaseUser,
    walletDoc,
    packages,
    settings,
    currency,
    setCurrency,
    showToast,
  } = useApp();

  const [showRecords, setShowRecords] = useState(false);
  const [selectedPkg, setSelectedPkg] = useState<CoinPackageDoc | null>(null);
  const [selectedProvider, setSelectedProvider] = useState<
    'jazzcash' | 'easypaisa' | 'manual_bank' | 'stripe'
  >('jazzcash');
  const [externalRef, setExternalRef] = useState('');
  const [busy, setBusy] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  const [recharges, setRecharges] = useState<RechargeTransactionDoc[]>([]);
  const [giftHistory, setGiftHistory] = useState<GiftTransactionDoc[]>([]);

  const loadHistory = async () => {
    if (!firebaseUser) return;
    try {
      const [rSnap, gSent, gRecv] = await Promise.all([
        getDocs(
          query(
            collection(db, 'recharge_transactions'),
            where('userId', '==', firebaseUser.uid),
            limit(30)
          )
        ),
        getDocs(
          query(
            collection(db, 'gift_transactions'),
            where('senderId', '==', firebaseUser.uid),
            limit(25)
          )
        ),
        getDocs(
          query(
            collection(db, 'gift_transactions'),
            where('receiverId', '==', firebaseUser.uid),
            limit(25)
          )
        ),
      ]);
      setRecharges(
        rSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<RechargeTransactionDoc, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
      );
      const map = new Map<string, GiftTransactionDoc>();
      for (const d of [...gSent.docs, ...gRecv.docs]) {
        map.set(d.id, { id: d.id, ...(d.data() as Omit<GiftTransactionDoc, 'id'>) });
      }
      setGiftHistory(
        Array.from(map.values()).sort(
          (a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)
        )
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'recharge_transactions');
    }
  };

  useEffect(() => {
    loadHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser]);

  // Use Firestore active packages if configured; otherwise fall back to default display tiers matching screenshot
  const activePackages: CoinPackageDoc[] =
    packages.filter((p) => p.isActive).length > 0
      ? packages
          .filter((p) => p.isActive)
          .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
      : DEFAULT_COIN_PACKAGES.map((p) => ({
          ...p,
          isActive: true,
          updatedAt: null as unknown as CoinPackageDoc['updatedAt'],
        }));

  const submitRechargeRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !selectedPkg) return;
    setBusy(true);
    const txnId = makeSafeId('rcg');
    const idempotencyKey = `${firebaseUser.uid}_${selectedPkg.id}_${Date.now()}`.slice(0, 120);

    try {
      // Save pending recharge request directly to Firestore so Admin Panel receives & verifies it
      await setDoc(doc(db, 'recharge_transactions', txnId), {
        userId: firebaseUser.uid,
        packageId: selectedPkg.id,
        coins: selectedPkg.coins,
        bonusCoins: selectedPkg.bonusCoins,
        amountUsd: selectedPkg.priceUsd,
        currency,
        provider: selectedProvider,
        ...(externalRef.trim() ? { externalTxnId: externalRef.trim().slice(0, 120) } : {}),
        idempotencyKey,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setSubmittedRef(txnId);
      setExternalRef('');
      showToast('Recharge request sent to Admin Panel for verification.', 'success');
      await loadHistory();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `recharge_transactions/${txnId}`);
    } finally {
      setBusy(false);
    }
  };

  if (showRecords) {
    return (
      <div dir="ltr" className="min-h-[70vh] bg-[#130a26] text-white text-left rounded-3xl overflow-hidden border border-white/10">
        <div className="px-4 py-3.5 bg-gradient-to-b from-[#2b1752] to-[#190e33] flex items-center justify-between border-b border-white/10">
          <button
            type="button"
            onClick={() => setShowRecords(false)}
            className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
            aria-label="Back"
          >
            <ChevronLeft className="w-5 h-5 text-white" />
          </button>
          <h1 className="font-display text-base font-bold text-white">Records</h1>
          <div className="w-9" />
        </div>

        <div className="p-4 space-y-5">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wide text-amber-300/90 mb-2">
              Recharge Requests
            </h2>
            <div className="rounded-2xl border border-amber-400/25 bg-[#1b1033] overflow-hidden">
              {recharges.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-400">
                  No recharge requests yet.
                </p>
              ) : (
                <div className="divide-y divide-white/10">
                  {recharges.map((r) => (
                    <div key={r.id} className="px-3.5 py-3 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-bold text-white tabular-nums">
                          +{(r.coins + r.bonusCoins).toLocaleString()} coins
                        </p>
                        <p className="text-[11px] text-slate-400 capitalize truncate">
                          {r.provider.replace('_', ' ')} · {r.externalTxnId || r.id.slice(0, 12)}
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold capitalize shrink-0 ${
                          r.status === 'verified'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : r.status === 'rejected' || r.status === 'failed'
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {r.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div>
            <h2 className="text-xs font-bold uppercase tracking-wide text-purple-200/85 mb-2">
              Gift History
            </h2>
            <div className="rounded-2xl border border-white/10 bg-[#1b1033] overflow-hidden">
              {giftHistory.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-400">No gift activity yet.</p>
              ) : (
                <div className="divide-y divide-white/10">
                  {giftHistory.map((g) => {
                    const sentByMe = g.senderId === firebaseUser?.uid;
                    return (
                      <div key={g.id} className="px-3.5 py-2.5 flex items-center justify-between text-xs">
                        <div>
                          <p className="font-semibold text-white">{g.giftName}</p>
                          <p className="text-[11px] text-slate-400">
                            {sentByMe ? `To ${g.receiverName}` : `From ${g.senderName}`}
                          </p>
                        </div>
                        <span
                          className={`font-mono font-bold tabular-nums ${
                            sentByMe ? 'text-rose-400' : 'text-emerald-400'
                          }`}
                        >
                          {sentByMe ? '-' : '+'}
                          {(sentByMe ? g.coinsSpent : g.hostEarningCoins).toLocaleString()}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div dir="ltr" className="min-h-[76vh] bg-[#130a26] text-white flex flex-col text-left rounded-3xl overflow-hidden border border-white/10">
      {/* Dark Violet & Gold Hero Header */}
      <div className="relative overflow-hidden bg-gradient-to-b from-[#2f1759] via-[#1f103d] to-[#130a26] pb-5">
        <div className="pointer-events-none absolute -left-8 top-8 w-32 h-32 rounded-full bg-purple-600/30 blur-2xl" />
        <div className="pointer-events-none absolute -right-6 top-6 w-32 h-32 rounded-full bg-amber-400/20 blur-2xl" />

        {/* Top Bar: Back | Gold coins | Records */}
        <div className="relative z-10 px-3 pt-3 pb-2 flex items-center justify-between">
          <button
            type="button"
            onClick={() => onBack?.()}
            aria-label="Back"
            className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5 text-white" />
          </button>

          <h1 className="font-display text-lg font-bold text-white">Gold coins</h1>

          <button
            type="button"
            onClick={() => setShowRecords(true)}
            className="px-2.5 py-1 rounded-full hover:bg-white/10 text-sm font-medium text-amber-300 cursor-pointer"
          >
            Records
          </button>
        </div>

        {/* Center Glossy Star Coin & Balance */}
        <div className="relative z-10 flex flex-col items-center pt-2">
          <GoldStarCoin size={74} />
          <p className="mt-2 font-mono text-2xl font-extrabold text-amber-300 tabular-nums">
            {(walletDoc?.coinBalance || 0).toLocaleString()}
          </p>
          <div className="mt-2">
            <select
              aria-label="Currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className="px-3 py-1 rounded-full bg-[#241645] border border-amber-400/40 text-[11px] font-semibold text-amber-200 cursor-pointer focus:outline-none"
            >
              <option value="PKR" className="bg-[#160e2a]">PKR</option>
              <option value="USD" className="bg-[#160e2a]">USD</option>
              <option value="AED" className="bg-[#160e2a]">AED</option>
              <option value="GBP" className="bg-[#160e2a]">GBP</option>
              <option value="EUR" className="bg-[#160e2a]">EUR</option>
              <option value="INR" className="bg-[#160e2a]">INR</option>
            </select>
          </div>
        </div>
      </div>

      {/* Vibrant Purple-Pink-Gold Promo Strip */}
      <div className="bg-gradient-to-r from-purple-700 via-pink-600 to-amber-500 px-3 py-2 text-center">
        <p className="text-[12px] font-semibold text-white truncate">
          Official Rate: $1 USD = 3,000,000 Coins · First-time bonus active!
        </p>
      </div>

      {/* 3-Column Dark Gold-Bordered Tier Cards */}
      <div className="flex-1 bg-[#130a26] px-3.5 py-5 space-y-4">
        <div className="grid grid-cols-3 gap-2.5">
          {activePackages.map((pkg, idx) => (
            <button
              key={pkg.id}
              type="button"
              onClick={() => {
                setSelectedPkg(pkg);
                setSubmittedRef(null);
              }}
              className="rounded-2xl border border-amber-400/35 hover:border-amber-300 active:scale-[0.98] bg-[#1c1233] hover:bg-[#231740] px-2 py-3.5 flex flex-col items-center justify-between gap-2 shadow-lg transition-all cursor-pointer"
            >
              <CoinStackIcon tierIndex={idx} />
              <div className="text-center">
                <p className="text-sm font-extrabold text-white leading-tight tabular-nums">
                  {formatCoinShort(pkg.coins)}
                  {pkg.bonusCoins > 0 && (
                    <span className="text-amber-300 font-bold ml-0.5">
                      +{formatCoinShort(pkg.bonusCoins)}
                    </span>
                  )}
                </p>
                <p className="mt-1 text-[11px] font-medium text-purple-200/75 tabular-nums">
                  {formatMoney(pkg.priceUsd, currency, settings)}
                </p>
              </div>
            </button>
          ))}
        </div>

        {/* Offline Coin Seller Agent Entry Panel */}
        <button
          type="button"
          onClick={() => onOpenSellers?.()}
          className="w-full rounded-2xl border border-purple-400/30 bg-gradient-to-r from-[#231245] via-[#2b1542] to-[#34144a] hover:border-pink-400/50 p-3.5 flex items-center justify-between gap-3 text-left shadow-lg cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#8b2cff] to-[#c026d3] text-white flex items-center justify-center shrink-0 shadow">
              <Store className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <p className="text-xs sm:text-sm font-bold text-white truncate">
                  Offline Coin Seller Agent
                </p>
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-gradient-to-r from-amber-300 to-yellow-500 text-slate-950 text-[8px] font-extrabold uppercase">
                  <BadgeCheck className="w-2.5 h-2.5" />
                  Official
                </span>
              </div>
              <p className="text-[11px] text-purple-200/75 truncate">
                Buy from verified sellers, Chat, WhatsApp &amp; Seller Dashboard
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-amber-300 shrink-0" />
        </button>

        {/* Recent Pending Request Banner if any */}
        {recharges.some((r) => r.status === 'pending') && (
          <button
            type="button"
            onClick={() => setShowRecords(true)}
            className="w-full rounded-xl bg-amber-500/15 border border-amber-400/35 px-3.5 py-2.5 flex items-center justify-between text-xs text-amber-200 cursor-pointer"
          >
            <span className="flex items-center gap-2 font-medium">
              <AlertCircle className="w-4 h-4 text-amber-300 shrink-0" />
              {recharges.filter((r) => r.status === 'pending').length} recharge request(s) awaiting Admin approval
            </span>
            <ChevronRight className="w-4 h-4 text-amber-300 shrink-0" />
          </button>
        )}
      </div>

      {/* Footer */}
      <div className="px-4 pb-6 pt-3 text-center space-y-1 bg-[#130a26]">
        <p className="text-xs text-slate-400 flex items-center justify-center gap-1.5">
          <Info className="w-3.5 h-3.5 text-slate-500" />
          Questions about recharge Orders
        </p>
        <button
          type="button"
          onClick={() => {
            if (onFileDispute) onFileDispute();
            else setShowRecords(true);
          }}
          className="inline-flex items-center gap-0.5 text-xs font-semibold text-amber-300 hover:text-amber-200 cursor-pointer"
        >
          File Dispute
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Recharge Request Modal */}
      {selectedPkg && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setSelectedPkg(null)}
        >
          <div
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl bg-[#1a1030] border border-white/15 text-white p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-white">
                Recharge Request
              </h3>
              <button
                type="button"
                onClick={() => setSelectedPkg(null)}
                className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4 text-slate-300" />
              </button>
            </div>

            {submittedRef ? (
              <div className="py-4 text-center space-y-3">
                <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
                <div>
                  <p className="font-bold text-base text-white">
                    Request Sent to Admin Panel!
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Reference: <span className="font-mono font-semibold text-slate-200">{submittedRef}</span>
                  </p>
                  <p className="mt-1 text-xs text-slate-300">
                    Once the Admin verifies your payment,{' '}
                    <span className="font-bold text-amber-300">
                      {(selectedPkg.coins + selectedPkg.bonusCoins).toLocaleString()} coins
                    </span>{' '}
                    will be credited automatically to your wallet.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPkg(null);
                    setShowRecords(true);
                  }}
                  className="w-full h-11 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 text-sm font-bold cursor-pointer"
                >
                  View Records
                </button>
              </div>
            ) : (
              <form onSubmit={submitRechargeRequest} className="space-y-4">
                <div className="rounded-2xl bg-amber-500/10 border border-amber-400/35 p-3.5 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <GoldStarCoin size={38} />
                    <div>
                      <p className="font-extrabold text-sm text-white tabular-nums">
                        {selectedPkg.coins.toLocaleString()}
                        {selectedPkg.bonusCoins > 0 && (
                          <span className="text-amber-300"> +{selectedPkg.bonusCoins}</span>
                        )}{' '}
                        coins
                      </p>
                      <p className="text-[11px] text-purple-200/80">
                        {formatMoney(selectedPkg.priceUsd, currency, settings)}
                      </p>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-200 mb-1.5">
                    Payment Method
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        ['jazzcash', 'JazzCash'],
                        ['easypaisa', 'EasyPaisa'],
                        ['manual_bank', 'Bank Transfer'],
                        ['stripe', 'Card'],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setSelectedProvider(key)}
                        className={`py-2.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                          selectedProvider === key
                            ? 'bg-gradient-to-r from-purple-600 to-pink-600 border-pink-400/60 text-white'
                            : 'bg-[#221540] border-white/15 text-slate-200 hover:bg-[#2a1a4e]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-200 mb-1">
                    Transaction / Sender Reference ID
                  </label>
                  <input
                    value={externalRef}
                    onChange={(e) => setExternalRef(e.target.value)}
                    maxLength={120}
                    placeholder="e.g. JC-123456 or phone number"
                    className="w-full h-10 px-3 rounded-xl bg-[#221540] border border-white/15 text-xs text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-pink-500/40"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full h-11 rounded-xl bg-gradient-to-r from-purple-600 via-pink-600 to-amber-500 text-white text-sm font-bold disabled:opacity-60 cursor-pointer shadow-md"
                >
                  {busy ? 'Sending Request...' : 'Send Recharge Request to Admin'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
