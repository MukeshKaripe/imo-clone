import React, { createContext, useContext, useState, useEffect } from 'react';

export type Language = 'en' | 'te';

const TRANSLATIONS: Record<Language, Record<string, string>> = {
  en: {
    // Navigation & Tabs
    chats: 'Chats',
    calls: 'Calls',
    contacts: 'Contacts',
    newGroup: 'New Group',
    all: 'All',
    unread: 'Unread',
    noUnreadChats: 'No unread chats',

    // Status
    online: 'Online',
    offline: 'Offline',
    typing: 'typing...',
    connecting: 'Connecting...',
    connected: 'Connected',
    adFree: 'Ad-Free',

    // Profile Modal
    editProfile: 'Profile Settings',
    displayName: 'Display Name',
    phoneNumber: 'Phone Number',
    phoneLockedHelp: 'Phone number is your unique account ID and cannot be changed',
    bio: 'Status / Bio',
    bioPlaceholder: 'Available for family calls ❤️',
    language: 'Language',
    changePhoto: 'Change Profile Photo',
    choosePhoto: 'Pick Photo',
    saveChanges: 'Save Changes',
    cancel: 'Cancel',
    logout: 'Logout',

    // Chat
    typeMessage: 'Type a message...',
    addCaption: 'Add a caption...',
    replyingTo: 'Replying to',
    voiceNote: 'Voice Note',
    recordingVoiceNote: 'Recording Voice Note...',
    holdToRecord: 'Hold to Record Voice Note',
    attachPhoto: 'Attach Photo',
    sendDocument: 'Send Document or File',
    searchConversations: 'Search conversations...',
    searchContacts: 'Search by phone number or name...',
    noChatsYet: 'No chats yet',
    noChatsDesc: 'Select contacts or create a group to start chatting!',
    noCallsYet: 'No calls yet',
    noCallsDesc: 'Connect with your friends and family with free video & audio calls!',
    noContactsFound: 'No contacts found',
    noContactsDesc: 'Search by phone number to find anyone on IMO.',
    startConversation: 'Start a conversation',
    members: 'members',

    // Calls
    voiceCall: 'Voice Call',
    videoCall: 'Free HD Video Call',
    groupAudioCall: 'Group Audio Call',
    groupVideoCall: 'Group Video Call',
    callEnded: 'Call ended',
    callDeclined: 'Call declined',
    calling: 'Calling...',
    ringing: 'Ringing...',
    accept: 'Accept',
    decline: 'Decline',
    duration: 'Duration',
    missed: 'Missed',
    flipCamera: 'Flip Camera',
    muteMic: 'Mute Mic',
    unmuteMic: 'Unmute Mic',
    turnCameraOn: 'Turn Camera On',
    turnCameraOff: 'Turn Camera Off',

    // Welcome Banner
    welcomeTitle: 'Welcome to IMO Family Calling',
    welcomeSubtitle: 'Enjoy 100% ad-free, high-definition voice and video calls with seamless front & rear camera switching, group conferences, and instant real-time messaging.',

    // Notifications / Toasts
    profileUpdated: 'Profile updated successfully',
    groupCreated: 'Group created successfully',
    uploadSuccess: 'Attachment uploaded successfully',
    uploadError: 'Upload failed',
  },
  te: {
    // Navigation & Tabs
    chats: 'చాట్లు',
    calls: 'కాల్స్',
    contacts: 'కాంటాక్ట్స్',
    newGroup: 'కొత్త గ్రూప్',
    all: 'అన్నీ',
    unread: 'చదవనివి',
    noUnreadChats: 'చదవని చాట్‌లు లేవు',

    // Status
    online: 'ఆన్లైన్',
    offline: 'ఆఫ్‌లైన్',
    typing: 'టైప్ చేస్తున్నారు...',
    connecting: 'కనెక్ట్ అవుతోంది...',
    connected: 'కనెక్ట్ అయ్యింది',
    adFree: 'ప్రకటనలు లేవు',

    // Profile Modal
    editProfile: 'ప్రొఫైల్ సవరించండి',
    displayName: 'పేరు',
    phoneNumber: 'ఫోన్ నంబర్',
    phoneLockedHelp: 'ఫోన్ నంబర్ మీ ప్రత్యేక ఖాతా ID మరియు మార్చలేరు',
    bio: 'బయో / స్టేటస్',
    bioPlaceholder: 'ఫ్యామిలీ కాల్స్ కోసం అందుబాటులో ఉన్నారు ❤️',
    language: 'భాష',
    changePhoto: 'ప్రొఫైల్ ఫోటో మార్చండి',
    choosePhoto: 'ఫోటోను ఎంచుకోండి',
    saveChanges: 'సేవ్ చేయండి',
    cancel: 'రద్దు చేయండి',
    logout: 'లాగౌట్',

    // Chat
    typeMessage: 'సందేశం టైప్ చేయండి...',
    addCaption: 'క్యాప్షన్ జోడించండి...',
    replyingTo: 'సమాధానం ఇస్తున్నారు',
    voiceNote: 'వాయిస్ నోట్',
    recordingVoiceNote: 'వాయిస్ నోట్ రికార్డ్ అవుతోంది...',
    holdToRecord: 'రికార్డ్ చేయడానికి నొక్కండి',
    attachPhoto: 'ఫోటో జతచేయండి',
    sendDocument: 'డాక్యుమెంట్ లేదా ఫైల్ పంపండి',
    searchConversations: 'చాట్‌లను వెతకండి...',
    searchContacts: 'ఫోన్ నంబర్ లేదా పేరుతో వెతకండి...',
    noChatsYet: 'చాట్లు లేవు',
    noChatsDesc: 'చాటింగ్ ప్రారంభించడానికి కాంటాక్ట్‌లను ఎంచుకోండి లేదా గ్రూప్ సృష్టించండి!',
    noCallsYet: 'కాల్స్ లేవు',
    noCallsDesc: 'ఉచిత వీడియో & ఆడియో కాల్స్‌తో మీ కుటుంబంతో మాట్లాడండి!',
    noContactsFound: 'కాంటాక్ట్‌లు కనుగొనబడలేదు',
    noContactsDesc: 'IMO లో ఎవరినైనా కనుగొనడానికి ఫోన్ నంబర్‌తో వెతకండి.',
    startConversation: 'సంభాషణను ప్రారంభించండి',
    members: 'సభ్యులు',

    // Calls
    voiceCall: 'వాయిస్ కాల్',
    videoCall: 'HD వీడియో కాల్',
    groupAudioCall: 'గ్రూప్ ఆడియో కాల్',
    groupVideoCall: 'గ్రూప్ వీడియో కాల్',
    callEnded: 'కాల్ ముగిసింది',
    callDeclined: 'కాల్ తిరస్కరించబడింది',
    calling: 'కాల్ చేస్తోంది...',
    ringing: 'రింగ్ అవుతోంది...',
    accept: 'స్వీకరించండి',
    decline: 'తిరస్కరించండి',
    duration: 'సమయం',
    missed: 'మిస్డ్',
    flipCamera: 'కెమెరా మార్చండి',
    muteMic: 'మైక్ మ్యూట్',
    unmuteMic: 'మైక్ అన్‌మ్యూట్',
    turnCameraOn: 'కెమెరా ఆన్ చేయండి',
    turnCameraOff: 'కెమెరా ఆఫ్ చేయండి',

    // Welcome Banner
    welcomeTitle: 'IMO ఫ్యామిలీ కాలింగ్‌కి స్వాగతం',
    welcomeSubtitle: '100% ఉచిత, ప్రకటనలు లేని వాయిస్ మరియు వీడియో కాల్స్, గ్రూప్ సమావేశాలు మరియు రియల్-టైమ్ మెసేజింగ్‌ను ఆస్వాదించండి.',

    // Notifications / Toasts
    profileUpdated: 'ప్రొఫైల్ విజయవంతంగా నవీకరించబడింది',
    groupCreated: 'గ్రూప్ విజయవంతంగా సృష్టించబడింది',
    uploadSuccess: 'ఫైల్ విజయవంతంగా అప్‌లోడ్ చేయబడింది',
    uploadError: 'అప్‌లోడ్ విఫలమైంది',
  },
};

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  toggleLanguage: () => void;
  t: (key: string, fallback?: string) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<Language>(() => {
    const saved = localStorage.getItem('imo_language') as Language | null;
    return saved === 'te' ? 'te' : 'en';
  });

  useEffect(() => {
    localStorage.setItem('imo_language', language);
  }, [language]);

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
  };

  const toggleLanguage = () => {
    setLanguageState((prev) => (prev === 'en' ? 'te' : 'en'));
  };

  const t = (key: string, fallback?: string): string => {
    return TRANSLATIONS[language]?.[key] || fallback || TRANSLATIONS.en[key] || key;
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage, toggleLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useTranslation = (): LanguageContextType => {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useTranslation must be used within a LanguageProvider');
  }
  return context;
};
