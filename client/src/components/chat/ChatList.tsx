import React, { useState, useEffect } from 'react';
import { Search, UserPlus, Users, MessageSquare, User as UserIcon } from 'lucide-react';
import { ChatRoom, User } from '../../types';
import { useTranslation } from '../../context/LanguageContext';
import { api } from '../../services/api';
import { Avatar } from '../common/Avatar';

type ChatFilter = 'all' | 'unread' | 'contacts';

interface ChatListProps {
  rooms: ChatRoom[];
  activeRoomId: number | null;
  onSelectRoom: (roomId: number) => void;
  onOpenNewGroup: () => void;
  onStartDirectChat: (targetUserId: number) => void;
}

export const ChatList: React.FC<ChatListProps> = ({
  rooms,
  activeRoomId,
  onSelectRoom,
  onOpenNewGroup,
  onStartDirectChat,
}) => {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ChatFilter>('all');
  const [contacts, setContacts] = useState<User[]>([]);
  const [loadingContacts, setLoadingContacts] = useState(false);

  // Load contacts when the Contacts filter chip is active or search changes
  useEffect(() => {
    if (filter !== 'contacts') return;
    let cancelled = false;
    const fetchContacts = async () => {
      try {
        setLoadingContacts(true);
        const data = await api.searchUsers(search.trim());
        if (!cancelled) {
          setContacts(data);
        }
      } catch (err) {
        console.error('Failed to load contacts:', err);
      } finally {
        if (!cancelled) setLoadingContacts(false);
      }
    };
    fetchContacts();
    return () => {
      cancelled = true;
    };
  }, [filter, search]);

  const unreadChatsCount = rooms.filter((r) => (r.unreadCount || 0) > 0).length;

  const filteredRooms = rooms
    .filter((r) => {
      const matchesSearch = r.name.toLowerCase().includes(search.toLowerCase());
      if (!matchesSearch) return false;
      if (filter === 'unread') {
        return (r.unreadCount || 0) > 0;
      }
      return true;
    })
    .sort((a, b) => {
      const timeA = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
      const timeB = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
      return timeB - timeA;
    });

  const formatTime = (dateStr?: string | null) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    const now = new Date();
    const isToday =
      date.getDate() === now.getDate() &&
      date.getMonth() === now.getMonth() &&
      date.getFullYear() === now.getFullYear();

    if (isToday) {
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800">
      {/* Search & Actions Header */}
      <div className="p-3.5 space-y-2.5 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-800 dark:text-white tracking-tight">
            {t('chats')}
          </h2>
          <button
            onClick={onOpenNewGroup}
            title={t('newGroup')}
            className="p-2 rounded-xl bg-imo-lightBlue dark:bg-imo-blue/20 text-imo-blue hover:bg-imo-blue hover:text-white transition-all flex items-center gap-1.5 text-xs font-medium"
          >
            <UserPlus className="w-4 h-4" />
            <span className="hidden sm:inline">{t('newGroup')}</span>
          </button>
        </div>

        {/* Search input */}
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={filter === 'contacts' ? t('searchContacts') : t('searchConversations')}
            className="w-full pl-9 pr-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white text-xs placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-imo-blue transition-all"
          />
        </div>

        {/* Filter Chips: All | Unread | Contacts */}
        <div className="flex items-center gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${
              filter === 'all'
                ? 'bg-imo-blue text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            {t('all')}
          </button>

          <button
            type="button"
            onClick={() => setFilter('unread')}
            className={`px-3 py-1 rounded-full text-xs font-medium transition-all flex items-center gap-1.5 ${
              filter === 'unread'
                ? 'bg-imo-blue text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <span>{t('unread')}</span>
            {unreadChatsCount > 0 && (
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-semibold ${
                  filter === 'unread'
                    ? 'bg-white/25 text-white'
                    : 'bg-imo-blue text-white'
                }`}
              >
                {unreadChatsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setFilter('contacts')}
            className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${
              filter === 'contacts'
                ? 'bg-imo-blue text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            {t('contacts')}
          </button>
        </div>
      </div>

      {/* List Content */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-50 dark:divide-slate-800/50">
        {filter === 'contacts' ? (
          loadingContacts ? (
            <div className="p-8 text-center text-xs text-slate-400">{t('connecting')}</div>
          ) : contacts.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-8 text-center text-slate-400">
              <UserIcon className="w-10 h-10 stroke-1 mb-2 opacity-50" />
              <p className="text-sm font-normal">{t('noContactsFound')}</p>
              <p className="text-xs text-slate-400 mt-1">{t('noContactsDesc')}</p>
            </div>
          ) : (
            contacts.map((contact) => (
              <div
                key={contact.id}
                onClick={() => {
                  setFilter('all');
                  onStartDirectChat(contact.id);
                }}
                className="flex items-center gap-3.5 p-3.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
              >
                <div className="relative flex-shrink-0">
                  <Avatar
                    src={contact.avatarUrl}
                    name={contact.displayName}
                    alt={contact.displayName}
                    className="w-11 h-11 rounded-2xl shadow-xs"
                  />
                  {contact.isOnline && (
                    <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">
                    {contact.displayName}
                  </h3>
                  <p className="text-xs text-slate-400 font-mono truncate">{contact.phoneNumber}</p>
                </div>
                <span className="text-[11px] font-medium text-imo-blue px-2.5 py-1 rounded-xl bg-imo-lightBlue dark:bg-imo-blue/20">
                  {t('chats')}
                </span>
              </div>
            ))
          )
        ) : filteredRooms.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-8 text-center text-slate-400">
            <MessageSquare className="w-10 h-10 stroke-1 mb-2 opacity-50" />
            <p className="text-sm font-normal">
              {filter === 'unread' ? t('noUnreadChats') : t('noChatsYet')}
            </p>
            {filter === 'all' && (
              <p className="text-xs text-slate-400 mt-1">{t('noChatsDesc')}</p>
            )}
          </div>
        ) : (
          filteredRooms.map((room) => {
            const isActive = room.id === activeRoomId;
            const hasUnread = (room.unreadCount || 0) > 0;
            return (
              <div
                key={room.id}
                onClick={() => onSelectRoom(room.id)}
                className={`flex items-center gap-3.5 p-3.5 cursor-pointer transition-all relative ${
                  isActive
                    ? 'bg-imo-lightBlue/60 dark:bg-imo-blue/20 border-l-4 border-imo-blue'
                    : hasUnread
                    ? 'bg-imo-lightBlue/30 dark:bg-imo-blue/10 border-l-4 border-imo-accent hover:bg-imo-lightBlue/50 dark:hover:bg-imo-blue/15'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 border-l-4 border-transparent'
                }`}
              >
                {/* Avatar with presence */}
                <div className="relative flex-shrink-0">
                  <Avatar
                    src={room.avatarUrl}
                    name={room.name}
                    alt={room.name}
                    className="w-12 h-12 rounded-2xl shadow-xs"
                  />
                  {/* Presence indicator: for direct chat show online; for group show group icon */}
                  {room.isGroup ? (
                    <div className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-imo-blue text-white flex items-center justify-center shadow-xs">
                      <Users className="w-3 h-3" />
                    </div>
                  ) : room.isOnline ? (
                    <span className="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900" />
                  ) : null}
                </div>

                {/* Content preview */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-1">
                    <h3 className={`text-sm truncate ${hasUnread ? 'font-semibold text-slate-900 dark:text-white' : 'font-medium text-slate-800 dark:text-slate-200'}`}>
                      {room.name}
                    </h3>
                    <span className={`text-[11px] ${hasUnread ? 'font-semibold text-imo-blue' : 'text-slate-400 font-normal'}`}>
                      {formatTime(room.lastMessageAt)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <p className={`text-xs truncate pr-2 ${hasUnread ? 'font-medium text-slate-800 dark:text-slate-200' : 'text-slate-500 dark:text-slate-400 font-normal'}`}>
                      {room.lastMessagePreview || t('startConversation')}
                    </p>

                    {/* Unread badge */}
                    {hasUnread && (
                      <span className="flex-shrink-0 px-2 py-0.5 rounded-full bg-imo-blue text-white font-semibold text-[10px] shadow-xs">
                        {room.unreadCount}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
