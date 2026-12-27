import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Building2,
  Clock,
  Coins,
  Play,
  ShieldCheck,
  Square,
  TrendingUp,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApp } from '../contexts/AppContext';
import {
  formatMinutesToHours,
  getTodayDateKey,
  HOST_DAILY_LIVE_TARGET_MINUTES,
  isWeekExpired,
} from '../lib/agency';
import { db, handleFirestoreError, makeSafeId, OperationType } from '../lib/firebase';
import { formatMoney } from '../lib/i18n';
import type {
  AgencyDoc,
  AgencyMemberDoc,
  EarningTransactionDoc,
  HostDoc,
  WithdrawalRequestDoc,
} from '../lib/types';
import { AgencyCenterView } from './AgencyCenterView';
import { Avatar } from './Avatar';

export function HostEarningsView() {
  const { firebaseUser, profileDoc, walletDoc, settings, currency, showToast } = useApp();
  const [hostDoc, setHostDoc] = useState<HostDoc | null>(null);
  const [ownedAgency, setOwnedAgency] = useState<AgencyDoc | null>(null);
  const [joinedMembership, setJoinedMembership] = useState<AgencyMemberDoc | null>(null);
  const [earnings, setEarnings] = useState<EarningTransactionDoc[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequestDoc[]>([]);
  const [loading, setLoading] = useState(true);

  // Withdrawal form
  const [method, setMethod] = useState<'jazzcash' | 'easypaisa' | 'bank'>('jazzcash');
  const [accountTitle, setAccountTitle] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [bankName, setBankName] = useState('');
  const [amountCoins, setAmountCoins] = useState(settings.minWithdrawalCoins);
  const [submitting, setSubmitting] = useState(false);

  // Host verification form
  const [ratePerMin, setRatePerMin] = useState(settings.defaultCallRatePerMin);
  const [kycDocType, setKycDocType] = useState<'cnic' | 'passport' | 'drivers_license'>('cnic');
  const [kycNote, setKycNote] = useState('');

  // Daily 3-hour live session timer (for joined agency hosts)
  const [isTracking, setIsTracking] = useState(false);
  const [sessionSeconds, setSessionSeconds] = useState(0);
  const [savingSession, setSavingSession] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isTracking) {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }
    timerRef.current = window.setInterval(() => {
      setSessionSeconds((s) => s + 1);
    }, 1000);
    return () => {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isTracking]);

  const loadData = async () => {
    if (!firebaseUser) return;
    setLoading(true);
    try {
      const [hSnap, eSnap, wSnap, memSnap, agSnap] = await Promise.all([
        getDoc(doc(db, 'hosts', firebaseUser.uid)),
        getDocs(
          query(
            collection(db, 'earning_transactions'),
            where('hostId', '==', firebaseUser.uid),
            limit(100)
          )
        ),
        getDocs(
          query(
            collection(db, 'withdrawal_requests'),
            where('hostId', '==', firebaseUser.uid),
            limit(50)
          )
        ),
        getDocs(
          query(
            collection(db, 'agency_members'),
            where('uid', '==', firebaseUser.uid),
            where('status', '==', 'approved'),
            limit(5)
          )
        ).catch(() => null),
        getDocs(
          query(
            collection(db, 'agencies'),
            where('ownerId', '==', firebaseUser.uid),
            limit(5)
          )
        ).catch(() => null),
      ]);

      if (hSnap.exists()) setHostDoc(hSnap.data() as HostDoc);
      else setHostDoc(null);

      const ownedList =
        agSnap?.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AgencyDoc, 'id'>) })) || [];
      setOwnedAgency(ownedList[0] || null);

      const memList =
        memSnap?.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AgencyMemberDoc, 'id'>) })) || [];
      setJoinedMembership(memList[0] || null);

      setEarnings(
        eSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<EarningTransactionDoc, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
      );
      setWithdrawals(
        wSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<WithdrawalRequestDoc, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'earning_transactions');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser]);

  const metrics = useMemo(() => {
    const now = Date.now();
    let daily = 0;
    let weekly = 0;
    let monthly = 0;
    let giftCoins = 0;
    let callCoins = 0;
    for (const e of earnings) {
      const ts = e.createdAt?.toMillis?.() || 0;
      const ageDays = (now - ts) / (1000 * 60 * 60 * 24);
      if (ageDays <= 1) daily += e.netCoins;
      if (ageDays <= 7) weekly += e.netCoins;
      if (ageDays <= 30) monthly += e.netCoins;
      if (e.source === 'gift') giftCoins += e.netCoins;
      else callCoins += e.netCoins;
    }
    return { daily, weekly, monthly, giftCoins, callCoins };
  }, [earnings]);

  const chartData = useMemo(
    () => [
      { period: '24h', coins: metrics.daily },
      { period: '7d', coins: metrics.weekly },
      { period: '30d', coins: metrics.monthly },
      { period: 'Gifts', coins: metrics.giftCoins },
      { period: 'Calls', coins: metrics.callCoins },
    ],
    [metrics]
  );

  const handleApplyHost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profileDoc) return;
    try {
      await setDoc(doc(db, 'hosts', firebaseUser.uid), {
        uid: firebaseUser.uid,
        displayName: profileDoc.fullName,
        ratePerMin,
        totalGiftCoins: 0,
        totalCallCoins: 0,
        kycStatus: 'pending',
        isApproved: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'verification_requests', makeSafeId('kyc')), {
        userId: firebaseUser.uid,
        fullName: profileDoc.fullName,
        country: profileDoc.country || 'Pakistan',
        documentType: kycDocType,
        note: kycNote.slice(0, 300),
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showToast('Host verification request submitted.', 'success');
      await loadData();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `hosts/${firebaseUser.uid}`);
    }
  };

  const handleSaveLiveSession = async () => {
    if (!joinedMembership) return;
    const minutesAdded = Math.max(1, Math.round(sessionSeconds / 60));
    setSavingSession(true);
    try {
      const todayKey = getTodayDateKey();
      const baseToday = joinedMembership.todayDateKey === todayKey ? joinedMembership.todayLiveMinutes : 0;
      const expired = isWeekExpired(joinedMembership.weekStartedAtMs);
      const baseWeek = expired ? 0 : joinedMembership.weeklyLiveMinutes;
      await updateDoc(doc(db, 'agency_members', joinedMembership.id), {
        todayLiveMinutes: baseToday + minutesAdded,
        todayDateKey: todayKey,
        weeklyLiveMinutes: baseWeek + minutesAdded,
        weekStartedAtMs: expired ? Date.now() : joinedMembership.weekStartedAtMs,
        isOnline: true,
        lastActiveAtMs: Date.now(),
        updatedAt: serverTimestamp(),
      });
      setIsTracking(false);
      setSessionSeconds(0);
      showToast(`Saved ${minutesAdded} min toward your daily 3-hour target!`, 'success');
      await loadData();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `agency_members/${joinedMembership.id}`);
    } finally {
      setSavingSession(false);
    }
  };

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profileDoc) return;
    if (amountCoins < settings.minWithdrawalCoins || amountCoins > settings.maxWithdrawalCoins) {
      showToast(
        `Amount must be between ${settings.minWithdrawalCoins.toLocaleString()} and ${settings.maxWithdrawalCoins.toLocaleString()} coins.`,
        'error'
      );
      return;
    }
    const feeCoins = Math.ceil((amountCoins * settings.withdrawalFeePct) / 100);
    const netUsd = Number(((amountCoins - feeCoins) * settings.coinToUsdRate).toFixed(2));
    const reqId = makeSafeId('wdr');
    setSubmitting(true);
    try {
      await runTransaction(db, async (tx) => {
        const wRef = doc(db, 'wallets', firebaseUser.uid);
        const wSnap = await tx.get(wRef);
        if (!wSnap.exists()) throw new Error('Wallet not found.');
        const avail = Number(wSnap.data().hostEarningsCoins || 0);
        if (avail < amountCoins) throw new Error('INSUFFICIENT_EARNINGS');

        tx.update(wRef, {
          hostEarningsCoins: avail - amountCoins,
          lastLedgerTxnId: reqId,
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(db, 'withdrawal_requests', reqId), {
          hostId: firebaseUser.uid,
          hostName: profileDoc.fullName,
          method,
          accountTitle: accountTitle.trim().slice(0, 100),
          accountNumber: accountNumber.trim().slice(0, 64),
          ...(method === 'bank' && bankName.trim() ? { bankName: bankName.trim().slice(0, 80) } : {}),
          amountCoins,
          feeCoins,
          netUsd,
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      setAccountTitle('');
      setAccountNumber('');
      setBankName('');
      showToast('Withdrawal request submitted (Pending Review).', 'success');
      await loadData();
    } catch (err) {
      if (err instanceof Error && err.message === 'INSUFFICIENT_EARNINGS') {
        showToast('Insufficient host earnings balance.', 'error');
      } else {
        handleFirestoreError(err, OperationType.WRITE, `withdrawal_requests/${reqId}`);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-3xl bg-[#160e2a] border border-white/10 p-10 text-center text-sm text-slate-300">
        Loading your center...
      </div>
    );
  }

  // STRICT ROLE 1: Active Agency Owner → Show ONLY Agency Dashboard (NO Host Dashboard)
  if (ownedAgency && ownedAgency.status === 'active') {
    return <AgencyCenterView forcedMode="owner" />;
  }

  // STRICT ROLE 2: Joined Agency Host → Show ONLY redesigned Host Dashboard (NO Agency Dashboard, NO Leave button)
  if (joinedMembership) {
    const availEarnings = walletDoc?.hostEarningsCoins || 0;
    const estUsd = availEarnings * settings.coinToUsdRate;
    const todayKey = getTodayDateKey();
    const todayMins =
      joinedMembership.todayDateKey === todayKey ? joinedMembership.todayLiveMinutes : 0;
    const pct = Math.min(100, Math.round((todayMins / HOST_DAILY_LIVE_TARGET_MINUTES) * 100));

    return (
      <div className="space-y-5 pb-6">
        {/* Hero Card: Host Identity & Agency Badge */}
        <section className="rounded-3xl bg-gradient-to-br from-[#2a1550] via-[#1c1038] to-[#120b24] border border-purple-400/25 p-5 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <Avatar
                src={joinedMembership.photoURL || profileDoc?.photoURL}
                name={joinedMembership.fullName || profileDoc?.fullName || 'Host'}
                size="lg"
                online
              />
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="font-display text-lg sm:text-xl font-bold text-white truncate">
                    Host Dashboard
                  </h1>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold inline-flex items-center gap-1">
                    <UserCheck className="w-3 h-3" />
                    Approved Host
                  </span>
                </div>
                <p className="text-xs text-purple-200/90 mt-1 flex items-center gap-1.5 flex-wrap">
                  <Building2 className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span className="font-semibold text-white">{joinedMembership.agencyName}</span>
                  <span className="text-purple-300/70">· Managed by Agency Owner</span>
                </p>
                <p className="text-[11px] font-mono text-slate-300/80 mt-0.5">
                  ID: {joinedMembership.uniqueId} · Age {joinedMembership.age} · CNIC:{' '}
                  {joinedMembership.cnicMasked}
                </p>
              </div>
            </div>
            <div className="px-3.5 py-2 rounded-2xl bg-black/35 text-right shrink-0">
              <p className="text-[10px] uppercase tracking-wider text-purple-200/80">Host Share</p>
              <p className="font-mono text-base font-extrabold text-amber-300">
                {settings.hostCommissionPct}%
              </p>
            </div>
          </div>

          {/* Daily 3-Hour Live Target */}
          <div className="mt-5 rounded-2xl bg-black/30 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <Clock className="w-4 h-4 text-pink-400" />
                Daily 3-Hour Live Target
              </div>
              <span className="font-mono text-xs font-bold text-amber-300">
                {formatMinutesToHours(todayMins)} / 3h 0m ({pct}%)
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-white/10 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  pct >= 100
                    ? 'bg-gradient-to-r from-emerald-400 to-teal-400'
                    : 'bg-gradient-to-r from-pink-500 via-purple-500 to-sky-400'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="text-[11px] font-mono text-slate-300">
                Weekly Live:{' '}
                <strong className="text-white">
                  {formatMinutesToHours(joinedMembership.weeklyLiveMinutes || 0)}
                </strong>
                {' · '}All-Time:{' '}
                <strong className="text-emerald-300">
                  {(joinedMembership.totalEarnedCoinsAllTime || 0).toLocaleString()}
                </strong>
              </div>
              {isTracking ? (
                <button
                  type="button"
                  disabled={savingSession}
                  onClick={handleSaveLiveSession}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Square className="w-3.5 h-3.5" />
                  Stop &amp; Save ({Math.floor(sessionSeconds / 60)}m {sessionSeconds % 60}s)
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setIsTracking(true);
                    setSessionSeconds(0);
                  }}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:brightness-110 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  Start Live Timer
                </button>
              )}
            </div>
          </div>

          <p className="mt-3 text-[11px] text-purple-200/75 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            Membership is locked to one agency. Only your Agency Owner can remove a host.
          </p>
        </section>

        {/* Clean 2x2 KPI Grid (Zero harsh borders or dividers) */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl bg-[#160e2a] p-4 shadow-lg">
            <div className="flex items-center justify-between">
              <p className="text-[11px] text-slate-400 font-medium">Available</p>
              <Wallet className="w-4 h-4 text-amber-300" />
            </div>
            <p className="mt-2 font-mono text-xl font-bold text-white tabular-nums truncate">
              {availEarnings.toLocaleString()}
            </p>
            <p className="mt-0.5 text-[11px] text-amber-300/90 font-mono">
              ≈ {formatMoney(estUsd, currency, settings)}
            </p>
          </div>

          <div className="rounded-2xl bg-[#160e2a] p-4 shadow-lg">
            <div className="flex items-center justify-between">
              <p className="text-[11px] text-slate-400 font-medium">Last 24h</p>
              <Coins className="w-4 h-4 text-sky-400" />
            </div>
            <p className="mt-2 font-mono text-xl font-bold text-sky-300 tabular-nums truncate">
              {metrics.daily.toLocaleString()}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">coins earned</p>
          </div>

          <div className="rounded-2xl bg-[#160e2a] p-4 shadow-lg">
            <div className="flex items-center justify-between">
              <p className="text-[11px] text-slate-400 font-medium">Last 7 Days</p>
              <TrendingUp className="w-4 h-4 text-purple-400" />
            </div>
            <p className="mt-2 font-mono text-xl font-bold text-purple-300 tabular-nums truncate">
              {metrics.weekly.toLocaleString()}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">coins earned</p>
          </div>

          <div className="rounded-2xl bg-[#160e2a] p-4 shadow-lg">
            <div className="flex items-center justify-between">
              <p className="text-[11px] text-slate-400 font-medium">Last 30 Days</p>
              <Coins className="w-4 h-4 text-pink-400" />
            </div>
            <p className="mt-2 font-mono text-xl font-bold text-pink-300 tabular-nums truncate">
              {metrics.monthly.toLocaleString()}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">coins earned</p>
          </div>
        </section>

        {/* Chart + Withdrawal Cards */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-6 rounded-3xl bg-[#160e2a] p-5 shadow-lg space-y-4">
            <div>
              <h2 className="font-display text-base font-bold text-white">Earnings Overview</h2>
              <p className="text-[11px] text-slate-400">
                1,000 coins = {formatMoney(1000 * settings.coinToUsdRate, currency, settings)}
              </p>
            </div>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#cbd5e1' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#1e1336',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: '12px',
                      color: '#fff',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="coins" fill="url(#hostBarGrad)" radius={[8, 8, 0, 0]} />
                  <defs>
                    <linearGradient id="hostBarGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#ec4899" />
                      <stop offset="100%" stopColor="#7c3aed" />
                    </linearGradient>
                  </defs>
                </BarChart>
              </ResponsiveContainer>
            </div>

            {!hostDoc ? (
              <form onSubmit={handleApplyHost} className="rounded-2xl bg-black/25 p-4 space-y-3">
                <h3 className="text-xs font-bold text-white">Optional: Verify Host KYC</h3>
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="number"
                    min={0}
                    max={5000}
                    value={ratePerMin}
                    onChange={(e) => setRatePerMin(Number(e.target.value))}
                    placeholder="Rate / min"
                    className="h-10 px-3 rounded-xl bg-white/5 text-white placeholder-slate-400 text-xs focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                  />
                  <select
                    value={kycDocType}
                    onChange={(e) =>
                      setKycDocType(e.target.value as 'cnic' | 'passport' | 'drivers_license')
                    }
                    className="h-10 px-3 rounded-xl bg-[#221540] text-white text-xs focus:outline-none"
                  >
                    <option value="cnic">CNIC</option>
                    <option value="passport">Passport</option>
                    <option value="drivers_license">License</option>
                  </select>
                </div>
                <input
                  value={kycNote}
                  onChange={(e) => setKycNote(e.target.value)}
                  maxLength={300}
                  placeholder="Verification note"
                  className="w-full h-10 px-3 rounded-xl bg-white/5 text-white placeholder-slate-400 text-xs focus:outline-none"
                />
                <button
                  type="submit"
                  className="w-full h-9 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold cursor-pointer"
                >
                  Submit KYC Request
                </button>
              </form>
            ) : (
              <div className="rounded-2xl bg-black/25 px-4 py-3 text-xs text-slate-300 flex items-center justify-between">
                <span>KYC Status</span>
                <span className="font-bold capitalize text-amber-300">{hostDoc.kycStatus}</span>
              </div>
            )}
          </div>

          {/* Withdrawal Request Form */}
          <form
            onSubmit={handleWithdraw}
            className="lg:col-span-6 rounded-3xl bg-[#160e2a] p-5 shadow-lg space-y-4 h-fit"
          >
            <div>
              <h2 className="font-display text-base font-bold text-white">Request Withdrawal</h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Min {settings.minWithdrawalCoins.toLocaleString()} · Max{' '}
                {settings.maxWithdrawalCoins.toLocaleString()} coins · Fee {settings.withdrawalFeePct}%
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-300 mb-1">Method</label>
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value as 'jazzcash' | 'easypaisa' | 'bank')}
                  className="w-full h-10 px-3 rounded-xl bg-[#221540] text-white text-xs focus:outline-none focus:ring-2 focus:ring-pink-500/40"
                >
                  <option value="jazzcash">JazzCash</option>
                  <option value="easypaisa">Easypaisa</option>
                  <option value="bank">Bank Transfer</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-300 mb-1">Coins Amount</label>
                <input
                  type="number"
                  required
                  min={settings.minWithdrawalCoins}
                  max={settings.maxWithdrawalCoins}
                  value={amountCoins}
                  onChange={(e) => setAmountCoins(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-xl bg-white/5 text-white text-xs font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-pink-500/40"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-slate-300 mb-1">Account Title</label>
              <input
                required
                minLength={2}
                maxLength={100}
                value={accountTitle}
                onChange={(e) => setAccountTitle(e.target.value)}
                placeholder="Full name on account"
                className="w-full h-10 px-3 rounded-xl bg-white/5 text-white placeholder-slate-500 text-xs focus:outline-none focus:ring-2 focus:ring-pink-500/40"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-300 mb-1">Account Number</label>
                <input
                  required
                  minLength={5}
                  maxLength={64}
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  placeholder="03XX-XXXXXXX or IBAN"
                  className="w-full h-10 px-3 rounded-xl bg-white/5 text-white placeholder-slate-500 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-pink-500/40"
                />
              </div>
              {method === 'bank' && (
                <div>
                  <label className="block text-[11px] text-slate-300 mb-1">Bank Name</label>
                  <input
                    required
                    maxLength={80}
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="HBL, Meezan, etc."
                    className="w-full h-10 px-3 rounded-xl bg-white/5 text-white placeholder-slate-500 text-xs focus:outline-none focus:ring-2 focus:ring-pink-500/40"
                  />
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-11 rounded-xl bg-gradient-to-r from-pink-600 via-purple-600 to-blue-600 hover:brightness-110 text-white text-xs font-bold disabled:opacity-60 cursor-pointer shadow-lg"
            >
              {submitting ? 'Submitting...' : 'Submit Withdrawal Request'}
            </button>
          </form>
        </section>

        {/* Withdrawal History Cards (No leaky table lines) */}
        <section className="rounded-3xl bg-[#160e2a] p-5 shadow-lg space-y-3">
          <h3 className="font-display text-base font-bold text-white">Withdrawal History</h3>
          {withdrawals.length === 0 ? (
            <div className="rounded-2xl bg-black/25 p-6 text-center text-xs text-slate-400">
              No withdrawal requests yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {withdrawals.map((w) => (
                <div
                  key={w.id}
                  className="rounded-2xl bg-black/30 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-white capitalize">
                      {w.method} · {w.accountTitle}
                    </p>
                    <p className="font-mono text-[11px] text-slate-400 mt-0.5">
                      {w.accountNumber}
                      {w.payoutRef ? ` · Ref: ${w.payoutRef}` : ''}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono font-bold text-amber-300 tabular-nums">
                      {w.amountCoins.toLocaleString()} coins
                    </p>
                    <p className="text-[10px] capitalize font-semibold text-slate-300 mt-0.5">
                      {formatMoney(w.netUsd, currency, settings)} ·{' '}
                      <span
                        className={
                          w.status === 'paid'
                            ? 'text-emerald-400'
                            : w.status === 'rejected'
                            ? 'text-rose-400'
                            : 'text-amber-300'
                        }
                      >
                        {w.status}
                      </span>
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  // STRICT ROLE 3: Neither active owner nor joined host → Show Agency Center ONLY (Apply / Join)
  return <AgencyCenterView />;
}
