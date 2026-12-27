import React, { useEffect, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Bell,
  CheckCheck,
  ChevronLeft,
  Coins,
  Flag,
  Gift,
  Image as ImageIcon,
  Mic,
  Send,
  ShieldCheck,
  Square,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { db, handleFirestoreError, makeSafeId, OperationType } from '../lib/firebase';
import { playMessagePop } from '../lib/sound';
import type { AppTab, ConversationDoc, MessageDoc, ProfileDoc } from '../lib/types';
import { Avatar } from './Avatar';

function buildConversationId(a: string, b: string): string {
  return [a, b].sort().join('_').replace(/[^a-zA-Z0-9_-]/g, '');
}

export function MessagesView({
  initialPeer,
  onClearInitialPeer,
  onOpenGift,
  onOpenReport,
  onNavigate,
}: {
  initialPeer: ProfileDoc | null;
  onClearInitialPeer: () => void;
  onOpenGift: (peer: { uid: string; name: string }) => void;
  onOpenReport: (target: { userId: string; label: string }) => void;
  onNavigate?: (tab: AppTab) => void;
}) {
  const {
    firebaseUser,
    profileDoc,
    notifications,
    onlineUids,
    startCall,
    wsSend,
    wsSubscribe,
    showToast,
  } = useApp();

  const [threads, setThreads] = useState<Array<{ conv: ConversationDoc; peer: ProfileDoc }>>([]);
  const [selectedPeer, setSelectedPeer] = useState<ProfileDoc | null>(null);
  const [officialSelected, setOfficialSelected] = useState(false);
  const [messages, setMessages] = useState<MessageDoc[]>([]);

  const officialNotifs = notifications.filter((n) => n.type === 'official');
  const unreadOfficialCount = officialNotifs.filter((n) => !n.isRead).length;
  const [draft, setDraft] = useState('');
  const [peerTyping, setPeerTyping] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const cancelRecordingRef = useRef(false);
  const recordTimerRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const endRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadThreads = async () => {
    if (!firebaseUser) return;
    try {
      const [snapA, snapB] = await Promise.all([
        getDocs(
          query(
            collection(db, 'conversations'),
            where('participantA', '==', firebaseUser.uid),
            limit(30)
          )
        ),
        getDocs(
          query(
            collection(db, 'conversations'),
            where('participantB', '==', firebaseUser.uid),
            limit(30)
          )
        ),
      ]);
      const convMap = new Map<string, ConversationDoc>();
      for (const d of [...snapA.docs, ...snapB.docs]) {
        convMap.set(d.id, { id: d.id, ...(d.data() as Omit<ConversationDoc, 'id'>) });
      }
      const list: Array<{ conv: ConversationDoc; peer: ProfileDoc }> = [];
      for (const conv of convMap.values()) {
        const peerUid = conv.participantA === firebaseUser.uid ? conv.participantB : conv.participantA;
        const pSnap = await getDoc(doc(db, 'profiles', peerUid)).catch(() => null);
        if (pSnap && pSnap.exists()) {
          list.push({ conv, peer: pSnap.data() as ProfileDoc });
        }
      }
      setThreads(list);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'conversations');
    }
  };

  useEffect(() => {
    loadThreads();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser]);

  useEffect(() => {
    if (initialPeer) {
      setOfficialSelected(false);
      setSelectedPeer(initialPeer);
      onClearInitialPeer();
    }
  }, [initialPeer, onClearInitialPeer]);

  // Mark official notifications as read when Official thread is open
  useEffect(() => {
    if (!officialSelected || !firebaseUser) return;
    for (const n of officialNotifs) {
      if (!n.isRead) {
        updateDoc(doc(db, 'notifications', n.id), { isRead: true }).catch(() => {});
      }
    }
  }, [officialSelected, officialNotifs, firebaseUser]);

  // Live subscription for selected conversation messages
  useEffect(() => {
    if (!firebaseUser || !selectedPeer) {
      setMessages([]);
      return;
    }
    const convId = buildConversationId(firebaseUser.uid, selectedPeer.uid);
    const q = query(
      collection(db, 'messages'),
      where('conversationId', '==', convId),
      where('senderId', 'in', [firebaseUser.uid, selectedPeer.uid]),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const docs = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<MessageDoc, 'id'>) }))
          .sort((a, b) => {
            const ta = a.createdAt?.toMillis?.() || 0;
            const tb = b.createdAt?.toMillis?.() || 0;
            return ta - tb;
          });
        setMessages(docs);
        endRef.current?.scrollIntoView({ behavior: 'smooth' });
      },
      () => {
        // Fallback single-participant queries if composite index pending
      }
    );
    return unsub;
  }, [firebaseUser, selectedPeer]);

  // Mark unread messages as read
  useEffect(() => {
    if (!firebaseUser || !selectedPeer) return;
    for (const m of messages) {
      if (m.receiverId === firebaseUser.uid && !m.readByReceiver) {
        updateDoc(doc(db, 'messages', m.id), { readByReceiver: true }).catch(() => {});
      }
    }
  }, [messages, firebaseUser, selectedPeer]);

  // Typing indicator listener
  useEffect(() => {
    return wsSubscribe((msg) => {
      if (msg.type === 'chat:typing' && msg.fromUid === selectedPeer?.uid) {
        setPeerTyping(true);
        window.setTimeout(() => setPeerTyping(false), 2500);
      }
    });
  }, [wsSubscribe, selectedPeer?.uid]);

  const sendMessage = async (
    msgType: 'text' | 'image' | 'voice',
    content: string,
    mediaUrl?: string
  ) => {
    if (!firebaseUser || !profileDoc || !selectedPeer) return;
    const convId = buildConversationId(firebaseUser.uid, selectedPeer.uid);
    const [participantA, participantB] = [firebaseUser.uid, selectedPeer.uid].sort();
    const msgId = makeSafeId('msg');
    const summary =
      msgType === 'image' ? 'Sent an image' : msgType === 'voice' ? 'Sent a voice message' : content;

    try {
      const convRef = doc(db, 'conversations', convId);
      const convSnap = await getDoc(convRef);
      if (!convSnap.exists()) {
        await setDoc(convRef, {
          participantA,
          participantB,
          lastMessageText: summary.slice(0, 200),
          lastSenderId: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(convRef, {
          lastMessageText: summary.slice(0, 200),
          lastSenderId: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });
      }

      await setDoc(doc(db, 'messages', msgId), {
        conversationId: convId,
        senderId: firebaseUser.uid,
        receiverId: selectedPeer.uid,
        msgType,
        content: content.slice(0, 2000),
        ...(mediaUrl ? { mediaUrl } : {}),
        readByReceiver: false,
        createdAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'notifications', makeSafeId('ntf')), {
        userId: selectedPeer.uid,
        type: 'message',
        title: profileDoc.fullName,
        body: summary.slice(0, 120),
        refId: convId,
        isRead: false,
        createdAt: serverTimestamp(),
      });

      wsSend({
        type: 'notify:push',
        toUid: selectedPeer.uid,
        title: profileDoc.fullName,
        body: summary.slice(0, 80),
      });
      playMessagePop();
      loadThreads();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `messages/${msgId}`);
    }
  };

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    const text = draft.trim();
    setDraft('');
    await sendMessage('text', text);
  };

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 320 * 1024) {
      showToast('Please pick an image smaller than 320 KB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        sendMessage('image', file.name, reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const stopRecordTimer = () => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    setRecordSeconds(0);
  };

  useEffect(() => {
    return () => {
      stopRecordTimer();
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          cancelRecordingRef.current = true;
          mediaRecorderRef.current.stop();
        }
      } catch {
        // ignore cleanup error
      }
    };
  }, []);

  const cancelVoiceRecording = () => {
    cancelRecordingRef.current = true;
    stopRecordTimer();
    try {
      mediaRecorderRef.current?.stop();
    } catch {
      // ignore
    }
    setRecording(false);
  };

  const toggleVoiceRecording = async () => {
    if (recording) {
      cancelRecordingRef.current = false;
      stopRecordTimer();
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast('Voice recording is not supported on this browser.', 'error');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime =
        typeof MediaRecorder.isTypeSupported === 'function'
          ? MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
            ? 'audio/webm;codecs=opus'
            : MediaRecorder.isTypeSupported('audio/webm')
            ? 'audio/webm'
            : MediaRecorder.isTypeSupported('audio/mp4')
            ? 'audio/mp4'
            : ''
          : '';
      const rec = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
      cancelRecordingRef.current = false;
      audioChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (cancelRecordingRef.current) {
          audioChunksRef.current = [];
          return;
        }
        const mime = rec.mimeType || preferredMime || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: mime });
        if (blob.size === 0) return;
        if (blob.size > 450 * 1024) {
          showToast('Voice note too long. Keep it under ~20 seconds.', 'error');
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            sendMessage('voice', 'Voice message', reader.result);
          }
        };
        reader.readAsDataURL(blob);
      };
      rec.start();
      mediaRecorderRef.current = rec;
      setRecordSeconds(0);
      setRecording(true);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => {
          if (s >= 19) {
            // Auto-stop at 20 seconds so it fits cleanly inside Firestore document size
            cancelRecordingRef.current = false;
            rec.stop();
            setRecording(false);
            stopRecordTimer();
            return 0;
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      showToast('Microphone permission denied. Please allow mic access to send voice notes.', 'error');
    }
  };

  const handleDeleteConversation = async () => {
    if (!firebaseUser || !selectedPeer) return;
    const convId = buildConversationId(firebaseUser.uid, selectedPeer.uid);
    try {
      await deleteDoc(doc(db, 'conversations', convId));
      setSelectedPeer(null);
      loadThreads();
      showToast('Conversation removed.', 'success');
    } catch {
      showToast('Could not remove conversation.', 'error');
    }
  };

  const formatDate = (ts?: { toDate?: () => Date }) => {
    const d = ts?.toDate?.();
    if (!d) return '';
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  };

  const hasActivePane = officialSelected || Boolean(selectedPeer);

  return (
    <div dir="ltr" className="grid grid-cols-1 lg:grid-cols-12 gap-0 lg:gap-4 min-h-[calc(100vh-3.5rem)] lg:min-h-[78vh] text-left">
      {/* Full-Screen Thread List on mobile (hidden when chat is open) */}
      <aside
        className={`lg:col-span-4 rounded-none sm:rounded-3xl border-0 lg:border lg:border-slate-200/80 bg-white overflow-hidden flex flex-col lg:shadow-sm ${
          hasActivePane ? 'hidden lg:flex' : 'flex'
        }`}
      >
        {/* Warm Yellow-to-White Top Header */}
        <div className="px-4 pt-5 pb-4 bg-gradient-to-b from-[#fef4a8] via-[#fffbe0] to-white flex items-center justify-between">
          <div className="w-8" />
          <h1 className="font-display text-lg font-bold text-slate-900">Message</h1>
          <button
            type="button"
            title="Mark all official notices read"
            onClick={() => {
              for (const n of officialNotifs) {
                if (!n.isRead) {
                  updateDoc(doc(db, 'notifications', n.id), { isRead: true }).catch(() => {});
                }
              }
              showToast('All messages marked read.', 'success');
            }}
            className="w-8 h-8 rounded-full hover:bg-black/5 flex items-center justify-center text-slate-800 cursor-pointer"
          >
            <CheckCheck className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100/80">
          {/* 1. Notifications / HUMSAFAR Official */}
          <button
            type="button"
            onClick={() => {
              setSelectedPeer(null);
              setOfficialSelected(true);
            }}
            className={`w-full px-4 py-3 flex items-center gap-3.5 text-left transition-colors cursor-pointer ${
              officialSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
            }`}
          >
            <div className="w-12 h-12 rounded-full bg-gradient-to-br from-[#4f8dff] to-[#2e6bff] flex items-center justify-center text-white shrink-0 shadow-sm">
              <Bell className="w-6 h-6 fill-white" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-900 truncate">Notifications</p>
                <span className="text-[11px] text-slate-400 shrink-0">
                  {formatDate(officialNotifs[0]?.createdAt)}
                </span>
              </div>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                {officialNotifs[0]?.body || 'HUMSAFAR Official welcome & coin updates'}
              </p>
            </div>
            {unreadOfficialCount > 0 && (
              <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-pink-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                {unreadOfficialCount}
              </span>
            )}
          </button>

          {/* 2. Family -> Agency / Host Center */}
          <button
            type="button"
            onClick={() => onNavigate?.('host')}
            className="w-full px-4 py-3 flex items-center gap-3.5 text-left hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <div className="w-12 h-12 rounded-full bg-gradient-to-br from-[#ffcc4d] to-[#f7a81b] flex items-center justify-center text-white shrink-0 shadow-sm">
              <Users className="w-6 h-6" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900 truncate">Family</p>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                Agency Center, Host Target &amp; Rewards
              </p>
            </div>
          </button>

          {/* Direct Member Chat Threads */}
          {threads.map(({ conv, peer }) => (
            <button
              key={conv.id}
              type="button"
              onClick={() => {
                setOfficialSelected(false);
                setSelectedPeer(peer);
              }}
              className={`w-full px-4 py-3 flex items-center gap-3.5 text-left transition-colors cursor-pointer ${
                !officialSelected && selectedPeer?.uid === peer.uid
                  ? 'bg-blue-50'
                  : 'hover:bg-slate-50'
              }`}
            >
              <Avatar
                src={peer.photoURL}
                name={peer.fullName}
                size="md"
                online={onlineUids.has(peer.uid)}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900 truncate">{peer.fullName}</p>
                  <span className="text-[11px] text-slate-400 shrink-0">
                    {formatDate(conv.updatedAt)}
                  </span>
                </div>
                <p className="text-xs text-slate-500 truncate mt-0.5">{conv.lastMessageText}</p>
              </div>
            </button>
          ))}
        </div>
      </aside>

      {/* Active Chat (full width on mobile when opened) */}
      <section
        className={`lg:col-span-8 rounded-3xl border border-slate-200 bg-white overflow-hidden flex flex-col ${
          hasActivePane ? 'flex' : 'hidden lg:flex'
        }`}
      >
        {officialSelected ? (
          <>
            <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3 bg-gradient-to-r from-amber-50/80 via-white to-purple-50/80">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setOfficialSelected(false)}
                  className="lg:hidden w-8 h-8 rounded-full hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5 text-slate-700" />
                </button>
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-amber-400 via-purple-600 to-pink-600 flex items-center justify-center text-white shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="text-sm font-bold text-slate-900 truncate">HUMSAFAR Official</p>
                    <span className="px-1.5 py-0.5 rounded bg-gradient-to-r from-amber-400 to-yellow-500 text-[9px] font-extrabold text-slate-950 uppercase leading-none">
                      Verified
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Welcome notices, coin credits &amp; official rate ($1 = 3,000,000 Coins)
                  </p>
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-slate-50/60 max-h-[60vh]">
              {officialNotifs.length === 0 ? (
                <div className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm max-w-md">
                  <div className="flex items-center gap-2 text-amber-600 font-bold text-xs mb-1">
                    <ShieldCheck className="w-4 h-4" />
                    Welcome to HUMSAFAR Official
                  </div>
                  <p className="text-sm text-slate-700 leading-relaxed">
                    Welcome to HUMSAFAR! Enjoy Live Camera rooms, Party Voice rooms, and gifts. Official rate: $1 USD = 3,000,000 Coins.
                  </p>
                </div>
              ) : (
                officialNotifs.map((n) => {
                  const isCoins =
                    n.title.toLowerCase().includes('coin') || n.body.toLowerCase().includes('coin');
                  const ts = n.createdAt?.toDate?.();
                  return (
                    <div
                      key={n.id}
                      className="rounded-2xl border border-amber-200/80 bg-white p-4 shadow-sm max-w-[88%]"
                    >
                      <div className="flex items-center gap-2 mb-1.5">
                        <div
                          className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                            isCoins
                              ? 'bg-amber-100 text-amber-600'
                              : 'bg-purple-100 text-purple-600'
                          }`}
                        >
                          {isCoins ? (
                            <Coins className="w-4 h-4" />
                          ) : (
                            <ShieldCheck className="w-4 h-4" />
                          )}
                        </div>
                        <p className="text-sm font-bold text-slate-900">{n.title}</p>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-700 leading-relaxed break-words">
                        {n.body}
                      </p>
                      {ts && (
                        <p className="mt-2 text-[10px] text-slate-400 font-mono">
                          {ts.toLocaleString()}
                        </p>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </>
        ) : !selectedPeer ? (
          <div className="flex-1 flex items-center justify-center p-8 text-center text-sm text-slate-500">
            Select HUMSAFAR Official or a member conversation to view messages.
          </div>
        ) : (
          <>
            <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setSelectedPeer(null)}
                  className="lg:hidden w-8 h-8 rounded-full hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5 text-slate-700" />
                </button>
                <Avatar
                  src={selectedPeer.photoURL}
                  name={selectedPeer.fullName}
                  size="sm"
                  online={onlineUids.has(selectedPeer.uid)}
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {selectedPeer.fullName}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {peerTyping
                      ? 'Typing...'
                      : onlineUids.has(selectedPeer.uid)
                      ? 'Online'
                      : 'Offline'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  title="Video call"
                  onClick={() =>
                    startCall(
                      {
                        uid: selectedPeer.uid,
                        name: selectedPeer.fullName,
                        photo: selectedPeer.photoURL,
                        ratePerMin: selectedPeer.callRatePerMin,
                      },
                      'video'
                    )
                  }
                  className="w-9 h-9 rounded-lg hover:bg-purple-50 text-slate-600 hover:text-purple-700 flex items-center justify-center cursor-pointer"
                >
                  <Video className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  title="Send gift"
                  onClick={() => onOpenGift({ uid: selectedPeer.uid, name: selectedPeer.fullName })}
                  className="w-9 h-9 rounded-lg hover:bg-amber-50 text-slate-600 hover:text-amber-700 flex items-center justify-center cursor-pointer"
                >
                  <Gift className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  title="Report"
                  onClick={() =>
                    onOpenReport({ userId: selectedPeer.uid, label: selectedPeer.fullName })
                  }
                  className="w-9 h-9 rounded-lg hover:bg-rose-50 text-slate-500 hover:text-rose-600 flex items-center justify-center cursor-pointer"
                >
                  <Flag className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  title="Delete conversation"
                  onClick={handleDeleteConversation}
                  className="w-9 h-9 rounded-lg hover:bg-rose-50 text-slate-500 hover:text-rose-700 flex items-center justify-center cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-slate-50/60 max-h-[55vh]">
              {messages.map((m) => {
                const mine = m.senderId === firebaseUser?.uid;
                return (
                  <div
                    key={m.id}
                    className={`flex ${mine ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[75%] rounded-2xl px-4 py-2.5 text-sm ${
                        mine
                          ? 'bg-blue-700 text-white rounded-br-sm'
                          : 'bg-white border border-slate-200 text-slate-900 rounded-bl-sm'
                      }`}
                    >
                      {m.msgType === 'image' && m.mediaUrl ? (
                        <img
                          src={m.mediaUrl}
                          alt={m.content}
                          className="rounded-xl max-h-60 object-cover"
                        />
                      ) : m.msgType === 'voice' && m.mediaUrl ? (
                        <audio controls src={m.mediaUrl} className="max-w-[220px] h-9" />
                      ) : (
                        <p className="break-words">{m.content}</p>
                      )}
                      {mine && (
                        <div className="mt-1 flex justify-end">
                          <CheckCheck
                            className={`w-3.5 h-3.5 ${
                              m.readByReceiver ? 'text-sky-200' : 'text-white/50'
                            }`}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
              <div ref={endRef} />
            </div>

            <form onSubmit={handleTextSubmit} className="p-3 border-t border-slate-100 flex items-center gap-2 bg-white">
              {recording ? (
                <>
                  <button
                    type="button"
                    aria-label="Cancel voice note"
                    onClick={cancelVoiceRecording}
                    className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                  <div className="flex-1 h-10 px-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between text-xs font-semibold text-rose-700">
                    <span className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-pulse" />
                      Recording voice...
                    </span>
                    <span className="font-mono tabular-nums">
                      0:{String(recordSeconds).padStart(2, '0')} / 0:20
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label="Send voice note"
                    onClick={toggleVoiceRecording}
                    className="h-10 px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5 fill-white" />
                    Send
                  </button>
                </>
              ) : (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleImagePick}
                    className="hidden"
                  />
                  <button
                    type="button"
                    aria-label="Send image"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-10 h-10 rounded-xl hover:bg-slate-100 text-slate-500 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <ImageIcon className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Record voice note"
                    title="Send voice message"
                    onClick={toggleVoiceRecording}
                    className="w-10 h-10 rounded-xl hover:bg-blue-50 text-blue-700 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Mic className="w-5 h-5" />
                  </button>
                  <input
                    value={draft}
                    onChange={(e) => {
                      setDraft(e.target.value);
                      wsSend({ type: 'chat:typing', toUid: selectedPeer.uid });
                    }}
                    placeholder="Write a message..."
                    maxLength={2000}
                    className="flex-1 min-w-0 h-10 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600/25"
                  />
                  <button
                    type="submit"
                    aria-label="Send"
                    className="w-10 h-10 rounded-xl bg-blue-700 hover:bg-blue-800 text-white flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </>
              )}
            </form>
          </>
        )}
      </section>
    </div>
  );
}
