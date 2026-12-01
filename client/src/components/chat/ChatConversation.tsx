import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Phone,
  Video,
  Send,
  Paperclip,
  Image as ImageIcon,
  Mic,
  Smile,
  X,
  Reply,
  Check,
  CheckCheck,
  CheckCircle2,
  Play,
  Pause,
  Square,
  Users,
  ArrowLeft,
  Plus,
  Trash2,
  FileText,
  Download,
  PhoneMissed,
  PhoneOff,
  PhoneCall,
} from 'lucide-react';
import { ChatRoom, Message } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { useSignalR } from '../../context/SignalRContext';
import { useTranslation } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { api, resolveMediaUrl } from '../../services/api';
import { soundEffects } from '../../utils/audioRingTone';
import { Avatar } from '../common/Avatar';

interface ChatConversationProps {
  room: ChatRoom;
  onStartCall: (targetUserId: number, targetName: string, avatar: string | null | undefined, type: 'audio' | 'video', chatRoomId: number) => void;
  onStartGroupCall: (chatRoomId: number, type: 'audio' | 'video') => void;
  onBack?: () => void;
}

const DEFAULT_QUICK_SYMBOLS = ['❤️', '👍', '📞', '✅'];

const PRESET_SYMBOLS_PALETTE = ['❤️', '👍', '📞', '✅', '🔥', '🎉', '🙏', '😍', '💐', '👋', '😂', '🥰', '💯', '☕', '⚡', '🎂', '👏', '🌟'];

const EMOJI_LIST = ['❤️', '👍', '😊', '😂', '🎉', '🔥', '🙏', '😍', '👋', '✨', '💐', '🥰', '😘', '👏', '🎂', '🌟', '☕', '⚡', '💯', '✅'];

export const ChatConversation: React.FC<ChatConversationProps> = ({
  room,
  onStartCall,
  onStartGroupCall,
  onBack,
}) => {
  const { user } = useAuth();
  const signalR = useSignalR();
  const { t } = useTranslation();
  const { showToast } = useToast();

  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [replyMessage, setReplyMessage] = useState<Message | null>(null);
  const [showEmojis, setShowEmojis] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);

  // Selected Image for attachment preview
  const [selectedImage, setSelectedImage] = useState<{ file: File; previewUrl: string } | null>(null);

  // Customizable Quick Symbols Bar state (persisted in localStorage)
  const [quickSymbols, setQuickSymbols] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('imo_quick_symbols');
      return saved ? JSON.parse(saved) : DEFAULT_QUICK_SYMBOLS;
    } catch {
      return DEFAULT_QUICK_SYMBOLS;
    }
  });
  const [isCustomizingSymbols, setIsCustomizingSymbols] = useState(false);
  const [customSymbolInput, setCustomSymbolInput] = useState('');

  // Audio playback state
  const [playingAudioId, setPlayingAudioId] = useState<number | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

  // Voice Note Recording
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);

  // Load message history
  const loadMessages = useCallback(async () => {
    try {
      const data = await api.getMessages(room.id, 60);
      setMessages(data);
      if (data.length > 0) {
        const lastMsg = data[data.length - 1];
        signalR.markMessagesRead(room.id, lastMsg.id);
      }
    } catch (err) {
      console.error('Error fetching messages:', err);
    }
  }, [room.id, signalR]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  // Scroll to bottom
  const scrollToBottom = (smooth = true) => {
    messagesEndRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
  };

  useEffect(() => {
    scrollToBottom(false);
  }, [messages.length]);

  // Save quick symbols when changed
  const saveQuickSymbols = (newSymbols: string[]) => {
    setQuickSymbols(newSymbols);
    try {
      localStorage.setItem('imo_quick_symbols', JSON.stringify(newSymbols));
    } catch (err) {
      console.warn('Failed to save quick symbols:', err);
    }
  };

  // SignalR Event Subscriptions for this room (handles camelCase and PascalCase)
  useEffect(() => {
    const unsubMsg = signalR.onReceiveMessage((msg: any) => {
      const msgRoomId = msg.chatRoomId ?? msg.ChatRoomId;
      if (msgRoomId === room.id) {
        const normalizedMsg: Message = {
          id: msg.id ?? msg.Id,
          chatRoomId: msgRoomId,
          senderId: msg.senderId ?? msg.SenderId,
          senderName: msg.senderName ?? msg.SenderName,
          senderAvatar: msg.senderAvatar ?? msg.SenderAvatar,
          content: msg.content ?? msg.Content,
          messageType: msg.messageType ?? msg.MessageType ?? 'text',
          mediaUrl: msg.mediaUrl ?? msg.MediaUrl,
          durationSeconds: msg.durationSeconds ?? msg.DurationSeconds,
          replyToMessageId: msg.replyToMessageId ?? msg.ReplyToMessageId,
          replyToMessage: msg.replyToMessage ?? msg.ReplyToMessage,
          isDelivered: msg.isDelivered ?? msg.IsDelivered ?? false,
          isRead: msg.isRead ?? msg.IsRead ?? false,
          createdAt: msg.createdAt ?? msg.CreatedAt ?? new Date().toISOString(),
        };

        setMessages((prev) => {
          if (prev.some((m) => m.id === normalizedMsg.id)) return prev;
          return [...prev, normalizedMsg];
        });

        soundEffects.playMessagePing();
        if (normalizedMsg.senderId !== user?.id) {
          signalR.markMessagesRead(room.id, normalizedMsg.id);
        }
      }
    });

    const unsubTyping = signalR.onUserTyping((data: any) => {
      const roomId = data.chatRoomId ?? data.ChatRoomId;
      const userId = data.userId ?? data.UserId;
      const userName = data.userName ?? data.UserName;
      const typing = data.isTyping ?? data.IsTyping;

      if (roomId === room.id && userId !== user?.id) {
        setTypingUsers((prev) => {
          if (typing && !prev.includes(userName)) {
            return [...prev, userName];
          } else if (!typing) {
            return prev.filter((name) => name !== userName);
          }
          return prev;
        });
      }
    });

    const unsubDelivered = signalR.onMessageDelivered((data: any) => {
      const roomId = data.chatRoomId ?? data.ChatRoomId;
      const ids: number[] = data.messageIds ?? data.MessageIds ?? [];

      if (roomId === room.id && ids.length > 0) {
        setMessages((prev) =>
          prev.map((m) => (ids.includes(m.id) ? { ...m, isDelivered: true } : m))
        );
      }
    });

    const unsubRead = signalR.onMessagesRead((data: any) => {
      const roomId = data.chatRoomId ?? data.ChatRoomId;
      const msgId = data.lastReadMessageId ?? data.LastReadMessageId ?? data.messageId ?? data.MessageId;
      const readerId = data.readerId ?? data.ReaderId ?? data.userId ?? data.UserId;

      if (roomId === room.id && readerId !== user?.id) {
        setMessages((prev) =>
          prev.map((m) => (m.id <= msgId ? { ...m, isDelivered: true, isRead: true } : m))
        );
      }
    });

    return () => {
      unsubMsg();
      unsubTyping();
      unsubDelivered();
      unsubRead();
    };
  }, [signalR, room.id, user?.id]);

  // Handle typing debounce
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInputText(e.target.value);

    if (!isTyping) {
      setIsTyping(true);
      signalR.sendTyping(room.id, true);
    }

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    typingTimeoutRef.current = window.setTimeout(() => {
      setIsTyping(false);
      signalR.sendTyping(room.id, false);
    }, 2000);
  };

  // Send message (text or image)
  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputText.trim() && !selectedImage && !replyMessage) return;

    const content = inputText.trim();
    const replyId = replyMessage?.id;
    setInputText('');
    setReplyMessage(null);
    setShowEmojis(false);

    if (isTyping) {
      setIsTyping(false);
      signalR.sendTyping(room.id, false);
    }

    // 1. If image is selected, upload and send
    if (selectedImage) {
      try {
        setUploading(true);
        const img = selectedImage;
        setSelectedImage(null);
        const uploaded = await api.uploadFile(img.file);
        const sent = await signalR.sendMessage(
          room.id,
          content || '📷 Photo',
          'image',
          uploaded.url,
          undefined,
          replyId
        );
        if (sent) {
          setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
        }
      } catch (err) {
        console.error('Image upload failed:', err);
      } finally {
        setUploading(false);
      }
      return;
    }

    // 2. Otherwise send normal text message
    try {
      const sent = await signalR.sendMessage(room.id, content, 'text', undefined, undefined, replyId);
      if (sent) {
        setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
      }
    } catch (err) {
      console.error('Failed to send message:', err);
    }
  };

  // Quick Symbol tap handler
  const handleQuickSymbolTap = async (symbol: string) => {
    if (inputText.trim()) {
      // Append if input already has text
      setInputText((prev) => prev + ' ' + symbol);
    } else {
      // Immediately send as message
      try {
        soundEffects.playMessagePing();
        const sent = await signalR.sendMessage(room.id, symbol, 'text');
        if (sent) {
          setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
        }
      } catch (err) {
        console.error('Error sending quick symbol:', err);
      }
    }
  };

  // Image Selection Handler
  const handleImageSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const previewUrl = URL.createObjectURL(file);
    setSelectedImage({ file, previewUrl });
    if (imageInputRef.current) imageInputRef.current.value = '';
  };

  // Generic file upload handler
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setUploading(true);
      const res = await api.uploadFile(file);
      const isImg = file.type.startsWith('image/');
      const messageType = isImg ? 'image' : 'file';

      const sent = await signalR.sendMessage(
        room.id,
        file.name,
        messageType,
        res.url,
        undefined,
        replyMessage?.id
      );
      if (sent) {
        setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
      }
      showToast(t('uploadSuccess'), 'success');
      setReplyMessage(null);
    } catch (err: any) {
      console.error('File upload error:', err);
      showToast(err.message || t('uploadError'), 'error');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Voice Note Recording
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        if (audioBlob.size > 500 && recordingSeconds > 0) {
          try {
            const uploaded = await api.uploadFile(audioBlob, `voice_note_${Date.now()}.webm`);
            const sent = await signalR.sendMessage(
              room.id,
              '🎤 Voice Note',
              'audio',
              uploaded.url,
              recordingSeconds
            );
            if (sent) {
              setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
            }
          } catch (err) {
            console.error('Voice note send error:', err);
          }
        }
      };

      mediaRecorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      console.warn('Microphone permission required for voice notes:', err);
    }
  };

  const stopRecording = (cancel = false) => {
    if (recordTimerRef.current !== null) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (cancel) {
      audioChunksRef.current = [];
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  // Audio Playback
  const togglePlayAudio = (msgId: number, mediaUrl: string) => {
    if (playingAudioId === msgId) {
      audioPlayerRef.current?.pause();
      setPlayingAudioId(null);
    } else {
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
      }
      const audio = new Audio(resolveMediaUrl(mediaUrl) || mediaUrl);
      audioPlayerRef.current = audio;
      audio.play();
      setPlayingAudioId(msgId);
      audio.onended = () => setPlayingAudioId(null);
    }
  };

  // Call triggers
  const handleInitiateCall = (callType: 'audio' | 'video') => {
    if (room.isGroup) {
      onStartGroupCall(room.id, callType);
    } else {
      const targetId = room.directUserId || room.members.find((m) => m.id !== user?.id)?.id;
      if (targetId) {
        console.log('[ChatConversation] Starting 1-on-1 call:', { targetId, callType, roomId: room.id });
        onStartCall(targetId, room.name, room.avatarUrl, callType, room.id);
      } else {
        console.warn('[ChatConversation] Cannot start call: targetUserId not found for room', room);
      }
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="flex flex-col h-full bg-slate-50/60 dark:bg-slate-950/60 relative font-sans">
      {/* Conversation Top Header */}
      <div className="h-16 px-4 bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shadow-xs z-10">
        <div className="flex items-center gap-3 min-w-0">
          {/* Mobile Back Button */}
          {onBack && (
            <button
              onClick={onBack}
              className="md:hidden p-1.5 -ml-1 rounded-xl text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              title="Back to Chats"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}

          <div className="relative">
            <Avatar
              src={room.avatarUrl}
              name={room.name}
              alt={room.name}
              className="w-10 h-10 rounded-2xl shadow-xs"
            />
            {room.isGroup ? (
              <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-imo-blue text-white flex items-center justify-center text-[9px]">
                <Users className="w-2.5 h-2.5" />
              </span>
            ) : room.isOnline ? (
              <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900" />
            ) : null}
          </div>

          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-white truncate">
              {room.name}
            </h2>
            <p className="text-xs text-slate-400 truncate font-normal">
              {typingUsers.length > 0 ? (
                <span className="text-imo-blue font-medium animate-pulse">
                  {typingUsers.join(', ')} {t('typing')}
                </span>
              ) : room.isGroup ? (
                `${room.members.length} ${t('members')}`
              ) : room.isOnline ? (
                <span className="text-emerald-500 font-medium">{t('online')}</span>
              ) : (
                t('offline')
              )}
            </p>
          </div>
        </div>

        {/* Call Action Buttons */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => handleInitiateCall('audio')}
            title={room.isGroup ? t('groupAudioCall') : t('voiceCall')}
            className="p-2.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-imo-blue hover:text-white transition-all shadow-xs"
          >
            <Phone className="w-4 h-4" />
          </button>
          <button
            onClick={() => handleInitiateCall('video')}
            title={room.isGroup ? t('groupVideoCall') : t('videoCall')}
            className="p-2.5 rounded-full bg-imo-blue text-white hover:bg-imo-darkBlue transition-all shadow-xs shadow-imo-blue/20"
          >
            <Video className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Messages Stream */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.map((msg, index) => {
          const isMe = msg.senderId === user?.id;

          if (msg.messageType === 'call') {
            const [rawType, rawStatus] = (msg.mediaUrl || '').split(':');
            const parsedCallType: 'audio' | 'video' =
              rawType === 'audio' || msg.content.toLowerCase().includes('voice') ? 'audio' : 'video';
            const callStatus = rawStatus || 'completed';
            const isMissedOrDeclined =
              callStatus === 'missed' || callStatus === 'rejected' || callStatus === 'canceled';

            const callDate = new Date(msg.createdAt);
            const formattedDateTime = callDate.toLocaleString([], {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            });

            return (
              <div key={msg.id || index} className="flex justify-center my-2">
                <div className="flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs max-w-sm w-full sm:w-auto">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                      isMissedOrDeclined
                        ? 'bg-red-50 dark:bg-red-950/50 text-red-500'
                        : 'bg-imo-lightBlue dark:bg-imo-blue/20 text-imo-blue'
                    }`}
                  >
                    {callStatus === 'missed' ? (
                      <PhoneMissed className="w-4 h-4" />
                    ) : callStatus === 'rejected' || callStatus === 'canceled' ? (
                      <PhoneOff className="w-4 h-4" />
                    ) : parsedCallType === 'video' ? (
                      <Video className="w-4 h-4" />
                    ) : (
                      <PhoneCall className="w-4 h-4" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {msg.content}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">{formattedDateTime}</div>
                  </div>

                  <button
                    onClick={() => handleInitiateCall(parsedCallType)}
                    title={parsedCallType === 'video' ? t('videoCall') : t('voiceCall')}
                    className="px-2.5 py-1.5 rounded-xl bg-imo-lightBlue dark:bg-imo-blue/20 text-imo-blue hover:bg-imo-blue hover:text-white text-[11px] font-semibold transition-all shrink-0 flex items-center gap-1"
                  >
                    {parsedCallType === 'video' ? (
                      <Video className="w-3 h-3" />
                    ) : (
                      <Phone className="w-3 h-3" />
                    )}
                    <span>Call Back</span>
                  </button>
                </div>
              </div>
            );
          }

          return (
            <div
              key={msg.id || index}
              className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} group`}
            >
              {/* Sender name for group */}
              {room.isGroup && !isMe && (
                <span className="text-[11px] font-medium text-slate-400 mb-1 ml-2">
                  {msg.senderName}
                </span>
              )}

              <div
                className={`max-w-[82%] sm:max-w-[65%] rounded-2xl p-3 shadow-xs relative transition-all ${
                  isMe
                    ? 'bg-gradient-to-r from-imo-blue to-imo-accent text-white rounded-br-xs'
                    : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 rounded-bl-xs border border-slate-100 dark:border-slate-800'
                }`}
              >
                {/* Reply To Banner */}
                {msg.replyToMessage && (
                  <div
                    className={`mb-2 p-2 rounded-xl text-xs border-l-3 ${
                      isMe
                        ? 'bg-black/15 border-white text-white/90'
                        : 'bg-slate-100 dark:bg-slate-800 border-imo-blue text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <div className="font-semibold text-[10px] opacity-80">
                      {msg.replyToMessage.senderName}
                    </div>
                    <div className="truncate text-[11px] font-normal">{msg.replyToMessage.content}</div>
                  </div>
                )}

                {/* Content according to type */}
                {msg.messageType === 'image' && msg.mediaUrl ? (
                  <div className="space-y-1.5">
                    <img
                      src={resolveMediaUrl(msg.mediaUrl)}
                      alt="attachment"
                      className="rounded-xl max-h-72 w-auto object-cover cursor-pointer hover:opacity-95 shadow-xs"
                      onClick={() => window.open(resolveMediaUrl(msg.mediaUrl), '_blank')}
                    />
                    {msg.content && msg.content !== '📷 Photo' && msg.content !== msg.mediaUrl && (
                      <p className="text-sm font-normal pt-1">{msg.content}</p>
                    )}
                  </div>
                ) : msg.messageType === 'audio' && msg.mediaUrl ? (
                  <div className="flex items-center gap-3 py-1 min-w-[180px]">
                    <button
                      onClick={() => togglePlayAudio(msg.id, msg.mediaUrl!)}
                      className={`w-9 h-9 rounded-full flex items-center justify-center shadow-xs transition-all ${
                        isMe
                          ? 'bg-white text-imo-blue hover:bg-slate-100'
                          : 'bg-imo-blue text-white hover:bg-imo-darkBlue'
                      }`}
                    >
                      {playingAudioId === msg.id ? (
                        <Pause className="w-4 h-4 fill-current" />
                      ) : (
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      )}
                    </button>
                    <div className="flex-1">
                      <div className="h-1.5 rounded-full bg-black/15 dark:bg-white/20 overflow-hidden">
                        <div
                          className={`h-full ${isMe ? 'bg-white' : 'bg-imo-blue'} ${
                            playingAudioId === msg.id ? 'w-full animate-pulse' : 'w-1/3'
                          }`}
                        />
                      </div>
                      <div className="flex justify-between text-[10px] mt-1 opacity-80 font-mono font-normal">
                        <span>Voice Note</span>
                        <span>{formatTimer(msg.durationSeconds || 0)}</span>
                      </div>
                    </div>
                  </div>
                ) : msg.messageType === 'file' && msg.mediaUrl ? (
                  <div className="flex items-center gap-3 p-2.5 rounded-xl bg-black/10 dark:bg-white/10 min-w-[210px]">
                    <div
                      className={`p-2.5 rounded-xl ${
                        isMe ? 'bg-white/20 text-white' : 'bg-imo-blue text-white'
                      } flex items-center justify-center shrink-0`}
                    >
                      <FileText className="w-5 h-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-medium truncate">{msg.content || 'Document'}</div>
                      <a
                        href={resolveMediaUrl(msg.mediaUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        download={msg.content || 'download'}
                        className={`inline-flex items-center gap-1 text-[11px] underline mt-0.5 ${
                          isMe ? 'text-white/90 hover:text-white' : 'text-imo-blue hover:text-imo-darkBlue'
                        }`}
                      >
                        <Download className="w-3 h-3" />
                        <span>Download File</span>
                      </a>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm leading-relaxed whitespace-pre-wrap break-words font-normal">
                    {msg.content}
                  </p>
                )}

                {/* Message footer: Time & Read ticks */}
                <div
                  className={`flex items-center justify-end gap-1 mt-1 text-[10px] ${
                    isMe ? 'text-white/80' : 'text-slate-400'
                  }`}
                >
                  <span className="font-normal">
                    {new Date(msg.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  {isMe &&
                    (msg.isRead ? (
                      (() => {
                        const directPeer = !room.isGroup ? room.members.find((m) => m.id !== user?.id) : null;
                        const seenAvatar = directPeer?.avatarUrl ?? (room.isGroup ? room.avatarUrl : null);
                        const seenName = directPeer?.displayName ?? room.name;
                        return seenAvatar ? (
                          <Avatar
                            src={seenAvatar}
                            name={seenName}
                            alt="Seen"
                            className="w-3.5 h-3.5 rounded-full ring-1 ring-white/80"
                          />
                        ) : (
                          <span title="Seen">
                            <CheckCircle2 className="w-3.5 h-3.5 text-white" />
                          </span>
                        );
                      })()
                    ) : msg.isDelivered ? (
                      <span title="Delivered">
                        <CheckCheck className="w-3.5 h-3.5 text-white stroke-[2.2]" />
                      </span>
                    ) : (
                      <span title="Sent">
                        <Check className="w-3.5 h-3.5 text-white/65 stroke-2" />
                      </span>
                    ))}
                </div>
              </div>

              {/* Hover quick reply trigger */}
              <button
                onClick={() => setReplyMessage(msg)}
                className="opacity-0 group-hover:opacity-100 transition-opacity p-1 text-slate-400 hover:text-imo-blue mt-0.5"
                title="Reply"
              >
                <Reply className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      {/* Reply Banner */}
      {replyMessage && (
        <div className="px-4 py-2 bg-slate-100 dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between animate-slide-up">
          <div className="flex items-center gap-2 min-w-0">
            <Reply className="w-4 h-4 text-imo-blue" />
            <div className="text-xs min-w-0">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Replying to {replyMessage.senderName}
              </span>
              <p className="text-slate-500 dark:text-slate-400 truncate text-[11px] font-normal">
                {replyMessage.content}
              </p>
            </div>
          </div>
          <button
            onClick={() => setReplyMessage(null)}
            className="p-1 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Selected Image Attachment Preview Banner */}
      {selectedImage && (
        <div className="px-4 py-2 bg-slate-100 dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between animate-slide-up">
          <div className="flex items-center gap-3">
            <img
              src={selectedImage.previewUrl}
              alt="attachment preview"
              className="w-12 h-12 rounded-xl object-cover ring-2 ring-imo-blue"
            />
            <div className="text-xs">
              <div className="font-medium text-slate-800 dark:text-slate-100 truncate max-w-[200px]">
                {selectedImage.file.name}
              </div>
              <span className="text-[11px] text-slate-400">Ready to send</span>
            </div>
          </div>
          <button
            onClick={() => setSelectedImage(null)}
            className="p-1.5 rounded-full text-slate-400 hover:text-red-500 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
            title="Cancel attachment"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Emoji Picker Popover */}
      {showEmojis && (
        <div className="absolute bottom-24 left-4 z-20 p-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl grid grid-cols-8 gap-2">
          {EMOJI_LIST.map((emoji) => (
            <button
              key={emoji}
              onClick={() => {
                setInputText((prev) => prev + emoji);
              }}
              className="text-lg hover:scale-125 transition-transform p-1 cursor-pointer"
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      {/* Quick Symbol / Emoji Horizontal Pill Bar Directly Above Input */}
      <div className="px-3 pt-2 bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 no-scrollbar">
          {quickSymbols.map((sym, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => handleQuickSymbolTap(sym)}
              className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-imo-lightBlue dark:hover:bg-imo-blue/20 text-slate-700 dark:text-slate-200 hover:text-imo-blue text-sm transition-transform active:scale-90 flex items-center justify-center cursor-pointer shadow-2xs"
              title={`Tap to send ${sym}`}
            >
              <span>{sym}</span>
            </button>
          ))}
        </div>

        {/* Customize Quick Symbols '+' Button */}
        <button
          type="button"
          onClick={() => setIsCustomizingSymbols(true)}
          className="ml-2 p-1.5 rounded-full text-slate-400 hover:text-imo-blue hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex-shrink-0"
          title="Customize Quick Symbols Bar"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      {/* Input Action Bar */}
      <div className="p-3 bg-white dark:bg-slate-900">
        {isRecording ? (
          /* Live Recording Bar */
          <div className="flex items-center justify-between px-4 py-2 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/40">
            <div className="flex items-center gap-3">
              <span className="w-3 h-3 rounded-full bg-red-500 animate-ping" />
              <span className="text-xs font-mono font-medium text-red-600 dark:text-red-400">
                🔴 {t('recordingVoiceNote')} {formatTimer(recordingSeconds)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => stopRecording(true)}
                className="px-3 py-1 rounded-xl text-xs font-medium text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors"
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                onClick={() => stopRecording(false)}
                className="p-2 rounded-xl bg-red-600 text-white hover:bg-red-700 shadow-xs transition-colors"
              >
                <Square className="w-4 h-4 fill-current" />
              </button>
            </div>
          </div>
        ) : (
          /* Normal Message Input Bar */
          <form onSubmit={handleSendMessage} className="flex items-center gap-2">
            {/* Image Attachment Picker */}
            <input
              type="file"
              ref={imageInputRef}
              onChange={handleImageSelected}
              className="hidden"
              accept="image/*"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => imageInputRef.current?.click()}
              className="p-2.5 rounded-full text-slate-400 hover:text-imo-blue hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              title={t('attachPhoto')}
            >
              <ImageIcon className="w-5 h-5" />
            </button>

            {/* Document/File Picker */}
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              className="hidden"
              accept="video/*,audio/*,.pdf,.doc,.docx,.zip,.txt"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="p-2.5 rounded-full text-slate-400 hover:text-imo-blue hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              title={t('sendDocument')}
            >
              <Paperclip className="w-5 h-5" />
            </button>

            {/* Emoji Button */}
            <button
              type="button"
              onClick={() => setShowEmojis((prev) => !prev)}
              className="p-2.5 rounded-full text-slate-400 hover:text-imo-blue hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              title="Emoji"
            >
              <Smile className="w-5 h-5" />
            </button>

            {/* Text input */}
            <input
              type="text"
              value={inputText}
              onChange={handleInputChange}
              placeholder={selectedImage ? t('addCaption') : t('typeMessage')}
              className="flex-1 py-2.5 px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white text-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-imo-blue transition-all font-normal"
            />

            {/* Mic / Send Button */}
            {inputText.trim() || selectedImage ? (
              <button
                type="submit"
                disabled={uploading}
                className="p-2.5 rounded-2xl bg-imo-blue hover:bg-imo-darkBlue text-white shadow-xs shadow-imo-blue/20 transition-all active:scale-95 disabled:opacity-50"
              >
                <Send className="w-5 h-5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={startRecording}
                className="p-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-imo-blue hover:bg-imo-lightBlue dark:hover:bg-imo-blue/20 transition-colors"
                title={t('holdToRecord')}
              >
                <Mic className="w-5 h-5" />
              </button>
            )}
          </form>
        )}
      </div>

      {/* Customize Quick Symbols Modal */}
      {isCustomizingSymbols && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fade-in">
          <div className="bg-white dark:bg-slate-900 w-full max-w-sm rounded-3xl shadow-2xl border border-slate-100 dark:border-slate-800 p-6 overflow-hidden">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-slate-800 dark:text-white">
                Customize Quick Symbols
              </h3>
              <button
                onClick={() => setIsCustomizingSymbols(false)}
                className="p-1 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-400 mb-3 font-normal">
              Active symbols on your chat bar:
            </p>

            {/* Current Active Symbols */}
            <div className="flex flex-wrap gap-2 mb-4 p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-700 min-h-[46px]">
              {quickSymbols.map((sym, i) => (
                <span
                  key={i}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white dark:bg-slate-700 shadow-2xs text-sm"
                >
                  <span>{sym}</span>
                  <button
                    onClick={() => saveQuickSymbols(quickSymbols.filter((_, idx) => idx !== i))}
                    className="text-slate-400 hover:text-red-500"
                    title="Remove"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
              {quickSymbols.length === 0 && (
                <span className="text-xs text-slate-400">No symbols added</span>
              )}
            </div>

            {/* Add Custom Symbol Input */}
            <div className="flex gap-2 mb-4">
              <input
                type="text"
                value={customSymbolInput}
                onChange={(e) => setCustomSymbolInput(e.target.value)}
                placeholder="Type or paste any emoji..."
                className="flex-1 px-3 py-2 text-xs rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-white focus:outline-none focus:ring-1 focus:ring-imo-blue"
              />
              <button
                type="button"
                onClick={() => {
                  if (customSymbolInput.trim() && !quickSymbols.includes(customSymbolInput.trim())) {
                    saveQuickSymbols([...quickSymbols, customSymbolInput.trim()]);
                    setCustomSymbolInput('');
                  }
                }}
                disabled={!customSymbolInput.trim()}
                className="px-3 py-2 rounded-xl bg-imo-blue text-white text-xs font-medium disabled:opacity-50"
              >
                Add
              </button>
            </div>

            <p className="text-xs text-slate-400 mb-2 font-normal">Quick add presets:</p>
            <div className="flex flex-wrap gap-1.5 mb-6">
              {PRESET_SYMBOLS_PALETTE.map((sym, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    if (!quickSymbols.includes(sym)) {
                      saveQuickSymbols([...quickSymbols, sym]);
                    }
                  }}
                  className={`w-8 h-8 rounded-xl flex items-center justify-center text-sm transition-all ${
                    quickSymbols.includes(sym)
                      ? 'bg-imo-lightBlue dark:bg-imo-blue/20 text-imo-blue scale-95 opacity-60'
                      : 'bg-slate-100 dark:bg-slate-800 hover:scale-110'
                  }`}
                >
                  {sym}
                </button>
              ))}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => saveQuickSymbols(DEFAULT_QUICK_SYMBOLS)}
                className="flex-1 py-2 rounded-xl text-xs font-medium text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Reset Defaults
              </button>
              <button
                type="button"
                onClick={() => setIsCustomizingSymbols(false)}
                className="flex-1 py-2 rounded-xl bg-imo-blue text-white text-xs font-medium shadow-xs"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
