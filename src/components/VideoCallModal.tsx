import { useCallback, useEffect, useRef, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  Ban,
  Flag,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RefreshCw,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { db } from '../lib/firebase';
import { playRingTone } from '../lib/sound';
import { Avatar } from './Avatar';

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function IncomingCallOverlay() {
  const { incomingCall, setIncomingCall, setActiveCall, wsSend, showToast } = useApp();

  useEffect(() => {
    if (!incomingCall) return;
    playRingTone();
    const t = window.setInterval(playRingTone, 3200);
    return () => window.clearInterval(t);
  }, [incomingCall]);

  if (!incomingCall) return null;

  const handleReject = async () => {
    wsSend({ type: 'call:reject', toUid: incomingCall.fromUid, callId: incomingCall.callId });
    try {
      await updateDoc(doc(db, 'calls', incomingCall.callId), {
        status: 'rejected',
        updatedAt: serverTimestamp(),
      });
    } catch {
      // ignore if already ended
    }
    setIncomingCall(null);
  };

  const handleAccept = async () => {
    try {
      await updateDoc(doc(db, 'calls', incomingCall.callId), {
        status: 'active',
        updatedAt: serverTimestamp(),
      });
    } catch {
      showToast('Call is no longer available.', 'error');
      setIncomingCall(null);
      return;
    }
    setActiveCall({
      callId: incomingCall.callId,
      peerUid: incomingCall.fromUid,
      peerName: incomingCall.fromName,
      peerPhoto: incomingCall.fromPhoto,
      callType: incomingCall.callType,
      isCaller: false,
      ratePerMin: incomingCall.ratePerMin,
    });
    wsSend({ type: 'call:accept', toUid: incomingCall.fromUid, callId: incomingCall.callId });
    setIncomingCall(null);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-3xl bg-slate-900 border border-white/15 p-8 text-center text-white shadow-2xl">
        <Avatar
          src={incomingCall.fromPhoto}
          name={incomingCall.fromName}
          size="xl"
          className="mx-auto ring-4 ring-purple-500/40"
        />
        <h2 className="mt-5 font-display text-2xl font-semibold">{incomingCall.fromName}</h2>
        <p className="mt-1 text-sm text-slate-300">
          Incoming {incomingCall.callType} call
        </p>
        <div className="mt-8 flex items-center justify-center gap-6">
          <button
            type="button"
            onClick={handleReject}
            aria-label="Decline call"
            className="w-16 h-16 rounded-full bg-rose-600 hover:bg-rose-700 flex items-center justify-center shadow-lg cursor-pointer"
          >
            <PhoneOff className="w-7 h-7" />
          </button>
          <button
            type="button"
            onClick={handleAccept}
            aria-label="Accept call"
            className="w-16 h-16 rounded-full bg-emerald-600 hover:bg-emerald-700 flex items-center justify-center shadow-lg cursor-pointer"
          >
            <Phone className="w-7 h-7" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function ActiveCallModal({
  onReport,
}: {
  onReport: (target: { userId: string; label: string }) => void;
}) {
  const { activeCall, setActiveCall, firebaseUser, wsSend, wsSubscribe, blockUser, showToast } =
    useApp();
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);

  const [connState, setConnState] = useState<'ringing' | 'connecting' | 'connected' | 'ended'>(
    'ringing'
  );
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const [seconds, setSeconds] = useState(0);
  const [mediaError, setMediaError] = useState('');

  const cleanup = useCallback(() => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
  }, []);

  const endCall = useCallback(
    async (notifyPeer = true) => {
      if (!activeCall) return;
      if (notifyPeer) {
        wsSend({ type: 'call:end', toUid: activeCall.peerUid, callId: activeCall.callId });
      }
      cleanup();
      const totalCoins = Math.ceil((seconds / 60) * (activeCall.ratePerMin || 0));
      try {
        await updateDoc(doc(db, 'calls', activeCall.callId), {
          status: 'ended',
          durationSeconds: seconds,
          totalCoins,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Call may already be finalized by peer
      }
      setActiveCall(null);
    },
    [activeCall, cleanup, seconds, setActiveCall, wsSend]
  );

  useEffect(() => {
    if (connState !== 'connected') return;
    const t = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [connState]);

  useEffect(() => {
    if (!activeCall || !firebaseUser) return;
    let cancelled = false;
    setConnState(activeCall.isCaller ? 'ringing' : 'connecting');
    setSeconds(0);
    setMediaError('');
    setCamOn(activeCall.callType === 'video');

    const setupPeer = async (): Promise<RTCPeerConnection> => {
      let iceServers: RTCIceServer[] = [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
      ];
      try {
        const token = await firebaseUser.getIdToken();
        const resp = await fetch('/api/rtc/token', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ channelName: activeCall.callId, role: 'host' }),
        });
        if (resp.ok) {
          const data = await resp.json();
          if (Array.isArray(data.iceServers)) iceServers = data.iceServers;
        }
      } catch {
        // Fallback STUN already set
      }

      const pc = new RTCPeerConnection({ iceServers });
      pcRef.current = pc;

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          wsSend({
            type: 'webrtc:ice',
            toUid: activeCall.peerUid,
            callId: activeCall.callId,
            candidate: e.candidate,
          });
        }
      };

      pc.ontrack = (e) => {
        if (remoteVideoRef.current && e.streams[0]) {
          remoteVideoRef.current.srcObject = e.streams[0];
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') setConnState('connected');
        else if (pc.connectionState === 'connecting') setConnState('connecting');
        else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          setConnState('ended');
        }
      };

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: activeCall.callType === 'video' ? { facingMode: facing } : false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return pc;
        }
        localStreamRef.current = stream;
        if (localVideoRef.current) localVideoRef.current.srcObject = stream;
        stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      } catch (err) {
        setMediaError(
          err instanceof Error
            ? `Camera/Microphone permission error: ${err.message}`
            : 'Camera or microphone access denied.'
        );
      }

      return pc;
    };

    const unsub = wsSubscribe(async (msg) => {
      if (msg.callId !== activeCall.callId) return;
      if (msg.type === 'call:reject') {
        showToast(`${activeCall.peerName} declined the call.`, 'info');
        cleanup();
        setActiveCall(null);
      } else if (msg.type === 'call:end') {
        showToast('Call ended.', 'info');
        cleanup();
        setActiveCall(null);
      } else if (msg.type === 'call:accept' && activeCall.isCaller) {
        setConnState('connecting');
        const pc = pcRef.current || (await setupPeer());
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        wsSend({
          type: 'webrtc:offer',
          toUid: activeCall.peerUid,
          callId: activeCall.callId,
          sdp: offer,
        });
      } else if (msg.type === 'webrtc:offer') {
        const pc = pcRef.current || (await setupPeer());
        await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        wsSend({
          type: 'webrtc:answer',
          toUid: activeCall.peerUid,
          callId: activeCall.callId,
          sdp: answer,
        });
      } else if (msg.type === 'webrtc:answer' && pcRef.current) {
        await pcRef.current.setRemoteDescription(
          new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit)
        );
      } else if (msg.type === 'webrtc:ice' && pcRef.current && msg.candidate) {
        try {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(msg.candidate as RTCIceCandidateInit));
        } catch {
          // ignore late ICE candidate
        }
      }
    });

    setupPeer();

    return () => {
      cancelled = true;
      unsub();
      cleanup();
    };
  }, [activeCall, firebaseUser, cleanup, facing, setActiveCall, showToast, wsSend, wsSubscribe]);

  if (!activeCall) return null;

  const toggleMic = () => {
    const next = !micOn;
    setMicOn(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
  };

  const toggleCam = () => {
    const next = !camOn;
    setCamOn(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
  };

  const switchCamera = async () => {
    const nextFacing = facing === 'user' ? 'environment' : 'user';
    setFacing(nextFacing);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextFacing },
      });
      const newTrack = stream.getVideoTracks()[0];
      const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && newTrack) {
        await sender.replaceTrack(newTrack);
      }
      if (localStreamRef.current) {
        localStreamRef.current.getVideoTracks().forEach((t) => {
          t.stop();
          localStreamRef.current?.removeTrack(t);
        });
        localStreamRef.current.addTrack(newTrack);
        if (localVideoRef.current) localVideoRef.current.srcObject = localStreamRef.current;
      }
    } catch {
      showToast('Could not switch camera on this device.', 'error');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950 text-white flex flex-col">
      {/* Top Info */}
      <div className="flex items-center justify-between px-6 py-4 bg-gradient-to-b from-slate-950/90 to-transparent z-10">
        <div className="flex items-center gap-3">
          <Avatar src={activeCall.peerPhoto} name={activeCall.peerName} size="sm" />
          <div>
            <p className="text-sm font-semibold">{activeCall.peerName}</p>
            <p className="text-xs text-slate-300 tabular-nums">
              {connState === 'connected'
                ? formatDuration(seconds)
                : connState === 'ringing'
                ? 'Ringing...'
                : connState === 'connecting'
                ? 'Connecting via WebRTC...'
                : 'Ended'}
              {activeCall.ratePerMin > 0 ? ` · ${activeCall.ratePerMin} c/min` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            title="Report"
            onClick={() => onReport({ userId: activeCall.peerUid, label: activeCall.peerName })}
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
          >
            <Flag className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Block"
            onClick={async () => {
              await blockUser(activeCall.peerUid);
              await endCall(true);
            }}
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-rose-600/80 flex items-center justify-center cursor-pointer"
          >
            <Ban className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Video Stage */}
      <div className="relative flex-1 flex items-center justify-center bg-slate-900 overflow-hidden">
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          muted={!speakerOn}
          className="w-full h-full object-cover"
        />
        {connState !== 'connected' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/75 text-center px-6">
            <Avatar src={activeCall.peerPhoto} name={activeCall.peerName} size="xl" />
            <p className="mt-4 text-lg font-semibold">{activeCall.peerName}</p>
            <p className="mt-1 text-sm text-slate-300">
              {mediaError
                ? mediaError
                : connState === 'ringing'
                ? 'Waiting for answer...'
                : 'Establishing encrypted peer-to-peer stream...'}
            </p>
          </div>
        )}

        {/* Local PIP */}
        <video
          ref={localVideoRef}
          autoPlay
          playsInline
          muted
          className={`absolute bottom-6 right-6 w-28 sm:w-36 aspect-[3/4] rounded-2xl object-cover border border-white/25 bg-slate-800 shadow-2xl ${
            camOn ? '' : 'opacity-0'
          }`}
        />
      </div>

      {/* Call Controls */}
      <div className="px-6 py-5 bg-slate-950/95 border-t border-white/10 flex items-center justify-center gap-3 sm:gap-5">
        <button
          type="button"
          onClick={toggleMic}
          aria-label={micOn ? 'Mute microphone' : 'Unmute microphone'}
          className={`w-12 h-12 rounded-full flex items-center justify-center cursor-pointer ${
            micOn ? 'bg-white/15 hover:bg-white/25' : 'bg-rose-600'
          }`}
        >
          {micOn ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
        </button>

        {activeCall.callType === 'video' && (
          <>
            <button
              type="button"
              onClick={toggleCam}
              aria-label={camOn ? 'Turn off camera' : 'Turn on camera'}
              className={`w-12 h-12 rounded-full flex items-center justify-center cursor-pointer ${
                camOn ? 'bg-white/15 hover:bg-white/25' : 'bg-rose-600'
              }`}
            >
              {camOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={switchCamera}
              aria-label="Switch camera"
              className="w-12 h-12 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
            >
              <RefreshCw className="w-5 h-5" />
            </button>
          </>
        )}

        <button
          type="button"
          onClick={() => setSpeakerOn((s) => !s)}
          aria-label={speakerOn ? 'Mute speaker' : 'Enable speaker'}
          className="w-12 h-12 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
        >
          {speakerOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
        </button>

        <button
          type="button"
          onClick={() => endCall(true)}
          aria-label="End call"
          className="w-14 h-12 rounded-full bg-rose-600 hover:bg-rose-700 flex items-center justify-center shadow-lg cursor-pointer"
        >
          <PhoneOff className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}
