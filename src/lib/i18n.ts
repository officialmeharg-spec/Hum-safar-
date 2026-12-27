import type { AppSettingsDoc, CurrencyCode, LanguageCode } from './types';

export interface TranslationStrings {
  tagline: string;
  navHome: string;
  navDiscover: string;
  navLive: string;
  navMessages: string;
  navWallet: string;
  navHost: string;
  navAdmin: string;
  navProfile: string;
  signInGoogle: string;
  signInEmail: string;
  createAccount: string;
  forgotPassword: string;
  signOut: string;
  recommended: string;
  onlineNow: string;
  newMembers: string;
  popularHosts: string;
  liveNow: string;
  searchPlaceholder: string;
  allCountries: string;
  videoCall: string;
  audioCall: string;
  sendGift: string;
  rechargeCoins: string;
  goLive: string;
  completeProfile: string;
  ageRestrictionNotice: string;
  messages: string;
  notifications: string;
  follow: string;
  following: string;
  like: string;
  liked: string;
  hostEarnings: string;
  withdraw: string;
  report: string;
  block: string;
  deleteAccount: string;
}

const en: TranslationStrings = {
  tagline: 'Find Love · Make Friends · Connect Worldwide',
  navHome: 'Home',
  navDiscover: 'Discover',
  navLive: 'Live',
  navMessages: 'Messages',
  navWallet: 'Wallet',
  navHost: 'Earnings',
  navAdmin: 'Admin',
  navProfile: 'Profile',
  signInGoogle: 'Continue with Google',
  signInEmail: 'Sign in with Email',
  createAccount: 'Create Account',
  forgotPassword: 'Forgot Password',
  signOut: 'Sign Out',
  recommended: 'Recommended Members',
  onlineNow: 'Online Now',
  newMembers: 'New Members',
  popularHosts: 'Popular Hosts',
  liveNow: 'Live Now',
  searchPlaceholder: 'Search by name, city, or interest...',
  allCountries: 'All Countries',
  videoCall: 'Video Call',
  audioCall: 'Audio Call',
  sendGift: 'Send Gift',
  rechargeCoins: 'Recharge Coins',
  goLive: 'Go Live',
  completeProfile: 'Complete Your Profile',
  ageRestrictionNotice: 'You must be 18 years or older to access dating, video calling, and host earnings.',
  messages: 'Messages',
  notifications: 'Notifications',
  follow: 'Follow',
  following: 'Following',
  like: 'Like',
  liked: 'Liked',
  hostEarnings: 'Host Earnings',
  withdraw: 'Request Withdrawal',
  report: 'Report',
  block: 'Block',
  deleteAccount: 'Delete Account',
};

const ur: TranslationStrings = {
  tagline: 'محبت تلاش کریں · دوست بنائیں · دنیا بھر سے جڑیں',
  navHome: 'ہوم',
  navDiscover: 'تلاش',
  navLive: 'لائیو',
  navMessages: 'پیغامات',
  navWallet: 'والیٹ',
  navHost: 'کمائی',
  navAdmin: 'ایڈمن',
  navProfile: 'پروفائل',
  signInGoogle: 'گوگل کے ساتھ جاری رکھیں',
  signInEmail: 'ای میل سے لاگ ان کریں',
  createAccount: 'اکاؤنٹ بنائیں',
  forgotPassword: 'پاس ورڈ بھول گئے',
  signOut: 'لاگ آؤٹ',
  recommended: 'تجویز کردہ ممبران',
  onlineNow: 'آن لائن ممبران',
  newMembers: 'نئے ممبران',
  popularHosts: 'مقبول ہوسٹس',
  liveNow: 'ابھی لائیو',
  searchPlaceholder: 'نام، شہر یا دلچسپی سے تلاش کریں...',
  allCountries: 'تمام ممالک',
  videoCall: 'ویڈیو کال',
  audioCall: 'آڈیو کال',
  sendGift: 'تحفہ بھیجیں',
  rechargeCoins: 'کوائنز ری چارج کریں',
  goLive: 'لائیو آئیں',
  completeProfile: 'اپنا پروفائل مکمل کریں',
  ageRestrictionNotice: 'ڈیٹنگ، ویڈیو کالنگ اور کمائی کی سہولیات صرف 18 سال یا اس سے زیادہ عمر کے افراد کے لیے ہیں۔',
  messages: 'پیغامات',
  notifications: 'اطلاعات',
  follow: 'فالو کریں',
  following: 'فالو کر رہے ہیں',
  like: 'پسند',
  liked: 'پسند کیا',
  hostEarnings: 'ہوسٹ کمائی',
  withdraw: 'رقم نکلوائیں',
  report: 'رپورٹ کریں',
  block: 'بلاک کریں',
  deleteAccount: 'اکاؤنٹ حذف کریں',
};

const urLatn: TranslationStrings = {
  tagline: 'Mohabbat Talash Karein · Dost Banayein · Duniya Bhar Se Jurein',
  navHome: 'Home',
  navDiscover: 'Talash',
  navLive: 'Live',
  navMessages: 'Paighamat',
  navWallet: 'Wallet',
  navHost: 'Kamai',
  navAdmin: 'Admin',
  navProfile: 'Profile',
  signInGoogle: 'Google Ke Sath Jari Rakhein',
  signInEmail: 'Email Se Login Karein',
  createAccount: 'Account Banayein',
  forgotPassword: 'Password Bhool Gaye',
  signOut: 'Log Out',
  recommended: 'Tajweez Karda Members',
  onlineNow: 'Abhi Online',
  newMembers: 'Naye Members',
  popularHosts: 'Mashhoor Hosts',
  liveNow: 'Abhi Live',
  searchPlaceholder: 'Naam, shehar ya shauq se talash karein...',
  allCountries: 'Tamam Mumalik',
  videoCall: 'Video Call',
  audioCall: 'Audio Call',
  sendGift: 'Tohfa Bhejein',
  rechargeCoins: 'Coins Recharge Karein',
  goLive: 'Live Ayein',
  completeProfile: 'Apna Profile Mukammal Karein',
  ageRestrictionNotice: 'Dating, video calling aur kamai sirf 18 saal ya us se baray afraad ke liye hai.',
  messages: 'Paighamat',
  notifications: 'Ittilaat',
  follow: 'Follow Karein',
  following: 'Following',
  like: 'Pasand',
  liked: 'Pasand Kiya',
  hostEarnings: 'Host Kamai',
  withdraw: 'Raqam Nikalwayein',
  report: 'Report Karein',
  block: 'Block Karein',
  deleteAccount: 'Account Delete Karein',
};

export const TRANSLATIONS: Record<LanguageCode, TranslationStrings> = {
  en,
  ur,
  'ur-Latn': urLatn,
};

export function getRateForCurrency(currency: CurrencyCode, settings: AppSettingsDoc): number {
  switch (currency) {
    case 'PKR':
      return settings.pkrPerUsd;
    case 'AED':
      return settings.aedPerUsd;
    case 'GBP':
      return settings.gbpPerUsd;
    case 'EUR':
      return settings.eurPerUsd;
    case 'INR':
      return settings.inrPerUsd;
    default:
      return 1;
  }
}

export function formatMoney(
  amountUsd: number,
  currency: CurrencyCode,
  settings: AppSettingsDoc
): string {
  const rate = getRateForCurrency(currency, settings);
  const converted = amountUsd * rate;
  const symbols: Record<CurrencyCode, string> = {
    USD: '$',
    PKR: 'PKR ',
    AED: 'AED ',
    GBP: '£',
    EUR: '€',
    INR: '₹',
  };
  const formatted =
    currency === 'PKR' || currency === 'INR'
      ? Math.round(converted).toLocaleString('en-US')
      : converted.toFixed(2);
  return `${symbols[currency]}${formatted}`;
}

export const COUNTRIES = [
  'Pakistan',
  'United Arab Emirates',
  'Saudi Arabia',
  'United Kingdom',
  'United States',
  'Canada',
  'Germany',
  'Turkey',
  'India',
  'Malaysia',
  'Australia',
  'Qatar',
];

export const INTEREST_OPTIONS = [
  'Music',
  'Travel',
  'Photography',
  'Cooking',
  'Poetry',
  'Fitness',
  'Movies',
  'Technology',
  'Art',
  'Sports',
  'Reading',
  'Coffee',
  'Fashion',
  'Gaming',
];
