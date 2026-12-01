import React, { useEffect, useRef } from 'react';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  PhoneOff,
  SwitchCamera,
  Users,
} from 'lucide-react';
import { CallState, CallType, GroupParticipant } from '../../types';
import { ActivePeerInfo } from '../../hooks/useWebRTC';
import { Avatar } from '../common/Avatar';

interface CallModalProps {
  isOpen: boolean;
  callState: CallState;
  callType: CallType;
  isGroupCall: boolean;
  activePeer: ActivePeerInfo | null;
  groupParticipants: GroupParticipant[];
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  isMuted: boolean;
  isVideoOff: boolean;
  facingMode: 'user' | 'environment';
  durationSeconds: number;
  onEndCall: () => void;
  onSwitchCamera: () => void;
  onToggleMute: () => void;
  onToggleVideo: () => void;
}

export const CallModal: React.FC<CallModalProps> = ({
  isOpen,
  callState,
  callType,
  isGroupCall,
  activePeer,
  groupParticipants,
  localStream,
  remoteStream,
  isMuted,
  isVideoOff,
  facingMode,
  durationSeconds,
  onEndCall,
  onSwitchCamera,
  onToggleMute,
  onToggleVideo,
}) => {
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  // Attach local stream
  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
      localVideoRef.current.play().catch(() => {});
    }
  }, [localStream, callType, isVideoOff, callState, isOpen]);

  // Attach remote stream for 1-on-1 (video and audio)
  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
      remoteVideoRef.current.play().catch(() => {});
    }
    if (remoteAudioRef.current && remoteStream) {
      remoteAudioRef.current.srcObject = remoteStream;
      remoteAudioRef.current.play().catch(() => {});
    }
  }, [remoteStream, callType, callState, isOpen]);

  if (!isOpen || callState === 'idle') return null;

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const isCalling = callState === 'calling';
  const hasRemoteVideo = !!remoteStream && remoteStream.getVideoTracks().length > 0;
  const hasLocalVideo = !!localStream && localStream.getVideoTracks().length > 0 && !isVideoOff;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950 flex flex-col justify-between text-white overflow-hidden animate-fade-in select-none">
      {/* Top Overlay Bar */}
      <div className="absolute top-0 inset-x-0 p-4 sm:p-6 flex items-center justify-between z-20 bg-gradient-to-b from-black/80 to-transparent">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-imo-blue/30 backdrop-blur-md flex items-center justify-center font-bold text-imo-blue border border-imo-blue/30">
            imo
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold">
              {isGroupCall
                ? 'Group Video Conference'
                : activePeer?.displayName || 'Family Member'}
            </h2>
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>
                {isCalling
                  ? 'Calling...'
                  : `${isGroupCall ? `${groupParticipants.length + 1} Participants • ` : ''}${formatTimer(durationSeconds)}`}
              </span>
            </div>
          </div>
        </div>

        {/* Camera facing badge */}
        {callType === 'video' && !isVideoOff && (
          <div className="px-3 py-1 rounded-full bg-black/40 backdrop-blur-md border border-white/10 text-xs font-medium text-slate-300 flex items-center gap-1.5">
            <SwitchCamera className="w-3.5 h-3.5 text-imo-blue" />
            <span className="capitalize">{facingMode} Camera</span>
          </div>
        )}
      </div>

      {/* Main Calling Content Area */}
      <div className="flex-1 relative flex items-center justify-center w-full h-full p-2 sm:p-4">
        {isGroupCall ? (
          /* Multi-Participant Group Call Mesh Grid */
          <div className="w-full h-full max-w-6xl grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 pt-20 pb-24 items-center justify-center">
            {/* Local Video Tile */}
            <div className="relative w-full h-full max-h-[380px] bg-slate-900 rounded-3xl overflow-hidden shadow-xl border border-white/10 flex items-center justify-center">
              {callType === 'video' && !isVideoOff && localStream ? (
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
                />
              ) : (
                <div className="flex flex-col items-center">
                  <div className="w-16 h-16 rounded-full bg-imo-blue/20 flex items-center justify-center text-imo-blue mb-2 font-bold text-xl">
                    You
                  </div>
                  <span className="text-xs text-slate-400">Camera Off</span>
                </div>
              )}
              <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-xl bg-black/60 backdrop-blur-sm text-[11px] font-semibold flex items-center gap-1.5">
                <span>You ({facingMode})</span>
                {isMuted && <MicOff className="w-3 h-3 text-red-400" />}
              </div>
            </div>

            {/* Other Participants Video Tiles */}
            {groupParticipants.map((participant) => (
              <GroupParticipantTile key={participant.userId} participant={participant} />
            ))}

            {groupParticipants.length === 0 && (
              <div className="col-span-1 sm:col-span-2 flex flex-col items-center justify-center text-center p-8 bg-slate-900/40 rounded-3xl border border-white/5">
                <Users className="w-12 h-12 text-slate-500 mb-3 animate-pulse" />
                <h3 className="text-base font-bold text-slate-300">Waiting for other family members to join...</h3>
                <p className="text-xs text-slate-500 mt-1">Group calls are end-to-end mesh encrypted</p>
              </div>
            )}
          </div>
        ) : (
          /* 1-on-1 Audio/Video Call View */
          <div className="relative w-full h-full flex items-center justify-center">
            {/* Dedicated audio element always mounted for 1-on-1 remote audio */}
            <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />
            {callType === 'video' ? (
              <>
                {/* Fullscreen Remote Video (muted because remoteAudioRef handles audio cleanly) */}
                {hasRemoteVideo && !isCalling ? (
                  <video
                    ref={remoteVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover sm:rounded-3xl shadow-2xl"
                  />
                ) : (
                  /* Calling / Connected (Audio-only or Listen-only) Screen */
                  <div className="flex flex-col items-center text-center">
                    <div className="relative mb-6">
                      <div className="w-32 h-32 rounded-full p-1 bg-gradient-to-tr from-imo-blue to-imo-accent animate-pulse">
                        <Avatar
                          src={activePeer?.avatarUrl}
                          name={activePeer?.displayName}
                          alt="Peer"
                          className="w-full h-full rounded-full text-3xl"
                        />
                      </div>
                    </div>
                    <h3 className="text-2xl font-bold">{activePeer?.displayName}</h3>
                    <p className="text-sm text-imo-blue font-medium mt-1">
                      {isCalling
                        ? 'Ringing...'
                        : callState === 'connected'
                        ? `Connected • ${formatTimer(durationSeconds)}`
                        : 'Connecting HD Video...'}
                    </p>
                  </div>
                )}

                {/* Floating PiP Local Video Preview */}
                <div className="absolute bottom-24 right-4 sm:bottom-28 sm:right-8 w-32 h-44 sm:w-44 sm:h-60 rounded-3xl bg-slate-900/90 shadow-2xl border-2 border-white/20 overflow-hidden z-20 group">
                  {hasLocalVideo ? (
                    <video
                      ref={localVideoRef}
                      autoPlay
                      playsInline
                      muted
                      className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-slate-800 text-xs text-slate-400">
                      Camera Off
                    </div>
                  )}

                  {/* Camera flip quick button on PiP */}
                  <button
                    onClick={onSwitchCamera}
                    title="Flip Camera (Front/Rear)"
                    className="absolute top-2 right-2 p-1.5 rounded-full bg-black/60 hover:bg-imo-blue text-white transition-all shadow"
                  >
                    <SwitchCamera className="w-3.5 h-3.5" />
                  </button>
                  <div className="absolute bottom-2 left-2 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-black/60">
                    You
                  </div>
                </div>
              </>
            ) : (
              /* Audio Call Centerpiece */
              <div className="flex flex-col items-center text-center">
                <div className="relative mb-6">
                  <div className="w-36 h-36 rounded-full p-1 bg-gradient-to-tr from-imo-blue to-imo-accent shadow-2xl shadow-imo-blue/30 animate-pulse">
                    <Avatar
                      src={activePeer?.avatarUrl}
                      name={activePeer?.displayName}
                      alt="Peer"
                      className="w-full h-full rounded-full text-3xl"
                    />
                  </div>
                </div>
                <h3 className="text-xl font-semibold">{activePeer?.displayName}</h3>
                <p className="text-sm text-slate-400 mt-1 font-normal">
                  {isCalling ? 'Calling family member...' : formatTimer(durationSeconds)}
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Floating Bottom Call Control Bar */}
      <div className="absolute bottom-6 inset-x-0 flex items-center justify-center z-30 pointer-events-auto">
        <div className="flex items-center gap-3 sm:gap-4 px-6 py-3.5 rounded-full bg-slate-900/90 backdrop-blur-xl border border-white/10 shadow-2xl">
          {/* Mic Mute / Unmute */}
          <button
            onClick={onToggleMute}
            className={`w-12 h-12 rounded-full flex items-center justify-center transition-all ${
              isMuted
                ? 'bg-red-500/20 text-red-500 hover:bg-red-500/30'
                : 'bg-white/10 text-white hover:bg-white/20'
            }`}
            title={isMuted ? 'Unmute Mic' : 'Mute Mic'}
          >
            {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>

          {/* Video Track On / Off */}
          {callType === 'video' && (
            <button
              onClick={onToggleVideo}
              className={`w-12 h-12 rounded-full flex items-center justify-center transition-all ${
                isVideoOff
                  ? 'bg-red-500/20 text-red-500 hover:bg-red-500/30'
                : 'bg-white/10 text-white hover:bg-white/20'
              }`}
              title={isVideoOff ? 'Turn Camera On' : 'Turn Camera Off'}
            >
              {isVideoOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
            </button>
          )}

          {/* Front / Rear Camera Switch Button */}
          {callType === 'video' && (
            <button
              onClick={onSwitchCamera}
              className="w-12 h-12 rounded-full bg-white/10 hover:bg-imo-blue text-white flex items-center justify-center transition-all"
              title={`Switch Camera (Currently: ${facingMode})`}
            >
              <SwitchCamera className="w-5 h-5" />
            </button>
          )}

          {/* End Call Button (Red) */}
          <button
            onClick={onEndCall}
            className="w-14 h-14 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center shadow-lg shadow-red-600/40 active:scale-95 transition-all ml-2"
            title="End Call"
          >
            <PhoneOff className="w-6 h-6" />
          </button>
        </div>
      </div>
    </div>
  );
};

// Sub-component for individual participant in group call mesh grid
const GroupParticipantTile: React.FC<{ participant: GroupParticipant }> = ({ participant }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (videoRef.current && participant.stream) {
      videoRef.current.srcObject = participant.stream;
    }
    if (audioRef.current && participant.stream) {
      audioRef.current.srcObject = participant.stream;
      audioRef.current.play().catch((e) => console.warn('Group audio auto-play catch:', e));
    }
  }, [participant.stream]);

  return (
    <div className="relative w-full h-full max-h-[380px] bg-slate-900 rounded-3xl overflow-hidden shadow-xl border border-white/10 flex items-center justify-center">
      <audio ref={audioRef} autoPlay playsInline className="hidden" />
      {participant.stream ? (
        <video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover" />
      ) : (
        <div className="flex flex-col items-center">
          <Avatar
            src={participant.avatarUrl}
            name={participant.displayName}
            alt={participant.displayName}
            className="w-16 h-16 rounded-full mb-2 ring-2 ring-imo-blue text-lg"
          />
          <span className="text-xs text-slate-400 font-normal">Connecting stream...</span>
        </div>
      )}

      <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-xl bg-black/60 backdrop-blur-sm text-[11px] font-medium flex items-center gap-1.5">
        <span>{participant.displayName}</span>
        {participant.isMuted && <MicOff className="w-3 h-3 text-red-400" />}
      </div>
    </div>
  );
};
