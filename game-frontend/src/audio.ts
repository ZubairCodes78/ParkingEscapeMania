export type SoundName =
  | 'slide'
  | 'stop'
  | 'invalid'
  | 'exit'
  | 'win'
  | 'coin'
  | 'tap'
  | 'unlock'
  | 'engine';

class AudioEngine {
  private ctx: AudioContext | null = null;
  private soundEnabled = true;
  private musicEnabled = false;
  private vibrationEnabled = true;
  private musicTimer: number | null = null;

  public setSettings(sound: boolean, music: boolean, vibration: boolean): void {
    this.soundEnabled = sound;
    this.musicEnabled = music;
    this.vibrationEnabled = vibration;
    if (!music) {
      this.stopMusic();
    } else if (this.ctx) {
      this.startMusic();
    }
  }

  public unlock(): void {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.musicEnabled && !this.musicTimer) {
      this.startMusic();
    }
  }

  public play(name: SoundName): void {
    if (!this.soundEnabled) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    switch (name) {
      case 'tap':
        this.tone(680, 'sine', now, 0.04, 0.06, 820);
        break;
      case 'engine':
        this.tone(95, 'sawtooth', now, 0.14, 0.06, 155);
        this.tone(140, 'triangle', now + 0.04, 0.12, 0.05, 190);
        break;
      case 'slide':
        this.tone(180, 'triangle', now, 0.08, 0.07, 290);
        this.tone(110, 'sine', now, 0.08, 0.05, 160);
        break;
      case 'stop':
        this.tone(145, 'sine', now, 0.06, 0.08, 85);
        break;
      case 'invalid':
        // Short car horn double-beep
        this.tone(330, 'sawtooth', now, 0.07, 0.06);
        this.tone(330, 'sawtooth', now + 0.09, 0.09, 0.06);
        break;
      case 'exit':
        this.tone(392, 'triangle', now, 0.12, 0.09, 784);
        this.tone(523.25, 'sine', now + 0.06, 0.16, 0.08, 1046.5);
        break;
      case 'coin':
        this.tone(987.77, 'sine', now, 0.07, 0.08);
        this.tone(1318.51, 'sine', now + 0.06, 0.14, 0.09);
        break;
      case 'unlock':
        this.tone(523.25, 'triangle', now, 0.08, 0.09);
        this.tone(659.25, 'triangle', now + 0.07, 0.08, 0.09);
        this.tone(783.99, 'triangle', now + 0.14, 0.08, 0.09);
        this.tone(1046.5, 'triangle', now + 0.21, 0.18, 0.11);
        break;
      case 'win':
        this.tone(523.25, 'triangle', now, 0.1, 0.1);
        this.tone(659.25, 'triangle', now + 0.09, 0.1, 0.1);
        this.tone(783.99, 'triangle', now + 0.18, 0.1, 0.1);
        this.tone(1046.5, 'triangle', now + 0.27, 0.28, 0.13);
        break;
    }
  }

  public vibrate(pattern: number | number[]): void {
    if (!this.vibrationEnabled) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Ignore on unsupported environments
      }
    }
  }

  private tone(
    freq: number,
    type: OscillatorType,
    startTime: number,
    duration: number,
    gainVal: number,
    endFreq?: number
  ): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), startTime + duration);
    }
    gain.gain.setValueAtTime(gainVal, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }

  private startMusic(): void {
    if (this.musicTimer !== null || typeof window === 'undefined') return;
    const notes = [261.63, 329.63, 392.0, 329.63];
    let idx = 0;
    this.musicTimer = window.setInterval(() => {
      if (!this.musicEnabled || !this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      this.tone(notes[idx % notes.length], 'sine', now, 0.35, 0.022);
      idx++;
    }, 600);
  }

  private stopMusic(): void {
    if (this.musicTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

export const audio = new AudioEngine();
