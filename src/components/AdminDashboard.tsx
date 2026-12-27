import React, { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { BadgeCheck, Building2, ChevronLeft, Coins, Image as ImageIcon, Lock, Pencil, RefreshCw, Search, Send, ShieldCheck, Store, Trash2, Upload } from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApp } from '../contexts/AppContext';
import {
  calculateAgencyCommissionRate,
  formatMinutesToHours,
  getTodayDateKey,
  HOST_DAILY_LIVE_TARGET_MINUTES,
  WEEK_DURATION_MS,
} from '../lib/agency';
import { db, handleFirestoreError, makeSafeId, OperationType } from '../lib/firebase';
import { getLevelBadgeClasses } from '../lib/levels';
import type {
  AgencyApplicationDoc,
  AgencyCommissionReportDoc,
  AgencyDoc,
  AgencyMemberDoc,
  AppSettingsDoc,
  AppTab,
  CallDoc,
  CoinPackageDoc,
  EarningTransactionDoc,
  EventBannerDoc,
  GiftAnimationType,
  GiftDoc,
  GiftSoundType,
  HostDoc,
  ProfileDoc,
  RechargeTransactionDoc,
  ReportDoc,
  RoomDoc,
  UserDoc,
  VerificationRequestDoc,
  WalletDoc,
  WithdrawalRequestDoc,
} from '../lib/types';

type AdminSection =
  | 'transfer'
  | 'sellers'
  | 'banners'
  | 'agencies'
  | 'analytics'
  | 'users'
  | 'hosts'
  | 'rooms'
  | 'calls'
  | 'packages'
  | 'gifts'
  | 'recharges'
  | 'withdrawals'
  | 'commissions'
  | 'earnings'
  | 'reports'
  | 'verifications'
  | 'banned'
  | 'notifications'
  | 'settings';

const NAV_ITEMS: Array<[AdminSection, string]> = [
  ['recharges', 'Recharge Requests'],
  ['transfer', 'Transfer Coins'],
  ['sellers', 'Offline Coin Sellers'],
  ['agencies', 'Agencies & Hosts'],
  ['banners', 'Event Banners'],
  ['users', 'Block / Unblock ID'],
  ['banned', 'Blocked IDs'],
  ['analytics', 'Analytics & Reports'],
  ['hosts', 'Host Management'],
  ['rooms', 'Live Rooms'],
  ['calls', 'Video Calls'],
  ['packages', 'Coin Packages'],
  ['gifts', 'Gift Management'],
  ['withdrawals', 'Withdrawals'],
  ['commissions', 'Commission Settings'],
  ['earnings', 'Host Earnings'],
  ['reports', 'Reports & Complaints'],
  ['verifications', 'Verifications'],
  ['notifications', 'Broadcast Notifs'],
  ['settings', 'App Settings'],
];

const QUICK_TRANSFER_AMOUNTS = [3000000, 6000000, 15000000, 30000000, 90000000];

export function AdminDashboard({ onBack }: { onBack?: () => void } = {}) {
  const { isAdmin, firebaseUser, settings, packages, gifts, refreshCatalog, refreshUserDocs, seedInitialCatalog, showToast } =
    useApp();
  const [section, setSection] = useState<AdminSection>('transfer');
  const [loading, setLoading] = useState(true);
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem('hms_admin_unlocked') === '1';
    } catch {
      return false;
    }
  });
  const [codeInput, setCodeInput] = useState('');
  const [codeError, setCodeError] = useState('');
  const [verifyingCode, setVerifyingCode] = useState(false);

  // Coin Transfer state
  const [lookupInput, setLookupInput] = useState('');
  const [selectedUser, setSelectedUser] = useState<{
    uid: string;
    uniqueId: string;
    fullName: string;
    email: string;
    photoURL: string;
    level: number;
    wallet: WalletDoc | null;
  } | null>(null);
  const [transferAmount, setTransferAmount] = useState<number>(3000000);
  const [transferNote, setTransferNote] = useState('');
  const [autoTagSeller, setAutoTagSeller] = useState(true);
  const [transferring, setTransferring] = useState(false);

  // Offline Coin Sellers state
  const [sellerSearch, setSellerSearch] = useState('');
  const [sellerLabelInput, setSellerLabelInput] = useState('COIN SELLER');
  const [updatingSellerUid, setUpdatingSellerUid] = useState<string | null>(null);
  const [editingSellerUid, setEditingSellerUid] = useState<string | null>(null);
  const [editSellerForm, setEditSellerForm] = useState({
    sellerLabel: 'COIN SELLER',
    sellerWhatsapp: '',
    sellerCountry: 'Pakistan',
    sellerOrdersCount: 0,
    sellerBalanceDisplay: 0,
    sellerPassword: '',
  });

  const [users, setUsers] = useState<UserDoc[]>([]);
  const [profiles, setProfiles] = useState<ProfileDoc[]>([]);
  const [hosts, setHosts] = useState<HostDoc[]>([]);
  const [rooms, setRooms] = useState<RoomDoc[]>([]);
  const [calls, setCalls] = useState<CallDoc[]>([]);
  const [recharges, setRecharges] = useState<RechargeTransactionDoc[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequestDoc[]>([]);
  const [earnings, setEarnings] = useState<EarningTransactionDoc[]>([]);
  const [reports, setReports] = useState<ReportDoc[]>([]);
  const [verifs, setVerifs] = useState<VerificationRequestDoc[]>([]);
  const [banners, setBanners] = useState<EventBannerDoc[]>([]);
  const [agencies, setAgencies] = useState<AgencyDoc[]>([]);
  const [agencyMembers, setAgencyMembers] = useState<AgencyMemberDoc[]>([]);
  const [agencyApps, setAgencyApps] = useState<AgencyApplicationDoc[]>([]);
  const [agencyCommissions, setAgencyCommissions] = useState<AgencyCommissionReportDoc[]>([]);
  const [userSearchFilter, setUserSearchFilter] = useState('');

  // Event Banners Add / Replace state
  const [editingBannerId, setEditingBannerId] = useState<string | null>(null);
  const [bannerTitle, setBannerTitle] = useState('');
  const [bannerSubtitle, setBannerSubtitle] = useState('');
  const [bannerCta, setBannerCta] = useState('Open');
  const [bannerTargetTab, setBannerTargetTab] = useState<AppTab>('store');
  const [bannerGradient, setBannerGradient] = useState('from-blue-800 via-purple-700 to-pink-600');
  const [bannerImageUrl, setBannerImageUrl] = useState('');
  const [uploadingBannerImg, setUploadingBannerImg] = useState(false);
  const [savingBanner, setSavingBanner] = useState(false);

  // Settings form
  const [formSettings, setFormSettings] = useState<AppSettingsDoc>(settings);

  // Add Package form
  const [pkgTitle, setPkgTitle] = useState('');
  const [pkgCoins, setPkgCoins] = useState(1000);
  const [pkgBonus, setPkgBonus] = useState(0);
  const [pkgPrice, setPkgPrice] = useState(9.99);

  // Add Gift form
  const [giftName, setGiftName] = useState('');
  const [giftPrice, setGiftPrice] = useState(50);
  const [giftAnim, setGiftAnim] = useState<GiftAnimationType>('rose');
  const [giftSound, setGiftSound] = useState<GiftSoundType>('chime');

  // Broadcast notif
  const [notifTitle, setNotifTitle] = useState('');
  const [notifBody, setNotifBody] = useState('');

  useEffect(() => {
    setFormSettings(settings);
  }, [settings]);

  const loadAll = async () => {
    setLoading(true);
    try {
      const safeList = (col: string, lim = 100) =>
        getDocs(query(collection(db, col), limit(lim))).catch(() => null);

      const [uS, pS, hS, rS, cS, rcS, wS, eS, rpS, vS, bS, agS, agmS, agaS, agcS] =
        await Promise.all([
          safeList('users'),
          safeList('profiles'),
          safeList('hosts'),
          safeList('rooms'),
          safeList('calls'),
          safeList('recharge_transactions'),
          safeList('withdrawal_requests'),
          safeList('earning_transactions'),
          safeList('reports'),
          safeList('verification_requests'),
          safeList('event_banners', 30),
          safeList('agencies', 50),
          safeList('agency_members', 200),
          safeList('agency_applications', 100),
          safeList('agency_commissions', 100),
        ]);
      if (uS) setUsers(uS.docs.map((d) => d.data() as UserDoc));
      if (pS) setProfiles(pS.docs.map((d) => d.data() as ProfileDoc));
      if (hS) setHosts(hS.docs.map((d) => d.data() as HostDoc));
      if (rS) setRooms(rS.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RoomDoc, 'id'>) })));
      if (cS) setCalls(cS.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CallDoc, 'id'>) })));
      if (rcS) {
        setRecharges(
          rcS.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RechargeTransactionDoc, 'id'>) }))
        );
      }
      if (wS) {
        setWithdrawals(
          wS.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WithdrawalRequestDoc, 'id'>) }))
        );
      }
      if (eS) {
        setEarnings(
          eS.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EarningTransactionDoc, 'id'>) }))
        );
      }
      if (rpS) setReports(rpS.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReportDoc, 'id'>) })));
      if (vS) {
        setVerifs(
          vS.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<VerificationRequestDoc, 'id'>) }))
        );
      }
      if (bS) {
        setBanners(
          bS.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<EventBannerDoc, 'id'>) }))
            .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
        );
      }
      if (agS) {
        setAgencies(
          agS.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AgencyDoc, 'id'>) }))
        );
      }
      if (agmS) {
        setAgencyMembers(
          agmS.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AgencyMemberDoc, 'id'>) }))
        );
      }
      if (agaS) {
        setAgencyApps(
          agaS.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AgencyApplicationDoc, 'id'>) }))
        );
      }
      if (agcS) {
        setAgencyCommissions(
          agcS.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AgencyCommissionReportDoc, 'id'>) }))
        );
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'admin_dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (unlocked) {
      loadAll();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, unlocked]);

  const handleVerifyAdminCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !codeInput.trim()) return;
    setVerifyingCode(true);
    setCodeError('');
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/admin/verify-code', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ code: codeInput.trim() }),
      });
      const data = await res.json().catch(() => ({ ok: false }));
      if (!res.ok || !data.ok) {
        setCodeError(data.error || 'Incorrect access code.');
        return;
      }
      try {
        window.sessionStorage.setItem('hms_admin_unlocked', '1');
        window.sessionStorage.setItem('hms_admin_code', codeInput.trim());
      } catch {
        // ignore storage error
      }
      setUnlocked(true);
      setCodeInput('');
      showToast('Admin Panel unlocked.', 'success');
    } catch {
      setCodeError('Could not verify access code right now.');
    } finally {
      setVerifyingCode(false);
    }
  };

  const openEditSeller = (p: ProfileDoc) => {
    setEditingSellerUid(p.uid);
    setEditSellerForm({
      sellerLabel: p.sellerLabel || 'COIN SELLER',
      sellerWhatsapp: p.sellerWhatsapp || '',
      sellerCountry: p.sellerCountry || p.country || 'Pakistan',
      sellerOrdersCount: p.sellerOrdersCount ?? 0,
      sellerBalanceDisplay: p.sellerBalanceDisplay ?? 0,
      sellerPassword: '',
    });
  };

  const saveSellerDetails = async (uid: string) => {
    setUpdatingSellerUid(uid);
    try {
      await updateDoc(doc(db, 'profiles', uid), {
        isCoinSeller: true,
        sellerLabel: editSellerForm.sellerLabel.trim().slice(0, 32) || 'COIN SELLER',
        sellerWhatsapp: editSellerForm.sellerWhatsapp.trim().slice(0, 32),
        sellerCountry: editSellerForm.sellerCountry.trim().slice(0, 48),
        sellerOrdersCount: Math.max(0, Math.floor(Number(editSellerForm.sellerOrdersCount) || 0)),
        sellerBalanceDisplay: Math.max(0, Math.min(10000000000, Math.floor(Number(editSellerForm.sellerBalanceDisplay) || 0))),
        updatedAt: serverTimestamp(),
      });
      if (editSellerForm.sellerPassword.trim().length >= 4 && firebaseUser) {
        const token = await firebaseUser.getIdToken();
        let savedCode = '';
        try {
          savedCode = window.sessionStorage.getItem('hms_admin_code') || '';
        } catch {
          // ignore
        }
        const pwdRes = await fetch('/api/admin/seller/set-password', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            sellerUid: uid,
            password: editSellerForm.sellerPassword.trim(),
            ...(savedCode ? { adminCode: savedCode } : {}),
          }),
        });
        if (!pwdRes.ok) {
          const d = await pwdRes.json().catch(() => ({}));
          showToast(d.error || 'Seller details saved, but password update failed.', 'error');
        }
      }
      setEditingSellerUid(null);
      showToast('Seller details & password saved.', 'success');
      await loadAll();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `profiles/${uid}`);
    } finally {
      setUpdatingSellerUid(null);
    }
  };

  const toggleCoinSeller = async (
    profile: ProfileDoc,
    enable: boolean,
    label = 'COIN SELLER'
  ) => {
    setUpdatingSellerUid(profile.uid);
    try {
      const cleanLabel = enable ? label.trim().slice(0, 32) || 'COIN SELLER' : '';
      await updateDoc(doc(db, 'profiles', profile.uid), {
        isCoinSeller: enable,
        sellerLabel: cleanLabel,
        updatedAt: serverTimestamp(),
      });
      showToast(
        enable
          ? `${profile.fullName} is now an official ${cleanLabel}.`
          : `Removed Coin Seller status from ${profile.fullName}.`,
        'success'
      );
      await loadAll();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `profiles/${profile.uid}`);
    } finally {
      setUpdatingSellerUid(null);
    }
  };

  const jumpToTransferForProfile = async (p: ProfileDoc) => {
    setLookupInput(p.uniqueId || p.uid);
    setSection('transfer');
    try {
      const wSnap = await getDoc(doc(db, 'wallets', p.uid));
      const uDoc = users.find((u) => u.uid === p.uid);
      setSelectedUser({
        uid: p.uid,
        uniqueId: p.uniqueId || uDoc?.uniqueId || p.uid.slice(0, 10),
        fullName: p.fullName,
        email: uDoc?.email || '',
        photoURL: p.photoURL || '',
        level: p.level ?? 0,
        wallet: wSnap.exists() ? (wSnap.data() as WalletDoc) : null,
      });
    } catch {
      // ignore wallet fetch error
    }
  };

  if (!isAdmin) {
    return (
      <div
        dir="ltr"
        className="max-w-md mx-auto my-8 rounded-3xl border border-rose-400/25 bg-[#160e2a] p-7 text-center text-white shadow-2xl"
      >
        <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-500/20 flex items-center justify-center mb-4">
          <Lock className="w-6 h-6 text-rose-400" />
        </div>
        <h1 className="font-display text-xl font-bold text-white">Admin Access Restricted</h1>
        <p className="mt-2 text-xs text-slate-300">
          This panel is only available to authorized administrator Gmail accounts.
        </p>
      </div>
    );
  }

  if (!unlocked) {
    return (
      <div
        dir="ltr"
        className="max-w-md mx-auto my-8 rounded-3xl border border-purple-400/25 bg-[#160e2a] p-7 text-white shadow-2xl text-left"
      >
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-600 via-purple-600 to-pink-600 flex items-center justify-center mb-4">
          <Lock className="w-6 h-6 text-white" />
        </div>
        <h1 className="font-display text-xl font-bold">Admin Panel Login</h1>
        <p className="mt-1 text-xs text-slate-300">
          Enter your Admin Access Code to unlock the Super Admin dashboard.
        </p>
        <form onSubmit={handleVerifyAdminCode} className="mt-5 space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Access Code
            </label>
            <input
              type="password"
              required
              autoFocus
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value)}
              placeholder="Enter admin code"
              className="w-full h-11 px-3.5 rounded-xl bg-white/10 border border-white/15 text-sm text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-pink-500"
            />
          </div>
          {codeError && (
            <p className="text-xs text-rose-400 font-medium">{codeError}</p>
          )}
          <button
            type="submit"
            disabled={verifyingCode}
            className="w-full h-11 rounded-xl bg-gradient-to-r from-blue-600 via-purple-600 to-pink-600 text-white text-sm font-bold disabled:opacity-60 cursor-pointer flex items-center justify-center gap-2"
          >
            <ShieldCheck className="w-4 h-4" />
            {verifyingCode ? 'Verifying...' : 'Unlock Admin Panel'}
          </button>
        </form>
      </div>
    );
  }

  const handleLookupUser = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = lookupInput.trim().toLowerCase();
    if (!q) return;
    const matchedUser = users.find(
      (u) =>
        u.uniqueId?.toLowerCase() === q ||
        u.uid.toLowerCase() === q ||
        u.email?.toLowerCase() === q
    );
    const matchedProfile = profiles.find(
      (p) =>
        p.uid === matchedUser?.uid ||
        p.uniqueId?.toLowerCase() === q ||
        p.uid.toLowerCase() === q ||
        p.fullName?.toLowerCase().includes(q)
    );
    const targetUid = matchedProfile?.uid || matchedUser?.uid;
    if (!targetUid) {
      setSelectedUser(null);
      showToast('No member found matching that User ID, email, or name.', 'error');
      return;
    }
    const uDoc = matchedUser || users.find((u) => u.uid === targetUid);
    try {
      const wSnap = await getDoc(doc(db, 'wallets', targetUid));
      setSelectedUser({
        uid: targetUid,
        uniqueId: matchedProfile?.uniqueId || uDoc?.uniqueId || targetUid.slice(0, 10),
        fullName: matchedProfile?.fullName || uDoc?.email || 'Member',
        email: uDoc?.email || '',
        photoURL: matchedProfile?.photoURL || '',
        level: matchedProfile?.level ?? 0,
        wallet: wSnap.exists() ? (wSnap.data() as WalletDoc) : null,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `wallets/${targetUid}`);
    }
  };

  const handleTransferCoins = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !selectedUser) return;
    const amount = Math.floor(Number(transferAmount));
    if (!Number.isFinite(amount) || amount < 1 || amount > 10000000000) {
      showToast('Enter a valid coin amount between 1 and 10,000,000,000.', 'error');
      return;
    }
    setTransferring(true);
    try {
      const txnId = makeSafeId('adm');
      await updateDoc(doc(db, 'wallets', selectedUser.uid), {
        coinBalance: increment(amount),
        totalRechargedCoins: increment(amount),
        updatedAt: serverTimestamp(),
      });
      const targetProfileDoc = profiles.find((p) => p.uid === selectedUser.uid);
      if (autoTagSeller) {
        await updateDoc(doc(db, 'profiles', selectedUser.uid), {
          isCoinSeller: true,
          sellerLabel: sellerLabelInput.trim().slice(0, 32) || 'COIN SELLER',
          sellerBalanceDisplay: increment(amount),
          updatedAt: serverTimestamp(),
        });
      } else if (targetProfileDoc?.isCoinSeller) {
        await updateDoc(doc(db, 'profiles', selectedUser.uid), {
          sellerBalanceDisplay: increment(amount),
          updatedAt: serverTimestamp(),
        });
      }
      const usdEq = (amount / 3_000_000).toFixed(2);
      await setDoc(doc(db, 'recharge_transactions', txnId), {
        userId: selectedUser.uid,
        packageId: 'admin_transfer',
        coins: amount,
        bonusCoins: 0,
        amountUsd: Number(usdEq),
        currency: 'USD',
        provider: 'manual_bank',
        externalTxnId: (transferNote.trim() || `ADMIN-${Date.now()}`).slice(0, 120),
        idempotencyKey: txnId,
        status: 'verified',
        verifiedBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'notifications', makeSafeId('ntf')), {
        userId: selectedUser.uid,
        type: 'official',
        title: 'HUMSAFAR Official · Coins Added',
        body: `${amount.toLocaleString()} coins ($${usdEq} eq. at $1 = 3,000,000 Coins) have been added to your wallet by Admin.${autoTagSeller ? ' Your COIN SELLER badge is now active.' : ''}`,
        refId: txnId,
        isRead: false,
        createdAt: serverTimestamp(),
      });
      const updatedWallet = await getDoc(doc(db, 'wallets', selectedUser.uid));
      setSelectedUser((prev) =>
        prev
          ? {
              ...prev,
              wallet: updatedWallet.exists() ? (updatedWallet.data() as WalletDoc) : prev.wallet,
            }
          : prev
      );
      if (selectedUser.uid === firebaseUser.uid) {
        await refreshUserDocs();
      }
      setTransferNote('');
      showToast(
        `Transferred ${amount.toLocaleString()} coins to ${selectedUser.fullName}${autoTagSeller ? ' & tagged COIN SELLER' : ''}.`,
        'success'
      );
      loadAll();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `wallets/${selectedUser.uid}`);
    } finally {
      setTransferring(false);
    }
  };

  const toggleBan = async (u: UserDoc) => {
    await updateDoc(doc(db, 'users', u.uid), {
      isBanned: !u.isBanned,
      updatedAt: serverTimestamp(),
    });
    showToast(u.isBanned ? 'User unbanned.' : 'User banned.', 'success');
    loadAll();
  };

  const approveHost = async (h: HostDoc, approve: boolean) => {
    await updateDoc(doc(db, 'hosts', h.uid), {
      isApproved: approve,
      kycStatus: approve ? 'verified' : 'rejected',
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'profiles', h.uid), {
      isHost: approve,
      isVerified: approve,
      updatedAt: serverTimestamp(),
    });
    showToast(approve ? 'Host approved.' : 'Host rejected.', 'success');
    loadAll();
  };

  const verifyRecharge = async (r: RechargeTransactionDoc, approve: boolean) => {
    if (!firebaseUser) return;
    await updateDoc(doc(db, 'recharge_transactions', r.id), {
      status: approve ? 'verified' : 'rejected',
      verifiedBy: firebaseUser.uid,
      updatedAt: serverTimestamp(),
    });
    if (approve) {
      const credit = r.coins + r.bonusCoins;
      await updateDoc(doc(db, 'wallets', r.userId), {
        coinBalance: increment(credit),
        totalRechargedCoins: increment(credit),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'notifications', makeSafeId('ntf')), {
        userId: r.userId,
        type: 'official',
        title: 'HUMSAFAR Official · Coins Added',
        body: `${credit.toLocaleString()} coins have been verified and added to your wallet. Official rate: $1 USD = 3,000,000 Coins.`,
        refId: r.id,
        isRead: false,
        createdAt: serverTimestamp(),
      });
    }
    showToast(approve ? 'Recharge verified & coins credited.' : 'Recharge rejected.', 'success');
    loadAll();
  };

  const reviewWithdrawal = async (
    w: WithdrawalRequestDoc,
    status: 'approved' | 'rejected' | 'paid'
  ) => {
    if (!firebaseUser) return;
    const payoutRef = status === 'paid' ? `PAY-${Date.now()}` : w.payoutRef || '';
    await updateDoc(doc(db, 'withdrawal_requests', w.id), {
      status,
      ...(payoutRef ? { payoutRef } : {}),
      reviewedBy: firebaseUser.uid,
      updatedAt: serverTimestamp(),
    });
    if (status === 'paid') {
      await updateDoc(doc(db, 'wallets', w.hostId), {
        totalWithdrawnCoins: increment(w.amountCoins),
        updatedAt: serverTimestamp(),
      });
    }
    if (status === 'rejected') {
      await updateDoc(doc(db, 'wallets', w.hostId), {
        hostEarningsCoins: increment(w.amountCoins),
        updatedAt: serverTimestamp(),
      });
    }
    await setDoc(doc(db, 'notifications', makeSafeId('ntf')), {
      userId: w.hostId,
      type: 'withdrawal',
      title: `Withdrawal ${status}`,
      body: `Your request for ${w.amountCoins.toLocaleString()} coins is now ${status}.`,
      refId: w.id,
      isRead: false,
      createdAt: serverTimestamp(),
    });
    showToast(`Withdrawal marked ${status}.`, 'success');
    loadAll();
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await setDoc(doc(db, 'app_settings', 'global'), {
      ...formSettings,
      updatedAt: serverTimestamp(),
    });
    await refreshCatalog();
    showToast('Platform settings updated.', 'success');
  };

  const addPackage = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = makeSafeId('pkg');
    await setDoc(doc(db, 'coin_packages', id), {
      title: pkgTitle.trim(),
      coins: pkgCoins,
      bonusCoins: pkgBonus,
      priceUsd: pkgPrice,
      isActive: true,
      sortOrder: packages.length + 1,
      updatedAt: serverTimestamp(),
    });
    setPkgTitle('');
    await refreshCatalog();
    showToast('Coin package added.', 'success');
  };

  const addGift = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = makeSafeId('gift');
    await setDoc(doc(db, 'gifts', id), {
      name: giftName.trim(),
      priceCoins: giftPrice,
      animationType: giftAnim,
      soundType: giftSound,
      isActive: true,
      sortOrder: gifts.length + 1,
      updatedAt: serverTimestamp(),
    });
    setGiftName('');
    await refreshCatalog();
    showToast('Gift added.', 'success');
  };

  const chartData = [
    { name: 'Users', value: users.length },
    { name: 'Hosts', value: hosts.length },
    { name: 'Live Rooms', value: rooms.filter((r) => r.status === 'live').length },
    { name: 'Calls', value: calls.length },
    { name: 'Recharges', value: recharges.length },
    { name: 'Withdrawals', value: withdrawals.length },
    { name: 'Reports', value: reports.filter((r) => r.status === 'open').length },
  ];

  const bannedUsers = users.filter((u) => u.isBanned);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-white">
      {/* Sidebar */}
      <aside className="lg:col-span-3 rounded-2xl border border-white/10 bg-[#1b1033] p-3 h-fit shadow-lg">
        <div className="px-2 py-2 mb-1.5 flex items-center justify-between gap-2 border-b border-white/10">
          <div className="flex items-center gap-1.5 min-w-0">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Back"
                className="w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4 text-white" />
              </button>
            )}
            <h1 className="font-display text-sm font-bold text-white truncate">Super Admin</h1>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={seedInitialCatalog}
              className="text-[11px] font-semibold text-amber-300 hover:underline cursor-pointer"
            >
              Seed
            </button>
            <button
              type="button"
              onClick={() => {
                try {
                  window.sessionStorage.removeItem('hms_admin_unlocked');
                } catch {
                  // ignore
                }
                setUnlocked(false);
              }}
              className="text-[11px] font-semibold text-rose-400 hover:underline cursor-pointer"
            >
              Lock
            </button>
          </div>
        </div>
        <nav className="flex flex-row lg:flex-col gap-1 overflow-x-auto lg:overflow-visible">
          {NAV_ITEMS.map(([key, label]) => {
            const pendingRecharges =
              key === 'recharges'
                ? recharges.filter((r) => r.status === 'pending').length
                : 0;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setSection(key)}
                className={`px-3 py-2 rounded-xl text-left text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer flex items-center justify-between gap-2 transition ${
                  section === key
                    ? 'bg-gradient-to-r from-purple-600 to-pink-600 text-white shadow'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span>{label}</span>
                {pendingRecharges > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold leading-none">
                    {pendingRecharges}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Content */}
      <section className="lg:col-span-9 rounded-2xl border border-white/10 bg-[#180f2e] p-5 sm:p-6 min-h-[520px] text-slate-100 shadow-lg [&_h2]:text-white [&_h3]:text-white [&_label]:text-slate-200 [&_input]:bg-[#221540] [&_input]:text-white [&_input]:border-white/15 [&_input]:placeholder-slate-400 [&_select]:bg-[#221540] [&_select]:text-white [&_select]:border-white/15 [&_textarea]:bg-[#221540] [&_textarea]:text-white [&_textarea]:border-white/15 [&_textarea]:placeholder-slate-400 [&_.bg-white]:!bg-[#21143d] [&_.bg-slate-50]:!bg-[#1d1236] [&_.bg-slate-100]:!bg-white/10 [&_.bg-amber-50]:!bg-amber-500/10 [&_.text-slate-900]:!text-white [&_.text-slate-800]:!text-slate-100 [&_.text-slate-700]:!text-slate-200 [&_.text-slate-600]:!text-slate-300 [&_.text-slate-500]:!text-slate-400 [&_.border-slate-200]:!border-white/10 [&_.border-slate-300]:!border-white/15 [&_.border-slate-100]:!border-white/10 [&_.divide-slate-100>*+*]:!border-white/10 [&_.divide-slate-200>*+*]:!border-white/10 [&_.border-amber-200]:!border-amber-400/30">
        {loading ? (
          <p className="text-sm text-slate-300">Loading admin records...</p>
        ) : section === 'transfer' ? (
          <div className="space-y-6 max-w-xl">
            <div>
              <h2 className="font-display text-xl font-semibold text-white flex items-center gap-2">
                <Coins className="w-5 h-5 text-amber-400" />
                Transfer Coins by User ID
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Search any member by Unique ID (e.g. HMS-XXXXXX), Firebase UID, email, or name and credit coins directly to their wallet.
              </p>
            </div>

            <form onSubmit={handleLookupUser} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={lookupInput}
                  onChange={(e) => setLookupInput(e.target.value)}
                  placeholder="HMS-XXXXXX, email, or name"
                  className="w-full h-11 pl-9 pr-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <button
                type="submit"
                className="px-5 h-11 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
              >
                Find User
              </button>
            </form>

            {/* Quick pick chips for recent members */}
            {profiles.length > 0 && !selectedUser && (
              <div>
                <p className="text-[11px] font-medium text-slate-500 mb-2">Recent Members:</p>
                <div className="flex flex-wrap gap-1.5">
                  {profiles.slice(0, 6).map((p) => (
                    <button
                      key={p.uid}
                      type="button"
                      onClick={() => {
                        setLookupInput(p.uniqueId || p.uid);
                        getDoc(doc(db, 'wallets', p.uid)).then((wSnap) => {
                          const uDoc = users.find((u) => u.uid === p.uid);
                          setSelectedUser({
                            uid: p.uid,
                            uniqueId: p.uniqueId || uDoc?.uniqueId || p.uid.slice(0, 10),
                            fullName: p.fullName,
                            email: uDoc?.email || '',
                            photoURL: p.photoURL || '',
                            level: p.level ?? 0,
                            wallet: wSnap.exists() ? (wSnap.data() as WalletDoc) : null,
                          });
                        });
                      }}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs text-slate-700 cursor-pointer"
                    >
                      {p.fullName} · <span className="font-mono">{p.uniqueId}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {selectedUser && (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {selectedUser.photoURL ? (
                      <img
                        src={selectedUser.photoURL}
                        alt={selectedUser.fullName}
                        referrerPolicy="no-referrer"
                        className="w-11 h-11 rounded-full object-cover shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-full bg-purple-600 text-white font-bold flex items-center justify-center shrink-0">
                        {selectedUser.fullName.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="font-semibold text-sm text-slate-900 truncate">
                          {selectedUser.fullName}
                        </p>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${getLevelBadgeClasses(
                            selectedUser.level
                          )}`}
                        >
                          Lv.{selectedUser.level}
                        </span>
                      </div>
                      <p className="text-[11px] font-mono text-slate-500">
                        ID: {selectedUser.uniqueId}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-[10px] text-slate-500">Current Balance</p>
                    <p className="font-mono text-base font-bold text-amber-600 tabular-nums">
                      {(selectedUser.wallet?.coinBalance ?? 0).toLocaleString()} coins
                    </p>
                  </div>
                </div>

                <form onSubmit={handleTransferCoins} className="space-y-3 pt-2 border-t border-slate-200">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Quick Amounts <span className="text-slate-400 font-normal">($1 = 3,000,000 Coins)</span>
                    </label>
                    <div className="grid grid-cols-5 gap-1.5">
                      {QUICK_TRANSFER_AMOUNTS.map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setTransferAmount(amt)}
                          className={`py-2 rounded-lg text-[10px] font-mono font-semibold border cursor-pointer ${
                            transferAmount === amt
                              ? 'bg-blue-700 border-blue-700 text-white'
                              : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {Math.round(amt / 1_000_000)}M (${Math.round(amt / 3_000_000)})
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Coin Amount{' '}
                      <span className="font-mono text-amber-600">
                        (≈ ${(Math.max(0, Number(transferAmount) || 0) / 3_000_000).toFixed(2)} USD)
                      </span>
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={10000000000}
                      required
                      value={transferAmount}
                      onChange={(e) => setTransferAmount(Number(e.target.value))}
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 font-mono text-sm"
                    />
                  </div>

                  <label className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoTagSeller}
                      onChange={(e) => setAutoTagSeller(e.target.checked)}
                      className="w-4 h-4 accent-amber-500"
                    />
                    <span className="text-xs font-semibold text-amber-900">
                      Auto-apply gold <span className="font-extrabold">COIN SELLER</span> tag to this ID
                    </span>
                  </label>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Note / Reference (optional)
                    </label>
                    <input
                      value={transferNote}
                      onChange={(e) => setTransferNote(e.target.value)}
                      placeholder="Official reseller / bonus transfer"
                      maxLength={120}
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={transferring}
                    className="w-full h-11 rounded-xl bg-gradient-to-r from-blue-700 to-purple-700 text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    {transferring
                      ? 'Transferring...'
                      : `Transfer ${Number(transferAmount || 0).toLocaleString()} Coins`}
                  </button>
                </form>
              </div>
            )}
          </div>
        ) : section === 'sellers' ? (
          <div className="space-y-6">
            <div>
              <h2 className="font-display text-xl font-semibold text-slate-900 flex items-center gap-2">
                <Store className="w-5 h-5 text-amber-500" />
                Offline Coin Seller IDs
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Transferring coins auto-tags a member as <span className="font-semibold text-amber-600">COIN SELLER</span>. Edit each seller&apos;s WhatsApp, country, orders count, and displayed balance below. Official rate: <span className="font-mono font-bold text-slate-800">$1 USD = 3,000,000 Coins</span>.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2 relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={sellerSearch}
                  onChange={(e) => setSellerSearch(e.target.value)}
                  placeholder="Search member by ID (HMS-XXXXXX), name, email, or UID"
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <input
                value={sellerLabelInput}
                onChange={(e) => setSellerLabelInput(e.target.value)}
                maxLength={32}
                placeholder="Badge label (e.g. COIN SELLER)"
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-amber-700"
              />
            </div>

            {/* Active Coin Sellers */}
            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <BadgeCheck className="w-4 h-4 text-amber-600" />
                  Active Coin Sellers ({profiles.filter((p) => p.isCoinSeller).length})
                </h3>
              </div>

              {profiles.filter((p) => p.isCoinSeller).length === 0 ? (
                <p className="text-xs text-slate-500">
                  No offline coin sellers assigned yet. Transfer coins or pick any member below to promote them.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {profiles
                    .filter((p) => p.isCoinSeller)
                    .map((p) => {
                      const isEditing = editingSellerUid === p.uid;
                      return (
                        <div
                          key={p.uid}
                          className="rounded-xl bg-white border border-amber-200/80 px-3.5 py-3 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              {p.photoURL ? (
                                <img
                                  src={p.photoURL}
                                  alt={p.fullName}
                                  referrerPolicy="no-referrer"
                                  className="w-9 h-9 rounded-full object-cover shrink-0"
                                />
                              ) : (
                                <div className="w-9 h-9 rounded-full bg-amber-500 text-slate-950 font-bold text-xs flex items-center justify-center shrink-0">
                                  {p.fullName.charAt(0).toUpperCase()}
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-sm font-semibold text-slate-900 truncate">
                                    {p.fullName}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-full bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 text-[9px] font-extrabold uppercase tracking-wide">
                                    {p.sellerLabel || 'COIN SELLER'}
                                  </span>
                                </div>
                                <p className="text-[11px] font-mono text-slate-500">
                                  ID: {p.uniqueId || p.uid.slice(0, 10)}
                                  {p.sellerWhatsapp ? ` · WA: ${p.sellerWhatsapp}` : ''}
                                  {p.sellerCountry ? ` · ${p.sellerCountry}` : ''}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                              <button
                                type="button"
                                onClick={() => (isEditing ? setEditingSellerUid(null) : openEditSeller(p))}
                                className="px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                {isEditing ? 'Close' : 'Edit Details'}
                              </button>
                              <button
                                type="button"
                                onClick={() => jumpToTransferForProfile(p)}
                                className="px-2.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Transfer Coins
                              </button>
                              <button
                                type="button"
                                disabled={updatingSellerUid === p.uid}
                                onClick={() => toggleCoinSeller(p, false)}
                                className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold disabled:opacity-50 cursor-pointer"
                              >
                                Remove
                              </button>
                            </div>
                          </div>

                          {isEditing && (
                            <div className="pt-3 border-t border-amber-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                              <div>
                                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                  Tag Label
                                </label>
                                <input
                                  value={editSellerForm.sellerLabel}
                                  onChange={(e) =>
                                    setEditSellerForm((f) => ({ ...f, sellerLabel: e.target.value }))
                                  }
                                  maxLength={32}
                                  placeholder="COIN SELLER"
                                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                  WhatsApp Number
                                </label>
                                <input
                                  value={editSellerForm.sellerWhatsapp}
                                  onChange={(e) =>
                                    setEditSellerForm((f) => ({ ...f, sellerWhatsapp: e.target.value }))
                                  }
                                  maxLength={32}
                                  placeholder="+92-3001234567"
                                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs font-mono"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                  Country
                                </label>
                                <input
                                  value={editSellerForm.sellerCountry}
                                  onChange={(e) =>
                                    setEditSellerForm((f) => ({ ...f, sellerCountry: e.target.value }))
                                  }
                                  maxLength={48}
                                  placeholder="Pakistan / India"
                                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                  Orders (Last 3 Days)
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  value={editSellerForm.sellerOrdersCount}
                                  onChange={(e) =>
                                    setEditSellerForm((f) => ({
                                      ...f,
                                      sellerOrdersCount: Number(e.target.value),
                                    }))
                                  }
                                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs font-mono"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                  Display Balance (Coins)
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  max={10000000000}
                                  value={editSellerForm.sellerBalanceDisplay}
                                  onChange={(e) =>
                                    setEditSellerForm((f) => ({
                                      ...f,
                                      sellerBalanceDisplay: Number(e.target.value),
                                    }))
                                  }
                                  placeholder="30000000"
                                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs font-mono"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                  Set / Reset Seller Password (4+ chars)
                                </label>
                                <input
                                  type="text"
                                  value={editSellerForm.sellerPassword}
                                  onChange={(e) =>
                                    setEditSellerForm((f) => ({
                                      ...f,
                                      sellerPassword: e.target.value,
                                    }))
                                  }
                                  minLength={4}
                                  maxLength={64}
                                  placeholder="Leave blank to keep current"
                                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs font-mono"
                                />
                              </div>
                              <div className="flex items-end">
                                <button
                                  type="button"
                                  disabled={updatingSellerUid === p.uid}
                                  onClick={() => saveSellerDetails(p.uid)}
                                  className="w-full h-9 rounded-lg bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 text-xs font-extrabold disabled:opacity-50 cursor-pointer"
                                >
                                  {updatingSellerUid === p.uid ? 'Saving...' : 'Save Seller Details'}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                </div>
              )}
            </div>

            {/* Other Members List */}
            <div className="space-y-2">
              <h3 className="text-sm font-bold text-slate-900">Assign Member as Coin Seller</h3>
              <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 overflow-hidden">
                {profiles
                  .filter((p) => {
                    if (p.isCoinSeller) return false;
                    const q = sellerSearch.trim().toLowerCase();
                    if (!q) return true;
                    const uDoc = users.find((u) => u.uid === p.uid);
                    return (
                      p.fullName.toLowerCase().includes(q) ||
                      (p.uniqueId || '').toLowerCase().includes(q) ||
                      p.uid.toLowerCase().includes(q) ||
                      (uDoc?.email || '').toLowerCase().includes(q)
                    );
                  })
                  .slice(0, 25)
                  .map((p) => {
                    const uDoc = users.find((u) => u.uid === p.uid);
                    return (
                      <div
                        key={p.uid}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-white hover:bg-slate-50"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {p.photoURL ? (
                            <img
                              src={p.photoURL}
                              alt={p.fullName}
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 rounded-full object-cover shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-purple-600 text-white font-bold text-xs flex items-center justify-center shrink-0">
                              {p.fullName.charAt(0).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 truncate">
                              {p.fullName}
                            </p>
                            <p className="text-[11px] font-mono text-slate-500 truncate">
                              ID: {p.uniqueId || p.uid.slice(0, 10)}
                              {uDoc?.email ? ` · ${uDoc.email}` : ''}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={updatingSellerUid === p.uid}
                          onClick={() => toggleCoinSeller(p, true, sellerLabelInput)}
                          className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-amber-400 to-yellow-500 hover:brightness-95 text-slate-950 text-[11px] font-extrabold disabled:opacity-50 cursor-pointer shrink-0"
                        >
                          {updatingSellerUid === p.uid ? 'Saving...' : 'Make Coin Seller'}
                        </button>
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>
        ) : section === 'analytics' ? (
          <div className="space-y-6">
            <h2 className="font-display text-xl font-semibold text-slate-900">
              Platform Analytics &amp; Reports
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {[
                ['Total Users', users.length],
                ['Verified Recharges', recharges.filter((r) => r.status === 'verified').length],
                ['Pending Withdrawals', withdrawals.filter((w) => w.status === 'pending').length],
                ['Open Reports', reports.filter((r) => r.status === 'open').length],
              ].map(([l, v]) => (
                <div key={String(l)} className="rounded-xl border border-slate-200 p-4">
                  <p className="text-xs text-slate-500">{l}</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                    {v}
                  </p>
                </div>
              ))}
            </div>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="value" fill="#1d4ed8" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        ) : section === 'banners' ? (
          <div className="space-y-6">
            <div>
              <h2 className="font-display text-xl font-semibold text-slate-900 flex items-center gap-2">
                <ImageIcon className="w-5 h-5 text-purple-600" />
                Event Banners Manager (Add &amp; Replace)
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Add new featured banners or click Replace on any existing banner to update its image and text on Home.
              </p>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!bannerTitle.trim()) return;
                setSavingBanner(true);
                try {
                  const id = editingBannerId || makeSafeId('bnr');
                  await setDoc(doc(db, 'event_banners', id), {
                    title: bannerTitle.trim().slice(0, 120),
                    subtitle: bannerSubtitle.trim().slice(0, 200),
                    cta: bannerCta.trim().slice(0, 32) || 'Open',
                    targetTab: bannerTargetTab,
                    gradient: bannerGradient,
                    imageUrl: bannerImageUrl.trim().slice(0, 600),
                    isActive: true,
                    sortOrder: editingBannerId
                      ? banners.find((b) => b.id === editingBannerId)?.sortOrder ?? 0
                      : banners.length + 1,
                    updatedAt: serverTimestamp(),
                  });
                  showToast(
                    editingBannerId ? 'Event banner replaced!' : 'Event banner added!',
                    'success'
                  );
                  setEditingBannerId(null);
                  setBannerTitle('');
                  setBannerSubtitle('');
                  setBannerCta('Open');
                  setBannerImageUrl('');
                  loadAll();
                } catch (err) {
                  handleFirestoreError(err, OperationType.WRITE, 'event_banners');
                } finally {
                  setSavingBanner(false);
                }
              }}
              className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3 max-w-xl"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  {editingBannerId ? 'Replace Existing Banner' : 'Add New Event Banner'}
                </h3>
                {editingBannerId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingBannerId(null);
                      setBannerTitle('');
                      setBannerSubtitle('');
                      setBannerCta('Open');
                      setBannerImageUrl('');
                    }}
                    className="text-xs font-medium text-rose-600 hover:underline cursor-pointer"
                  >
                    Cancel Replace
                  </button>
                )}
              </div>

              <input
                required
                value={bannerTitle}
                onChange={(e) => setBannerTitle(e.target.value)}
                placeholder="Banner Title (e.g. Royal Eid Gala · 1M Gifts)"
                className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm"
              />
              <input
                value={bannerSubtitle}
                onChange={(e) => setBannerSubtitle(e.target.value)}
                placeholder="Short subtitle..."
                className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm"
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  value={bannerCta}
                  onChange={(e) => setBannerCta(e.target.value)}
                  placeholder="Button text"
                  className="h-10 px-3 rounded-xl border border-slate-300 bg-white text-xs"
                />
                <select
                  value={bannerTargetTab}
                  onChange={(e) => setBannerTargetTab(e.target.value as AppTab)}
                  className="h-10 px-3 rounded-xl border border-slate-300 bg-white text-xs"
                >
                  <option value="store">Store</option>
                  <option value="svip">VIP</option>
                  <option value="live">Live Rooms</option>
                  <option value="wallet">Wallet</option>
                  <option value="invite">Invite</option>
                </select>
                <select
                  value={bannerGradient}
                  onChange={(e) => setBannerGradient(e.target.value)}
                  className="h-10 px-3 rounded-xl border border-slate-300 bg-white text-xs"
                >
                  <option value="from-blue-800 via-purple-700 to-pink-600">Royal Violet</option>
                  <option value="from-amber-600 via-orange-600 to-rose-700">Gold Sunset</option>
                  <option value="from-emerald-700 via-teal-600 to-sky-700">Emerald Wave</option>
                  <option value="from-indigo-800 via-violet-700 to-fuchsia-600">Party Neon</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="px-3.5 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  {uploadingBannerImg ? 'Uploading...' : 'Upload Banner Image'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file || !firebaseUser) return;
                      if (file.size > 5 * 1024 * 1024) {
                        showToast('Banner image must be under 5 MB.', 'error');
                        return;
                      }
                      setUploadingBannerImg(true);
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
                        if (res.ok && data.url) {
                          setBannerImageUrl(String(data.url));
                          showToast('Banner image uploaded!', 'success');
                        } else {
                          showToast(data.error || 'Image upload failed.', 'error');
                        }
                      } catch {
                        showToast('Upload error.', 'error');
                      } finally {
                        setUploadingBannerImg(false);
                      }
                    }}
                  />
                </label>
                <input
                  value={bannerImageUrl}
                  onChange={(e) => setBannerImageUrl(e.target.value)}
                  placeholder="Or paste image URL"
                  className="flex-1 min-w-[160px] h-9 px-3 rounded-xl border border-slate-300 bg-white text-xs"
                />
              </div>

              {bannerImageUrl && (
                <div className="h-20 rounded-xl overflow-hidden border border-slate-200 relative">
                  <img src={bannerImageUrl} alt="Banner preview" className="w-full h-full object-cover" />
                </div>
              )}

              <button
                type="submit"
                disabled={savingBanner}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 text-white text-xs font-bold disabled:opacity-60 cursor-pointer"
              >
                {savingBanner
                  ? 'Saving...'
                  : editingBannerId
                  ? 'Save Replaced Banner'
                  : 'Add Event Banner'}
              </button>
            </form>

            <div className="space-y-2.5">
              <h3 className="text-sm font-bold text-slate-800">Active Banners ({banners.length})</h3>
              {banners.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No custom banners yet — Home is showing default featured banners. Add one above to replace them.
                </p>
              ) : (
                banners.map((b) => (
                  <div
                    key={b.id}
                    className="rounded-2xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3 bg-white"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div
                        className={`w-24 h-12 rounded-xl overflow-hidden bg-gradient-to-r ${
                          b.gradient || 'from-purple-700 to-pink-600'
                        } shrink-0 flex items-center justify-center`}
                      >
                        {b.imageUrl ? (
                          <img src={b.imageUrl} alt={b.title} className="w-full h-full object-cover" />
                        ) : (
                          <ImageIcon className="w-5 h-5 text-white/70" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">{b.title}</p>
                        <p className="text-xs text-slate-500 truncate">{b.subtitle}</p>
                        <p className="text-[10px] text-purple-700 font-semibold mt-0.5">
                          CTA: {b.cta} → {b.targetTab}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingBannerId(b.id);
                          setBannerTitle(b.title);
                          setBannerSubtitle(b.subtitle);
                          setBannerCta(b.cta || 'Open');
                          setBannerTargetTab((b.targetTab || 'store') as AppTab);
                          setBannerGradient(b.gradient || 'from-blue-800 via-purple-700 to-pink-600');
                          setBannerImageUrl(b.imageUrl || '');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" /> Replace
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await deleteDoc(doc(db, 'event_banners', b.id));
                            showToast('Banner removed.', 'success');
                            loadAll();
                          } catch (err) {
                            handleFirestoreError(err, OperationType.DELETE, `event_banners/${b.id}`);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : section === 'agencies' ? (
          <div className="space-y-6">
            <div>
              <h2 className="font-display text-xl font-semibold text-slate-900 flex items-center gap-2">
                <Building2 className="w-5 h-5 text-purple-600" />
                Agencies &amp; Hosts Management
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Manage all agencies, verify/reject host CNICs, reset 7-day weekly targets (earned coins are never removed), and pay commission reports (15 hosts = 5%, 25+ hosts = 7%).
              </p>
            </div>

            {!isAdmin && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                Unlocked with Admin Code. Sign in with your verified owner account (happ57853@gmail.com) for full database write permissions.
              </div>
            )}

            {/* Pending Agency Owner Applications (CNIC photo, owner photo, 10+ hosts plan, experience) */}
            {agencies.filter((a) => a.status === 'pending').length > 0 && (
              <div className="rounded-2xl border border-amber-300 bg-amber-50/70 p-4 space-y-3">
                <h3 className="text-sm font-bold text-amber-900">
                  Pending Agency Owner Applications ({agencies.filter((a) => a.status === 'pending').length})
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {agencies
                    .filter((a) => a.status === 'pending')
                    .map((ag) => (
                      <div key={ag.id} className="rounded-xl bg-white border border-amber-200 p-3.5 space-y-2.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-bold text-sm text-slate-900">{ag.name}</p>
                            <p className="text-[11px] text-slate-500">
                              Applicant: {ag.ownerName} ({ag.ownerUniqueId}) · {ag.country}
                            </p>
                            <p className="text-[11px] font-mono text-purple-700 font-semibold mt-0.5">
                              Planned Hosts: {ag.hostCountPlan || 10} · CNIC: {ag.cnicMasked || 'Submitted'}
                            </p>
                          </div>
                          <span className="px-2 py-0.5 rounded bg-amber-200 text-amber-950 text-[10px] font-bold uppercase">
                            Pending
                          </span>
                        </div>
                        {ag.experienceText && (
                          <p className="text-[11px] text-slate-700 bg-slate-50 rounded-lg p-2">
                            <strong>Experience:</strong> {ag.experienceText}
                          </p>
                        )}
                        <div className="flex items-center gap-2">
                          {ag.cnicPhotoUrl && (
                            <a href={ag.cnicPhotoUrl} target="_blank" rel="noopener noreferrer" className="text-center">
                              <img src={ag.cnicPhotoUrl} alt="CNIC" className="w-24 h-14 rounded-lg object-cover border border-slate-300" />
                              <span className="block text-[9px] text-slate-500 mt-0.5">CNIC Photo</span>
                            </a>
                          )}
                          {ag.ownerPhotoUrl && (
                            <a href={ag.ownerPhotoUrl} target="_blank" rel="noopener noreferrer" className="text-center">
                              <img src={ag.ownerPhotoUrl} alt="Owner" className="w-14 h-14 rounded-lg object-cover border border-slate-300" />
                              <span className="block text-[9px] text-slate-500 mt-0.5">Owner Photo</span>
                            </a>
                          )}
                        </div>
                        <div className="flex gap-2 pt-1">
                          <button
                            type="button"
                            onClick={async () => {
                              await updateDoc(doc(db, 'agencies', ag.id), {
                                status: 'active',
                                updatedAt: serverTimestamp(),
                              });
                              showToast(`${ag.name} approved! Agency Dashboard unlocked.`, 'success');
                              loadAll();
                            }}
                            className="flex-1 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                          >
                            Approve Agency
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await updateDoc(doc(db, 'agencies', ag.id), {
                                status: 'suspended',
                                updatedAt: serverTimestamp(),
                              });
                              showToast(`${ag.name} rejected.`, 'info');
                              loadAll();
                            }}
                            className="px-3 py-2 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-700 font-bold cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {/* Agencies Table */}
            <div className="rounded-2xl border border-slate-200 overflow-x-auto">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
                All Agencies ({agencies.length})
              </div>
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 text-left">
                  <tr>
                    <th className="px-3 py-2">Agency / Owner</th>
                    <th className="px-3 py-2 text-right">Hosts</th>
                    <th className="px-3 py-2 text-right">Rate</th>
                    <th className="px-3 py-2 text-right">All-Time Coins</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {agencies.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                        No agencies created yet.
                      </td>
                    </tr>
                  ) : (
                    agencies.map((ag) => {
                      const approvedCount = agencyMembers.filter(
                        (m) => m.agencyId === ag.id && m.status === 'approved'
                      ).length;
                      const tier = calculateAgencyCommissionRate(approvedCount);
                      return (
                        <tr key={ag.id}>
                          <td className="px-3 py-2.5">
                            <div className="font-bold text-slate-900">{ag.name}</div>
                            <div className="text-[11px] text-slate-500">
                              {ag.ownerName} · {ag.ownerUniqueId}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono">{approvedCount}</td>
                          <td className="px-3 py-2.5 text-right font-mono font-bold text-purple-700">
                            {tier}%
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            {(ag.totalCoinsEarnedAllTime || 0).toLocaleString()}
                          </td>
                          <td className="px-3 py-2.5 capitalize font-semibold">{ag.status}</td>
                          <td className="px-3 py-2.5 text-right space-x-1.5 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={async () => {
                                await updateDoc(doc(db, 'agencies', ag.id), {
                                  status: ag.status === 'active' ? 'suspended' : 'active',
                                  updatedAt: serverTimestamp(),
                                });
                                showToast(
                                  ag.status === 'active' ? 'Agency suspended.' : 'Agency activated.',
                                  'success'
                                );
                                loadAll();
                              }}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                                ag.status === 'active'
                                  ? 'bg-rose-100 text-rose-700'
                                  : 'bg-emerald-600 text-white'
                              }`}
                            >
                              {ag.status === 'active' ? 'Suspend' : 'Approve'}
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const now = Date.now();
                                await updateDoc(doc(db, 'agencies', ag.id), {
                                  weeklyLiveMinutes: 0,
                                  weeklyGiftCoins: 0,
                                  weekStartedAtMs: now,
                                  weekEndsAtMs: now + WEEK_DURATION_MS,
                                  updatedAt: serverTimestamp(),
                                });
                                showToast('Weekly target reset (earned coins preserved).', 'success');
                                loadAll();
                              }}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <RefreshCw className="w-3 h-3" /> Reset Week
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Agency Hosts & CNIC Verification */}
            <div className="rounded-2xl border border-slate-200 overflow-x-auto">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
                All Agency Hosts &amp; CNIC Verification ({agencyMembers.filter((m) => m.status === 'approved').length})
              </div>
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 text-left">
                  <tr>
                    <th className="px-3 py-2">Host</th>
                    <th className="px-3 py-2">Agency</th>
                    <th className="px-3 py-2">CNIC (Masked)</th>
                    <th className="px-3 py-2">Today 3h Target</th>
                    <th className="px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {agencyMembers
                    .filter((m) => m.status === 'approved')
                    .map((m) => {
                      const todayMins = m.todayDateKey === getTodayDateKey() ? m.todayLiveMinutes : 0;
                      const pct = Math.min(100, Math.round((todayMins / HOST_DAILY_LIVE_TARGET_MINUTES) * 100));
                      return (
                        <tr key={m.id}>
                          <td className="px-3 py-2.5">
                            <div className="font-semibold text-slate-900">{m.fullName}</div>
                            <div className="text-[11px] font-mono text-slate-500">
                              ID: {m.uniqueId} · Age {m.age}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">{m.agencyName}</td>
                          <td className="px-3 py-2.5 font-mono">
                            <div>{m.cnicMasked}</div>
                            <div className="text-[10px] font-bold uppercase text-purple-700">
                              {m.cnicStatus}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 font-mono">
                            {formatMinutesToHours(todayMins)} / 3h ({pct}%)
                          </td>
                          <td className="px-3 py-2.5 text-right space-x-1 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={async () => {
                                await updateDoc(doc(db, 'agency_members', m.id), {
                                  cnicStatus: 'verified',
                                  updatedAt: serverTimestamp(),
                                });
                                showToast(`${m.fullName} CNIC verified.`, 'success');
                                loadAll();
                              }}
                              className="px-2 py-1 rounded bg-emerald-600 text-white text-[10px] font-bold cursor-pointer"
                            >
                              Verify CNIC
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await updateDoc(doc(db, 'agency_members', m.id), {
                                  cnicStatus: 'rejected',
                                  updatedAt: serverTimestamp(),
                                });
                                showToast(`${m.fullName} CNIC rejected.`, 'success');
                                loadAll();
                              }}
                              className="px-2 py-1 rounded bg-amber-500 text-white text-[10px] font-bold cursor-pointer"
                            >
                              Reject
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await updateDoc(doc(db, 'agency_members', m.id), {
                                  status: 'removed',
                                  updatedAt: serverTimestamp(),
                                });
                                showToast(`${m.fullName} removed from agency.`, 'success');
                                loadAll();
                              }}
                              className="px-2 py-1 rounded bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                            >
                              Remove
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>

            {/* Agency Commission Reports Payout */}
            <div className="rounded-2xl border border-slate-200 overflow-x-auto">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
                Agency Commission Reports ({agencyCommissions.length}) · Pending Applications: {agencyApps.filter((a) => a.status === 'pending').length}
              </div>
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 text-left">
                  <tr>
                    <th className="px-3 py-2">Agency</th>
                    <th className="px-3 py-2">Period</th>
                    <th className="px-3 py-2 text-right">Hosts / Rate</th>
                    <th className="px-3 py-2 text-right">Commission</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {agencyCommissions.map((c) => (
                    <tr key={c.id}>
                      <td className="px-3 py-2.5 font-semibold">{c.agencyName}</td>
                      <td className="px-3 py-2.5">{c.periodLabel}</td>
                      <td className="px-3 py-2.5 text-right font-mono">
                        {c.approvedHostsCount} ({c.commissionRatePct}%)
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-700">
                        {c.commissionCoins.toLocaleString()}
                      </td>
                      <td className="px-3 py-2.5 capitalize font-semibold">{c.status}</td>
                      <td className="px-3 py-2.5 text-right">
                        {c.status === 'pending' && firebaseUser && (
                          <button
                            type="button"
                            onClick={async () => {
                              await updateDoc(doc(db, 'agency_commissions', c.id), {
                                status: 'paid',
                                paidBy: firebaseUser.uid,
                                updatedAt: serverTimestamp(),
                              });
                              if (c.commissionCoins > 0) {
                                await updateDoc(doc(db, 'wallets', c.ownerId), {
                                  coinBalance: increment(c.commissionCoins),
                                  updatedAt: serverTimestamp(),
                                });
                                await updateDoc(doc(db, 'agencies', c.agencyId), {
                                  totalCoinsEarnedAllTime: increment(c.commissionCoins),
                                  totalCommissionPaidCoins: increment(c.commissionCoins),
                                  updatedAt: serverTimestamp(),
                                });
                              }
                              showToast('Commission marked paid & credited!', 'success');
                              loadAll();
                            }}
                            className="px-2.5 py-1 rounded bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Mark Paid &amp; Credit
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : section === 'users' || section === 'banned' ? (
          <div className="space-y-4 overflow-x-auto">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                {section === 'banned' ? 'Blocked IDs' : 'Block / Unblock User ID'}
              </h2>
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={userSearchFilter}
                  onChange={(e) => setUserSearchFilter(e.target.value)}
                  placeholder="Search ID, name or email..."
                  className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-300 text-xs"
                />
              </div>
            </div>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 text-left">
                <tr>
                  <th className="px-3 py-2">ID</th>
                  <th className="px-3 py-2">Name / Email</th>
                  <th className="px-3 py-2">Level</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(section === 'banned' ? bannedUsers : users)
                  .filter((u) => {
                    const q = userSearchFilter.trim().toLowerCase();
                    if (!q) return true;
                    const p = profiles.find((pr) => pr.uid === u.uid);
                    return `${u.uniqueId} ${u.email} ${p?.fullName || ''}`.toLowerCase().includes(q);
                  })
                  .map((u) => {
                    const p = profiles.find((pr) => pr.uid === u.uid);
                    const lvl = p?.level ?? 0;
                    return (
                      <tr key={u.uid}>
                        <td className="px-3 py-2 font-mono font-bold text-slate-900">
                          {u.uniqueId}
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-semibold text-slate-900">{p?.fullName || 'Member'}</div>
                          <div className="text-[11px] text-slate-500">{u.email}</div>
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${getLevelBadgeClasses(
                              lvl
                            )}`}
                          >
                            Lv.{lvl}
                          </span>
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              u.isBanned
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            {u.isBanned ? 'Blocked' : 'Active'}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => toggleBan(u)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                              u.isBanned
                                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                : 'bg-rose-600 hover:bg-rose-700 text-white'
                            }`}
                          >
                            {u.isBanned ? 'Unblock ID' : 'Block ID'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        ) : section === 'hosts' ? (
          <div className="space-y-4 overflow-x-auto">
            <h2 className="font-display text-lg font-semibold text-slate-900">Host Management</h2>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 text-left">
                <tr>
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">Rate/min</th>
                  <th className="px-3 py-2">KYC</th>
                  <th className="px-3 py-2">Approved</th>
                  <th className="px-3 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {hosts.map((h) => (
                  <tr key={h.uid}>
                    <td className="px-3 py-2 font-medium">{h.displayName}</td>
                    <td className="px-3 py-2 font-mono tabular-nums">{h.ratePerMin}</td>
                    <td className="px-3 py-2 capitalize">{h.kycStatus}</td>
                    <td className="px-3 py-2">{h.isApproved ? 'Yes' : 'Pending'}</td>
                    <td className="px-3 py-2 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => approveHost(h, true)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white cursor-pointer"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => approveHost(h, false)}
                        className="px-2.5 py-1 rounded-lg bg-rose-600 text-white cursor-pointer"
                      >
                        Reject
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : section === 'rooms' ? (
          <div className="space-y-4 overflow-x-auto">
            <h2 className="font-display text-lg font-semibold text-slate-900">Live Room Management</h2>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 text-left">
                <tr>
                  <th className="px-3 py-2">Title</th>
                  <th className="px-3 py-2">Host</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Gifts</th>
                  <th className="px-3 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rooms.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2 font-medium">{r.title}</td>
                    <td className="px-3 py-2">{r.hostName}</td>
                    <td className="px-3 py-2 capitalize">{r.status}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      {r.totalGiftCoins.toLocaleString()}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {r.status === 'live' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await updateDoc(doc(db, 'rooms', r.id), {
                              status: 'ended',
                              updatedAt: serverTimestamp(),
                            });
                            loadAll();
                          }}
                          className="px-2.5 py-1 rounded-lg bg-rose-600 text-white cursor-pointer"
                        >
                          Force End
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : section === 'calls' ? (
          <div className="space-y-4 overflow-x-auto">
            <h2 className="font-display text-lg font-semibold text-slate-900">Video Call Management</h2>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 text-left">
                <tr>
                  <th className="px-3 py-2">Caller</th>
                  <th className="px-3 py-2">Callee</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {calls.map((c) => (
                  <tr key={c.id}>
                    <td className="px-3 py-2">{c.callerName}</td>
                    <td className="px-3 py-2">{c.calleeName}</td>
                    <td className="px-3 py-2 capitalize">{c.status}</td>
                    <td className="px-3 py-2 text-right font-mono">{c.durationSeconds}s</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : section === 'packages' ? (
          <div className="space-y-5">
            <h2 className="font-display text-lg font-semibold text-slate-900">Coin Packages</h2>
            <form onSubmit={addPackage} className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <input
                required
                placeholder="Title"
                value={pkgTitle}
                onChange={(e) => setPkgTitle(e.target.value)}
                className="h-9 px-3 rounded-lg border border-slate-300 text-xs"
              />
              <input
                type="number"
                placeholder="Coins"
                value={pkgCoins}
                onChange={(e) => setPkgCoins(Number(e.target.value))}
                className="h-9 px-3 rounded-lg border border-slate-300 text-xs"
              />
              <input
                type="number"
                placeholder="Bonus"
                value={pkgBonus}
                onChange={(e) => setPkgBonus(Number(e.target.value))}
                className="h-9 px-3 rounded-lg border border-slate-300 text-xs"
              />
              <input
                type="number"
                step="0.01"
                placeholder="USD"
                value={pkgPrice}
                onChange={(e) => setPkgPrice(Number(e.target.value))}
                className="h-9 px-3 rounded-lg border border-slate-300 text-xs"
              />
              <button
                type="submit"
                className="h-9 rounded-lg bg-blue-700 text-white text-xs font-semibold cursor-pointer"
              >
                Add Package
              </button>
            </form>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 text-left">
                <tr>
                  <th className="px-3 py-2">Title</th>
                  <th className="px-3 py-2 text-right">Coins</th>
                  <th className="px-3 py-2 text-right">Bonus</th>
                  <th className="px-3 py-2 text-right">USD</th>
                  <th className="px-3 py-2 text-right">Toggle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {packages.map((p: CoinPackageDoc) => (
                  <tr key={p.id}>
                    <td className="px-3 py-2 font-medium">{p.title}</td>
                    <td className="px-3 py-2 text-right font-mono">{p.coins.toLocaleString()}</td>
                    <td className="px-3 py-2 text-right font-mono">{p.bonusCoins.toLocaleString()}</td>
                    <td className="px-3 py-2 text-right font-mono">${p.priceUsd}</td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          await updateDoc(doc(db, 'coin_packages', p.id), {
                            isActive: !p.isActive,
                            updatedAt: serverTimestamp(),
                          });
                          refreshCatalog();
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 cursor-pointer"
                      >
                        {p.isActive ? 'Disable' : 'Enable'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : section === 'gifts' ? (
          <div className="space-y-5">
            <h2 className="font-display text-lg font-semibold text-slate-900">Gift Management</h2>
            <form onSubmit={addGift} className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <input
                required
                placeholder="Gift name"
                value={giftName}
                onChange={(e) => setGiftName(e.target.value)}
                className="h-9 px-3 rounded-lg border border-slate-300 text-xs"
              />
              <input
                type="number"
                placeholder="Price coins"
                value={giftPrice}
                onChange={(e) => setGiftPrice(Number(e.target.value))}
                className="h-9 px-3 rounded-lg border border-slate-300 text-xs"
              />
              <select
                value={giftAnim}
                onChange={(e) => setGiftAnim(e.target.value as GiftAnimationType)}
                className="h-9 px-2 rounded-lg border border-slate-300 bg-white text-xs"
              >
                {['rose', 'heart', 'teddy', 'crown', 'diamond', 'car', 'lovebox', 'universe', 'castle'].map(
                  (a) => (
                    <option key={a} value={a}>{a}</option>
                  )
                )}
              </select>
              <select
                value={giftSound}
                onChange={(e) => setGiftSound(e.target.value as GiftSoundType)}
                className="h-9 px-2 rounded-lg border border-slate-300 bg-white text-xs"
              >
                {['chime', 'sparkle', 'fanfare', 'rev', 'royal'].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <button
                type="submit"
                className="h-9 rounded-lg bg-blue-700 text-white text-xs font-semibold cursor-pointer"
              >
                Add Gift
              </button>
            </form>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 text-left">
                <tr>
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">Animation</th>
                  <th className="px-3 py-2 text-right">Coins</th>
                  <th className="px-3 py-2 text-right">Toggle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {gifts.map((g: GiftDoc) => (
                  <tr key={g.id}>
                    <td className="px-3 py-2 font-medium">{g.name}</td>
                    <td className="px-3 py-2 capitalize">{g.animationType}</td>
                    <td className="px-3 py-2 text-right font-mono">{g.priceCoins.toLocaleString()}</td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          await updateDoc(doc(db, 'gifts', g.id), {
                            isActive: !g.isActive,
                            updatedAt: serverTimestamp(),
                          });
                          refreshCatalog();
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 cursor-pointer"
                      >
                        {g.isActive ? 'Disable' : 'Enable'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : section === 'recharges' ? (
          <div className="space-y-4 overflow-x-auto">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Coin Recharge Requests
              </h2>
              <button
                type="button"
                onClick={() => loadAll()}
                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold cursor-pointer"
              >
                Refresh
              </button>
            </div>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 text-left">
                <tr>
                  <th className="px-3 py-2">Member</th>
                  <th className="px-3 py-2">Ref / Method</th>
                  <th className="px-3 py-2 text-right">Coins</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[...recharges]
                  .sort((a, b) => {
                    if (a.status === 'pending' && b.status !== 'pending') return -1;
                    if (b.status === 'pending' && a.status !== 'pending') return 1;
                    return (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0);
                  })
                  .map((r) => {
                    const p = profiles.find((pr) => pr.uid === r.userId);
                    const u = users.find((us) => us.uid === r.userId);
                    return (
                      <tr key={r.id}>
                        <td className="px-3 py-2">
                          <p className="font-semibold text-slate-900">
                            {p?.fullName || u?.email || r.userId.slice(0, 8)}
                          </p>
                          <p className="text-[10px] font-mono text-slate-500">
                            {p?.uniqueId || u?.uniqueId || r.userId.slice(0, 10)}
                          </p>
                        </td>
                        <td className="px-3 py-2">
                          <p className="font-mono text-[11px]">{r.externalTxnId || r.id.slice(0, 12)}</p>
                          <p className="text-[10px] capitalize text-slate-500">{r.provider.replace('_', ' ')}</p>
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-amber-700">
                          {(r.coins + r.bonusCoins).toLocaleString()}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold capitalize ${
                              r.status === 'verified'
                                ? 'bg-emerald-100 text-emerald-700'
                                : r.status === 'rejected' || r.status === 'failed'
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {r.status}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right space-x-1.5 whitespace-nowrap">
                          {r.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                onClick={() => verifyRecharge(r, true)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                              >
                                Approve &amp; Credit
                              </button>
                              <button
                                type="button"
                                onClick={() => verifyRecharge(r, false)}
                                className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer"
                              >
                                Reject
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                {recharges.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center text-slate-400">
                      No recharge requests submitted yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : section === 'withdrawals' ? (
          <div className="space-y-4 overflow-x-auto">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Withdrawal Management
            </h2>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 text-left">
                <tr>
                  <th className="px-3 py-2">Host</th>
                  <th className="px-3 py-2">Account</th>
                  <th className="px-3 py-2 text-right">Net USD</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {withdrawals.map((w) => (
                  <tr key={w.id}>
                    <td className="px-3 py-2 font-medium">{w.hostName}</td>
                    <td className="px-3 py-2">
                      {w.method} · {w.accountNumber}
                    </td>
                    <td className="px-3 py-2 text-right font-mono">${w.netUsd.toFixed(2)}</td>
                    <td className="px-3 py-2 capitalize">{w.status}</td>
                    <td className="px-3 py-2 text-right space-x-1">
                      {w.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            onClick={() => reviewWithdrawal(w, 'approved')}
                            className="px-2 py-1 rounded-lg bg-blue-600 text-white cursor-pointer"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => reviewWithdrawal(w, 'rejected')}
                            className="px-2 py-1 rounded-lg bg-rose-600 text-white cursor-pointer"
                          >
                            Reject
                          </button>
                        </>
                      )}
                      {w.status === 'approved' && (
                        <button
                          type="button"
                          onClick={() => reviewWithdrawal(w, 'paid')}
                          className="px-2 py-1 rounded-lg bg-emerald-600 text-white cursor-pointer"
                        >
                          Mark Paid
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : section === 'earnings' ? (
          <div className="space-y-4 overflow-x-auto">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Host Earnings Ledger
            </h2>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 text-left">
                <tr>
                  <th className="px-3 py-2">Host ID</th>
                  <th className="px-3 py-2">Source</th>
                  <th className="px-3 py-2 text-right">Gross</th>
                  <th className="px-3 py-2 text-right">Share %</th>
                  <th className="px-3 py-2 text-right">Net Coins</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {earnings.map((e) => (
                  <tr key={e.id}>
                    <td className="px-3 py-2 font-mono">{e.hostId.slice(0, 10)}</td>
                    <td className="px-3 py-2 capitalize">{e.source}</td>
                    <td className="px-3 py-2 text-right font-mono">{e.grossCoins}</td>
                    <td className="px-3 py-2 text-right font-mono">{e.commissionPct}%</td>
                    <td className="px-3 py-2 text-right font-mono font-medium">{e.netCoins}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : section === 'reports' ? (
          <div className="space-y-4 overflow-x-auto">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Reports &amp; Complaints
            </h2>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 text-left">
                <tr>
                  <th className="px-3 py-2">Reason</th>
                  <th className="px-3 py-2">Details</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Resolve</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reports.map((rp) => (
                  <tr key={rp.id}>
                    <td className="px-3 py-2 font-medium">{rp.reason}</td>
                    <td className="px-3 py-2 text-slate-600">{rp.details}</td>
                    <td className="px-3 py-2 capitalize">{rp.status}</td>
                    <td className="px-3 py-2 text-right">
                      {rp.status === 'open' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await updateDoc(doc(db, 'reports', rp.id), {
                              status: 'resolved',
                              resolvedBy: firebaseUser?.uid || '',
                              updatedAt: serverTimestamp(),
                            });
                            loadAll();
                          }}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white cursor-pointer"
                        >
                          Resolve
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : section === 'verifications' ? (
          <div className="space-y-4 overflow-x-auto">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Verification Management
            </h2>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500 text-left">
                <tr>
                  <th className="px-3 py-2">Member</th>
                  <th className="px-3 py-2">Document</th>
                  <th className="px-3 py-2">Country</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {verifs.map((v) => (
                  <tr key={v.id}>
                    <td className="px-3 py-2 font-medium">{v.fullName}</td>
                    <td className="px-3 py-2 uppercase">{v.documentType}</td>
                    <td className="px-3 py-2">{v.country}</td>
                    <td className="px-3 py-2 capitalize">{v.status}</td>
                    <td className="px-3 py-2 text-right space-x-1">
                      {v.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              await updateDoc(doc(db, 'verification_requests', v.id), {
                                status: 'approved',
                                reviewedBy: firebaseUser?.uid || '',
                                updatedAt: serverTimestamp(),
                              });
                              await updateDoc(doc(db, 'profiles', v.userId), {
                                isVerified: true,
                                updatedAt: serverTimestamp(),
                              });
                              loadAll();
                            }}
                            className="px-2 py-1 rounded-lg bg-emerald-600 text-white cursor-pointer"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await updateDoc(doc(db, 'verification_requests', v.id), {
                                status: 'rejected',
                                reviewedBy: firebaseUser?.uid || '',
                                updatedAt: serverTimestamp(),
                              });
                              loadAll();
                            }}
                            className="px-2 py-1 rounded-lg bg-rose-600 text-white cursor-pointer"
                          >
                            Reject
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : section === 'notifications' ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              for (const p of profiles) {
                await setDoc(doc(db, 'notifications', makeSafeId('ntf')), {
                  userId: p.uid,
                  type: 'system',
                  title: notifTitle.trim().slice(0, 100),
                  body: notifBody.trim().slice(0, 300),
                  isRead: false,
                  createdAt: serverTimestamp(),
                });
              }
              setNotifTitle('');
              setNotifBody('');
              showToast(`Broadcast sent to ${profiles.length} members.`, 'success');
            }}
            className="space-y-4 max-w-lg"
          >
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Broadcast Notification
            </h2>
            <input
              required
              placeholder="Announcement title"
              value={notifTitle}
              onChange={(e) => setNotifTitle(e.target.value)}
              className="w-full h-10 px-3.5 rounded-xl border border-slate-300 text-sm"
            />
            <textarea
              required
              rows={3}
              placeholder="Message body..."
              value={notifBody}
              onChange={(e) => setNotifBody(e.target.value)}
              className="w-full p-3.5 rounded-xl border border-slate-300 text-sm"
            />
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-semibold cursor-pointer"
            >
              Send Broadcast
            </button>
          </form>
        ) : (
          <form onSubmit={saveSettings} className="space-y-4 max-w-2xl">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              {section === 'commissions' ? 'Commission & Payout Rules' : 'Global App Settings'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              {(
                [
                  ['hostCommissionPct', 'Host Commission (%)'],
                  ['platformCommissionPct', 'Platform Commission (%)'],
                  ['coinToUsdRate', 'Coin to USD Rate'],
                  ['defaultCallRatePerMin', 'Default Call Rate (coins/min)'],
                  ['minWithdrawalCoins', 'Min Withdrawal (coins)'],
                  ['maxWithdrawalCoins', 'Max Withdrawal (coins)'],
                  ['withdrawalFeePct', 'Withdrawal Fee (%)'],
                  ['pkrPerUsd', 'PKR per USD'],
                  ['aedPerUsd', 'AED per USD'],
                  ['gbpPerUsd', 'GBP per USD'],
                  ['eurPerUsd', 'EUR per USD'],
                  ['inrPerUsd', 'INR per USD'],
                ] as Array<[keyof AppSettingsDoc, string]>
              ).map(([key, label]) => (
                <div key={key}>
                  <label className="block font-medium text-slate-700 mb-1">{label}</label>
                  <input
                    type="number"
                    step="any"
                    value={Number(formSettings[key] ?? 0)}
                    onChange={(e) =>
                      setFormSettings((prev) => ({
                        ...prev,
                        [key]: Number(e.target.value),
                      }))
                    }
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 font-mono"
                  />
                </div>
              ))}
            </div>
            <button
              type="submit"
              className="px-6 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-semibold cursor-pointer"
            >
              Save Settings
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
