import React, { useEffect, useRef, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  CalendarCheck,
  Camera,
  Coins,
  Copy,
  Crown,
  Flag,
  Flame,
  Gamepad2,
  Gift,
  LayoutGrid,
  Lock,
  Mail,
  Mic,
  MicOff,
  Plus,
  Power,
  RefreshCw,
  Send,
  Settings,
  Shield,
  ShoppingBag,
  Smile,
  Swords,
  Trophy,
  Unlock,
  Upload,
  UserCheck,
  UserMinus,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { EDITORIAL_IMAGES } from '../lib/catalog';
import { db, handleFirestoreError, makeSafeId, OperationType } from '../lib/firebase';
import { getLevelBadgeClasses, getLevelProgress } from '../lib/levels';
import { getStoreItemById } from '../lib/store';
import type { AppTab, ProfileDoc, RoomDoc, RoomMode, RoomTheme } from '../lib/types';
import { Avatar } from './Avatar';
import type { ActiveGiftEvent } from './GiftStage';
import { RoomGamesModal } from './RoomGamesModal';
import { RoomProfileCard } from './RoomProfileCard';

interface LiveSeat {
  index: number;
  uid: string | null;
  name: string;
  photoURL: string;
  muted: boolean;
  role: 'host' | 'cohost' | 'speaker';
}

interface LiveRoomState {
  roomId: string;
  hostId: string;
  title?: string;
  hostPhoto?: string;
  roomMode: RoomMode;
  roomType?: 'public' | 'private';
  hasPassword?: boolean;
  theme?: RoomTheme;
  maxSeats: number;
  participants: Array<{
    uid: string;
    name: string;
    photoURL: string;
    frame?: string;
    level?: number;
    isCoinSeller?: boolean;
    sellerLabel?: string;
  }>;
  viewerCount: number;
  seats: LiveSeat[];
  lockedSeats?: number[];
  mutedUsers: string[];
  moderators: string[];
  pkState?: {
    active: boolean;
    opponentName: string;
    hostScore: number;
    opponentScore: number;
    endsAt: number;
  };
}

interface EntryBannerState {
  id: number;
  name: string;
  entryName: string;
  gradient: string;
  frameId?: string;
}

const THEME_OVERLAYS: Record<RoomTheme, string> = {
  royal: 'from-[#0d1845]/90 via-[#150f35]/80 to-[#090514]/95',
  velvet: 'from-[#2e104d]/90 via-[#140a2b]/85 to-[#090514]/95',
  twilight: 'from-[#0b1026]/90 via-[#1c1340]/80 to-[#090514]/95',
  rose: 'from-[#3d1130]/85 via-[#210d35]/80 to-[#090514]/95',
};

const QUICK_REACTIONS = ['❤️', '👏', '🔥', '🌹', '✨', '🎉'];

function formatLiveTime(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const VOICE_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

const VOICE_AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  channelCount: 1,
  sampleRate: 48000,
};

function RemoteAudioTrack({ stream, muted }: { stream: MediaStream; muted: boolean }) {
  const ref = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    el.muted = muted;
    el.volume = 1;
    const tryPlay = () => {
      el.play().catch(() => {
        // Browser may wait for next user gesture before playing audio
      });
    };
    tryPlay();
    window.addEventListener('pointerdown', tryPlay, { once: true });
    return () => {
      window.removeEventListener('pointerdown', tryPlay);
    };
  }, [stream, muted]);
  return <audio ref={ref} autoPlay playsInline muted={muted} className="hidden" />;
}

export function LiveRoomsView({
  initialRoom,
  onClearInitialRoom,
  initialCreateMode,
  onClearInitialCreateMode,
  onOpenGift,
  onOpenReport,
  onOpenChat,
  onNavigate,
  onOpenDailyCheckIn,
}: {
  initialRoom: RoomDoc | null;
  onClearInitialRoom: () => void;
  initialCreateMode?: 'party' | 'live' | null;
  onClearInitialCreateMode?: () => void;
  onOpenGift: (peer: { uid: string; name: string; roomId: string }) => void;
  onOpenReport: (target: { roomId: string; label: string }) => void;
  onOpenChat?: (peer: ProfileDoc) => void;
  onNavigate?: (tab: AppTab) => void;
  onOpenDailyCheckIn?: () => void;
}) {
  const {
    firebaseUser,
    profileDoc,
    wsSend,
    wsSubscribe,
    setActiveGift,
    showToast,
    toggleFollow,
  } = useApp();

  const [rooms, setRooms] = useState<RoomDoc[]>([]);
  const [myOwnedRoom, setMyOwnedRoom] = useState<RoomDoc | null>(null);
  const [uploadingRoomDp, setUploadingRoomDp] = useState(false);
  const roomDpFileRef = useRef<HTMLInputElement | null>(null);
  const [listFilter, setListFilter] = useState<'all' | 'party' | 'live'>('all');
  const [loading, setLoading] = useState(true);
  const [activeRoom, setActiveRoom] = useState<RoomDoc | null>(null);
  const [roomState, setRoomState] = useState<LiveRoomState | null>(null);
  const [chatItems, setChatItems] = useState<
    Array<{
      id: string;
      senderName: string;
      senderLevel?: number;
      isCoinSeller?: boolean;
      sellerLabel?: string;
      text: string;
      kind?: string;
    }>
  >([]);
  const [chatInput, setChatInput] = useState('');
  const [showRoomSettings, setShowRoomSettings] = useState(false);
  const [showLiveMenu, setShowLiveMenu] = useState(false);
  const [showMembersSheet, setShowMembersSheet] = useState(false);
  const [showGames, setShowGames] = useState(false);
  const [profileCardTarget, setProfileCardTarget] = useState<{
    uid: string;
    name: string;
    photoURL?: string;
    frame?: string;
    level?: number;
    isCoinSeller?: boolean;
    sellerLabel?: string;
  } | null>(null);
  const [showPkModal, setShowPkModal] = useState(false);
  const [pkOpponentInput, setPkOpponentInput] = useState('');
  const [pkNow, setPkNow] = useState(() => Date.now());
  const [seatActionTarget, setSeatActionTarget] = useState<LiveSeat | null>(null);
  const [editRoomTitle, setEditRoomTitle] = useState('');
  const [editRoomPhoto, setEditRoomPhoto] = useState('');
  const [editRoomTheme, setEditRoomTheme] = useState<RoomTheme>('velvet');
  const [editRoomType, setEditRoomType] = useState<'public' | 'private'>('public');
  const [editRoomPassword, setEditRoomPassword] = useState('');
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const [showExitModal, setShowExitModal] = useState(false);
  const [savingRoomInfo, setSavingRoomInfo] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [isFollowingHost, setIsFollowingHost] = useState(false);
  const [reactions, setReactions] = useState<Array<{ id: number; emoji: string; left: number }>>([]);
  const [entryBanner, setEntryBanner] = useState<EntryBannerState | null>(null);
  const [liveSeconds, setLiveSeconds] = useState(0);
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Create form state
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Party Chat');
  const [roomMode, setRoomMode] = useState<RoomMode>('party');
  const [roomType, setRoomType] = useState<'public' | 'private'>('public');
  const [password, setPassword] = useState('');
  const [theme, setTheme] = useState<RoomTheme>('velvet');
  const [maxSeats, setMaxSeats] = useState<8 | 10 | 12 | 14>(12);
  const [creating, setCreating] = useState(false);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewStreamRef = useRef<MediaStream | null>(null);
  const [previewCamOn, setPreviewCamOn] = useState(false);
  const [previewError, setPreviewError] = useState('');

  // Password prompt
  const [pwdRoom, setPwdRoom] = useState<RoomDoc | null>(null);
  const [pwdInput, setPwdInput] = useState('');

  // Local media preview for Live Camera / Voice + WebRTC peer audio mesh
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const remoteStreamsRef = useRef<Map<string, MediaStream>>(new Map());
  const roomStateRef = useRef<LiveRoomState | null>(null);
  const micActiveRef = useRef(false);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const [camActive, setCamActive] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [remoteAudioStreams, setRemoteAudioStreams] = useState<
    Array<{ uid: string; stream: MediaStream }>
  >([]);
  const [speakingUids, setSpeakingUids] = useState<Set<string>>(new Set());

  useEffect(() => {
    roomStateRef.current = roomState;
  }, [roomState]);

  useEffect(() => {
    micActiveRef.current = micActive;
  }, [micActive]);

  const loadRooms = async () => {
    setLoading(true);
    try {
      const [snap, mySnap] = await Promise.all([
        getDocs(query(collection(db, 'rooms'), where('status', '==', 'live'), limit(40))),
        firebaseUser
          ? getDocs(
              query(collection(db, 'rooms'), where('hostId', '==', firebaseUser.uid), limit(5))
            ).catch(() => null)
          : Promise.resolve(null),
      ]);
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<RoomDoc, 'id'>) }))
        .sort((a, b) => (b.popularityScore || 0) - (a.popularityScore || 0));
      setRooms(list);
      if (mySnap && !mySnap.empty) {
        const mineList = mySnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<RoomDoc, 'id'>),
        }));
        const chosen = mineList.find((r) => r.status === 'live') || mineList[0];
        setMyOwnedRoom(chosen);
      } else {
        setMyOwnedRoom(null);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'rooms');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (firebaseUser) loadRooms();
  }, [firebaseUser]);

  // Live broadcast timer inside active room
  useEffect(() => {
    if (!activeRoom) {
      setLiveSeconds(0);
      setIsFollowingHost(false);
      setShowLiveMenu(false);
      return;
    }
    const timer = window.setInterval(() => {
      setLiveSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeRoom]);

  // Keep live camera chat scrolled to latest message
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatItems.length]);

  // Countdown tick for active PK Battle
  useEffect(() => {
    if (!roomState?.pkState?.active) return;
    const t = window.setInterval(() => setPkNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [roomState?.pkState?.active]);

  // Prefill room title, DP, theme & privacy inputs when Room Settings opens
  useEffect(() => {
    if (showRoomSettings && activeRoom) {
      setEditRoomTitle(roomState?.title || activeRoom.title || '');
      setEditRoomPhoto(roomState?.hostPhoto ?? activeRoom.hostPhoto ?? '');
      setEditRoomTheme(roomState?.theme || activeRoom.theme || 'velvet');
      setEditRoomType(roomState?.roomType || activeRoom.roomType || 'public');
      setEditRoomPassword('');
    }
  }, [
    showRoomSettings,
    activeRoom,
    roomState?.title,
    roomState?.hostPhoto,
    roomState?.theme,
    roomState?.roomType,
  ]);

  const describeMediaError = (err: unknown): string => {
    const name = (err as { name?: string })?.name || '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return 'Camera permission denied. Allow camera/mic in browser site settings and tap retry.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'No camera found on this device.';
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return 'Camera is currently busy in another app. Close it and try again.';
    }
    return 'Could not open camera on this browser. Please allow camera access and try again.';
  };

  const requestVideoStream = async (
    nextFacing: 'user' | 'environment',
    wantAudio: boolean
  ): Promise<{ stream: MediaStream; hasAudio: boolean }> => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('UNSUPPORTED');
    }
    const attempts: Array<{ constraints: MediaStreamConstraints; audio: boolean }> = [
      ...(wantAudio
        ? [
            {
              constraints: {
                video: { facingMode: { ideal: nextFacing } },
                audio: VOICE_AUDIO_CONSTRAINTS,
              },
              audio: true,
            },
            {
              constraints: { video: true, audio: VOICE_AUDIO_CONSTRAINTS },
              audio: true,
            },
          ]
        : []),
      {
        constraints: {
          video: { facingMode: { ideal: nextFacing } },
          audio: false,
        },
        audio: false,
      },
      {
        constraints: { video: true, audio: false },
        audio: false,
      },
    ];

    let lastErr: unknown;
    for (const attempt of attempts) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia(attempt.constraints);
        return { stream, hasAudio: attempt.audio && stream.getAudioTracks().length > 0 };
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr;
  };

  const stopPreviewCam = () => {
    if (previewStreamRef.current) {
      previewStreamRef.current.getTracks().forEach((t) => t.stop());
      previewStreamRef.current = null;
    }
    if (previewVideoRef.current) {
      previewVideoRef.current.srcObject = null;
    }
    setPreviewCamOn(false);
    setPreviewError('');
  };

  const startPreviewCam = async (nextFacing: 'user' | 'environment' = facing) => {
    setPreviewError('');
    try {
      stopPreviewCam();
      const { stream } = await requestVideoStream(nextFacing, false);
      previewStreamRef.current = stream;
      setPreviewCamOn(true);
      if (previewVideoRef.current) {
        previewVideoRef.current.srcObject = stream;
        await previewVideoRef.current.play().catch(() => {});
      }
    } catch (err) {
      setPreviewError(describeMediaError(err));
      setPreviewCamOn(false);
    }
  };

  // Always attach active preview stream once <video> is mounted & keep it playing
  useEffect(() => {
    if (previewCamOn && previewStreamRef.current && previewVideoRef.current) {
      if (previewVideoRef.current.srcObject !== previewStreamRef.current) {
        previewVideoRef.current.srcObject = previewStreamRef.current;
      }
      previewVideoRef.current.play().catch(() => {});
    }
  }, [previewCamOn, showCreate, roomMode]);

  // Always attach active live room stream whenever room/mode/camActive updates (fixes null ref race!)
  useEffect(() => {
    if (camActive && localStreamRef.current && localVideoRef.current) {
      if (localVideoRef.current.srcObject !== localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }
      localVideoRef.current.play().catch(() => {});
    }
  }, [camActive, activeRoom, roomState?.roomMode]);

  useEffect(() => {
    if (!showCreate || roomMode !== 'live') {
      stopPreviewCam();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showCreate, roomMode]);

  const enterMyOwnedRoom = async (roomToEnter: RoomDoc) => {
    try {
      if (roomToEnter.status !== 'live') {
        await updateDoc(doc(db, 'rooms', roomToEnter.id), {
          status: 'live',
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      const liveCopy = { ...roomToEnter, status: 'live' as const };
      setMyOwnedRoom(liveCopy);
      await joinRoom(liveCopy);
    } catch {
      await joinRoom(roomToEnter);
    }
  };

  useEffect(() => {
    if (initialCreateMode) {
      if (myOwnedRoom) {
        enterMyOwnedRoom(myOwnedRoom);
      } else {
        setRoomMode(initialCreateMode);
        setCategory(initialCreateMode === 'live' ? 'Dating Lounge' : 'Party Chat');
        setShowCreate(true);
      }
      onClearInitialCreateMode?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCreateMode, myOwnedRoom, onClearInitialCreateMode]);

  const syncRemoteAudioState = () => {
    setRemoteAudioStreams(
      Array.from(remoteStreamsRef.current.entries()).map(([uid, stream]) => ({ uid, stream }))
    );
  };

  const closePeer = (peerUid: string) => {
    const pc = peersRef.current.get(peerUid);
    if (pc) {
      try {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.onconnectionstatechange = null;
        pc.oniceconnectionstatechange = null;
        pc.close();
      } catch {
        // ignore close errors
      }
      peersRef.current.delete(peerUid);
    }
    if (remoteStreamsRef.current.delete(peerUid)) {
      syncRemoteAudioState();
    }
  };

  const closeAllPeers = () => {
    for (const peerUid of Array.from(peersRef.current.keys())) {
      closePeer(peerUid);
    }
    remoteStreamsRef.current.clear();
    setRemoteAudioStreams([]);
    setSpeakingUids(new Set());
  };

  const attachLocalTracksToPeer = (pc: RTCPeerConnection, stream: MediaStream | null) => {
    if (!stream) return;
    const senders = pc.getSenders();
    for (const track of stream.getAudioTracks()) {
      const existing = senders.find((s) => s.track?.kind === 'audio');
      if (existing) {
        if (existing.track !== track) {
          existing.replaceTrack(track).catch(() => {});
        }
      } else {
        try {
          pc.addTrack(track, stream);
        } catch {
          // ignore duplicate track errors
        }
      }
    }
  };

  const getOrCreatePeer = (peerUid: string): RTCPeerConnection => {
    const existing = peersRef.current.get(peerUid);
    if (existing) {
      attachLocalTracksToPeer(existing, localStreamRef.current);
      return existing;
    }
    const pc = new RTCPeerConnection({ iceServers: VOICE_ICE_SERVERS });
    attachLocalTracksToPeer(pc, localStreamRef.current);
    pc.onicecandidate = (e) => {
      if (e.candidate) {
        wsSend({ type: 'room:webrtc:ice', toUid: peerUid, candidate: e.candidate });
      }
    };
    pc.ontrack = (e) => {
      const incoming = e.streams[0] || new MediaStream([e.track]);
      remoteStreamsRef.current.set(peerUid, incoming);
      syncRemoteAudioState();
    };
    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed') {
        try {
          pc.restartIce?.();
        } catch {
          // ignore if unsupported
        }
      }
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'closed') {
        closePeer(peerUid);
      } else if (pc.connectionState === 'failed') {
        try {
          pc.restartIce?.();
        } catch {
          closePeer(peerUid);
        }
      }
    };
    peersRef.current.set(peerUid, pc);
    return pc;
  };

  const renegotiateWithPeer = async (peerUid: string) => {
    if (!peerUid || peerUid === firebaseUser?.uid) return;
    try {
      const pc = getOrCreatePeer(peerUid);
      attachLocalTracksToPeer(pc, localStreamRef.current);
      if (pc.signalingState !== 'stable') return;
      const offer = await pc.createOffer({ offerToReceiveAudio: true });
      await pc.setLocalDescription(offer);
      wsSend({ type: 'room:webrtc:offer', toUid: peerUid, sdp: pc.localDescription });
    } catch {
      // Peer may have disconnected mid-negotiation
    }
  };

  const syncLocalTracksToAllPeers = (stream: MediaStream | null, active: boolean) => {
    const participants = roomStateRef.current?.participants || [];
    const myUid = firebaseUser?.uid;
    for (const p of participants) {
      if (!p.uid || p.uid === myUid) continue;
      if (stream) {
        const pc = getOrCreatePeer(p.uid);
        attachLocalTracksToPeer(pc, stream);
      }
      if (active) {
        renegotiateWithPeer(p.uid);
      }
    }
    wsSend({ type: 'room:voice:ready', active });
    wsSend({ type: 'room:voice:speaking', active });
  };

  const stopMedia = () => {
    closeAllPeers();
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }
    setCamActive(false);
    setMicActive(false);
  };

  useEffect(() => {
    return () => {
      closeAllPeers();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const enableMedia = async (kind: 'mic' | 'cam', nextFacing = facing) => {
    try {
      if (!localStreamRef.current) {
        if (kind === 'cam') {
          const { stream, hasAudio } = await requestVideoStream(nextFacing, true);
          localStreamRef.current = stream;
          setCamActive(true);
          setMicActive(hasAudio);
          if (localVideoRef.current) {
            localVideoRef.current.srcObject = stream;
            await localVideoRef.current.play().catch(() => {});
          }
          if (hasAudio) {
            syncLocalTracksToAllPeers(stream, true);
          }
          return;
        } else {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: VOICE_AUDIO_CONSTRAINTS,
            video: false,
          });
          localStreamRef.current = stream;
          setMicActive(true);
          syncLocalTracksToAllPeers(stream, true);
          return;
        }
      }
      if (kind === 'mic') {
        const audioTracks = localStreamRef.current.getAudioTracks();
        if (audioTracks.length === 0) {
          const as = await navigator.mediaDevices.getUserMedia({
            audio: VOICE_AUDIO_CONSTRAINTS,
            video: false,
          });
          localStreamRef.current.addTrack(as.getAudioTracks()[0]);
          setMicActive(true);
          syncLocalTracksToAllPeers(localStreamRef.current, true);
        } else {
          const next = !micActive;
          audioTracks.forEach((t) => {
            t.enabled = next;
          });
          setMicActive(next);
          syncLocalTracksToAllPeers(localStreamRef.current, next);
        }
      } else {
        const videoTracks = localStreamRef.current.getVideoTracks();
        if (videoTracks.length === 0) {
          const { stream } = await requestVideoStream(nextFacing, false);
          localStreamRef.current.addTrack(stream.getVideoTracks()[0]);
          setCamActive(true);
          if (localVideoRef.current) {
            localVideoRef.current.srcObject = localStreamRef.current;
            await localVideoRef.current.play().catch(() => {});
          }
        } else {
          const next = !camActive;
          videoTracks.forEach((t) => {
            t.enabled = next;
          });
          setCamActive(next);
          if (next && localVideoRef.current) {
            localVideoRef.current.srcObject = localStreamRef.current;
            await localVideoRef.current.play().catch(() => {});
          }
        }
      }
    } catch (err) {
      showToast(describeMediaError(err), 'error');
    }
  };

  const flipCamera = async () => {
    const nextFacing = facing === 'user' ? 'environment' : 'user';
    setFacing(nextFacing);
    if (!camActive) return;
    try {
      const { stream } = await requestVideoStream(nextFacing, false);
      const newTrack = stream.getVideoTracks()[0];
      if (localStreamRef.current && newTrack) {
        localStreamRef.current.getVideoTracks().forEach((t) => {
          t.stop();
          localStreamRef.current?.removeTrack(t);
        });
        localStreamRef.current.addTrack(newTrack);
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = localStreamRef.current;
          await localVideoRef.current.play().catch(() => {});
        }
      }
    } catch (err) {
      showToast(describeMediaError(err), 'error');
    }
  };

  const joinRoom = async (room: RoomDoc, providedPwd = '') => {
    if (room.hasPassword && room.hostId !== firebaseUser?.uid && !providedPwd) {
      setPwdRoom(room);
      setPwdInput('');
      return;
    }
    setActiveRoom(room);
    setChatItems([]);
    setLiveSeconds(0);
    wsSend({
      type: 'room:join',
      roomId: room.id,
      hostId: room.hostId,
      hostName: room.hostName,
      hostPhoto: room.hostPhoto || '',
      title: room.title,
      maxSeats: room.roomMode === 'live' ? 4 : room.maxSeats || 12,
      roomMode: room.roomMode || 'party',
      roomType: room.roomType || 'public',
      theme: room.theme || 'velvet',
      password: providedPwd,
      equippedFrame: profileDoc?.equippedFrame || '',
      equippedEntry: profileDoc?.equippedEntry || '',
      level: profileDoc?.level ?? 0,
      isCoinSeller: Boolean(profileDoc?.isCoinSeller),
      sellerLabel: profileDoc?.sellerLabel || 'COIN SELLER',
    });

    if (room.roomMode === 'live' && room.hostId === firebaseUser?.uid) {
      const hasVideo = Boolean(localStreamRef.current?.getVideoTracks().length);
      if (!hasVideo) {
        enableMedia('cam');
      } else {
        setCamActive(true);
      }
    }

    try {
      const msgSnap = await getDocs(
        query(
          collection(db, 'rooms', room.id, 'messages'),
          orderBy('createdAt', 'desc'),
          limit(40)
        )
      );
      setChatItems(
        msgSnap.docs
          .map((d) => ({
            id: d.id,
            senderName: String(d.data().senderName || 'Member'),
            text: String(d.data().text || ''),
            kind: String(d.data().kind || 'chat'),
          }))
          .reverse()
      );
    } catch {
      // Room messages index may be warming up
    }
  };

  useEffect(() => {
    if (initialRoom) {
      joinRoom(initialRoom);
      onClearInitialRoom();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialRoom]);

  // WebSocket room event listeners
  useEffect(() => {
    if (!activeRoom) return;
    const unsub = wsSubscribe((msg) => {
      if (msg.type === 'room:state' && msg.room) {
        const next = msg.room as LiveRoomState;
        setRoomState(next);
        setActiveRoom((prev) =>
          prev
            ? {
                ...prev,
                maxSeats: next.maxSeats,
                roomMode: next.roomMode,
                roomType: next.roomType || prev.roomType,
                hasPassword:
                  next.hasPassword !== undefined ? next.hasPassword : prev.hasPassword,
                theme: next.theme || prev.theme,
                title: next.title || prev.title,
                hostPhoto: next.hostPhoto !== undefined ? next.hostPhoto : prev.hostPhoto,
              }
            : prev
        );
        // Sync WebRTC audio mesh with current room participants
        const myUid = firebaseUser?.uid || '';
        if (myUid) {
          const present = new Set((next.participants || []).map((p) => p.uid));
          for (const existingPeerUid of Array.from(peersRef.current.keys())) {
            if (!present.has(existingPeerUid)) {
              closePeer(existingPeerUid);
            }
          }
          for (const p of next.participants || []) {
            if (!p.uid || p.uid === myUid) continue;
            if (!peersRef.current.has(p.uid) && (myUid > p.uid || micActiveRef.current)) {
              renegotiateWithPeer(p.uid);
            }
          }
        }
      } else if (msg.type === 'room:webrtc:offer' && msg.fromUid && msg.sdp) {
        const fromUid = String(msg.fromUid);
        (async () => {
          try {
            const pc = getOrCreatePeer(fromUid);
            attachLocalTracksToPeer(pc, localStreamRef.current);
            await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            wsSend({ type: 'room:webrtc:answer', toUid: fromUid, sdp: pc.localDescription });
          } catch {
            // ignore offer race
          }
        })();
      } else if (msg.type === 'room:webrtc:answer' && msg.fromUid && msg.sdp) {
        const fromUid = String(msg.fromUid);
        const pc = peersRef.current.get(fromUid);
        if (pc) {
          pc.setRemoteDescription(new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit)).catch(
            () => {}
          );
        }
      } else if (msg.type === 'room:webrtc:ice' && msg.fromUid && msg.candidate) {
        const fromUid = String(msg.fromUid);
        const pc = peersRef.current.get(fromUid);
        if (pc) {
          pc.addIceCandidate(new RTCIceCandidate(msg.candidate as RTCIceCandidateInit)).catch(() => {});
        }
      } else if (msg.type === 'room:voice:ready' && msg.fromUid) {
        const fromUid = String(msg.fromUid);
        const isActive = Boolean(msg.active);
        setSpeakingUids((prev) => {
          const next = new Set(prev);
          if (isActive) next.add(fromUid);
          else next.delete(fromUid);
          return next;
        });
        if (isActive && !peersRef.current.has(fromUid) && firebaseUser?.uid && firebaseUser.uid > fromUid) {
          renegotiateWithPeer(fromUid);
        }
      } else if (msg.type === 'room:voice:speaking' && msg.fromUid) {
        const fromUid = String(msg.fromUid);
        const isActive = Boolean(msg.active);
        setSpeakingUids((prev) => {
          const next = new Set(prev);
          if (isActive) next.add(fromUid);
          else next.delete(fromUid);
          return next;
        });
      } else if (msg.type === 'room:entry') {
        const entryNameText = String(msg.name || 'Member');
        const item = getStoreItemById(String(msg.entryId || ''));
        setChatItems((prev) => [
          ...prev.slice(-80),
          {
            id: `join_${Date.now()}_${Math.random()}`,
            senderName: entryNameText,
            text: 'joined',
            kind: 'join',
          },
        ]);
        if (item) {
          setEntryBanner({
            id: Date.now(),
            name: entryNameText,
            entryName: item.name,
            gradient: item.accentGradient,
            frameId: String(msg.frameId || ''),
          });
          window.setTimeout(() => setEntryBanner(null), 3600);
        }
      } else if (msg.type === 'room:error') {
        if (msg.error === 'ROOM_PASSWORD_REQUIRED') {
          showToast('Incorrect or missing room password.', 'error');
          setPwdRoom(activeRoom);
          setActiveRoom(null);
        } else {
          showToast(String(msg.error || 'Could not enter room.'), 'error');
          setActiveRoom(null);
        }
      } else if (msg.type === 'room:kicked') {
        showToast('You were removed by a moderator.', 'error');
        stopMedia();
        setActiveRoom(null);
      } else if (msg.type === 'room:chat') {
        setChatItems((prev) => [
          ...prev.slice(-80),
          {
            id: String(msg.id || `${Date.now()}_${Math.random()}`),
            senderName: String(msg.fromName || 'Member'),
            senderLevel: typeof msg.fromLevel === 'number' ? msg.fromLevel : 0,
            isCoinSeller: Boolean(msg.fromIsSeller),
            sellerLabel: String(msg.fromSellerLabel || 'COIN SELLER'),
            text: String(msg.text || ''),
            kind: 'chat',
          },
        ]);
      } else if (msg.type === 'room:reaction') {
        const id = Date.now() + Math.random();
        const emoji = String(msg.emoji || '❤️');
        const left = 15 + Math.random() * 70;
        setReactions((prev) => [...prev.slice(-15), { id, emoji, left }]);
        window.setTimeout(() => {
          setReactions((prev) => prev.filter((r) => r.id !== id));
        }, 2400);
      } else if (msg.type === 'room:gift' && msg.gift) {
        const g = msg.gift as ActiveGiftEvent;
        setActiveGift(g);
        setChatItems((prev) => [
          ...prev.slice(-80),
          {
            id: g.id,
            senderName: g.senderName,
            text: `sent ${g.giftName} (${g.coins.toLocaleString()} coins) to ${g.receiverName}`,
            kind: 'gift',
          },
        ]);
      }
    });
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoom, wsSubscribe, showToast, setActiveGift, firebaseUser?.uid]);

  const leaveActiveRoom = async (endForAll = false) => {
    stopMedia();
    wsSend({ type: 'room:leave' });
    if (endForAll && activeRoom && activeRoom.hostId === firebaseUser?.uid) {
      try {
        await updateDoc(doc(db, 'rooms', activeRoom.id), {
          status: 'ended',
          updatedAt: serverTimestamp(),
        });
      } catch {
        // ignore
      }
    }
    setActiveRoom(null);
    setRoomState(null);
    setShowRoomSettings(false);
    setShowMembersSheet(false);
    setShowPkModal(false);
    setSeatActionTarget(null);
    setShowEmojiPicker(false);
    setShowLiveMenu(false);
    setShowExitModal(false);
    loadRooms();
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profileDoc || !title.trim()) return;
    setCreating(true);
    const roomId = makeSafeId('room');
    const hasPwd = roomType === 'private' && password.trim().length >= 4;
    const seatCount = roomMode === 'live' ? 4 : maxSeats;
    try {
      if (hasPwd) {
        const token = await firebaseUser.getIdToken();
        await fetch('/api/rooms/set-password', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ roomId, password: password.trim() }),
        });
      }
      const docData = {
        hostId: firebaseUser.uid,
        hostName: profileDoc.fullName,
        hostPhoto: profileDoc.photoURL || '',
        title: title.trim().slice(0, 100),
        description: '',
        category: category.slice(0, 40),
        roomType,
        roomMode,
        hasPassword: hasPwd,
        theme,
        status: 'live' as const,
        viewerCount: 1,
        popularityScore: 1,
        totalGiftCoins: 0,
        maxSeats: seatCount,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'rooms', roomId), docData);
      // Hand off active preview camera stream directly into live room so user never loses camera feed
      if (roomMode === 'live' && previewStreamRef.current) {
        localStreamRef.current = previewStreamRef.current;
        previewStreamRef.current = null;
        setPreviewCamOn(false);
        setCamActive(true);
        // Best-effort mic attach in background
        navigator.mediaDevices
          ?.getUserMedia({ audio: VOICE_AUDIO_CONSTRAINTS, video: false })
          .then((as) => {
            const track = as.getAudioTracks()[0];
            if (track && localStreamRef.current) {
              localStreamRef.current.addTrack(track);
              setMicActive(true);
            }
          })
          .catch(() => {});
      } else {
        stopPreviewCam();
      }
      setShowCreate(false);
      setTitle('');
      setPassword('');
      const createdRoom = { id: roomId, ...docData } as unknown as RoomDoc;
      setMyOwnedRoom(createdRoom);
      await joinRoom(createdRoom);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `rooms/${roomId}`);
    } finally {
      setCreating(false);
    }
  };

  const updateMicSeats = async (nextCount: 8 | 10 | 12 | 14) => {
    if (!activeRoom || activeRoom.hostId !== firebaseUser?.uid) return;
    wsSend({ type: 'room:settings:update', maxSeats: nextCount });
    setActiveRoom((prev) => (prev ? { ...prev, maxSeats: nextCount } : prev));
    try {
      await updateDoc(doc(db, 'rooms', activeRoom.id), {
        maxSeats: nextCount,
        updatedAt: serverTimestamp(),
      });
      showToast(`Mic layout updated to ${nextCount} seats.`, 'success');
    } catch {
      showToast(`Mic layout switched to ${nextCount} seats live.`, 'info');
    }
  };

  const updateRoomTheme = async (nextTheme: RoomTheme) => {
    if (!activeRoom || activeRoom.hostId !== firebaseUser?.uid) return;
    setEditRoomTheme(nextTheme);
    wsSend({ type: 'room:settings:update', theme: nextTheme });
    setActiveRoom((prev) => (prev ? { ...prev, theme: nextTheme } : prev));
    try {
      await updateDoc(doc(db, 'rooms', activeRoom.id), {
        theme: nextTheme,
        updatedAt: serverTimestamp(),
      });
      showToast(`Room theme updated to ${nextTheme}.`, 'success');
    } catch {
      showToast(`Room theme switched to ${nextTheme} live.`, 'info');
    }
  };

  const saveRoomPrivacy = async () => {
    if (!activeRoom || !firebaseUser || activeRoom.hostId !== firebaseUser.uid) return;
    if (editRoomType === 'private' && editRoomPassword.trim().length < 4) {
      showToast('Enter a room password (minimum 4 characters).', 'error');
      return;
    }
    setSavingPrivacy(true);
    try {
      if (editRoomType === 'private') {
        const token = await firebaseUser.getIdToken();
        const res = await fetch('/api/rooms/set-password', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ roomId: activeRoom.id, password: editRoomPassword.trim() }),
        });
        if (!res.ok) {
          showToast('Could not save room password.', 'error');
          return;
        }
        await updateDoc(doc(db, 'rooms', activeRoom.id), {
          roomType: 'private',
          hasPassword: true,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
        wsSend({
          type: 'room:settings:update',
          roomType: 'private',
          password: editRoomPassword.trim(),
        });
        setActiveRoom((prev) => (prev ? { ...prev, roomType: 'private', hasPassword: true } : prev));
        setEditRoomPassword('');
        showToast('Room is now private and password protected!', 'success');
      } else {
        await updateDoc(doc(db, 'rooms', activeRoom.id), {
          roomType: 'public',
          hasPassword: false,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
        wsSend({ type: 'room:settings:update', roomType: 'public' });
        setActiveRoom((prev) => (prev ? { ...prev, roomType: 'public', hasPassword: false } : prev));
        setEditRoomPassword('');
        showToast('Room is now public.', 'success');
      }
    } catch {
      showToast('Failed to update room privacy.', 'error');
    } finally {
      setSavingPrivacy(false);
    }
  };

  const toggleRoomMode = async (nextMode: RoomMode) => {
    if (!activeRoom || activeRoom.hostId !== firebaseUser?.uid) return;
    wsSend({ type: 'room:settings:update', roomMode: nextMode });
    if (nextMode === 'live') enableMedia('cam');
    try {
      await updateDoc(doc(db, 'rooms', activeRoom.id), {
        roomMode: nextMode,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // ignore
    }
    showToast(
      nextMode === 'live' ? 'Switched to Live Camera mode.' : 'Switched to Party Voice mode.',
      'success'
    );
  };

  const saveRoomInfo = async () => {
    if (!activeRoom) return;
    const cleanTitle = editRoomTitle.trim().slice(0, 100);
    const cleanPhoto = editRoomPhoto.trim().slice(0, 600);
    if (cleanTitle.length < 2) {
      showToast('Room name must be at least 2 characters.', 'error');
      return;
    }
    setSavingRoomInfo(true);
    wsSend({ type: 'room:settings:update', title: cleanTitle, hostPhoto: cleanPhoto });
    setActiveRoom((prev) => (prev ? { ...prev, title: cleanTitle, hostPhoto: cleanPhoto } : prev));
    try {
      if (activeRoom.hostId === firebaseUser?.uid) {
        await updateDoc(doc(db, 'rooms', activeRoom.id), {
          title: cleanTitle,
          hostPhoto: cleanPhoto,
          updatedAt: serverTimestamp(),
        });
      }
      showToast('Room name & DP updated live!', 'success');
    } catch {
      showToast('Room updated for live session.', 'info');
    } finally {
      setSavingRoomInfo(false);
    }
  };

  const handleUploadRoomDp = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please select a valid image file.', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('Image must be smaller than 5 MB.', 'error');
      return;
    }
    setUploadingRoomDp(true);
    try {
      const token = await firebaseUser.getIdToken();
      const buf = await file.arrayBuffer();
      const res = await fetch('/api/media/upload-image', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': file.type || 'image/jpeg',
        },
        body: buf,
      });
      const data = await res.json().catch(() => ({}));
      const uploadedUrl = String(data.imageUrl || data.url || '');
      if (!res.ok || !uploadedUrl) {
        showToast(data.error || 'Could not upload Room DP.', 'error');
        return;
      }
      setEditRoomPhoto(uploadedUrl.slice(0, 600));
      showToast('Room DP uploaded! Tap Save to apply.', 'success');
    } catch {
      showToast('Upload failed. Please try again.', 'error');
    } finally {
      setUploadingRoomDp(false);
      if (roomDpFileRef.current) roomDpFileRef.current.value = '';
    }
  };

  const toggleLockAllSeats = (locked: boolean) => {
    wsSend({ type: 'room:settings:update', lockAllSeats: locked });
    showToast(locked ? 'All guest mics locked.' : 'All mics unlocked.', 'info');
  };

  const toggleSeatLock = (seatIndex: number, locked: boolean) => {
    wsSend({ type: 'room:seat:lock', seatIndex, locked });
    showToast(
      locked ? `Mic #${seatIndex + 1} locked.` : `Mic #${seatIndex + 1} unlocked.`,
      'info'
    );
  };

  const startPkBattle = (e: React.FormEvent) => {
    e.preventDefault();
    const opp = pkOpponentInput.trim() || 'Rival Host';
    wsSend({ type: 'room:pk:update', action: 'start', opponentName: opp });
    setShowPkModal(false);
    setPkOpponentInput('');
    showToast(`PK Live Battle started vs ${opp}!`, 'success');
  };

  const endPkBattle = () => {
    wsSend({ type: 'room:pk:update', action: 'end' });
    showToast('PK Live Battle ended.', 'info');
  };

  const sendRoomChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoom || !firebaseUser || !profileDoc || !chatInput.trim()) return;
    const text = chatInput.trim().slice(0, 400);
    setChatInput('');
    const msgId = makeSafeId('rmsg');
    wsSend({
      type: 'room:chat',
      id: msgId,
      text,
      level: profileDoc.level ?? 0,
      isCoinSeller: Boolean(profileDoc.isCoinSeller),
      sellerLabel: profileDoc.sellerLabel || 'COIN SELLER',
    });
    try {
      await setDoc(doc(db, 'rooms', activeRoom.id, 'messages', msgId), {
        senderId: firebaseUser.uid,
        senderName: profileDoc.fullName,
        text,
        kind: 'chat',
        createdAt: serverTimestamp(),
      });
    } catch {
      // live socket already delivered
    }
  };

  if (activeRoom) {
    const isHost = activeRoom.hostId === firebaseUser?.uid;
    const isMod = isHost || Boolean(roomState?.moderators?.includes(firebaseUser?.uid || ''));
    const currentMode: RoomMode = roomState?.roomMode || activeRoom.roomMode || 'party';
    const currentSeatCount = roomState?.maxSeats || activeRoom.maxSeats || 12;
    const viewerCount = roomState?.viewerCount || activeRoom.viewerCount || 1;
    const participantFrame = (uid: string | null) =>
      roomState?.participants?.find((p) => p.uid === uid)?.frame || '';
    const hostShortId = activeRoom.hostId.slice(0, 8).toUpperCase();

    const lockedSeats = roomState?.lockedSeats || [];
    const pkState = roomState?.pkState;
    const pkRemainingSec = pkState?.active
      ? Math.max(0, Math.floor((pkState.endsAt - pkNow) / 1000))
      : 0;
    const pkTotal = (pkState?.hostScore || 0) + (pkState?.opponentScore || 0);
    const pkHostPct =
      pkTotal > 0 ? Math.min(88, Math.max(12, Math.round(((pkState?.hostScore || 0) / pkTotal) * 100))) : 50;

    const roomSettingsModal = showRoomSettings && isMod && (
      <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="w-full max-w-sm max-h-[88vh] overflow-y-auto rounded-3xl bg-[#19102e] border border-white/15 p-5 text-white space-y-4 shadow-2xl">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div>
              <h3 className="font-display text-base font-bold text-white">Party Room Settings</h3>
              <p className="text-[11px] text-slate-400">Room ID: {activeRoom.id.slice(-8).toUpperCase()}</p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                title="Copy Room ID"
                onClick={() => {
                  navigator.clipboard?.writeText(activeRoom.id);
                  showToast('Room ID copied!', 'success');
                }}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
              >
                <Copy className="w-4 h-4 text-amber-300" />
              </button>
              <button
                type="button"
                onClick={() => setShowRoomSettings(false)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Room Name & DP Upload / Change */}
          <div className="space-y-3 rounded-2xl bg-white/5 border border-white/10 p-3.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Room Name
              </label>
              <input
                value={editRoomTitle}
                onChange={(e) => setEditRoomTitle(e.target.value)}
                maxLength={100}
                placeholder="Enter room name"
                className="w-full h-10 px-3 rounded-xl bg-black/40 border border-white/15 text-xs text-white focus:outline-none focus:ring-2 focus:ring-pink-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1.5">
                Room DP / Cover Photo
              </label>
              <div className="flex items-center gap-2.5">
                <img
                  src={editRoomPhoto || activeRoom.hostPhoto || EDITORIAL_IMAGES.portraits[0]}
                  alt="Room DP preview"
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-xl object-cover ring-2 ring-amber-300/60 shrink-0"
                />
                <div className="flex-1 min-w-0 space-y-1.5">
                  <input
                    ref={roomDpFileRef}
                    type="file"
                    accept="image/*"
                    onChange={handleUploadRoomDp}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingRoomDp}
                    onClick={() => roomDpFileRef.current?.click()}
                    className="w-full h-8 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Upload className="w-3.5 h-3.5 text-amber-300" />
                    {uploadingRoomDp ? 'Uploading...' : 'Upload Photo'}
                  </button>
                  <input
                    value={editRoomPhoto}
                    onChange={(e) => setEditRoomPhoto(e.target.value)}
                    maxLength={600}
                    placeholder="Or paste image URL"
                    className="w-full h-8 px-2.5 rounded-lg bg-black/40 border border-white/15 text-[11px] text-white focus:outline-none focus:ring-2 focus:ring-pink-500"
                  />
                </div>
              </div>
              <div className="mt-2 flex items-center gap-1.5 overflow-x-auto pb-1">
                {[
                  ...EDITORIAL_IMAGES.portraits.slice(0, 4),
                  EDITORIAL_IMAGES.roomBackdrop,
                ].map((url, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setEditRoomPhoto(url)}
                    className={`w-9 h-9 rounded-lg overflow-hidden shrink-0 border-2 cursor-pointer ${
                      editRoomPhoto === url ? 'border-amber-400' : 'border-transparent opacity-80 hover:opacity-100'
                    }`}
                  >
                    <img src={url} alt={`Preset ${idx + 1}`} className="w-full h-full object-cover" />
                  </button>
                ))}
                {profileDoc?.photoURL && (
                  <button
                    type="button"
                    onClick={() => setEditRoomPhoto(profileDoc.photoURL || '')}
                    className="px-2 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-semibold shrink-0 cursor-pointer"
                  >
                    My DP
                  </button>
                )}
              </div>
            </div>

            <button
              type="button"
              disabled={savingRoomInfo}
              onClick={saveRoomInfo}
              className="w-full h-10 rounded-xl bg-gradient-to-r from-pink-600 to-purple-600 text-xs font-bold disabled:opacity-60 cursor-pointer"
            >
              {savingRoomInfo ? 'Saving...' : 'Save Room Name & DP'}
            </button>
          </div>

          {/* Party Mic Layout & Lock All Controls */}
          {currentMode === 'party' && (
            <div className="space-y-3">
              {isHost && (
                <div>
                  <p className="text-xs font-semibold text-slate-300 mb-2">
                    Party Voice Mic Seats
                  </p>
                  <div className="grid grid-cols-4 gap-2">
                    {([8, 10, 12, 14] as const).map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => updateMicSeats(cnt)}
                        className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                          currentSeatCount === cnt
                            ? 'bg-gradient-to-r from-blue-600 to-purple-600 border-transparent text-white'
                            : 'bg-white/5 border-white/15 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        {cnt}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <p className="text-xs font-semibold text-slate-300 mb-2">Mic Lock Controls</p>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => toggleLockAllSeats(true)}
                    className="py-2.5 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Lock All Mics
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleLockAllSeats(false)}
                    className="py-2.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    Unlock All
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Room Theme Selector */}
          {isHost && (
            <div>
              <p className="text-xs font-semibold text-slate-300 mb-2">Room Theme</p>
              <div className="grid grid-cols-4 gap-2">
                {(
                  [
                    ['velvet', 'Velvet', 'from-[#4a1a7a] to-[#1a0b38]'],
                    ['royal', 'Royal', 'from-[#162d85] to-[#0c1238]'],
                    ['twilight', 'Twilight', 'from-[#142047] to-[#2c1963]'],
                    ['rose', 'Rose', 'from-[#6b1a51] to-[#2b1044]'],
                  ] as const
                ).map(([tKey, tLabel, grad]) => (
                  <button
                    key={tKey}
                    type="button"
                    onClick={() => updateRoomTheme(tKey)}
                    className={`rounded-xl p-1.5 border text-center cursor-pointer transition-all ${
                      editRoomTheme === tKey
                        ? 'border-amber-400 ring-1 ring-amber-400/60 scale-[1.03]'
                        : 'border-white/15 opacity-80 hover:opacity-100'
                    }`}
                  >
                    <div className={`h-6 w-full rounded-lg bg-gradient-to-br ${grad} mb-1`} />
                    <span className="text-[10px] font-bold text-white">{tLabel}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Private Room Lock & Password */}
          {isHost && (
            <div className="space-y-2.5 rounded-2xl bg-white/5 border border-white/10 p-3.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-amber-300" />
                  Room Privacy Lock
                </p>
                <span
                  className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase ${
                    editRoomType === 'private'
                      ? 'bg-amber-500/25 text-amber-200 border border-amber-400/40'
                      : 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                  }`}
                >
                  {editRoomType === 'private' ? 'Private' : 'Public'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setEditRoomType('public')}
                  className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                    editRoomType === 'public'
                      ? 'bg-emerald-600/80 border-emerald-300 text-white'
                      : 'bg-white/5 border-white/15 text-slate-300'
                  }`}
                >
                  Public Room
                </button>
                <button
                  type="button"
                  onClick={() => setEditRoomType('private')}
                  className={`py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                    editRoomType === 'private'
                      ? 'bg-amber-500 text-slate-950 border-amber-300'
                      : 'bg-white/5 border-white/15 text-slate-300'
                  }`}
                >
                  Private Lock
                </button>
              </div>
              {editRoomType === 'private' && (
                <input
                  type="password"
                  value={editRoomPassword}
                  onChange={(e) => setEditRoomPassword(e.target.value)}
                  maxLength={64}
                  placeholder="Set new password (min 4 chars)"
                  className="w-full h-9 px-3 rounded-xl bg-black/40 border border-white/15 text-xs text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
              )}
              <button
                type="button"
                disabled={savingPrivacy}
                onClick={saveRoomPrivacy}
                className="w-full h-9 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold text-white cursor-pointer disabled:opacity-60"
              >
                {savingPrivacy ? 'Saving Privacy...' : 'Save Privacy Settings'}
              </button>
            </div>
          )}

          {isHost && (
            <div>
              <p className="text-xs font-semibold text-slate-300 mb-2">Room Broadcast Mode</p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => toggleRoomMode('party')}
                  className={`py-2.5 rounded-xl text-xs font-bold border cursor-pointer ${
                    currentMode === 'party'
                      ? 'bg-purple-600 border-transparent text-white'
                      : 'bg-white/5 border-white/15 text-slate-300'
                  }`}
                >
                  Party Voice
                </button>
                <button
                  type="button"
                  onClick={() => toggleRoomMode('live')}
                  className={`py-2.5 rounded-xl text-xs font-bold border cursor-pointer ${
                    currentMode === 'live'
                      ? 'bg-pink-600 border-transparent text-white'
                      : 'bg-white/5 border-white/15 text-slate-300'
                  }`}
                >
                  Live Camera
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setShowRoomSettings(false);
              setShowMembersSheet(true);
            }}
            className="w-full h-10 rounded-xl bg-sky-500/20 border border-sky-400/40 hover:bg-sky-500/30 text-xs font-bold text-sky-100 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Shield className="w-4 h-4 text-sky-300" />
            Set / Remove Admin &amp; Manage Members
          </button>

          <button
            type="button"
            onClick={() => setShowRoomSettings(false)}
            className="w-full h-10 rounded-xl bg-white text-slate-950 text-xs font-bold cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    );

    const exitChoiceModal = showExitModal && (
      <div
        className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        onClick={() => setShowExitModal(false)}
      >
        <div
          className="w-full max-w-xs rounded-3xl bg-[#19102e] border border-white/15 p-5 text-white space-y-3 shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="text-center">
            <h3 className="font-display text-base font-bold">Leave Room</h3>
            <p className="mt-1 text-xs text-slate-300">
              {isHost
                ? 'Keep your room open live for listeners, or end it for everyone?'
                : 'Are you sure you want to exit this room?'}
            </p>
          </div>
          <div className="space-y-2 pt-1">
            <button
              type="button"
              onClick={() => leaveActiveRoom(false)}
              className="w-full h-11 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white text-xs font-bold cursor-pointer shadow"
            >
              {isHost ? 'Keep Room Live' : 'Exit Room'}
            </button>
            {isHost && (
              <button
                type="button"
                onClick={() => leaveActiveRoom(true)}
                className="w-full h-11 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer shadow"
              >
                End Room for Everyone
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowExitModal(false)}
              className="w-full h-10 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    );

    const membersModal = showMembersSheet && isMod && (
      <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
        <div className="w-full sm:max-w-md max-h-[78vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#19102e] border border-white/15 p-5 text-white">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display text-base font-bold flex items-center gap-2">
              <Users className="w-4 h-4 text-sky-400" />
              Room Members ({roomState?.participants.length || 0})
            </h3>
            <button
              type="button"
              onClick={() => setShowMembersSheet(false)}
              className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="overflow-y-auto space-y-2 pr-1">
            {(roomState?.participants || []).map((p) => {
              const isTargetHost = p.uid === activeRoom.hostId;
              const isTargetMod = Boolean(roomState?.moderators?.includes(p.uid));
              const isTargetMuted = Boolean(roomState?.mutedUsers?.includes(p.uid));
              const isMe = p.uid === firebaseUser?.uid;
              return (
                <div
                  key={p.uid}
                  className="flex items-center justify-between gap-2 rounded-2xl bg-white/5 border border-white/10 px-3 py-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar src={p.photoURL} name={p.name} size="sm" frameId={p.frame} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold text-white truncate max-w-[115px]">
                          {p.name}
                        </span>
                        {isTargetHost && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[8px] font-extrabold uppercase">
                            Host
                          </span>
                        )}
                        {!isTargetHost && isTargetMod && (
                          <span className="px-1.5 py-0.5 rounded bg-sky-500 text-white text-[8px] font-extrabold uppercase">
                            Admin
                          </span>
                        )}
                        {p.isCoinSeller && (
                          <span className="px-1.5 py-0.5 rounded bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 text-[8px] font-extrabold uppercase">
                            {p.sellerLabel || 'SELLER'}
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400 font-mono">
                        Lv.{p.level ?? 0} {isTargetMuted ? '· Muted' : ''}
                      </span>
                    </div>
                  </div>
                  {!isTargetHost && !isMe && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        title={isTargetMuted ? 'Unmute User' : 'Mute User'}
                        onClick={() =>
                          wsSend({
                            type: 'room:mod:action',
                            action: isTargetMuted ? 'unmute' : 'mute',
                            targetUid: p.uid,
                          })
                        }
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
                          isTargetMuted
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                            : 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                        }`}
                      >
                        {isTargetMuted ? <Mic className="w-3 h-3" /> : <MicOff className="w-3 h-3" />}
                        {isTargetMuted ? 'Unmute' : 'Mute'}
                      </button>
                      {isHost && (
                        <button
                          type="button"
                          title={isTargetMod ? 'Remove Room Admin' : 'Set Room Admin'}
                          onClick={() =>
                            wsSend({
                              type: 'room:mod:action',
                              action: isTargetMod ? 'demote_mod' : 'promote_mod',
                              targetUid: p.uid,
                            })
                          }
                          className={`p-1.5 rounded-lg cursor-pointer ${
                            isTargetMod
                              ? 'bg-sky-500 text-white'
                              : 'bg-white/10 text-sky-300 hover:bg-white/20'
                          }`}
                        >
                          {isTargetMod ? <UserCheck className="w-3.5 h-3.5" /> : <Shield className="w-3.5 h-3.5" />}
                        </button>
                      )}
                      <button
                        type="button"
                        title="Kick User"
                        onClick={() =>
                          wsSend({ type: 'room:mod:action', action: 'kick', targetUid: p.uid })
                        }
                        className="p-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-600 text-rose-300 hover:text-white cursor-pointer"
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );

    const pkModal = showPkModal && isMod && (
      <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="w-full max-w-xs rounded-3xl bg-[#19102e] border border-pink-400/35 p-5 text-white space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-bold flex items-center gap-2">
              <Swords className="w-5 h-5 text-pink-400" />
              Start Live PK Battle
            </h3>
            <button
              type="button"
              onClick={() => setShowPkModal(false)}
              className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <form onSubmit={startPkBattle} className="space-y-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Rival Host Name
              </label>
              <input
                value={pkOpponentInput}
                onChange={(e) => setPkOpponentInput(e.target.value)}
                maxLength={40}
                placeholder="e.g. Ayesha Live"
                className="w-full h-10 px-3 rounded-xl bg-black/40 border border-white/15 text-xs text-white focus:outline-none focus:ring-2 focus:ring-pink-500"
              />
            </div>
            <p className="text-[11px] text-slate-400">
              Starts a 5-minute live PK scoreboard. Every gift sent in this room adds points to your PK bar!
            </p>
            <button
              type="submit"
              className="w-full h-10 rounded-xl bg-gradient-to-r from-pink-600 via-fuchsia-600 to-blue-600 text-xs font-bold cursor-pointer"
            >
              Launch 5-Min PK Battle
            </button>
          </form>
        </div>
      </div>
    );

    const seatActionModal = seatActionTarget && isMod && (
      <div
        className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        onClick={() => setSeatActionTarget(null)}
      >
        <div
          className="w-full sm:max-w-xs rounded-t-3xl sm:rounded-3xl bg-[#19102e] border border-white/15 p-5 text-white space-y-2.5"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between pb-1">
            <h4 className="font-display text-sm font-bold">
              {seatActionTarget.uid
                ? seatActionTarget.name
                : `Mic Seat #${seatActionTarget.index + 1}`}
            </h4>
            <button
              type="button"
              onClick={() => setSeatActionTarget(null)}
              className="w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {!seatActionTarget.uid ? (
            <>
              <button
                type="button"
                onClick={() => {
                  wsSend({ type: 'room:seat:take', seatIndex: seatActionTarget.index });
                  setSeatActionTarget(null);
                }}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 text-xs font-bold cursor-pointer"
              >
                Sit on Mic #{seatActionTarget.index + 1}
              </button>
              <button
                type="button"
                onClick={() => {
                  const isCurrentlyLocked = lockedSeats.includes(seatActionTarget.index);
                  toggleSeatLock(seatActionTarget.index, !isCurrentlyLocked);
                  setSeatActionTarget(null);
                }}
                className="w-full py-2.5 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {lockedSeats.includes(seatActionTarget.index) ? (
                  <>
                    <Unlock className="w-4 h-4" /> Unlock Mic #{seatActionTarget.index + 1}
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" /> Lock Mic #{seatActionTarget.index + 1}
                  </>
                )}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  const p = roomState?.participants?.find((x) => x.uid === seatActionTarget.uid);
                  setProfileCardTarget({
                    uid: seatActionTarget.uid!,
                    name: seatActionTarget.name,
                    photoURL: seatActionTarget.photoURL || p?.photoURL,
                    frame: p?.frame,
                    level: p?.level,
                    isCoinSeller: p?.isCoinSeller,
                    sellerLabel: p?.sellerLabel,
                  });
                  setSeatActionTarget(null);
                }}
                className="w-full py-2.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Users className="w-4 h-4" /> View Profile
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenGift({
                    uid: seatActionTarget.uid!,
                    name: seatActionTarget.name,
                    roomId: activeRoom.id,
                  });
                  setSeatActionTarget(null);
                }}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-pink-600 to-amber-500 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Gift className="w-4 h-4" /> Send Gift
              </button>
              {seatActionTarget.uid === firebaseUser?.uid && seatActionTarget.role !== 'host' && (
                <button
                  type="button"
                  onClick={() => {
                    wsSend({ type: 'room:seat:leave' });
                    setSeatActionTarget(null);
                  }}
                  className="w-full py-2.5 rounded-xl bg-white/10 text-xs font-bold cursor-pointer"
                >
                  Leave Mic Seat
                </button>
              )}
              {seatActionTarget.uid !== activeRoom.hostId &&
                seatActionTarget.uid !== firebaseUser?.uid && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const isM = Boolean(roomState?.mutedUsers?.includes(seatActionTarget.uid!));
                        wsSend({
                          type: 'room:mod:action',
                          action: isM ? 'unmute' : 'mute',
                          targetUid: seatActionTarget.uid,
                        });
                        setSeatActionTarget(null);
                      }}
                      className="w-full py-2.5 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {roomState?.mutedUsers?.includes(seatActionTarget.uid) ? (
                        <>
                          <Mic className="w-4 h-4" /> Unmute User
                        </>
                      ) : (
                        <>
                          <MicOff className="w-4 h-4" /> Mute User
                        </>
                      )}
                    </button>
                    {isHost && (
                      <button
                        type="button"
                        onClick={() => {
                          const isA = Boolean(roomState?.moderators?.includes(seatActionTarget.uid!));
                          wsSend({
                            type: 'room:mod:action',
                            action: isA ? 'demote_mod' : 'promote_mod',
                            targetUid: seatActionTarget.uid,
                          });
                          setSeatActionTarget(null);
                        }}
                        className="w-full py-2.5 rounded-xl bg-sky-500/20 border border-sky-400/40 text-sky-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Shield className="w-4 h-4" />
                        {roomState?.moderators?.includes(seatActionTarget.uid)
                          ? 'Remove Room Admin'
                          : 'Set as Room Admin'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        wsSend({
                          type: 'room:mod:action',
                          action: 'kick',
                          targetUid: seatActionTarget.uid,
                        });
                        setSeatActionTarget(null);
                      }}
                      className="w-full py-2.5 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <UserMinus className="w-4 h-4" /> Kick from Room
                    </button>
                  </>
                )}
            </>
          )}
        </div>
      </div>
    );

    // FULL-SCREEN LIVE CAMERA ROOM (Matches user's reference screenshot)
    if (currentMode === 'live') {
      return (
        <div className="fixed inset-0 z-40 md:relative md:inset-auto md:mx-auto md:max-w-[440px] md:h-[84vh] md:min-h-[620px] md:rounded-3xl overflow-hidden bg-black text-white shadow-2xl md:border md:border-white/15">
          {/* Full-bleed live camera feed / host portrait backdrop */}
          <img
            src={activeRoom.hostPhoto || EDITORIAL_IMAGES.portraits[0]}
            alt={activeRoom.title}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-55 blur-sm scale-105"
          />
          <video
            ref={localVideoRef}
            autoPlay
            playsInline
            muted
            className={`absolute inset-0 w-full h-full object-cover transition-opacity ${
              facing === 'user' ? '-scale-x-100' : ''
            } ${camActive ? 'opacity-100' : 'opacity-0'}`}
          />
          {/* Subtle dark top & bottom vignette for legible overlays */}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/55 via-transparent to-black/75" />

          {/* Prompt overlay when camera is not active yet */}
          {!camActive && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center px-6 text-center pointer-events-none">
              <div className="pointer-events-auto rounded-3xl bg-black/50 backdrop-blur-md border border-white/15 p-5 max-w-xs">
                <Video className="w-9 h-9 text-pink-400 mx-auto mb-2" />
                <p className="text-sm font-bold text-white">
                  {isHost ? 'Start Your Live Camera' : 'Live Camera Room'}
                </p>
                <p className="mt-1 text-[11px] text-white/75">
                  {isHost
                    ? 'Turn on your camera to go live with full-screen video & chat.'
                    : `Connected to ${activeRoom.hostName}'s live broadcast.`}
                </p>
                <button
                  type="button"
                  onClick={() => enableMedia('cam')}
                  className="mt-3 w-full py-2.5 rounded-xl bg-gradient-to-r from-pink-600 via-purple-600 to-blue-600 text-xs font-bold cursor-pointer"
                >
                  {isHost ? 'Turn On Camera' : 'Join With Camera'}
                </button>
              </div>
            </div>
          )}

          {/* Equipped Store Entry Effect Banner */}
          {entryBanner && (
            <div className="absolute top-24 left-0 right-0 z-30 pointer-events-none flex justify-center px-4">
              <div
                className={`animate-entry-banner px-4 py-2 rounded-2xl bg-gradient-to-r ${entryBanner.gradient} text-white shadow-2xl border border-white/30 flex items-center gap-2.5`}
              >
                <Avatar src="" name={entryBanner.name} size="sm" frameId={entryBanner.frameId} />
                <div>
                  <p className="text-xs font-bold">{entryBanner.name} entered</p>
                  <p className="text-[10px] text-white/90">{entryBanner.entryName}</p>
                </div>
              </div>
            </div>
          )}

          {/* Floating Reactions */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden z-20">
            {reactions.map((r) => (
              <span
                key={r.id}
                style={{ left: `${r.left}%` }}
                className="animate-float-reaction absolute bottom-24 text-3xl select-none"
              >
                {r.emoji}
              </span>
            ))}
          </div>

          {/* TOP OVERLAY BAR */}
          <div className="relative z-20 px-3 pt-3 flex items-start justify-between gap-2">
            {/* Top-left: Host pill + sub-badges */}
            <div className="space-y-1.5 min-w-0">
              <div className="inline-flex items-center gap-2 rounded-full bg-black/45 backdrop-blur-md pl-1 pr-1.5 py-1 max-w-full border border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    if (isMod) {
                      setShowRoomSettings(true);
                      return;
                    }
                    const p = roomState?.participants?.find((x) => x.uid === activeRoom.hostId);
                    setProfileCardTarget({
                      uid: activeRoom.hostId,
                      name: activeRoom.hostName,
                      photoURL: activeRoom.hostPhoto || p?.photoURL,
                      frame: p?.frame,
                      level: p?.level,
                      isCoinSeller: p?.isCoinSeller,
                      sellerLabel: p?.sellerLabel,
                    });
                  }}
                  title={isMod ? 'Tap Room DP for Settings' : activeRoom.hostName}
                  className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
                >
                  <Avatar
                    src={activeRoom.hostPhoto}
                    name={activeRoom.hostName}
                    size="sm"
                    frameId={participantFrame(activeRoom.hostId)}
                  />
                  <div className="min-w-0 pr-1">
                    <p className="text-xs font-bold text-white leading-tight truncate max-w-[110px]">
                      {activeRoom.hostName}
                    </p>
                    <p className="text-[10px] text-white/75 font-mono leading-tight">
                      ID:{hostShortId}
                    </p>
                  </div>
                </button>
                {!isHost ? (
                  <button
                    type="button"
                    aria-label="Follow Host"
                    onClick={async () => {
                      await toggleFollow(activeRoom.hostId, activeRoom.hostName, isFollowingHost);
                      setIsFollowingHost((v) => !v);
                    }}
                    className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                      isFollowingHost
                        ? 'bg-white/20 text-white'
                        : 'bg-gradient-to-br from-purple-500 to-fuchsia-500 text-white'
                    }`}
                  >
                    <Plus className={`w-4 h-4 ${isFollowingHost ? 'rotate-45' : ''} transition-transform`} />
                  </button>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-rose-600 text-[9px] font-bold uppercase tracking-wide shrink-0">
                    Live
                  </span>
                )}
              </div>

              {/* Sub-row: bag/store, flame heat, trophy weekly/timer, PK button, Members */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  aria-label="Store"
                  onClick={() => onNavigate?.('store')}
                  className="w-6 h-6 rounded-full bg-black/45 backdrop-blur-md flex items-center justify-center text-white/90 border border-white/10 cursor-pointer"
                >
                  <ShoppingBag className="w-3 h-3" />
                </button>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/45 backdrop-blur-md text-[10px] font-semibold font-mono tabular-nums border border-white/10">
                  <Flame className="w-3 h-3 text-orange-400 fill-orange-400" />
                  {viewerCount + (activeRoom.totalGiftCoins || 0)}
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/45 backdrop-blur-md text-[10px] font-semibold font-mono tabular-nums border border-white/10">
                  <Trophy className="w-3 h-3 text-amber-300" />
                  {formatLiveTime(liveSeconds)}
                </span>
                {isMod && (
                  <button
                    type="button"
                    onClick={() => setShowPkModal(true)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-pink-600 to-blue-600 text-[10px] font-extrabold text-white shadow cursor-pointer"
                  >
                    <Swords className="w-3 h-3" />
                    PK
                  </button>
                )}
                {isMod && (
                  <button
                    type="button"
                    onClick={() => setShowMembersSheet(true)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/55 border border-white/20 text-[10px] font-semibold text-white cursor-pointer"
                  >
                    <Users className="w-3 h-3 text-sky-300" />
                    Mod
                  </button>
                )}
              </div>
            </div>

            {/* Top-right: viewer avatars, count pill, close X */}
            <div className="flex items-center gap-1.5 shrink-0">
              <div className="flex items-center -space-x-2">
                {(roomState?.participants || []).slice(0, 3).map((p) => (
                  <button
                    key={p.uid}
                    type="button"
                    aria-label={p.name}
                    onClick={() =>
                      setProfileCardTarget({
                        uid: p.uid,
                        name: p.name,
                        photoURL: p.photoURL,
                        frame: p.frame,
                        level: p.level,
                        isCoinSeller: p.isCoinSeller,
                        sellerLabel: p.sellerLabel,
                      })
                    }
                    className="ring-1 ring-black/60 rounded-full cursor-pointer"
                  >
                    <Avatar src={p.photoURL} name={p.name} size="sm" />
                  </button>
                ))}
              </div>
              <span className="px-2 py-1 rounded-full bg-black/45 backdrop-blur-md text-[11px] font-mono font-semibold tabular-nums border border-white/10">
                {viewerCount}
              </span>
              <button
                type="button"
                aria-label={isHost ? 'End or Keep Live' : 'Leave Live'}
                onClick={() => setShowExitModal(true)}
                className="w-8 h-8 rounded-full bg-black/45 backdrop-blur-md hover:bg-black/65 flex items-center justify-center border border-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* LIVE PK BATTLE SCORE BAR */}
          {pkState?.active && (
            <div className="relative z-20 mx-3 mt-2 rounded-2xl bg-black/60 backdrop-blur-md border border-white/20 p-2.5 shadow-xl">
              <div className="flex items-center justify-between text-[10px] font-bold mb-1.5">
                <span className="text-pink-300 truncate max-w-[38%]">{activeRoom.hostName}</span>
                <span className="px-2 py-0.5 rounded-full bg-gradient-to-r from-pink-600 to-blue-600 font-mono tabular-nums text-[10px] flex items-center gap-1">
                  <Swords className="w-3 h-3" />
                  PK {Math.floor(pkRemainingSec / 60)}:{String(pkRemainingSec % 60).padStart(2, '0')}
                </span>
                <span className="text-sky-300 truncate max-w-[38%] text-right">
                  {pkState.opponentName}
                </span>
              </div>
              <div className="h-3.5 w-full rounded-full overflow-hidden flex bg-slate-900 border border-white/15">
                <div
                  className="bg-gradient-to-r from-pink-600 to-rose-400 transition-all duration-300 flex items-center pl-2 text-[9px] font-mono font-extrabold text-white"
                  style={{ width: `${pkHostPct}%` }}
                >
                  {pkState.hostScore.toLocaleString()}
                </div>
                <div
                  className="bg-gradient-to-r from-sky-400 to-blue-600 transition-all duration-300 flex items-center justify-end pr-2 text-[9px] font-mono font-extrabold text-white flex-1"
                >
                  {pkState.opponentScore.toLocaleString()}
                </div>
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onOpenGift({
                      uid: activeRoom.hostId,
                      name: activeRoom.hostName,
                      roomId: activeRoom.id,
                    })
                  }
                  className="text-[10px] font-bold text-amber-300 hover:underline cursor-pointer"
                >
                  Send Gift to Boost PK
                </button>
                {isMod && (
                  <button
                    type="button"
                    onClick={endPkBattle}
                    className="px-2 py-0.5 rounded-full bg-rose-600/80 hover:bg-rose-600 text-[9px] font-bold text-white cursor-pointer"
                  >
                    End PK
                  </button>
                )}
              </div>
            </div>
          )}

          {/* BOTTOM OVERLAY: Floating chat + mini promo card + dock */}
          <div className="absolute bottom-0 left-0 right-0 z-20 px-3 pb-3 pt-6 flex flex-col gap-2.5">
            <div className="flex items-end justify-between gap-2">
              {/* Floating Chat Messages (Bottom-Left) */}
              <div className="flex-1 max-w-[74%] max-h-[34vh] overflow-y-auto space-y-1.5 pr-1">
                {chatItems.length === 0 ? (
                  <div className="inline-block rounded-2xl bg-black/40 backdrop-blur-sm px-3 py-1.5 text-[11px] text-white/90">
                    <span className="font-semibold text-amber-300">HUMSAFAR: </span>
                    Welcome to the live room! Say hi below.
                  </div>
                ) : (
                  chatItems.slice(-25).map((m) => {
                    if (m.kind === 'join') {
                      return (
                        <div
                          key={m.id}
                          className="inline-flex items-center gap-1.5 rounded-full bg-black/45 backdrop-blur-sm px-2.5 py-1 text-[11px] text-white/90"
                        >
                          <span className="px-1.5 py-0.5 rounded-full bg-emerald-500 text-[9px] font-bold text-white leading-none">
                            ★ 1
                          </span>
                          <span className="font-semibold text-sky-300">{m.senderName}</span>
                          <span className="text-white/80">joined</span>
                        </div>
                      );
                    }
                    if (m.kind === 'gift') {
                      return (
                        <div
                          key={m.id}
                          className="rounded-2xl bg-gradient-to-r from-amber-500/75 to-pink-600/75 backdrop-blur-sm px-3 py-1.5 text-[11px] text-white shadow"
                        >
                          <span className="font-bold">{m.senderName} </span>
                          <span>{m.text}</span>
                        </div>
                      );
                    }
                    return (
                      <div key={m.id} className="flex flex-col items-start gap-0.5">
                        <div className="rounded-2xl bg-black/45 backdrop-blur-sm px-2.5 py-1.5 text-[11px] leading-snug text-white inline-flex items-center flex-wrap gap-1.5">
                          {m.isCoinSeller && (
                            <span className="px-1.5 py-0.5 rounded bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 text-[8px] font-extrabold uppercase tracking-wide leading-none">
                              {m.sellerLabel || 'COIN SELLER'}
                            </span>
                          )}
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[9px] font-bold leading-none ${getLevelBadgeClasses(
                              m.senderLevel ?? 0
                            )}`}
                          >
                            Lv.{m.senderLevel ?? 0}
                          </span>
                          <span className="font-semibold text-pink-300">{m.senderName}:</span>
                          <span>{m.text}</span>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Right-side compact promo / flip cam column */}
              <div className="flex flex-col items-end gap-2 shrink-0">
                {camActive && (
                  <button
                    type="button"
                    aria-label="Flip Camera"
                    onClick={flipCamera}
                    className="w-9 h-9 rounded-full bg-black/50 backdrop-blur-md border border-white/15 flex items-center justify-center text-white cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate?.('store')}
                  className="w-[74px] h-[88px] rounded-xl overflow-hidden relative border border-white/25 bg-gradient-to-br from-purple-700 via-pink-600 to-amber-500 p-2 flex flex-col justify-end text-left shadow-lg cursor-pointer"
                >
                  <Crown className="w-5 h-5 text-amber-200 mb-auto" />
                  <p className="text-[10px] font-bold leading-tight text-white">VIP &amp; Frames</p>
                  <p className="text-[9px] text-white/85">Open Store</p>
                </button>
              </div>
            </div>

            {/* Bottom Action Dock matching screenshot */}
            <div className="flex items-center gap-2 pt-1 pb-safe">
              <button
                type="button"
                aria-label="Room Menu"
                onClick={() => setShowLiveMenu((v) => !v)}
                className="w-10 h-10 rounded-full bg-black/45 backdrop-blur-md border border-white/15 flex items-center justify-center text-white shrink-0 cursor-pointer"
              >
                <LayoutGrid className="w-5 h-5" />
              </button>

              <form onSubmit={sendRoomChat} className="flex-1 flex items-center gap-1.5 min-w-0">
                <input
                  ref={chatInputRef}
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Hi..."
                  maxLength={400}
                  className="w-full h-10 px-4 rounded-full bg-black/45 backdrop-blur-md border border-white/15 text-xs text-white placeholder-white/75 focus:outline-none focus:ring-2 focus:ring-pink-500/60"
                />
                {chatInput.trim() && (
                  <button
                    type="submit"
                    aria-label="Send"
                    className="w-9 h-9 rounded-full bg-pink-600 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                )}
              </form>

              {/* Host Audio Voice Mic Toggle so live host can speak clearly */}
              <button
                type="button"
                aria-label={micActive ? 'Mute Voice' : 'Unmute Voice'}
                onClick={() => enableMedia('mic')}
                className={`w-10 h-10 rounded-full backdrop-blur-md border flex items-center justify-center shrink-0 cursor-pointer ${
                  micActive
                    ? 'bg-emerald-500/80 border-emerald-300/70 text-white'
                    : 'bg-black/45 border-white/15 text-white'
                }`}
              >
                {micActive ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
              </button>

              <button
                type="button"
                aria-label="Room Games"
                title="Teen Patti, Rocket Crash & Fruit Party"
                onClick={() => setShowGames(true)}
                className="w-10 h-10 rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 border border-emerald-300/60 flex items-center justify-center text-white shadow shrink-0 cursor-pointer"
              >
                <Gamepad2 className="w-5 h-5" />
              </button>

              <button
                type="button"
                aria-label="Wallet Coins"
                onClick={() => onNavigate?.('wallet')}
                className="w-10 h-10 rounded-full bg-amber-500/30 backdrop-blur-md border border-amber-300/60 flex items-center justify-center text-amber-300 shrink-0 cursor-pointer"
              >
                <Coins className="w-5 h-5" />
              </button>

              <button
                type="button"
                aria-label="Gift Box"
                onClick={() =>
                  onOpenGift({
                    uid: activeRoom.hostId,
                    name: activeRoom.hostName,
                    roomId: activeRoom.id,
                  })
                }
                className="w-10 h-10 rounded-full bg-gradient-to-br from-amber-400 via-orange-500 to-pink-500 flex items-center justify-center text-white shadow-lg shrink-0 cursor-pointer"
              >
                <Gift className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Quick Tools Sheet (Flip Camera, Mic, Cam, Room Settings, Report) */}
          {showLiveMenu && (
            <div
              className="absolute inset-0 z-30 bg-black/50 flex items-end"
              onClick={() => setShowLiveMenu(false)}
            >
              <div
                className="w-full rounded-t-3xl bg-[#19102e] border-t border-white/15 p-5 space-y-3"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between">
                  <h4 className="font-display text-sm font-bold text-white">Live Controls</h4>
                  <button
                    type="button"
                    onClick={() => setShowLiveMenu(false)}
                    className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-2.5 text-center text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      enableMedia('mic');
                      setShowLiveMenu(false);
                    }}
                    className="p-2.5 rounded-2xl bg-white/10 flex flex-col items-center gap-1 cursor-pointer"
                  >
                    {micActive ? <Mic className="w-5 h-5 text-emerald-400" /> : <MicOff className="w-5 h-5 text-slate-300" />}
                    <span>{micActive ? 'Mute' : 'Mic On'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      enableMedia('cam');
                      setShowLiveMenu(false);
                    }}
                    className="p-2.5 rounded-2xl bg-white/10 flex flex-col items-center gap-1 cursor-pointer"
                  >
                    {camActive ? <Video className="w-5 h-5 text-pink-400" /> : <VideoOff className="w-5 h-5 text-slate-300" />}
                    <span>{camActive ? 'Cam Off' : 'Cam On'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      flipCamera();
                      setShowLiveMenu(false);
                    }}
                    className="p-2.5 rounded-2xl bg-white/10 flex flex-col items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-5 h-5 text-sky-400" />
                    <span>Flip Cam</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(window.location.href);
                      showToast('Room invite link copied.', 'success');
                      setShowLiveMenu(false);
                    }}
                    className="p-2.5 rounded-2xl bg-white/10 flex flex-col items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-5 h-5 text-purple-300" />
                    <span>Share</span>
                  </button>
                  {isMod && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowLiveMenu(false);
                        setShowMembersSheet(true);
                      }}
                      className="p-2.5 rounded-2xl bg-sky-600/35 border border-sky-400/40 flex flex-col items-center gap-1 cursor-pointer"
                    >
                      <Users className="w-5 h-5 text-sky-200" />
                      <span>Members</span>
                    </button>
                  )}
                  {isMod && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowLiveMenu(false);
                        setShowRoomSettings(true);
                      }}
                      className="p-2.5 rounded-2xl bg-purple-600/40 border border-purple-400/40 flex flex-col items-center gap-1 cursor-pointer"
                    >
                      <Settings className="w-5 h-5 text-purple-200" />
                      <span>Settings</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setShowLiveMenu(false);
                      onOpenDailyCheckIn?.();
                    }}
                    className="p-2.5 rounded-2xl bg-amber-500/20 border border-amber-400/35 flex flex-col items-center gap-1 cursor-pointer"
                  >
                    <CalendarCheck className="w-5 h-5 text-amber-300" />
                    <span>Check-In</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowLiveMenu(false);
                      onOpenReport({ roomId: activeRoom.id, label: activeRoom.title });
                    }}
                    className="p-2.5 rounded-2xl bg-white/10 flex flex-col items-center gap-1 cursor-pointer"
                  >
                    <Flag className="w-5 h-5 text-rose-400" />
                    <span>Report</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {roomSettingsModal}
          {membersModal}
          {pkModal}
          {exitChoiceModal}
          {showGames && <RoomGamesModal onClose={() => setShowGames(false)} />}
          {profileCardTarget && (
            <RoomProfileCard
              targetUid={profileCardTarget.uid}
              fallbackName={profileCardTarget.name}
              fallbackPhoto={profileCardTarget.photoURL}
              fallbackFrame={profileCardTarget.frame}
              fallbackLevel={profileCardTarget.level}
              fallbackIsSeller={profileCardTarget.isCoinSeller}
              fallbackSellerLabel={profileCardTarget.sellerLabel}
              onClose={() => setProfileCardTarget(null)}
              onSendGift={(peer) => {
                setProfileCardTarget(null);
                onOpenGift({ uid: peer.uid, name: peer.name, roomId: activeRoom.id });
              }}
              onOpenChat={
                onOpenChat
                  ? (peer) => {
                      setProfileCardTarget(null);
                      onOpenChat(peer);
                    }
                  : undefined
              }
              onOpenStore={() => {
                setProfileCardTarget(null);
                onNavigate?.('store');
              }}
            />
          )}
          {remoteAudioStreams.map(({ uid, stream }) => (
            <RemoteAudioTrack key={uid} stream={stream} muted={speakerMuted} />
          ))}
        </div>
      );
    }

    // PARTY VOICE ROOM (Matches user's reference screenshot: Owner Mic #1 + 4-col grid of 12/14 mics)
    const seats = roomState?.seats || [];
    const ownerSeat = seats[0] || {
      index: 0,
      uid: activeRoom.hostId,
      name: activeRoom.hostName,
      photoURL: activeRoom.hostPhoto || '',
      muted: false,
      role: 'host' as const,
    };
    const otherSeats = seats.slice(1);
    const myLevelProgress = getLevelProgress(profileDoc?.xpCoins ?? 0);

    const renderOrnateMicBadge = (size: 'lg' | 'md') => {
      const box = size === 'lg' ? 'w-16 h-16' : 'w-12 h-12';
      const imgW = size === 'lg' ? 'w-[76px]' : 'w-[58px]';
      return (
        <div className={`${box} relative overflow-visible flex items-center justify-center`}>
          <img
            src="/assets/aistudio/file_0000000066c0920b90a85d1ed493c5fa_958ed4d0.png"
            alt="Mic seat"
            className={`${imgW} h-auto max-w-none -translate-y-[2%] pointer-events-none select-none drop-shadow-[0_0_12px_rgba(245,158,11,0.6)]`}
          />
        </div>
      );
    };

    return (
      <div
        dir="ltr"
        className="fixed inset-0 z-40 md:relative md:inset-auto md:mx-auto md:max-w-[440px] md:h-[86vh] md:min-h-[660px] md:rounded-3xl overflow-hidden bg-[#160726] text-white flex flex-col shadow-2xl md:border md:border-white/15 text-left"
      >
        {/* Warm Festive Full-Bleed Backdrop */}
        <img
          src={EDITORIAL_IMAGES.roomBackdrop}
          alt={activeRoom.title}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-70"
        />
        <div
          className={`absolute inset-0 bg-gradient-to-b ${
            THEME_OVERLAYS[roomState?.theme || activeRoom.theme || 'velvet']
          }`}
        />

        {/* Equipped Store Entry Effect Banner */}
        {entryBanner && (
          <div className="absolute top-20 left-0 right-0 z-30 pointer-events-none flex justify-center px-4">
            <div
              className={`animate-entry-banner px-4 py-2 rounded-2xl bg-gradient-to-r ${entryBanner.gradient} text-white shadow-2xl border border-white/30 flex items-center gap-2.5`}
            >
              <Avatar src="" name={entryBanner.name} size="sm" frameId={entryBanner.frameId} />
              <div>
                <p className="text-xs font-bold">{entryBanner.name} entered</p>
                <p className="text-[10px] text-white/90">{entryBanner.entryName}</p>
              </div>
            </div>
          </div>
        )}

        {/* Floating Reactions */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden z-20">
          {reactions.map((r) => (
            <span
              key={r.id}
              style={{ left: `${r.left}%` }}
              className="animate-float-reaction absolute bottom-24 text-3xl select-none"
            >
              {r.emoji}
            </span>
          ))}
        </div>

        {/* TOP HEADER: Room Thumbnail + Title + ID + Count | Exit Pill */}
        <div className="relative z-10 px-3 pt-3 pb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (isMod) {
                  setShowRoomSettings(true);
                } else {
                  setProfileCardTarget({
                    uid: activeRoom.hostId,
                    name: activeRoom.hostName,
                    photoURL: activeRoom.hostPhoto,
                  });
                }
              }}
              title={isMod ? 'Tap Room DP to open Room Settings' : activeRoom.title}
              className="relative shrink-0 rounded-xl cursor-pointer focus:outline-none focus:ring-2 focus:ring-amber-300"
            >
              <img
                src={activeRoom.hostPhoto || EDITORIAL_IMAGES.portraits[0]}
                alt={activeRoom.title}
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-xl object-cover ring-1 ring-amber-300/60"
              />
              {isMod && (
                <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shadow">
                  <Settings className="w-2.5 h-2.5" />
                </span>
              )}
            </button>
            <div className="min-w-0">
              <h2 className="font-display text-sm font-bold text-white leading-tight truncate max-w-[190px]">
                {activeRoom.title}
              </h2>
              <div className="flex items-center gap-2 mt-0.5 text-[11px] text-amber-100/90 font-mono tabular-nums">
                <span>ID: {hostShortId}</span>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-black/45 border border-white/10 text-[10px]">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  <Users className="w-3 h-3 text-amber-300" />
                  {viewerCount}
                </span>
                {(roomState?.hasPassword || activeRoom.hasPassword) && (
                  <Lock className="w-3 h-3 text-amber-300" />
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowExitModal(true)}
            className="px-3 py-1.5 rounded-full bg-[#381322]/90 hover:bg-rose-700 border border-rose-300/25 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Power className="w-3.5 h-3.5" />
            {isHost ? 'End' : 'Exit'}
          </button>
        </div>

        {/* SUB-HEADER PILLS: Trophy Gift Coins | Room Tasks */}
        <div className="relative z-10 px-3 pb-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() =>
              onOpenGift({
                uid: activeRoom.hostId,
                name: activeRoom.hostName,
                roomId: activeRoom.id,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/45 border border-amber-300/30 text-[11px] font-bold text-amber-200 tabular-nums cursor-pointer"
          >
            <Trophy className="w-3.5 h-3.5 text-amber-400" />
            {(activeRoom.totalGiftCoins || 0).toLocaleString()}
            <span className="text-white/60">›</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (onOpenDailyCheckIn) {
                onOpenDailyCheckIn();
              } else {
                showToast('Daily Check-In is ready on the Home & Live tabs!', 'info');
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#4a216b]/85 border border-fuchsia-300/35 text-[11px] font-semibold text-white cursor-pointer"
          >
            <CalendarCheck className="w-3.5 h-3.5 text-amber-300" />
            Daily Check-In
          </button>
        </div>

        {/* MAIN STAGE: Centered Owner Mic #1 + 4-Col Mic Grid */}
        <div className="relative z-10 flex-1 overflow-y-auto px-3 pb-2 flex flex-col gap-3">
          {/* Optional live camera strip when user enables camera inside Party Room */}
          {camActive && (
            <div className="relative rounded-2xl overflow-hidden bg-black border border-pink-400/40 aspect-video max-h-40 w-full shrink-0">
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              <div className="absolute top-2 left-2 flex items-center gap-1.5">
                <span className="px-2 py-0.5 rounded-md bg-rose-600 text-[10px] font-bold font-mono">
                  LIVE {formatLiveTime(liveSeconds)}
                </span>
                <button
                  type="button"
                  onClick={flipCamera}
                  className="w-7 h-7 rounded-md bg-black/60 flex items-center justify-center cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Symmetrical 4-Column Mic Seat Grid (Topmost Owner Mic removed per user request) */}
          <div className="grid grid-cols-4 gap-x-2 gap-y-3.5 pt-2">
            {seats.map((seat) => {
              const isLocked = lockedSeats.includes(seat.index);
              const isFirstSeat = seat.index === 0;
              return (
                <button
                  key={seat.index}
                  type="button"
                  onClick={() => {
                    if (isMod) {
                      setSeatActionTarget(seat);
                      return;
                    }
                    if (!seat.uid) {
                      if (isLocked) {
                        showToast('This mic seat is locked by the host.', 'error');
                        return;
                      }
                      wsSend({ type: 'room:seat:take', seatIndex: seat.index });
                    } else if (seat.uid === firebaseUser?.uid && seat.role !== 'host') {
                      wsSend({ type: 'room:seat:leave' });
                    } else {
                      const p = roomState?.participants?.find((x) => x.uid === seat.uid);
                      setProfileCardTarget({
                        uid: seat.uid,
                        name: seat.name,
                        photoURL: seat.photoURL || p?.photoURL,
                        frame: p?.frame,
                        level: p?.level,
                        isCoinSeller: p?.isCoinSeller,
                        sellerLabel: p?.sellerLabel,
                      });
                    }
                  }}
                  className="flex flex-col items-center text-center gap-1 cursor-pointer"
                >
                  {seat.uid ? (
                    <div className="relative">
                      <div
                        className={`rounded-full transition-shadow ${
                          (seat.uid === firebaseUser?.uid && micActive) ||
                          speakingUids.has(seat.uid)
                            ? 'ring-2 ring-emerald-400 shadow-[0_0_16px_rgba(52,211,153,0.75)]'
                            : ''
                        }`}
                      >
                        <Avatar
                          src={seat.photoURL}
                          name={seat.name}
                          size="md"
                          frameId={participantFrame(seat.uid)}
                        />
                      </div>
                      {seat.uid === activeRoom.hostId && !seat.muted && (
                        <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shadow">
                          <Crown className="w-2.5 h-2.5" />
                        </span>
                      )}
                      {seat.muted && (
                        <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-rose-600 border border-white flex items-center justify-center">
                          <MicOff className="w-2.5 h-2.5 text-white" />
                        </span>
                      )}
                    </div>
                  ) : isLocked ? (
                    <div className="w-12 h-12 rounded-full p-[2px] bg-gradient-to-br from-amber-300/70 to-slate-600/80 flex items-center justify-center">
                      <div className="w-full h-full rounded-full bg-[#201336]/90 flex items-center justify-center ring-1 ring-amber-200/30">
                        <Lock className="w-5 h-5 text-amber-300" />
                      </div>
                    </div>
                  ) : (
                    renderOrnateMicBadge('md')
                  )}
                  <span
                    className={`text-[10px] font-medium truncate w-full drop-shadow ${
                      seat.uid === activeRoom.hostId ? 'text-amber-200 font-semibold' : 'text-white/95'
                    }`}
                  >
                    {seat.uid ? seat.name : isLocked ? 'Locked' : isFirstSeat ? 'Host' : `Mic ${seat.index + 1}`}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Floating Lower Stage: Welcome + Notice + [Lv.X] Chat Bubbles + Right Mini Stack */}
          <div className="mt-auto pt-2 flex items-end justify-between gap-2">
            <div className="flex-1 min-w-0 space-y-1.5 max-h-[190px] overflow-y-auto pr-1">
              {/* Welcome Card */}
              <div className="rounded-xl bg-black/50 backdrop-blur-sm border border-white/10 px-2.5 py-1.5 text-[10px] text-emerald-200 leading-snug">
                Welcome to <span className="font-bold text-amber-300">HUMSAFAR</span>! Respect everyone &amp; enjoy live voice chats.
              </div>

              {/* Golden Notice Card */}
              <div className="rounded-xl bg-amber-900/50 backdrop-blur-sm border border-amber-400/35 px-2.5 py-1.5 text-[10px] text-amber-100 leading-snug">
                <span className="font-bold text-amber-300">Notice: </span>
                Enjoy live voice chat ({currentSeatCount} mics), gifts, and friendly conversations.
              </div>

              {/* Live Chat Feed with [Lv.0–Lv.100] Badges */}
              {chatItems.slice(-20).map((m) => {
                if (m.kind === 'gift') {
                  return (
                    <div
                      key={m.id}
                      className="rounded-full bg-gradient-to-r from-amber-500/80 to-pink-600/80 px-2.5 py-1 text-[10px] text-white font-medium inline-flex items-center gap-1 flex-wrap"
                    >
                      <Gift className="w-3 h-3 shrink-0" />
                      <span className="font-bold">{m.senderName}</span>
                      <span>{m.text}</span>
                    </div>
                  );
                }
                if (m.kind === 'join') {
                  return (
                    <div
                      key={m.id}
                      className="rounded-full bg-black/45 px-2.5 py-1 text-[10px] text-sky-200 inline-flex items-center gap-1.5"
                    >
                      <span className="font-semibold text-amber-300">{m.senderName}</span>
                      <span>joined the room</span>
                    </div>
                  );
                }
                return (
                  <div
                    key={m.id}
                    className="rounded-full bg-black/55 backdrop-blur-sm px-2.5 py-1 text-[11px] text-white inline-flex items-center gap-1.5 max-w-full flex-wrap"
                  >
                    {m.isCoinSeller && (
                      <span className="px-1.5 py-0.5 rounded bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 text-[8px] font-extrabold uppercase tracking-wide leading-none shrink-0">
                        {m.sellerLabel || 'COIN SELLER'}
                      </span>
                    )}
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold leading-none shrink-0 ${getLevelBadgeClasses(
                        m.senderLevel ?? 0
                      )}`}
                    >
                      Lv.{m.senderLevel ?? 0}
                    </span>
                    <span className="font-bold text-amber-300 shrink-0">{m.senderName}:</span>
                    <span className="break-words">{m.text}</span>
                  </div>
                );
              })}
              <div ref={chatEndRef} />
            </div>

            {/* Right Mini Stack: Weekly | Level Progress | Rank */}
            <div className="shrink-0 flex flex-col items-center gap-2 w-[66px]">
              <button
                type="button"
                onClick={() => onNavigate?.('store')}
                className="w-full rounded-xl overflow-hidden bg-gradient-to-br from-indigo-900 via-purple-700 to-fuchsia-600 border border-amber-300/40 p-1.5 text-center shadow cursor-pointer"
              >
                <Crown className="w-4 h-4 text-amber-300 mx-auto" />
                <span className="block text-[9px] font-extrabold tracking-wide text-white mt-0.5">
                  WEEKLY
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate?.('profile')}
                className="w-full rounded-xl bg-white/90 text-slate-900 border border-amber-200 p-1.5 text-center shadow cursor-pointer"
                title="Sending gifts levels up your ID from Lv.0 to Lv.100"
              >
                <span className="block text-[10px] font-extrabold text-purple-700">
                  Lv.{myLevelProgress.level}
                </span>
                <div className="mt-1 h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-amber-500 to-pink-500 rounded-full"
                    style={{ width: `${myLevelProgress.pct}%` }}
                  />
                </div>
                <span className="block text-[8px] font-semibold text-slate-600 mt-0.5">
                  {myLevelProgress.pct}% XP
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  showToast(
                    `Top gift total in this room: ${(activeRoom.totalGiftCoins || 0).toLocaleString()} coins`,
                    'info'
                  )
                }
                className="w-full rounded-xl bg-[#2a1647]/90 border border-purple-400/35 p-1.5 text-center shadow cursor-pointer"
              >
                <Trophy className="w-4 h-4 text-amber-400 mx-auto" />
                <span className="block text-[9px] font-bold text-white mt-0.5">Rank</span>
              </button>
            </div>
          </div>

          {/* Moderation strip for Host / Co-hosts */}
          {isMod && roomState && roomState.participants.length > 1 && (
            <div className="rounded-xl bg-black/45 border border-white/10 px-2.5 py-2">
              <div className="flex flex-wrap gap-1.5">
                {roomState.participants
                  .filter((p) => p.uid !== activeRoom.hostId && p.uid !== firebaseUser?.uid)
                  .slice(0, 8)
                  .map((p) => (
                    <div
                      key={p.uid}
                      className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 text-[10px]"
                    >
                      <span className="truncate max-w-[70px]">{p.name}</span>
                      <button
                        type="button"
                        onClick={() =>
                          wsSend({
                            type: 'room:mod:action',
                            action: roomState.mutedUsers.includes(p.uid) ? 'unmute' : 'mute',
                            targetUid: p.uid,
                          })
                        }
                        className="text-amber-300 cursor-pointer"
                      >
                        <MicOff className="w-2.5 h-2.5" />
                      </button>
                      {isHost && (
                        <button
                          type="button"
                          title={
                            roomState.moderators.includes(p.uid)
                              ? 'Remove Room Admin'
                              : 'Set Room Admin'
                          }
                          onClick={() =>
                            wsSend({
                              type: 'room:mod:action',
                              action: roomState.moderators.includes(p.uid)
                                ? 'demote_mod'
                                : 'promote_mod',
                              targetUid: p.uid,
                            })
                          }
                          className={`cursor-pointer ${
                            roomState.moderators.includes(p.uid)
                              ? 'text-emerald-300'
                              : 'text-sky-300'
                          }`}
                        >
                          <Shield className="w-2.5 h-2.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        title="Kick User"
                        onClick={() =>
                          wsSend({ type: 'room:mod:action', action: 'kick', targetUid: p.uid })
                        }
                        className="text-rose-400 cursor-pointer"
                      >
                        <UserMinus className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>

        {/* Emoji Quick Picker Popover */}
        {showEmojiPicker && (
          <div className="relative z-20 mx-3 mb-1.5 px-3 py-2 rounded-2xl bg-[#22123c]/95 border border-white/15 flex items-center justify-around">
            {QUICK_REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => {
                  wsSend({ type: 'room:reaction', emoji });
                  setShowEmojiPicker(false);
                }}
                className="text-2xl hover:scale-125 transition-transform cursor-pointer"
              >
                {emoji}
              </button>
            ))}
          </div>
        )}

        {/* BOTTOM DOCK matching screenshot: Speaker | Mic | Emoji | Say som... + Send | Envelope | Gift | Controls */}
        <div className="relative z-20 px-2.5 py-2.5 bg-[#0e071a]/95 border-t border-white/10 flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Speaker"
            onClick={() => setSpeakerMuted((v) => !v)}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 cursor-pointer"
          >
            {speakerMuted ? (
              <VolumeX className="w-4 h-4 text-rose-400" />
            ) : (
              <Volume2 className="w-4 h-4 text-white" />
            )}
          </button>

          <button
            type="button"
            aria-label="Mic"
            onClick={() => enableMedia('mic')}
            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer ${
              micActive ? 'bg-emerald-500 text-white' : 'bg-white/10 text-slate-200'
            }`}
          >
            {micActive ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          </button>

          <button
            type="button"
            aria-label="Emoji"
            onClick={() => setShowEmojiPicker((v) => !v)}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <Smile className="w-4 h-4 text-amber-200" />
          </button>

          <form
            onSubmit={sendRoomChat}
            className="flex-1 min-w-0 h-9 rounded-full bg-white/10 border border-white/15 flex items-center pl-3 pr-1 gap-1"
          >
            <input
              ref={chatInputRef}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Say som..."
              maxLength={400}
              className="flex-1 min-w-0 bg-transparent text-xs text-white placeholder-white/60 focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Send"
              className="w-7 h-7 rounded-full hover:bg-white/15 flex items-center justify-center text-amber-300 shrink-0 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>

          <button
            type="button"
            aria-label="Quick Reaction"
            onClick={() => wsSend({ type: 'room:reaction', emoji: '❤️' })}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <Mail className="w-4 h-4 text-white" />
          </button>

          <button
            type="button"
            aria-label="Room Games"
            title="Teen Patti, Rocket Crash & Fruit Party"
            onClick={() => setShowGames(true)}
            className="w-10 h-10 rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 border border-emerald-300/60 flex items-center justify-center text-white shadow shrink-0 cursor-pointer"
          >
            <Gamepad2 className="w-5 h-5" />
          </button>

          <button
            type="button"
            aria-label="Gift Box"
            onClick={() =>
              onOpenGift({
                uid: activeRoom.hostId,
                name: activeRoom.hostName,
                roomId: activeRoom.id,
              })
            }
            className="w-10 h-10 rounded-full bg-gradient-to-br from-pink-500 via-fuchsia-500 to-rose-500 flex items-center justify-center text-white shadow-[0_0_14px_rgba(236,72,153,0.65)] shrink-0 cursor-pointer"
          >
            <Gift className="w-5 h-5" />
          </button>

          <button
            type="button"
            aria-label="Controls"
            onClick={() => setShowLiveMenu((v) => !v)}
            className="w-10 h-10 rounded-full bg-gradient-to-br from-amber-300 via-amber-400 to-orange-500 flex items-center justify-center text-slate-950 shadow shrink-0 cursor-pointer"
          >
            <Settings className="w-5 h-5" />
          </button>
        </div>

        {/* Party Controls Sheet */}
        {showLiveMenu && (
          <div
            className="absolute inset-0 z-30 bg-black/55 flex items-end"
            onClick={() => setShowLiveMenu(false)}
          >
            <div
              className="w-full rounded-t-3xl bg-[#19102e] border-t border-white/15 p-5 space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h4 className="font-display text-sm font-bold text-white">Room Controls</h4>
                <button
                  type="button"
                  onClick={() => setShowLiveMenu(false)}
                  className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-4 gap-2 text-center text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    enableMedia('cam');
                    setShowLiveMenu(false);
                  }}
                  className="p-2.5 rounded-2xl bg-white/10 flex flex-col items-center gap-1 cursor-pointer"
                >
                  {camActive ? <Video className="w-5 h-5 text-pink-400" /> : <VideoOff className="w-5 h-5 text-slate-300" />}
                  <span>{camActive ? 'Cam Off' : 'Camera'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(window.location.href);
                    showToast('Room invite link copied.', 'success');
                    setShowLiveMenu(false);
                  }}
                  className="p-2.5 rounded-2xl bg-white/10 flex flex-col items-center gap-1 cursor-pointer"
                >
                  <Copy className="w-5 h-5 text-purple-300" />
                  <span>Share</span>
                </button>
                {isMod && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowLiveMenu(false);
                      setShowMembersSheet(true);
                    }}
                    className="p-2.5 rounded-2xl bg-sky-600/35 border border-sky-400/40 flex flex-col items-center gap-1 cursor-pointer"
                  >
                    <Users className="w-5 h-5 text-sky-200" />
                    <span>Members</span>
                  </button>
                )}
                {isMod && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowLiveMenu(false);
                      setShowRoomSettings(true);
                    }}
                    className="p-2.5 rounded-2xl bg-purple-600/40 border border-purple-400/40 flex flex-col items-center gap-1 cursor-pointer"
                  >
                    <Settings className="w-5 h-5 text-amber-300" />
                    <span>Room Info</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowLiveMenu(false);
                    onOpenDailyCheckIn?.();
                  }}
                  className="p-2.5 rounded-2xl bg-amber-500/20 border border-amber-400/35 flex flex-col items-center gap-1 cursor-pointer"
                >
                  <CalendarCheck className="w-5 h-5 text-amber-300" />
                  <span>Check-In</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowLiveMenu(false);
                    onOpenReport({ roomId: activeRoom.id, label: activeRoom.title });
                  }}
                  className="p-2.5 rounded-2xl bg-white/10 flex flex-col items-center gap-1 cursor-pointer"
                >
                  <Flag className="w-5 h-5 text-rose-400" />
                  <span>Report</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {roomSettingsModal}
        {membersModal}
        {seatActionModal}
        {exitChoiceModal}
        {showGames && <RoomGamesModal onClose={() => setShowGames(false)} />}
        {profileCardTarget && (
          <RoomProfileCard
            targetUid={profileCardTarget.uid}
            fallbackName={profileCardTarget.name}
            fallbackPhoto={profileCardTarget.photoURL}
            fallbackFrame={profileCardTarget.frame}
            fallbackLevel={profileCardTarget.level}
            fallbackIsSeller={profileCardTarget.isCoinSeller}
            fallbackSellerLabel={profileCardTarget.sellerLabel}
            onClose={() => setProfileCardTarget(null)}
            onSendGift={(peer) => {
              setProfileCardTarget(null);
              onOpenGift({ uid: peer.uid, name: peer.name, roomId: activeRoom.id });
            }}
            onOpenChat={
              onOpenChat
                ? (peer) => {
                    setProfileCardTarget(null);
                    onOpenChat(peer);
                  }
                : undefined
            }
            onOpenStore={() => {
              setProfileCardTarget(null);
              onNavigate?.('store');
            }}
          />
        )}
        {remoteAudioStreams.map(({ uid, stream }) => (
          <RemoteAudioTrack key={uid} stream={stream} muted={speakerMuted} />
        ))}
      </div>
    );
  }

  const displayedRooms = rooms.filter((r) => {
    if (listFilter === 'party') return r.roomMode !== 'live';
    if (listFilter === 'live') return r.roomMode === 'live';
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 pt-1">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">Live Room</h1>
          <p className="text-xs text-slate-400">
            {myOwnedRoom
              ? 'Tap Go Live to enter your room directly.'
              : 'Create your room once and tap Go Live anytime.'}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            aria-label="Daily Check-In"
            onClick={() => onOpenDailyCheckIn?.()}
            className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 flex items-center justify-center shadow cursor-pointer shrink-0"
          >
            <CalendarCheck className="w-5 h-5" />
          </button>
          {myOwnedRoom ? (
            <button
              type="button"
              onClick={() => enterMyOwnedRoom(myOwnedRoom)}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-pink-600 via-purple-600 to-indigo-600 text-white text-xs font-bold flex items-center gap-2 shadow cursor-pointer"
            >
              <Video className="w-4 h-4" />
              Go Live
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setRoomMode('party');
                setCategory('Party Chat');
                setShowCreate(true);
              }}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-pink-600 via-purple-600 to-indigo-600 text-white text-xs font-bold flex items-center gap-2 shadow cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create Room
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        {(
          [
            ['all', 'All Rooms'],
            ['party', 'Party Voice'],
            ['live', 'Live Camera'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setListFilter(key)}
            className={`px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
              listFilter === key
                ? 'bg-gradient-to-r from-blue-600 via-purple-600 to-pink-600 text-white'
                : 'bg-[#1a1130] text-slate-300 border border-white/10'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-52 rounded-2xl bg-white/5 animate-pulse" />
          ))}
        </div>
      ) : displayedRooms.length === 0 ? (
        <div className="rounded-3xl bg-[#160e2a] border border-white/10 p-10 text-center">
          <p className="text-base font-semibold text-white">No live rooms open right now</p>
          <p className="text-xs text-slate-400 mt-1">
            Launch a Party Voice Room (12/14 mics) or a Live Camera Room with broadcast timer.
          </p>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="mt-4 px-5 py-2.5 rounded-xl bg-gradient-to-r from-pink-600 to-purple-600 text-white text-xs font-bold cursor-pointer"
          >
            Create First Room
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {displayedRooms.map((room, idx) => (
            <button
              key={room.id}
              type="button"
              onClick={() => joinRoom(room)}
              className="text-left rounded-2xl overflow-hidden bg-[#1a1130] border border-white/10 group cursor-pointer"
            >
              <div className="relative aspect-[4/5]">
                <img
                  src={
                    room.hostPhoto ||
                    EDITORIAL_IMAGES.portraits[idx % EDITORIAL_IMAGES.portraits.length]
                  }
                  alt={room.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                />
                <div className={`absolute inset-0 bg-gradient-to-t ${THEME_OVERLAYS[room.theme || 'velvet']}`} />
                <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between text-[10px] font-semibold">
                  <span className="px-2 py-0.5 rounded-md bg-black/60 text-white flex items-center gap-1">
                    {room.hasPassword && <Lock className="w-3 h-3" />}
                    {room.roomMode === 'live' ? 'Live Cam' : `${room.maxSeats || 12} Mics`}
                  </span>
                  <span className="text-slate-200 tabular-nums">{room.viewerCount} watching</span>
                </div>
                <div className="absolute bottom-3 left-3 right-3">
                  <h3 className="font-display text-sm font-bold text-white truncate">
                    {room.title}
                  </h3>
                  <p className="text-[11px] text-slate-300 truncate">{room.hostName}</p>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Create Room Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#19102e] text-white rounded-3xl w-full max-w-md p-6 border border-white/15 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">Start a Room</h3>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateRoom} className="mt-4 space-y-4">
              {/* Mode selector */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setRoomMode('party')}
                  className={`p-3 rounded-2xl border text-left cursor-pointer ${
                    roomMode === 'party'
                      ? 'bg-purple-600/35 border-purple-400 text-white'
                      : 'bg-white/5 border-white/10 text-slate-300'
                  }`}
                >
                  <Mic className="w-5 h-5 text-sky-400 mb-1" />
                  <p className="text-xs font-bold">Party Voice Room</p>
                  <p className="text-[10px] text-slate-300">12 or 14 mic seats</p>
                </button>
                <button
                  type="button"
                  onClick={() => setRoomMode('live')}
                  className={`p-3 rounded-2xl border text-left cursor-pointer ${
                    roomMode === 'live'
                      ? 'bg-pink-600/35 border-pink-400 text-white'
                      : 'bg-white/5 border-white/10 text-slate-300'
                  }`}
                >
                  <Video className="w-5 h-5 text-pink-400 mb-1" />
                  <p className="text-xs font-bold">Live Camera Room</p>
                  <p className="text-[10px] text-slate-300">Live video &amp; timer</p>
                </button>
              </div>

              {/* Live Camera Preview & Setup when creating a Live Room */}
              {roomMode === 'live' && (
                <div className="rounded-2xl bg-black/50 border border-pink-400/30 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-pink-200 flex items-center gap-1.5">
                      <Camera className="w-4 h-4 text-pink-400" />
                      Camera Setup
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                        previewCamOn
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                          : 'bg-white/10 text-slate-300'
                      }`}
                    >
                      {previewCamOn ? 'Camera Ready' : 'Preview Off'}
                    </span>
                  </div>

                  <div className="relative rounded-xl overflow-hidden bg-black aspect-video flex items-center justify-center border border-white/10">
                    <video
                      ref={previewVideoRef}
                      autoPlay
                      playsInline
                      muted
                      className={`w-full h-full object-cover ${
                        facing === 'user' ? '-scale-x-100' : ''
                      } ${previewCamOn ? '' : 'opacity-0'}`}
                    />
                    {!previewCamOn && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-3">
                        <Video className="w-7 h-7 text-pink-400 mb-1" />
                        <p className="text-[11px] text-slate-300">
                          {previewError || 'Tap below to test & open your camera before going live.'}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => (previewCamOn ? stopPreviewCam() : startPreviewCam(facing))}
                      className={`flex-1 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                        previewCamOn
                          ? 'bg-rose-600/80 hover:bg-rose-600 text-white'
                          : 'bg-gradient-to-r from-pink-600 to-purple-600 text-white'
                      }`}
                    >
                      {previewCamOn ? 'Turn Off Preview' : 'Open Camera Preview'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = facing === 'user' ? 'environment' : 'user';
                        setFacing(next);
                        if (previewCamOn) startPreviewCam(next);
                      }}
                      className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      {facing === 'user' ? 'Front' : 'Rear'}
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs text-slate-300 mb-1">Room Title</label>
                <input
                  required
                  minLength={2}
                  maxLength={100}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Midnight Hangout Lounge"
                  className="w-full h-11 px-3.5 rounded-xl bg-white/10 border border-white/15 text-sm text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-[#241840] border border-white/15 text-xs text-white"
                  >
                    <option>Party Chat</option>
                    <option>PK Battle</option>
                    <option>Music &amp; Chill</option>
                    <option>Dating Lounge</option>
                  </select>
                </div>
                {roomMode === 'party' ? (
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Mic Seats</label>
                    <select
                      value={maxSeats}
                      onChange={(e) => setMaxSeats(Number(e.target.value) as 8 | 10 | 12 | 14)}
                      className="w-full h-10 px-3 rounded-xl bg-[#241840] border border-white/15 text-xs text-white"
                    >
                      <option value={8}>8 Mics</option>
                      <option value={10}>10 Mics</option>
                      <option value={12}>12 Mics</option>
                      <option value={14}>14 Mics</option>
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Theme</label>
                    <select
                      value={theme}
                      onChange={(e) => setTheme(e.target.value as RoomTheme)}
                      className="w-full h-10 px-3 rounded-xl bg-[#241840] border border-white/15 text-xs text-white"
                    >
                      <option value="velvet">Velvet Purple</option>
                      <option value="royal">Royal Blue</option>
                      <option value="rose">Rose Gold</option>
                      <option value="twilight">Twilight</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Privacy</label>
                  <select
                    value={roomType}
                    onChange={(e) => setRoomType(e.target.value as 'public' | 'private')}
                    className="w-full h-10 px-3 rounded-xl bg-[#241840] border border-white/15 text-xs text-white"
                  >
                    <option value="public">Public</option>
                    <option value="private">Private (Password)</option>
                  </select>
                </div>
                {roomType === 'private' && (
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Password</label>
                    <input
                      type="password"
                      required
                      minLength={4}
                      maxLength={64}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-white/10 border border-white/15 text-xs text-white"
                    />
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={creating}
                className="w-full h-11 rounded-xl bg-gradient-to-r from-pink-600 via-purple-600 to-blue-600 text-white text-sm font-bold disabled:opacity-60 cursor-pointer"
              >
                {creating ? 'Launching...' : roomMode === 'live' ? 'Start Live Camera' : 'Start Party Room'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Password Modal */}
      {pwdRoom && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#19102e] text-white rounded-3xl w-full max-w-sm p-6 border border-white/15">
            <h3 className="font-display text-lg font-bold">Enter Room Password</h3>
            <p className="mt-1 text-xs text-slate-400">{pwdRoom.title}</p>
            <input
              type="password"
              value={pwdInput}
              onChange={(e) => setPwdInput(e.target.value)}
              placeholder="Password"
              className="mt-4 w-full h-11 px-3.5 rounded-xl bg-white/10 border border-white/15 text-sm text-white"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPwdRoom(null)}
                className="px-4 py-2 text-xs text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = pwdRoom;
                  setPwdRoom(null);
                  joinRoom(target, pwdInput);
                }}
                className="px-5 py-2 rounded-xl bg-pink-600 text-white text-xs font-bold cursor-pointer"
              >
                Join Room
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SparklesBadgeIcon() {
  return (
    <span className="inline-block w-3.5 h-3.5 rounded-sm bg-gradient-to-br from-sky-400 to-fuchsia-400 text-[9px] leading-[14px] text-center font-bold text-slate-950">
      ✓
    </span>
  );
}
