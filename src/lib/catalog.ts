import type { GiftAnimationType, GiftSoundType } from './types';

export const COINS_PER_USD = 3_000_000;

export const DEFAULT_COIN_PACKAGES = [
  { id: 'pkg_3m', title: '3M Gold Coins', coins: 3_000_000, bonusCoins: 0, priceUsd: 1, sortOrder: 1 },
  { id: 'pkg_6m', title: '6M Gold Coins', coins: 6_000_000, bonusCoins: 600_000, priceUsd: 2, sortOrder: 2 },
  { id: 'pkg_15m', title: '15M Gold Coins', coins: 15_000_000, bonusCoins: 0, priceUsd: 5, sortOrder: 3 },
  { id: 'pkg_30m', title: '30M Gold Coins', coins: 30_000_000, bonusCoins: 0, priceUsd: 10, sortOrder: 4 },
  { id: 'pkg_90m', title: '90M Gold Coins', coins: 90_000_000, bonusCoins: 0, priceUsd: 30, sortOrder: 5 },
];

export const DEFAULT_GIFTS: Array<{
  id: string;
  name: string;
  priceCoins: number;
  animationType: GiftAnimationType;
  soundType: GiftSoundType;
  sortOrder: number;
}> = [
  { id: 'gift_kiss', name: 'Flying Kiss', priceCoins: 5, animationType: 'heart', soundType: 'chime', sortOrder: 1 },
  { id: 'gift_rose', name: 'Rose', priceCoins: 10, animationType: 'rose', soundType: 'chime', sortOrder: 2 },
  { id: 'gift_heart', name: 'Heart', priceCoins: 25, animationType: 'heart', soundType: 'chime', sortOrder: 3 },
  { id: 'gift_teddy', name: 'Teddy Bear', priceCoins: 100, animationType: 'teddy', soundType: 'sparkle', sortOrder: 4 },
  { id: 'gift_lovebox', name: 'Love Box', priceCoins: 250, animationType: 'lovebox', soundType: 'sparkle', sortOrder: 5 },
  { id: 'gift_crown', name: 'Royal Crown', priceCoins: 500, animationType: 'crown', soundType: 'fanfare', sortOrder: 6 },
  { id: 'gift_diamond', name: 'Diamond', priceCoins: 1000, animationType: 'diamond', soundType: 'sparkle', sortOrder: 7 },
  { id: 'gift_bike', name: 'Sports Bike', priceCoins: 1500, animationType: 'car', soundType: 'rev', sortOrder: 8 },
  { id: 'gift_ring', name: 'Love Ring', priceCoins: 2500, animationType: 'diamond', soundType: 'royal', sortOrder: 9 },
  { id: 'gift_falcon', name: 'Golden Falcon', priceCoins: 3500, animationType: 'crown', soundType: 'fanfare', sortOrder: 10 },
  { id: 'gift_car', name: 'Sports Car', priceCoins: 5000, animationType: 'car', soundType: 'rev', sortOrder: 11 },
  { id: 'gift_rocket', name: 'Love Rocket', priceCoins: 7500, animationType: 'universe', soundType: 'fanfare', sortOrder: 12 },
  { id: 'gift_yacht', name: 'Luxury Yacht', priceCoins: 10000, animationType: 'car', soundType: 'royal', sortOrder: 13 },
  { id: 'gift_castle', name: 'Luxury Castle', priceCoins: 15000, animationType: 'castle', soundType: 'royal', sortOrder: 14 },
  { id: 'gift_dragon', name: 'Magic Dragon', priceCoins: 20000, animationType: 'universe', soundType: 'royal', sortOrder: 15 },
  { id: 'gift_universe', name: 'Universe', priceCoins: 25000, animationType: 'universe', soundType: 'royal', sortOrder: 16 },
  { id: 'gift_jet', name: 'Private Jet', priceCoins: 35000, animationType: 'car', soundType: 'rev', sortOrder: 17 },
  { id: 'gift_palace', name: 'Royal Palace', priceCoins: 45000, animationType: 'castle', soundType: 'royal', sortOrder: 18 },
  { id: 'gift_galaxy_crown', name: 'King Galaxy', priceCoins: 50000, animationType: 'crown', soundType: 'royal', sortOrder: 19 },
  { id: 'gift_1lakh_rose', name: 'Imperial Rose', priceCoins: 100000, animationType: 'rose', soundType: 'royal', sortOrder: 20 },
  { id: 'gift_2lakh_car', name: 'Gold Rolls', priceCoins: 200000, animationType: 'car', soundType: 'rev', sortOrder: 21 },
  { id: 'gift_3lakh_diamond', name: 'Royal Diamond', priceCoins: 300000, animationType: 'diamond', soundType: 'royal', sortOrder: 22 },
  { id: 'gift_5lakh_castle', name: 'Sky Palace', priceCoins: 500000, animationType: 'castle', soundType: 'royal', sortOrder: 23 },
  { id: 'gift_75lakh_jet', name: 'Starlight Jet', priceCoins: 750000, animationType: 'universe', soundType: 'royal', sortOrder: 24 },
  { id: 'gift_1m_emperor', name: 'HUMSAFAR Emperor', priceCoins: 1000000, animationType: 'crown', soundType: 'royal', sortOrder: 25 },
];

export const CUSTOM_VIDEO_GIFT_CREATE_COST = 10_000_000;
export const CUSTOM_VIDEO_GIFT_MIN_PRICE = 1_000_000;
export const CUSTOM_VIDEO_GIFT_TTL_DAYS = 60;
export const CUSTOM_4DIGIT_ID_COST = 1_000_000;

export const EDITORIAL_IMAGES = {
  hero: '/src/assets/images/hero_humsafar_banner_1798310110693.jpg',
  roomBackdrop: '/src/assets/images/room_backdrop_royal_1798310112703.jpg',
  portraits: [
    '/src/assets/images/host_portrait_ayesha_1798310111178.jpg',
    '/src/assets/images/host_portrait_zain_1798310112015.jpg',
    '/src/assets/images/host_portrait_elena_1798310113765.jpg',
    '/src/assets/images/host_portrait_tariq_1798310114114.jpg',
  ],
};

export const ADMIN_EMAILS = [
  'officialmeharg@gmail.com',
  'bilal.butt0002@gmail.com',
];
export const ADMIN_EMAIL = ADMIN_EMAILS[0];
