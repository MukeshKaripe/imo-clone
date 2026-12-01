export interface User {
  id: number;
  phoneNumber: string;
  displayName: string;
  avatarUrl?: string | null;
  bio?: string | null;
  isOnline: boolean;
  lastSeenAt?: string | null;
}

export interface ChatMemberUser {
  id: number;
  displayName: string;
  phoneNumber: string;
  avatarUrl?: string | null;
  isOnline: boolean;
  lastSeenAt?: string | null;
}

export interface ChatRoom {
  id: number;
  name: string;
  isGroup: boolean;
  avatarUrl?: string | null;
  lastMessagePreview?: string | null;
  lastMessageAt?: string | null;
  unreadCount: number;
  isOnline: boolean;
  lastSeenAt?: string | null;
  directUserId?: number | null;
  members: ChatMemberUser[];
}

export interface ReplyMessage {
  id: number;
  senderName: string;
  content: string;
  messageType: string;
}

export interface Message {
  id: number;
  chatRoomId: number;
  senderId: number;
  senderName: string;
  senderAvatar?: string | null;
  content: string;
  messageType: 'text' | 'image' | 'audio' | 'video' | 'file' | 'call';
  mediaUrl?: string | null;
  durationSeconds?: number | null;
  replyToMessageId?: number | null;
  replyToMessage?: ReplyMessage | null;
  isDelivered?: boolean;
  isRead: boolean;
  createdAt: string;
}

export interface CallLog {
  id: number;
  callerId: number;
  callerName: string;
  callerAvatar?: string | null;
  receiverId?: number | null;
  receiverName?: string | null;
  receiverAvatar?: string | null;
  chatRoomId?: number | null;
  callType: 'audio' | 'video';
  status: 'completed' | 'missed' | 'rejected' | 'busy' | 'canceled';
  durationSeconds: number;
  startedAt: string;
  isOutgoing: boolean;
}

export type CallType = 'audio' | 'video';

export type CallState = 'idle' | 'calling' | 'incoming' | 'connected' | 'ended';

export interface IncomingCallData {
  callerId: number;
  callerName: string;
  callerAvatar?: string | null;
  callerPhone: string;
  callType: CallType;
  offer: RTCSessionDescriptionInit;
  chatRoomId?: number | null;
}

export interface GroupParticipant {
  userId: number;
  displayName: string;
  avatarUrl?: string | null;
  stream?: MediaStream;
  isMuted?: boolean;
  isVideoOff?: boolean;
}
