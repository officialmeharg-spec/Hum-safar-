import { useEffect, useRef, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import {
  ArrowLeft,
  Crown,
  Gamepad2,
  History,
  Plane,
  RefreshCw,
  Spade,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { db, handleFirestoreError, makeSafeId, OperationType } from '../lib/firebase';
import { Avatar } from './Avatar';

type ArcadeMode = 'luckyfruit' | 'teenpatti' | 'fruit77' | 'wheel' | 'crash' | 'delicious';

type GameCategory = 'all' | 'hot' | 'cards' | 'wheel' | 'crash';

interface GameCardMeta {
  mode: ArcadeMode;
  title: string;
  subtitle: string;
  badge: string;
  gradient: string;
  emoji: string;
  categories: Exclude<GameCategory, 'all'>[];
  glowColor: string;
}

const CHIP_AMOUNTS = [1000, 10000, 50000, 100000, 500000, 1000000, 5000000];

const LUCKY_GAMES: GameCardMeta[] = [
  {
    mode: 'luckyfruit',
    title: 'Fruit Lucky',
    subtitle: 'Fruit Jackpot',
    badge: '45×',
    gradient: 'from-violet-600 via-fuchsia-700 to-purple-950',
    emoji: '🍒',
    categories: ['hot'],
    glowColor: 'rgba(217,70,239,0.45)',
  },
  {
    mode: 'teenpatti',
    title: 'Teen Patti',
    subtitle: '3-Card VIP',
    badge: '8×',
    gradient: 'from-emerald-500 via-teal-700 to-slate-950',
    emoji: '🃏',
    categories: ['hot', 'cards'],
    glowColor: 'rgba(16,185,129,0.45)',
  },
  {
    mode: 'fruit77',
    title: '77 Lucky',
    subtitle: 'Fortune Spin',
    badge: '8×',
    gradient: 'from-fuchsia-600 via-purple-800 to-indigo-950',
    emoji: '7️⃣',
    categories: ['hot'],
    glowColor: 'rgba(192,38,211,0.45)',
  },
  {
    mode: 'wheel',
    title: 'Greedy Circus',
    subtitle: 'Grand Ferris',
    badge: '55×',
    gradient: 'from-amber-500 via-orange-700 to-slate-950',
    emoji: '🎡',
    categories: ['hot', 'wheel'],
    glowColor: 'rgba(245,158,11,0.5)',
  },
  {
    mode: 'crash',
    title: 'Aviator',
    subtitle: 'Sky Multiplier',
    badge: '50×',
    gradient: 'from-sky-500 via-blue-800 to-slate-950',
    emoji: '✈️',
    categories: ['hot', 'crash'],
    glowColor: 'rgba(56,189,248,0.45)',
  },
  {
    mode: 'delicious',
    title: 'Delicious',
    subtitle: 'Food Ferris',
    badge: '45×',
    gradient: 'from-rose-500 via-red-700 to-indigo-950',
    emoji: '🍕',
    categories: ['wheel'],
    glowColor: 'rgba(244,63,94,0.45)',
  },
];

// Game slot tables
const FRUIT_SLOTS = [
  { id: 'apple', label: 'Apple', emoji: '🍎', mult: 5, weight: 22 },
  { id: 'orange', label: 'Orange', emoji: '🍊', mult: 5, weight: 22 },
  { id: 'cherry', label: 'Cherry', emoji: '🍒', mult: 5, weight: 20 },
  { id: 'melon', label: 'Melon', emoji: '🍉', mult: 5, weight: 18 },
  { id: 'mango', label: 'Mango', emoji: '🥭', mult: 10, weight: 9 },
  { id: 'berry', label: 'Berry', emoji: '🍓', mult: 15, weight: 5 },
  { id: 'grape', label: 'Grape', emoji: '🍇', mult: 25, weight: 3 },
  { id: 'crown', label: 'Crown', emoji: '👑', mult: 45, weight: 1 },
];

const LUCKY77_SLOTS = [
  { id: 'lemon', label: 'Lemon', emoji: '🍋', mult: 2, weight: 30 },
  { id: 'cherry', label: 'Cherry', emoji: '🍒', mult: 2, weight: 26 },
  { id: 'melon', label: 'Melon', emoji: '🍉', mult: 3, weight: 18 },
  { id: 'bell', label: 'Bell', emoji: '🔔', mult: 4, weight: 12 },
  { id: 'bar', label: 'BAR', emoji: '💎', mult: 5, weight: 8 },
  { id: 'seven', label: '777', emoji: '7️⃣', mult: 8, weight: 6 },
];

const CIRCUS_WEDGES = [
  { id: 'clown', label: 'Star', emoji: '⭐', mult: 2, color: '#3b82f6', weight: 32 },
  { id: 'ticket', label: 'Ticket', emoji: '🎟️', mult: 3, color: '#8b5cf6', weight: 24 },
  { id: 'balloon', label: 'Balloon', emoji: '🎈', mult: 5, color: '#ec4899', weight: 16 },
  { id: 'drum', label: 'Magic', emoji: '🎩', mult: 8, color: '#10b981', weight: 11 },
  { id: 'lion', label: 'Tiger', emoji: '🐯', mult: 15, color: '#f59e0b', weight: 8 },
  { id: 'crown', label: 'Joker', emoji: '🃏', mult: 25, color: '#ef4444', weight: 5 },
  { id: 'ring', label: 'Ring', emoji: '💍', mult: 40, color: '#eab308', weight: 3 },
  { id: 'grand', label: 'Grand', emoji: '🎪', mult: 55, color: '#f97316', weight: 1 },
];

const DELICIOUS_SLOTS = [
  { id: 'fries', label: 'Fries', emoji: '🍟', mult: 5, weight: 23 },
  { id: 'donut', label: 'Donut', emoji: '🍩', mult: 5, weight: 21 },
  { id: 'taco', label: 'Taco', emoji: '🌮', mult: 5, weight: 20 },
  { id: 'burger', label: 'Burger', emoji: '🍔', mult: 5, weight: 18 },
  { id: 'pizza', label: 'Pizza', emoji: '🍕', mult: 10, weight: 9 },
  { id: 'sushi', label: 'Sushi', emoji: '🍣', mult: 15, weight: 5 },
  { id: 'cake', label: 'Cake', emoji: '🎂', mult: 25, weight: 3 },
  { id: 'feast', label: 'Feast', emoji: '🦞', mult: 45, weight: 1 },
];

interface BetRecord {
  id: string;
  game: string;
  betCoins: number;
  payoutCoins: number;
  multiplier: number;
  summary: string;
  createdAt?: { toMillis?: () => number };
}

function formatCompact(val: number): string {
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(val % 1_000_000 === 0 ? 0 : 1)}M`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(val % 1_000 === 0 ? 0 : 1)}K`;
  return String(val);
}

function pickWeightedIndex(items: Array<{ weight: number }>): number {
  const total = items.reduce((s, i) => s + i.weight, 0);
  let r = Math.random() * total;
  for (let i = 0; i < items.length; i++) {
    r -= items[i].weight;
    if (r <= 0) return i;
  }
  return 0;
}

function PlayingCard({ card, reveal }: { card: string; reveal: boolean }) {
  if (!reveal || card === '?') {
    return (
      <div className="w-8 h-11 rounded-md bg-gradient-to-br from-[#1f2c59] via-[#131b3a] to-[#0c1228] border border-amber-300/45 shadow-md flex items-center justify-center">
        <span className="w-5 h-8 rounded-sm border border-amber-300/35 flex items-center justify-center text-[10px] text-amber-300/80 font-black">
          H
        </span>
      </div>
    );
  }
  const isRed = card.includes('♥') || card.includes('♦');
  const suit = card.slice(-1);
  const rank = card.slice(0, -1);
  return (
    <div className="w-8 h-11 rounded-md bg-gradient-to-b from-white to-slate-100 border border-slate-300 shadow-lg flex flex-col items-center justify-between py-0.5 leading-none select-none">
      <span className={`text-[9px] font-black self-start pl-1 ${isRed ? 'text-rose-600' : 'text-slate-900'}`}>
        {rank}
      </span>
      <span className={`text-sm ${isRed ? 'text-rose-600' : 'text-slate-900'}`}>{suit}</span>
      <span className={`text-[8px] font-bold self-end pr-1 ${isRed ? 'text-rose-600' : 'text-slate-900'}`}>
        {suit}
      </span>
    </div>
  );
}

const GAME_LABELS: Record<string, string> = {
  luckyfruit: 'Fruit Lucky',
  fruit_party: 'Fruit Party',
  teenpatti: 'Teen Patti',
  teen_patti: 'Teen Patti',
  fruit77: '77 Lucky',
  wheel: 'Greedy Circus',
  crash: 'Aviator',
  rocket_crash: 'Rocket Crash',
  delicious: 'Delicious',
};

export function RoomGamesModal({ onClose }: { onClose: () => void }) {
  const { firebaseUser, profileDoc, walletDoc, refreshUserDocs, showToast, wsSend, triggerGlobalSlide } =
    useApp();
  const [drawerTab, setDrawerTab] = useState<'games' | 'history'>('games');
  const [gameCategory, setGameCategory] = useState<GameCategory>('all');
  const [activeGame, setActiveGame] = useState<ArcadeMode | null>(null);
  const [chip, setChip] = useState<number>(10000);
  const [busy, setBusy] = useState(false);
  const [lastBigWin, setLastBigWin] = useState<{ game: string; coins: number } | null>(null);

  // Real Firestore Bet History
  const [betHistory, setBetHistory] = useState<BetRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Fruit Lucky state
  const [fruitBets, setFruitBets] = useState<Record<string, number>>({});
  const [fruitActiveIdx, setFruitActiveIdx] = useState<number | null>(null);
  const [fruitMsg, setFruitMsg] = useState('Pick fruits to stake, then tap SPIN');

  // Delicious state
  const [deliBets, setDeliBets] = useState<Record<string, number>>({});
  const [deliActiveIdx, setDeliActiveIdx] = useState<number | null>(null);
  const [deliMsg, setDeliMsg] = useState('Select dishes to stake, then tap SPIN');

  // 77 Lucky state
  const [l77Choice, setL77Choice] = useState<string>('seven');
  const [l77ActiveIdx, setL77ActiveIdx] = useState<number | null>(null);
  const [l77Msg, setL77Msg] = useState('Pick a lucky symbol (777 pays 8×)');

  // Greedy Circus Wheel state
  const [wheelChoice, setWheelChoice] = useState<string>('clown');
  const [wheelAngle, setWheelAngle] = useState<number>(0);
  const [wheelMsg, setWheelMsg] = useState('Pick a wedge — Grand Circus pays 55×');

  // Teen Patti state (Left 2x | Center 8x | Right 2x)
  const [tpChoice, setTpChoice] = useState<'left' | 'center' | 'right'>('center');
  const [tpWinner, setTpWinner] = useState<'left' | 'center' | 'right' | null>(null);
  const [tpRevealed, setTpRevealed] = useState(false);
  const [tpCards, setTpCards] = useState<Record<'left' | 'center' | 'right', string[]>>({
    left: ['?', '?', '?'],
    center: ['?', '?', '?'],
    right: ['?', '?', '?'],
  });
  const [tpMsg, setTpMsg] = useState('Choose a side — Center pays 8×');

  // Aviator (Sky Multiplier) state
  const [aviRunning, setAviRunning] = useState(false);
  const [aviCrashed, setAviCrashed] = useState(false);
  const [aviCashedOut, setAviCashedOut] = useState(false);
  const [aviMult, setAviMult] = useState(1.0);
  const [aviCrashPt, setAviCrashPt] = useState(0);
  const [aviTrail, setAviTrail] = useState<number[]>([1]);
  const [aviMsg, setAviMsg] = useState('Take off and Cash Out before fly-away (max 50×)');
  const aviTimerRef = useRef<number | null>(null);
  const aviBetRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      if (aviTimerRef.current) window.clearInterval(aviTimerRef.current);
    };
  }, []);

  const loadBetHistory = async () => {
    if (!firebaseUser) return;
    setLoadingHistory(true);
    try {
      const snap = await getDocs(
        query(collection(db, 'game_bets'), where('userId', '==', firebaseUser.uid), limit(30))
      );
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<BetRecord, 'id'>) }))
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      setBetHistory(list);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'game_bets');
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    if (drawerTab === 'history') {
      void loadBetHistory();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawerTab, firebaseUser]);

  const balance = walletDoc?.coinBalance || 0;

  const announceWin = (gameLabel: string, payoutCoins: number) => {
    if (payoutCoins <= 0) return;
    setLastBigWin({ game: gameLabel, coins: payoutCoins });
    window.setTimeout(() => setLastBigWin(null), 3000);
    if (payoutCoins < 1_000_000) return;
    const senderName = profileDoc?.fullName || 'VIP Player';
    const senderPhoto = profileDoc?.photoURL || '';
    wsSend({
      type: 'global:game:win',
      gameName: gameLabel,
      coins: Math.floor(payoutCoins),
      senderName,
      senderPhoto,
    });
    triggerGlobalSlide({
      id: `local_gwin_${Date.now()}`,
      kind: 'game',
      senderName,
      senderPhoto,
      gameName: gameLabel,
      coins: Math.floor(payoutCoins),
    });
  };

  const settleBet = async (
    game: ArcadeMode,
    betCoins: number,
    payoutCoins: number,
    multiplier: number,
    summary: string
  ): Promise<boolean> => {
    if (!firebaseUser) {
      showToast('Please sign in to play.', 'error');
      return false;
    }
    if (betCoins <= 0 || balance < betCoins) {
      showToast('Insufficient coin balance.', 'error');
      return false;
    }
    const betId = makeSafeId('gbet');
    try {
      await runTransaction(db, async (tx) => {
        const wRef = doc(db, 'wallets', firebaseUser.uid);
        const wSnap = await tx.get(wRef);
        if (!wSnap.exists()) throw new Error('Wallet missing.');
        const cur = Number(wSnap.data().coinBalance || 0);
        if (cur < betCoins) throw new Error('INSUFFICIENT');
        const spent = Number(wSnap.data().totalSpentCoins || 0);
        const nextBal = cur - betCoins + payoutCoins;
        tx.update(wRef, {
          coinBalance: nextBal,
          totalSpentCoins: spent + betCoins,
          lastLedgerTxnId: betId,
          updatedAt: serverTimestamp(),
        });
        tx.set(doc(db, 'game_bets', betId), {
          userId: firebaseUser.uid,
          game,
          betCoins,
          payoutCoins,
          multiplier,
          summary: summary.slice(0, 150),
          createdAt: serverTimestamp(),
        });
      });
      await refreshUserDocs();
      return true;
    } catch (err) {
      if (err instanceof Error && err.message === 'INSUFFICIENT') {
        showToast('Insufficient coin balance.', 'error');
      } else {
        handleFirestoreError(err, OperationType.WRITE, `game_bets/${betId}`);
      }
      return false;
    }
  };

  // Generic spinner helper for Fruit Lucky & Delicious
  const spinGridGame = async (
    mode: 'luckyfruit' | 'delicious',
    slots: typeof FRUIT_SLOTS,
    bets: Record<string, number>,
    setActiveIdx: (n: number | null) => void,
    setMsg: (s: string) => void,
    label: string
  ) => {
    const totalBet = Object.values(bets).reduce((s, v) => s + v, 0);
    if (totalBet <= 0) {
      showToast('Tap at least one item to place a chip.', 'error');
      return;
    }
    if (balance < totalBet) {
      showToast('Insufficient coin balance.', 'error');
      return;
    }
    setBusy(true);
    const winIdx = pickWeightedIndex(slots);
    const winner = slots[winIdx];
    const stakeOnWinner = bets[winner.id] || 0;
    const payout = stakeOnWinner * winner.mult;

    // Animated ring chase
    let step = 0;
    const totalSteps = 16 + winIdx;
    await new Promise<void>((resolve) => {
      const t = window.setInterval(() => {
        setActiveIdx(step % slots.length);
        step += 1;
        if (step > totalSteps) {
          window.clearInterval(t);
          resolve();
        }
      }, 65);
    });
    setActiveIdx(winIdx);

    const ok = await settleBet(
      mode,
      totalBet,
      payout,
      payout > 0 ? winner.mult : 0,
      `${label}: ${winner.label} (${winner.mult}x) · ${payout > 0 ? `Won ${payout.toLocaleString()}` : 'Lost'}`
    );
    if (ok) {
      if (payout > 0) {
        setMsg(`Landed on ${winner.emoji} ${winner.label} (${winner.mult}×) — Won ${payout.toLocaleString()}!`);
        announceWin(label, payout);
      } else {
        setMsg(`Landed on ${winner.emoji} ${winner.label} (${winner.mult}×) — Better luck next spin.`);
      }
    }
    setBusy(false);
  };

  // Teen Patti Play
  const playTeenPatti = async () => {
    if (balance < chip) {
      showToast('Insufficient coin balance.', 'error');
      return;
    }
    setBusy(true);
    setTpRevealed(false);
    const r = Math.random();
    const winner: 'left' | 'center' | 'right' = r < 0.11 ? 'center' : r < 0.555 ? 'left' : 'right';
    const suits = ['♠', '♥', '♦', '♣'];
    const ranks = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
    const randCard = () => `${ranks[Math.floor(Math.random() * ranks.length)]}${suits[Math.floor(Math.random() * suits.length)]}`;
    const nextCards: Record<'left' | 'center' | 'right', string[]> = {
      left: [randCard(), randCard(), randCard()],
      center: winner === 'center' ? ['A♠', 'A♥', 'A♦'] : [randCard(), randCard(), randCard()],
      right: [randCard(), randCard(), randCard()],
    };
    await new Promise((res) => window.setTimeout(res, 450));
    setTpCards(nextCards);
    setTpWinner(winner);
    setTpRevealed(true);
    const mult = winner === 'center' ? 8 : 2;
    const payout = tpChoice === winner ? chip * mult : 0;
    const ok = await settleBet(
      'teenpatti',
      chip,
      payout,
      payout > 0 ? mult : 0,
      `Teen Patti: picked ${tpChoice.toUpperCase()}, won ${winner.toUpperCase()} (${mult}x)`
    );
    if (ok) {
      if (payout > 0) {
        setTpMsg(`${winner.toUpperCase()} WINS (${mult}×)! +${payout.toLocaleString()} Coins`);
        announceWin('Teen Patti', payout);
      } else {
        setTpMsg(`${winner.toUpperCase()} won this hand. Try again!`);
      }
    }
    setBusy(false);
  };

  // 77 Lucky Play
  const playLucky77 = async () => {
    if (balance < chip) {
      showToast('Insufficient coin balance.', 'error');
      return;
    }
    setBusy(true);
    const winIdx = pickWeightedIndex(LUCKY77_SLOTS);
    const winner = LUCKY77_SLOTS[winIdx];
    let step = 0;
    const totalSteps = 12 + winIdx;
    await new Promise<void>((resolve) => {
      const t = window.setInterval(() => {
        setL77ActiveIdx(step % LUCKY77_SLOTS.length);
        step += 1;
        if (step > totalSteps) {
          window.clearInterval(t);
          resolve();
        }
      }, 70);
    });
    setL77ActiveIdx(winIdx);
    const payout = l77Choice === winner.id ? chip * winner.mult : 0;
    const ok = await settleBet(
      'fruit77',
      chip,
      payout,
      payout > 0 ? winner.mult : 0,
      `77 Lucky: ${winner.label} (${winner.mult}x) · ${payout > 0 ? 'Won' : 'Lost'}`
    );
    if (ok) {
      if (payout > 0) {
        setL77Msg(`JACKPOT ${winner.emoji} ${winner.label}! Won ${payout.toLocaleString()}!`);
        announceWin('77 Lucky', payout);
      } else {
        setL77Msg(`Stopped on ${winner.emoji} ${winner.label} (${winner.mult}×).`);
      }
    }
    setBusy(false);
  };

  // Greedy Circus Wheel Play
  const playCircusWheel = async () => {
    if (balance < chip) {
      showToast('Insufficient coin balance.', 'error');
      return;
    }
    setBusy(true);
    const winIdx = pickWeightedIndex(CIRCUS_WEDGES);
    const winner = CIRCUS_WEDGES[winIdx];
    const wedgeDeg = 360 / CIRCUS_WEDGES.length;
    const targetRot = 360 * 5 + (360 - winIdx * wedgeDeg - wedgeDeg / 2);
    setWheelAngle((prev) => prev + targetRot);
    await new Promise((res) => window.setTimeout(res, 1500));
    const payout = wheelChoice === winner.id ? chip * winner.mult : 0;
    const ok = await settleBet(
      'wheel',
      chip,
      payout,
      payout > 0 ? winner.mult : 0,
      `Greedy Circus: ${winner.label} (${winner.mult}x)`
    );
    if (ok) {
      if (payout > 0) {
        setWheelMsg(`${winner.emoji} ${winner.label} (${winner.mult}×)! Won ${payout.toLocaleString()}!`);
        announceWin('Greedy Circus', payout);
      } else {
        setWheelMsg(`Wheel hit ${winner.emoji} ${winner.label} (${winner.mult}×).`);
      }
    }
    setBusy(false);
  };

  // Aviator Start
  const startAviator = async () => {
    if (aviRunning || busy) return;
    if (balance < chip) {
      showToast('Insufficient coin balance.', 'error');
      return;
    }
    // Deduct immediately only when flight finishes or crashes — hold stake ref
    aviBetRef.current = chip;
    const crashPoint = Number(
      (Math.random() < 0.25 ? 1.0 + Math.random() * 0.45 : Math.min(50, 1.0 + Math.pow(Math.random(), -0.52) - 1)).toFixed(2)
    );
    setAviCrashPt(crashPoint);
    setAviMult(1.0);
    setAviTrail([1.0]);
    setAviCrashed(false);
    setAviCashedOut(false);
    setAviRunning(true);
    setAviMsg('Flying! Tap CASH OUT before it flies away');

    let cur = 1.0;
    aviTimerRef.current = window.setInterval(() => {
      cur = Number((cur + 0.04 + cur * 0.025).toFixed(2));
      if (cur >= crashPoint || cur >= 50) {
        if (aviTimerRef.current) window.clearInterval(aviTimerRef.current);
        aviTimerRef.current = null;
        setAviMult(crashPoint);
        setAviRunning(false);
        setAviCrashed(true);
        setAviMsg(`FLEW AWAY at ${crashPoint.toFixed(2)}×`);
        void settleBet(
          'crash',
          aviBetRef.current,
          0,
          0,
          `Aviator: flew away at ${crashPoint.toFixed(2)}x`
        );
      } else {
        setAviMult(cur);
        setAviTrail((t) => [...t.slice(-24), cur]);
      }
    }, 100);
  };

  const cashOutAviator = async () => {
    if (!aviRunning || aviCashedOut) return;
    if (aviTimerRef.current) window.clearInterval(aviTimerRef.current);
    aviTimerRef.current = null;
    const lockedMult = aviMult;
    setAviRunning(false);
    setAviCashedOut(true);
    const payout = Math.floor(aviBetRef.current * lockedMult);
    const ok = await settleBet(
      'crash',
      aviBetRef.current,
      payout,
      lockedMult,
      `Aviator: cashed out at ${lockedMult.toFixed(2)}x (crash ${aviCrashPt.toFixed(2)}x)`
    );
    if (ok) {
      setAviMsg(`CASHED OUT @ ${lockedMult.toFixed(2)}×! +${payout.toLocaleString()} Coins`);
      announceWin('Aviator', payout);
    }
  };

  const renderChipRack = () => (
    <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
      {CHIP_AMOUNTS.map((amt) => (
        <button
          key={amt}
          type="button"
          onClick={() => setChip(amt)}
          className={`px-2.5 py-1.5 rounded-full text-[11px] font-mono font-extrabold whitespace-nowrap shrink-0 cursor-pointer transition-all ${
            chip === amt
              ? 'bg-gradient-to-b from-amber-300 to-amber-600 text-slate-950 shadow-[0_0_12px_rgba(251,191,36,0.55)]'
              : 'bg-white/10 text-amber-100 hover:bg-white/15'
          }`}
        >
          {formatCompact(amt)}
        </button>
      ))}
    </div>
  );

  return (
    <div className="fixed inset-0 z-[90] bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div
        className="w-full max-w-lg text-white border-t-2 sm:border-2 border-amber-400/55 rounded-t-3xl sm:rounded-3xl p-4 sm:p-5 space-y-4 max-h-[90vh] overflow-y-auto shadow-[0_24px_80px_rgba(0,0,0,0.95),0_0_40px_rgba(251,191,36,0.16)]"
        style={{
          background: 'radial-gradient(ellipse at top, #1f1738 0%, #100c1e 56%, #080610 100%)',
        }}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {activeGame ? (
              <button
                type="button"
                onClick={() => {
                  if (aviTimerRef.current) {
                    window.clearInterval(aviTimerRef.current);
                    aviTimerRef.current = null;
                  }
                  setAviRunning(false);
                  setActiveGame(null);
                }}
                aria-label="Back to Games"
                className="w-9 h-9 rounded-2xl bg-white/10 hover:bg-white/15 text-amber-200 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            ) : (
              <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-amber-200 via-amber-400 to-amber-700 text-slate-950 flex items-center justify-center shadow-[0_4px_12px_rgba(251,191,36,0.4)] border border-yellow-100/80 shrink-0">
                <Crown className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <h3 className="font-display font-black text-sm sm:text-base text-amber-100 tracking-wide uppercase truncate">
                {activeGame
                  ? LUCKY_GAMES.find((g) => g.mode === activeGame)?.title || 'Game'
                  : 'HUMSAFAR 3D Casino'}
              </h3>
              <p className="text-[10px] font-bold text-amber-300/75 uppercase tracking-wider">
                {activeGame ? 'Instant Settlement' : '6 Live Tables · Instant Rounds'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/60 border border-amber-400/45 text-xs font-extrabold tabular-nums">
              <Avatar
                src={profileDoc?.photoURL}
                name={profileDoc?.fullName || 'User'}
                size="xs"
              />
              <span className="text-amber-300">🪙 {balance.toLocaleString()}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Games Lounge"
              className="w-8 h-8 rounded-xl bg-white/10 hover:bg-rose-500/85 text-slate-100 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Big Win Flash */}
        {lastBigWin && (
          <div className="rounded-2xl bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500 text-slate-950 px-4 py-2 flex items-center justify-center gap-2 font-black text-xs shadow-lg">
            <Trophy className="w-4 h-4" />
            {lastBigWin.game}: +{lastBigWin.coins.toLocaleString()} Coins!
          </div>
        )}

        {/* Lobby Mode */}
        {!activeGame ? (
          <>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-black/55 border border-amber-400/25">
              <button
                type="button"
                onClick={() => setDrawerTab('games')}
                className={`py-2 rounded-xl text-xs font-display font-black uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer transition ${
                  drawerTab === 'games'
                    ? 'bg-gradient-to-b from-amber-300 via-amber-400 to-amber-600 text-slate-950 shadow-[0_3px_0_#78350f]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Gamepad2 className="w-3.5 h-3.5" />
                3D Tables
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab('history')}
                className={`py-2 rounded-xl text-xs font-display font-black uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer transition ${
                  drawerTab === 'history'
                    ? 'bg-gradient-to-b from-amber-300 via-amber-400 to-amber-600 text-slate-950 shadow-[0_3px_0_#78350f]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                Bet History
              </button>
            </div>

            {drawerTab === 'history' ? (
              <div className="space-y-2.5 max-h-[55vh] overflow-y-auto pr-1">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-bold text-amber-200/80 uppercase tracking-wider">
                    Recent Bets ({betHistory.length})
                  </p>
                  <button
                    type="button"
                    onClick={loadBetHistory}
                    className="text-[11px] text-amber-300 flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" /> Refresh
                  </button>
                </div>
                {loadingHistory ? (
                  <p className="py-10 text-center text-xs text-slate-400">Loading history...</p>
                ) : betHistory.length === 0 ? (
                  <p className="py-10 text-center text-xs text-slate-400">
                    No game rounds recorded yet. Play any table to see your live history!
                  </p>
                ) : (
                  betHistory.map((b) => (
                    <div
                      key={b.id}
                      className="rounded-2xl bg-white/5 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-white truncate">
                          {GAME_LABELS[b.game] || b.game}
                        </p>
                        <p className="text-[10px] text-slate-400 truncate">{b.summary}</p>
                      </div>
                      <div className="text-right shrink-0 font-mono">
                        <p className="text-[10px] text-slate-400">
                          -{b.betCoins.toLocaleString()}
                        </p>
                        <p
                          className={`text-xs font-bold ${
                            b.payoutCoins > 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {b.payoutCoins > 0 ? `+${b.payoutCoins.toLocaleString()}` : '0'}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div className="space-y-3 pt-1">
                {/* Featured Grand Jackpot Banner */}
                <button
                  type="button"
                  onClick={() => setActiveGame('wheel')}
                  className="relative w-full rounded-2xl overflow-hidden p-3.5 text-left border border-amber-300/45 bg-gradient-to-r from-[#3a125f] via-[#6d1b7b] to-[#b45309] shadow-[0_8px_24px_rgba(0,0,0,0.65)] hover:brightness-110 transition cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-300 text-slate-950 text-[9px] font-black uppercase tracking-wider">
                        <Crown className="w-2.5 h-2.5" /> Grand Jackpot
                      </span>
                      <h4 className="mt-1.5 font-display text-base font-black text-white leading-tight">
                        Greedy Circus · Up to 55×
                      </h4>
                      <p className="text-[11px] text-amber-100/85 mt-0.5">
                        Win 1M+ coins to broadcast live across all rooms
                      </p>
                    </div>
                    <div className="w-14 h-14 rounded-2xl bg-black/30 border border-amber-200/40 flex items-center justify-center text-3xl shrink-0 shadow-inner">
                      🎡
                    </div>
                  </div>
                </button>

                {/* Category Filter Strip */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {(
                    [
                      ['all', 'All'],
                      ['hot', 'Hot'],
                      ['cards', 'Cards'],
                      ['wheel', 'Wheel'],
                      ['crash', 'Crash'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setGameCategory(key)}
                      className={`px-3.5 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition ${
                        gameCategory === key
                          ? 'bg-gradient-to-r from-amber-300 via-yellow-400 to-orange-500 text-slate-950 shadow'
                          : 'bg-white/10 text-purple-100 hover:bg-white/15 border border-white/10'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* Glossy 3D Game Tiles Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {LUCKY_GAMES.filter(
                    (g) => gameCategory === 'all' || g.categories.includes(gameCategory)
                  ).map((g) => (
                    <button
                      key={g.mode}
                      type="button"
                      onClick={() => setActiveGame(g.mode)}
                      className="relative p-3 rounded-2xl border border-amber-300/35 hover:border-amber-300 flex flex-col items-center gap-2 group hover:-translate-y-0.5 active:translate-y-0 transition-all cursor-pointer overflow-hidden"
                      style={{
                        background:
                          'linear-gradient(180deg, rgba(255,255,255,0.10) 0%, rgba(18,11,36,0.96) 100%)',
                        boxShadow: `0 6px 0 #090612, 0 10px 22px rgba(0,0,0,0.7), inset 0 1px 0 rgba(255,255,255,0.16)`,
                      }}
                    >
                      {g.badge && (
                        <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-full bg-gradient-to-r from-amber-300 to-orange-500 text-slate-950 text-[9px] font-black shadow">
                          {g.badge}
                        </span>
                      )}
                      <div
                        className={`w-[68px] h-[68px] rounded-2xl bg-gradient-to-br ${g.gradient} flex items-center justify-center border border-white/25 text-3xl group-hover:scale-105 transition-transform`}
                        style={{
                          boxShadow: `0 6px 18px ${g.glowColor}, inset 0 2px 6px rgba(255,255,255,0.28)`,
                        }}
                      >
                        {g.emoji}
                      </div>
                      <div className="w-full text-center leading-tight">
                        <div className="text-xs font-display font-black text-white truncate">
                          {g.title}
                        </div>
                        <div className="text-[10px] text-amber-300/80 truncate mt-0.5">
                          {g.subtitle}
                        </div>
                      </div>
                      <span className="px-3 py-0.5 rounded-full bg-gradient-to-r from-purple-600/80 to-pink-600/80 text-[9px] font-bold uppercase tracking-wider text-white">
                        Play
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : activeGame === 'luckyfruit' ? (
          <div className="space-y-3">
            <p className="text-xs text-center text-amber-200">{fruitMsg}</p>
            <div className="grid grid-cols-4 gap-2">
              {FRUIT_SLOTS.map((slot, idx) => {
                const stake = fruitBets[slot.id] || 0;
                const active = fruitActiveIdx === idx;
                return (
                  <button
                    key={slot.id}
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      setFruitBets((prev) => ({ ...prev, [slot.id]: (prev[slot.id] || 0) + chip }))
                    }
                    className={`rounded-2xl p-2 flex flex-col items-center gap-0.5 cursor-pointer transition-all ${
                      active
                        ? 'bg-amber-400/30 ring-2 ring-amber-300 scale-105'
                        : 'bg-white/5 hover:bg-white/10'
                    }`}
                  >
                    <span className="text-2xl">{slot.emoji}</span>
                    <span className="text-[10px] font-bold text-white">{slot.mult}×</span>
                    <span className="text-[9px] font-mono text-amber-300 min-h-[12px]">
                      {stake > 0 ? formatCompact(stake) : ''}
                    </span>
                  </button>
                );
              })}
            </div>
            {renderChipRack()}
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setFruitBets({})}
                className="px-4 h-11 rounded-xl bg-white/10 text-xs font-bold text-slate-200 cursor-pointer"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  spinGridGame('luckyfruit', FRUIT_SLOTS, fruitBets, setFruitActiveIdx, setFruitMsg, 'Fruit Lucky')
                }
                className="flex-1 h-11 rounded-xl bg-gradient-to-r from-amber-400 via-pink-500 to-purple-600 text-white text-sm font-black cursor-pointer disabled:opacity-60"
              >
                {busy ? 'Spinning...' : 'SPIN FRUIT LUCKY'}
              </button>
            </div>
          </div>
        ) : activeGame === 'delicious' ? (
          <div className="space-y-3">
            <p className="text-xs text-center text-rose-200">{deliMsg}</p>
            <div className="grid grid-cols-4 gap-2">
              {DELICIOUS_SLOTS.map((slot, idx) => {
                const stake = deliBets[slot.id] || 0;
                const active = deliActiveIdx === idx;
                return (
                  <button
                    key={slot.id}
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      setDeliBets((prev) => ({ ...prev, [slot.id]: (prev[slot.id] || 0) + chip }))
                    }
                    className={`rounded-2xl p-2 flex flex-col items-center gap-0.5 cursor-pointer transition-all ${
                      active
                        ? 'bg-rose-400/35 ring-2 ring-amber-300 scale-105'
                        : 'bg-white/5 hover:bg-white/10'
                    }`}
                  >
                    <span className="text-2xl">{slot.emoji}</span>
                    <span className="text-[10px] font-bold text-white">{slot.mult}×</span>
                    <span className="text-[9px] font-mono text-amber-300 min-h-[12px]">
                      {stake > 0 ? formatCompact(stake) : ''}
                    </span>
                  </button>
                );
              })}
            </div>
            {renderChipRack()}
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setDeliBets({})}
                className="px-4 h-11 rounded-xl bg-white/10 text-xs font-bold text-slate-200 cursor-pointer"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  spinGridGame('delicious', DELICIOUS_SLOTS, deliBets, setDeliActiveIdx, setDeliMsg, 'Delicious')
                }
                className="flex-1 h-11 rounded-xl bg-gradient-to-r from-rose-500 via-orange-500 to-amber-500 text-slate-950 text-sm font-black cursor-pointer disabled:opacity-60"
              >
                {busy ? 'Spinning...' : 'SPIN DELICIOUS'}
              </button>
            </div>
          </div>
        ) : activeGame === 'teenpatti' ? (
          <div className="space-y-3">
            <p className="text-xs text-center text-emerald-200">{tpMsg}</p>
            <div className="grid grid-cols-3 gap-2">
              {(['left', 'center', 'right'] as const).map((side) => {
                const selected = tpChoice === side;
                const won = tpWinner === side && tpRevealed;
                const mult = side === 'center' ? 8 : 2;
                return (
                  <button
                    key={side}
                    type="button"
                    disabled={busy}
                    onClick={() => setTpChoice(side)}
                    className={`rounded-2xl p-2.5 flex flex-col items-center gap-2 cursor-pointer transition-all ${
                      won
                        ? 'bg-emerald-500/30 ring-2 ring-amber-300'
                        : selected
                        ? 'bg-amber-400/20 ring-2 ring-amber-300'
                        : 'bg-emerald-950/60 hover:bg-emerald-900/60'
                    }`}
                  >
                    <div className="flex items-center gap-1 text-[10px] font-black uppercase text-amber-200">
                      <Spade className="w-3 h-3" />
                      {side} {mult}×
                    </div>
                    <div className="flex gap-1">
                      {tpCards[side].map((c, i) => (
                        <PlayingCard key={i} card={c} reveal={tpRevealed} />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
            {renderChipRack()}
            <button
              type="button"
              disabled={busy}
              onClick={playTeenPatti}
              className="w-full h-11 rounded-xl bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 text-slate-950 text-sm font-black cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Dealing...' : `DEAL (${formatCompact(chip)} on ${tpChoice.toUpperCase()})`}
            </button>
          </div>
        ) : activeGame === 'fruit77' ? (
          <div className="space-y-3">
            <p className="text-xs text-center text-fuchsia-200">{l77Msg}</p>
            <div className="grid grid-cols-3 gap-2">
              {LUCKY77_SLOTS.map((s, idx) => {
                const picked = l77Choice === s.id;
                const active = l77ActiveIdx === idx;
                return (
                  <button
                    key={s.id}
                    type="button"
                    disabled={busy}
                    onClick={() => setL77Choice(s.id)}
                    className={`rounded-2xl p-3 flex flex-col items-center gap-1 cursor-pointer transition-all ${
                      active
                        ? 'bg-amber-400/35 ring-2 ring-yellow-300 scale-105'
                        : picked
                        ? 'bg-fuchsia-500/30 ring-2 ring-pink-400'
                        : 'bg-white/5 hover:bg-white/10'
                    }`}
                  >
                    <span className="text-2xl">{s.emoji}</span>
                    <span className="text-xs font-bold text-white">{s.label}</span>
                    <span className="text-[10px] font-mono text-amber-300">{s.mult}×</span>
                  </button>
                );
              })}
            </div>
            {renderChipRack()}
            <button
              type="button"
              disabled={busy}
              onClick={playLucky77}
              className="w-full h-11 rounded-xl bg-gradient-to-r from-fuchsia-500 via-purple-500 to-pink-500 text-white text-sm font-black cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Spinning...' : `SPIN 77 LUCKY (${formatCompact(chip)})`}
            </button>
          </div>
        ) : activeGame === 'wheel' ? (
          <div className="space-y-3">
            <p className="text-xs text-center text-amber-200">{wheelMsg}</p>
            <div className="flex flex-col items-center">
              <div className="w-0 h-0 border-l-[10px] border-r-[10px] border-t-[14px] border-l-transparent border-r-transparent border-t-amber-300 -mb-2 z-10" />
              <div
                className="w-44 h-44 rounded-full border-4 border-amber-300 relative overflow-hidden shadow-[0_0_25px_rgba(251,191,36,0.35)]"
                style={{
                  transform: `rotate(${wheelAngle}deg)`,
                  transition: 'transform 1.5s cubic-bezier(0.15, 0.85, 0.15, 1)',
                  background: `conic-gradient(${CIRCUS_WEDGES.map(
                    (w, i) => `${w.color} ${i * 45}deg ${(i + 1) * 45}deg`
                  ).join(',')})`,
                }}
              >
                <div className="absolute inset-[34%] rounded-full bg-[#120b24] border-2 border-amber-300 flex items-center justify-center">
                  <Sparkles className="w-5 h-5 text-amber-300" />
                </div>
              </div>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {CIRCUS_WEDGES.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  disabled={busy}
                  onClick={() => setWheelChoice(w.id)}
                  className={`py-1.5 rounded-xl text-[10px] font-bold flex flex-col items-center cursor-pointer ${
                    wheelChoice === w.id
                      ? 'bg-amber-400 text-slate-950 ring-2 ring-white'
                      : 'bg-white/10 text-white'
                  }`}
                >
                  <span className="text-base">{w.emoji}</span>
                  <span>{w.mult}×</span>
                </button>
              ))}
            </div>
            {renderChipRack()}
            <button
              type="button"
              disabled={busy}
              onClick={playCircusWheel}
              className="w-full h-11 rounded-xl bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500 text-slate-950 text-sm font-black cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Spinning Wheel...' : `SPIN CIRCUS (${formatCompact(chip)})`}
            </button>
          </div>
        ) : (
          /* Aviator (Sky Multiplier) */
          <div className="space-y-3">
            <p className="text-xs text-center text-sky-200">{aviMsg}</p>
            <div className="relative h-36 rounded-2xl bg-gradient-to-b from-[#0b1f44] to-[#081229] border border-sky-400/30 overflow-hidden flex items-center justify-center">
              <div className="flex flex-col items-center gap-1 z-10">
                <Plane
                  className={`w-8 h-8 transition-transform ${
                    aviCrashed
                      ? 'text-rose-500 rotate-45'
                      : aviRunning
                      ? 'text-amber-300 -rotate-12 animate-pulse'
                      : 'text-sky-300'
                  }`}
                />
                <span
                  className={`font-mono text-3xl font-black tabular-nums ${
                    aviCrashed
                      ? 'text-rose-400'
                      : aviCashedOut
                      ? 'text-emerald-400'
                      : 'text-white'
                  }`}
                >
                  {aviMult.toFixed(2)}×
                </span>
              </div>
              <div className="absolute bottom-2 left-3 right-3 flex items-end gap-1 h-12 opacity-60">
                {aviTrail.map((m, i) => (
                  <div
                    key={i}
                    className={`flex-1 rounded-t ${aviCrashed ? 'bg-rose-500' : 'bg-sky-400'}`}
                    style={{ height: `${Math.min(100, (m / Math.max(2, aviMult)) * 100)}%` }}
                  />
                ))}
              </div>
            </div>
            {renderChipRack()}
            {aviRunning ? (
              <button
                type="button"
                onClick={cashOutAviator}
                className="w-full h-11 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-500 text-slate-950 text-sm font-black cursor-pointer shadow-lg"
              >
                CASH OUT @ {aviMult.toFixed(2)}× ({Math.floor(aviBetRef.current * aviMult).toLocaleString()})
              </button>
            ) : (
              <button
                type="button"
                onClick={startAviator}
                className="w-full h-11 rounded-xl bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 text-white text-sm font-black cursor-pointer shadow-lg"
              >
                TAKE OFF ({formatCompact(chip)})
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
