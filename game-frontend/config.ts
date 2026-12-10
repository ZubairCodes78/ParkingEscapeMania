export const GAME_CONFIG = {
  appName: 'Parking Escape Mania',
  version: '1.0.0',
  saveKey: 'pem_save_v1',
  gridSize: 6,
  exitRow: 2,
  maxLevel: 1000,
  solverNodeLimit: 150000,
  skinUnlockCost: 300,
  hintCost: 50,
  skipCost: 150,
  dailyRewards: [50, 75, 100, 125, 150, 200, 300],
  ads: {
    adsEnabled: true,
    interstitialEvery: 3,
    interstitialMinGapSec: 90,
    firstInterstitialLevel: 3
  }
} as const;
