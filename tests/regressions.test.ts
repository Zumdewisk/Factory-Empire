import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createNewGameState, stepRealtimeSimulation, stepSimulation } from '../src/engine/simulation';
import { migrateGameState } from '../src/engine/landExpansion';
import { demolishBuilding, placeBuilding, restoreDemolishedBuildingForUndo, validatePlacement } from '../src/engine/placement';
import { createTrainAtStation } from '../src/engine/railway';
import { saveBeforeUpdate } from '../src/hooks/saveBeforeUpdate';
import type { GameState } from '../src/types/game';

function game(challengeId?: string) {
  return createNewGameState({
    mode: challengeId ? 'challenge' : 'sandbox', challengeId, mapSize: 'small',
    seed: 'test', difficulty: 'balanced', abundance: 'standard', startingMoney: 30000,
    initialSpeed: 1, startingEra: 1, enableTutorial: false,
    sandboxOptions: { instantBuild: true, unlockAllTech: true, unlimitedMoney: false, unlimitedStorage: false },
  });
}

function station(state: GameState) {
  for (let x = 0; x < state.width; x++) {
    for (let y = 0; y < state.height; y++) {
      if (!validatePlacement(state, 'sales_tunnel', x + 5, y, 1).valid) continue;
      const b = placeBuilding(state, 'train_station', x, y, 0).building;
      if (!b) continue;
      const train = createTrainAtStation(state, b.id).train;
      assert.ok(train);
      return { b, train };
    }
  }
  throw new Error('No space for a station and tunnel');
}

test('undo restores the station, train, cargo and balance', () => {
  const s = game();
  const { b, train } = station(s);
  train.cargo.logs = 23;
  const balance = s.economy.money;
  const result = demolishBuilding(s, b.id);
  assert.ok(result.snapshot);
  assert.equal(Object.keys(s.trains).length, 0);
  assert.ok(restoreDemolishedBuildingForUndo(s, result.snapshot, result.refundPaid!));
  assert.deepEqual(s.trains[train.id], train);
  assert.deepEqual(s.buildings[b.id], b);
  assert.equal(s.economy.money, balance);
});

test('rail challenge requires connected trains and counts loading time', () => {
  const s = game('chal_freight_baron');
  s.economy.money = 30000;
  for (let count = 0; count < 2; count++) {
    const { b } = station(s);
    stepSimulation(s, 0.2);
    assert.equal(s.activeChallenge!.def.objectives[0].currentQty, count);
    assert.equal(s.activeChallenge!.completed, false);
    assert.ok(placeBuilding(s, 'sales_tunnel', b.x + 5, b.y, 1).ok);
  }
  stepSimulation(s, 0.2);
  assert.equal(s.activeChallenge!.completed, true);
});

test('steel challenge requires completion strictly before the deadline', () => {
  for (const start of [719.7, 719.8, 719.9]) {
    const s = game('chal_steel_rush');
    const ch = s.activeChallenge!;
    ch.elapsedSec = start;
    s.producedLifetime.steel = 100;
    stepSimulation(s, 0.2);
    assert.equal(ch.completed, start < 719.8);
    assert.equal(ch.failed, !ch.completed);
  }
});

test('8x runs the same economy ticks at 12.5 and 60 fps', () => {
  function run(frames: number) {
    const s = game();
    s.simSpeed = 8;
    for (let i = 0; i < frames; i++) stepRealtimeSimulation(s, 8 / frames);
    assert.ok(Math.abs(s.simTimeSec - 64) < 1e-8);
    return [s.economy.totalSpent, s.researchPoints];
  }
  assert.deepEqual(run(100), run(480));
});

test('unlock all sets era 8 for new and existing games', () => {
  const s = game();
  assert.equal(s.currentEra, 8);
  s.currentEra = 7;
  assert.equal(migrateGameState(s).currentEra, 8);
});

test('update waits for saving and never runs after a failed save', async () => {
  let updates = 0;
  const update = async () => { updates++; };
  await assert.rejects(saveBeforeUpdate(async () => { throw Error('disk full'); }, update));
  assert.equal(updates, 0);
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => { finish = resolve; });
  const result = saveBeforeUpdate(() => pending, update);
  await Promise.resolve();
  assert.equal(updates, 0);
  finish();
  await result;
  assert.equal(updates, 1);
});
