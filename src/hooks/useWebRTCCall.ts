import { useCallback, useEffect, useRef, useState } from 'react';
import { CallSignalingClient, type CallSignalMessage } from '../lib/callSignaling';
import type {
  CallLogStatus,
  CallPhase,
  CallSignalSummary,
  CallType,
  ChatUser,
} from '../types/chat';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

const RING_TIMEOUT_MS = 45_000;

export interface RemotePeerState {
  userId: string;
  name: string;
  avatarUrl?: string;
  stream: MediaStream | null;
  audioMuted: boolean;
  videoEnabled: boolean;
  screenSharing: boolean;
  connectionState: RTCPeerConnectionState;
}

export interface ActiveCallInfo {
  callId: string;
  conversationId: string;
  callType: CallType;
  isGroup: boolean;
  isCaller: boolean;
  conversationTitle: string;
  remoteLabel: string;
  remoteAvatarUrl?: string;
  targetUserIds: string[];
  onlineTargets?: string[];
  connectedAt?: number;
}

export interface StartCallInput {
  conversationId: string;
  conversationTitle: string;
  isGroup: boolean;
  callType: CallType;
  targetUsers: Array<{ id: string; name: string; avatarUrl?: string }>;
}

interface UseWebRTCCallOptions {
  currentUser: ChatUser | null;
  profilesMap: Map<string, ChatUser>;
  onNotify: (msg: string) => void;
  onCallFinished?: (summary: CallSignalSummary) => void;
}

function createToneLoop(kind: 'incoming' | 'outgoing'): () => void {
  let ctx: AudioContext | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let stopped = false;

  const playBurst = () => {
    if (stopped) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!ctx) ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const now = ctx.currentTime;
      const gain = ctx.createGain();
      gain.connect(ctx.destination);

      if (kind === 'incoming') {
        const freqs = [523.25, 659.25];
        freqs.forEach((freq, idx) => {
          const osc = ctx!.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + idx * 0.18);
          osc.connect(gain);
          osc.start(now + idx * 0.18);
          osc.stop(now + idx * 0.18 + 0.24);
        });
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.06, now + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
      } else {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(425, now);
        osc.connect(gain);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.035, now + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.0);
        osc.start(now);
        osc.stop(now + 1.05);
      }
    } catch {
      // Autoplay blocked or Web Audio unavailable
    }
  };

  playBurst();
  timer = setInterval(playBurst, kind === 'incoming' ? 2400 : 3200);

  return () => {
    stopped = true;
    if (timer) clearInterval(timer);
    if (ctx) {
      ctx.close().catch(() => {});
      ctx = null;
    }
  };
}

export function useWebRTCCall({
  currentUser,
  profilesMap,
  onNotify,
  onCallFinished,
}: UseWebRTCCallOptions) {
  const [phase, setPhase] = useState<CallPhase>('idle');
  const [callInfo, setCallInfo] = useState<ActiveCallInfo | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remotePeers, setRemotePeers] = useState<RemotePeerState[]>([]);
  const [audioMuted, setAudioMuted] = useState(false);
  const [videoEnabled, setVideoEnabled] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [minimized, setMinimized] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [callStatusText, setCallStatusText] = useState('');

  const signalingRef = useRef<CallSignalingClient | null>(null);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const cameraTrackRef = useRef<MediaStreamTrack | null>(null);
  const phaseRef = useRef<CallPhase>('idle');
  const callInfoRef = useRef<ActiveCallInfo | null>(null);
  const audioMutedRef = useRef(false);
  const videoEnabledRef = useRef(false);
  const screenSharingRef = useRef(false);
  const currentUserRef = useRef<ChatUser | null>(currentUser);
  const profilesMapRef = useRef<Map<string, ChatUser>>(profilesMap);
  const onNotifyRef = useRef(onNotify);
  const onCallFinishedRef = useRef(onCallFinished);
  const ringTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopToneRef = useRef<(() => void) | null>(null);
  const emittedSummaryIdsRef = useRef<Set<string>>(new Set());

  phaseRef.current = phase;
  callInfoRef.current = callInfo;
  audioMutedRef.current = audioMuted;
  videoEnabledRef.current = videoEnabled;
  screenSharingRef.current = screenSharing;
  currentUserRef.current = currentUser;
  profilesMapRef.current = profilesMap;
  onNotifyRef.current = onNotify;
  onCallFinishedRef.current = onCallFinished;

  const stopRingTone = useCallback(() => {
    if (stopToneRef.current) {
      stopToneRef.current();
      stopToneRef.current = null;
    }
    if (ringTimerRef.current) {
      clearTimeout(ringTimerRef.current);
      ringTimerRef.current = null;
    }
  }, []);

  const cleanupMediaAndPeers = useCallback(() => {
    stopRingTone();
    for (const pc of pcsRef.current.values()) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.close();
    }
    pcsRef.current.clear();
    pendingIceRef.current.clear();

    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (cameraTrackRef.current) {
      cameraTrackRef.current.stop();
      cameraTrackRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    setLocalStream(null);
    setRemotePeers([]);
    setAudioMuted(false);
    setVideoEnabled(false);
    setScreenSharing(false);
    setMinimized(false);
    setElapsedSeconds(0);
    setCallStatusText('');
  }, [stopRingTone]);

  const emitSummaryOnce = useCallback(
    (info: ActiveCallInfo, status: CallLogStatus, durationSeconds: number) => {
      if (!info.isCaller) return;
      if (emittedSummaryIdsRef.current.has(info.callId)) return;
      emittedSummaryIdsRef.current.add(info.callId);
      onCallFinishedRef.current?.({
        callId: info.callId,
        conversationId: info.conversationId,
        callType: info.callType,
        isGroup: info.isGroup,
        conversationTitle: info.conversationTitle,
        remoteLabel: info.remoteLabel,
        remoteAvatarUrl: info.remoteAvatarUrl,
        status,
        durationSeconds,
      });
    },
    []
  );

  const resetToIdle = useCallback(
    (info: ActiveCallInfo | null, status?: CallLogStatus, durationSeconds?: number) => {
      cleanupMediaAndPeers();
      if (info && status) {
        emitSummaryOnce(info, status, durationSeconds ?? 0);
      }
      setPhase('idle');
      setCallInfo(null);
    },
    [cleanupMediaAndPeers, emitSummaryOnce]
  );

  const upsertRemotePeer = useCallback((userId: string, patch: Partial<RemotePeerState>) => {
    const profile = profilesMapRef.current.get(userId);
    setRemotePeers((prev) => {
      const idx = prev.findIndex((p) => p.userId === userId);
      if (idx === -1) {
        return [
          ...prev,
          {
            userId,
            name: patch.name || profile?.name || 'Participant',
            avatarUrl: patch.avatarUrl ?? profile?.avatarUrl,
            stream: patch.stream ?? null,
            audioMuted: patch.audioMuted ?? false,
            videoEnabled: patch.videoEnabled ?? false,
            screenSharing: patch.screenSharing ?? false,
            connectionState: patch.connectionState ?? 'connecting',
          },
        ];
      }
      const next = [...prev];
      next[idx] = { ...next[idx], ...patch };
      return next;
    });
  }, []);

  const broadcastMediaState = useCallback(
    (callId: string, nextAudioMuted: boolean, nextVideoEnabled: boolean, nextScreenSharing: boolean) => {
      signalingRef.current?.send('call:media-state', {
        callId,
        audioMuted: nextAudioMuted,
        videoEnabled: nextVideoEnabled,
        screenSharing: nextScreenSharing,
      });
    },
    []
  );

  const flushPendingIce = useCallback(async (peerId: string, pc: RTCPeerConnection) => {
    const queued = pendingIceRef.current.get(peerId);
    if (!queued || queued.length === 0) return;
    pendingIceRef.current.delete(peerId);
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale ICE candidate
      }
    }
  }, []);

  const getOrCreatePeerConnection = useCallback(
    (callId: string, peerId: string, peerName?: string, peerAvatarUrl?: string): RTCPeerConnection => {
      const existing = pcsRef.current.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      pcsRef.current.set(peerId, pc);
      upsertRemotePeer(peerId, {
        name: peerName,
        avatarUrl: peerAvatarUrl,
        connectionState: pc.connectionState,
      });

      const stream = localStreamRef.current;
      if (stream) {
        for (const track of stream.getTracks()) {
          pc.addTrack(track, stream);
        }
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          signalingRef.current?.send('call:ice-candidate', {
            callId,
            toUserId: peerId,
            candidate: ev.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (ev) => {
        const remoteStream = ev.streams[0] || new MediaStream([ev.track]);
        upsertRemotePeer(peerId, {
          stream: remoteStream,
          videoEnabled: remoteStream.getVideoTracks().some((t) => t.enabled && t.readyState === 'live'),
        });
      };

      pc.onconnectionstatechange = () => {
        upsertRemotePeer(peerId, { connectionState: pc.connectionState });
        if (pc.connectionState === 'connected') {
          stopRingTone();
          setPhase((cur) => (cur === 'connecting' || cur === 'outgoing' ? 'active' : cur));
          setCallInfo((prev) =>
            prev && !prev.connectedAt ? { ...prev, connectedAt: Date.now() } : prev
          );
          setCallStatusText('');
        } else if (pc.connectionState === 'failed') {
          setCallStatusText('Connection interrupted');
        }
      };

      return pc;
    },
    [stopRingTone, upsertRemotePeer]
  );

  const sendOfferToPeer = useCallback(
    async (callId: string, peerId: string, peerName?: string, peerAvatarUrl?: string) => {
      const pc = getOrCreatePeerConnection(callId, peerId, peerName, peerAvatarUrl);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      signalingRef.current?.send('call:offer', {
        callId,
        toUserId: peerId,
        sdp: pc.localDescription || offer,
      });
    },
    [getOrCreatePeerConnection]
  );

  const acquireLocalMedia = useCallback(async (callType: CallType): Promise<{ stream: MediaStream; gotVideo: boolean }> => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Your browser does not support camera/microphone access.');
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video:
          callType === 'video'
            ? { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }
            : false,
      });
      if (callType === 'video') {
        cameraTrackRef.current = stream.getVideoTracks()[0] || null;
      }
      return { stream, gotVideo: stream.getVideoTracks().length > 0 };
    } catch (err) {
      if (callType === 'video') {
        // Fallback to voice-only if camera permission denied or missing
        const audioStream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: false,
        });
        onNotifyRef.current('Camera unavailable — continuing with voice only.');
        return { stream: audioStream, gotVideo: false };
      }
      throw err;
    }
  }, []);

  // Live duration timer when call is active
  useEffect(() => {
    if (phase !== 'active' || !callInfo?.connectedAt) return;
    const tick = () => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - (callInfo.connectedAt || Date.now())) / 1000)));
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [phase, callInfo?.connectedAt]);

  // Connect dedicated signaling socket when signed in
  useEffect(() => {
    if (!currentUser?.id) {
      signalingRef.current?.disconnect();
      signalingRef.current = null;
      if (phaseRef.current !== 'idle') {
        resetToIdle(null);
      }
      return;
    }

    const client = new CallSignalingClient();
    signalingRef.current = client;

    const unsubscribe = client.onMessage(async (msg: CallSignalMessage) => {
      const me = currentUserRef.current;
      const curInfo = callInfoRef.current;
      const curPhase = phaseRef.current;

      if (msg.type === 'call:invited') {
        if (curInfo && msg.payload.callId === curInfo.callId) {
          setCallInfo((prev) => (prev ? { ...prev, onlineTargets: msg.payload.onlineTargets } : prev));
          if (msg.payload.onlineTargets.length === 0) {
            setCallStatusText(curInfo.isGroup ? 'No members online' : 'User is offline');
          } else {
            setCallStatusText('Ringing...');
          }
        }
        return;
      }

      if (msg.type === 'call:incoming') {
        if (!me || msg.payload.callerId === me.id) return;
        if (curPhase !== 'idle') {
          client.send('call:reject', {
            callId: msg.payload.callId,
            userName: me.name,
            reason: 'busy',
          });
          return;
        }
        const info: ActiveCallInfo = {
          callId: msg.payload.callId,
          conversationId: msg.payload.conversationId,
          callType: msg.payload.callType,
          isGroup: msg.payload.isGroup,
          isCaller: false,
          conversationTitle: msg.payload.conversationTitle,
          remoteLabel: msg.payload.isGroup ? msg.payload.conversationTitle : msg.payload.callerName,
          remoteAvatarUrl: msg.payload.callerAvatarUrl,
          targetUserIds: msg.payload.participantIds.filter((id) => id !== me.id),
        };
        setCallInfo(info);
        setPhase('incoming');
        setMinimized(false);
        setCallStatusText(msg.payload.callType === 'video' ? 'Incoming video call' : 'Incoming voice call');
        upsertRemotePeer(msg.payload.callerId, {
          name: msg.payload.callerName,
          avatarUrl: msg.payload.callerAvatarUrl,
        });
        stopRingTone();
        stopToneRef.current = createToneLoop('incoming');
        return;
      }

      if (msg.type === 'call:accepted') {
        if (!curInfo || msg.payload.callId !== curInfo.callId || !me) return;
        if (msg.payload.userId === me.id) return;
        stopRingTone();
        setPhase('connecting');
        setCallStatusText('Connecting...');
        if (msg.payload.connectedAt) {
          const ts = new Date(msg.payload.connectedAt).getTime();
          if (Number.isFinite(ts)) {
            setCallInfo((prev) => (prev && !prev.connectedAt ? { ...prev, connectedAt: ts } : prev));
          }
        }
        upsertRemotePeer(msg.payload.userId, {
          name: msg.payload.userName,
          avatarUrl: msg.payload.userAvatarUrl,
        });
        // Existing peers initiate offer to avoid WebRTC glare
        if (msg.payload.existingPeerIds.includes(me.id)) {
          try {
            await sendOfferToPeer(
              curInfo.callId,
              msg.payload.userId,
              msg.payload.userName,
              msg.payload.userAvatarUrl
            );
            broadcastMediaState(
              curInfo.callId,
              audioMutedRef.current,
              videoEnabledRef.current,
              screenSharingRef.current
            );
          } catch {
            onNotifyRef.current('Failed to negotiate WebRTC call.');
          }
        }
        return;
      }

      if (msg.type === 'call:rejected') {
        if (!curInfo || msg.payload.callId !== curInfo.callId) return;
        const label = msg.payload.userName || curInfo.remoteLabel;
        if (msg.payload.reason === 'busy') {
          onNotifyRef.current(`${label} is on another call.`);
        } else {
          onNotifyRef.current(`${label} declined the call.`);
        }
        return;
      }

      if (msg.type === 'call:offer') {
        if (!curInfo || msg.payload.callId !== curInfo.callId) return;
        try {
          const pc = getOrCreatePeerConnection(curInfo.callId, msg.payload.fromUserId);
          await pc.setRemoteDescription(new RTCSessionDescription(msg.payload.sdp));
          await flushPendingIce(msg.payload.fromUserId, pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          client.send('call:answer', {
            callId: curInfo.callId,
            toUserId: msg.payload.fromUserId,
            sdp: pc.localDescription || answer,
          });
          broadcastMediaState(
            curInfo.callId,
            audioMutedRef.current,
            videoEnabledRef.current,
            screenSharingRef.current
          );
        } catch {
          onNotifyRef.current('Failed to answer WebRTC offer.');
        }
        return;
      }

      if (msg.type === 'call:answer') {
        if (!curInfo || msg.payload.callId !== curInfo.callId) return;
        const pc = pcsRef.current.get(msg.payload.fromUserId);
        if (!pc) return;
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(msg.payload.sdp));
          await flushPendingIce(msg.payload.fromUserId, pc);
        } catch {
          // Ignore stale answer
        }
        return;
      }

      if (msg.type === 'call:ice-candidate') {
        if (!curInfo || msg.payload.callId !== curInfo.callId) return;
        const pc = pcsRef.current.get(msg.payload.fromUserId);
        if (pc && pc.remoteDescription) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(msg.payload.candidate));
          } catch {
            // Ignore candidate mismatch
          }
        } else {
          const list = pendingIceRef.current.get(msg.payload.fromUserId) || [];
          list.push(msg.payload.candidate);
          pendingIceRef.current.set(msg.payload.fromUserId, list);
        }
        return;
      }

      if (msg.type === 'call:media-state') {
        if (!curInfo || msg.payload.callId !== curInfo.callId) return;
        upsertRemotePeer(msg.payload.userId, {
          audioMuted: msg.payload.audioMuted,
          videoEnabled: msg.payload.videoEnabled,
          screenSharing: msg.payload.screenSharing,
        });
        return;
      }

      if (msg.type === 'call:peer-left') {
        if (!curInfo || msg.payload.callId !== curInfo.callId) return;
        const pc = pcsRef.current.get(msg.payload.userId);
        if (pc) {
          pc.close();
          pcsRef.current.delete(msg.payload.userId);
        }
        pendingIceRef.current.delete(msg.payload.userId);
        setRemotePeers((prev) => prev.filter((p) => p.userId !== msg.payload.userId));
        return;
      }

      if (msg.type === 'call:ended') {
        if (!curInfo || msg.payload.callId !== curInfo.callId) return;
        const dur = msg.payload.durationSeconds || 0;
        let status: CallLogStatus = 'completed';
        if (msg.payload.reason === 'missed') status = 'missed';
        else if (msg.payload.reason === 'declined' || msg.payload.reason === 'busy') status = 'declined';
        else if (msg.payload.reason === 'canceled') status = 'canceled';
        else if (dur === 0 && !curInfo.connectedAt) status = 'canceled';
        if (curPhase === 'active' || curPhase === 'connecting') {
          onNotifyRef.current('Call ended');
        }
        resetToIdle(curInfo, status, dur);
      }
    });

    client.connect(currentUser.id);

    return () => {
      unsubscribe();
      client.disconnect();
      signalingRef.current = null;
    };
  }, [
    currentUser?.id,
    broadcastMediaState,
    flushPendingIce,
    getOrCreatePeerConnection,
    resetToIdle,
    sendOfferToPeer,
    stopRingTone,
    upsertRemotePeer,
  ]);

  const startCall = useCallback(
    async (input: StartCallInput) => {
      const me = currentUserRef.current;
      if (!me) return;
      if (phaseRef.current !== 'idle') {
        onNotifyRef.current('You are already in a call.');
        return;
      }
      const targetUserIds = input.targetUsers.map((u) => u.id).filter((id) => id && id !== me.id);
      if (targetUserIds.length === 0) {
        onNotifyRef.current('No other participants available to call.');
        return;
      }
      let media: { stream: MediaStream; gotVideo: boolean };
      try {
        media = await acquireLocalMedia(input.callType);
      } catch (err) {
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'Microphone permission denied. Allow access in your browser to call.'
            : 'Could not access microphone/camera.';
        onNotifyRef.current(msg);
        return;
      }

      const callId = crypto.randomUUID();
      const firstTarget = input.targetUsers[0];
      const info: ActiveCallInfo = {
        callId,
        conversationId: input.conversationId,
        callType: input.callType,
        isGroup: input.isGroup,
        isCaller: true,
        conversationTitle: input.conversationTitle,
        remoteLabel: input.isGroup ? input.conversationTitle : firstTarget?.name || input.conversationTitle,
        remoteAvatarUrl: input.isGroup ? undefined : firstTarget?.avatarUrl,
        targetUserIds,
      };

      localStreamRef.current = media.stream;
      setLocalStream(media.stream);
      setAudioMuted(false);
      setVideoEnabled(media.gotVideo);
      setScreenSharing(false);
      setFacingMode('user');
      setCallInfo(info);
      setPhase('outgoing');
      setMinimized(false);
      setCallStatusText('Calling...');
      for (const target of input.targetUsers) {
        upsertRemotePeer(target.id, { name: target.name, avatarUrl: target.avatarUrl });
      }

      stopRingTone();
      stopToneRef.current = createToneLoop('outgoing');
      ringTimerRef.current = setTimeout(() => {
        if (phaseRef.current === 'outgoing' && callInfoRef.current?.callId === callId) {
          signalingRef.current?.send('call:hangup', { callId, reason: 'missed' });
          onNotifyRef.current('No answer');
          resetToIdle(callInfoRef.current, 'missed', 0);
        }
      }, RING_TIMEOUT_MS);

      signalingRef.current?.send('call:invite', {
        callId,
        conversationId: input.conversationId,
        callType: input.callType,
        targetUserIds,
        callerName: me.name,
        callerAvatarUrl: me.avatarUrl || '',
        conversationTitle: input.conversationTitle,
        isGroup: input.isGroup,
      });
    },
    [acquireLocalMedia, resetToIdle, stopRingTone, upsertRemotePeer]
  );

  const acceptCall = useCallback(async () => {
    const me = currentUserRef.current;
    const info = callInfoRef.current;
    if (!me || !info || phaseRef.current !== 'incoming') return;
    stopRingTone();

    let media: { stream: MediaStream; gotVideo: boolean };
    try {
      media = await acquireLocalMedia(info.callType);
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Microphone permission denied. Cannot answer call.'
          : 'Could not access microphone/camera.';
      onNotifyRef.current(msg);
      signalingRef.current?.send('call:reject', {
        callId: info.callId,
        userName: me.name,
        reason: 'declined',
      });
      resetToIdle(info, 'declined', 0);
      return;
    }

    localStreamRef.current = media.stream;
    setLocalStream(media.stream);
    setAudioMuted(false);
    setVideoEnabled(media.gotVideo);
    setScreenSharing(false);
    setFacingMode('user');
    setPhase('connecting');
    setCallStatusText('Connecting...');

    signalingRef.current?.send('call:accept', {
      callId: info.callId,
      userName: me.name,
      userAvatarUrl: me.avatarUrl || '',
    });
  }, [acquireLocalMedia, resetToIdle, stopRingTone]);

  const declineCall = useCallback(() => {
    const me = currentUserRef.current;
    const info = callInfoRef.current;
    if (!me || !info) return;
    signalingRef.current?.send('call:reject', {
      callId: info.callId,
      userName: me.name,
      reason: 'declined',
    });
    resetToIdle(null);
  }, [resetToIdle]);

  const endCall = useCallback(() => {
    const info = callInfoRef.current;
    const curPhase = phaseRef.current;
    if (!info) {
      resetToIdle(null);
      return;
    }
    const reason: CallLogStatus =
      curPhase === 'outgoing' ? 'canceled' : 'completed';
    const serverReason = curPhase === 'outgoing' ? 'canceled' : 'ended';
    const durationSeconds = info.connectedAt
      ? Math.max(0, Math.round((Date.now() - info.connectedAt) / 1000))
      : 0;
    signalingRef.current?.send('call:hangup', {
      callId: info.callId,
      reason: serverReason,
    });
    resetToIdle(info, reason, durationSeconds);
  }, [resetToIdle]);

  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    const info = callInfoRef.current;
    if (!stream) return;
    const nextMuted = !audioMutedRef.current;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    setAudioMuted(nextMuted);
    if (info) {
      broadcastMediaState(info.callId, nextMuted, videoEnabledRef.current, screenSharingRef.current);
    }
  }, [broadcastMediaState]);

  const toggleCamera = useCallback(async () => {
    const stream = localStreamRef.current;
    const info = callInfoRef.current;
    if (!stream || !info) return;

    const currentVideoTracks = stream.getVideoTracks();
    if (currentVideoTracks.length === 0) {
      // Upgrading from voice call to video call
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        const newTrack = camStream.getVideoTracks()[0];
        if (!newTrack) return;
        cameraTrackRef.current = newTrack;
        stream.addTrack(newTrack);
        setLocalStream(new MediaStream(stream.getTracks()));
        setVideoEnabled(true);
        setCallInfo((prev) => (prev ? { ...prev, callType: 'video' } : prev));
        // Renegotiate with all connected peers
        for (const [peerId, pc] of pcsRef.current.entries()) {
          pc.addTrack(newTrack, stream);
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          signalingRef.current?.send('call:offer', {
            callId: info.callId,
            toUserId: peerId,
            sdp: pc.localDescription || offer,
          });
        }
        broadcastMediaState(info.callId, audioMutedRef.current, true, screenSharingRef.current);
      } catch {
        onNotifyRef.current('Could not start camera.');
      }
      return;
    }

    const nextEnabled = !videoEnabledRef.current;
    if (cameraTrackRef.current) {
      cameraTrackRef.current.enabled = nextEnabled;
    } else {
      currentVideoTracks.forEach((t) => {
        t.enabled = nextEnabled;
      });
    }
    setVideoEnabled(nextEnabled);
    broadcastMediaState(info.callId, audioMutedRef.current, nextEnabled, screenSharingRef.current);
  }, [broadcastMediaState, facingMode]);

  const flipCamera = useCallback(async () => {
    const stream = localStreamRef.current;
    if (!stream || screenSharingRef.current) return;
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    try {
      const nextCam = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: nextFacing }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      const newTrack = nextCam.getVideoTracks()[0];
      if (!newTrack) return;
      const oldTrack = cameraTrackRef.current;
      if (oldTrack) {
        stream.removeTrack(oldTrack);
        oldTrack.stop();
      }
      cameraTrackRef.current = newTrack;
      newTrack.enabled = videoEnabledRef.current;
      stream.addTrack(newTrack);
      for (const pc of pcsRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) await sender.replaceTrack(newTrack);
      }
      setLocalStream(new MediaStream(stream.getTracks()));
      setFacingMode(nextFacing);
    } catch {
      onNotifyRef.current('Could not switch camera.');
    }
  }, [facingMode]);

  const stopScreenShare = useCallback(async () => {
    const info = callInfoRef.current;
    const stream = localStreamRef.current;
    const screenStream = screenStreamRef.current;
    if (!screenStream) return;
    screenStream.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    setScreenSharing(false);

    const camTrack = cameraTrackRef.current;
    for (const pc of pcsRef.current.values()) {
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) {
        await sender.replaceTrack(camTrack || null).catch(() => {});
      }
    }
    if (stream) {
      stream.getVideoTracks().forEach((t) => {
        if (t !== camTrack) stream.removeTrack(t);
      });
      if (camTrack && !stream.getVideoTracks().includes(camTrack)) {
        stream.addTrack(camTrack);
      }
      setLocalStream(new MediaStream(stream.getTracks()));
    }
    if (info) {
      broadcastMediaState(info.callId, audioMutedRef.current, Boolean(camTrack && videoEnabledRef.current), false);
    }
  }, [broadcastMediaState]);

  const toggleScreenShare = useCallback(async () => {
    const info = callInfoRef.current;
    const stream = localStreamRef.current;
    if (!info || !stream) return;

    if (screenSharingRef.current) {
      await stopScreenShare();
      return;
    }

    if (!navigator.mediaDevices?.getDisplayMedia) {
      onNotifyRef.current('Screen sharing is not supported on this device.');
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) return;
      screenStreamRef.current = displayStream;
      setScreenSharing(true);

      let hadVideoSender = false;
      for (const pc of pcsRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          hadVideoSender = true;
          await sender.replaceTrack(screenTrack);
        } else {
          pc.addTrack(screenTrack, stream);
        }
      }

      if (!hadVideoSender) {
        for (const [peerId, pc] of pcsRef.current.entries()) {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          signalingRef.current?.send('call:offer', {
            callId: info.callId,
            toUserId: peerId,
            sdp: pc.localDescription || offer,
          });
        }
      }

      screenTrack.onended = () => {
        stopScreenShare().catch(() => {});
      };

      const previewTracks = [...stream.getAudioTracks(), screenTrack];
      setLocalStream(new MediaStream(previewTracks));
      broadcastMediaState(info.callId, audioMutedRef.current, true, true);
    } catch {
      // User canceled screen share picker
    }
  }, [broadcastMediaState, stopScreenShare]);

  useEffect(() => {
    return () => {
      cleanupMediaAndPeers();
    };
  }, [cleanupMediaAndPeers]);

  return {
    phase,
    callInfo,
    localStream,
    remotePeers,
    audioMuted,
    videoEnabled,
    screenSharing,
    facingMode,
    minimized,
    elapsedSeconds,
    callStatusText,
    setMinimized,
    startCall,
    acceptCall,
    declineCall,
    endCall,
    toggleMute,
    toggleCamera,
    flipCamera,
    toggleScreenShare,
  };
}
