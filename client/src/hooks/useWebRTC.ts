import { useState, useRef, useEffect, useCallback } from 'react';
import { CallType, CallState, IncomingCallData, GroupParticipant } from '../types';
import { useSignalR } from '../context/SignalRContext';
import { useToast } from '../context/ToastContext';
import { soundEffects } from '../utils/audioRingTone';

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};

const turnServers: RTCIceServer[] = env.VITE_TURN_URL
  ? [
      {
        urls: env.VITE_TURN_URL,
        username: env.VITE_TURN_USERNAME || '',
        credential: env.VITE_TURN_CREDENTIAL || '',
      },
    ]
  : [
      { urls: 'stun:stun.relay.metered.ca:80' },
      {
        urls: 'turn:global.relay.metered.ca:80',
        username: 'e8dd65b92f62154b848b8d9a',
        credential: '1q6v+9dT5o5M2x2B',
      },
      {
        urls: 'turn:global.relay.metered.ca:443?transport=tcp',
        username: 'e8dd65b92f62154b848b8d9a',
        credential: '1q6v+9dT5o5M2x2B',
      },
    ];

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    ...turnServers,
  ],
};

export interface ActivePeerInfo {
  userId: number;
  displayName: string;
  avatarUrl?: string | null;
  phoneNumber?: string;
  chatRoomId?: number | null;
}

export const useWebRTC = () => {
  const signalR = useSignalR();
  const { showToast } = useToast();

  // Call states
  const [callState, setCallState] = useState<CallState>('idle');
  const [callType, setCallType] = useState<CallType>('video');
  const [isGroupCall, setIsGroupCall] = useState<boolean>(false);
  const [activeRoomId, setActiveRoomId] = useState<number | null>(null);
  const [activePeer, setActivePeer] = useState<ActivePeerInfo | null>(null);
  const [incomingCallData, setIncomingCallData] = useState<IncomingCallData | null>(null);

  // Media states
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isVideoOff, setIsVideoOff] = useState<boolean>(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [durationSeconds, setDurationSeconds] = useState<number>(0);

  // Group Mesh participants
  const [groupParticipants, setGroupParticipants] = useState<Map<number, GroupParticipant>>(new Map());

  // Refs for WebRTC connections and candidates
  const callStateRef = useRef<CallState>('idle');
  const isAnsweringRef = useRef<boolean>(false);
  const hasAcceptedRef = useRef<boolean>(false);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const iceCandidateQueueRef = useRef<RTCIceCandidateInit[]>([]);
  const facingModeRef = useRef<'user' | 'environment'>('user');
  const timerRef = useRef<number | null>(null);
  const ringTimeoutRef = useRef<number | null>(null);
  const durationRef = useRef<number>(0);

  useEffect(() => {
    callStateRef.current = callState;
  }, [callState]);

  // Group Mesh connections: Map<userId, { pc: RTCPeerConnection; candidateQueue: RTCIceCandidateInit[] }>
  const groupPeersRef = useRef<Map<number, { pc: RTCPeerConnection; candidateQueue: RTCIceCandidateInit[] }>>(new Map());

  // Timer helper
  const startTimer = useCallback(() => {
    if (timerRef.current !== null) clearInterval(timerRef.current);
    durationRef.current = 0;
    setDurationSeconds(0);
    timerRef.current = window.setInterval(() => {
      durationRef.current += 1;
      setDurationSeconds(durationRef.current);
    }, 1000);
  }, []);

  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  // Cleanup helper
  const cleanupMediaAndConnections = useCallback(() => {
    stopTimer();
    if (ringTimeoutRef.current !== null) {
      clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = null;
    }
    soundEffects.stopRingtone();
    soundEffects.stopDialTone();

    // Stop local tracks
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        track.stop();
      });
      localStreamRef.current = null;
    }
    setLocalStream(null);

    // Stop remote stream
    if (remoteStreamRef.current) {
      remoteStreamRef.current.getTracks().forEach((track) => track.stop());
      remoteStreamRef.current = null;
    }
    setRemoteStream(null);

    // Close 1-on-1 PC
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close();
      peerConnectionRef.current = null;
    }
    iceCandidateQueueRef.current = [];

    // Close all Group Mesh PCs
    groupPeersRef.current.forEach(({ pc }) => {
      pc.close();
    });
    groupPeersRef.current.clear();
    setGroupParticipants(new Map());

    setCallState('idle');
    callStateRef.current = 'idle';
    isAnsweringRef.current = false;
    hasAcceptedRef.current = false;
    setIsGroupCall(false);
    setActivePeer(null);
    setIncomingCallData(null);
    setIsMuted(false);
    setIsVideoOff(false);
  }, [stopTimer]);

  // Acquire local media stream with progressive fallback (never aborts call if no hardware)
  const getMedia = useCallback(
    async (type: CallType, preferredFacing: 'user' | 'environment' = 'user'): Promise<MediaStream> => {
      const tryGetUserMedia = async (constraints: MediaStreamConstraints): Promise<MediaStream | null> => {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          return null;
        }
        try {
          return await navigator.mediaDevices.getUserMedia(constraints);
        } catch (err) {
          console.warn('[WebRTC] getUserMedia attempt failed:', constraints, err);
          return null;
        }
      };

      let stream: MediaStream | null = null;

      if (type === 'video') {
        // Step 1a: HD video with preferred facingMode
        stream = await tryGetUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: { facingMode: preferredFacing, width: { ideal: 1280 }, height: { ideal: 720 } },
        });

        // Step 1b: Simple facingMode constraint
        if (!stream) {
          stream = await tryGetUserMedia({
            audio: true,
            video: { facingMode: preferredFacing },
          });
        }

        // Step 1c: Generic video + audio
        if (!stream) {
          stream = await tryGetUserMedia({ audio: true, video: true });
        }

        // Step 1d: Audio-only fallback if camera is missing/locked
        if (!stream) {
          stream = await tryGetUserMedia({ audio: true, video: false });
          if (stream) {
            setIsVideoOff(true);
            showToast('Camera unavailable — connecting with audio only', 'info');
          }
        }
      } else {
        // Step 2: Audio-only call
        stream = await tryGetUserMedia({ audio: true, video: false });
      }

      // Step 3: No hardware / device locked fallback (silent listen-only mode)
      if (!stream) {
        console.warn('[WebRTC] No microphone/camera available; proceeding silently in listen-only mode');
        stream = new MediaStream();
        if (type === 'video') {
          setIsVideoOff(true);
        }
      } else {
        stream.getAudioTracks().forEach((track) => {
          track.enabled = true;
        });
      }

      localStreamRef.current = stream;
      setLocalStream(stream);
      facingModeRef.current = preferredFacing;
      setFacingMode(preferredFacing);
      return stream;
    },
    [showToast]
  );

  // Normalize SDP offer/answer payloads
  const normalizeSdp = useCallback((raw: any): RTCSessionDescriptionInit => {
    const inner = raw?.offer ?? raw?.answer ?? raw;
    return {
      type: inner?.type ?? inner?.Type,
      sdp: inner?.sdp ?? inner?.Sdp,
    };
  }, []);

  // Normalize ICE candidate payloads & ignore empty end-of-candidates
  const normalizeCandidate = useCallback((raw: any): RTCIceCandidateInit | null => {
    const inner = raw?.candidate && typeof raw.candidate === 'object' ? raw.candidate : raw;
    const candidateStr = inner?.candidate ?? inner?.Candidate;
    if (!candidateStr || candidateStr === '') {
      return null;
    }
    return {
      candidate: candidateStr,
      sdpMid: inner?.sdpMid ?? inner?.SdpMid ?? null,
      sdpMLineIndex: inner?.sdpMLineIndex ?? inner?.SdpMLineIndex ?? null,
      usernameFragment: inner?.usernameFragment ?? inner?.UsernameFragment ?? null,
    };
  }, []);

  // Setup 1-on-1 RTCPeerConnection
  const createPeerConnection = useCallback(
    (targetUserId: number, type: CallType = 'video', isOfferer = true, attachLocalTracks = true) => {
      const pc = new RTCPeerConnection(RTC_CONFIG);
      peerConnectionRef.current = pc;

      // Send local ICE candidates to target user
      pc.onicecandidate = (event) => {
        if (event.candidate && event.candidate.candidate) {
          signalR.sendIceCandidate(targetUserId, event.candidate.toJSON());
        }
      };

      // Handle remote incoming tracks (always produce new MediaStream reference to trigger re-render)
      pc.ontrack = (event) => {
        console.log('[WebRTC] pc.ontrack fired:', event.track?.kind, 'streams:', event.streams?.length);
        const stream = remoteStreamRef.current || new MediaStream();
        if (event.streams && event.streams[0]) {
          event.streams[0].getTracks().forEach((track) => {
            if (!stream.getTracks().some((t) => t.id === track.id)) {
              stream.addTrack(track);
            }
          });
        } else if (event.track) {
          if (!stream.getTracks().some((t) => t.id === event.track.id)) {
            stream.addTrack(event.track);
          }
        }
        remoteStreamRef.current = stream;
        setRemoteStream(new MediaStream(stream.getTracks()));
      };

      pc.oniceconnectionstatechange = () => {
        console.log('[WebRTC] iceConnectionState:', pc.iceConnectionState);
        if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
          soundEffects.stopDialTone();
          setCallState('connected');
          callStateRef.current = 'connected';
          if (timerRef.current === null) {
            startTimer();
          }
        } else if (pc.iceConnectionState === 'failed') {
          console.warn('[WebRTC] ICE connection failed');
          cleanupMediaAndConnections();
        }
      };

      pc.onconnectionstatechange = () => {
        console.log('[WebRTC] connectionState:', pc.connectionState);
        if (pc.connectionState === 'connected') {
          soundEffects.stopDialTone();
          setCallState('connected');
          callStateRef.current = 'connected';
          if (timerRef.current === null) {
            startTimer();
          }
        } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          cleanupMediaAndConnections();
        }
      };

      if (attachLocalTracks) {
        const tracks = localStreamRef.current?.getTracks() ?? [];
        const hasAudioTrack = tracks.some((t) => t.kind === 'audio');
        const hasVideoTrack = tracks.some((t) => t.kind === 'video');

        if (localStreamRef.current) {
          tracks.forEach((track) => {
            pc.addTrack(track, localStreamRef.current!);
          });
        }

        // Ensure SDP offer still negotiates receive streams when in listen-only / no-hardware mode
        if (isOfferer) {
          if (!hasAudioTrack) {
            pc.addTransceiver('audio', { direction: 'recvonly' });
          }
          if (type === 'video' && !hasVideoTrack) {
            pc.addTransceiver('video', { direction: 'recvonly' });
          }
        }
      }

      return pc;
    },
    [signalR, startTimer, cleanupMediaAndConnections]
  );

  // Flush queued ICE candidates
  const flushIceCandidates = useCallback(
    (pc: RTCPeerConnection, queue: RTCIceCandidateInit[]) => {
      while (queue.length > 0) {
        const rawCandidate = queue.shift();
        const normalized = normalizeCandidate(rawCandidate);
        if (normalized) {
          pc.addIceCandidate(new RTCIceCandidate(normalized)).catch((e) =>
            console.warn('[WebRTC] Failed adding queued candidate', e)
          );
        }
      }
    },
    [normalizeCandidate]
  );

  // --- 1-on-1 Call Actions ---

  // Initiate call
  const startCall = useCallback(
    async (
      targetUserId: number,
      targetUserName: string,
      targetUserAvatar: string | null | undefined,
      type: CallType,
      chatRoomId?: number | null
    ) => {
      console.log('[WebRTC] startCall initiated:', { targetUserId, targetUserName, type, chatRoomId });
      try {
        iceCandidateQueueRef.current = [];
        setCallType(type);
        setCallState('calling');
        callStateRef.current = 'calling';
        setIsGroupCall(false);
        setActivePeer({
          userId: targetUserId,
          displayName: targetUserName,
          avatarUrl: targetUserAvatar,
          chatRoomId,
        });

        // 1. Acquire media
        await getMedia(type, 'user');
        console.log('[WebRTC] Local media acquired for', type);

        // 2. Play dial tone
        soundEffects.startDialTone();

        // 3. Create PeerConnection & Offer
        const pc = createPeerConnection(targetUserId, type, true);
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: type === 'video',
        });
        await pc.setLocalDescription(offer);

        // 4. Send Offer via SignalR
        console.log('[WebRTC] Invoking SignalR CallUser -> targetUserId:', targetUserId);
        const delivered = await signalR.callUser(
          targetUserId,
          type,
          { type: offer.type, sdp: offer.sdp },
          chatRoomId
        );
        console.log('[WebRTC] CallUser invoked. Receiver online:', delivered);

        // 5. Auto-timeout if unanswered after 35s
        if (ringTimeoutRef.current !== null) clearTimeout(ringTimeoutRef.current);
        ringTimeoutRef.current = window.setTimeout(async () => {
          if (callStateRef.current === 'calling') {
            await signalR.endCall(targetUserId, 0, type, chatRoomId, 'missed');
            cleanupMediaAndConnections();
            showToast('No answer • Missed call', 'call');
          }
        }, 35000);
      } catch (err: any) {
        console.error('Failed to start call:', err);
        cleanupMediaAndConnections();
        showToast(err?.message || 'Unable to start call. Please check microphone/camera permissions.', 'error');
      }
    },
    [createPeerConnection, getMedia, signalR, cleanupMediaAndConnections, showToast]
  );

  // Accept incoming call (idempotent: executes at most once per incoming call)
  const acceptIncomingCall = useCallback(async () => {
    if (!incomingCallData || isAnsweringRef.current || hasAcceptedRef.current) {
      console.log('[WebRTC] Ignoring duplicate acceptIncomingCall');
      return;
    }

    isAnsweringRef.current = true;
    hasAcceptedRef.current = true;
    soundEffects.stopRingtone();
    const { callerId, callerName, callerAvatar, callType: incomingType, offer, chatRoomId } = incomingCallData;

    try {
      setCallType(incomingType);
      setActivePeer({
        userId: callerId,
        displayName: callerName,
        avatarUrl: callerAvatar,
        chatRoomId,
      });

      // 1. Acquire media
      await getMedia(incomingType, 'user');

      // 2. Create PeerConnection (setRemoteDescription first, then add local tracks)
      const pc = createPeerConnection(callerId, incomingType, false, false);

      // 3. Set Remote Description (normalized offer)
      const normalizedOffer = normalizeSdp(offer);
      await pc.setRemoteDescription(new RTCSessionDescription(normalizedOffer));

      // 4. Add any local tracks after remote description is set
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      }

      // 5. Flush any queued candidates
      flushIceCandidates(pc, iceCandidateQueueRef.current);

      // 6. Create Answer & Set Local Description
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      // 7. Signal CallAccepted
      await signalR.acceptCall(callerId, { type: answer.type, sdp: answer.sdp });

      setIncomingCallData(null);
      setCallState('connected');
      callStateRef.current = 'connected';
      if (timerRef.current === null) {
        startTimer();
      }
    } catch (err) {
      console.error('Failed to accept call:', err);
      isAnsweringRef.current = false;
      hasAcceptedRef.current = false;
      cleanupMediaAndConnections();
    }
  }, [incomingCallData, getMedia, createPeerConnection, normalizeSdp, flushIceCandidates, signalR, startTimer, cleanupMediaAndConnections]);

  // Reject incoming call
  const rejectIncomingCall = useCallback(
    async (reason = 'declined') => {
      soundEffects.stopRingtone();
      if (incomingCallData) {
        await signalR.rejectCall(
          incomingCallData.callerId,
          reason,
          incomingCallData.callType,
          incomingCallData.chatRoomId
        );
        setIncomingCallData(null);
      }
    },
    [incomingCallData, signalR]
  );

  // End active call (1-on-1 or group)
  const endCall = useCallback(async () => {
    if (ringTimeoutRef.current !== null) {
      clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = null;
    }
    const duration = durationRef.current;
    const status = callStateRef.current === 'calling' ? 'canceled' : 'completed';

    if (isGroupCall && activeRoomId) {
      await signalR.leaveGroupCall(activeRoomId, duration, callType);
    } else if (activePeer) {
      await signalR.endCall(activePeer.userId, duration, callType, activePeer.chatRoomId, status);
    }
    cleanupMediaAndConnections();
  }, [isGroupCall, activeRoomId, activePeer, callType, signalR, cleanupMediaAndConnections]);

  // --- Front & Rear Camera Switching with RTCRtpSender.replaceTrack ---
  const switchCamera = useCallback(async () => {
    if (callType !== 'video' || !localStreamRef.current) return;

    const nextFacingMode = facingModeRef.current === 'user' ? 'environment' : 'user';

    try {
      // 1. Get new video stream with switched facingMode
      let newStream: MediaStream;
      try {
        newStream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { exact: nextFacingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        });
      } catch {
        // Fallback for devices that don't support exact constraint
        newStream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: nextFacingMode,
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        });
      }

      const newVideoTrack = newStream.getVideoTracks()[0];
      if (!newVideoTrack) return;

      // 2. Replace track on 1-on-1 PeerConnection
      if (peerConnectionRef.current) {
        const senders = peerConnectionRef.current.getSenders();
        const videoSender = senders.find((s) => s.track && s.track.kind === 'video');
        if (videoSender) {
          await videoSender.replaceTrack(newVideoTrack);
        }
      }

      // 3. Replace track on all Group Mesh PeerConnections
      for (const [, peer] of groupPeersRef.current.entries()) {
        const senders = peer.pc.getSenders();
        const videoSender = senders.find((s) => s.track && s.track.kind === 'video');
        if (videoSender) {
          await videoSender.replaceTrack(newVideoTrack);
        }
      }

      // 4. Stop old video track & update local stream
      const oldVideoTrack = localStreamRef.current.getVideoTracks()[0];
      if (oldVideoTrack) {
        localStreamRef.current.removeTrack(oldVideoTrack);
        oldVideoTrack.stop();
      }
      localStreamRef.current.addTrack(newVideoTrack);

      // Create new stream reference to trigger React re-render
      const updatedStream = new MediaStream(localStreamRef.current.getTracks());
      localStreamRef.current = updatedStream;
      setLocalStream(updatedStream);

      facingModeRef.current = nextFacingMode;
      setFacingMode(nextFacingMode);
    } catch (err) {
      console.warn('Unable to switch camera:', err);
    }
  }, [callType]);

  // Toggle Mute Audio
  const toggleMute = useCallback(() => {
    if (localStreamRef.current) {
      const audioTracks = localStreamRef.current.getAudioTracks();
      const willMute = !isMuted;
      audioTracks.forEach((track) => {
        track.enabled = !willMute;
      });
      setIsMuted(willMute);
    }
  }, [isMuted]);

  // Toggle Video Track
  const toggleVideo = useCallback(() => {
    if (localStreamRef.current) {
      const videoTracks = localStreamRef.current.getVideoTracks();
      const willDisable = !isVideoOff;
      videoTracks.forEach((track) => {
        track.enabled = !willDisable;
      });
      setIsVideoOff(willDisable);
    }
  }, [isVideoOff]);

  // --- Group Mesh Calling Logic ---

  // Create PeerConnection for a specific group member
  const createGroupPeerConnection = useCallback(
    (chatRoomId: number, targetUserId: number) => {
      const pc = new RTCPeerConnection(RTC_CONFIG);
      const peerData = { pc, candidateQueue: [] as RTCIceCandidateInit[] };
      groupPeersRef.current.set(targetUserId, peerData);

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          signalR.sendGroupSignal(chatRoomId, targetUserId, {
            type: 'candidate',
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (event) => {
        if (event.streams && event.streams[0]) {
          setGroupParticipants((prev) => {
            const next = new Map(prev);
            const existing = next.get(targetUserId);
            if (existing) {
              next.set(targetUserId, { ...existing, stream: event.streams[0] });
            }
            return next;
          });
        }
      };

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      }

      return peerData;
    },
    [signalR]
  );

  // Join group video/audio call
  const startGroupCall = useCallback(
    async (chatRoomId: number, type: CallType = 'video') => {
      try {
        setCallType(type);
        setCallState('connected');
        setIsGroupCall(true);
        setActiveRoomId(chatRoomId);
        startTimer();

        // 1. Acquire media
        await getMedia(type, 'user');

        // 2. Signal join group call
        await signalR.joinGroupCall(chatRoomId, type);
      } catch (err) {
        console.error('Failed to start group call:', err);
        cleanupMediaAndConnections();
      }
    },
    [getMedia, signalR, startTimer, cleanupMediaAndConnections]
  );

  // --- SignalR Event Listeners Registration (stable refs, subscribed once per signalR instance) ---

  const handlersRef = useRef({
    createGroupPeerConnection,
    normalizeSdp,
    normalizeCandidate,
    flushIceCandidates,
    startTimer,
    cleanupMediaAndConnections,
    showToast,
  });

  useEffect(() => {
    handlersRef.current = {
      createGroupPeerConnection,
      normalizeSdp,
      normalizeCandidate,
      flushIceCandidates,
      startTimer,
      cleanupMediaAndConnections,
      showToast,
    };
  }, [
    createGroupPeerConnection,
    normalizeSdp,
    normalizeCandidate,
    flushIceCandidates,
    startTimer,
    cleanupMediaAndConnections,
    showToast,
  ]);

  useEffect(() => {
    // 1. Incoming Call
    const unsubIncoming = signalR.onIncomingCall((data) => {
      console.log('[WebRTC] IncomingCall received:', data);
      if (callStateRef.current === 'idle') {
        isAnsweringRef.current = false;
        hasAcceptedRef.current = false;
        setIncomingCallData(data);
        soundEffects.startRingtone();
      } else {
        // Busy: auto-reject
        signalR.rejectCall(data.callerId, 'busy', data.callType, data.chatRoomId);
      }
    });

    // 2. Call Accepted
    const unsubAccepted = signalR.onCallAccepted(async (data) => {
      console.log('[WebRTC] CallAccepted received from:', data.receiverId);
      if (ringTimeoutRef.current !== null) {
        clearTimeout(ringTimeoutRef.current);
        ringTimeoutRef.current = null;
      }
      soundEffects.stopDialTone();
      if (peerConnectionRef.current) {
        const normalizedAnswer = normalizeSdp(data.answer);
        await peerConnectionRef.current.setRemoteDescription(new RTCSessionDescription(normalizedAnswer));
        flushIceCandidates(peerConnectionRef.current, iceCandidateQueueRef.current);
        setCallState('connected');
        callStateRef.current = 'connected';
        if (timerRef.current === null) {
          startTimer();
        }
      }
    });

    // 3. Call Rejected
    const unsubRejected = signalR.onCallRejected((data) => {
      console.log('[WebRTC] CallRejected received:', data);
      soundEffects.stopDialTone();
      cleanupMediaAndConnections();
      showToast(data.reason === 'busy' ? 'User is busy on another call' : 'Call declined', 'call');
    });

    // 4. Call Ended
    const unsubEnded = signalR.onCallEnded((data) => {
      console.log('[WebRTC] CallEnded received:', data);
      cleanupMediaAndConnections();
    });

    // 5. ICE Candidate
    const unsubIce = signalR.onReceiveIceCandidate((data) => {
      const normalized = normalizeCandidate(data.candidate);
      if (!normalized) return;

      if (peerConnectionRef.current && peerConnectionRef.current.remoteDescription) {
        peerConnectionRef.current.addIceCandidate(new RTCIceCandidate(normalized)).catch((err) =>
          console.warn('[WebRTC] Error adding ice candidate:', err)
        );
      } else {
        iceCandidateQueueRef.current.push(normalized);
      }
    });

    // 6. Group call: Existing participants list (I create offers to all existing peers)
    const unsubExisting = signalR.onExistingGroupCallParticipants(async (data) => {
      for (const p of data.participants) {
        setGroupParticipants((prev) => {
          const next = new Map(prev);
          next.set(p.userId, { userId: p.userId, displayName: p.displayName, avatarUrl: p.avatarUrl });
          return next;
        });

        const { pc } = createGroupPeerConnection(data.chatRoomId, p.userId);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        await signalR.sendGroupSignal(data.chatRoomId, p.userId, {
          type: 'offer',
          sdp: offer,
        });
      }
    });

    // 7. Group call: User joined (Record participant in state)
    const unsubUserJoined = signalR.onUserJoinedGroupCall((data) => {
      setGroupParticipants((prev) => {
        const next = new Map(prev);
        next.set(data.userId, {
          userId: data.userId,
          displayName: data.displayName,
          avatarUrl: data.avatarUrl,
        });
        return next;
      });
    });

    // 8. Group call: Signaling exchange (offer, answer, candidate)
    const unsubGroupSignal = signalR.onReceiveGroupSignal(async (data) => {
      const { chatRoomId, senderId, senderName, senderAvatar, signal } = data;
      const payload = signal as { type: string; sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };

      if (payload.type === 'offer' && payload.sdp) {
        setGroupParticipants((prev) => {
          const next = new Map(prev);
          if (!next.has(senderId)) {
            next.set(senderId, { userId: senderId, displayName: senderName, avatarUrl: senderAvatar });
          }
          return next;
        });

        const { pc } = createGroupPeerConnection(chatRoomId, senderId);
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));

        const peerObj = groupPeersRef.current.get(senderId);
        if (peerObj) {
          flushIceCandidates(pc, peerObj.candidateQueue);
        }

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);

        await signalR.sendGroupSignal(chatRoomId, senderId, {
          type: 'answer',
          sdp: answer,
        });
      } else if (payload.type === 'answer' && payload.sdp) {
        const peerObj = groupPeersRef.current.get(senderId);
        if (peerObj) {
          await peerObj.pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
          flushIceCandidates(peerObj.pc, peerObj.candidateQueue);
        }
      } else if (payload.type === 'candidate' && payload.candidate) {
        const peerObj = groupPeersRef.current.get(senderId);
        if (peerObj) {
          if (peerObj.pc.remoteDescription) {
            peerObj.pc.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch((e) =>
              console.warn('Group ICE error', e)
            );
          } else {
            peerObj.candidateQueue.push(payload.candidate);
          }
        }
      }
    });

    // 9. Group call: User left
    const unsubUserLeft = signalR.onUserLeftGroupCall((data) => {
      const peerObj = groupPeersRef.current.get(data.userId);
      if (peerObj) {
        peerObj.pc.close();
        groupPeersRef.current.delete(data.userId);
      }
      setGroupParticipants((prev) => {
        const next = new Map(prev);
        next.delete(data.userId);
        return next;
      });
    });

    return () => {
      unsubIncoming();
      unsubAccepted();
      unsubRejected();
      unsubEnded();
      unsubIce();
      unsubExisting();
      unsubUserJoined();
      unsubGroupSignal();
      unsubUserLeft();
    };
  }, [signalR]);

  return {
    callState,
    callType,
    isGroupCall,
    activePeer,
    incomingCallData,
    localStream,
    remoteStream,
    groupParticipants: Array.from(groupParticipants.values()),
    isMuted,
    isVideoOff,
    facingMode,
    durationSeconds,
    startCall,
    acceptIncomingCall,
    rejectIncomingCall,
    endCall,
    switchCamera,
    toggleMute,
    toggleVideo,
    startGroupCall,
  };
};
