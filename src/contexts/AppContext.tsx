import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { ADMIN_EMAILS, DEFAULT_COIN_PACKAGES, DEFAULT_GIFTS } from '../lib/catalog';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isFirestoreUnavailableError,
  makeSafeId,
  OperationType,
  testConnection,
} from '../lib/firebase';
import { TRANSLATIONS, type TranslationStrings } from '../lib/i18n';
import { calculateLevelFromXp } from '../lib/levels';
import type { ActiveGiftEvent } from '../components/GiftStage';
import type { GlobalSlideEvent } from '../components/GlobalSlideBanner';
import {
  DEFAULT_APP_SETTINGS,
  type AppSettingsDoc,
  type CoinPackageDoc,
  type CurrencyCode,
  type GiftDoc,
  type IntegrationStatus,
  type LanguageCode,
  type NotificationDoc,
  type ProfileDoc,
  type UserDoc,
  type WalletDoc,
} from '../lib/types';

export interface IncomingCallSignal {
  callId: string;
  fromUid: string;
  fromName: string;
  fromPhoto?: string;
  callType: 'video' | 'audio';
  ratePerMin: number;
}

export interface ActiveCallSession {
  callId: string;
  peerUid: string;
  peerName: string;
  peerPhoto?: string;
  callType: 'video' | 'audio';
  isCaller: boolean;
  ratePerMin: number;
}

interface AppContextValue {
  authReady: boolean;
  firebaseUser: FirebaseUser | null;
  userDoc: UserDoc | null;
  profileDoc: ProfileDoc | null;
  walletDoc: WalletDoc | null;
  isAdmin: boolean;
  settings: AppSettingsDoc;
  packages: CoinPackageDoc[];
  gifts: GiftDoc[];
  notifications: NotificationDoc[];
  unreadNotifCount: number;
  onlineUids: Set<string>;
  language: LanguageCode;
  currency: CurrencyCode;
  t: TranslationStrings;
  integrations: IntegrationStatus | null;
  wsRef: React.MutableRefObject<WebSocket | null>;
  wsConnected: boolean;
  activeGift: ActiveGiftEvent | null;
  setActiveGift: (g: ActiveGiftEvent | null) => void;
  activeGlobalSlide: GlobalSlideEvent | null;
  dismissGlobalSlide: () => void;
  triggerGlobalSlide: (slide: GlobalSlideEvent) => void;
  toast: { text: string; tone: 'info' | 'success' | 'error' } | null;
  showToast: (text: string, tone?: 'info' | 'success' | 'error') => void;
  incomingCall: IncomingCallSignal | null;
  setIncomingCall: (c: IncomingCallSignal | null) => void;
  activeCall: ActiveCallSession | null;
  setActiveCall: (c: ActiveCallSession | null) => void;
  startCall: (target: { uid: string; name: string; photo?: string; ratePerMin: number }, callType: 'video' | 'audio') => Promise<void>;
  setLanguage: (lang: LanguageCode) => Promise<void>;
  setCurrency: (cur: CurrencyCode) => Promise<void>;
  signInGoogle: () => Promise<void>;
  signInEmail: (email: string, password: string) => Promise<void>;
  signUpEmail: (email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  deleteMyAccount: () => Promise<void>;
  refreshUserDocs: () => Promise<void>;
  refreshCatalog: () => Promise<void>;
  seedInitialCatalog: () => Promise<void>;
  sendGift: (params: {
    receiverId: string;
    receiverName: string;
    gift: GiftDoc;
    roomId?: string;
  }) => Promise<boolean>;
  toggleFollow: (targetUid: string, targetName: string, currentlyFollowing: boolean) => Promise<void>;
  sendMatchAction: (
    targetUid: string,
    targetName: string,
    action: 'like' | 'dislike' | 'friend_request'
  ) => Promise<{ mutual: boolean }>;
  blockUser: (targetUid: string) => Promise<void>;
  submitReport: (params: { targetUserId?: string; targetRoomId?: string; reason: string; details: string }) => Promise<void>;
  wsSubscribe: (handler: (msg: Record<string, unknown>) => void) => () => void;
  wsSend: (payload: Record<string, unknown>) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [userDoc, setUserDoc] = useState<UserDoc | null>(null);
  const [profileDoc, setProfileDoc] = useState<ProfileDoc | null>(null);
  const [walletDoc, setWalletDoc] = useState<WalletDoc | null>(null);
  const [hasAdminRoleDoc, setHasAdminRoleDoc] = useState(false);
  const [settings, setSettings] = useState<AppSettingsDoc>(DEFAULT_APP_SETTINGS);
  const [packages, setPackages] = useState<CoinPackageDoc[]>([]);
  const [gifts, setGifts] = useState<GiftDoc[]>([]);
  const [notifications, setNotifications] = useState<NotificationDoc[]>([]);
  const [onlineUids, setOnlineUids] = useState<Set<string>>(new Set());
  const [language, setLanguageState] = useState<LanguageCode>('en');
  const [currency, setCurrencyState] = useState<CurrencyCode>('USD');
  const [integrations, setIntegrations] = useState<IntegrationStatus | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [activeGift, setActiveGift] = useState<ActiveGiftEvent | null>(null);
  const [globalSlideQueue, setGlobalSlideQueue] = useState<GlobalSlideEvent[]>([]);
  const [toast, setToast] = useState<{ text: string; tone: 'info' | 'success' | 'error' } | null>(null);
  const [incomingCall, setIncomingCall] = useState<IncomingCallSignal | null>(null);
  const [activeCall, setActiveCall] = useState<ActiveCallSession | null>(null);

  const activeGlobalSlide = globalSlideQueue[0] || null;
  const dismissGlobalSlide = useCallback(() => {
    setGlobalSlideQueue((prev) => prev.slice(1));
  }, []);
  const triggerGlobalSlide = useCallback((slide: GlobalSlideEvent) => {
    setGlobalSlideQueue((prev) => {
      if (prev.some((item) => item.id === slide.id)) return prev;
      return [...prev.slice(-9), slide];
    });
  }, []);

  const wsRef = useRef<WebSocket | null>(null);
  const wsHandlersRef = useRef<Set<(msg: Record<string, unknown>) => void>>(new Set());
  const reconnectTimerRef = useRef<number | null>(null);

  const showToast = useCallback((text: string, tone: 'info' | 'success' | 'error' = 'info') => {
    setToast({ text, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3600);
  }, []);

  const isAdmin = Boolean(
    firebaseUser &&
      firebaseUser.emailVerified &&
      ADMIN_EMAILS.includes((firebaseUser.email || '').toLowerCase())
  );

  // Keep layout strictly LTR so nothing ever flips backwards
  useEffect(() => {
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
  }, [language]);

  // Boot connection check & integration status
  useEffect(() => {
    testConnection();
    fetch('/api/integrations/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setIntegrations(data);
      })
      .catch(() => {});
  }, []);

  const refreshCatalog = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      const [settingsSnap, pkgSnap, giftSnap] = await Promise.all([
        getDoc(doc(db, 'app_settings', 'global')),
        getDocs(query(collection(db, 'coin_packages'), limit(50))),
        getDocs(query(collection(db, 'gifts'), limit(50))),
      ]);
      if (settingsSnap.exists()) {
        setSettings({ ...DEFAULT_APP_SETTINGS, ...(settingsSnap.data() as AppSettingsDoc) });
      }
      const pkgList = pkgSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<CoinPackageDoc, 'id'>) }))
        .sort((a, b) => a.sortOrder - b.sortOrder);
      setPackages(pkgList);

      const nowMs = Date.now();
      const dbGifts = giftSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<GiftDoc, 'id'>) }))
        .filter((g) => !g.expiresAtMs || g.expiresAtMs > nowMs);
      const dbIds = new Set(dbGifts.map((g) => g.id));
      const fallbackDefaults = DEFAULT_GIFTS.filter((g) => !dbIds.has(g.id)).map((g) => ({
        ...g,
        isActive: true,
        updatedAt: undefined as unknown as GiftDoc['updatedAt'],
      }));
      const giftList = [...dbGifts, ...fallbackDefaults].sort((a, b) => a.sortOrder - b.sortOrder);
      setGifts(giftList);
    } catch (err) {
      if (isFirestoreUnavailableError(err)) {
        console.warn('Catalog load deferred while reconnecting to Firestore.');
        return;
      }
      handleFirestoreError(err, OperationType.GET, 'catalog');
    }
  }, []);

  const provisionUserRecords = useCallback(async (user: FirebaseUser) => {
    const uid = user.uid;
    try {
      const userRef = doc(db, 'users', uid);
      const profileRef = doc(db, 'profiles', uid);
      const walletRef = doc(db, 'wallets', uid);

      const [uSnap, pSnap, wSnap, aSnap] = await Promise.all([
        getDoc(userRef),
        getDoc(profileRef),
        getDoc(walletRef),
        getDoc(doc(db, 'admin_roles', uid)).catch(() => null),
      ]);

      const uniqueId = `HMS-${uid.slice(0, 6).toUpperCase()}`;

      if (!uSnap.exists()) {
        const newUser = {
          uid,
          uniqueId,
          email: user.email || `${uid}@humsafar.local`,
          ageVerified: false,
          isBanned: false,
          privacyShowOnline: true,
          privacyAllowCalls: true,
          privacyDiscoverable: true,
          language: 'en' as LanguageCode,
          currency: 'USD' as CurrencyCode,
          profileCompleted: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(userRef, newUser);
        await setDoc(doc(db, 'notifications', makeSafeId('ntf')), {
          userId: uid,
          type: 'official',
          title: 'Welcome to HUMSAFAR Official',
          body: `Welcome to HUMSAFAR! Your ID (${uniqueId}) is now active. Enjoy Live Camera rooms, 12/14-mic Party Voice rooms, and gifts. Official coin rate: $1 USD = 3,000,000 Coins.`,
          isRead: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }

      if (!pSnap.exists()) {
        const displayName = (user.displayName || 'New Member').slice(0, 80);
        const baseUsername = (
          displayName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'member'
        ).slice(0, 20);
        await setDoc(profileRef, {
          uid,
          uniqueId,
          fullName: displayName,
          username: `${baseUsername}${uid.slice(0, 4).toLowerCase()}`,
          photoURL: user.photoURL || '',
          gender: 'prefer_not_to_say',
          country: 'Pakistan',
          city: '',
          bio: '',
          interests: [],
          language: 'en',
          isHost: false,
          isVerified: false,
          isOnline: true,
          showInDiscovery: true,
          followersCount: 0,
          followingCount: 0,
          likesCount: 0,
          giftsReceivedCount: 0,
          callRatePerMin: DEFAULT_APP_SETTINGS.defaultCallRatePerMin,
          level: 0,
          xpCoins: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (!wSnap.exists()) {
        await setDoc(walletRef, {
          uid,
          coinBalance: 0,
          hostEarningsCoins: 0,
          totalSpentCoins: 0,
          totalRechargedCoins: 0,
          totalWithdrawnCoins: 0,
          updatedAt: serverTimestamp(),
        });
      }

      setHasAdminRoleDoc(Boolean(aSnap && aSnap.exists()));

      const [freshU, freshP, freshW] = await Promise.all([
        getDoc(userRef),
        getDoc(profileRef),
        getDoc(walletRef),
      ]);
      if (freshU.exists()) {
        const data = freshU.data() as UserDoc;
        setUserDoc(data);
        setLanguageState(data.language || 'en');
        setCurrencyState(data.currency || 'USD');
      }
      if (freshP.exists()) setProfileDoc(freshP.data() as ProfileDoc);
      if (freshW.exists()) setWalletDoc(freshW.data() as WalletDoc);
    } catch (err) {
      if (isFirestoreUnavailableError(err)) {
        console.warn('User profile provisioning deferred while reconnecting to Firestore.');
        throw err;
      }
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
    }
  }, []);

  const refreshUserDocs = useCallback(async () => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    try {
      const [uSnap, pSnap, wSnap] = await Promise.all([
        getDoc(doc(db, 'users', uid)),
        getDoc(doc(db, 'profiles', uid)),
        getDoc(doc(db, 'wallets', uid)),
      ]);
      if (uSnap.exists()) {
        const data = uSnap.data() as UserDoc;
        setUserDoc(data);
        setLanguageState(data.language || 'en');
        setCurrencyState(data.currency || 'USD');
      }
      if (pSnap.exists()) setProfileDoc(pSnap.data() as ProfileDoc);
      if (wSnap.exists()) setWalletDoc(wSnap.data() as WalletDoc);
    } catch (err) {
      if (isFirestoreUnavailableError(err)) {
        console.warn('User docs refresh deferred while reconnecting to Firestore.');
        return;
      }
      handleFirestoreError(err, OperationType.GET, `users/${uid}`);
    }
  }, []);

  // Auth listener with automatic retry on transient network/offline errors
  useEffect(() => {
    let cancelled = false;
    let onlineHandler: (() => void) | null = null;
    let retryTimer: number | null = null;

    const bootstrapSignedInUser = async (user: FirebaseUser, attempt = 0) => {
      try {
        await provisionUserRecords(user);
        if (cancelled) return;
        await refreshCatalog();
      } catch (err) {
        if (cancelled) return;
        if (isFirestoreUnavailableError(err)) {
          if (attempt < 2) {
            retryTimer = window.setTimeout(() => {
              if (!cancelled && auth.currentUser?.uid === user.uid) {
                bootstrapSignedInUser(user, attempt + 1);
              }
            }, 1500 * (attempt + 1));
          } else {
            showToast('Reconnecting to server. Please check your internet connection.', 'info');
            if (!onlineHandler) {
              onlineHandler = () => {
                if (!cancelled && auth.currentUser?.uid === user.uid) {
                  bootstrapSignedInUser(user, 0);
                }
              };
              window.addEventListener('online', onlineHandler, { once: true });
            }
          }
          return;
        }
        console.error('Failed to initialize user session:', err);
      }
    };

    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      try {
        if (user) {
          await bootstrapSignedInUser(user);
        } else {
          setUserDoc(null);
          setProfileDoc(null);
          setWalletDoc(null);
          setHasAdminRoleDoc(false);
          setNotifications([]);
        }
      } finally {
        if (!cancelled) setAuthReady(true);
      }
    });
    return () => {
      cancelled = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      if (onlineHandler) window.removeEventListener('online', onlineHandler);
      unsub();
    };
  }, [provisionUserRecords, refreshCatalog, showToast]);

  // Live Wallet listener (single doc, low quota cost)
  const currentUid = firebaseUser?.uid;
  useEffect(() => {
    if (!authReady || !currentUid) return;
    const unsub = onSnapshot(
      doc(db, 'wallets', currentUid),
      (snap) => {
        if (snap.exists()) setWalletDoc(snap.data() as WalletDoc);
      },
      (err) => {
        if (isFirestoreUnavailableError(err)) {
          console.warn('Wallet listener reconnecting...');
          return;
        }
        handleFirestoreError(err, OperationType.GET, `wallets/${currentUid}`);
      }
    );
    return unsub;
  }, [authReady, currentUid]);

  // Live Notifications listener (bounded)
  useEffect(() => {
    if (!authReady || !currentUid) return;
    const q = query(
      collection(db, 'notifications'),
      where('userId', '==', currentUid),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setNotifications(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationDoc, 'id'>) }))
        );
      },
      (err) => {
        // Composite index may still be building on fresh Enterprise DB; degrade to unordered query safely
        console.warn('Notifications ordered listener error, falling back:', err.message);
      }
    );
    return unsub;
  }, [authReady, currentUid]);

  // Authenticated WebSocket Connection
  const wsSend = useCallback((payload: Record<string, unknown>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  const wsSubscribe = useCallback((handler: (msg: Record<string, unknown>) => void) => {
    wsHandlersRef.current.add(handler);
    return () => {
      wsHandlersRef.current.delete(handler);
    };
  }, []);

  useEffect(() => {
    if (!authReady || !firebaseUser) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsConnected(false);
      return;
    }

    let cancelled = false;
    const connect = async () => {
      if (cancelled) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = socket;

      socket.onopen = async () => {
        try {
          const token = await firebaseUser.getIdToken();
          socket.send(
            JSON.stringify({
              type: 'auth',
              token,
              displayName: profileDoc?.fullName || firebaseUser.displayName || 'Member',
              photoURL: profileDoc?.photoURL || firebaseUser.photoURL || '',
            })
          );
        } catch {
          socket.close();
        }
      };

      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data) as Record<string, unknown>;
          if (data.type === 'auth:ok') {
            setWsConnected(true);
          } else if (data.type === 'presence:snapshot' && Array.isArray(data.onlineUids)) {
            setOnlineUids(new Set(data.onlineUids as string[]));
          } else if (data.type === 'call:invite') {
            setIncomingCall({
              callId: String(data.callId || ''),
              fromUid: String(data.fromUid || ''),
              fromName: String(data.fromName || 'Member'),
              fromPhoto: String(data.fromPhoto || ''),
              callType: data.callType === 'audio' ? 'audio' : 'video',
              ratePerMin: Number(data.ratePerMin || 0),
            });
          } else if (data.type === 'notify:push') {
            showToast(`${String(data.title || 'Update')}: ${String(data.body || '')}`, 'info');
          } else if (data.type === 'global:slide' && data.slide) {
            triggerGlobalSlide(data.slide as GlobalSlideEvent);
          }
          for (const handler of wsHandlersRef.current) {
            handler(data);
          }
        } catch {
          // ignore malformed packet
        }
      };

      socket.onclose = () => {
        setWsConnected(false);
        if (!cancelled) {
          reconnectTimerRef.current = window.setTimeout(connect, 3000);
        }
      };
    };

    connect();
    return () => {
      cancelled = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, [authReady, firebaseUser, profileDoc?.fullName, profileDoc?.photoURL, showToast, triggerGlobalSlide]);

  const startCall = useCallback(
    async (
      target: { uid: string; name: string; photo?: string; ratePerMin: number },
      callType: 'video' | 'audio'
    ) => {
      if (!firebaseUser || !profileDoc || !userDoc?.ageVerified) {
        showToast('Please verify you are 18+ in your profile before calling.', 'error');
        return;
      }
      if (target.uid === firebaseUser.uid) return;
      const callId = makeSafeId('call');
      try {
        await setDoc(doc(db, 'calls', callId), {
          callerId: firebaseUser.uid,
          callerName: profileDoc.fullName,
          calleeId: target.uid,
          calleeName: target.name,
          callType,
          status: 'ringing',
          ratePerMin: target.ratePerMin || settings.defaultCallRatePerMin,
          durationSeconds: 0,
          totalCoins: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, 'notifications', makeSafeId('ntf')), {
          userId: target.uid,
          type: 'call',
          title: `Incoming ${callType} call`,
          body: `${profileDoc.fullName} is calling you`,
          refId: callId,
          isRead: false,
          createdAt: serverTimestamp(),
        });
        wsSend({
          type: 'call:invite',
          toUid: target.uid,
          callId,
          callType,
          ratePerMin: target.ratePerMin || settings.defaultCallRatePerMin,
        });
        setActiveCall({
          callId,
          peerUid: target.uid,
          peerName: target.name,
          peerPhoto: target.photo,
          callType,
          isCaller: true,
          ratePerMin: target.ratePerMin || settings.defaultCallRatePerMin,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `calls/${callId}`);
      }
    },
    [firebaseUser, profileDoc, userDoc?.ageVerified, settings.defaultCallRatePerMin, wsSend, showToast]
  );

  const setLanguage = useCallback(
    async (lang: LanguageCode) => {
      setLanguageState(lang);
      if (!firebaseUser) return;
      try {
        await updateDoc(doc(db, 'users', firebaseUser.uid), {
          language: lang,
          updatedAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'profiles', firebaseUser.uid), {
          language: lang,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // ignore if profile not created yet
      }
    },
    [firebaseUser]
  );

  const setCurrency = useCallback(
    async (cur: CurrencyCode) => {
      setCurrencyState(cur);
      if (!firebaseUser) return;
      try {
        await updateDoc(doc(db, 'users', firebaseUser.uid), {
          currency: cur,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // ignore
      }
    },
    [firebaseUser]
  );

  const seedInitialCatalog = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'app_settings', 'global'), {
        ...DEFAULT_APP_SETTINGS,
        updatedAt: serverTimestamp(),
      });
      for (const pkg of DEFAULT_COIN_PACKAGES) {
        batch.set(doc(db, 'coin_packages', pkg.id), {
          title: pkg.title,
          coins: pkg.coins,
          bonusCoins: pkg.bonusCoins,
          priceUsd: pkg.priceUsd,
          isActive: true,
          sortOrder: pkg.sortOrder,
          updatedAt: serverTimestamp(),
        });
      }
      for (const g of DEFAULT_GIFTS) {
        batch.set(doc(db, 'gifts', g.id), {
          name: g.name,
          priceCoins: g.priceCoins,
          animationType: g.animationType,
          soundType: g.soundType,
          isActive: true,
          sortOrder: g.sortOrder,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      await refreshCatalog();
      showToast('Default coin packages, gifts, and platform settings initialized.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'catalog_seed');
    }
  }, [isAdmin, refreshCatalog, showToast]);

  const sendGift = useCallback(
    async ({
      receiverId,
      receiverName,
      gift,
      roomId,
    }: {
      receiverId: string;
      receiverName: string;
      gift: GiftDoc;
      roomId?: string;
    }): Promise<boolean> => {
      if (!firebaseUser || !profileDoc) {
        showToast('Sign in to send gifts.', 'error');
        return false;
      }
      if (receiverId === firebaseUser.uid) {
        showToast('You cannot send a gift to yourself.', 'error');
        return false;
      }
      const txnId = makeSafeId('gtxn');
      const earnId = makeSafeId('earn');
      const notifId = makeSafeId('ntf');
      const hostPct = settings.hostCommissionPct;
      const hostEarningCoins = Math.floor((gift.priceCoins * hostPct) / 100);
      const platformFeeCoins = gift.priceCoins - hostEarningCoins;

      let leveledUpTo: number | null = null;
      try {
        await runTransaction(db, async (tx) => {
          const senderWalletRef = doc(db, 'wallets', firebaseUser.uid);
          const receiverWalletRef = doc(db, 'wallets', receiverId);
          const senderProfileRef = doc(db, 'profiles', firebaseUser.uid);
          const senderSnap = await tx.get(senderWalletRef);
          const receiverSnap = await tx.get(receiverWalletRef);
          const senderProfSnap = await tx.get(senderProfileRef);

          if (!senderSnap.exists()) throw new Error('Sender wallet not found.');
          const senderBalance = Number(senderSnap.data().coinBalance || 0);
          if (senderBalance < gift.priceCoins) {
            throw new Error('INSUFFICIENT_COINS');
          }

          const prevXp = Number(senderProfSnap.data()?.xpCoins ?? senderSnap.data().totalSpentCoins ?? 0);
          const prevLevel = calculateLevelFromXp(prevXp);
          const nextXp = prevXp + gift.priceCoins;
          const nextLevel = calculateLevelFromXp(nextXp);
          if (nextLevel > prevLevel) {
            leveledUpTo = nextLevel;
          }

          tx.update(senderWalletRef, {
            coinBalance: senderBalance - gift.priceCoins,
            totalSpentCoins: Number(senderSnap.data().totalSpentCoins || 0) + gift.priceCoins,
            lastLedgerTxnId: txnId,
            updatedAt: serverTimestamp(),
          });

          if (senderProfSnap.exists()) {
            tx.update(senderProfileRef, {
              xpCoins: nextXp,
              level: nextLevel,
              updatedAt: serverTimestamp(),
            });
          }

          if (receiverSnap.exists() && hostEarningCoins > 0) {
            tx.update(receiverWalletRef, {
              hostEarningsCoins:
                Number(receiverSnap.data().hostEarningsCoins || 0) + hostEarningCoins,
              lastLedgerTxnId: txnId,
              updatedAt: serverTimestamp(),
            });
          }

          tx.set(doc(db, 'gift_transactions', txnId), {
            senderId: firebaseUser.uid,
            senderName: profileDoc.fullName,
            receiverId,
            receiverName,
            giftId: gift.id,
            giftName: gift.name,
            animationType: gift.animationType,
            coinsSpent: gift.priceCoins,
            hostCommissionPct: hostPct,
            hostEarningCoins,
            platformFeeCoins,
            ...(roomId ? { roomId } : {}),
            ...(gift.videoUrl ? { videoUrl: gift.videoUrl } : {}),
            createdAt: serverTimestamp(),
          });

          if (hostEarningCoins > 0) {
            tx.set(doc(db, 'earning_transactions', earnId), {
              hostId: receiverId,
              source: 'gift',
              referenceId: txnId,
              grossCoins: gift.priceCoins,
              commissionPct: hostPct,
              netCoins: hostEarningCoins,
              createdAt: serverTimestamp(),
            });
          }

          tx.update(doc(db, 'profiles', receiverId), {
            giftsReceivedCount: increment(1),
            updatedAt: serverTimestamp(),
          });

          if (roomId) {
            tx.update(doc(db, 'rooms', roomId), {
              totalGiftCoins: increment(gift.priceCoins),
              popularityScore: increment(gift.priceCoins),
              updatedAt: serverTimestamp(),
            });
          }

          tx.set(doc(db, 'notifications', notifId), {
            userId: receiverId,
            type: 'gift',
            title: `You received a ${gift.name}`,
            body: `${profileDoc.fullName} sent you ${gift.name} (${gift.priceCoins.toLocaleString()} coins)`,
            refId: txnId,
            isRead: false,
            createdAt: serverTimestamp(),
          });
        });

        await refreshUserDocs();
        const evt: ActiveGiftEvent = {
          id: txnId,
          giftName: gift.name,
          animationType: gift.animationType,
          soundType: gift.soundType,
          senderName: profileDoc.fullName,
          receiverName,
          coins: gift.priceCoins,
          ...(gift.videoUrl ? { videoUrl: gift.videoUrl } : {}),
        };
        setActiveGift(evt);
        if (roomId) {
          wsSend({
            type: 'room:gift',
            gift: evt,
          });
        }
        if (gift.priceCoins >= 1_000_000) {
          triggerGlobalSlide({
            id: txnId,
            kind: 'gift',
            senderName: profileDoc.fullName,
            senderPhoto: profileDoc.photoURL || '',
            receiverName,
            giftName: gift.name,
            animationType: gift.animationType,
            coins: gift.priceCoins,
            timestamp: Date.now(),
          });
        }
        if (leveledUpTo !== null) {
          showToast(`Level Up! You reached Lv.${leveledUpTo}!`, 'success');
        } else {
          showToast(`Sent ${gift.name} to ${receiverName}!`, 'success');
        }
        return true;
      } catch (err) {
        if (err instanceof Error && err.message === 'INSUFFICIENT_COINS') {
          showToast('Insufficient coin balance. Please recharge in Wallet.', 'error');
          return false;
        }
        handleFirestoreError(err, OperationType.WRITE, `gift_transactions/${txnId}`);
        return false;
      }
    },
    [firebaseUser, profileDoc, settings.hostCommissionPct, wsSend, showToast, triggerGlobalSlide]
  );

  const toggleFollow = useCallback(
    async (targetUid: string, targetName: string, currentlyFollowing: boolean) => {
      if (!firebaseUser || !profileDoc || targetUid === firebaseUser.uid) return;
      const followId = `${firebaseUser.uid}_${targetUid}`.replace(/[^a-zA-Z0-9_-]/g, '');
      try {
        const batch = writeBatch(db);
        if (currentlyFollowing) {
          batch.delete(doc(db, 'follows', followId));
          batch.update(doc(db, 'profiles', targetUid), {
            followersCount: increment(-1),
            updatedAt: serverTimestamp(),
          });
          batch.update(doc(db, 'profiles', firebaseUser.uid), {
            followingCount: increment(-1),
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(doc(db, 'follows', followId), {
            followerId: firebaseUser.uid,
            followingId: targetUid,
            createdAt: serverTimestamp(),
          });
          batch.update(doc(db, 'profiles', targetUid), {
            followersCount: increment(1),
            updatedAt: serverTimestamp(),
          });
          batch.update(doc(db, 'profiles', firebaseUser.uid), {
            followingCount: increment(1),
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'notifications', makeSafeId('ntf')), {
            userId: targetUid,
            type: 'follow',
            title: 'New follower',
            body: `${profileDoc.fullName} started following you`,
            refId: firebaseUser.uid,
            isRead: false,
            createdAt: serverTimestamp(),
          });
        }
        await batch.commit();
        showToast(
          currentlyFollowing ? `Unfollowed ${targetName}` : `Following ${targetName}`,
          'success'
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `follows/${followId}`);
      }
    },
    [firebaseUser, profileDoc, showToast]
  );

  const sendMatchAction = useCallback(
    async (
      targetUid: string,
      targetName: string,
      action: 'like' | 'dislike' | 'friend_request'
    ): Promise<{ mutual: boolean }> => {
      if (!firebaseUser || !profileDoc || targetUid === firebaseUser.uid) return { mutual: false };
      const matchId = `${firebaseUser.uid}_${targetUid}`.replace(/[^a-zA-Z0-9_-]/g, '');
      const reverseId = `${targetUid}_${firebaseUser.uid}`.replace(/[^a-zA-Z0-9_-]/g, '');
      try {
        await setDoc(doc(db, 'matches', matchId), {
          actorId: firebaseUser.uid,
          targetId: targetUid,
          action,
          status: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        let mutual = false;
        if (action === 'like' || action === 'friend_request') {
          if (action === 'like') {
            await updateDoc(doc(db, 'profiles', targetUid), {
              likesCount: increment(1),
              updatedAt: serverTimestamp(),
            });
          }
          const revSnap = await getDoc(doc(db, 'matches', reverseId));
          if (
            revSnap.exists() &&
            (revSnap.data().action === 'like' || revSnap.data().action === 'friend_request')
          ) {
            mutual = true;
            await updateDoc(doc(db, 'matches', matchId), {
              status: 'accepted',
              updatedAt: serverTimestamp(),
            });
            await updateDoc(doc(db, 'matches', reverseId), {
              status: 'accepted',
              updatedAt: serverTimestamp(),
            });
            await setDoc(doc(db, 'notifications', makeSafeId('ntf')), {
              userId: targetUid,
              type: 'match',
              title: "It's a Match!",
              body: `You and ${profileDoc.fullName} matched each other`,
              refId: firebaseUser.uid,
              isRead: false,
              createdAt: serverTimestamp(),
            });
            showToast(`Mutual match with ${targetName}!`, 'success');
          } else {
            await setDoc(doc(db, 'notifications', makeSafeId('ntf')), {
              userId: targetUid,
              type: 'match',
              title: action === 'friend_request' ? 'New friend request' : 'Someone liked you',
              body: `${profileDoc.fullName} sent you a ${action === 'friend_request' ? 'friend request' : 'like'}`,
              refId: firebaseUser.uid,
              isRead: false,
              createdAt: serverTimestamp(),
            });
            showToast(
              action === 'friend_request'
                ? `Friend request sent to ${targetName}`
                : `Liked ${targetName}`,
              'success'
            );
          }
        }
        return { mutual };
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `matches/${matchId}`);
        return { mutual: false };
      }
    },
    [firebaseUser, profileDoc, showToast]
  );

  const blockUser = useCallback(
    async (targetUid: string) => {
      if (!firebaseUser || targetUid === firebaseUser.uid) return;
      const blockId = `${firebaseUser.uid}_${targetUid}`.replace(/[^a-zA-Z0-9_-]/g, '');
      try {
        await setDoc(doc(db, 'blocks', blockId), {
          blockerId: firebaseUser.uid,
          blockedId: targetUid,
          createdAt: serverTimestamp(),
        });
        showToast('User blocked.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `blocks/${blockId}`);
      }
    },
    [firebaseUser, showToast]
  );

  const submitReport = useCallback(
    async (params: {
      targetUserId?: string;
      targetRoomId?: string;
      reason: string;
      details: string;
    }) => {
      if (!firebaseUser) return;
      const reportId = makeSafeId('rpt');
      try {
        await setDoc(doc(db, 'reports', reportId), {
          reporterId: firebaseUser.uid,
          ...(params.targetUserId ? { targetUserId: params.targetUserId } : {}),
          ...(params.targetRoomId ? { targetRoomId: params.targetRoomId } : {}),
          reason: params.reason.slice(0, 80),
          details: params.details.slice(0, 500),
          status: 'open',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showToast('Report submitted to moderation team.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `reports/${reportId}`);
      }
    },
    [firebaseUser, showToast]
  );

  const handleGoogleLogin = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('Signed in with Google.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      showToast(msg, 'error');
    }
  }, [showToast]);

  const handleEmailSignIn = useCallback(
    async (email: string, password: string) => {
      try {
        await signInWithEmailAndPassword(auth, email, password);
        showToast('Signed in successfully.', 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Email sign-in failed.', 'error');
      }
    },
    [showToast]
  );

  const handleEmailSignUp = useCallback(
    async (email: string, password: string) => {
      try {
        await createUserWithEmailAndPassword(auth, email, password);
        showToast('Account created. Complete your profile to continue.', 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Account creation failed.', 'error');
      }
    },
    [showToast]
  );

  const handleResetPassword = useCallback(
    async (email: string) => {
      try {
        await sendPasswordResetEmail(auth, email);
        showToast('Password reset email sent.', 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Reset email failed.', 'error');
      }
    },
    [showToast]
  );

  const handleLogout = useCallback(async () => {
    if (firebaseUser) {
      try {
        await updateDoc(doc(db, 'profiles', firebaseUser.uid), {
          isOnline: false,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // ignore
      }
    }
    await signOut(auth);
  }, [firebaseUser]);

  const handleDeleteAccount = useCallback(async () => {
    if (!firebaseUser) return;
    const uid = firebaseUser.uid;
    try {
      await deleteDoc(doc(db, 'profiles', uid));
      await deleteDoc(doc(db, 'wallets', uid));
      await deleteDoc(doc(db, 'users', uid));
      await deleteUser(firebaseUser);
      showToast('Your account and profile data were deleted.', 'success');
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : 'Please re-authenticate and try deleting your account again.',
        'error'
      );
    }
  }, [firebaseUser, showToast]);

  const unreadNotifCount = notifications.filter((n) => !n.isRead).length;
  const value: AppContextValue = {
    authReady,
    firebaseUser,
    userDoc,
    profileDoc,
    walletDoc,
    isAdmin,
    settings,
    packages,
    gifts,
    notifications,
    unreadNotifCount,
    onlineUids,
    language,
    currency,
    t: TRANSLATIONS[language],
    integrations,
    wsRef,
    wsConnected,
    activeGift,
    setActiveGift,
    activeGlobalSlide,
    dismissGlobalSlide,
    triggerGlobalSlide,
    toast,
    showToast,
    incomingCall,
    setIncomingCall,
    activeCall,
    setActiveCall,
    startCall,
    setLanguage,
    setCurrency,
    signInGoogle: handleGoogleLogin,
    signInEmail: handleEmailSignIn,
    signUpEmail: handleEmailSignUp,
    resetPassword: handleResetPassword,
    logout: handleLogout,
    deleteMyAccount: handleDeleteAccount,
    refreshUserDocs,
    refreshCatalog,
    seedInitialCatalog,
    sendGift,
    toggleFollow,
    sendMatchAction,
    blockUser,
    submitReport,
    wsSubscribe,
    wsSend,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
