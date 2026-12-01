import { useState, useEffect } from 'react';

export interface MediaDeviceInfoState {
  hasMultipleCameras: boolean;
  hasAudioInput: boolean;
  hasVideoInput: boolean;
  videoInputs: MediaDeviceInfo[];
  audioInputs: MediaDeviceInfo[];
  audioOutputs: MediaDeviceInfo[];
}

export const useMediaDevices = () => {
  const [deviceInfo, setDeviceInfo] = useState<MediaDeviceInfoState>({
    hasMultipleCameras: false,
    hasAudioInput: false,
    hasVideoInput: false,
    videoInputs: [],
    audioInputs: [],
    audioOutputs: [],
  });

  const refreshDevices = async () => {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
        return;
      }
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter((d) => d.kind === 'videoinput');
      const audioInputs = devices.filter((d) => d.kind === 'audioinput');
      const audioOutputs = devices.filter((d) => d.kind === 'audiooutput');

      setDeviceInfo({
        hasMultipleCameras: videoInputs.length > 1,
        hasAudioInput: audioInputs.length > 0,
        hasVideoInput: videoInputs.length > 0,
        videoInputs,
        audioInputs,
        audioOutputs,
      });
    } catch (err) {
      console.warn('Failed to enumerate media devices:', err);
    }
  };

  useEffect(() => {
    refreshDevices();
    if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
      navigator.mediaDevices.addEventListener('devicechange', refreshDevices);
      return () => {
        navigator.mediaDevices.removeEventListener('devicechange', refreshDevices);
      };
    }
  }, []);

  return { ...deviceInfo, refreshDevices };
};
