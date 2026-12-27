import { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { ChevronLeft, Crown, HelpCircle, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { db } from '../lib/firebase';
import type { ProfileDoc, RoomDoc } from '../lib/types';
import { Avatar } from './Avatar';

type RankCategory = 'honor' | 'charm' | 'room';
type RankPeriod = 'daily' | 'weekly' | 'monthly';

interface RankEntry {
  id: string;
  name: string;
  photoURL?: string;
  frameId?: string;
  svipLevel: number;
  level: number;
  score: number;
  isRoom: boolean;
}

function formatCompact(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

export function RankingView({ onBack }: { onBack: () => void }) {
  const { firebaseUser, profileDoc, walletDoc } = useApp();
  const [category, setCategory] = useState<RankCategory>('charm');
  const [period, setPeriod] = useState<RankPeriod>('weekly');
  const [profiles, setProfiles] = useState<ProfileDoc[]>([]);
  const [rooms, setRooms] = useState<RoomDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [showHelp, setShowHelp] = useState(false);

  useEffect(() => {
    if (!firebaseUser) return;
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const [pSnap, rSnap] = await Promise.all([
          getDocs(query(collection(db, 'profiles'), where('showInDiscovery', '==', true), limit(50))).catch(
            () => null
          ),
          getDocs(query(collection(db, 'rooms'), where('status', '==', 'live'), limit(40))).catch(
            () => null
          ),
        ]);
        if (!active) return;
        if (pSnap) setProfiles(pSnap.docs.map((d) => d.data() as ProfileDoc));
        if (rSnap) {
          setRooms(rSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RoomDoc, 'id'>) })));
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

  const entries = useMemo<RankEntry[]>(() => {
    const mult = period === 'daily' ? 0.2 : period === 'weekly' ? 1 : 3.2;
    if (category === 'room') {
      return rooms
        .map((r) => ({
          id: r.id,
          name: r.title,
          photoURL: r.hostPhoto,
          svipLevel: 1,
          level: Math.min(100, Math.max(1, Math.floor((r.popularityScore || 1) / 5) + 1)),
          score: Math.round((r.totalGiftCoins || r.popularityScore * 1000) * mult),
          isRoom: true,
        }))
        .sort((a, b) => b.score - a.score);
    }
    return profiles
      .map((p) => {
        const raw =
          category === 'honor'
            ? (p.xpCoins || 0) + (p.likesCount || 0) * 500
            : (p.giftsReceivedCount || 0) * 25000 + (p.followersCount || 0) * 1000 + (p.xpCoins || 0);
        return {
          id: p.uid,
          name: p.fullName,
          photoURL: p.photoURL,
          frameId: p.equippedFrame,
          svipLevel: p.svipLevel ?? 0,
          level: p.level ?? 0,
          score: Math.round(raw * mult),
          isRoom: false,
        };
      })
      .sort((a, b) => b.score - a.score);
  }, [category, period, profiles, rooms]);

  const top1 = entries[0] || null;
  const top2 = entries[1] || null;
  const top3 = entries[2] || null;
  const rest = entries.slice(3, 25);

  const myIndex = entries.findIndex((e) => e.id === firebaseUser?.uid);
  const myScore =
    category === 'room'
      ? 0
      : category === 'honor'
      ? (profileDoc?.xpCoins || 0) + (walletDoc?.totalSpentCoins || 0)
      : (profileDoc?.giftsReceivedCount || 0) * 25000 + (profileDoc?.xpCoins || 0);

  const unitIcon = category === 'room' ? '🟡' : '💎';

  return (
    <div
      dir="ltr"
      className="fixed inset-0 z-40 md:relative md:inset-auto md:max-w-lg md:mx-auto md:min-h-[85vh] md:rounded-3xl overflow-hidden bg-gradient-to-b from-[#1e0836] via-[#0e0719] to-[#06030c] text-white flex flex-col shadow-2xl"
    >
      {/* Top Bar */}
      <div className="px-4 pt-4 pb-2 flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
        >
          <ChevronLeft className="w-6 h-6 text-white" />
        </button>
        <h1 className="font-display text-lg font-bold tracking-wide text-white">Ranking</h1>
        <button
          type="button"
          onClick={() => setShowHelp(true)}
          aria-label="Ranking rules"
          className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
        >
          <HelpCircle className="w-5 h-5 text-white/90" />
        </button>
      </div>

      {/* Gold Segmented Category Bar: Honor | Charm | Room */}
      <div className="px-5 pt-2">
        <div className="grid grid-cols-3 rounded-xl bg-white/10 p-1 border border-white/10">
          {(
            [
              ['honor', 'Honor'],
              ['charm', 'Charm'],
              ['room', 'Room'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setCategory(key)}
              className={`h-9 rounded-lg text-sm font-bold transition-all cursor-pointer ${
                category === key
                  ? 'bg-gradient-to-r from-[#f8dfa1] via-[#ecc265] to-[#d49e38] text-[#2c1902] shadow-md'
                  : 'text-white/80 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Sub-Tabs: Daily | Weekly | Monthly */}
      <div className="px-8 pt-4 pb-2 flex items-center justify-between">
        {(
          [
            ['daily', 'Daily'],
            ['weekly', 'Weekly'],
            ['monthly', 'Monthly'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setPeriod(key)}
            className={`relative pb-1.5 text-sm font-semibold cursor-pointer transition-colors ${
              period === key ? 'text-[#f4ce77]' : 'text-white/65 hover:text-white'
            }`}
          >
            {label}
            {period === key && (
              <span className="absolute left-1/2 -translate-x-1/2 bottom-0 w-5 h-0.5 rounded-full bg-[#f4ce77]" />
            )}
          </button>
        ))}
      </div>

      {/* Scrollable Stage + Leaderboard */}
      <div className="flex-1 overflow-y-auto px-4 pb-24">
        {loading ? (
          <div className="py-16 text-center text-xs text-purple-200/70">
            Loading live rankings...
          </div>
        ) : entries.length === 0 ? (
          <div className="py-16 text-center text-sm text-purple-200/80">
            No rankings yet for this category. Send gifts or go live to claim Top 1!
          </div>
        ) : (
          <>
            {/* Dramatic TOP 1 Pedestal */}
            {top1 && (
              <div className="relative pt-4 pb-5 flex flex-col items-center">
                <div className="relative">
                  <div className="absolute -inset-4 rounded-full bg-gradient-to-tr from-purple-600/50 via-amber-400/50 to-fuchsia-500/40 blur-xl" />
                  <div className="relative p-1.5 rounded-full bg-gradient-to-br from-[#ffe8a3] via-[#d99b29] to-[#7c3aed] shadow-[0_0_32px_rgba(245,193,75,0.55)]">
                    <Avatar
                      src={top1.photoURL}
                      name={top1.name}
                      size="lg"
                      frameId={top1.frameId}
                    />
                    <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 w-7 h-7 rounded-full bg-gradient-to-br from-amber-200 to-amber-500 flex items-center justify-center shadow-lg">
                      <Crown className="w-4 h-4 text-[#3b2003]" />
                    </span>
                    <span className="absolute -bottom-2.5 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full bg-gradient-to-r from-[#5a1794] via-[#8b2cd6] to-[#5a1794] border border-amber-300 text-[10px] font-black text-[#ffe699] tracking-wider whitespace-nowrap shadow">
                      TOP 1
                    </span>
                  </div>
                </div>
                <div className="w-52 h-6 mt-1 rounded-[100%] bg-gradient-to-r from-transparent via-purple-500/50 to-transparent border-t border-amber-300/60" />
                <p className="mt-2 font-display text-base font-bold text-[#ffe69e] truncate max-w-[220px]">
                  {top1.name}
                </p>
                <div className="mt-1 flex items-center gap-1.5">
                  {top1.svipLevel > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-sky-500/30 border border-sky-300/50 text-[10px] font-extrabold text-sky-100">
                      VIP {top1.svipLevel}
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/30 border border-amber-300/50 text-[10px] font-extrabold text-amber-100">
                    Lv.{top1.level}
                  </span>
                </div>
                <p className="mt-1.5 font-mono text-sm font-bold text-white flex items-center gap-1 tabular-nums">
                  <span>{unitIcon}</span> {formatCompact(top1.score)}
                </p>
              </div>
            )}

            {/* TOP 2 & TOP 3 Cards */}
            <div className="grid grid-cols-2 gap-3 mb-5">
              {/* TOP 2 */}
              {top2 && (
                <div className="rounded-2xl bg-gradient-to-b from-[#334466]/80 to-[#161c2c]/95 border border-sky-300/30 p-3 flex flex-col items-center text-center shadow-lg">
                  <div className="relative p-1 rounded-full bg-gradient-to-br from-sky-200 via-blue-400 to-slate-200">
                    <Avatar src={top2.photoURL} name={top2.name} size="md" frameId={top2.frameId} />
                    <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-[#1f4d99] border border-sky-200 text-[9px] font-black text-white whitespace-nowrap">
                      TOP 2
                    </span>
                  </div>
                  <p className="mt-4 text-xs font-bold text-white truncate w-full">{top2.name}</p>
                  <div className="mt-1 flex items-center gap-1">
                    {top2.svipLevel > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-orange-500/40 text-[9px] font-bold text-amber-100">
                        VIP {top2.svipLevel}
                      </span>
                    )}
                    <span className="px-1.5 py-0.5 rounded bg-amber-600/40 text-[9px] font-bold text-amber-100">
                      Lv.{top2.level}
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-xs font-bold text-sky-100 tabular-nums">
                    {unitIcon} {formatCompact(top2.score)}
                  </p>
                </div>
              )}

              {/* TOP 3 */}
              {top3 && (
                <div className="rounded-2xl bg-gradient-to-b from-[#4a3622]/85 to-[#1d140c]/95 border border-amber-400/35 p-3 flex flex-col items-center text-center shadow-lg">
                  <div className="relative p-1 rounded-full bg-gradient-to-br from-amber-200 via-amber-500 to-yellow-700">
                    <Avatar src={top3.photoURL} name={top3.name} size="md" frameId={top3.frameId} />
                    <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-[#6e4614] border border-amber-200 text-[9px] font-black text-amber-100 whitespace-nowrap">
                      TOP 3
                    </span>
                  </div>
                  <p className="mt-4 text-xs font-bold text-amber-100 truncate w-full">{top3.name}</p>
                  <div className="mt-1 flex items-center gap-1">
                    {top3.svipLevel > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/40 text-[9px] font-bold text-emerald-100">
                        VIP {top3.svipLevel}
                      </span>
                    )}
                    <span className="px-1.5 py-0.5 rounded bg-purple-600/50 text-[9px] font-bold text-purple-100">
                      Lv.{top3.level}
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-xs font-bold text-amber-200 tabular-nums">
                    {unitIcon} {formatCompact(top3.score)}
                  </p>
                </div>
              )}
            </div>

            {/* Ranks #4+ */}
            {rest.length > 0 && (
              <div className="space-y-2">
                {rest.map((item, idx) => (
                  <div
                    key={item.id}
                    className="rounded-xl bg-[#160f24]/95 border border-amber-400/25 px-3 py-2.5 flex items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-6 text-center font-mono text-xs font-bold text-amber-200">
                        {idx + 4}
                      </span>
                      <Avatar src={item.photoURL} name={item.name} size="sm" frameId={item.frameId} />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#ffe69e] truncate">{item.name}</p>
                        <div className="flex items-center gap-1 mt-0.5">
                          {item.svipLevel > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/30 text-[9px] font-bold text-amber-100">
                              VIP {item.svipLevel}
                            </span>
                          )}
                          <span className="px-1.5 py-0.5 rounded bg-emerald-600/40 text-[9px] font-bold text-emerald-100">
                            Lv.{item.level}
                          </span>
                        </div>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-bold text-white tabular-nums shrink-0">
                      {formatCompact(item.score)} {unitIcon}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Pinned Bottom User Rank Bar */}
      <div className="absolute md:sticky bottom-0 left-0 right-0 bg-gradient-to-r from-[#3a0f66] via-[#5c168f] to-[#2e0c52] border-t border-amber-300/30 px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="font-mono text-xs font-bold text-amber-200 w-9 shrink-0">
            {myIndex >= 0 ? `#${myIndex + 1}` : '100+'}
          </span>
          <Avatar
            src={profileDoc?.photoURL}
            name={profileDoc?.fullName || 'You'}
            size="sm"
            frameId={profileDoc?.equippedFrame}
          />
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate">
              {profileDoc?.fullName || 'Member'}
            </p>
            <span className="px-1.5 py-0.5 rounded bg-purple-400/30 text-[9px] font-bold text-purple-100">
              Lv.{profileDoc?.level ?? 0}
            </span>
          </div>
        </div>
        <span className="font-mono text-xs font-bold text-[#ffe699] tabular-nums shrink-0">
          {formatCompact(myScore)} {unitIcon}
        </span>
      </div>

      {/* Rules Help Modal */}
      {showHelp && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-2xl bg-[#1b102d] border border-amber-300/40 p-5 text-white space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-amber-300">
                Weekly Rewards &amp; Ranking Rules
              </h3>
              <button
                type="button"
                onClick={() => setShowHelp(false)}
                className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              • <strong>Honor:</strong> Total coins spent &amp; XP earned sending gifts.<br />
              • <strong>Charm:</strong> Total gift charm received by hosts &amp; stars.<br />
              • <strong>Room:</strong> Highest gifting &amp; popularity Live / Party rooms.<br />
              • Weekly rewards reset every 7 days while previously earned coins are always kept safe!
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
