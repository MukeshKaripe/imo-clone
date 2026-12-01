import React, { useState, useEffect } from 'react';
import { Phone, Video, PhoneIncoming, PhoneOutgoing, PhoneMissed, PhoneCall } from 'lucide-react';
import { CallLog } from '../../types';
import { api } from '../../services/api';
import { useTranslation } from '../../context/LanguageContext';
import { Avatar } from '../common/Avatar';

interface CallsScreenProps {
  onStartCall: (targetUserId: number, targetName: string, avatar: string | null | undefined, type: 'audio' | 'video', chatRoomId?: number | null) => void;
}

export const CallsScreen: React.FC<CallsScreenProps> = ({ onStartCall }) => {
  const { t } = useTranslation();
  const [logs, setLogs] = useState<CallLog[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    loadCallHistory();
  }, []);

  const loadCallHistory = async () => {
    try {
      setLoading(true);
      const data = await api.getCallHistory();
      setLogs(data);
    } catch (err) {
      console.error('Failed to load calls:', err);
    } finally {
      setLoading(false);
    }
  };

  const formatCallStatus = (log: CallLog) => {
    if (log.status === 'canceled') return 'Canceled';
    if (log.status === 'rejected') return 'Declined';
    if (log.status === 'missed' || log.durationSeconds <= 0) return t('missed');
    const m = Math.floor(log.durationSeconds / 60);
    const s = log.durationSeconds % 60;
    return `${m > 0 ? `${m}m ` : ''}${s}s`;
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800">
      <div className="p-4 border-b border-slate-100 dark:border-slate-800">
        <h2 className="text-lg font-semibold text-slate-800 dark:text-white tracking-tight">
          {t('calls')}
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">100% {t('adFree')} HD Voice & Video</p>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-slate-50 dark:divide-slate-800/50">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-400">{t('connecting')}</div>
        ) : logs.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 text-center text-slate-400">
            <PhoneCall className="w-10 h-10 stroke-1 mb-2 opacity-50" />
            <p className="text-sm font-medium">{t('noCallsYet')}</p>
            <p className="text-xs text-slate-400 mt-1">
              {t('noCallsDesc')}
            </p>
          </div>
        ) : (
          logs.map((log) => {
            const peerName = log.isOutgoing ? log.receiverName || 'Family Member' : log.callerName;
            const peerAvatar = log.isOutgoing ? log.receiverAvatar : log.callerAvatar;
            const peerId = log.isOutgoing ? log.receiverId : log.callerId;
            const isMissed = log.status === 'missed' || log.status === 'rejected' || log.status === 'canceled';

            return (
              <div
                key={log.id}
                className="flex items-center justify-between p-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar
                    src={peerAvatar}
                    name={peerName}
                    alt={peerName}
                    className="w-11 h-11 rounded-2xl shadow-sm"
                  />
                  <div className="min-w-0">
                    <h3 className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">
                      {peerName}
                    </h3>
                    <div className="flex items-center gap-1.5 text-xs text-slate-400 mt-0.5">
                      {isMissed ? (
                        <PhoneMissed className="w-3.5 h-3.5 text-red-500" />
                      ) : log.isOutgoing ? (
                        <PhoneOutgoing className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <PhoneIncoming className="w-3.5 h-3.5 text-imo-blue" />
                      )}
                      <span className={isMissed ? 'text-red-500 font-medium' : ''}>
                        {formatCallStatus(log)}
                      </span>
                      <span>•</span>
                      <span>
                        {new Date(log.startedAt).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Quick Redial Buttons */}
                {peerId && (
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() =>
                        onStartCall(peerId, peerName, peerAvatar, 'audio', log.chatRoomId)
                      }
                      title={t('voiceCall')}
                      className="p-2 rounded-xl text-slate-500 hover:text-imo-blue hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                      <Phone className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() =>
                        onStartCall(peerId, peerName, peerAvatar, 'video', log.chatRoomId)
                      }
                      title={t('videoCall')}
                      className="p-2 rounded-xl text-imo-blue hover:bg-imo-lightBlue dark:hover:bg-imo-blue/20 transition-colors"
                    >
                      <Video className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
