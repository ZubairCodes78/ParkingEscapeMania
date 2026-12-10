import { GAME_CONFIG } from '../config';
import { GameBridgeInterface } from './types';

let lastInterstitialTime = 0;
let levelsCompletedSinceAd = 0;
let bannerHeightPx = 0;

function getBridge(): GameBridgeInterface {
  if (typeof window !== 'undefined' && window.GameBridge) {
    return window.GameBridge;
  }
  return {
    isNative: false,
    showBanner: () => {
      bannerHeightPx = 56;
      window.dispatchEvent(new CustomEvent('gamebridge:banner', { detail: { visible: true, height: 56 } }));
    },
    hideBanner: () => {
      bannerHeightPx = 0;
      window.dispatchEvent(new CustomEvent('gamebridge:banner', { detail: { visible: false, height: 0 } }));
    },
    showInterstitial: () =>
      new Promise((resolve) => {
        setTimeout(resolve, 250);
      }),
    showRewarded: () =>
      new Promise((resolve) => {
        setTimeout(() => resolve(true), 350);
      }),
    exitApp: () => {
      // No-op in browser preview
    },
    config: { ...GAME_CONFIG.ads }
  };
}

export const adsBridge = {
  isNative(): boolean {
    return getBridge().isNative;
  },
  getBannerHeight(): number {
    return bannerHeightPx;
  },
  setBannerHeight(h: number): void {
    bannerHeightPx = Math.max(0, h);
  },
  showBanner(): void {
    const b = getBridge();
    if (b.config?.adsEnabled) {
      b.showBanner();
    }
  },
  hideBanner(): void {
    getBridge().hideBanner();
  },
  async maybeShowInterstitial(completedLevel: number): Promise<void> {
    const b = getBridge();
    const cfg = b.config || GAME_CONFIG.ads;
    if (!cfg.adsEnabled) return;

    levelsCompletedSinceAd++;
    if (completedLevel < cfg.firstInterstitialLevel) return;
    if (levelsCompletedSinceAd < cfg.interstitialEvery) return;

    const nowSec = Date.now() / 1000;
    if (nowSec - lastInterstitialTime < cfg.interstitialMinGapSec) return;

    lastInterstitialTime = nowSec;
    levelsCompletedSinceAd = 0;
    try {
      await b.showInterstitial();
    } catch {
      // Never block gameplay on ad failure
    }
  },
  async showRewarded(): Promise<boolean> {
    const b = getBridge();
    if (!b.config?.adsEnabled) return false;
    try {
      return await b.showRewarded();
    } catch {
      return false;
    }
  },
  exitApp(): void {
    getBridge().exitApp();
  }
};
