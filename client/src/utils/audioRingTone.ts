// Pure Web Audio API tone and ringtone synthesizer for IMO calling
// Eliminates external audio dependencies and works instantly on all devices

class SoundEffectsManager {
  private ctx: AudioContext | null = null;
  private ringtoneInterval: number | null = null;
  private dialInterval: number | null = null;

  private getContext(): AudioContext {
    if (!this.ctx || this.ctx.state === 'closed') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }

  // Play smooth melodic IMO-style incoming ringtone chime
  startRingtone() {
    this.stopRingtone();
    const playChimeSequence = () => {
      try {
        const ctx = this.getContext();
        const now = ctx.currentTime;
        const notes = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6 (harmonious chord)

        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();

          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + idx * 0.12);

          gain.gain.setValueAtTime(0, now + idx * 0.12);
          gain.gain.linearRampToValueAtTime(0.2, now + idx * 0.12 + 0.04);
          gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.45);

          osc.connect(gain);
          gain.connect(ctx.destination);

          osc.start(now + idx * 0.12);
          osc.stop(now + idx * 0.12 + 0.5);
        });
      } catch (e) {
        console.warn('Ringtone playback error', e);
      }
    };

    playChimeSequence();
    this.ringtoneInterval = window.setInterval(playChimeSequence, 2000);
  }

  stopRingtone() {
    if (this.ringtoneInterval !== null) {
      clearInterval(this.ringtoneInterval);
      this.ringtoneInterval = null;
    }
  }

  // Play outgoing calling dial tone (gentle double beep)
  startDialTone() {
    this.stopDialTone();
    const playBeep = () => {
      try {
        const ctx = this.getContext();
        const now = ctx.currentTime;

        [0, 0.2].forEach((offset) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(440, now + offset);

          gain.gain.setValueAtTime(0, now + offset);
          gain.gain.linearRampToValueAtTime(0.12, now + offset + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.15);

          osc.connect(gain);
          gain.connect(ctx.destination);

          osc.start(now + offset);
          osc.stop(now + offset + 0.18);
        });
      } catch (e) {
        console.warn('Dial tone error', e);
      }
    };

    playBeep();
    this.dialInterval = window.setInterval(playBeep, 2400);
  }

  stopDialTone() {
    if (this.dialInterval !== null) {
      clearInterval(this.dialInterval);
      this.dialInterval = null;
    }
  }

  // Quick sound on message send / receive
  playMessagePing() {
    try {
      const ctx = this.getContext();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.exponentialRampToValueAtTime(1320, now + 0.08);

      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.13);
    } catch {
      // Ignore background audio limits
    }
  }

  // Incoming background message notification chime
  playMessageNotification() {
    try {
      const ctx = this.getContext();
      const now = ctx.currentTime;
      const notes = [587.33, 880]; // D5, A5 chime
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);

        gain.gain.setValueAtTime(0, now + idx * 0.08);
        gain.gain.linearRampToValueAtTime(0.15, now + idx * 0.08 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.25);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.26);
      });
    } catch {
      // Ignore audio limits
    }
  }
}

export const soundEffects = new SoundEffectsManager();
