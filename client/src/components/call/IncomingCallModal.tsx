import React, { useState, useEffect } from 'react';
import { Phone, Video, PhoneOff } from 'lucide-react';
import { IncomingCallData } from '../../types';
import { Avatar } from '../common/Avatar';

interface IncomingCallModalProps {
  data: IncomingCallData | null;
  onAccept: () => void;
  onReject: () => void;
}

export const IncomingCallModal: React.FC<IncomingCallModalProps> = ({
  data,
  onAccept,
  onReject,
}) => {
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setIsSubmitting(false);
  }, [data?.callerId, data?.callType]);

  if (!data) return null;

  const handleAcceptClick = () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    onAccept();
  };

  const handleRejectClick = () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    onReject();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-fade-in">
      <div className="bg-white dark:bg-slate-900 w-full max-w-sm rounded-3xl shadow-2xl border border-slate-100 dark:border-slate-800 p-8 flex flex-col items-center text-center relative overflow-hidden">
        {/* Glow ambient background */}
        <div className="absolute -top-24 -left-24 w-48 h-48 bg-imo-blue/20 rounded-full blur-3xl pointer-events-none" />

        {/* Pulsing Avatar */}
        <div className="relative mb-6">
          <div className="w-24 h-24 rounded-full p-1 bg-gradient-to-tr from-imo-darkBlue via-imo-blue to-imo-accent animate-spin-slow">
            <Avatar
              src={data.callerAvatar}
              name={data.callerName}
              alt={data.callerName}
              className="w-full h-full rounded-full text-2xl"
            />
          </div>
          <span className="absolute -bottom-1 -right-1 p-2 rounded-full bg-imo-blue text-white shadow-md animate-bounce">
            {data.callType === 'video' ? (
              <Video className="w-4 h-4" />
            ) : (
              <Phone className="w-4 h-4" />
            )}
          </span>
        </div>

        {/* Caller Info */}
        <h3 className="text-xl font-bold text-slate-900 dark:text-white">{data.callerName}</h3>
        <p className="text-xs text-slate-400 font-mono mt-0.5">{data.callerPhone}</p>

        <div className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-imo-lightBlue dark:bg-imo-blue/20 text-imo-blue text-xs font-semibold animate-pulse">
          Incoming IMO {data.callType === 'video' ? 'HD Video' : 'Audio'} Call...
        </div>

        {/* Action Buttons: Decline (Red) and Accept (Green) */}
        <div className="flex items-center justify-center gap-8 mt-8 w-full">
          {/* Decline Button */}
          <div className="flex flex-col items-center gap-2">
            <button
              onClick={handleRejectClick}
              disabled={isSubmitting}
              className="w-14 h-14 rounded-full bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed text-white flex items-center justify-center shadow-lg shadow-red-600/30 active:scale-95 transition-all"
              title="Decline"
            >
              <PhoneOff className="w-6 h-6" />
            </button>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Decline</span>
          </div>

          {/* Accept Button */}
          <div className="flex flex-col items-center gap-2">
            <button
              onClick={handleAcceptClick}
              disabled={isSubmitting}
              className="w-14 h-14 rounded-full bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 disabled:cursor-not-allowed text-white flex items-center justify-center shadow-lg shadow-emerald-500/30 active:scale-95 transition-all animate-pulse"
              title="Accept"
            >
              {data.callType === 'video' ? (
                <Video className="w-6 h-6" />
              ) : (
                <Phone className="w-6 h-6" />
              )}
            </button>
            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              Accept
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
