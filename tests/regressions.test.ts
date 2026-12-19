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

test('unlock all sets era 12 for new and existing games', () => {
  const s = game();
  assert.equal(s.currentEra, 12);
  s.currentEra = 7;
  assert.equal(migrateGameState(s).currentEra, 12);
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

test('autosave captures one tick for IndexedDB and cloud, even while the world keeps changing', async () => {
  const { indexedDB } = await import('fake-indexeddb');
  Object.assign(globalThis, { indexedDB });
  const { saveGameToSlot, loadGameFromSlot, listSaveSlots, cacheCloudSaveLocally } = await import('../src/storage/saveManager');
  const state = game();
  state.economy.money = 1234;
  const first = saveGameToSlot(state, 'autosave_sandbox', 'Test', true, 'alice');
  state.economy.money = 5678;
  const { meta, snapshot } = await first;
  assert.equal(meta.money, 1234);
  assert.equal(snapshot.economy.money, 1234);
  assert.equal(snapshot.saveId, meta.id);
  assert.equal((await loadGameFromSlot(meta.id)).economy.money, 1234);
  assert.equal((await listSaveSlots('bob')).length, 0);

  const next = saveGameToSlot(state, meta.id, 'Test', true, 'alice');
  state.economy.money = 9000;
  await Promise.all([next, saveGameToSlot(state, meta.id, 'Test', true, 'alice')]);
  assert.equal((await loadGameFromSlot(meta.id)).economy.money, 9000);
  const delayed = await cacheCloudSaveLocally(snapshot, { ...meta, updatedAt: Date.now() + 5000 }, meta.updatedAt);
  assert.equal(delayed.economy.money, 9000);
  assert.equal((await loadGameFromSlot(meta.id)).economy.money, 9000);
  assert.deepEqual((await listSaveSlots('alice')).map(s => s.money), [9000]);
});

test('background saves once per hide and handles pagehide without visibilitychange', async () => {
  const { onGameBackground } = await import('../src/hooks/onGameBackground');
  const page = Object.assign(new EventTarget(), { hidden: false });
  const browser = new EventTarget();
  Object.assign(globalThis, { document: page, window: browser });
  try {
    let count = 0;
    const stop = onGameBackground(() => count++);
    page.hidden = true;
    page.dispatchEvent(new Event('visibilitychange'));
    browser.dispatchEvent(new Event('pagehide'));
    assert.equal(count, 1);
    browser.dispatchEvent(new Event('pageshow'));
    browser.dispatchEvent(new Event('pagehide'));
    assert.equal(count, 2);
    stop();
    browser.dispatchEvent(new Event('pageshow'));
    browser.dispatchEvent(new Event('pagehide'));
    assert.equal(count, 2);
  } finally {
    Reflect.deleteProperty(globalThis, 'document');
    Reflect.deleteProperty(globalThis, 'window');
  }
});

test('autosaves stay separate per world and reuse their slot after reload', async () => {
  const { indexedDB } = await import('fake-indexeddb');
  Object.assign(globalThis, { indexedDB });
  const { saveCheckpoint, listSaveSlots, loadGameFromSlot, syncLocalSlot } =
    await import('../src/storage/saveManager');
  const state = game();
  state.saveId = 'save_1';
  const first = await saveCheckpoint(state, 'pat');
  state.saveId = 'save_2';
  await saveCheckpoint(state, 'pat');
  const reloaded = await loadGameFromSlot(first.meta.id);
  reloaded.economy.money = 8844;
  const again = await saveCheckpoint(reloaded, 'pat');
  assert.equal(again.meta.id, first.meta.id);
  assert.notEqual(again.meta.revision, first.meta.revision);
  assert.equal((await listSaveSlots('pat')).length, 2);
  assert.equal((await loadGameFromSlot(first.meta.id)).economy.money, 8844);
  const other = {uid: 'other', emailVerified: true} as import('firebase/auth').User;
  await assert.rejects(syncLocalSlot(other, first.meta.id), /unavailable/);
});
