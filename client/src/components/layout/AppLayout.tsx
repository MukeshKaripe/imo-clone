import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  MessageSquare,
  Phone,
  Users,
  Sun,
  Moon,
  Sparkles,
  Wifi,
  WifiOff,
  Plus,
  UserPlus,
  X,
  Bell,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useTranslation } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { useSignalR } from '../../context/SignalRContext';
import { useWebRTC } from '../../hooks/useWebRTC';
import { ChatRoom } from '../../types';
import { api } from '../../services/api';
import { soundEffects } from '../../utils/audioRingTone';

import { ChatList } from '../chat/ChatList';
import { ChatConversation } from '../chat/ChatConversation';
import { GroupCreateModal } from '../chat/GroupCreateModal';
import { CallsScreen } from '../calls/CallsScreen';
import { ContactsScreen } from '../contacts/ContactsScreen';
import { ProfileModal } from '../profile/ProfileModal';
import { IncomingCallModal } from '../call/IncomingCallModal';
import { CallModal } from '../call/CallModal';
import { Avatar } from '../common/Avatar';

type ActiveTab = 'chats' | 'calls' | 'contacts';

interface ToastData {
  senderName: string;
  content: string;
  chatRoomId: number;
  avatarUrl?: string | null;
}

export const AppLayout: React.FC = () => {
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { t } = useTranslation();
  const { showToast } = useToast();
  const signalR = useSignalR();
  const webRTC = useWebRTC();

  const [activeTab, setActiveTab] = useState<ActiveTab>('chats');
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [activeRoomId, setActiveRoomId] = useState<number | null>(null);

  // Modals & Mobile Action Menu
  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // In-app Toast Notification state
  const [toast, setToast] = useState<ToastData | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Request browser Notification permission once on login/mount
  useEffect(() => {
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => { });
    }
  }, []);

  // Fetch user rooms
  const loadRooms = useCallback(async () => {
    try {
      const data = await api.getRooms();
      setRooms(data);
      if (data.length > 0 && !activeRoomId && window.innerWidth >= 768) {
        setActiveRoomId(data[0].id);
      }
    } catch (err) {
      console.error('Error fetching rooms:', err);
    }
  }, [activeRoomId]);

  useEffect(() => {
    loadRooms();
  }, [loadRooms]);

  // Update room preview on incoming SignalR messages and trigger notifications
  useEffect(() => {
    const unsub = signalR.onReceiveMessage((msg: any) => {
      const msgRoomId = msg.chatRoomId ?? msg.ChatRoomId;
      const senderId = msg.senderId ?? msg.SenderId;
      const senderName = msg.senderName ?? msg.SenderName ?? 'Family Member';
      const senderAvatar = msg.senderAvatar ?? msg.SenderAvatar;
      const msgType = msg.messageType ?? msg.MessageType ?? 'text';
      const rawContent = msg.content ?? msg.Content ?? '';
      const preview =
        rawContent ||
        (msgType === 'image'
          ? '📷 Photo'
          : msgType === 'audio'
            ? '🎤 Voice message'
            : msgType === 'file'
              ? '📎 Document'
              : 'New message');
      const createdAt = msg.createdAt ?? msg.CreatedAt ?? new Date().toISOString();
      const isCurrentlyActive = msgRoomId === activeRoomId && activeTab === 'chats' && !document.hidden;

      let roomMissing = false;
      setRooms((prev) => {
        const existingIndex = prev.findIndex((r) => r.id === msgRoomId);
        if (existingIndex >= 0) {
          const existing = prev[existingIndex];
          const updated: ChatRoom = {
            ...existing,
            lastMessagePreview: preview,
            lastMessageAt: createdAt,
            unreadCount:
              senderId === user?.id || isCurrentlyActive ? 0 : (existing.unreadCount || 0) + 1,
          };
          const remaining = prev.filter((r) => r.id !== msgRoomId);
          return [updated, ...remaining];
        }

        roomMissing = true;
        const newRoom: ChatRoom = {
          id: msgRoomId,
          name: senderName,
          isGroup: false,
          avatarUrl: senderAvatar || null,
          lastMessagePreview: preview,
          lastMessageAt: createdAt,
          unreadCount: senderId === user?.id || isCurrentlyActive ? 0 : 1,
          isOnline: true,
          directUserId: senderId !== user?.id ? senderId : null,
          members: [],
        };
        return [newRoom, ...prev];
      });

      if (roomMissing) {
        loadRooms();
      }

      // Notification trigger if message is from another user and not currently focused on that chat
      if (senderId !== user?.id && (activeRoomId !== msgRoomId || activeTab !== 'chats' || document.hidden)) {
        soundEffects.playMessageNotification();

        // In-App Toast
        setToast({
          senderName,
          content: preview || 'Sent an attachment',
          chatRoomId: msgRoomId,
          avatarUrl: senderAvatar,
        });

        if (toastTimerRef.current) {
          clearTimeout(toastTimerRef.current);
        }
        toastTimerRef.current = window.setTimeout(() => {
          setToast(null);
        }, 4500);

        // Native Browser Notification
        if ('Notification' in window && Notification.permission === 'granted') {
          try {
            new Notification(`IMO: ${senderName}`, {
              body: preview || 'Sent an attachment',
              icon: senderAvatar || '/imo-icon.svg',
            });
          } catch {
            // Ignore system notification errors
          }
        }
      }
    });

    const unsubRoomCreated = signalR.onChatRoomCreated(() => {
      loadRooms();
    });

    const unsubPresence = signalR.onUserPresenceChanged((data: any) => {
      const uId = data.userId ?? data.UserId;
      const online = data.isOnline ?? data.IsOnline;
      const lastSeen = data.lastSeenAt ?? data.LastSeenAt;
      setRooms((prev) =>
        prev.map((r) => {
          if (r.directUserId === uId) {
            return { ...r, isOnline: online, lastSeenAt: lastSeen };
          }
          return r;
        })
      );
    });

    return () => {
      unsub();
      unsubRoomCreated();
      unsubPresence();
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [signalR, activeRoomId, activeTab, user?.id, loadRooms]);

  // Select room & clear unread badge
  const handleSelectRoom = useCallback((roomId: number) => {
    setActiveRoomId(roomId);
    setRooms((prev) =>
      prev.map((r) => (r.id === roomId ? { ...r, unreadCount: 0 } : r))
    );
  }, []);

  // Handle direct chat from contacts or redial
  const handleStartDirectChat = async (targetUserId: number) => {
    try {
      const room = await api.getOrCreateDirectRoom(targetUserId);
      setRooms((prev) => {
        const exists = prev.some((r) => r.id === room.id);
        return exists ? prev : [room, ...prev];
      });
      setActiveRoomId(room.id);
      setActiveTab('chats');
    } catch (err) {
      console.error('Error opening direct chat:', err);
    }
  };

  // Handle 1-on-1 Call Start
  const handleStartCall = (
    targetUserId: number,
    targetName: string,
    avatar: string | null | undefined,
    type: 'audio' | 'video',
    chatRoomId?: number | null
  ) => {
    webRTC.startCall(targetUserId, targetName, avatar, type, chatRoomId);
  };

  // Handle Group Call Start
  const handleStartGroupCall = (chatRoomId: number, type: 'audio' | 'video') => {
    webRTC.startGroupCall(chatRoomId, type);
  };

  // Handle End Call with Toast
  const handleEndCall = async () => {
    const duration = webRTC.durationSeconds;
    const mins = Math.floor(duration / 60);
    const secs = duration % 60;
    const timeStr = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    await webRTC.endCall();
    showToast(`${t('callEnded')} • ${t('duration')}: ${timeStr}`, 'call');
  };

  // Handle Reject Incoming Call with Toast
  const handleRejectIncomingCall = () => {
    webRTC.rejectIncomingCall();
    showToast(t('callDeclined'), 'call');
  };

  const activeRoom = rooms.find((r) => r.id === activeRoomId);

  // Total unread messages count
  const totalUnread = rooms.reduce((acc, r) => acc + (r.unreadCount || 0), 0);

  return (
    <div className="flex flex-col h-screen w-screen bg-slate-100 dark:bg-slate-950 overflow-hidden font-sans">
      {/* Top In-App Toast Notification Banner */}
      {toast && (
        <div
          onClick={() => {
            setActiveRoomId(toast.chatRoomId);
            setActiveTab('chats');
            setToast(null);
          }}
          className="fixed top-3 inset-x-4 max-w-sm mx-auto z-50 flex items-center justify-between p-3 rounded-2xl bg-white dark:bg-slate-800 shadow-2xl border border-slate-200 dark:border-slate-700 animate-slide-up cursor-pointer hover:scale-[1.02] transition-transform"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative flex-shrink-0">
              <Avatar
                src={toast.avatarUrl}
                name={toast.senderName}
                alt={toast.senderName}
                className="w-10 h-10 rounded-full ring-2 ring-imo-blue/30"
              />
              <span className="absolute -bottom-1 -right-1 p-0.5 rounded-full bg-imo-blue text-white">
                <Bell className="w-2.5 h-2.5" />
              </span>
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                {toast.senderName}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-300 truncate font-normal">
                {toast.content}
              </p>
            </div>
          </div>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setToast(null);
            }}
            className="p-1 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top Main Navigation Bar */}
      <header className="h-16 px-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shadow-xs z-30 flex-shrink-0">
        {/* Left: IMO Brand & Live connection status */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-imo-darkBlue to-imo-accent flex items-center justify-center shadow-xs">
            <span className="text-white font-semibold text-xl tracking-tight select-none">
              imo
            </span>
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-base font-semibold text-slate-800 dark:text-white tracking-tight">
                IMO
              </span>
              <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                {t('adFree')}
              </span>
            </div>
            <div className="flex items-center gap-1 text-[11px] text-slate-400">
              {signalR.isConnected ? (
                <span className="flex items-center gap-1 text-emerald-500 font-medium">
                  <Wifi className="w-3 h-3" /> {t('connected')}
                </span>
              ) : (
                <span className="flex items-center gap-1 text-amber-500 font-medium animate-pulse">
                  <WifiOff className="w-3 h-3" /> {t('connecting')}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Center: Desktop Navigation Tabs (Hidden on mobile md:hidden per requirement) */}
        <nav className="hidden md:flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl">
          <button
            onClick={() => setActiveTab('chats')}
            className={`flex items-center gap-2 px-4 py-1.5 rounded-xl text-xs font-medium transition-all relative ${activeTab === 'chats'
              ? 'bg-white dark:bg-slate-900 text-imo-blue shadow-xs font-semibold'
              : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
              }`}
          >
            <MessageSquare className="w-4 h-4" />
            <span>{t('chats')}</span>
            {totalUnread > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-imo-blue text-white text-[10px] font-semibold">
                {totalUnread}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('calls')}
            className={`flex items-center gap-2 px-4 py-1.5 rounded-xl text-xs font-medium transition-all ${activeTab === 'calls'
              ? 'bg-white dark:bg-slate-900 text-imo-blue shadow-xs font-semibold'
              : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
              }`}
          >
            <Phone className="w-4 h-4" />
            <span>{t('calls')}</span>
          </button>

          <button
            onClick={() => setActiveTab('contacts')}
            className={`flex items-center gap-2 px-4 py-1.5 rounded-xl text-xs font-medium transition-all ${activeTab === 'contacts'
              ? 'bg-white dark:bg-slate-900 text-imo-blue shadow-xs font-semibold'
              : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
              }`}
          >
            <Users className="w-4 h-4" />
            <span>{t('contacts')}</span>
          </button>
        </nav>

        {/* Right: Theme Toggle & User Profile */}
        <div className="flex items-center gap-2">
          {/* Dark / Light Mode Switch */}
          <button
            onClick={toggleTheme}
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="p-2 rounded-xl text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {theme === 'dark' ? (
              <Sun className="w-5 h-5 text-amber-400" />
            ) : (
              <Moon className="w-5 h-5 text-slate-600" />
            )}
          </button>

          {/* User Profile Avatar */}
          <button
            onClick={() => setIsProfileModalOpen(true)}
            className="flex items-center gap-2 p-1 pl-2 rounded-2xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-all"
            title="Profile & Settings"
          >
            <span className="hidden sm:inline text-xs font-medium text-slate-700 dark:text-slate-200">
              {user?.displayName}
            </span>
            <Avatar
              src={user?.avatarUrl}
              name={user?.displayName}
              alt={user?.displayName || 'Avatar'}
              className="w-8 h-8 rounded-full ring-2 ring-imo-blue text-xs"
            />
          </button>
        </div>
      </header>

      {/* Main Body Workspace */}
      <main className="flex-1 flex overflow-hidden relative">
        {/* Left Side Pane: Tab Views */}
        <div
          className={`w-full md:w-80 lg:w-96 flex-shrink-0 h-full ${activeTab === 'chats' && activeRoomId && window.innerWidth < 768 ? 'hidden' : 'flex flex-col'
            }`}
        >
          {activeTab === 'chats' && (
            <ChatList
              rooms={rooms}
              activeRoomId={activeRoomId}
              onSelectRoom={handleSelectRoom}
              onOpenNewGroup={() => setIsGroupModalOpen(true)}
              onStartDirectChat={handleStartDirectChat}
            />
          )}

          {activeTab === 'calls' && (
            <CallsScreen onStartCall={handleStartCall} />
          )}

          {activeTab === 'contacts' && (
            <ContactsScreen
              onStartDirectChat={handleStartDirectChat}
              onStartCall={handleStartCall}
            />
          )}
        </div>

        {/* Right Side Pane: Active Conversation or Welcome Banner */}
        <div
          className={`flex-1 h-full w-full ${!activeRoomId && window.innerWidth < 768 ? 'hidden' : 'flex flex-col'
            }`}
        >
          {activeRoom ? (
            <ChatConversation
              room={activeRoom}
              onStartCall={handleStartCall}
              onStartGroupCall={handleStartGroupCall}
              onBack={() => setActiveRoomId(null)}
            />
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-slate-50/50 dark:bg-slate-950/40">
              <div className="w-16 h-16 rounded-3xl bg-imo-lightBlue dark:bg-imo-blue/20 flex items-center justify-center text-imo-blue mb-4">
                <Sparkles className="w-8 h-8" />
              </div>
              <h2 className="text-lg font-semibold text-slate-800 dark:text-white">
                {t('welcomeTitle')}
              </h2>
              <p className="text-xs text-slate-400 max-w-sm mt-1 leading-relaxed font-normal">
                {t('welcomeSubtitle')}
              </p>
            </div>
          )}
        </div>

        {/* Mobile Floating IMO Blue `+` Speed-Dial Action Menu (fixed bottom-5 right-5 z-40 md:hidden) */}
        <div className="md:hidden">
          {/* Backdrop when menu is open */}
          {isMobileMenuOpen && (
            <div
              onClick={() => setIsMobileMenuOpen(false)}
              className="fixed inset-0 z-35 bg-black/40 backdrop-blur-xs animate-fade-in"
            />
          )}

          {/* Speed-dial options list */}
          {isMobileMenuOpen && (
            <div className="fixed bottom-20 right-5 z-40 flex flex-col items-end gap-2.5 animate-slide-up">
              {/* New Group Option */}
              <button
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  setIsGroupModalOpen(true);
                }}
                className="flex items-center gap-2.5 px-4 py-2 rounded-2xl bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 shadow-xl border border-slate-100 dark:border-slate-700 text-xs font-medium hover:bg-imo-lightBlue/50 transition-all"
              >
                <span>{t('newGroup')}</span>
                <span className="w-8 h-8 rounded-full bg-imo-lightBlue dark:bg-imo-blue/20 text-imo-blue flex items-center justify-center">
                  <UserPlus className="w-4 h-4" />
                </span>
              </button>

              {/* Contacts Option */}
              <button
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  setActiveTab('contacts');
                  setActiveRoomId(null);
                }}
                className="flex items-center gap-2.5 px-4 py-2 rounded-2xl bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 shadow-xl border border-slate-100 dark:border-slate-700 text-xs font-medium hover:bg-imo-lightBlue/50 transition-all"
              >
                <span>{t('contacts')}</span>
                <span className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center">
                  <Users className="w-4 h-4" />
                </span>
              </button>

              {/* Calls Option */}
              <button
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  setActiveTab('calls');
                  setActiveRoomId(null);
                }}
                className="flex items-center gap-2.5 px-4 py-2 rounded-2xl bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 shadow-xl border border-slate-100 dark:border-slate-700 text-xs font-medium hover:bg-imo-lightBlue/50 transition-all"
              >
                <span>{t('calls')}</span>
                <span className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center">
                  <Phone className="w-4 h-4" />
                </span>
              </button>

              {/* Chats Option */}
              <button
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  setActiveTab('chats');
                }}
                className="flex items-center gap-2.5 px-4 py-2 rounded-2xl bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 shadow-xl border border-slate-100 dark:border-slate-700 text-xs font-medium hover:bg-imo-lightBlue/50 transition-all"
              >
                <span>{t('chats')}</span>
                {totalUnread > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-imo-blue text-white text-[10px] font-semibold">
                    {totalUnread}
                  </span>
                )}
                <span className="w-8 h-8 rounded-full bg-imo-blue text-white flex items-center justify-center shadow-xs">
                  <MessageSquare className="w-4 h-4" />
                </span>
              </button>
            </div>
          )}

          {/* Floating IMO Blue `+` Main Trigger Button */}
          <button
            onClick={() => setIsMobileMenuOpen((prev) => !prev)}
            aria-label="Open Mobile Action Menu"
            className="fixed bottom-5 right-5 z-40 w-14 h-14 rounded-full bg-imo-blue text-white shadow-xl shadow-imo-blue/40 flex items-center justify-center transition-transform hover:scale-105 active:scale-95 cursor-pointer"
          >
            <Plus
              className={`w-7 h-7 transition-transform duration-300 ${isMobileMenuOpen ? 'rotate-45' : ''
                }`}
            />
          </button>
        </div>
      </main>

      {/* Group Creation Modal */}
      <GroupCreateModal
        isOpen={isGroupModalOpen}
        onClose={() => setIsGroupModalOpen(false)}
        onGroupCreated={(group) => {
          setRooms((prev) => [group, ...prev]);
          setActiveRoomId(group.id);
          setActiveTab('chats');
          showToast(t('groupCreated'), 'success');
        }}
      />

      {/* Profile Modal */}
      <ProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
      />

      {/* Incoming Call Modal */}
      <IncomingCallModal
        data={webRTC.incomingCallData}
        onAccept={webRTC.acceptIncomingCall}
        onReject={handleRejectIncomingCall}
      />

      {/* Active Call Modal Overlay (1-on-1 & Group Mesh) */}
      <CallModal
        isOpen={webRTC.callState !== 'idle'}
        callState={webRTC.callState}
        callType={webRTC.callType}
        isGroupCall={webRTC.isGroupCall}
        activePeer={webRTC.activePeer}
        groupParticipants={webRTC.groupParticipants}
        localStream={webRTC.localStream}
        remoteStream={webRTC.remoteStream}
        isMuted={webRTC.isMuted}
        isVideoOff={webRTC.isVideoOff}
        facingMode={webRTC.facingMode}
        durationSeconds={webRTC.durationSeconds}
        onEndCall={handleEndCall}
        onSwitchCamera={webRTC.switchCamera}
        onToggleMute={webRTC.toggleMute}
        onToggleVideo={webRTC.toggleVideo}
      />
    </div>
  );
};
