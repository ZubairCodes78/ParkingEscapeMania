export type GameModeId = 'classic' | 'traffic' | 'mystery' | 'timerush';

export type SkinId =
  | 'luxury_garage'
  | 'toy_cars'
  | 'city_traffic'
  | 'night_highway'
  | 'royal_garage'
  | 'galaxy_parking'
  | 'arcade_neon'
  | 'gold_rush';

export type QualitySetting = 'auto' | 'low' | 'balanced' | 'high';
export type QualityProfile = 'low' | 'balanced' | 'high';
export type Orientation = 'H' | 'V';

export interface Vehicle {
  id: string;
  x: number;
  y: number;
  length: 2 | 3;
  orientation: Orientation;
  color: string;
  isTarget: boolean;
  isMystery?: boolean;
  revealed?: boolean;
  symbol?: string;
}

export interface PuzzleLevel {
  mode: GameModeId;
  level: number;
  vehicles: Vehicle[];
  minMoves: number;
  timeLimitSec?: number;
}

export interface MoveRecord {
  vehicleId: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
}

export interface ModeProgress {
  currentLevel: number;
  completedLevels: Record<number, number>; // level -> stars (1..3)
  selectedSkin: SkinId;
}

export interface SaveData {
  version: number;
  coins: number;
  unlockedSkins: SkinId[];
  modes: Record<GameModeId, ModeProgress>;
  settings: {
    sound: boolean;
    music: boolean;
    vibration: boolean;
    colorBlind: boolean;
    quality: QualitySetting;
  };
  dailyReward: {
    lastClaimDate: string | null;
    streak: number;
  };
}

export interface GameBridgeConfig {
  adsEnabled: boolean;
  interstitialEvery: number;
  interstitialMinGapSec: number;
  firstInterstitialLevel: number;
}

export interface GameBridgeInterface {
  isNative: boolean;
  showBanner(): void;
  hideBanner(): void;
  showInterstitial(): Promise<void>;
  showRewarded(): Promise<boolean>;
  exitApp(): void;
  config: GameBridgeConfig;
}

declare global {
  interface Window {
    GameBridge?: GameBridgeInterface;
  }
}
