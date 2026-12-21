import { sea } from '../src/engine/maritime';
import { TECHNOLOGIES } from '../src/data/technologies';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createNewGameState, stepRealtimeSimulation, stepSimulation } from '../src/engine/simulation';
import { migrateGameState } from '../src/engine/landExpansion';
import { demolishBuilding, placeBuilding, restoreDemolishedBuildingForUndo, validatePlacement } from '../src/engine/placement';
import { createTrainAtStation, stepRailways } from '../src/engine/railway';
import { saveBeforeUpdate } from '../src/hooks/saveBeforeUpdate';
import type { GameState } from '../src/types/game';

function game() {
  return createNewGameState({
    mode: 'campaign', mapSize: 'small',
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

test('legacy worlds continue as campaigns with no timer or free construction', () => {
  for (const mode of ['challenge', 'sandbox']) {
    const s = game();
    const converted = migrateGameState(Object.assign(s, {mode, activeChallenge: {elapsedSec: 8}}));
    assert.equal(converted.mode, 'campaign');
    assert.ok(!('activeChallenge' in converted));
    assert.ok(Object.values(converted.sandboxOptions).every(flag => !flag));
    assert.deepEqual(converted.unlockedTechs, s.unlockedTechs);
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

test('campaign starting era grants only earlier technology and survives loading', () => {
  for (const startingEra of [1, 8, 12]) {
    const s = createNewGameState({
      mode: 'campaign', mapSize: 'small', seed: 'IRONVALLEY', difficulty: 'balanced',
      abundance: 'standard', startingMoney: 1800, initialSpeed: 1, startingEra, enableTutorial: false,
      sandboxOptions: { instantBuild: false, unlockAllTech: false, unlimitedMoney: false, unlimitedStorage: false },
    });
    const load = migrateGameState(s);
    assert.equal(load.currentEra, startingEra);
    assert.deepEqual(load.unlockedTechs, TECHNOLOGIES.filter(t => t.era < startingEra).map(t => t.id));
    assert.ok(!load.saveName.includes(s.seed));
  }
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

test('offline checkpoints remain local and hide account-owned slots from guests', async () => {
  const { indexedDB } = await import('fake-indexeddb');
  Object.assign(globalThis, { indexedDB });
  const { saveCheckpoint, listMergedSaveSlots, loadMergedSaveSlot } =
    await import('../src/storage/saveManager');
  const state = game();
  state.saveId = 'offline_test';
  const account = await saveCheckpoint(state, 'offline-test-account');
  const local = await saveCheckpoint(state);
  assert.equal(local.meta.ownerId, undefined);
  assert.equal(local.meta.pendingUpload, false);
  assert.notEqual(local.meta.id, account.meta.id);
  const slots = await listMergedSaveSlots(null);
  assert.ok(slots.some(slot => slot.id === local.meta.id));
  assert.ok(slots.every(slot => !slot.ownerId));
  const loaded = await loadMergedSaveSlot(null, slots.find(slot => slot.id === local.meta.id)!);
  loaded.economy.money = 12345;
  const next = await saveCheckpoint(loaded);
  assert.equal(next.meta.id, local.meta.id);
  assert.equal(next.snapshot.economy.money, 12345);
});

test('unwatered and unstaffed coal plants cannot supply power or waste coal', () => {
  const s = game();
  const plants = [];
  for (const tile of s.tiles) {
    const b = placeBuilding(s, 'coal_power_plant', tile.x, tile.y, 0).building;
    if (!b) continue;
    b.inputInventory.coal = 100;
    plants.push(b);
    if (plants.length === 2) break;
  }
  assert.equal(plants.length, 2);
  stepSimulation(s, 4);
  assert.equal(s.utilities.powerProducedMW, 0);
  assert.ok(plants.every(b => b.inputInventory.coal === 100 && b.efficiency === 0));
});

test('rail sales credit refined maritime goods and exclude regular cargo', () => {
  const s = game();
  const {b,train} = station(s);
  const tunnel = placeBuilding(s,'sales_tunnel',b.x+5,b.y,1).building!;
  const m = sea(s);
  train.targetTunnelId = tunnel.id;
  train.cyclePhase = 'at_depot';
  train.waitTimer = 0;
  train.cargo = { advanced_battery: 3, titanium_alloy: 2, logs: 12, refined_cobalt: 5 };
  stepRailways(s,1);
  assert.equal(m.railSales,10);
  assert.deepEqual(train.cargo,{});
});

test('importing an older JSON backup preserves newer autosaves and gives each copy its own slot', async () => {
  const { indexedDB } = await import('fake-indexeddb');
  Object.assign(globalThis, { indexedDB });
  const { saveCheckpoint, loadGameFromSlot, parseImportedSaveJson } =
    await import('../src/storage/saveManager');
  for (const owner of [undefined, 'backup-player']) {
    const world = game();
    const backup = JSON.stringify(world);
    world.economy.money = 42000;
    const current = await saveCheckpoint(world, owner);
    const imported = parseImportedSaveJson(backup);
    const copy = await saveCheckpoint(imported, owner);
    assert.equal((await loadGameFromSlot(current.meta.id)).economy.money, 42000);
    assert.equal(copy.snapshot.economy.money, 30000);
    assert.notEqual(copy.meta.id, current.meta.id);
    assert.notEqual(parseImportedSaveJson(backup).saveId, imported.saveId);
    const resumed = await loadGameFromSlot(copy.meta.id);
    assert.equal((await saveCheckpoint(resumed, owner)).meta.id, copy.meta.id);
  }
});
