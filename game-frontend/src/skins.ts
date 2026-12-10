import { GameModeId, SkinId } from './types';

export interface SkinDefinition {
  id: SkinId;
  mode: GameModeId;
  name: string;
  subtitle: string;
  isFree: boolean;
  boardBg: string;
  boardBorder: string;
  gridLine: string;
  cellBg: string;
  exitGlow: string;
  targetColor: string;
  accentColor: string;
  styleType: 'glossy' | 'toy' | 'traffic' | 'neon' | 'royal' | 'galaxy' | 'arcade' | 'gold';
}

export interface ModeDefinition {
  id: GameModeId;
  name: string;
  description: string;
  badge: string;
  skins: [SkinId, SkinId];
  accent: string;
}

export const VEHICLE_COLORS = [
  '#FF3B5C',
  '#FF8A00',
  '#FFD60A',
  '#9BE564',
  '#22C55E',
  '#14B8A6',
  '#22D3EE',
  '#3B82F6',
  '#6366F1',
  '#A855F7',
  '#F472B6',
  '#A0522D'
] as const;

export const COLOR_BLIND_SYMBOLS = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'M', 'N'
] as const;

export const MODES: Record<GameModeId, ModeDefinition> = {
  classic: {
    id: 'classic',
    name: 'Classic Parking Escape',
    description: 'Pure strategic sliding puzzles with progressive difficulty.',
    badge: 'CLASSIC',
    skins: ['luxury_garage', 'toy_cars'],
    accent: '#7C5CFF'
  },
  traffic: {
    id: 'traffic',
    name: 'Traffic Jam',
    description: 'Dense city gridlock with vans, buses, and tight lanes.',
    badge: 'TRAFFIC',
    skins: ['city_traffic', 'night_highway'],
    accent: '#22D3EE'
  },
  mystery: {
    id: 'mystery',
    name: 'Mystery Parking',
    description: 'Hidden vehicles reveal their identity on first move.',
    badge: 'MYSTERY',
    skins: ['royal_garage', 'galaxy_parking'],
    accent: '#A855F7'
  },
  timerush: {
    id: 'timerush',
    name: 'Time Rush',
    description: 'Beat the countdown clock to escape before time runs out.',
    badge: 'TIMED',
    skins: ['arcade_neon', 'gold_rush'],
    accent: '#FFC83D'
  }
};

export const SKINS: Record<SkinId, SkinDefinition> = {
  luxury_garage: {
    id: 'luxury_garage',
    mode: 'classic',
    name: 'Luxury Garage',
    subtitle: 'Deep navy & cyan',
    isFree: true,
    boardBg: '#101738',
    boardBorder: '#33427A',
    gridLine: 'rgba(124, 92, 255, 0.18)',
    cellBg: 'rgba(255, 255, 255, 0.03)',
    exitGlow: '#2EE59D',
    targetColor: '#FF3B5C',
    accentColor: '#22D3EE',
    styleType: 'glossy'
  },
  toy_cars: {
    id: 'toy_cars',
    mode: 'classic',
    name: 'Toy Cars',
    subtitle: 'Pastel & playful',
    isFree: false,
    boardBg: '#262C52',
    boardBorder: '#6EE7B7',
    gridLine: 'rgba(255, 255, 255, 0.14)',
    cellBg: 'rgba(255, 255, 255, 0.05)',
    exitGlow: '#FFC83D',
    targetColor: '#FF4D67',
    accentColor: '#9BE564',
    styleType: 'toy'
  },
  city_traffic: {
    id: 'city_traffic',
    mode: 'traffic',
    name: 'City Traffic',
    subtitle: 'Asphalt & road lines',
    isFree: true,
    boardBg: '#1E2436',
    boardBorder: '#64748B',
    gridLine: 'rgba(255, 214, 10, 0.22)',
    cellBg: 'rgba(255, 255, 255, 0.02)',
    exitGlow: '#2EE59D',
    targetColor: '#FF3B5C',
    accentColor: '#FFD60A',
    styleType: 'traffic'
  },
  night_highway: {
    id: 'night_highway',
    mode: 'traffic',
    name: 'Night Highway',
    subtitle: 'Dark neon & city lights',
    isFree: false,
    boardBg: '#0B1026',
    boardBorder: '#3B82F6',
    gridLine: 'rgba(34, 211, 238, 0.22)',
    cellBg: 'rgba(59, 130, 246, 0.04)',
    exitGlow: '#22D3EE',
    targetColor: '#FF3B5C',
    accentColor: '#A855F7',
    styleType: 'neon'
  },
  royal_garage: {
    id: 'royal_garage',
    mode: 'mystery',
    name: 'Royal Garage',
    subtitle: 'Purple velvet & gold',
    isFree: true,
    boardBg: '#23133D',
    boardBorder: '#FFC83D',
    gridLine: 'rgba(255, 200, 61, 0.2)',
    cellBg: 'rgba(255, 200, 61, 0.03)',
    exitGlow: '#FFC83D',
    targetColor: '#FF3B5C',
    accentColor: '#FFC83D',
    styleType: 'royal'
  },
  galaxy_parking: {
    id: 'galaxy_parking',
    mode: 'mystery',
    name: 'Galaxy Parking',
    subtitle: 'Cosmic & glowing',
    isFree: false,
    boardBg: '#0B0F2E',
    boardBorder: '#A855F7',
    gridLine: 'rgba(168, 85, 247, 0.24)',
    cellBg: 'rgba(124, 92, 255, 0.04)',
    exitGlow: '#22D3EE',
    targetColor: '#FF3B5C',
    accentColor: '#22D3EE',
    styleType: 'galaxy'
  },
  arcade_neon: {
    id: 'arcade_neon',
    mode: 'timerush',
    name: 'Arcade Neon',
    subtitle: 'Synthwave grid',
    isFree: true,
    boardBg: '#140E36',
    boardBorder: '#F472B6',
    gridLine: 'rgba(244, 114, 182, 0.25)',
    cellBg: 'rgba(124, 92, 255, 0.05)',
    exitGlow: '#2EE59D',
    targetColor: '#FF3B5C',
    accentColor: '#F472B6',
    styleType: 'arcade'
  },
  gold_rush: {
    id: 'gold_rush',
    mode: 'timerush',
    name: 'Gold Rush',
    subtitle: 'Warm amber & gold',
    isFree: false,
    boardBg: '#1F1710',
    boardBorder: '#F59E0B',
    gridLine: 'rgba(255, 200, 61, 0.22)',
    cellBg: 'rgba(245, 158, 11, 0.04)',
    exitGlow: '#FFC83D',
    targetColor: '#FF3B5C',
    accentColor: '#FFC83D',
    styleType: 'gold'
  }
};
