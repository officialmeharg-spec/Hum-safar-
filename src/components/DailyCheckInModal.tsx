import { useMemo, useState } from 'react';
import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { CalendarCheck, Check, Coins, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { db, handleFirestoreError, makeSafeId, OperationType } from '../lib/firebase';

const DAILY_COIN_REWARDS = [10000, 15000, 20000, 30000, 40000, 50000, 60000] as const;

function getTodayDateKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function DailyCheckInModal({ onClose }: { onClose: () => void }) {
  const { firebaseUser, userDoc, refreshUserDocs, showToast } = useApp();
  const [claiming, setClaiming] = useState(false);

  const todayKey = useMemo(() => getTodayDateKey(), []);
  const alreadyClaimedToday = userDoc?.lastCheckInDate === todayKey;
  const currentStreak = Math.min(7, Math.max(0, Number(userDoc?.checkInStreak || 0)));

  // Determine which day (1..7) is next to claim
  const nextDayNumber = alreadyClaimedToday
    ? currentStreak || 1
    : currentStreak >= 7
    ? 1
    : currentStreak + 1;

  const handleClaim = async () => {
    if (!firebaseUser || claiming) return;
    if (alreadyClaimedToday) {
      showToast('Already claimed today! Come back tomorrow for your next coin reward.', 'info');
      return;
    }

    const dayNumber = nextDayNumber;
    const rewardCoins = DAILY_COIN_REWARDS[dayNumber - 1];
    const checkinId = `${firebaseUser.uid}_${todayKey}`;

    setClaiming(true);
    try {
      await runTransaction(db, async (tx) => {
        const cRef = doc(db, 'daily_checkins', checkinId);
        const wRef = doc(db, 'wallets', firebaseUser.uid);
        const uRef = doc(db, 'users', firebaseUser.uid);

        const [cSnap, wSnap, uSnap] = await Promise.all([tx.get(cRef), tx.get(wRef), tx.get(uRef)]);
        if (cSnap.exists()) throw new Error('ALREADY_CLAIMED');
        if (!wSnap.exists()) throw new Error('NO_WALLET');
        if (uSnap.exists() && uSnap.data().lastCheckInDate === todayKey) {
          throw new Error('ALREADY_CLAIMED');
        }

        const currentBal = Number(wSnap.data().coinBalance || 0);

        tx.set(cRef, {
          userId: firebaseUser.uid,
          dateKey: todayKey,
          dayNumber,
          rewardCoins,
          createdAt: serverTimestamp(),
        });

        tx.update(wRef, {
          coinBalance: currentBal + rewardCoins,
          lastLedgerTxnId: checkinId,
          updatedAt: serverTimestamp(),
        });

        tx.update(uRef, {
          lastCheckInDate: todayKey,
          checkInStreak: dayNumber,
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(db, 'notifications', makeSafeId('ntf')), {
          userId: firebaseUser.uid,
          type: 'official',
          title: `Daily Check-in Day ${dayNumber} Claimed!`,
          body: `HUMSAFAR Official credited +${rewardCoins.toLocaleString()} Coins to your wallet. Come back tomorrow for your next reward!`,
          refId: checkinId,
          isRead: false,
          createdAt: serverTimestamp(),
        });
      });

      await refreshUserDocs();
      showToast(`Day ${dayNumber} claimed! +${rewardCoins.toLocaleString()} Coins added!`, 'success');
    } catch (err) {
      if (err instanceof Error && err.message === 'ALREADY_CLAIMED') {
        showToast('You already checked in today! Come back tomorrow.', 'info');
        await refreshUserDocs();
      } else {
        handleFirestoreError(err, OperationType.WRITE, `daily_checkins/${checkinId}`);
      }
    } finally {
      setClaiming(false);
    }
  };

  return (
    <div
      dir="ltr"
      className="fixed inset-0 z-[75] bg-black/70 backdrop-blur-xs flex flex-col items-center justify-center p-4"
      onClick={onClose}
    >
      <div className="relative w-full max-w-[340px]" onClick={(e) => e.stopPropagation()}>
        {/* Floating Calendar Icon Badge at Top */}
        <div className="relative z-20 mx-auto -mb-8 w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-300 via-orange-400 to-rose-400 border-4 border-white shadow-xl flex items-center justify-center -rotate-6">
          <CalendarCheck className="w-8 h-8 text-white drop-shadow" />
        </div>

        {/* Lavender-to-White Rounded Card */}
        <div className="rounded-[30px] bg-gradient-to-b from-[#d8b4fe] via-[#efe3ff] to-white p-5 pt-11 shadow-2xl border-2 border-white text-slate-900">
          <h2 className="font-display text-2xl font-extrabold text-center text-slate-950 tracking-tight">
            Daily Check-in
          </h2>
          <p className="mt-1 text-center text-xs font-medium text-purple-800/80">
            You have Checked in for <span className="font-bold">{currentStreak}</span>{' '}
            {currentStreak === 1 ? 'day' : 'days'}
          </p>

          {/* 7-Day Coin Rewards Grid (Row 1: Today wide + Day 2 + Day 3; Row 2: Day 4-7) */}
          <div className="mt-4 grid grid-cols-4 gap-2">
            {DAILY_COIN_REWARDS.map((coins, idx) => {
              const day = idx + 1;
              const isClaimed =
                alreadyClaimedToday ? day <= currentStreak : day <= currentStreak && currentStreak < 7;
              const isTodayTarget = !alreadyClaimedToday && day === nextDayNumber;
              const isWide = day === 1;

              return (
                <div
                  key={day}
                  className={`${
                    isWide ? 'col-span-2' : 'col-span-1'
                  } rounded-2xl p-2.5 flex flex-col items-center justify-between text-center border transition-all ${
                    isTodayTarget
                      ? 'bg-white border-purple-500 shadow-[0_6px_18px_rgba(147,51,234,0.22)] ring-2 ring-purple-300/60'
                      : isClaimed
                      ? 'bg-purple-200/70 border-purple-300/80 opacity-85'
                      : 'bg-white/65 border-white/80'
                  }`}
                >
                  <span
                    className={`text-[10px] font-bold ${
                      isTodayTarget ? 'text-purple-700' : 'text-purple-900/70'
                    }`}
                  >
                    {isTodayTarget ? 'Today' : `Day ${day}`}
                  </span>
                  <div className="my-2 relative flex items-center justify-center">
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center shadow ${
                        isClaimed
                          ? 'bg-emerald-500 text-white'
                          : 'bg-gradient-to-br from-yellow-300 via-amber-400 to-orange-500 text-white'
                      }`}
                    >
                      {isClaimed ? <Check className="w-5 h-5" /> : <Coins className="w-5 h-5" />}
                    </div>
                  </div>
                  <span className="font-mono text-[10px] font-extrabold text-slate-800 tabular-nums leading-tight">
                    +{coins.toLocaleString()}
                  </span>
                  <span className="text-[9px] font-semibold text-purple-700/80">
                    {isClaimed ? 'Claimed' : 'Coins'}
                  </span>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            disabled={claiming || alreadyClaimedToday}
            onClick={handleClaim}
            className={`mt-5 w-full h-12 rounded-full text-sm font-extrabold transition-all shadow-lg cursor-pointer ${
              alreadyClaimedToday
                ? 'bg-slate-300 text-slate-600 cursor-not-allowed shadow-none'
                : 'bg-gradient-to-r from-[#a800ff] via-[#b400ff] to-[#8b00e8] hover:opacity-95 text-white'
            }`}
          >
            {claiming
              ? 'Claiming...'
              : alreadyClaimedToday
              ? 'Checked in today · Come back tomorrow'
              : `Check in (+${DAILY_COIN_REWARDS[nextDayNumber - 1].toLocaleString()} Coins)`}
          </button>
        </div>

        {/* Circular Close X Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Daily Check-in"
          className="mt-4 mx-auto w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 border border-white/40 text-white flex items-center justify-center cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}
