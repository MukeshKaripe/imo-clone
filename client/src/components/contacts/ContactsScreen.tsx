import React, { useState, useEffect } from 'react';
import { Search, Phone, Video, MessageCircle, User as UserIcon } from 'lucide-react';
import { User } from '../../types';
import { api } from '../../services/api';
import { useTranslation } from '../../context/LanguageContext';
import { Avatar } from '../common/Avatar';

interface ContactsScreenProps {
  onStartDirectChat: (targetUserId: number) => void;
  onStartCall: (targetUserId: number, targetName: string, avatar: string | null | undefined, type: 'audio' | 'video') => void;
}

export const ContactsScreen: React.FC<ContactsScreenProps> = ({
  onStartDirectChat,
  onStartCall,
}) => {
  const { t } = useTranslation();
  const [contacts, setContacts] = useState<User[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    loadContacts('');
  }, []);

  const loadContacts = async (query: string) => {
    try {
      setLoading(true);
      const data = await api.searchUsers(query);
      setContacts(data);
    } catch (err) {
      console.error('Error fetching contacts:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setSearch(val);
    loadContacts(val);
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800">
      {/* Header & Search */}
      <div className="p-4 border-b border-slate-100 dark:border-slate-800 space-y-3">
        <h2 className="text-lg font-semibold text-slate-800 dark:text-white tracking-tight">
          {t('contacts')}
        </h2>

        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={handleSearchChange}
            placeholder={t('searchContacts')}
            className="w-full pl-9 pr-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white text-xs placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-imo-blue transition-all"
          />
        </div>
      </div>

      {/* Contact Items */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-50 dark:divide-slate-800/50">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-400">{t('connecting')}</div>
        ) : contacts.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 text-center text-slate-400">
            <UserIcon className="w-10 h-10 stroke-1 mb-2 opacity-50" />
            <p className="text-sm font-medium">{t('noContactsFound')}</p>
            <p className="text-xs text-slate-400 mt-1">
              {t('noContactsDesc')}
            </p>
          </div>
        ) : (
          contacts.map((contact) => (
            <div
              key={contact.id}
              className="flex items-center justify-between p-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
            >
              <div
                onClick={() => onStartDirectChat(contact.id)}
                className="flex items-center gap-3 cursor-pointer min-w-0 flex-1"
              >
                <div className="relative">
                  <Avatar
                    src={contact.avatarUrl}
                    name={contact.displayName}
                    alt={contact.displayName}
                    className="w-11 h-11 rounded-2xl shadow-sm"
                  />
                  {contact.isOnline && (
                    <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900" />
                  )}
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">
                    {contact.displayName}
                  </h3>
                  <div className="text-xs text-slate-400 font-mono">{contact.phoneNumber}</div>
                  {contact.bio && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {contact.bio}
                    </p>
                  )}
                </div>
              </div>

              {/* Direct Actions */}
              <div className="flex items-center gap-1.5 flex-shrink-0">
                <button
                  onClick={() => onStartDirectChat(contact.id)}
                  title={t('chats')}
                  className="p-2 rounded-xl text-slate-500 hover:text-imo-blue hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                </button>
                <button
                  onClick={() =>
                    onStartCall(contact.id, contact.displayName, contact.avatarUrl, 'audio')
                  }
                  title={t('voiceCall')}
                  className="p-2 rounded-xl text-slate-500 hover:text-imo-blue hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <Phone className="w-4 h-4" />
                </button>
                <button
                  onClick={() =>
                    onStartCall(contact.id, contact.displayName, contact.avatarUrl, 'video')
                  }
                  title={t('videoCall')}
                  className="p-2 rounded-xl text-imo-blue hover:bg-imo-lightBlue dark:hover:bg-imo-blue/20 transition-colors"
                >
                  <Video className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
