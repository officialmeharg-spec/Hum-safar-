import { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { ChevronLeft, Crown, Gift, Heart, HelpCircle, Sparkles, Trophy, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { db } from '../lib/firebase';
import type { ProfileDoc } from '../lib/types';
import { Avatar } from './Avatar';

interface CpPair {
  rank: number;
  left: ProfileDoc;
  right: ProfileDoc;
  cpExp: number;
}

function getNextMondayIstMs(nowMs: number): number {
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const istNow = new Date(nowMs + istOffsetMs);
  const day = istNow.getUTCDay(); // 0=Sun, 1=Mon...
  const daysUntilMonday = day === 0 ? 1 : 8 - day;
  const targetIst = Date.UTC(
    istNow.getUTCFullYear(),
    istNow.getUTCMonth(),
    istNow.getUTCDate() + daysUntilMonday,
    0,
    0,
    0
  );
  return targetIst - istOffsetMs;
}

function formatCompact(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

const RANKING_REWARDS = [
  { rank: 'TOP 1', label: 'Champion Couple', coins: '5,000,000 Coins each', perks: 'Royal Winged CP Frame (7d) · Entry Banner · Golden Heart Badge' },
  { rank: 'TOP 2', label: 'Silver Star Couple', coins: '3,000,000 Coins each', perks: 'Diamond Rose Frame (7d) · Spotlight Badge' },
  { rank: 'TOP 3', label: 'Bronze Heart Couple', coins: '1,500,000 Coins each', perks: 'Velvet Love Frame (7d) · Couple Ribbon' },
];

const WEEKLY_REWARDS = [
  { target: '100K CP Exp', reward: '50,000 Coins each + Sweetheart Title' },
  { target: '500K CP Exp', reward: '200,000 Coins each + Couple Entry Effect (3d)' },
  { target: '1M CP Exp', reward: '500,000 Coins each + Star Pair Frame (5d)' },
  { target: '5M CP Exp', reward: '1,500,000 Coins each + Forever Crown Frame (7d)' },
];

export function CpStarView({ onBack }: { onBack: () => void }) {
  const { firebaseUser, profileDoc } = useApp();
  const [subTab, setSubTab] = useState<'ranking' | 'ranking_reward' | 'weekly_reward'>('ranking');
  const [showRules, setShowRules] = useState(false);
  const [showMyReward, setShowMyReward] = useState(false);
  const [profiles, setProfiles] = useState<ProfileDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (!firebaseUser) return;
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const snap = await getDocs(
          query(collection(db, 'profiles'), orderBy('giftsReceivedCount', 'desc'), limit(24))
        );
        if (!active) return;
        setProfiles(snap.docs.map((d) => d.data() as ProfileDoc));
      } catch {
        try {
          const snap = await getDocs(query(collection(db, 'profiles'), limit(24)));
          if (!active) return;
          const list = snap.docs
            .map((d) => d.data() as ProfileDoc)
            .sort((a, b) => (b.xpCoins || 0) - (a.xpCoins || 0));
          setProfiles(list);
        } catch {
          if (active) setProfiles([]);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [firebaseUser]);

  // Pair real Firestore profiles into CP entries (no fabricated stats)
  const cpPairs = useMemo<CpPair[]>(() => {
    const sorted = [...profiles].sort(
      (a, b) =>
        (b.xpCoins || 0) + (b.giftsReceivedCount || 0) * 1000 -
        ((a.xpCoins || 0) + (a.giftsReceivedCount || 0) * 1000)
    );
    const pairs: CpPair[] = [];
    for (let i = 0; i + 1 < sorted.length && pairs.length < 10; i += 2) {
      const left = sorted[i];
      const right = sorted[i + 1];
      const cpExp = (left.xpCoins || 0) + (right.xpCoins || 0);
      pairs.push({
        rank: pairs.length + 1,
        left,
        right,
        cpExp,
      });
    }
    return pairs;
  }, [profiles]);

  const countdown = useMemo(() => {
    const target = getNextMondayIstMs(nowMs);
    const diff = Math.max(0, Math.floor((target - nowMs) / 1000));
    const days = Math.floor(diff / 86400);
    const hours = Math.floor((diff % 86400) / 3600);
    const mins = Math.floor((diff % 3600) / 60);
    const secs = diff % 60;
    return {
      days: String(days).padStart(2, '0'),
      hours: String(hours).padStart(2, '0'),
      mins: String(mins).padStart(2, '0'),
      secs: String(secs).padStart(2, '0'),
    };
  }, [nowMs]);

  const top1 = cpPairs[0] || null;
  const top2 = cpPairs[1] || null;
  const top3 = cpPairs[2] || null;
  const top4 = cpPairs[3] || null;
  const top5 = cpPairs[4] || null;

  const myPairIndex = cpPairs.findIndex(
    (p) => p.left.uid === firebaseUser?.uid || p.right.uid === firebaseUser?.uid
  );
  const myPair = myPairIndex >= 0 ? cpPairs[myPairIndex] : null;

  const renderPairAvatar = (profile: ProfileDoc | undefined, label: string, size: 'md' | 'sm' = 'sm') => (
    <div className="rounded-full p-[2px] bg-gradient-to-br from-amber-200 via-pink-200 to-rose-400 shadow">
      <Avatar src={profile?.photoURL} name={profile?.fullName || label} size={size} />
    </div>
  );

  return (
    <div
      dir="ltr"
      className="min-h-screen -mx-3 sm:-mx-5 -mt-3 sm:-mt-4 pb-24 bg-gradient-to-b from-[#7cc7ff] via-[#f9a8d4] to-[#ec4899] text-white relative overflow-hidden"
    >
      {/* Top Action Bar */}
      <div className="relative z-20 px-3 pt-3 flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="w-10 h-10 rounded-full bg-gradient-to-br from-fuchsia-500 to-pink-500 border-2 border-amber-200 flex items-center justify-center shadow-lg cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5 text-white" />
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowMyReward(true)}
            className="px-3.5 h-9 rounded-full bg-gradient-to-r from-pink-500 to-fuchsia-500 border border-amber-200 text-xs font-bold text-white shadow cursor-pointer"
          >
            My Reward
          </button>
          <button
            type="button"
            onClick={() => setShowRules(true)}
            aria-label="CP Rules"
            className="w-10 h-10 rounded-full bg-gradient-to-br from-fuchsia-500 to-pink-500 border-2 border-amber-200 flex items-center justify-center shadow-lg cursor-pointer"
          >
            <HelpCircle className="w-5 h-5 text-white" />
          </button>
        </div>
      </div>

      {/* Hero Stage: Winged Crown Heart TOP 1 + Balloons TOP 2, 3, 4, 5 */}
      <div className="relative z-10 max-w-md mx-auto px-3 pt-2 pb-3">
        {/* TOP 1 Winged Crown Heart */}
        <div className="relative flex flex-col items-center">
          <div className="relative flex items-center justify-center">
            <Crown className="w-14 h-14 text-amber-300 drop-shadow-[0_4px_12px_rgba(245,158,11,0.9)] -mb-3 z-20" />
          </div>
          <div className="relative w-[220px] h-[176px] rounded-[46%] bg-gradient-to-b from-pink-300 via-rose-400 to-fuchsia-500 border-4 border-amber-200 shadow-[0_0_40px_rgba(244,114,182,0.9)] flex flex-col items-center justify-center px-3">
            <div className="flex items-center justify-center gap-3">
              {renderPairAvatar(top1?.left, 'CP 1', 'md')}
              <Heart className="w-6 h-6 text-amber-200 fill-amber-200 shrink-0 drop-shadow" />
              {renderPairAvatar(top1?.right, 'CP 2', 'md')}
            </div>
            <p className="mt-2 text-[11px] font-extrabold text-amber-100 truncate max-w-[175px]">
              {top1 ? `${top1.left.fullName} & ${top1.right.fullName}` : 'Claim TOP 1 Spot'}
            </p>
            <span className="mt-0.5 text-[10px] font-mono font-bold text-white/95">
              {top1 ? `${formatCompact(top1.cpExp)} Exp` : '0 Exp'}
            </span>
          </div>
        </div>

        {/* Hot-Air Balloons TOP 2, 3, 4, 5 */}
        <div className="mt-3 grid grid-cols-4 gap-2">
          {([
            { num: 2, pair: top2 },
            { num: 3, pair: top3 },
            { num: 4, pair: top4 },
            { num: 5, pair: top5 },
          ] as const).map(({ num, pair }) => (
            <div key={num} className="flex flex-col items-center">
              <div className="w-full rounded-full bg-gradient-to-b from-pink-100 via-pink-300 to-rose-400 border-2 border-amber-200/90 py-2 px-1 flex flex-col items-center shadow-lg">
                <div className="flex items-center justify-center -space-x-2">
                  <Avatar src={pair?.left?.photoURL} name={pair?.left?.fullName || `P${num}`} size="sm" />
                  <Avatar src={pair?.right?.photoURL} name={pair?.right?.fullName || `Q${num}`} size="sm" />
                </div>
                <span className="mt-1 px-2 py-0.5 rounded-full bg-rose-500 text-white text-[9px] font-extrabold leading-none">
                  {num}
                </span>
              </div>
              <div className="w-4 h-3 bg-amber-300/80 border border-amber-500/60 rounded-b-sm -mt-0.5" />
            </div>
          ))}
        </div>

        {/* Gold Title */}
        <h2 className="mt-3 text-center font-display text-4xl font-black italic tracking-tight bg-gradient-to-b from-yellow-100 via-amber-300 to-orange-400 bg-clip-text text-transparent drop-shadow-[0_4px_10px_rgba(190,24,93,0.75)]">
          CP Star
        </h2>

        {/* Live Countdown to Monday 00:00 IST */}
        <div className="mt-3 flex items-center justify-center gap-1.5 text-xs font-bold">
          <span className="text-white drop-shadow mr-1">CountDown</span>
          <span className="w-9 h-9 rounded-full bg-white/30 backdrop-blur-sm border border-pink-200 flex items-center justify-center font-mono font-extrabold text-white tabular-nums">
            {countdown.days}
          </span>
          <span className="text-[11px] font-bold">Days</span>
          <span className="w-9 h-9 rounded-full bg-white/30 backdrop-blur-sm border border-pink-200 flex items-center justify-center font-mono font-extrabold text-white tabular-nums">
            {countdown.hours}
          </span>
          <span>:</span>
          <span className="w-9 h-9 rounded-full bg-white/30 backdrop-blur-sm border border-pink-200 flex items-center justify-center font-mono font-extrabold text-white tabular-nums">
            {countdown.mins}
          </span>
          <span>:</span>
          <span className="w-9 h-9 rounded-full bg-white/30 backdrop-blur-sm border border-pink-200 flex items-center justify-center font-mono font-extrabold text-white tabular-nums">
            {countdown.secs}
          </span>
        </div>

        {/* 3 Action Tabs */}
        <div className="mt-4 grid grid-cols-3 gap-2">
          {(
            [
              ['ranking', 'Ranking'],
              ['ranking_reward', 'Ranking Reward'],
              ['weekly_reward', 'Weekly Reward'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSubTab(key)}
              className={`h-11 rounded-2xl border-2 text-[11px] font-extrabold leading-tight px-1 transition-all cursor-pointer shadow ${
                subTab === key
                  ? 'bg-gradient-to-b from-amber-300 to-orange-500 border-yellow-100 text-white scale-[1.03]'
                  : 'bg-gradient-to-b from-pink-400 to-rose-500 border-amber-200/80 text-white/95'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* TAB 1: Ranking */}
        {subTab === 'ranking' && (
          <div className="mt-5 space-y-5">
            {/* Last Week Ranking Podium */}
            <div>
              <div className="flex justify-center mb-3">
                <span className="px-6 py-1.5 rounded-full bg-gradient-to-r from-fuchsia-400 via-pink-500 to-fuchsia-400 border border-amber-200 text-xs font-extrabold shadow">
                  Last Week Ranking
                </span>
              </div>

              {loading ? (
                <div className="h-36 rounded-2xl bg-white/20 animate-pulse" />
              ) : cpPairs.length === 0 ? (
                <div className="rounded-2xl bg-white/20 border border-white/30 p-6 text-center text-xs font-semibold">
                  Send gifts or join mic seats together to appear on the CP Star Ranking.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {top1 && (
                    <div className="rounded-2xl bg-gradient-to-r from-amber-500/85 via-orange-400/85 to-amber-500/85 border border-yellow-200 p-3 text-center shadow-lg">
                      <span className="inline-block px-4 py-0.5 rounded-full bg-pink-300 text-rose-900 text-[10px] font-extrabold mb-2">
                        TOP 1
                      </span>
                      <div className="flex items-center justify-around gap-2">
                        <div className="flex flex-col items-center min-w-0 flex-1">
                          {renderPairAvatar(top1.left, 'A', 'md')}
                          <span className="mt-1 text-[11px] font-bold truncate max-w-[100px]">
                            {top1.left.fullName}
                          </span>
                        </div>
                        <div className="flex flex-col items-center shrink-0">
                          <Heart className="w-5 h-5 text-rose-600 fill-rose-500" />
                          <span className="font-mono text-xs font-extrabold tabular-nums">
                            {formatCompact(top1.cpExp)}
                          </span>
                        </div>
                        <div className="flex flex-col items-center min-w-0 flex-1">
                          {renderPairAvatar(top1.right, 'B', 'md')}
                          <span className="mt-1 text-[11px] font-bold truncate max-w-[100px]">
                            {top1.right.fullName}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2.5">
                    {([
                      { label: 'TOP 2', pair: top2, bg: 'from-fuchsia-500/90 to-pink-500/90' },
                      { label: 'TOP 3', pair: top3, bg: 'from-indigo-500/90 to-purple-500/90' },
                    ] as const).map(
                      ({ label, pair, bg }) =>
                        pair && (
                          <div
                            key={label}
                            className={`rounded-2xl bg-gradient-to-b ${bg} border border-white/40 p-2.5 text-center shadow-lg`}
                          >
                            <span className="inline-block px-3 py-0.5 rounded-full bg-white/30 text-[9px] font-extrabold mb-1.5">
                              {label}
                            </span>
                            <div className="flex items-center justify-center gap-1.5">
                              {renderPairAvatar(pair.left, 'A', 'sm')}
                              <Heart className="w-4 h-4 text-pink-200 fill-pink-200 shrink-0" />
                              {renderPairAvatar(pair.right, 'B', 'sm')}
                            </div>
                            <p className="mt-1.5 text-[10px] font-bold truncate">
                              {pair.left.fullName} &amp; {pair.right.fullName}
                            </p>
                            <p className="text-[10px] font-mono font-bold text-amber-200 tabular-nums">
                              {formatCompact(pair.cpExp)}
                            </p>
                          </div>
                        )
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* This Week Ranking List */}
            <div>
              <div className="flex justify-center mb-3">
                <span className="px-6 py-1.5 rounded-full bg-gradient-to-r from-fuchsia-400 via-pink-500 to-fuchsia-400 border border-amber-200 text-xs font-extrabold shadow">
                  This Week Ranking
                </span>
              </div>

              <div className="space-y-2">
                {cpPairs.length === 0 ? (
                  <div className="rounded-2xl bg-white/20 border border-white/30 p-5 text-center text-xs font-semibold">
                    No active CP pairs ranked yet this week.
                  </div>
                ) : (
                  cpPairs.map((pair) => (
                    <div
                      key={`${pair.left.uid}_${pair.right.uid}`}
                      className={`rounded-2xl px-3 py-2.5 flex items-center justify-between gap-2 border shadow ${
                        pair.rank === 1
                          ? 'bg-gradient-to-r from-amber-500/85 to-rose-500/85 border-amber-200'
                          : pair.rank === 2
                          ? 'bg-gradient-to-r from-purple-600/85 to-pink-500/85 border-pink-200'
                          : 'bg-white/20 border-white/30 backdrop-blur-sm'
                      }`}
                    >
                      <div className="w-11 text-center shrink-0">
                        <span className="font-display text-xs font-black text-amber-200 block">
                          TOP{pair.rank}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 min-w-0 flex-1 justify-center">
                        <div className="flex flex-col items-center min-w-0 max-w-[82px]">
                          {renderPairAvatar(pair.left, 'A', 'sm')}
                          <span className="text-[10px] font-bold truncate w-full text-center mt-0.5">
                            {pair.left.fullName}
                          </span>
                        </div>
                        <Heart className="w-4 h-4 text-pink-200 fill-pink-300 shrink-0" />
                        <div className="flex flex-col items-center min-w-0 max-w-[82px]">
                          {renderPairAvatar(pair.right, 'B', 'sm')}
                          <span className="text-[10px] font-bold truncate w-full text-center mt-0.5">
                            {pair.right.fullName}
                          </span>
                        </div>
                      </div>
                      <div className="text-right shrink-0 min-w-[60px]">
                        <Heart className="w-3.5 h-3.5 text-rose-300 fill-rose-400 mx-auto" />
                        <span className="block text-[11px] font-mono font-extrabold text-amber-100 tabular-nums">
                          {formatCompact(pair.cpExp)}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: Ranking Reward */}
        {subTab === 'ranking_reward' && (
          <div className="mt-5 space-y-2.5">
            {RANKING_REWARDS.map((item) => (
              <div
                key={item.rank}
                className="rounded-2xl bg-white/25 backdrop-blur-sm border border-amber-200/70 p-4 shadow"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-display text-sm font-black text-amber-100">
                    <Trophy className="w-4 h-4 text-amber-300" />
                    {item.rank} · {item.label}
                  </span>
                  <span className="font-mono text-xs font-extrabold text-yellow-200 tabular-nums">
                    {item.coins}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-white/95">{item.perks}</p>
              </div>
            ))}
          </div>
        )}

        {/* TAB 3: Weekly Reward */}
        {subTab === 'weekly_reward' && (
          <div className="mt-5 space-y-2.5">
            {WEEKLY_REWARDS.map((tier) => (
              <div
                key={tier.target}
                className="rounded-2xl bg-white/25 backdrop-blur-sm border border-white/40 p-3.5 flex items-center justify-between gap-3 shadow"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Gift className="w-5 h-5 text-amber-200 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-white">{tier.target}</p>
                    <p className="text-[11px] text-white/90">{tier.reward}</p>
                  </div>
                </div>
                <Sparkles className="w-4 h-4 text-amber-200 shrink-0" />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Pinned Bottom User Bar */}
      <div className="fixed bottom-14 md:bottom-0 left-0 right-0 z-20 bg-gradient-to-r from-[#f79489] via-[#f4a261] to-[#f79489] border-t-2 border-amber-200 px-4 py-2.5 shadow-2xl">
        <div className="max-w-md mx-auto flex items-center justify-between gap-3">
          <span className="font-display text-xs font-black text-white shrink-0">
            {myPair ? `TOP ${myPair.rank}` : 'TOP99+'}
          </span>
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex flex-col items-center">
              <Avatar src={profileDoc?.photoURL} name={profileDoc?.fullName || 'Me'} size="sm" />
              <span className="text-[10px] font-bold truncate max-w-[72px]">
                {profileDoc?.fullName || 'You'}
              </span>
            </div>
            <Heart className="w-4 h-4 text-pink-100 fill-pink-200 shrink-0" />
            <div className="flex flex-col items-center">
              <Avatar
                src={myPair?.right.uid === firebaseUser?.uid ? myPair?.left.photoURL : myPair?.right.photoURL}
                name={myPair ? (myPair.right.uid === firebaseUser?.uid ? myPair.left.fullName : myPair.right.fullName) : 'Partner'}
                size="sm"
              />
              <span className="text-[10px] font-bold truncate max-w-[72px]">
                {myPair
                  ? myPair.right.uid === firebaseUser?.uid
                    ? myPair.left.fullName
                    : myPair.right.fullName
                  : 'Partner'}
              </span>
            </div>
          </div>
          <div className="text-center shrink-0">
            <Heart className="w-4 h-4 text-rose-500 fill-rose-500 mx-auto" />
            <span className="font-mono text-xs font-extrabold tabular-nums">
              {myPair ? formatCompact(myPair.cpExp) : '0'}
            </span>
          </div>
        </div>
      </div>

      {/* Rules Modal (Exact Coral-Pink Design from Screenshot) */}
      {showRules && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowRules(false)}
        >
          <div
            className="relative w-full max-w-sm max-h-[82vh] overflow-y-auto rounded-[28px] bg-gradient-to-b from-[#f0806e] via-[#eb637c] to-[#d93f7e] text-white p-6 shadow-2xl border border-white/25"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowRules(false)}
              aria-label="Close rules"
              className="absolute top-4 right-4 w-8 h-8 rounded-full hover:bg-white/20 flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <h3 className="font-display text-xl font-extrabold text-center mb-4">Rules</h3>
            <div className="space-y-3.5 text-[12.5px] leading-relaxed font-medium text-white/95">
              <div>
                <p className="font-bold">How do I increase my CP ranking?</p>
                <p>
                  CP ranking is ranked by CP Exp added each week, the higher the CP Exp added, the
                  higher the ranking.
                </p>
              </div>
              <div>
                <p className="font-bold">How to increase CP Exp?</p>
                <p>1. Gift sending: 1 coin = 1 CP Exp</p>
                <p>
                  2. On mic together in the same room: every 5 minutes = 1200 CP Exp, maximum
                  120000 CP Exp per day.
                </p>
              </div>
              <div>
                <p className="font-bold">When will the CP weekly ranking be renewed?</p>
                <p>
                  The CP weekly ranking will be renewed at 00:00 on every Monday (India time), and
                  the weekly added CP Exp from last week will be cleared from the ranking.
                </p>
              </div>
              <div>
                <p className="font-bold">When will the rewards be sent?</p>
                <p>
                  Reward will be automatically issued at 00:00 on every Monday (India time), and
                  both users who become CP can receive the corresponding reward.
                </p>
              </div>
              <div>
                <p className="font-bold">What happens if unbinding CP in the middle of the event?</p>
                <p>
                  If you unbind CP relationship in the middle of the event, the ranking data will
                  be cleared, and the data will be recalculated after re-binding. Please unbind
                  after thinking twice.
                </p>
              </div>
              <p>The ranking list will be based on the region where the inviting user belongs.</p>
              <p>
                Changing the region may cause problems with the ranking data statistics, please
                change with caution.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* My Reward Modal */}
      {showMyReward && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowMyReward(false)}
        >
          <div
            className="w-full max-w-xs rounded-3xl bg-gradient-to-b from-[#f0806e] to-[#d93f7e] text-white p-5 border border-white/25 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-extrabold">My CP Rewards</h3>
              <button
                type="button"
                onClick={() => setShowMyReward(false)}
                className="w-8 h-8 rounded-full hover:bg-white/20 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs leading-relaxed text-white/95">
              Weekly CP rewards are automatically issued every Monday at 00:00 IST to your Official
              Inbox and Coin Wallet based on your pair&apos;s final rank.
            </p>
            <p className="text-xs font-mono font-bold text-amber-200">
              Current Rank: {myPair ? `TOP ${myPair.rank}` : 'Unranked (TOP99+)'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
