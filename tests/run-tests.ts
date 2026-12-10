import assert from 'node:assert/strict';
import { generateLevel } from '../game-frontend/src/engine/generator.ts';
import { solvePuzzle, validateBoard } from '../game-frontend/src/engine/solver.ts';
import { createDefaultSave, loadSave } from '../game-frontend/src/storage.ts';
import { GameModeId } from '../game-frontend/src/types.ts';

const modes: GameModeId[] = ['classic', 'traffic', 'mystery', 'timerush'];

console.log('Running Parking Escape Mania Automated Test Suite...');

// 1. Verify 50 levels x 4 modes = 200 combinations
let verifiedCount = 0;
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

// 2. Verify deterministic generation
const a = generateLevel('classic', 12);
const b = generateLevel('classic', 12);
assert.deepEqual(a.vehicles, b.vehicles, 'Level generation must be deterministic');
console.log('PASS: Deterministic level generation verified.');

// 3. Verify save system fallback on missing localStorage
const def = createDefaultSave();
const loaded = loadSave();
assert.equal(loaded.coins, def.coins);
assert.equal(loaded.settings.music, false);
console.log('PASS: Save system defaults and safe fallback verified.');

console.log('ALL FRONTEND & ENGINE TESTS PASSED.');
