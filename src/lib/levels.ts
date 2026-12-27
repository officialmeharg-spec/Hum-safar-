/**
 * Exact User ID Level System (Lv. 0 → Lv. 100)
 * Sending gifts / spending coins awards XP (1 coin = 1 XP).
 */

export const MAX_LEVEL = 100;

export const LEVEL_XP_THRESHOLDS: readonly number[] = [
  0, // 0
  3_000_000, // 1
  3_742_109, // 2
  4_667_794, // 3
  5_822_464, // 4
  7_262_766, // 5
  9_059_354, // 6
  11_300_364, // 7
  14_095_732, // 8
  17_582_589, // 9
  21_931_989, // 10
  27_357_299, // 11
  34_124_667, // 12
  42_566_076, // 13
  53_095_634, // 14
  66_229_887, // 15
  82_613_155, // 16
  103_049_148, // 17
  128_540_387, // 18
  160_337_386, // 19
  200_000_000, // 20
  259_594_007, // 21
  336_945_243, // 22
  437_344_830, // 23
  567_660_484, // 24
  736_806_300, // 25
  956_352_500, // 26
  1_241_316_889, // 27
  1_611_192_128, // 28
  2_091_279_105, // 29
  2_714_417_617, // 30
  3_523_232_733, // 31
  4_573_050_519, // 32
  5_935_682_550, // 33
  7_704_338_096, // 34
  10_000_000_000, // 35
  12_979_700_366, // 36
  16_847_262_158, // 37
  21_867_241_479, // 38
  28_383_024_222, // 39
  36_840_314_986, // 40
  47_817_624_990, // 41
  62_065_844_455, // 42
  80_559_606_397, // 43
  104_563_955_259, // 44
  135_720_880_830, // 45
  176_161_636_651, // 46
  228_652_525_964, // 47
  296_784_127_483, // 48
  385_216_904_797, // 49
  500_000_000_000, // 50
  1_000_000_000_000, // 51
  1_500_000_000_000, // 52
  2_000_000_000_000, // 53
  2_500_000_000_000, // 54
  3_000_000_000_000, // 55
  3_500_000_000_000, // 56
  4_000_000_000_000, // 57
  4_500_000_000_000, // 58
  5_000_000_000_000, // 59
  5_500_000_000_000, // 60
  6_000_000_000_000, // 61
  6_500_000_000_000, // 62
  7_000_000_000_000, // 63
  7_500_000_000_000, // 64
  8_000_000_000_000, // 65
  8_500_000_000_000, // 66
  9_000_000_000_000, // 67
  9_500_000_000_000, // 68
  10_000_000_000_000, // 69
  10_500_000_000_000, // 70
  11_000_000_000_000, // 71
  11_500_000_000_000, // 72
  12_000_000_000_000, // 73
  12_500_000_000_000, // 74
  13_000_000_000_000, // 75
  13_500_000_000_000, // 76
  14_000_000_000_000, // 77
  14_500_000_000_000, // 78
  15_000_000_000_000, // 79
  15_500_000_000_000, // 80
  16_000_000_000_000, // 81
  16_500_000_000_000, // 82
  17_000_000_000_000, // 83
  17_500_000_000_000, // 84
  18_000_000_000_000, // 85
  18_500_000_000_000, // 86
  19_000_000_000_000, // 87
  19_500_000_000_000, // 88
  20_000_000_000_000, // 89
  20_500_000_000_000, // 90
  21_000_000_000_000, // 91
  21_500_000_000_000, // 92
  22_000_000_000_000, // 93
  22_500_000_000_000, // 94
  23_000_000_000_000, // 95
  23_500_000_000_000, // 96
  24_000_000_000_000, // 97
  24_500_000_000_000, // 98
  25_000_000_000_000, // 99
  25_500_000_000_000, // 100
];

export function calculateLevelFromXp(xpCoins = 0): number {
  const safe = Math.max(0, Number(xpCoins) || 0);
  let level = 0;
  for (let i = 1; i <= MAX_LEVEL; i++) {
    if (safe >= LEVEL_XP_THRESHOLDS[i]) {
      level = i;
    } else {
      break;
    }
  }
  return level;
}

export function coinsRequiredForLevel(level: number): number {
  const clamped = Math.min(MAX_LEVEL, Math.max(0, Math.floor(level)));
  return LEVEL_XP_THRESHOLDS[clamped];
}

export function formatXpCompact(xp: number): string {
  const safe = Math.max(0, Number(xp) || 0);
  if (safe >= 1_000_000_000_000) return `${(safe / 1_000_000_000_000).toFixed(safe % 1_000_000_000_000 === 0 ? 0 : 2)}T`;
  if (safe >= 1_000_000_000) return `${(safe / 1_000_000_000).toFixed(safe % 1_000_000_000 === 0 ? 0 : 2)}B`;
  if (safe >= 1_000_000) return `${(safe / 1_000_000).toFixed(safe % 1_000_000 === 0 ? 0 : 2)}M`;
  if (safe >= 1_000) return `${(safe / 1_000).toFixed(safe % 1_000 === 0 ? 0 : 1)}K`;
  return safe.toLocaleString();
}

export function getLevelProgress(xpCoins = 0): {
  level: number;
  currentLevelCoins: number;
  nextLevelCoins: number;
  remainingCoins: number;
  pct: number;
} {
  const safe = Math.max(0, Number(xpCoins) || 0);
  const level = calculateLevelFromXp(safe);
  if (level >= MAX_LEVEL) {
    const cap = coinsRequiredForLevel(MAX_LEVEL);
    return { level: MAX_LEVEL, currentLevelCoins: cap, nextLevelCoins: cap, remainingCoins: 0, pct: 100 };
  }
  const curMin = coinsRequiredForLevel(level);
  const nextMin = coinsRequiredForLevel(level + 1);
  const span = Math.max(1, nextMin - curMin);
  const pct = Math.min(100, Math.max(0, Math.round(((safe - curMin) / span) * 100)));
  return {
    level,
    currentLevelCoins: curMin,
    nextLevelCoins: nextMin,
    remainingCoins: Math.max(0, nextMin - safe),
    pct,
  };
}

export function getLevelBadgeClasses(level = 0): string {
  if (level >= 80) {
    return 'bg-gradient-to-r from-amber-400 via-yellow-300 to-orange-500 text-slate-950';
  }
  if (level >= 50) {
    return 'bg-gradient-to-r from-fuchsia-600 to-purple-600 text-white';
  }
  if (level >= 25) {
    return 'bg-gradient-to-r from-sky-500 to-blue-600 text-white';
  }
  if (level >= 10) {
    return 'bg-emerald-500 text-white';
  }
  return 'bg-teal-600/90 text-white';
}
