import { useEffect, useMemo, useRef, useState } from 'react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import {
  BadgeCheck,
  CalendarCheck,
  ChevronRight,
  Flame,
  Gift,
  Heart,
  MessageCircle,
  Mic,
  Radio,
  Search,
  Shield,
  Video,
  Flag,
  Ban,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { EDITORIAL_IMAGES } from '../lib/catalog';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { COUNTRIES } from '../lib/i18n';
import type { AppTab, EventBannerDoc, ProfileDoc, RoomDoc } from '../lib/types';
import { Avatar } from './Avatar';

const EVENT_BANNERS = [
  {
    id: 'event_agent_notice',
    title: 'Important Notice to All Agents',
    subtitle: 'Official HUMSAFAR trading & safety guidelines.',
    cta: 'Read Notice',
    targetTab: 'notice' as AppTab,
    gradient: 'from-purple-950 via-fuchsia-800 to-pink-700',
    imageUrl: '/assets/aistudio/IMG-20261227-WA9724_db3e1b8a.jpg',
    isArtworkOnly: true,
  },
  {
    id: 'event_weekly_gift_star',
    title: 'Weekly Gift Star',
    subtitle: 'Top gifters win big on HUMSAFAR.',
    cta: 'View Ranking',
    targetTab: 'ranking' as AppTab,
    gradient: 'from-indigo-900 via-purple-800 to-pink-700',
    imageUrl: '/assets/aistudio/IMG-20261227-WA3465_c32e78cd.jpg',
    isArtworkOnly: true,
  },
  {
    id: 'event_cp_lover',
    title: 'CP Lover Event',
    subtitle: 'Find your perfect partner on HUMSAFAR.',
    cta: 'Open CP Star',
    targetTab: 'cp' as AppTab,
    gradient: 'from-indigo-950 via-fuchsia-800 to-rose-700',
    imageUrl: '/assets/aistudio/IMG-20261227-WA1147_5b64754d.jpg',
    isArtworkOnly: true,
  },
  {
    id: 'event_new_year_2027',
    title: 'Happy New Year 2027',
    subtitle: 'Celebrate the new year with HUMSAFAR.',
    cta: 'View Ranking',
    targetTab: 'ranking' as AppTab,
    gradient: 'from-purple-900 via-pink-700 to-amber-600',
    imageUrl: '/assets/aistudio/IMG-20261227-WA6910_839ee446.jpg',
    isArtworkOnly: true,
  },
];

export function HomeAndDiscover({
  mode,
  onNavigate,
  onOpenChat,
  onOpenGift,
  onOpenReport,
  onJoinRoom,
  onOpenCreateRoom,
  onOpenDailyCheckIn,
}: {
  mode: 'home' | 'discover';
  onNavigate: (tab: AppTab) => void;
  onOpenChat: (peer: ProfileDoc) => void;
  onOpenGift: (peer: { uid: string; name: string }) => void;
  onOpenReport: (target: { userId: string; label: string }) => void;
  onJoinRoom: (room: RoomDoc) => void;
  onOpenCreateRoom?: (createMode: 'party' | 'live') => void;
  onOpenDailyCheckIn?: () => void;
}) {
  const {
    firebaseUser,
    profileDoc,
    onlineUids,
    startCall,
    toggleFollow,
    sendMatchAction,
    blockUser,
    isAdmin,
    seedInitialCatalog,
    packages,
    gifts,
  } = useApp();

  const [homeSubTab, setHomeSubTab] = useState<'mine' | 'party' | 'live'>('mine');
  const [mineFilter, setMineFilter] = useState<'recent' | 'following' | 'friends'>('recent');
  const [bannerIdx, setBannerIdx] = useState(0);
  const bannerTouchStartX = useRef<number | null>(null);
  const bannerSwipedRef = useRef(false);
  const [chip, setChip] = useState<'all' | 'recent' | 'pk' | 'cohost' | 'call'>('all');
  const [showSearch, setShowSearch] = useState(false);

  const [profiles, setProfiles] = useState<ProfileDoc[]>([]);
  const [liveRooms, setLiveRooms] = useState<RoomDoc[]>([]);
  const [myOwnedRoom, setMyOwnedRoom] = useState<RoomDoc | null>(null);
  const [customBanners, setCustomBanners] = useState<EventBannerDoc[]>([]);
  const [followingSet, setFollowingSet] = useState<Set<string>>(new Set());
  const [likedSet, setLikedSet] = useState<Set<string>>(new Set());
  const [blockedSet, setBlockedSet] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  const [searchText, setSearchText] = useState('');
  const [countryFilter] = useState('All');

  const displayBanners = useMemo(() => {
    const activeCustom = customBanners
      .filter((b) => b.isActive !== false)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
      .map((b) => ({
        id: b.id,
        title: b.title,
        subtitle: b.subtitle,
        cta: b.cta || 'Open',
        targetTab: (b.targetTab || 'ranking') as AppTab,
        gradient: b.gradient || 'from-blue-800 via-purple-700 to-pink-600',
        imageUrl: b.imageUrl || '',
        isArtworkOnly: false,
      }));
    return activeCustom.length > 0 ? activeCustom : EVENT_BANNERS;
  }, [customBanners]);

  useEffect(() => {
    const len = Math.max(1, displayBanners.length);
    if (bannerIdx >= len) setBannerIdx(0);
    const t = window.setInterval(() => {
      setBannerIdx((i) => (i + 1) % len);
    }, 5500);
    return () => window.clearInterval(t);
  }, [displayBanners.length, bannerIdx]);

  useEffect(() => {
    if (!firebaseUser) return;
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const [profSnap, roomSnap, myRoomSnap, bannerSnap, followSnap, matchSnap, blockSnap] = await Promise.all([
          getDocs(
            query(collection(db, 'profiles'), where('showInDiscovery', '==', true), limit(60))
          ),
          getDocs(query(collection(db, 'rooms'), where('status', '==', 'live'), limit(30))),
          getDocs(query(collection(db, 'rooms'), where('hostId', '==', firebaseUser.uid), limit(5))).catch(
            () => null
          ),
          getDocs(query(collection(db, 'event_banners'), limit(20))).catch(() => null),
          getDocs(
            query(
              collection(db, 'follows'),
              where('followerId', '==', firebaseUser.uid),
              limit(100)
            )
          ),
          getDocs(
            query(
              collection(db, 'matches'),
              where('actorId', '==', firebaseUser.uid),
              limit(100)
            )
          ),
          getDocs(
            query(
              collection(db, 'blocks'),
              where('blockerId', '==', firebaseUser.uid),
              limit(100)
            )
          ),
        ]);
        if (!active) return;
        setProfiles(
          profSnap.docs
            .map((d) => d.data() as ProfileDoc)
            .filter((p) => p.uid !== firebaseUser.uid)
        );
        setLiveRooms(
          roomSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RoomDoc, 'id'>) }))
        );
        if (myRoomSnap && !myRoomSnap.empty) {
          const mineList = myRoomSnap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<RoomDoc, 'id'>),
          }));
          const preferred = mineList.find((r) => r.status === 'live') || mineList[0];
          setMyOwnedRoom(preferred);
        } else {
          setMyOwnedRoom(null);
        }
        if (bannerSnap) {
          setCustomBanners(
            bannerSnap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<EventBannerDoc, 'id'>),
            }))
          );
        }
        setFollowingSet(new Set(followSnap.docs.map((d) => String(d.data().followingId))));
        setLikedSet(
          new Set(
            matchSnap.docs
              .filter((d) => d.data().action === 'like')
              .map((d) => String(d.data().targetId))
          )
        );
        setBlockedSet(new Set(blockSnap.docs.map((d) => String(d.data().blockedId))));
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'profiles');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [firebaseUser]);

  const filteredRooms = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return liveRooms.filter((r) => {
      if (mode === 'home') {
        if (homeSubTab === 'party' && r.roomMode === 'live') return false;
        if (homeSubTab === 'live' && r.roomMode !== 'live') return false;
        if (homeSubTab === 'mine') {
          if (mineFilter === 'following' && !followingSet.has(r.hostId) && r.hostId !== firebaseUser?.uid) {
            return false;
          }
          if (
            mineFilter === 'friends' &&
            !followingSet.has(r.hostId) &&
            !likedSet.has(r.hostId) &&
            r.hostId !== firebaseUser?.uid
          ) {
            return false;
          }
        }
      }
      if (q && !`${r.title} ${r.hostName} ${r.category || ''}`.toLowerCase().includes(q)) {
        return false;
      }
      if (chip === 'cohost' && (r.maxSeats || 12) < 4) return false;
      return true;
    }).sort((a, b) => {
      if (homeSubTab === 'mine') {
        const aMine = a.hostId === firebaseUser?.uid ? 1 : 0;
        const bMine = b.hostId === firebaseUser?.uid ? 1 : 0;
        if (aMine !== bMine) return bMine - aMine;
      }
      return (b.viewerCount || 0) - (a.viewerCount || 0);
    });
  }, [liveRooms, mode, homeSubTab, mineFilter, followingSet, likedSet, searchText, chip, firebaseUser?.uid]);

  const filteredProfiles = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return profiles.filter((p) => {
      if (blockedSet.has(p.uid)) return false;
      if (countryFilter !== 'All' && p.country !== countryFilter) return false;
      if (q) {
        const hay = `${p.fullName} ${p.username} ${p.city} ${p.country} ${(p.interests || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [profiles, blockedSet, countryFilter, searchText]);

  const activeBanner = displayBanners[bannerIdx % displayBanners.length] || displayBanners[0];

  return (
    <div className="space-y-3">
      {/* Admin catalog init prompt */}
      {isAdmin && (packages.length === 0 || gifts.length === 0) && (
        <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-amber-200">
            Initialize default coin packages, animated gifts, and commission settings in Firestore.
          </p>
          <button
            type="button"
            onClick={() => seedInitialCatalog()}
            className="px-4 py-1.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold cursor-pointer"
          >
            Initialize Catalog
          </button>
        </div>
      )}

      {/* HOME MODE: Mine | Party | Live at the VERY TOP + Event Banner + Filter Chips + Room Cards */}
      {mode === 'home' && (
        <>
          <div className="flex items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-5">
              {(
                [
                  ['mine', 'Mine'],
                  ['party', 'Party'],
                  ['live', 'Live'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setHomeSubTab(key)}
                  className={`relative pb-1.5 font-display text-lg font-extrabold transition-colors cursor-pointer ${
                    homeSubTab === key ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                  {homeSubTab === key && (
                    <span className="absolute left-1/2 -translate-x-1/2 bottom-0 w-7 h-1 rounded-full bg-gradient-to-r from-sky-400 via-purple-400 to-pink-500" />
                  )}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              {isAdmin && (
                <button
                  type="button"
                  aria-label="Admin Panel"
                  onClick={() => onNavigate('admin')}
                  className="w-9 h-9 rounded-full bg-gradient-to-br from-purple-600 to-pink-600 border border-purple-300/40 flex items-center justify-center text-amber-200 shadow cursor-pointer"
                  title="Admin Panel"
                >
                  <Shield className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                aria-label="Daily Check-in"
                onClick={() => (onOpenDailyCheckIn ? onOpenDailyCheckIn() : onNavigate('store'))}
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center text-amber-300 cursor-pointer"
                title="Daily Check-in"
              >
                <CalendarCheck className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Search"
                onClick={() => setShowSearch((v) => !v)}
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center text-slate-200 cursor-pointer"
              >
                <Search className="w-4 h-4" />
              </button>
            </div>
          </div>

          {showSearch && (
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search live rooms or hosts..."
              className="w-full h-10 px-4 rounded-xl bg-[#1a1130] border border-white/15 text-sm text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-pink-500/40"
            />
          )}

          {/* Compact Swipeable Event Banner Carousel — swipe left/right or click to open */}
          <section
            role="button"
            tabIndex={0}
            aria-label={`${activeBanner.title} — Swipe or tap to open`}
            onTouchStart={(e) => {
              bannerTouchStartX.current = e.touches[0]?.clientX ?? null;
              bannerSwipedRef.current = false;
            }}
            onTouchEnd={(e) => {
              const startX = bannerTouchStartX.current;
              const endX = e.changedTouches[0]?.clientX ?? null;
              bannerTouchStartX.current = null;
              if (startX !== null && endX !== null && Math.abs(endX - startX) > 36) {
                bannerSwipedRef.current = true;
                const len = Math.max(1, displayBanners.length);
                setBannerIdx((i) => (endX < startX ? (i + 1) % len : (i - 1 + len) % len));
              }
            }}
            onPointerDown={(e) => {
              if (e.pointerType === 'touch') return;
              bannerTouchStartX.current = e.clientX;
              bannerSwipedRef.current = false;
            }}
            onPointerUp={(e) => {
              if (e.pointerType === 'touch') return;
              const startX = bannerTouchStartX.current;
              bannerTouchStartX.current = null;
              if (startX !== null && Math.abs(e.clientX - startX) > 40) {
                bannerSwipedRef.current = true;
                const len = Math.max(1, displayBanners.length);
                setBannerIdx((i) => (e.clientX < startX ? (i + 1) % len : (i - 1 + len) % len));
              }
            }}
            onClick={() => {
              if (bannerSwipedRef.current) {
                bannerSwipedRef.current = false;
                return;
              }
              onNavigate(activeBanner.targetTab || 'ranking');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onNavigate(activeBanner.targetTab || 'ranking');
              }
            }}
            className={`relative rounded-2xl overflow-hidden bg-gradient-to-r ${activeBanner.gradient} aspect-[3/1] max-h-[140px] w-full flex items-center justify-between gap-3 border border-white/15 shadow-lg cursor-pointer group touch-pan-y select-none ${
              activeBanner.isArtworkOnly ? '' : 'px-4 py-2.5'
            }`}
          >
            <img
              src={activeBanner.imageUrl || EDITORIAL_IMAGES.hero}
              alt={activeBanner.title}
              draggable={false}
              referrerPolicy="no-referrer"
              className={`absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.02] ${
                activeBanner.isArtworkOnly
                  ? 'opacity-100'
                  : activeBanner.imageUrl
                  ? 'opacity-70'
                  : 'opacity-20 mix-blend-luminosity'
              }`}
            />
            {!activeBanner.isArtworkOnly && (
              <>
                {activeBanner.imageUrl && (
                  <div className="absolute inset-0 bg-gradient-to-r from-black/70 via-black/40 to-black/50" />
                )}
                <div className="relative z-10 min-w-0 flex-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-white/80 leading-none">
                    Featured Event
                  </p>
                  <h2 className="mt-1 font-display text-sm sm:text-base font-bold text-white leading-tight truncate">
                    {activeBanner.title}
                  </h2>
                  <p className="mt-0.5 text-[11px] text-white/80 truncate">{activeBanner.subtitle}</p>
                </div>
                <span className="relative z-10 px-3 py-1.5 rounded-lg bg-white text-slate-950 text-[11px] font-bold whitespace-nowrap shrink-0">
                  {activeBanner.cta}
                </span>
              </>
            )}
            <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-black/30 backdrop-blur-xs">
              {displayBanners.map((b, i) => (
                <button
                  key={b.id}
                  type="button"
                  aria-label={`Banner ${i + 1}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setBannerIdx(i);
                  }}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    i === bannerIdx % displayBanners.length ? 'w-5 bg-amber-300' : 'w-1.5 bg-white/55 hover:bg-white/80'
                  }`}
                />
              ))}
            </div>
          </section>

          {/* My Room Featured Card on Mine Tab */}
          {homeSubTab === 'mine' && (
            <button
              type="button"
              onClick={() => {
                if (myOwnedRoom) onJoinRoom(myOwnedRoom);
                else if (onOpenCreateRoom) onOpenCreateRoom('party');
                else onNavigate('live');
              }}
              className="w-full rounded-2xl bg-gradient-to-r from-[#21123f] via-[#2c1552] to-[#3a1654] hover:brightness-110 border border-purple-400/25 p-3 flex items-center gap-3 text-left shadow-lg transition cursor-pointer"
            >
              <div className="relative w-12 h-12 rounded-2xl overflow-hidden shrink-0 border border-amber-300/50 bg-[#140a28]">
                <img
                  src={myOwnedRoom?.hostPhoto || profileDoc?.photoURL || EDITORIAL_IMAGES.portraits[0]}
                  alt="My Room"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                {myOwnedRoom?.status === 'live' && (
                  <span className="absolute bottom-0.5 right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#21123f]" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-display text-sm font-bold text-white truncate">
                  {myOwnedRoom ? myOwnedRoom.title : 'My Room'}
                </p>
                <p className="text-[11px] text-purple-200/80 truncate mt-0.5">
                  {myOwnedRoom ? 'Tap to enter your room' : 'Chat and make new friends'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="inline-flex items-end gap-[2px] h-3.5">
                  <span className="w-[3px] h-2 rounded-full bg-pink-400 animate-pulse" />
                  <span className="w-[3px] h-3.5 rounded-full bg-amber-300 animate-pulse" />
                  <span className="w-[3px] h-2.5 rounded-full bg-purple-300 animate-pulse" />
                </span>
                <ChevronRight className="w-4 h-4 text-white/70" />
              </div>
            </button>
          )}

          {/* Filter Chips Row — Recently | Following | Friends on Mine tab */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {homeSubTab === 'mine'
              ? (
                  [
                    ['recent', 'Recently'],
                    ['following', 'Following'],
                    ['friends', 'Friends'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setMineFilter(key)}
                    className={`px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                      mineFilter === key
                        ? 'bg-gradient-to-r from-blue-600 via-purple-600 to-pink-600 text-white'
                        : 'bg-[#1a1130] text-slate-300 border border-white/10 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))
              : (
                  [
                    ['all', 'All'],
                    ['recent', 'Recently'],
                    ['pk', 'PK'],
                    ['cohost', 'Co-host'],
                    ['call', 'Call'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setChip(key)}
                    className={`px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                      chip === key
                        ? 'bg-gradient-to-r from-blue-600 via-purple-600 to-pink-600 text-white'
                        : 'bg-[#1a1130] text-slate-300 border border-white/10 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
          </div>

          {/* Room List (Horizontal cards on Mine/Party matching screenshot; 2-col grid on Live) */}
          <section>
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display text-sm font-bold text-white">
                {homeSubTab === 'party'
                  ? 'Party Voice Rooms'
                  : homeSubTab === 'mine'
                  ? 'Rooms'
                  : 'Live Rooms'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  if (myOwnedRoom) onJoinRoom(myOwnedRoom);
                  else onNavigate('live');
                }}
                className="text-xs font-semibold text-pink-400 hover:text-pink-300 cursor-pointer flex items-center gap-1"
              >
                <Radio className="w-3.5 h-3.5" />
                {myOwnedRoom ? 'My Room' : 'Go Live'}
              </button>
            </div>

            {loading ? (
              <div className="space-y-2.5">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-[92px] rounded-2xl bg-white/5 animate-pulse" />
                ))}
              </div>
            ) : filteredRooms.length === 0 ? (
              <div className="rounded-2xl bg-[#160d2a] border border-white/10 p-6 text-center">
                <p className="text-sm font-medium text-white">
                  No {homeSubTab === 'live' ? 'Live Camera' : 'Party Voice'} rooms active yet
                </p>
                <p className="mt-1 text-xs text-slate-400 max-w-md mx-auto">
                  Tap Go Live from the Live Room tab to open your room.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    if (myOwnedRoom) onJoinRoom(myOwnedRoom);
                    else if (onOpenCreateRoom) onOpenCreateRoom(homeSubTab === 'live' ? 'live' : 'party');
                    else onNavigate('live');
                  }}
                  className="mt-3 px-4 py-2 rounded-xl bg-gradient-to-r from-pink-600 via-purple-600 to-blue-600 text-white text-xs font-bold cursor-pointer"
                >
                  {myOwnedRoom ? 'Enter My Room' : 'Go Live'}
                </button>
              </div>
            ) : homeSubTab === 'mine' || homeSubTab === 'party' ? (
              <div className="space-y-2.5">
                {filteredRooms.map((room, idx) => {
                  const thumb =
                    room.hostPhoto ||
                    EDITORIAL_IMAGES.portraits[idx % EDITORIAL_IMAGES.portraits.length];
                  const miniAvatars = [
                    thumb,
                    ...profiles
                      .slice(idx, idx + 5)
                      .map((p) => p.photoURL)
                      .filter(Boolean),
                  ].slice(0, 6);
                  return (
                    <button
                      key={room.id}
                      type="button"
                      onClick={() => onJoinRoom(room)}
                      className="w-full text-left rounded-2xl bg-[#171128]/95 hover:bg-[#1e1634] border border-white/10 p-2.5 flex items-center gap-3 transition-colors cursor-pointer"
                    >
                      <div className="relative w-[72px] h-[72px] rounded-xl overflow-hidden shrink-0 bg-[#241a3f] border border-white/10">
                        <img
                          src={thumb}
                          alt={room.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        {room.hostId === firebaseUser?.uid && (
                          <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[8px] font-extrabold uppercase">
                            Mine
                          </span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1 flex flex-col justify-between self-stretch py-0.5">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <p className="font-display text-sm font-bold text-white truncate">
                              {room.title}
                            </p>
                          </div>
                          <p className="text-[11px] text-slate-300 truncate mt-0.5">
                            {room.hostName}
                          </p>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-1.5">
                          <div className="flex items-center -space-x-1.5">
                            {miniAvatars.map((src, i) => (
                              <img
                                key={i}
                                src={src}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="w-5 h-5 rounded-full object-cover ring-1 ring-[#171128]"
                              />
                            ))}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="inline-flex items-end gap-[2px] h-3">
                              <span className="w-[2.5px] h-1.5 rounded-full bg-pink-500 animate-pulse" />
                              <span className="w-[2.5px] h-3 rounded-full bg-rose-400 animate-pulse" />
                              <span className="w-[2.5px] h-2 rounded-full bg-amber-400 animate-pulse" />
                            </span>
                            <span className="text-xs font-mono font-bold text-white tabular-nums">
                              {room.viewerCount || 1}
                            </span>
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5">
                {filteredRooms.map((room, idx) => (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => onJoinRoom(room)}
                    className="group text-left flex flex-col cursor-pointer"
                  >
                    <div className="relative w-full aspect-[4/5] rounded-2xl overflow-hidden bg-[#1a1130] border border-white/10">
                      <img
                        src={
                          room.hostPhoto ||
                          EDITORIAL_IMAGES.portraits[idx % EDITORIAL_IMAGES.portraits.length]
                        }
                        alt={room.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent" />
                      <div className="absolute top-2 left-2 px-1.5 py-0.5 rounded-md bg-rose-600/90 text-[10px] font-bold text-white flex items-center gap-1">
                        <Video className="w-3 h-3" /> LIVE
                      </div>
                      <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between text-white">
                        <span className="text-[11px] font-mono font-semibold flex items-center gap-1 tabular-nums">
                          <Flame className="w-3 h-3 text-orange-400 fill-orange-400" />
                          {room.viewerCount}
                        </span>
                        <span className="text-[10px] font-bold bg-gradient-to-r from-sky-400 to-pink-500 bg-clip-text text-transparent">
                          {room.totalGiftCoins > 0 ? `${room.totalGiftCoins}c` : 'PK'}
                        </span>
                      </div>
                    </div>
                    <p className="mt-1.5 text-xs font-semibold text-white truncate">{room.title}</p>
                    <p className="text-[10px] text-slate-400 truncate">{room.hostName}</p>
                  </button>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {/* LIVE ROOM MODE (NO top DP/coins/search/country — Create/Enter Room right at top!) */}
      {mode === 'discover' && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3 pt-1">
            <div>
              <h1 className="font-display text-2xl font-bold text-white">Live Room</h1>
              <p className="text-xs text-slate-400">
                Enter live rooms or connect directly with members.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (myOwnedRoom) {
                  onJoinRoom(myOwnedRoom);
                } else if (onOpenCreateRoom) {
                  onOpenCreateRoom('live');
                } else {
                  onNavigate('live');
                }
              }}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-pink-600 via-purple-600 to-indigo-600 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow cursor-pointer"
            >
              {myOwnedRoom ? <Radio className="w-4 h-4" /> : <Video className="w-4 h-4" />}
              <span>{myOwnedRoom ? 'Go Live' : 'Create Room'}</span>
            </button>
          </div>

          {liveRooms.length > 0 && (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5">
              {liveRooms.map((room, idx) => (
                <button
                  key={room.id}
                  type="button"
                  onClick={() => onJoinRoom(room)}
                  className="group text-left flex flex-col cursor-pointer"
                >
                  <div className="relative w-full aspect-[4/5] rounded-2xl overflow-hidden bg-[#1a1130] border border-white/10">
                    <img
                      src={
                        room.hostPhoto ||
                        EDITORIAL_IMAGES.portraits[idx % EDITORIAL_IMAGES.portraits.length]
                      }
                      alt={room.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent" />
                    <div className="absolute top-2 left-2 px-1.5 py-0.5 rounded-md bg-black/60 text-[10px] font-bold text-white flex items-center gap-1">
                      {room.roomMode === 'live' ? (
                        <>
                          <Video className="w-3 h-3 text-pink-400" /> Live
                        </>
                      ) : (
                        <>
                          <Mic className="w-3 h-3 text-sky-400" /> {room.maxSeats || 12} Mics
                        </>
                      )}
                    </div>
                    <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between text-white">
                      <span className="text-[11px] font-mono font-semibold flex items-center gap-1 tabular-nums">
                        <Flame className="w-3 h-3 text-orange-400 fill-orange-400" />
                        {room.viewerCount}
                      </span>
                    </div>
                  </div>
                  <p className="mt-1.5 text-xs font-semibold text-white truncate">{room.title}</p>
                  <p className="text-[10px] text-slate-400 truncate">{room.hostName}</p>
                </button>
              ))}
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-44 rounded-2xl bg-white/5 animate-pulse" />
              ))}
            </div>
          ) : filteredProfiles.length === 0 ? (
            <div className="rounded-2xl bg-[#160d2a] border border-white/10 p-10 text-center">
              <p className="text-sm font-medium text-white">No other members available yet</p>
              <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
                Invite friends to sign in with Google so you can match, chat, and start real
                video calls inside Live Room.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredProfiles.map((p) => {
                const isFollowing = followingSet.has(p.uid);
                const isLiked = likedSet.has(p.uid);
                return (
                  <article
                    key={p.uid}
                    className="rounded-2xl bg-[#1a1130] border border-white/10 p-4 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar
                            src={p.photoURL}
                            name={p.fullName}
                            size="md"
                            frameId={p.equippedFrame}
                            online={onlineUids.has(p.uid) || p.isOnline}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1">
                              <h3 className="text-sm font-semibold text-white truncate">
                                {p.fullName}
                              </h3>
                              {p.isVerified && (
                                <BadgeCheck className="w-4 h-4 text-sky-400 shrink-0" />
                              )}
                            </div>
                            <p className="text-xs text-slate-400 truncate">
                              {[p.city, p.country].filter(Boolean).join(', ') || p.username}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await toggleFollow(p.uid, p.fullName, isFollowing);
                            setFollowingSet((prev) => {
                              const next = new Set(prev);
                              if (isFollowing) next.delete(p.uid);
                              else next.add(p.uid);
                              return next;
                            });
                          }}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                            isFollowing
                              ? 'bg-white/10 text-slate-200'
                              : 'bg-gradient-to-r from-pink-600 to-purple-600 text-white'
                          }`}
                        >
                          {isFollowing ? 'Following' : 'Follow'}
                        </button>
                      </div>
                      <p className="mt-3 text-xs text-slate-300 line-clamp-2 min-h-[2rem]">
                        {p.bio || 'Ready to connect on HUMSAFAR.'}
                      </p>
                    </div>

                    <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label="Like"
                          onClick={async () => {
                            await sendMatchAction(p.uid, p.fullName, 'like');
                            setLikedSet((prev) => new Set(prev).add(p.uid));
                          }}
                          className={`w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer ${
                            isLiked ? 'bg-pink-500/20 text-pink-400' : 'hover:bg-white/10 text-slate-300'
                          }`}
                        >
                          <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
                        </button>
                        <button
                          type="button"
                          aria-label="Message"
                          onClick={() => onOpenChat(p)}
                          className="w-9 h-9 rounded-lg hover:bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
                        >
                          <MessageCircle className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          aria-label="Video Call"
                          onClick={() =>
                            startCall(
                              {
                                uid: p.uid,
                                name: p.fullName,
                                photo: p.photoURL,
                                ratePerMin: p.callRatePerMin,
                              },
                              'video'
                            )
                          }
                          className="w-9 h-9 rounded-lg hover:bg-white/10 text-purple-300 flex items-center justify-center cursor-pointer"
                        >
                          <Video className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          aria-label="Send Gift"
                          onClick={() => onOpenGift({ uid: p.uid, name: p.fullName })}
                          className="w-9 h-9 rounded-lg hover:bg-white/10 text-amber-300 flex items-center justify-center cursor-pointer"
                        >
                          <Gift className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          aria-label="Report"
                          onClick={() => onOpenReport({ userId: p.uid, label: p.fullName })}
                          className="w-8 h-8 rounded-lg hover:bg-white/10 text-slate-400 hover:text-rose-400 flex items-center justify-center cursor-pointer"
                        >
                          <Flag className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Block"
                          onClick={async () => {
                            await blockUser(p.uid);
                            setBlockedSet((prev) => new Set(prev).add(p.uid));
                          }}
                          className="w-8 h-8 rounded-lg hover:bg-white/10 text-slate-400 hover:text-rose-500 flex items-center justify-center cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
