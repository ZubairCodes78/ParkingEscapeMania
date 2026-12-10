// tests/run-tests.ts
import assert from "node:assert/strict";

// game-frontend/config.ts
var GAME_CONFIG = {
  appName: "Parking Escape Mania",
  version: "1.0.0",
  saveKey: "pem_save_v1",
  gridSize: 6,
  exitRow: 2,
  maxLevel: 1e3,
  solverNodeLimit: 15e4,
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
};

// game-frontend/src/skins.ts
var VEHICLE_COLORS = [
  "#FF3B5C",
  "#FF8A00",
  "#FFD60A",
  "#9BE564",
  "#22C55E",
  "#14B8A6",
  "#22D3EE",
  "#3B82F6",
  "#6366F1",
  "#A855F7",
  "#F472B6",
  "#A0522D"
];
var COLOR_BLIND_SYMBOLS = [
  "A",
  "B",
  "C",
  "D",
  "E",
  "F",
  "G",
  "H",
  "J",
  "K",
  "M",
  "N"
];

// game-frontend/src/engine/solver.ts
var GRID = GAME_CONFIG.gridSize;
var EXIT_ROW = GAME_CONFIG.exitRow;
function validateBoard(vehicles) {
  const occupied = new Uint8Array(GRID * GRID);
  let targetCount = 0;
  for (const v of vehicles) {
    if (v.length !== 2 && v.length !== 3) {
      return { valid: false, reason: `Invalid length ${v.length} for ${v.id}` };
    }
    if (v.orientation !== "H" && v.orientation !== "V") {
      return { valid: false, reason: `Invalid orientation for ${v.id}` };
    }
    if (v.isTarget) {
      targetCount++;
      if (v.orientation !== "H" || v.y !== EXIT_ROW) {
        return { valid: false, reason: `Target car must be horizontal on row ${EXIT_ROW}` };
      }
    }
    for (let i = 0; i < v.length; i++) {
      const cx = v.orientation === "H" ? v.x + i : v.x;
      const cy = v.orientation === "V" ? v.y + i : v.y;
      if (cx < 0 || cx >= GRID || cy < 0 || cy >= GRID) {
        return { valid: false, reason: `Vehicle ${v.id} out of bounds at (${cx},${cy})` };
      }
      const idx = cy * GRID + cx;
      if (occupied[idx] === 1) {
        return { valid: false, reason: `Overlap at (${cx},${cy}) by ${v.id}` };
      }
      occupied[idx] = 1;
    }
  }
  if (targetCount !== 1) {
    return { valid: false, reason: `Expected 1 target car, found ${targetCount}` };
  }
  return { valid: true };
}
function encodePositions(positions) {
  let s = "";
  for (let i = 0; i < positions.length; i++) {
    s += String.fromCharCode(48 + positions[i]);
  }
  return s;
}
function solvePuzzle(vehicles, nodeLimit = GAME_CONFIG.solverNodeLimit) {
  const check = validateBoard(vehicles);
  if (!check.valid) {
    return { solvable: false, minMoves: -1, solution: [], nodesExplored: 0 };
  }
  const n = vehicles.length;
  const targetIdx = vehicles.findIndex((v) => v.isTarget);
  const initPos = new Int8Array(n);
  for (let i = 0; i < n; i++) {
    initPos[i] = vehicles[i].orientation === "H" ? vehicles[i].x : vehicles[i].y;
  }
  const targetGoalX = GRID - vehicles[targetIdx].length;
  if (initPos[targetIdx] === targetGoalX) {
    return { solvable: true, minMoves: 0, solution: [], nodesExplored: 1 };
  }
  const visited = /* @__PURE__ */ new Set();
  visited.add(encodePositions(initPos));
  const queuePos = [initPos];
  const queueParent = [-1];
  const queueMove = [null];
  const queueDepth = [0];
  let head = 0;
  let nodesExplored = 0;
  const grid = new Int8Array(GRID * GRID);
  while (head < queuePos.length && nodesExplored < nodeLimit) {
    const pos = queuePos[head];
    const depth = queueDepth[head];
    nodesExplored++;
    grid.fill(-1);
    for (let i = 0; i < n; i++) {
      const v = vehicles[i];
      const p = pos[i];
      if (v.orientation === "H") {
        const rowOffset = v.y * GRID;
        for (let k = 0; k < v.length; k++) {
          grid[rowOffset + p + k] = i;
        }
      } else {
        for (let k = 0; k < v.length; k++) {
          grid[(p + k) * GRID + v.x] = i;
        }
      }
    }
    for (let i = 0; i < n; i++) {
      const v = vehicles[i];
      const p = pos[i];
      if (v.orientation === "H") {
        const rowOffset = v.y * GRID;
        for (let np = p - 1; np >= 0; np--) {
          if (grid[rowOffset + np] !== -1) break;
          const nextPos = pos.slice();
          nextPos[i] = np;
          const key = encodePositions(nextPos);
          if (!visited.has(key)) {
            visited.add(key);
            const move = { vehicleId: v.id, fromX: p, fromY: v.y, toX: np, toY: v.y };
            queuePos.push(nextPos);
            queueParent.push(head);
            queueMove.push(move);
            queueDepth.push(depth + 1);
          }
        }
        for (let np = p + 1; np <= GRID - v.length; np++) {
          if (grid[rowOffset + np + v.length - 1] !== -1) break;
          const nextPos = pos.slice();
          nextPos[i] = np;
          if (i === targetIdx && np === targetGoalX) {
            const solution = [
              { vehicleId: v.id, fromX: p, fromY: v.y, toX: np, toY: v.y }
            ];
            let cur = head;
            while (cur > 0) {
              const m = queueMove[cur];
              if (m) solution.push(m);
              cur = queueParent[cur];
            }
            solution.reverse();
            return {
              solvable: true,
              minMoves: depth + 1,
              solution,
              nodesExplored
            };
          }
          const key = encodePositions(nextPos);
          if (!visited.has(key)) {
            visited.add(key);
            const move = { vehicleId: v.id, fromX: p, fromY: v.y, toX: np, toY: v.y };
            queuePos.push(nextPos);
            queueParent.push(head);
            queueMove.push(move);
            queueDepth.push(depth + 1);
          }
        }
      } else {
        for (let np = p - 1; np >= 0; np--) {
          if (grid[np * GRID + v.x] !== -1) break;
          const nextPos = pos.slice();
          nextPos[i] = np;
          const key = encodePositions(nextPos);
          if (!visited.has(key)) {
            visited.add(key);
            const move = { vehicleId: v.id, fromX: v.x, fromY: p, toX: v.x, toY: np };
            queuePos.push(nextPos);
            queueParent.push(head);
            queueMove.push(move);
            queueDepth.push(depth + 1);
          }
        }
        for (let np = p + 1; np <= GRID - v.length; np++) {
          if (grid[(np + v.length - 1) * GRID + v.x] !== -1) break;
          const nextPos = pos.slice();
          nextPos[i] = np;
          const key = encodePositions(nextPos);
          if (!visited.has(key)) {
            visited.add(key);
            const move = { vehicleId: v.id, fromX: v.x, fromY: p, toX: v.x, toY: np };
            queuePos.push(nextPos);
            queueParent.push(head);
            queueMove.push(move);
            queueDepth.push(depth + 1);
          }
        }
      }
    }
    head++;
  }
  return { solvable: false, minMoves: -1, solution: [], nodesExplored };
}

// game-frontend/src/engine/generator.ts
function mulberry32(seed) {
  let a2 = seed >>> 0;
  return function() {
    a2 |= 0;
    a2 = a2 + 1831565813 | 0;
    let t = Math.imul(a2 ^ a2 >>> 15, 1 | a2);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
var MODE_SEED_OFFSET = {
  classic: 10007,
  traffic: 20011,
  mystery: 30013,
  timerush: 40009
};
var FALLBACK_LEVELS = [
  [
    { id: "target", x: 1, y: 2, length: 2, orientation: "H", color: "#FF3B5C", isTarget: true, symbol: "T" },
    { id: "v1", x: 3, y: 1, length: 3, orientation: "V", color: "#3B82F6", isTarget: false, symbol: "A" },
    { id: "v2", x: 1, y: 4, length: 2, orientation: "H", color: "#22C55E", isTarget: false, symbol: "B" },
    { id: "v3", x: 0, y: 0, length: 2, orientation: "V", color: "#FFD60A", isTarget: false, symbol: "C" },
    { id: "v4", x: 4, y: 0, length: 2, orientation: "H", color: "#A855F7", isTarget: false, symbol: "D" }
  ],
  [
    { id: "target", x: 0, y: 2, length: 2, orientation: "H", color: "#FF3B5C", isTarget: true, symbol: "T" },
    { id: "v1", x: 2, y: 1, length: 2, orientation: "V", color: "#FF8A00", isTarget: false, symbol: "A" },
    { id: "v2", x: 2, y: 3, length: 2, orientation: "H", color: "#14B8A6", isTarget: false, symbol: "B" },
    { id: "v3", x: 4, y: 0, length: 3, orientation: "V", color: "#6366F1", isTarget: false, symbol: "C" },
    { id: "v4", x: 0, y: 4, length: 2, orientation: "H", color: "#9BE564", isTarget: false, symbol: "D" },
    { id: "v5", x: 5, y: 3, length: 3, orientation: "V", color: "#F472B6", isTarget: false, symbol: "E" }
  ]
];
function getDifficultyParams(level, mode) {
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
  const extra = mode === "traffic" ? 1 : 0;
  return {
    targetVehicles: Math.min(12, 9 + Math.floor(level % 40 / 13) + extra),
    minRequiredMoves: Math.min(16, 7 + Math.floor(level / 80)),
    maxAttempts: 55
  };
}
function tryPlaceVehicles(rng, targetCount, mode) {
  const grid = new Uint8Array(36);
  const vehicles = [];
  const targetX = Math.floor(rng() * 3);
  const target = {
    id: "target",
    x: targetX,
    y: GAME_CONFIG.exitRow,
    length: 2,
    orientation: "H",
    color: "#FF3B5C",
    isTarget: true,
    symbol: "\u2605"
  };
  vehicles.push(target);
  for (let i = 0; i < 2; i++) {
    grid[GAME_CONFIG.exitRow * 6 + targetX + i] = 1;
  }
  let colorIdx = 1;
  let attempts = 0;
  while (vehicles.length < targetCount && attempts < 120) {
    attempts++;
    const orientation = rng() < 0.5 ? "H" : "V";
    const length = rng() < (mode === "traffic" ? 0.35 : 0.24) ? 3 : 2;
    const x = orientation === "H" ? Math.floor(rng() * (7 - length)) : Math.floor(rng() * 6);
    const y = orientation === "V" ? Math.floor(rng() * (7 - length)) : Math.floor(rng() * 6);
    if (orientation === "H" && y === GAME_CONFIG.exitRow && x > targetX) continue;
    let canPlace = true;
    for (let k = 0; k < length; k++) {
      const cx = orientation === "H" ? x + k : x;
      const cy = orientation === "V" ? y + k : y;
      if (grid[cy * 6 + cx] === 1) {
        canPlace = false;
        break;
      }
    }
    if (!canPlace) continue;
    for (let k = 0; k < length; k++) {
      const cx = orientation === "H" ? x + k : x;
      const cy = orientation === "V" ? y + k : y;
      grid[cy * 6 + cx] = 1;
    }
    const isMystery = mode === "mystery" && vehicles.length > 1 && rng() < 0.55;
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
var levelCache = /* @__PURE__ */ new Map();
var MAX_CACHE_SIZE = 24;
function generateLevel(mode, level) {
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
  let bestVehicles = null;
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
      isMystery: mode === "mystery" && !v.isTarget && idx % 2 === 1,
      revealed: !(mode === "mystery" && !v.isTarget && idx % 2 === 1)
    }));
    const solvedFallback = solvePuzzle(fallback);
    bestVehicles = fallback;
    bestMoves = Math.max(2, solvedFallback.minMoves);
  }
  const timeLimitSec = mode === "timerush" ? Math.max(25, bestMoves * 4 + 20) : void 0;
  const result = {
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

// game-frontend/src/storage.ts
function createDefaultSave() {
  return {
    version: 1,
    coins: 150,
    unlockedSkins: ["luxury_garage", "city_traffic", "royal_garage", "arcade_neon"],
    modes: {
      classic: { currentLevel: 1, completedLevels: {}, selectedSkin: "luxury_garage" },
      traffic: { currentLevel: 1, completedLevels: {}, selectedSkin: "city_traffic" },
      mystery: { currentLevel: 1, completedLevels: {}, selectedSkin: "royal_garage" },
      timerush: { currentLevel: 1, completedLevels: {}, selectedSkin: "arcade_neon" }
    },
    settings: {
      sound: true,
      music: false,
      vibration: true,
      colorBlind: false,
      quality: "auto"
    },
    dailyReward: {
      lastClaimDate: null,
      streak: 0
    }
  };
}
function isValidMode(m) {
  return m === "classic" || m === "traffic" || m === "mystery" || m === "timerush";
}
function isValidQuality(q) {
  return q === "auto" || q === "low" || q === "balanced" || q === "high";
}
function loadSave() {
  const fallback = createDefaultSave();
  try {
    if (typeof localStorage === "undefined") return fallback;
    const raw = localStorage.getItem(GAME_CONFIG.saveKey);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return fallback;
    const merged = {
      version: 1,
      coins: typeof parsed.coins === "number" && parsed.coins >= 0 ? Math.floor(parsed.coins) : fallback.coins,
      unlockedSkins: Array.isArray(parsed.unlockedSkins) ? Array.from(/* @__PURE__ */ new Set([...fallback.unlockedSkins, ...parsed.unlockedSkins])) : fallback.unlockedSkins,
      modes: { ...fallback.modes },
      settings: {
        sound: typeof parsed.settings?.sound === "boolean" ? parsed.settings.sound : fallback.settings.sound,
        music: typeof parsed.settings?.music === "boolean" ? parsed.settings.music : fallback.settings.music,
        vibration: typeof parsed.settings?.vibration === "boolean" ? parsed.settings.vibration : fallback.settings.vibration,
        colorBlind: typeof parsed.settings?.colorBlind === "boolean" ? parsed.settings.colorBlind : fallback.settings.colorBlind,
        quality: isValidQuality(parsed.settings?.quality) ? parsed.settings.quality : fallback.settings.quality
      },
      dailyReward: {
        lastClaimDate: typeof parsed.dailyReward?.lastClaimDate === "string" ? parsed.dailyReward.lastClaimDate : null,
        streak: typeof parsed.dailyReward?.streak === "number" && parsed.dailyReward.streak >= 0 ? parsed.dailyReward.streak : 0
      }
    };
    if (parsed.modes && typeof parsed.modes === "object") {
      for (const key of Object.keys(parsed.modes)) {
        if (isValidMode(key)) {
          const mp = parsed.modes[key];
          if (mp && typeof mp === "object") {
            merged.modes[key] = {
              currentLevel: typeof mp.currentLevel === "number" && mp.currentLevel >= 1 ? Math.min(GAME_CONFIG.maxLevel, Math.floor(mp.currentLevel)) : 1,
              completedLevels: mp.completedLevels && typeof mp.completedLevels === "object" ? mp.completedLevels : {},
              selectedSkin: typeof mp.selectedSkin === "string" ? mp.selectedSkin : fallback.modes[key].selectedSkin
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

// tests/run-tests.ts
var modes = ["classic", "traffic", "mystery", "timerush"];
console.log("Running Parking Escape Mania Automated Test Suite...");
var verifiedCount = 0;
for (const mode of modes) {
  for (let level = 1; level <= 50; level++) {
    const puzzle = generateLevel(mode, level);
    const boardCheck = validateBoard(puzzle.vehicles);
    assert.equal(boardCheck.valid, true, `${mode} L${level} invalid board: ${boardCheck.reason}`);
    const solved = solvePuzzle(puzzle.vehicles);
    assert.equal(solved.solvable, true, `${mode} L${level} is unsolvable!`);
    assert.ok(solved.minMoves >= 2, `${mode} L${level} trivial (${solved.minMoves} moves)`);
    verifiedCount++;
  }
}
console.log(`PASS: ${verifiedCount}/200 mode-level combinations generated, validated, and solved.`);
var a = generateLevel("classic", 12);
var b = generateLevel("classic", 12);
assert.deepEqual(a.vehicles, b.vehicles, "Level generation must be deterministic");
console.log("PASS: Deterministic level generation verified.");
var def = createDefaultSave();
var loaded = loadSave();
assert.equal(loaded.coins, def.coins);
assert.equal(loaded.settings.music, false);
console.log("PASS: Save system defaults and safe fallback verified.");
console.log("ALL FRONTEND & ENGINE TESTS PASSED.");
