export interface StoreCatalogItem {
  id: string;
  itemType: 'frame' | 'entry' | 'svip';
  name: string;
  description: string;
  priceCoins: number;
  ringClass?: string;
  accentGradient: string;
  badgeText?: string;
  svipLevel?: number;
}

export const STORE_FRAMES: StoreCatalogItem[] = [
  {
    id: 'frame_royal_gold',
    itemType: 'frame',
    name: 'Royal Gold Crown',
    description: 'Shimmering golden halo ring shown across profiles, rooms, and chats.',
    priceCoins: 1500,
    ringClass: 'ring-[3px] ring-amber-400 shadow-[0_0_16px_rgba(251,191,36,0.65)]',
    accentGradient: 'from-amber-400 via-yellow-500 to-orange-600',
  },
  {
    id: 'frame_sapphire_pulse',
    itemType: 'frame',
    name: 'Sapphire Aura',
    description: 'Electric royal blue glow frame for standout live hosts.',
    priceCoins: 2000,
    ringClass: 'ring-[3px] ring-sky-400 shadow-[0_0_16px_rgba(56,189,248,0.65)]',
    accentGradient: 'from-sky-400 via-blue-600 to-indigo-700',
  },
  {
    id: 'frame_velvet_rose',
    itemType: 'frame',
    name: 'Velvet Rose Ring',
    description: 'Soft magenta-pink petal glow made for Love Room favourites.',
    priceCoins: 2500,
    ringClass: 'ring-[3px] ring-pink-500 shadow-[0_0_18px_rgba(236,72,153,0.7)]',
    accentGradient: 'from-pink-400 via-rose-500 to-purple-600',
  },
  {
    id: 'frame_svip_diamond',
    itemType: 'frame',
    name: 'Imperial Diamond',
    description: 'Multi-hue violet and diamond shimmer for top supporters.',
    priceCoins: 6000,
    ringClass: 'ring-[4px] ring-purple-400 shadow-[0_0_22px_rgba(192,132,252,0.8)]',
    accentGradient: 'from-fuchsia-400 via-purple-500 to-indigo-500',
  },
  {
    id: 'frame_neon_cyber',
    itemType: 'frame',
    name: 'Neon Cyber',
    description: 'Electric cyan and magenta ring built for late-night live hosts.',
    priceCoins: 3000,
    ringClass: 'ring-[3px] ring-cyan-400 shadow-[0_0_20px_rgba(34,211,238,0.8)]',
    accentGradient: 'from-cyan-400 via-sky-500 to-fuchsia-500',
  },
  {
    id: 'frame_rose_empress',
    itemType: 'frame',
    name: 'Rose Empress',
    description: 'Regal crimson-rose halo glow for top room icons.',
    priceCoins: 3800,
    ringClass: 'ring-[3px] ring-rose-400 shadow-[0_0_20px_rgba(251,113,133,0.85)]',
    accentGradient: 'from-rose-400 via-pink-500 to-red-600',
  },
  {
    id: 'frame_ice_crystal',
    itemType: 'frame',
    name: 'Ice Crystal',
    description: 'Frosted arctic-blue shimmer with crystal aura glow.',
    priceCoins: 4500,
    ringClass: 'ring-[4px] ring-sky-200 shadow-[0_0_22px_rgba(186,230,253,0.9)]',
    accentGradient: 'from-sky-200 via-cyan-400 to-blue-600',
  },
  {
    id: 'frame_phoenix_fire',
    itemType: 'frame',
    name: 'Phoenix Fire',
    description: 'Blazing amber and crimson flame ring inspired by royal crests.',
    priceCoins: 7500,
    ringClass: 'ring-[4px] ring-orange-400 shadow-[0_0_24px_rgba(251,146,60,0.9)]',
    accentGradient: 'from-yellow-300 via-orange-500 to-red-600',
  },
  {
    id: 'frame_golden_dragon',
    itemType: 'frame',
    name: 'Golden Dragon',
    description: 'Mythic molten gold aura ring reserved for true legends.',
    priceCoins: 12000,
    ringClass: 'ring-[4px] ring-yellow-300 shadow-[0_0_28px_rgba(250,204,21,0.95)]',
    accentGradient: 'from-amber-200 via-yellow-400 to-amber-700',
  },
  {
    id: 'frame_svip_eagle',
    itemType: 'frame',
    name: 'VIP Eagle Wing',
    description: 'Royal platinum & sapphire wing glow for VIP leaders.',
    priceCoins: 18000,
    ringClass: 'ring-[4px] ring-indigo-300 shadow-[0_0_28px_rgba(129,140,248,0.95)]',
    accentGradient: 'from-amber-300 via-indigo-400 to-purple-700',
  },
];

export const STORE_ENTRIES: StoreCatalogItem[] = [
  {
    id: 'entry_red_carpet',
    itemType: 'entry',
    name: 'Golden Carpet Entry',
    description: 'Announces your arrival in golden ribbon style inside any live or party room.',
    priceCoins: 1800,
    accentGradient: 'from-amber-500 via-yellow-500 to-rose-600',
    badgeText: 'VIP',
  },
  {
    id: 'entry_sports_car',
    itemType: 'entry',
    name: 'Super Car Arrival',
    description: 'Dramatic midnight-blue coupe arrival banner played for the entire room.',
    priceCoins: 5000,
    accentGradient: 'from-blue-600 via-indigo-600 to-purple-700',
    badgeText: 'Luxury',
  },
  {
    id: 'entry_phoenix_wings',
    itemType: 'entry',
    name: 'Phoenix Wings',
    description: 'Radiant rose-gold flaming entrance banner visible to all listeners.',
    priceCoins: 8500,
    accentGradient: 'from-rose-500 via-pink-600 to-amber-500',
    badgeText: 'Epic',
  },
  {
    id: 'entry_royal_castle',
    itemType: 'entry',
    name: 'Royal Castle Gate',
    description: 'Grand imperial banner entrance with purple & gold spotlight shimmer.',
    priceCoins: 15000,
    accentGradient: 'from-purple-600 via-fuchsia-600 to-indigo-900',
    badgeText: 'Mythic',
  },
];

export const SVIP_TIERS: StoreCatalogItem[] = [
  {
    id: 'svip_1',
    itemType: 'svip',
    name: 'VIP 1 · Knight',
    description: 'Blue badge, priority seat join, and 5% gift profile highlight.',
    priceCoins: 5000,
    accentGradient: 'from-blue-600 to-indigo-800',
    svipLevel: 1,
  },
  {
    id: 'svip_2',
    itemType: 'svip',
    name: 'VIP 2 · Duke',
    description: 'Purple Duke crest, exclusive chat highlight, and entry banner boost.',
    priceCoins: 15000,
    accentGradient: 'from-purple-600 to-fuchsia-800',
    svipLevel: 2,
  },
  {
    id: 'svip_3',
    itemType: 'svip',
    name: 'VIP 3 · Emperor',
    description: 'Golden Emperor crown badge, room priority, and maximum prestige.',
    priceCoins: 35000,
    accentGradient: 'from-amber-500 via-orange-500 to-rose-700',
    svipLevel: 3,
  },
];

export const ALL_STORE_ITEMS: StoreCatalogItem[] = [
  ...STORE_FRAMES,
  ...STORE_ENTRIES,
  ...SVIP_TIERS,
];

export function getStoreItemById(id?: string | null): StoreCatalogItem | undefined {
  if (!id) return undefined;
  return ALL_STORE_ITEMS.find((i) => i.id === id);
}
