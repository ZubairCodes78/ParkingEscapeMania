import { QualityProfile, QualitySetting } from './types';

class PerformanceManager {
  private setting: QualitySetting = 'auto';
  private activeProfile: QualityProfile = 'balanced';
  private frameTimes: number[] = [];
  private lastFrameTs = 0;
  private currentFps = 60;

  constructor() {
    this.detectInitialProfile();
  }

  private detectInitialProfile(): void {
    if (typeof navigator === 'undefined') {
      this.activeProfile = 'balanced';
      return;
    }
    const nav = navigator as Navigator & { deviceMemory?: number };
    const mem = nav.deviceMemory ?? 4;
    const cores = nav.hardwareConcurrency ?? 4;
    if (mem <= 2 || cores <= 4) {
      this.activeProfile = 'low';
    } else if (mem >= 6 && cores >= 8) {
      this.activeProfile = 'high';
    } else {
      this.activeProfile = 'balanced';
    }
  }

  public setSetting(setting: QualitySetting): void {
    this.setting = setting;
    if (setting === 'auto') {
      this.detectInitialProfile();
    } else {
      this.activeProfile = setting;
    }
  }

  public getProfile(): QualityProfile {
    return this.activeProfile;
  }

  public getMaxDpr(): number {
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    if (this.activeProfile === 'low') return Math.min(dpr, 1.25);
    if (this.activeProfile === 'balanced') return Math.min(dpr, 2);
    return Math.min(dpr, 2.5);
  }

  public recordFrame(ts: number): void {
    if (this.lastFrameTs > 0) {
      const dt = ts - this.lastFrameTs;
      if (dt > 0 && dt < 250) {
        this.frameTimes.push(dt);
        if (this.frameTimes.length > 30) {
          this.frameTimes.shift();
          const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
          this.currentFps = Math.round(1000 / avg);
          if (this.setting === 'auto') {
            if (this.currentFps < 26 && this.activeProfile !== 'low') {
              this.activeProfile = 'low';
            } else if (this.currentFps < 42 && this.activeProfile === 'high') {
              this.activeProfile = 'balanced';
            }
          }
        }
      }
    }
    this.lastFrameTs = ts;
  }

  public getFps(): number {
    return this.currentFps;
  }
}

export const perfManager = new PerformanceManager();
