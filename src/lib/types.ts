import type { Timestamp } from 'firebase/firestore';

export type LanguageCode = 'en' | 'ur' | 'ur-Latn';
export type CurrencyCode = 'USD' | 'PKR' | 'AED' | 'GBP' | 'EUR' | 'INR';
export type GenderOption = 'female' | 'male' | 'other' | 'prefer_not_to_say';
export type GiftAnimationType =
  | 'rose'
  | 'heart'
  | 'teddy'
  | 'crown'
  | 'diamond'
  | 'car'
  | 'lovebox'
  | 'universe'
  | 'castle';
export type GiftSoundType = 'chime' | 'sparkle' | 'fanfare' | 'rev' | 'royal';
export type RoomTheme = 'royal' | 'velvet' | 'twilight' | 'rose';
export type RoomMode = 'party' | 'live';
export type AppTab =
  | 'home'
  | 'discover'
  | 'live'
  | 'messages'
  | 'wallet'
  | 'host'
  | 'store'
  | 'svip'
  | 'invite'
  | 'sellers'
  | 'ranking'
  | 'notice'
  | 'cp'
  | 'notifications'
  | 'profile'
  | 'admin';

export interface UserDoc {
  uid: string;
  uniqueId: string;
  email: string;
  dateOfBirth?: string;
  ageVerified: boolean;
  isBanned: boolean;
  privacyShowOnline?: boolean;
  privacyAllowCalls?: boolean;
  privacyDiscoverable?: boolean;
  language: LanguageCode;
  currency: CurrencyCode;
  profileCompleted: boolean;
  lastCheckInDate?: string;
  checkInStreak?: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ProfileDoc {
  uid: string;
  uniqueId: string;
  fullName: string;
  username: string;
  photoURL?: string;
  gender: GenderOption;
  country: string;
  city: string;
  bio: string;
  interests: string[];
  language: LanguageCode;
  isHost: boolean;
  isVerified: boolean;
  isOnline: boolean;
  showInDiscovery: boolean;
  followersCount: number;
  followingCount: number;
  likesCount: number;
  giftsReceivedCount: number;
  callRatePerMin: number;
  equippedFrame?: string;
  equippedEntry?: string;
  svipLevel?: number;
  level?: number;
  xpCoins?: number;
  isCoinSeller?: boolean;
  sellerLabel?: string;
  sellerWhatsapp?: string;
  sellerCountry?: string;
  sellerOrdersCount?: number;
  sellerBalanceDisplay?: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface HostDoc {
  uid: string;
  displayName: string;
  ratePerMin: number;
  totalGiftCoins: number;
  totalCallCoins: number;
  kycStatus: 'none' | 'pending' | 'verified' | 'rejected';
  isApproved: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface WalletDoc {
  uid: string;
  coinBalance: number;
  hostEarningsCoins: number;
  totalSpentCoins: number;
  totalRechargedCoins: number;
  totalWithdrawnCoins: number;
  lastLedgerTxnId?: string;
  updatedAt: Timestamp;
}

export interface RoomDoc {
  id: string;
  hostId: string;
  hostName: string;
  hostPhoto?: string;
  title: string;
  description?: string;
  category?: string;
  roomType: 'public' | 'private';
  roomMode?: RoomMode;
  hasPassword: boolean;
  theme: RoomTheme;
  status: 'live' | 'ended';
  viewerCount: number;
  popularityScore: number;
  totalGiftCoins: number;
  maxSeats: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface InventoryItemDoc {
  id: string;
  userId: string;
  itemId: string;
  itemType: 'frame' | 'entry' | 'svip';
  name: string;
  priceCoins: number;
  purchasedAt: Timestamp;
}

export interface RoomMessageDoc {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  kind: 'chat' | 'gift' | 'system' | 'emoji';
  createdAt: Timestamp;
}

export interface CallDoc {
  id: string;
  callerId: string;
  callerName: string;
  calleeId: string;
  calleeName: string;
  callType: 'video' | 'audio';
  status: 'ringing' | 'active' | 'rejected' | 'ended' | 'missed';
  ratePerMin: number;
  durationSeconds: number;
  totalCoins: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ConversationDoc {
  id: string;
  participantA: string;
  participantB: string;
  lastMessageText: string;
  lastSenderId: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface MessageDoc {
  id: string;
  conversationId: string;
  senderId: string;
  receiverId: string;
  msgType: 'text' | 'image' | 'voice';
  content: string;
  mediaUrl?: string;
  readByReceiver: boolean;
  createdAt: Timestamp;
}

export interface CoinPackageDoc {
  id: string;
  title: string;
  coins: number;
  bonusCoins: number;
  priceUsd: number;
  isActive: boolean;
  sortOrder: number;
  updatedAt: Timestamp;
}

export interface GiftDoc {
  id: string;
  name: string;
  priceCoins: number;
  animationType: GiftAnimationType;
  soundType: GiftSoundType;
  isActive: boolean;
  sortOrder: number;
  videoUrl?: string;
  isCustom?: boolean;
  createdBy?: string;
  creatorName?: string;
  expiresAtMs?: number;
  durationSec?: number;
  updatedAt: Timestamp;
}

export interface EventBannerDoc {
  id: string;
  title: string;
  subtitle: string;
  cta: string;
  targetTab: AppTab;
  imageUrl?: string;
  gradient: string;
  sortOrder: number;
  isActive: boolean;
  updatedAt: Timestamp;
}

export interface GameBetDoc {
  id: string;
  userId: string;
  game: 'teen_patti' | 'rocket_crash' | 'fruit_party';
  betCoins: number;
  payoutCoins: number;
  multiplier: number;
  summary: string;
  createdAt: Timestamp;
}

export interface GiftTransactionDoc {
  id: string;
  senderId: string;
  senderName: string;
  receiverId: string;
  receiverName: string;
  giftId: string;
  giftName: string;
  animationType: string;
  coinsSpent: number;
  hostCommissionPct: number;
  hostEarningCoins: number;
  platformFeeCoins: number;
  roomId?: string;
  videoUrl?: string;
  createdAt: Timestamp;
}

export interface RechargeTransactionDoc {
  id: string;
  userId: string;
  packageId: string;
  coins: number;
  bonusCoins: number;
  amountUsd: number;
  currency: CurrencyCode;
  provider: 'jazzcash' | 'easypaisa' | 'stripe' | 'manual_bank';
  externalTxnId?: string;
  idempotencyKey: string;
  status: 'pending' | 'verified' | 'failed' | 'rejected';
  verifiedBy?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface EarningTransactionDoc {
  id: string;
  hostId: string;
  source: 'gift' | 'video_call';
  referenceId: string;
  grossCoins: number;
  commissionPct: number;
  netCoins: number;
  createdAt: Timestamp;
}

export interface WithdrawalRequestDoc {
  id: string;
  hostId: string;
  hostName: string;
  method: 'jazzcash' | 'easypaisa' | 'bank';
  accountTitle: string;
  accountNumber: string;
  bankName?: string;
  amountCoins: number;
  feeCoins: number;
  netUsd: number;
  status: 'pending' | 'approved' | 'rejected' | 'paid';
  payoutRef?: string;
  adminNote?: string;
  reviewedBy?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface MatchDoc {
  id: string;
  actorId: string;
  targetId: string;
  action: 'like' | 'dislike' | 'friend_request';
  status: 'active' | 'accepted' | 'rejected';
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface NotificationDoc {
  id: string;
  userId: string;
  type: 'message' | 'call' | 'follow' | 'match' | 'gift' | 'recharge' | 'withdrawal' | 'room_invite' | 'system' | 'official';
  title: string;
  body: string;
  refId?: string;
  isRead: boolean;
  createdAt: Timestamp;
}

export interface ReportDoc {
  id: string;
  reporterId: string;
  targetUserId?: string;
  targetRoomId?: string;
  reason: string;
  details: string;
  status: 'open' | 'reviewed' | 'resolved' | 'dismissed';
  resolvedBy?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface VerificationRequestDoc {
  id: string;
  userId: string;
  fullName: string;
  country: string;
  documentType: 'cnic' | 'passport' | 'drivers_license';
  note?: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewedBy?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface AppSettingsDoc {
  hostCommissionPct: number;
  platformCommissionPct: number;
  coinToUsdRate: number;
  minWithdrawalCoins: number;
  maxWithdrawalCoins: number;
  withdrawalFeePct: number;
  defaultCallRatePerMin: number;
  pkrPerUsd: number;
  aedPerUsd: number;
  gbpPerUsd: number;
  eurPerUsd: number;
  inrPerUsd: number;
  maintenanceMode: boolean;
  updatedAt?: Timestamp;
}

export const DEFAULT_APP_SETTINGS: AppSettingsDoc = {
  hostCommissionPct: 60,
  platformCommissionPct: 40,
  coinToUsdRate: 1 / 3000000,
  minWithdrawalCoins: 3000000,
  maxWithdrawalCoins: 500000000,
  withdrawalFeePct: 3,
  defaultCallRatePerMin: 120,
  pkrPerUsd: 278,
  aedPerUsd: 3.67,
  gbpPerUsd: 0.79,
  eurPerUsd: 0.92,
  inrPerUsd: 84,
  maintenanceMode: false,
};

export interface IntegrationStatus {
  payments: {
    jazzcash: { configured: boolean; requiredEnv: string[] };
    easypaisa: { configured: boolean; requiredEnv: string[] };
    stripe: { configured: boolean; requiredEnv: string[] };
  };
  rtc: {
    builtinWebRtc: boolean;
    agora: { configured: boolean; requiredEnv: string[] };
    livekit: { configured: boolean; requiredEnv: string[] };
  };
}

export interface AgencyDoc {
  id: string;
  name: string;
  ownerId: string;
  ownerName: string;
  ownerUniqueId: string;
  description?: string;
  country: string;
  logoUrl?: string;
  status: 'active' | 'pending' | 'suspended';
  approvedHostCount: number;
  commissionRatePct: number;
  dailyTargetMinutes: number;
  weeklyTargetCoins: number;
  weeklyLiveMinutes: number;
  weeklyGiftCoins: number;
  weekStartedAtMs: number;
  weekEndsAtMs: number;
  totalCoinsEarnedAllTime: number;
  totalCommissionPaidCoins: number;
  hostCountPlan?: number;
  cnicPhotoUrl?: string;
  ownerPhotoUrl?: string;
  cnicMasked?: string;
  cnicLast4?: string;
  experienceText?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface AgencyMemberDoc {
  id: string;
  agencyId: string;
  agencyName: string;
  uid: string;
  uniqueId: string;
  fullName: string;
  photoURL?: string;
  age: number;
  status: 'approved' | 'removed';
  cnicMasked: string;
  cnicLast4: string;
  cnicStatus: 'pending' | 'verified' | 'rejected';
  todayLiveMinutes: number;
  todayDateKey: string;
  weeklyLiveMinutes: number;
  weeklyGiftCoins: number;
  totalEarnedCoinsAllTime: number;
  weekStartedAtMs: number;
  isOnline: boolean;
  lastActiveAtMs?: number;
  joinedAt: Timestamp;
  updatedAt: Timestamp;
}

export interface AgencyApplicationDoc {
  id: string;
  agencyId: string;
  agencyName: string;
  applicantUid: string;
  applicantUniqueId: string;
  applicantName: string;
  applicantPhoto?: string;
  age: number;
  cnicMasked: string;
  cnicLast4: string;
  cnicStatus: 'pending' | 'verified' | 'rejected';
  cnicDocUrl?: string;
  note?: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewedBy?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface AgencyCommissionReportDoc {
  id: string;
  agencyId: string;
  agencyName: string;
  ownerId: string;
  periodLabel: string;
  approvedHostsCount: number;
  commissionRatePct: number;
  hostGiftCoinsBasis: number;
  commissionCoins: number;
  status: 'pending' | 'paid';
  paidBy?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

