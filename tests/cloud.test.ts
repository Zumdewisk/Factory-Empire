import {sea} from '../src/engine/maritime';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectFirestoreEmulator, doc, getDoc, serverTimestamp, terminate, writeBatch } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { createNewGameState } from '../src/engine/simulation';
import { db, syncFullSaveToCloud, loadFullSaveFromCloud, listCloudSaveMetas, watchCloudSaves } from '../src/firebase';
import {
  deleteSaveSlot, listMergedSaveSlots, listSaveSlots, loadMergedSaveSlot,
  retryPendingSaves, saveCheckpoint, saveGameToSlot, syncCheckpoint,
} from '../src/storage/saveManager';
import 'fake-indexeddb/auto';

// Only use the local emulator. Start it with the repository's firestore.rules.
test('Firestore accepts a full world and restores it on another device', {
  timeout: 30000,
  skip: !process.env.FIRESTORE_EMULATOR_HOST,
}, async (t) => {
  const [host,port] = process.env.FIRESTORE_EMULATOR_HOST!.split(':');
  assert.equal(host, '127.0.0.1');
  const uid = 'player_' + Date.now();
  connectFirestoreEmulator(db, host, Number(port), {
    mockUserToken: {sub: uid, email_verified: true},
  });
  t.after(() => terminate(db));
  const user = {uid, emailVerified: true, providerData: []} as unknown as User;
  const state = createNewGameState({
    mode: 'campaign', mapSize: 'small', seed: 'test', difficulty: 'balanced',
    abundance: 'standard', startingMoney: 30000, initialSpeed: 1, startingEra: 1,
    enableTutorial: false,
    sandboxOptions: { instantBuild: false, unlockAllTech: false, unlimitedMoney: false, unlimitedStorage: false },
  });
  state.pendingRailSales = 432;
  sea(state).home.marine_fuel=70;
  const first = await saveGameToSlot(state, 'manual_1', 'Test', false, uid);
  // An unverified account leaves an atomic local checkpoint for later upload.
  await retryPendingSaves({ ...user, emailVerified: false } as User);
  assert.equal((await listSaveSlots(uid))[0].pendingUpload, true);
  Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
  try {
    await assert.rejects(syncCheckpoint(user, first), /Offline/);
    await retryPendingSaves(user);
    assert.equal((await listSaveSlots(uid))[0].pendingUpload, true);
  } finally {
    Reflect.deleteProperty(navigator, 'onLine');
  }
  await retryPendingSaves(user);
  assert.equal((await listSaveSlots(uid))[0].pendingUpload, false);
  const [slot] = await listCloudSaveMetas(user);
  const loaded = await loadFullSaveFromCloud(user, slot.id);
  assert.equal(loaded.state.economy.money, state.economy.money);
  assert.equal(loaded.state.pendingRailSales, 432);
  assert.equal(loaded.state.maritime?.home.marine_fuel,70);

  // The earlier upload may still be in flight when the next checkpoint lands.
  const older = await saveCheckpoint(state, uid);
  const inFlight = syncCheckpoint(user, older);
  state.economy.money = 7123;
  const newer = await saveCheckpoint(state, uid);
  await inFlight;
  assert.equal((await listSaveSlots(uid)).find(s => s.id === newer.meta.id)?.pendingUpload, true);
  await retryPendingSaves(user);
  await assert.rejects(syncFullSaveToCloud(user, older.meta, older.snapshot), /newer cloud/);

  // Simulate a second browser with no local copy.
  await deleteSaveSlot(newer.meta.id);
  const remote = (await listMergedSaveSlots(user)).find(s => s.id === newer.meta.id)!;
  assert.equal(remote.syncSource, 'cloud');
  const restored = await loadMergedSaveSlot(user, remote);
  assert.equal(restored.economy.money, 7123);
  assert.equal(restored.saveId, newer.meta.id);

  // A large payload still fits in the same four Firestore documents.
  state.solvedLogicPuzzles = Array.from({length: 40000}, (_, i) => 'industrial_challenge_stage_' + i);
  const large = await saveCheckpoint(state, uid);
  await syncCheckpoint(user, large);
  const expanded = await loadFullSaveFromCloud(user, large.meta.id);
  assert.equal(expanded.state.solvedLogicPuzzles?.length, 40000);

  // Populate enough metadata to exercise listing beyond the old 50-slot cap.
  const data = (await getDoc(doc(db, 'users', uid, 'saves', slot.id))).data()!;
  const batch = writeBatch(db);
  for (let i = 0; i < 51; i++) {
    batch.set(doc(db, 'users', uid, 'saves', 'extra_' + i), {
      ...data, hasFullSync: false, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
  }
  const live = new Promise<void>((resolve) => {
    const stop = watchCloudSaves(user, (rows) => {
      if (rows?.length === 53) resolve();
    });
    t.after(stop);
  });
  await batch.commit();
  await live;
  assert.equal((await listCloudSaveMetas(user)).length, 53);
});
