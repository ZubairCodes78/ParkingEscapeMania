import { GAME_CONFIG } from '../../config';
import { COLOR_BLIND_SYMBOLS, VEHICLE_COLORS } from '../skins';
import { GameModeId, Orientation, PuzzleLevel, Vehicle } from '../types';
import { solvePuzzle } from './solver';

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MODE_SEED_OFFSET: Record<GameModeId, number> = {
  classic: 10007,
  traffic: 20011,
  mystery: 30013,
  timerush: 40009
};

const FALLBACK_LEVELS: Vehicle[][] = [
  [
    { id: 'target', x: 1, y: 2, length: 2, orientation: 'H', color: '#FF3B5C', isTarget: true, symbol: 'T' },
    { id: 'v1', x: 3, y: 1, length: 3, orientation: 'V', color: '#3B82F6', isTarget: false, symbol: 'A' },
    { id: 'v2', x: 1, y: 4, length: 2, orientation: 'H', color: '#22C55E', isTarget: false, symbol: 'B' },
    { id: 'v3', x: 0, y: 0, length: 2, orientation: 'V', color: '#FFD60A', isTarget: false, symbol: 'C' },
    { id: 'v4', x: 4, y: 0, length: 2, orientation: 'H', color: '#A855F7', isTarget: false, symbol: 'D' }
  ],
  [
    { id: 'target', x: 0, y: 2, length: 2, orientation: 'H', color: '#FF3B5C', isTarget: true, symbol: 'T' },
    { id: 'v1', x: 2, y: 1, length: 2, orientation: 'V', color: '#FF8A00', isTarget: false, symbol: 'A' },
    { id: 'v2', x: 2, y: 3, length: 2, orientation: 'H', color: '#14B8A6', isTarget: false, symbol: 'B' },
    { id: 'v3', x: 4, y: 0, length: 3, orientation: 'V', color: '#6366F1', isTarget: false, symbol: 'C' },
    { id: 'v4', x: 0, y: 4, length: 2, orientation: 'H', color: '#9BE564', isTarget: false, symbol: 'D' },
    { id: 'v5', x: 5, y: 3, length: 3, orientation: 'V', color: '#F472B6', isTarget: false, symbol: 'E' }
  ]
];

function getDifficultyParams(level: number, mode: GameModeId) {
  if (level <= 2) {
    return { targetVehicles: 4 + level, minRequiredMoves: 2, maxAttempts: 40 };
  }
  if (level <= 10) {
    return { targetVehicles: 6 + Math.floor(level / 3), minRequiredMoves: 3 + Math.floor(level / 3), maxAttempts: 50 };
  }
  if (level <= 50) {
    return {
      targetVehicles: Math.min(11, 7 + Math.floor(level / 10)),
      minRequiredMoves: Math.min(12, 4 + Math.floor(level / 7)),
      maxAttempts: 60
    };
  }
  const extra = mode === 'traffic' ? 1 : 0;
  return {
    targetVehicles: Math.min(12, 9 + Math.floor((level % 40) / 13) + extra),
    minRequiredMoves: Math.min(16, 7 + Math.floor(level / 80)),
    maxAttempts: 55
  };
}

function tryPlaceVehicles(rng: () => number, targetCount: number, mode: GameModeId): Vehicle[] {
  const grid = new Uint8Array(36);
  const vehicles: Vehicle[] = [];

  const targetX = Math.floor(rng() * 3); // 0, 1, or 2
  const target: Vehicle = {
    id: 'target',
    x: targetX,
    y: GAME_CONFIG.exitRow,
    length: 2,
    orientation: 'H',
    color: '#FF3B5C',
    isTarget: true,
    symbol: '★'
  };
  vehicles.push(target);
  for (let i = 0; i < 2; i++) {
    grid[GAME_CONFIG.exitRow * 6 + targetX + i] = 1;
  }

  let colorIdx = 1;
  let attempts = 0;
  while (vehicles.length < targetCount && attempts < 120) {
    attempts++;
    const orientation: Orientation = rng() < 0.5 ? 'H' : 'V';
    const length: 2 | 3 = rng() < (mode === 'traffic' ? 0.35 : 0.24) ? 3 : 2;
    const x = orientation === 'H' ? Math.floor(rng() * (7 - length)) : Math.floor(rng() * 6);
    const y = orientation === 'V' ? Math.floor(rng() * (7 - length)) : Math.floor(rng() * 6);

    // Avoid placing horizontal cars on exitRow in front of target unless needed
    if (orientation === 'H' && y === GAME_CONFIG.exitRow && x > targetX) continue;

    let canPlace = true;
    for (let k = 0; k < length; k++) {
      const cx = orientation === 'H' ? x + k : x;
      const cy = orientation === 'V' ? y + k : y;
      if (grid[cy * 6 + cx] === 1) {
        canPlace = false;
        break;
      }
    }
    if (!canPlace) continue;

    for (let k = 0; k < length; k++) {
      const cx = orientation === 'H' ? x + k : x;
      const cy = orientation === 'V' ? y + k : y;
      grid[cy * 6 + cx] = 1;
    }

    const isMystery = mode === 'mystery' && vehicles.length > 1 && rng() < 0.55;
    vehicles.push({
      id: `v${vehicles.length}`,
      x,
      y,
      length,
      orientation,
      color: VEHICLE_COLORS[colorIdx % VEHICLE_COLORS.length],
      isTarget: false,
      isMystery,
      revealed: !isMystery,
      symbol: COLOR_BLIND_SYMBOLS[(colorIdx - 1) % COLOR_BLIND_SYMBOLS.length]
    });
    colorIdx++;
  }

  return vehicles;
}

const levelCache = new Map<string, PuzzleLevel>();
const MAX_CACHE_SIZE = 24;

export function generateLevel(mode: GameModeId, level: number): PuzzleLevel {
  const clampedLevel = Math.max(1, Math.min(GAME_CONFIG.maxLevel, level));
  const cacheKey = `${mode}:${clampedLevel}`;
  const cached = levelCache.get(cacheKey);
  if (cached) {
    return {
      ...cached,
      vehicles: cached.vehicles.map((v) => ({ ...v }))
    };
  }

  const { targetVehicles, minRequiredMoves, maxAttempts } = getDifficultyParams(clampedLevel, mode);
  const baseSeed = MODE_SEED_OFFSET[mode] + clampedLevel * 7919;

  let bestVehicles: Vehicle[] | null = null;
  let bestMoves = 0;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const rng = mulberry32(baseSeed + attempt * 101);
    const candidate = tryPlaceVehicles(rng, targetVehicles, mode);
    if (candidate.length < 4) continue;

    const solved = solvePuzzle(candidate, GAME_CONFIG.solverNodeLimit);
    if (solved.solvable && solved.minMoves >= minRequiredMoves) {
      bestVehicles = candidate;
      bestMoves = solved.minMoves;
      break;
    }
    if (solved.solvable && solved.minMoves > bestMoves) {
      bestVehicles = candidate;
      bestMoves = solved.minMoves;
    }
  }

  if (!bestVehicles || bestMoves < 2) {
    const fallback = FALLBACK_LEVELS[(clampedLevel - 1) % FALLBACK_LEVELS.length].map((v, idx) => ({
      ...v,
      isMystery: mode === 'mystery' && !v.isTarget && idx % 2 === 1,
      revealed: !(mode === 'mystery' && !v.isTarget && idx % 2 === 1)
    }));
    const solvedFallback = solvePuzzle(fallback);
    bestVehicles = fallback;
    bestMoves = Math.max(2, solvedFallback.minMoves);
  }

  const timeLimitSec =
    mode === 'timerush' ? Math.max(25, bestMoves * 4 + 20) : undefined;

  const result: PuzzleLevel = {
    mode,
    level: clampedLevel,
    vehicles: bestVehicles,
    minMoves: bestMoves,
    timeLimitSec
  };

  if (levelCache.size >= MAX_CACHE_SIZE) {
    const firstKey = levelCache.keys().next().value;
    if (firstKey) levelCache.delete(firstKey);
  }
  levelCache.set(cacheKey, {
    ...result,
    vehicles: result.vehicles.map((v) => ({ ...v }))
  });

  return result;
}
