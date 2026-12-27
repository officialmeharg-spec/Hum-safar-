import { Check, Crown, Sparkles, Trophy, X } from 'lucide-react';
import {
  formatXpCompact,
  getLevelBadgeClasses,
  getLevelProgress,
  LEVEL_XP_THRESHOLDS,
  MAX_LEVEL,
} from '../lib/levels';
import { Avatar } from './Avatar';

export function LevelDashboardModal({
  name,
  photoURL,
  frameId,
  uniqueId,
  xpCoins,
  onClose,
}: {
  name: string;
  photoURL?: string;
  frameId?: string;
  uniqueId?: string;
  xpCoins: number;
  onClose: () => void;
}) {
  const safeXp = Math.max(0, Number(xpCoins) || 0);
  const info = getLevelProgress(safeXp);

  return (
    <div
      dir="ltr"
      className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md max-h-[90vh] flex flex-col rounded-t-[28px] sm:rounded-[28px] bg-gradient-to-b from-[#1f1042] via-[#130a29] to-[#0b0618] border border-amber-300/35 text-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-300 via-yellow-400 to-orange-500 text-slate-950 flex items-center justify-center shadow">
              <Crown className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-extrabold leading-tight">
                ID Level Dashboard
              </h3>
              <p className="text-[11px] text-amber-200/80">Level 0 to Level {MAX_LEVEL} Wealth Tiers</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Level Dashboard"
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Hero Summary Card */}
        <div className="px-4 pt-4 pb-3 space-y-3">
          <div className="rounded-2xl bg-gradient-to-br from-[#35186c] via-[#22114a] to-[#140a30] border border-amber-300/35 p-4 shadow-xl">
            <div className="flex items-center gap-3">
              <Avatar src={photoURL} name={name} size="md" frameId={frameId} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-display text-sm font-bold text-white truncate">{name}</p>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-black font-mono leading-none ${getLevelBadgeClasses(
                      info.level
                    )}`}
                  >
                    Lv.{info.level}
                  </span>
                </div>
                {uniqueId && (
                  <p className="text-[11px] font-mono text-purple-200/80 mt-0.5">ID: {uniqueId}</p>
                )}
              </div>
              <div className="text-right shrink-0">
                <p className="text-[10px] text-amber-200/80 uppercase font-semibold">Total XP</p>
                <p className="font-mono text-sm font-black text-amber-300 tabular-nums">
                  {formatXpCompact(safeXp)}
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono">
                <span className="text-white font-bold">
                  Lv.{info.level} → {info.level >= MAX_LEVEL ? 'MAX' : `Lv.${info.level + 1}`}
                </span>
                <span className="text-amber-200 font-bold tabular-nums">{info.pct}%</span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-black/45 overflow-hidden border border-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-sky-400 via-purple-400 to-amber-300 transition-all"
                  style={{ width: `${info.pct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[10px] text-purple-200/85 font-mono tabular-nums pt-0.5">
                <span>Current: {safeXp.toLocaleString()}</span>
                <span>
                  {info.level >= MAX_LEVEL
                    ? 'Max Level Reached!'
                    : `Need ${info.remainingCoins.toLocaleString()} more`}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-white/5 border border-white/10 px-3 py-2 flex items-center gap-2 text-[11px] text-slate-200">
            <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
            <span>Every coin spent on gifts &amp; store items adds +1 XP toward your next ID Level.</span>
          </div>
        </div>

        {/* Full Scrollable Level 0–100 Table */}
        <div className="flex-1 overflow-y-auto px-4 pb-5">
          <div className="flex items-center justify-between mb-2 sticky top-0 bg-[#130a29]/95 py-1.5 z-10">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-200 flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5 text-amber-300" />
              All Levels (0 – {MAX_LEVEL})
            </h4>
            <span className="text-[10px] font-mono text-slate-400">Required XP Coins</span>
          </div>

          <div className="space-y-1.5">
            {LEVEL_XP_THRESHOLDS.map((reqXp, lvl) => {
              const isCurrent = lvl === info.level;
              const isUnlocked = lvl <= info.level;
              return (
                <div
                  key={lvl}
                  className={`rounded-xl px-3 py-2 flex items-center justify-between gap-2 border ${
                    isCurrent
                      ? 'bg-gradient-to-r from-amber-500/25 via-purple-600/25 to-pink-600/20 border-amber-300/70'
                      : isUnlocked
                      ? 'bg-emerald-500/10 border-emerald-400/25'
                      : 'bg-white/5 border-white/10'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-black font-mono tabular-nums min-w-[44px] text-center ${getLevelBadgeClasses(
                        lvl
                      )}`}
                    >
                      Lv.{lvl}
                    </span>
                    {isCurrent ? (
                      <span className="text-[10px] font-bold text-amber-300 uppercase">Current</span>
                    ) : isUnlocked ? (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-300">
                        <Check className="w-3 h-3" /> Unlocked
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-400">Locked</span>
                    )}
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <p className="text-[11px] font-bold text-white">{reqXp.toLocaleString()}</p>
                    {reqXp >= 1_000_000 && (
                      <p className="text-[9px] text-amber-200/75">{formatXpCompact(reqXp)}</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
