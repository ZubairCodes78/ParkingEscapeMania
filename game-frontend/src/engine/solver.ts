import { GAME_CONFIG } from '../../config';
import { MoveRecord, Vehicle } from '../types';

export interface SolverResult {
  solvable: boolean;
  minMoves: number;
  solution: MoveRecord[];
  nodesExplored: number;
}

const GRID = GAME_CONFIG.gridSize;
const EXIT_ROW = GAME_CONFIG.exitRow;

export function validateBoard(vehicles: Vehicle[]): { valid: boolean; reason?: string } {
  const occupied = new Uint8Array(GRID * GRID);
  let targetCount = 0;

  for (const v of vehicles) {
    if (v.length !== 2 && v.length !== 3) {
      return { valid: false, reason: `Invalid length ${v.length} for ${v.id}` };
    }
    if (v.orientation !== 'H' && v.orientation !== 'V') {
      return { valid: false, reason: `Invalid orientation for ${v.id}` };
    }
    if (v.isTarget) {
      targetCount++;
      if (v.orientation !== 'H' || v.y !== EXIT_ROW) {
        return { valid: false, reason: `Target car must be horizontal on row ${EXIT_ROW}` };
      }
    }
    for (let i = 0; i < v.length; i++) {
      const cx = v.orientation === 'H' ? v.x + i : v.x;
      const cy = v.orientation === 'V' ? v.y + i : v.y;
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

function encodePositions(positions: Int8Array): string {
  let s = '';
  for (let i = 0; i < positions.length; i++) {
    s += String.fromCharCode(48 + positions[i]);
  }
  return s;
}

export function solvePuzzle(vehicles: Vehicle[], nodeLimit = GAME_CONFIG.solverNodeLimit): SolverResult {
  const check = validateBoard(vehicles);
  if (!check.valid) {
    return { solvable: false, minMoves: -1, solution: [], nodesExplored: 0 };
  }

  const n = vehicles.length;
  const targetIdx = vehicles.findIndex((v) => v.isTarget);
  const initPos = new Int8Array(n);
  for (let i = 0; i < n; i++) {
    initPos[i] = vehicles[i].orientation === 'H' ? vehicles[i].x : vehicles[i].y;
  }

  const targetGoalX = GRID - vehicles[targetIdx].length;
  if (initPos[targetIdx] === targetGoalX) {
    return { solvable: true, minMoves: 0, solution: [], nodesExplored: 1 };
  }

  const visited = new Set<string>();
  visited.add(encodePositions(initPos));

  const queuePos: Int8Array[] = [initPos];
  const queueParent: number[] = [-1];
  const queueMove: (MoveRecord | null)[] = [null];
  const queueDepth: number[] = [0];

  let head = 0;
  let nodesExplored = 0;
  const grid = new Int8Array(GRID * GRID);

  while (head < queuePos.length && nodesExplored < nodeLimit) {
    const pos = queuePos[head];
    const depth = queueDepth[head];
    nodesExplored++;

    // Fill occupancy grid
    grid.fill(-1);
    for (let i = 0; i < n; i++) {
      const v = vehicles[i];
      const p = pos[i];
      if (v.orientation === 'H') {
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

    // Generate next states
    for (let i = 0; i < n; i++) {
      const v = vehicles[i];
      const p = pos[i];

      if (v.orientation === 'H') {
        const rowOffset = v.y * GRID;
        // Slide left
        for (let np = p - 1; np >= 0; np--) {
          if (grid[rowOffset + np] !== -1) break;
          const nextPos = pos.slice();
          nextPos[i] = np;
          const key = encodePositions(nextPos);
          if (!visited.has(key)) {
            visited.add(key);
            const move: MoveRecord = { vehicleId: v.id, fromX: p, fromY: v.y, toX: np, toY: v.y };
            queuePos.push(nextPos);
            queueParent.push(head);
            queueMove.push(move);
            queueDepth.push(depth + 1);
          }
        }
        // Slide right
        for (let np = p + 1; np <= GRID - v.length; np++) {
          if (grid[rowOffset + np + v.length - 1] !== -1) break;
          const nextPos = pos.slice();
          nextPos[i] = np;
          if (i === targetIdx && np === targetGoalX) {
            // Reconstruct path
            const solution: MoveRecord[] = [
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
            const move: MoveRecord = { vehicleId: v.id, fromX: p, fromY: v.y, toX: np, toY: v.y };
            queuePos.push(nextPos);
            queueParent.push(head);
            queueMove.push(move);
            queueDepth.push(depth + 1);
          }
        }
      } else {
        // Slide up
        for (let np = p - 1; np >= 0; np--) {
          if (grid[np * GRID + v.x] !== -1) break;
          const nextPos = pos.slice();
          nextPos[i] = np;
          const key = encodePositions(nextPos);
          if (!visited.has(key)) {
            visited.add(key);
            const move: MoveRecord = { vehicleId: v.id, fromX: v.x, fromY: p, toX: v.x, toY: np };
            queuePos.push(nextPos);
            queueParent.push(head);
            queueMove.push(move);
            queueDepth.push(depth + 1);
          }
        }
        // Slide down
        for (let np = p + 1; np <= GRID - v.length; np++) {
          if (grid[(np + v.length - 1) * GRID + v.x] !== -1) break;
          const nextPos = pos.slice();
          nextPos[i] = np;
          const key = encodePositions(nextPos);
          if (!visited.has(key)) {
            visited.add(key);
            const move: MoveRecord = { vehicleId: v.id, fromX: v.x, fromY: p, toX: v.x, toY: np };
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
