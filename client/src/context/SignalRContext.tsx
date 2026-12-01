import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import * as signalR from '@microsoft/signalr';
import { useAuth } from './AuthContext';
import { Message, IncomingCallData } from '../types';
import { API_ORIGIN } from '../services/api';

interface SignalRContextType {
  connection: signalR.HubConnection | null;
  isConnected: boolean;
  sendMessage: (chatRoomId: number, content: string, messageType?: string, mediaUrl?: string, durationSeconds?: number, replyToMessageId?: number) => Promise<Message | undefined>;
  sendTyping: (chatRoomId: number, isTyping: boolean) => Promise<void>;
  markMessagesRead: (chatRoomId: number, messageId: number) => Promise<void>;
  // WebRTC 1-on-1
  callUser: (targetUserId: number, callType: 'audio' | 'video', offer: RTCSessionDescriptionInit, chatRoomId?: number | null) => Promise<boolean>;
  acceptCall: (callerUserId: number, answer: RTCSessionDescriptionInit) => Promise<void>;
  rejectCall: (callerUserId: number, reason: string, callType?: string, chatRoomId?: number | null) => Promise<void>;
  endCall: (targetUserId: number, durationSeconds: number, callType: string, chatRoomId?: number | null, status?: string) => Promise<void>;
  sendIceCandidate: (targetUserId: number, candidate: RTCIceCandidateInit) => Promise<void>;
  // WebRTC Group Call
  joinGroupCall: (chatRoomId: number, callType: 'audio' | 'video') => Promise<void>;
  sendGroupSignal: (chatRoomId: number, targetUserId: number, signal: unknown) => Promise<void>;
  leaveGroupCall: (chatRoomId: number, durationSeconds?: number, callType?: string) => Promise<void>;
  // Event callbacks registrations
  onReceiveMessage: (handler: (message: Message) => void) => () => void;
  onChatRoomCreated: (handler: (data: { chatRoomId: number; isGroup: boolean }) => void) => () => void;
  onUserTyping: (handler: (data: { chatRoomId: number; userId: number; userName: string; isTyping: boolean }) => void) => () => void;
  onMessageDelivered: (handler: (data: { chatRoomId: number; messageIds: number[] }) => void) => () => void;
  onMessagesRead: (handler: (data: { chatRoomId: number; userId?: number; readerId?: number; messageId?: number; lastReadMessageId?: number }) => void) => () => void;
  onUserPresenceChanged: (handler: (data: { userId: number; isOnline: boolean; lastSeenAt?: string | null }) => void) => () => void;
  onIncomingCall: (handler: (data: IncomingCallData) => void) => () => void;
  onCallAccepted: (handler: (data: { receiverId: number; receiverName: string; receiverAvatar?: string | null; answer: RTCSessionDescriptionInit }) => void) => () => void;
  onCallRejected: (handler: (data: { receiverId: number; reason: string }) => void) => () => void;
  onCallEnded: (handler: (data: { userId: number; durationSeconds: number }) => void) => () => void;
  onReceiveIceCandidate: (handler: (data: { senderId: number; candidate: RTCIceCandidateInit }) => void) => () => void;
  onUserJoinedGroupCall: (handler: (data: { chatRoomId: number; userId: number; displayName: string; avatarUrl?: string | null; callType: string }) => void) => () => void;
  onExistingGroupCallParticipants: (handler: (data: { chatRoomId: number; participants: Array<{ userId: number; displayName: string; avatarUrl?: string | null }> }) => void) => () => void;
  onReceiveGroupSignal: (handler: (data: { chatRoomId: number; senderId: number; senderName: string; senderAvatar?: string | null; signal: unknown }) => void) => () => void;
  onUserLeftGroupCall: (handler: (data: { chatRoomId: number; userId: number }) => void) => () => void;
}

const SignalRContext = createContext<SignalRContextType | undefined>(undefined);

export const SignalRProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { token, isAuthenticated } = useAuth();
  const [connection, setConnection] = useState<signalR.HubConnection | null>(null);
  const [isConnected, setIsConnected] = useState<boolean>(false);

  // Event handlers maps
  const messageListeners = useRef<Set<(message: Message) => void>>(new Set());
  const roomCreatedListeners = useRef<Set<(data: { chatRoomId: number; isGroup: boolean }) => void>>(new Set());
  const typingListeners = useRef<Set<(data: { chatRoomId: number; userId: number; userName: string; isTyping: boolean }) => void>>(new Set());
  const deliveredListeners = useRef<Set<(data: { chatRoomId: number; messageIds: number[] }) => void>>(new Set());
  const readListeners = useRef<Set<(data: { chatRoomId: number; userId?: number; readerId?: number; messageId?: number; lastReadMessageId?: number }) => void>>(new Set());
  const presenceListeners = useRef<Set<(data: { userId: number; isOnline: boolean; lastSeenAt?: string | null }) => void>>(new Set());

  // WebRTC Listeners
  const incomingCallListeners = useRef<Set<(data: IncomingCallData) => void>>(new Set());
  const callAcceptedListeners = useRef<Set<(data: { receiverId: number; receiverName: string; receiverAvatar?: string | null; answer: RTCSessionDescriptionInit }) => void>>(new Set());
  const callRejectedListeners = useRef<Set<(data: { receiverId: number; reason: string }) => void>>(new Set());
  const callEndedListeners = useRef<Set<(data: { userId: number; durationSeconds: number }) => void>>(new Set());
  const iceCandidateListeners = useRef<Set<(data: { senderId: number; candidate: RTCIceCandidateInit }) => void>>(new Set());

  // Group Call Listeners
  const userJoinedGroupListeners = useRef<Set<(data: { chatRoomId: number; userId: number; displayName: string; avatarUrl?: string | null; callType: string }) => void>>(new Set());
  const existingParticipantsListeners = useRef<Set<(data: { chatRoomId: number; participants: Array<{ userId: number; displayName: string; avatarUrl?: string | null }> }) => void>>(new Set());
  const groupSignalListeners = useRef<Set<(data: { chatRoomId: number; senderId: number; senderName: string; senderAvatar?: string | null; signal: unknown }) => void>>(new Set());
  const userLeftGroupListeners = useRef<Set<(data: { chatRoomId: number; userId: number }) => void>>(new Set());

  useEffect(() => {
    if (!isAuthenticated || !token) {
      if (connection) {
        connection.stop();
        setConnection(null);
        setIsConnected(false);
      }
      return;
    }

    const hubConn = new signalR.HubConnectionBuilder()
      .withUrl(`${API_ORIGIN}/hubs/chatcall`, {
        accessTokenFactory: () => token,
        transport: signalR.HttpTransportType.WebSockets | signalR.HttpTransportType.LongPolling,
      })
      .withAutomaticReconnect([0, 2000, 5000, 10000, 20000])
      .configureLogging(signalR.LogLevel.Information)
      .build();

    hubConn.on('ReceiveMessage', (msg: Message) => {
      messageListeners.current.forEach((cb) => cb(msg));
    });

    hubConn.on('ChatRoomCreated', (data) => {
      roomCreatedListeners.current.forEach((cb) => cb(data));
    });

    hubConn.on('UserTyping', (data) => {
      typingListeners.current.forEach((cb) => cb(data));
    });

    hubConn.on('MessageDelivered', (data) => {
      deliveredListeners.current.forEach((cb) => cb(data));
    });

    hubConn.on('MessagesRead', (data) => {
      readListeners.current.forEach((cb) => cb(data));
    });

    hubConn.on('UserPresenceChanged', (data) => {
      presenceListeners.current.forEach((cb) => cb(data));
    });

    // 1-on-1 WebRTC
    hubConn.on('IncomingCall', (raw: any) => {
      const normalized: IncomingCallData = {
        callerId: raw.callerId ?? raw.CallerId,
        callerName: raw.callerName ?? raw.CallerName ?? 'Family Member',
        callerAvatar: raw.callerAvatar ?? raw.CallerAvatar ?? null,
        callerPhone: raw.callerPhone ?? raw.CallerPhone ?? '',
        callType: raw.callType ?? raw.CallType ?? 'audio',
        offer: raw.offer ?? raw.Offer,
        chatRoomId: raw.chatRoomId ?? raw.ChatRoomId ?? null,
      };
      incomingCallListeners.current.forEach((cb) => cb(normalized));
    });

    hubConn.on('CallAccepted', (raw: any) => {
      const normalized = {
        receiverId: raw.receiverId ?? raw.ReceiverId,
        receiverName: raw.receiverName ?? raw.ReceiverName,
        receiverAvatar: raw.receiverAvatar ?? raw.ReceiverAvatar ?? null,
        answer: raw.answer ?? raw.Answer,
      };
      callAcceptedListeners.current.forEach((cb) => cb(normalized));
    });

    hubConn.on('CallRejected', (raw: any) => {
      const normalized = {
        receiverId: raw.receiverId ?? raw.ReceiverId,
        reason: raw.reason ?? raw.Reason ?? 'declined',
      };
      callRejectedListeners.current.forEach((cb) => cb(normalized));
    });

    hubConn.on('CallEnded', (raw: any) => {
      const normalized = {
        userId: raw.userId ?? raw.UserId,
        durationSeconds: raw.durationSeconds ?? raw.DurationSeconds ?? 0,
      };
      callEndedListeners.current.forEach((cb) => cb(normalized));
    });

    hubConn.on('ReceiveIceCandidate', (raw: any) => {
      const normalized = {
        senderId: raw.senderId ?? raw.SenderId,
        candidate: raw.candidate ?? raw.Candidate,
      };
      iceCandidateListeners.current.forEach((cb) => cb(normalized));
    });

    // Group Call
    hubConn.on('UserJoinedGroupCall', (data) => {
      userJoinedGroupListeners.current.forEach((cb) => cb(data));
    });

    hubConn.on('ExistingGroupCallParticipants', (data) => {
      existingParticipantsListeners.current.forEach((cb) => cb(data));
    });

    hubConn.on('ReceiveGroupSignal', (data) => {
      groupSignalListeners.current.forEach((cb) => cb(data));
    });

    hubConn.on('UserLeftGroupCall', (data) => {
      userLeftGroupListeners.current.forEach((cb) => cb(data));
    });

    hubConn
      .start()
      .then(() => {
        setIsConnected(true);
        setConnection(hubConn);
      })
      .catch((err) => {
        console.error('SignalR Connection Error:', err);
      });

    hubConn.onreconnecting(() => setIsConnected(false));
    hubConn.onreconnected(() => setIsConnected(true));
    hubConn.onclose(() => setIsConnected(false));

    return () => {
      hubConn.stop();
    };
  }, [isAuthenticated, token]);

  // Invocation Helpers
  const sendMessage = useCallback(
    async (
      chatRoomId: number,
      content: string,
      messageType = 'text',
      mediaUrl?: string,
      durationSeconds?: number,
      replyToMessageId?: number
    ) => {
      if (connection && isConnected) {
        return await connection.invoke<Message>('SendMessage', {
          chatRoomId,
          content,
          messageType,
          mediaUrl,
          durationSeconds,
          replyToMessageId,
        });
      }
      return undefined;
    },
    [connection, isConnected]
  );

  const sendTyping = useCallback(
    async (chatRoomId: number, isTyping: boolean) => {
      if (connection && isConnected) {
        await connection.invoke('SendTyping', chatRoomId, isTyping);
      }
    },
    [connection, isConnected]
  );

  const markMessagesRead = useCallback(
    async (chatRoomId: number, messageId: number) => {
      if (connection && isConnected) {
        await connection.invoke('MarkMessagesRead', chatRoomId, messageId);
      }
    },
    [connection, isConnected]
  );

  const callUser = useCallback(
    async (targetUserId: number, callType: 'audio' | 'video', offer: RTCSessionDescriptionInit, chatRoomId?: number | null) => {
      if (!connection || !isConnected) {
        throw new Error('Not connected to IMO signaling server');
      }
      return await connection.invoke<boolean>('CallUser', targetUserId, callType, offer, chatRoomId || null);
    },
    [connection, isConnected]
  );

  const acceptCall = useCallback(
    async (callerUserId: number, answer: RTCSessionDescriptionInit) => {
      if (connection && isConnected) {
        await connection.invoke('AcceptCall', callerUserId, answer);
      }
    },
    [connection, isConnected]
  );

  const rejectCall = useCallback(
    async (callerUserId: number, reason: string, callType?: string, chatRoomId?: number | null) => {
      if (connection && isConnected) {
        await connection.invoke('RejectCall', callerUserId, reason, callType || null, chatRoomId || null);
      }
    },
    [connection, isConnected]
  );

  const endCall = useCallback(
    async (targetUserId: number, durationSeconds: number, callType: string, chatRoomId?: number | null, status?: string) => {
      if (connection && isConnected) {
        await connection.invoke('EndCall', targetUserId, durationSeconds, callType, chatRoomId || null, status || null);
      }
    },
    [connection, isConnected]
  );

  const sendIceCandidate = useCallback(
    async (targetUserId: number, candidate: RTCIceCandidateInit) => {
      if (connection && isConnected) {
        await connection.invoke('SendIceCandidate', targetUserId, candidate);
      }
    },
    [connection, isConnected]
  );

  const joinGroupCall = useCallback(
    async (chatRoomId: number, callType: 'audio' | 'video') => {
      if (connection && isConnected) {
        await connection.invoke('JoinGroupCall', chatRoomId, callType);
      }
    },
    [connection, isConnected]
  );

  const sendGroupSignal = useCallback(
    async (chatRoomId: number, targetUserId: number, signal: unknown) => {
      if (connection && isConnected) {
        await connection.invoke('SendGroupSignal', chatRoomId, targetUserId, signal);
      }
    },
    [connection, isConnected]
  );

  const leaveGroupCall = useCallback(
    async (chatRoomId: number, durationSeconds = 0, callType = 'video') => {
      if (connection && isConnected) {
        await connection.invoke('LeaveGroupCall', chatRoomId, durationSeconds, callType);
      }
    },
    [connection, isConnected]
  );

  // Listener subscriptions
  const onReceiveMessage = useCallback((handler: (message: Message) => void) => {
    messageListeners.current.add(handler);
    return () => {
      messageListeners.current.delete(handler);
    };
  }, []);

  const onChatRoomCreated = useCallback((handler: (data: { chatRoomId: number; isGroup: boolean }) => void) => {
    roomCreatedListeners.current.add(handler);
    return () => {
      roomCreatedListeners.current.delete(handler);
    };
  }, []);

  const onUserTyping = useCallback((handler: (data: { chatRoomId: number; userId: number; userName: string; isTyping: boolean }) => void) => {
    typingListeners.current.add(handler);
    return () => {
      typingListeners.current.delete(handler);
    };
  }, []);

  const onMessageDelivered = useCallback((handler: (data: { chatRoomId: number; messageIds: number[] }) => void) => {
    deliveredListeners.current.add(handler);
    return () => {
      deliveredListeners.current.delete(handler);
    };
  }, []);

  const onMessagesRead = useCallback((handler: (data: { chatRoomId: number; userId?: number; readerId?: number; messageId?: number; lastReadMessageId?: number }) => void) => {
    readListeners.current.add(handler);
    return () => {
      readListeners.current.delete(handler);
    };
  }, []);

  const onUserPresenceChanged = useCallback((handler: (data: { userId: number; isOnline: boolean; lastSeenAt?: string | null }) => void) => {
    presenceListeners.current.add(handler);
    return () => {
      presenceListeners.current.delete(handler);
    };
  }, []);

  const onIncomingCall = useCallback((handler: (data: IncomingCallData) => void) => {
    incomingCallListeners.current.add(handler);
    return () => {
      incomingCallListeners.current.delete(handler);
    };
  }, []);

  const onCallAccepted = useCallback((handler: (data: { receiverId: number; receiverName: string; receiverAvatar?: string | null; answer: RTCSessionDescriptionInit }) => void) => {
    callAcceptedListeners.current.add(handler);
    return () => {
      callAcceptedListeners.current.delete(handler);
    };
  }, []);

  const onCallRejected = useCallback((handler: (data: { receiverId: number; reason: string }) => void) => {
    callRejectedListeners.current.add(handler);
    return () => {
      callRejectedListeners.current.delete(handler);
    };
  }, []);

  const onCallEnded = useCallback((handler: (data: { userId: number; durationSeconds: number }) => void) => {
    callEndedListeners.current.add(handler);
    return () => {
      callEndedListeners.current.delete(handler);
    };
  }, []);

  const onReceiveIceCandidate = useCallback((handler: (data: { senderId: number; candidate: RTCIceCandidateInit }) => void) => {
    iceCandidateListeners.current.add(handler);
    return () => {
      iceCandidateListeners.current.delete(handler);
    };
  }, []);

  const onUserJoinedGroupCall = useCallback((handler: (data: { chatRoomId: number; userId: number; displayName: string; avatarUrl?: string | null; callType: string }) => void) => {
    userJoinedGroupListeners.current.add(handler);
    return () => {
      userJoinedGroupListeners.current.delete(handler);
    };
  }, []);

  const onExistingGroupCallParticipants = useCallback((handler: (data: { chatRoomId: number; participants: Array<{ userId: number; displayName: string; avatarUrl?: string | null }> }) => void) => {
    existingParticipantsListeners.current.add(handler);
    return () => {
      existingParticipantsListeners.current.delete(handler);
    };
  }, []);

  const onReceiveGroupSignal = useCallback((handler: (data: { chatRoomId: number; senderId: number; senderName: string; senderAvatar?: string | null; signal: unknown }) => void) => {
    groupSignalListeners.current.add(handler);
    return () => {
      groupSignalListeners.current.delete(handler);
    };
  }, []);

  const onUserLeftGroupCall = useCallback((handler: (data: { chatRoomId: number; userId: number }) => void) => {
    userLeftGroupListeners.current.add(handler);
    return () => {
      userLeftGroupListeners.current.delete(handler);
    };
  }, []);

  return (
    <SignalRContext.Provider
      value={{
        connection,
        isConnected,
        sendMessage,
        sendTyping,
        markMessagesRead,
        callUser,
        acceptCall,
        rejectCall,
        endCall,
        sendIceCandidate,
        joinGroupCall,
        sendGroupSignal,
        leaveGroupCall,
        onReceiveMessage,
        onChatRoomCreated,
        onUserTyping,
        onMessageDelivered,
        onMessagesRead,
        onUserPresenceChanged,
        onIncomingCall,
        onCallAccepted,
        onCallRejected,
        onCallEnded,
        onReceiveIceCandidate,
        onUserJoinedGroupCall,
        onExistingGroupCallParticipants,
        onReceiveGroupSignal,
        onUserLeftGroupCall,
      }}
    >
      {children}
    </SignalRContext.Provider>
  );
};

export const useSignalR = (): SignalRContextType => {
  const context = useContext(SignalRContext);
  if (!context) {
    throw new Error('useSignalR must be used within a SignalRProvider');
  }
  return context;
};
