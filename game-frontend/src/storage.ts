import { GAME_CONFIG } from '../config';
import { GameModeId, QualitySetting, SaveData, SkinId } from './types';

export function createDefaultSave(): SaveData {
  return {
    version: 1,
    coins: 150,
    unlockedSkins: ['luxury_garage', 'city_traffic', 'royal_garage', 'arcade_neon'],
    modes: {
      classic: { currentLevel: 1, completedLevels: {}, selectedSkin: 'luxury_garage' },
      traffic: { currentLevel: 1, completedLevels: {}, selectedSkin: 'city_traffic' },
      mystery: { currentLevel: 1, completedLevels: {}, selectedSkin: 'royal_garage' },
      timerush: { currentLevel: 1, completedLevels: {}, selectedSkin: 'arcade_neon' }
    },
    settings: {
      sound: true,
      music: false,
      vibration: true,
      colorBlind: false,
      quality: 'auto'
    },
    dailyReward: {
      lastClaimDate: null,
      streak: 0
    }
  };
}

function isValidMode(m: unknown): m is GameModeId {
  return m === 'classic' || m === 'traffic' || m === 'mystery' || m === 'timerush';
}

function isValidQuality(q: unknown): q is QualitySetting {
  return q === 'auto' || q === 'low' || q === 'balanced' || q === 'high';
}

export function loadSave(): SaveData {
  const fallback = createDefaultSave();
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(GAME_CONFIG.saveKey);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    if (!parsed || typeof parsed !== 'object') return fallback;

    const merged: SaveData = {
      version: 1,
      coins: typeof parsed.coins === 'number' && parsed.coins >= 0 ? Math.floor(parsed.coins) : fallback.coins,
      unlockedSkins: Array.isArray(parsed.unlockedSkins)
        ? (Array.from(new Set([...fallback.unlockedSkins, ...parsed.unlockedSkins])) as SkinId[])
        : fallback.unlockedSkins,
      modes: { ...fallback.modes },
      settings: {
        sound: typeof parsed.settings?.sound === 'boolean' ? parsed.settings.sound : fallback.settings.sound,
        music: typeof parsed.settings?.music === 'boolean' ? parsed.settings.music : fallback.settings.music,
        vibration: typeof parsed.settings?.vibration === 'boolean' ? parsed.settings.vibration : fallback.settings.vibration,
        colorBlind: typeof parsed.settings?.colorBlind === 'boolean' ? parsed.settings.colorBlind : fallback.settings.colorBlind,
        quality: isValidQuality(parsed.settings?.quality) ? parsed.settings.quality : fallback.settings.quality
      },
      dailyReward: {
        lastClaimDate: typeof parsed.dailyReward?.lastClaimDate === 'string' ? parsed.dailyReward.lastClaimDate : null,
        streak: typeof parsed.dailyReward?.streak === 'number' && parsed.dailyReward.streak >= 0 ? parsed.dailyReward.streak : 0
      }
    };

    if (parsed.modes && typeof parsed.modes === 'object') {
      for (const key of Object.keys(parsed.modes)) {
        if (isValidMode(key)) {
          const mp = parsed.modes[key];
          if (mp && typeof mp === 'object') {
            merged.modes[key] = {
              currentLevel:
                typeof mp.currentLevel === 'number' && mp.currentLevel >= 1
                  ? Math.min(GAME_CONFIG.maxLevel, Math.floor(mp.currentLevel))
                  : 1,
              completedLevels:
                mp.completedLevels && typeof mp.completedLevels === 'object' ? mp.completedLevels : {},
              selectedSkin: typeof mp.selectedSkin === 'string' ? mp.selectedSkin : fallback.modes[key].selectedSkin
            };
          }
        }
      }
    }

    return merged;
  } catch {
    return fallback;
  }
}

export function saveGame(data: SaveData): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(GAME_CONFIG.saveKey, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetSave(): SaveData {
  const fresh = createDefaultSave();
  saveGame(fresh);
  return fresh;
}

export function getTodayDateString(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function canClaimDailyReward(save: SaveData): boolean {
  return save.dailyReward.lastClaimDate !== getTodayDateString();
}
