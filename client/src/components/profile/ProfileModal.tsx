import React, { useState, useRef, useEffect } from 'react';
import { X, User as UserIcon, Phone, Save, LogOut, Lock, Camera, Globe } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTranslation } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { Avatar } from '../common/Avatar';

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({ isOpen, onClose }) => {
  const { user, updateProfile, uploadAvatar, logout } = useAuth();
  const { language, setLanguage, t } = useTranslation();
  const { showToast } = useToast();

  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [avatarPreview, setAvatarPreview] = useState<string>(user?.avatarUrl || '');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen && user) {
      setDisplayName(user.displayName || '');
      setBio(user.bio || '');
      setAvatarPreview(user.avatarUrl || '');
      setAvatarFile(null);
    }
  }, [isOpen, user]);

  if (!isOpen || !user) return null;

  // Handle local photo selection & preview
  const handlePhotoSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setAvatarFile(file);
    const localUrl = URL.createObjectURL(file);
    setAvatarPreview(localUrl);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSaving(true);

      // If user picked a custom photo from device, upload it first
      let currentAvatarUrl = user.avatarUrl;
      if (avatarFile) {
        const updatedUser = await uploadAvatar(avatarFile);
        currentAvatarUrl = updatedUser.avatarUrl;
      }

      await updateProfile({
        displayName: displayName.trim(),
        bio: bio.trim(),
        avatarUrl: currentAvatarUrl || null,
      });

      showToast(t('profileUpdated'), 'success');
      onClose(); // Automatically close popup on save as requested
    } catch (err: any) {
      console.error(err);
      showToast(err.message || 'Failed to update profile', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    // Discard unsaved changes and close
    setDisplayName(user.displayName || '');
    setBio(user.bio || '');
    setAvatarPreview(user.avatarUrl || '');
    setAvatarFile(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fade-in font-sans">
      <div className="bg-white dark:bg-slate-900 w-full max-w-md rounded-3xl shadow-2xl border border-slate-100 dark:border-slate-800 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
          <h2 className="text-base font-semibold text-slate-800 dark:text-white">
            {t('editProfile')}
          </h2>
          <button
            onClick={handleCancel}
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-6 space-y-4">
          {/* Custom Profile Photo Upload with live circular preview */}
          <div className="flex flex-col items-center">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handlePhotoSelected}
              accept="image/*"
              className="hidden"
            />
            <div
              onClick={() => fileInputRef.current?.click()}
              className="relative group cursor-pointer"
              title={t('changePhoto')}
            >
              <Avatar
                src={avatarPreview}
                name={displayName || user.displayName}
                alt="Avatar"
                className="w-20 h-20 rounded-full ring-4 ring-imo-blue/30 shadow-md transition-opacity group-hover:opacity-80 text-xl"
              />
              <div className="absolute inset-0 rounded-full bg-black/35 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                <Camera className="w-5 h-5 text-white" />
              </div>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-2 text-xs font-medium text-imo-blue hover:text-imo-darkBlue flex items-center gap-1"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>{t('choosePhoto')}</span>
            </button>
          </div>

          {/* Bilingual Language Switcher (English ↔ తెలుగు) */}
          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-100 dark:border-slate-700 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-imo-blue" />
              <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                {t('language')}
              </span>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200 dark:bg-slate-700">
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition-all ${
                  language === 'en'
                    ? 'bg-white dark:bg-slate-900 text-imo-blue shadow-xs font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setLanguage('te')}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition-all ${
                  language === 'te'
                    ? 'bg-white dark:bg-slate-900 text-imo-blue shadow-xs font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                తెలుగు (Telugu)
              </button>
            </div>
          </div>

          {/* Read-Only Phone Number (Locked) */}
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              {t('phoneNumber')}
            </label>
            <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 text-slate-500 dark:text-slate-400 font-mono text-sm cursor-not-allowed">
              <div className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-slate-400" />
                <span>{user.phoneNumber}</span>
              </div>
              <Lock className="w-4 h-4 text-slate-400" />
            </div>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1 font-normal">
              {t('phoneLockedHelp')}
            </p>
          </div>

          {/* Display Name */}
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              {t('displayName')}
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                <UserIcon className="w-4 h-4" />
              </div>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-imo-blue font-normal"
              />
            </div>
          </div>

          {/* Bio */}
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              {t('bio')}
            </label>
            <textarea
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder={t('bioPlaceholder')}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-imo-blue font-normal"
            />
          </div>

          {/* Save & Cancel Actions */}
          <div className="pt-2 flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleCancel}
              className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium text-sm transition-colors"
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 px-4 rounded-xl bg-imo-blue hover:bg-imo-darkBlue text-white font-medium text-sm shadow-xs transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? '...' : t('saveChanges')}</span>
            </button>
            <button
              type="button"
              onClick={logout}
              className="p-2.5 rounded-xl text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
              title={t('logout')}
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
