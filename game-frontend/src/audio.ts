export type SoundName =
  | 'slide'
  | 'stop'
  | 'invalid'
  | 'exit'
  | 'win'
  | 'coin'
  | 'tap'
  | 'unlock';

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
        this.tone(520, 'sine', now, 0.05, 0.08);
        break;
      case 'slide':
        this.tone(240, 'triangle', now, 0.06, 0.07, 310);
        break;
      case 'stop':
        this.tone(180, 'sine', now, 0.05, 0.08, 120);
        break;
      case 'invalid':
        this.tone(140, 'sawtooth', now, 0.12, 0.08, 100);
        break;
      case 'exit':
        this.tone(440, 'triangle', now, 0.12, 0.1, 660);
        break;
      case 'coin':
        this.tone(880, 'sine', now, 0.08, 0.09);
        this.tone(1320, 'sine', now + 0.07, 0.12, 0.09);
        break;
      case 'unlock':
        this.tone(523, 'triangle', now, 0.09, 0.1);
        this.tone(659, 'triangle', now + 0.08, 0.09, 0.1);
        this.tone(784, 'triangle', now + 0.16, 0.16, 0.12);
        break;
      case 'win':
        this.tone(523, 'triangle', now, 0.1, 0.11);
        this.tone(659, 'triangle', now + 0.09, 0.1, 0.11);
        this.tone(784, 'triangle', now + 0.18, 0.1, 0.11);
        this.tone(1046, 'triangle', now + 0.27, 0.24, 0.13);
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
      this.tone(notes[idx % notes.length], 'sine', now, 0.35, 0.025);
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
