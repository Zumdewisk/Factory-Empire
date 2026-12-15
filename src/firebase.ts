import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  GoogleAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { BUILDINGS } from './data/buildings';
import { EXPANSION_RING_PAD, getBaseStarterDimensions } from './data/expansions';
import { inferMapSizeFromStarterDims, migrateGameState } from './engine/landExpansion';
import { getRotatedFootprint } from './engine/placement';
import { generateWorld } from './engine/worldGen';
import {
  BuildingInstance,
  GameState,
  SaveSlotMeta,
  TrainEntity,
} from './types/game';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

function sanitizeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned.length > 0 && ID_PATTERN.test(cleaned) ? cleaned : `slot_${Date.now()}`;
}

function clampString(val: string, maxLen: number, fallback: string): string {
  const trimmed = val.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((v) => stripUndefined(v)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

const ensuredProfiles = new Set<string>();
const inFlightProfiles = new Map<string, Promise<void>>();
const inFlightSaves = new Map<string, Promise<void>>();
const inFlightFullSyncs = new Map<string, Promise<void>>();

export async function loginWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  if (cred.user.emailVerified) {
    await ensureUserProfile(cred.user);
  }
  return cred.user;
}

export async function loginWithEmail(email: string, password: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  if (cred.user.emailVerified) {
    await ensureUserProfile(cred.user);
  }
  return cred.user;
}

export async function registerWithEmail(
  email: string,
  password: string,
  displayName?: string
): Promise<User> {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const cleanName = clampString(
    displayName || email.split('@')[0] || 'Industrialist',
    80,
    'Industrialist'
  );
  await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
  await sendEmailVerification(cred.user).catch(() => {});
  return cred.user;
}

export async function resetPasswordForEmail(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function resendVerification(): Promise<void> {
  if (!auth.currentUser) return;
  await sendEmailVerification(auth.currentUser);
}

export async function logoutCurrentUser(): Promise<void> {
  ensuredProfiles.clear();
  await signOut(auth);
}

export function isQuotaError(error: unknown): boolean {
  if (!error) return false;
  const msg = error instanceof Error ? error.message : String(error);
  const code = (error as { code?: string })?.code;
  return (
    code === 'resource-exhausted' ||
    msg.includes('resource-exhausted') ||
    msg.includes('Quota limit exceeded') ||
    msg.includes('Quota exceeded')
  );
}

export async function ensureUserProfile(user: User): Promise<void> {
  if (!user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  if (ensuredProfiles.has(uid)) return;

  const existingPromise = inFlightProfiles.get(uid);
  if (existingPromise) {
    return existingPromise;
  }

  const run = (async () => {
    const path = `users/${uid}`;
    const ref = doc(db, 'users', uid);
    const authProvider = user.providerData.some((p) => p.providerId === 'google.com')
      ? 'google'
      : 'password';
    const displayName = clampString(
      user.displayName || user.email?.split('@')[0] || 'Industrialist',
      80,
      'Industrialist'
    );

    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          uid,
          displayName,
          authProvider,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const data = snap.data();
        if (data?.displayName !== displayName || data?.authProvider !== authProvider) {
          await updateDoc(ref, {
            displayName,
            authProvider,
            updatedAt: serverTimestamp(),
          });
        }
      }
      ensuredProfiles.add(uid);
    } catch (error) {
      if (isQuotaError(error)) {
        console.warn('Firestore write quota limit reached; proceeding in local mode.');
        ensuredProfiles.add(uid);
        return;
      }
      handleFirestoreError(error, OperationType.WRITE, path);
    } finally {
      inFlightProfiles.delete(uid);
    }
  })();

  inFlightProfiles.set(uid, run);
  return run;
}

export async function syncSaveMetaToCloud(
  user: User,
  meta: SaveSlotMeta,
  hasFullSync?: boolean,
  options?: { throwOnQuota?: boolean }
): Promise<void> {
  if (!user.emailVerified) {
    if (options?.throwOnQuota) {
      throw new Error('Email must be verified to sync save metadata to the cloud.');
    }
    return;
  }
  const uid = sanitizeDocId(user.uid);
  const slotId = sanitizeDocId(meta.id);
  const lockKey = `${uid}/${slotId}`;

  const existingPromise = inFlightSaves.get(lockKey);
  if (existingPromise) {
    await existingPromise.catch(() => {});
  }

  const run = (async () => {
    const path = `users/${uid}/saves/${slotId}`;
    await ensureUserProfile(user);

    const payload: Record<string, unknown> = {
      ownerId: uid,
      name: clampString(meta.name, 80, 'Saved Empire'),
      mode: meta.mode,
      seed: clampString(meta.seed, 64, 'IRONVALLEY'),
      mapSize: meta.mapSize,
      simTimeSec: Math.max(0, Number(meta.simTimeSec) || 0),
      money: Number(meta.money) || 0,
      population: Math.max(0, Number(meta.population) || 0),
      era: Math.min(8, Math.max(1, Math.round(Number(meta.era) || 1))),
      isAutoSave: Boolean(meta.isAutoSave),
    };
    if (hasFullSync !== undefined) {
      payload.hasFullSync = hasFullSync;
    }

    const ref = doc(db, 'users', uid, 'saves', slotId);
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          ...payload,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      if (isQuotaError(error)) {
        if (options?.throwOnQuota) {
          throw new Error('Quota exceeded while updating cloud save metadata.');
        }
        console.warn('Firestore write quota limit reached for save metadata; saved locally in IndexedDB.');
        return;
      }
      handleFirestoreError(error, OperationType.WRITE, path);
    } finally {
      inFlightSaves.delete(lockKey);
    }
  })();

  inFlightSaves.set(lockKey, run);
  return run;
}

interface TileDeltaEntry {
  i: number;
  b?: string;
  d?: string;
  a: number;
  e?: number;
}

function packBuildingForCloud(b: BuildingInstance): Record<string, unknown> {
  const rec: Record<string, unknown> = {
    id: b.id,
    defId: b.defId,
    x: b.x,
    y: b.y,
    rotation: b.rotation,
    level: b.level,
    constructionProgress: b.constructionProgress,
    recipeId: b.recipeId,
    craftProgress: b.craftProgress,
    storageLimit: b.storageLimit,
    status: b.status,
    efficiency: b.efficiency,
    hasPower: b.hasPower,
    hasWater: b.hasWater,
    assignedWorkers: b.assignedWorkers,
    producedTotal: b.producedTotal,
    producedLastMin: b.producedLastMin,
    consumedLastMin: b.consumedLastMin,
    idleTicks: b.idleTicks,
    activeTicks: b.activeTicks,
  };
  if (b.missingItem) rec.missingItem = b.missingItem;
  if (b.assignedResidents !== undefined) rec.assignedResidents = b.assignedResidents;
  if (b.effectiveHousingCapacity !== undefined) rec.effectiveHousingCapacity = b.effectiveHousingCapacity;
  if (b.undergroundPairId) rec.undergroundPairId = b.undergroundPairId;
  if (b.mergerTurn !== undefined) rec.mergerTurn = b.mergerTurn;
  if (b.outputTurn !== undefined) rec.outputTurn = b.outputTurn;
  if (b.autoSellEnabled !== undefined) rec.autoSellEnabled = b.autoSellEnabled;
  if (b.reserveLimit !== undefined) rec.reserveLimit = b.reserveLimit;
  if (b.storageFilter && b.storageFilter.length > 0) rec.storageFilter = b.storageFilter;
  if (b.boundDeposit !== undefined) rec.boundDeposit = b.boundDeposit;
  if (b.platformElevation !== undefined) rec.platformElevation = b.platformElevation;
  if (b.splitterConfig) rec.splitterConfig = stripUndefined(b.splitterConfig);
  if (b.stationConfig) rec.stationConfig = stripUndefined(b.stationConfig);
  if (Object.keys(b.inputInventory || {}).length > 0) rec.inputInventory = stripUndefined(b.inputInventory);
  if (Object.keys(b.outputInventory || {}).length > 0) rec.outputInventory = stripUndefined(b.outputInventory);
  if (Object.keys(b.storageInventory || {}).length > 0) rec.storageInventory = stripUndefined(b.storageInventory);
  if (b.beltItems && b.beltItems.length > 0) rec.beltItems = stripUndefined(b.beltItems);
  return rec;
}

type PayloadPartId = 'core' | 'buildings' | 'trains' | 'deltas';
const PAYLOAD_PARTS: PayloadPartId[] = ['core', 'buildings', 'trains', 'deltas'];

export async function syncFullSaveToCloud(
  user: User,
  meta: SaveSlotMeta,
  state: GameState
): Promise<void> {
  if (!user.emailVerified) {
    throw new Error('Email must be verified to sync saves to the cloud.');
  }
  const uid = sanitizeDocId(user.uid);
  const slotId = sanitizeDocId(meta.id);
  const lockKey = `${uid}/${slotId}`;

  const existingSync = inFlightFullSyncs.get(lockKey);
  if (existingSync) {
    await existingSync.catch(() => {});
  }

  const run = (async () => {
    // 1. Mark metadata as NOT fully synced before uploading any parts so partial/failed saves never retain hasFullSync: true
    await syncSaveMetaToCloud(user, meta, false, { throwOnQuota: true });

    const abundance = state.abundance || 'standard';
    const baseline = generateWorld(state.seed, state.mapSize, abundance);
    const changes: TileDeltaEntry[] = [];
    for (let i = 0; i < state.tiles.length; i++) {
      const t = state.tiles[i];
      const bt = baseline.tiles[i];
      if (!t || !bt) continue;
      if (
        t.depositAmount !== bt.depositAmount ||
        t.biome !== bt.biome ||
        t.deposit !== bt.deposit ||
        t.elevation !== bt.elevation
      ) {
        const entry: TileDeltaEntry = { i, a: t.depositAmount };
        if (t.biome !== bt.biome) entry.b = t.biome;
        if (t.deposit !== bt.deposit) entry.d = t.deposit || '';
        if (t.elevation !== bt.elevation) entry.e = t.elevation;
        changes.push(entry);
      }
    }

    const coreState = stripUndefined({
      version: state.version,
      saveId: slotId,
      saveName: clampString(meta.name, 80, state.saveName || 'Saved Empire'),
      mode: state.mode,
      difficulty: state.difficulty,
      seed: state.seed,
      mapSize: state.mapSize,
      abundance,
      width: state.width,
      height: state.height,
      simTimeSec: state.simTimeSec,
      simSpeed: state.simSpeed,
      sandboxOptions: state.sandboxOptions,
      jobPriorityOrder: state.jobPriorityOrder || [],
      pollutionAvg: state.pollutionAvg ?? 0,
      terrainRevision: state.terrainRevision ?? 1,
      economy: state.economy,
      population: state.population,
      utilities: state.utilities,
      logistics: state.logistics,
      market: state.market,
      unlockedTechs: state.unlockedTechs,
      activeTechId: state.activeTechId,
      researchPoints: state.researchPoints,
      researchRatePerMin: state.researchRatePerMin,
      currentEra: state.currentEra,
      missions: state.missions,
      activeMissionIndex: state.activeMissionIndex,
      activeChallenge: state.activeChallenge,
      tutorialStep: state.tutorialStep,
      tutorialDismissed: state.tutorialDismissed,
      tutorialRewardedSteps: state.tutorialRewardedSteps || [],
      alerts: (state.alerts || []).slice(0, 30),
      history: (state.history || []).slice(-60),
      globalStock: state.globalStock || {},
      producedLifetime: state.producedLifetime || {},
      solvedLogicPuzzles: state.solvedLogicPuzzles || [],
      nextEntityNum: state.nextEntityNum,
      expansion: state.expansion,
      discoveredMinerals: state.discoveredMinerals || [],
    });

    const packedBuildings: Record<string, Record<string, unknown>> = {};
    for (const [bid, b] of Object.entries(state.buildings || {})) {
      packedBuildings[bid] = packBuildingForCloud(b);
    }

    const packedTrains: Record<string, TrainEntity> = stripUndefined(state.trains || {});
    const syncNonce = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

    const writePart = async (partId: PayloadPartId, body: Record<string, unknown>) => {
      const path = `users/${uid}/saves/${slotId}/payload/${partId}`;
      try {
        await setDoc(doc(db, 'users', uid, 'saves', slotId, 'payload', partId), {
          ownerId: uid,
          slotId,
          partId,
          syncNonce,
          ...body,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        if (isQuotaError(error)) {
          throw new Error(`Quota exceeded while saving cloud payload/${partId}.`);
        }
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    };

    // 2. Write all 4 data parts (fail loudly if any part fails)
    await Promise.all([
      writePart('core', { core: coreState }),
      writePart('buildings', { items: packedBuildings }),
      writePart('trains', { items: packedTrains }),
      writePart('deltas', { changes }),
    ]);

    // 3. Verify directly against Firestore server that all 4 parts exist and match this sync
    const verifyPart = async (partId: PayloadPartId) => {
      const path = `users/${uid}/saves/${slotId}/payload/${partId}`;
      let snap;
      try {
        snap = await getDocFromServer(doc(db, 'users', uid, 'saves', slotId, 'payload', partId));
      } catch (error) {
        if (isQuotaError(error)) {
          throw new Error(`Quota exceeded while verifying cloud payload/${partId}.`);
        }
        handleFirestoreError(error, OperationType.GET, path);
      }
      if (!snap.exists()) {
        throw new Error(`Cloud verification failed: missing payload/${partId}.`);
      }
      const data = snap.data();
      if (
        data?.ownerId !== uid ||
        data?.slotId !== slotId ||
        data?.partId !== partId ||
        data?.syncNonce !== syncNonce
      ) {
        throw new Error(`Cloud verification failed: inconsistent payload/${partId}.`);
      }
      if (partId === 'core' && (!data.core || typeof data.core !== 'object')) {
        throw new Error('Cloud verification failed: missing core world state.');
      }
      if (partId === 'buildings' && (!data.items || typeof data.items !== 'object')) {
        throw new Error('Cloud verification failed: missing buildings state.');
      }
      if (partId === 'trains' && (!data.items || typeof data.items !== 'object')) {
        throw new Error('Cloud verification failed: missing trains state.');
      }
      if (partId === 'deltas' && !Array.isArray(data.changes)) {
        throw new Error('Cloud verification failed: missing terrain deltas.');
      }
    };

    await Promise.all(PAYLOAD_PARTS.map((partId) => verifyPart(partId)));

    // 4. Only mark hasFullSync: true once all 4 parts are written and verified on the server
    await syncSaveMetaToCloud(user, meta, true, { throwOnQuota: true });
  })();

  inFlightFullSyncs.set(lockKey, run);
  try {
    await run;
  } finally {
    if (inFlightFullSyncs.get(lockKey) === run) {
      inFlightFullSyncs.delete(lockKey);
    }
  }
}

export async function loadFullSaveFromCloud(user: User, slotId: string): Promise<GameState> {
  const uid = sanitizeDocId(user.uid);
  const cleanSlot = sanitizeDocId(slotId);

  const readPart = async (partId: PayloadPartId) => {
    const path = `users/${uid}/saves/${cleanSlot}/payload/${partId}`;
    try {
      return await getDoc(doc(db, 'users', uid, 'saves', cleanSlot, 'payload', partId));
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  };

  const [coreSnap, bldSnap, trnSnap, dltSnap] = await Promise.all([
    readPart('core'),
    readPart('buildings'),
    readPart('trains'),
    readPart('deltas'),
  ]);

  if (!coreSnap.exists() || !bldSnap.exists() || !trnSnap.exists() || !dltSnap.exists()) {
    throw new Error('Cloud world payload is incomplete or missing for this save slot.');
  }

  const coreData = coreSnap.data().core as Record<string, unknown>;
  const seed = String(coreData.seed || 'IRONVALLEY');
  const rawSavedW = Number(coreData.width || 0);
  const rawSavedH = Number(coreData.height || 0);
  const hasExpansion = Boolean(coreData.expansion);
  const mapSize = inferMapSizeFromStarterDims(
    rawSavedW,
    rawSavedH,
    (coreData.mapSize || 'medium') as GameState['mapSize']
  );
  const abundance = (coreData.abundance || 'standard') as NonNullable<GameState['abundance']>;

  const world = generateWorld(seed, mapSize, abundance);
  const baseDims = getBaseStarterDimensions(mapSize);
  const oldW = rawSavedW > 0 ? rawSavedW : baseDims.width;
  const oldH = rawSavedH > 0 ? rawSavedH : baseDims.height;
  const isLegacyPreExpansion =
    !hasExpansion && oldW < world.width && oldH < world.height;
  const pad = isLegacyPreExpansion ? EXPANSION_RING_PAD : 0;

  const changes = (dltSnap.exists() ? dltSnap.data().changes : []) as TileDeltaEntry[];
  for (const ch of changes || []) {
    let targetIndex = ch.i;
    if (isLegacyPreExpansion) {
      const ox = ch.i % oldW;
      const oy = Math.floor(ch.i / oldW);
      if (ox < 0 || ox >= oldW || oy < 0 || oy >= oldH) continue;
      targetIndex = (oy + pad) * world.width + (ox + pad);
    }
    const t = world.tiles[targetIndex];
    if (!t) continue;
    t.depositAmount = ch.a ?? t.depositAmount;
    if (ch.b) t.biome = ch.b as GameState['tiles'][number]['biome'];
    if (ch.d !== undefined) {
      t.deposit = ch.d ? (ch.d as GameState['tiles'][number]['deposit']) : undefined;
    }
    if (ch.e !== undefined) t.elevation = ch.e;
  }

  const rawBuildings = (bldSnap.exists() ? bldSnap.data().items : {}) as Record<
    string,
    Partial<BuildingInstance>
  >;
  const buildings: Record<string, BuildingInstance> = {};
  for (const [bid, raw] of Object.entries(rawBuildings || {})) {
    const b: BuildingInstance = {
      id: raw.id || bid,
      defId: String(raw.defId || ''),
      x: Number(raw.x || 0) + pad,
      y: Number(raw.y || 0) + pad,
      rotation: (raw.rotation ?? 0) as BuildingInstance['rotation'],
      level: Number(raw.level || 1),
      constructionProgress: Number(raw.constructionProgress ?? 1),
      recipeId: raw.recipeId ?? null,
      craftProgress: Number(raw.craftProgress || 0),
      inputInventory: raw.inputInventory || {},
      outputInventory: raw.outputInventory || {},
      storageInventory: raw.storageInventory || {},
      storageLimit: Number(raw.storageLimit || 0),
      status: raw.status || 'idle',
      missingItem: raw.missingItem,
      efficiency: Number(raw.efficiency ?? 1),
      hasPower: Boolean(raw.hasPower ?? true),
      hasWater: Boolean(raw.hasWater ?? true),
      assignedWorkers: Number(raw.assignedWorkers || 0),
      assignedResidents: raw.assignedResidents,
      effectiveHousingCapacity: raw.effectiveHousingCapacity,
      producedTotal: Number(raw.producedTotal || 0),
      producedLastMin: Number(raw.producedLastMin || 0),
      consumedLastMin: Number(raw.consumedLastMin || 0),
      idleTicks: Number(raw.idleTicks || 0),
      activeTicks: Number(raw.activeTicks || 0),
      beltItems: raw.beltItems || [],
      splitterConfig: raw.splitterConfig,
      mergerTurn: raw.mergerTurn,
      outputTurn: raw.outputTurn,
      undergroundPairId: raw.undergroundPairId,
      stationConfig: raw.stationConfig,
      autoSellEnabled: raw.autoSellEnabled,
      reserveLimit: raw.reserveLimit,
      storageFilter: raw.storageFilter,
      boundDeposit: raw.boundDeposit,
      platformElevation: raw.platformElevation,
    };
    buildings[b.id] = b;

    const def = BUILDINGS[b.defId];
    if (def) {
      const { w, h } = getRotatedFootprint(def, b.rotation);
      for (let dy = 0; dy < h; dy++) {
        for (let dx = 0; dx < w; dx++) {
          const tx = b.x + dx;
          const ty = b.y + dy;
          if (tx < 0 || ty < 0 || tx >= world.width || ty >= world.height) continue;
          const tile = world.tiles[ty * world.width + tx];
          if (!tile) continue;
          if (def.isPowerLine) tile.powerLineId = b.id;
          else if (def.isWaterPipe) tile.waterPipeId = b.id;
          else if (def.isPlatform) tile.platformId = b.id;
          else if (def.isBridge) tile.bridgeBeltId = b.id;
          else if (def.isUnderground) tile.undergroundBeltId = b.id;
          else tile.buildingId = b.id;
        }
      }
    }
  }

  const rawTrains = (trnSnap.exists() ? trnSnap.data().items : {}) as Record<string, TrainEntity>;
  const trains: Record<string, TrainEntity> = {};
  for (const [tid, tr] of Object.entries(rawTrains || {})) {
    trains[tid] = isLegacyPreExpansion
      ? {
          ...tr,
          x: Number(tr.x || 0) + pad,
          y: Number(tr.y || 0) + pad,
          path: (tr.path || []).map((pt) => ({ x: pt.x + pad, y: pt.y + pad })),
        }
      : tr;
  }

  const coreTyped = coreData as unknown as GameState;
  const shiftedAlerts =
    isLegacyPreExpansion && Array.isArray(coreTyped.alerts)
      ? coreTyped.alerts.map((a) =>
          a.x !== undefined && a.y !== undefined
            ? { ...a, x: a.x + pad, y: a.y + pad }
            : a
        )
      : coreTyped.alerts;

  const state: GameState = {
    ...coreTyped,
    mapSize,
    saveId: cleanSlot,
    width: world.width,
    height: world.height,
    tiles: world.tiles,
    buildings,
    trains,
    couriers: [],
    alerts: shiftedAlerts || [],
    expansion: coreTyped.expansion || world.expansion,
    pollutionGrid: new Array(world.width * world.height).fill(0),
  };

  return migrateGameState(state);
}

export async function listCloudSaveMetas(user: User): Promise<SaveSlotMeta[]> {
  const uid = sanitizeDocId(user.uid);
  const path = `users/${uid}/saves`;
  try {
    const q = query(
      collection(db, 'users', uid, 'saves'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: uid,
        name: String(data.name || 'Saved Empire'),
        mode: data.mode || 'campaign',
        seed: String(data.seed || 'IRONVALLEY'),
        mapSize: data.mapSize || 'medium',
        simTimeSec: Number(data.simTimeSec || 0),
        money: Number(data.money || 0),
        population: Number(data.population || 0),
        era: Number(data.era || 1),
        updatedAt: data.updatedAt?.toMillis ? data.updatedAt.toMillis() : Date.now(),
        isAutoSave: Boolean(data.isAutoSave),
        hasFullSync: Boolean(data.hasFullSync),
        syncSource: 'cloud',
      } as SaveSlotMeta;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function renameCloudSave(user: User, slotId: string, newName: string): Promise<void> {
  if (!user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  const cleanSlot = sanitizeDocId(slotId);
  const cleanName = clampString(newName, 80, 'Saved Empire');
  const metaPath = `users/${uid}/saves/${cleanSlot}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'saves', cleanSlot), {
      name: cleanName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isQuotaError(error)) {
      console.warn('Firestore write quota limit reached for rename; local save updated.');
      return;
    }
    handleFirestoreError(error, OperationType.UPDATE, metaPath);
  }
}

export async function deleteCloudSaveMeta(user: User, slotId: string): Promise<void> {
  if (!user.emailVerified) return;
  const uid = sanitizeDocId(user.uid);
  const cleanSlot = sanitizeDocId(slotId);
  const parts: ('core' | 'buildings' | 'trains' | 'deltas')[] = ['core', 'buildings', 'trains', 'deltas'];
  await Promise.all(
    parts.map(async (partId) => {
      const p = `users/${uid}/saves/${cleanSlot}/payload/${partId}`;
      try {
        await deleteDoc(doc(db, 'users', uid, 'saves', cleanSlot, 'payload', partId));
      } catch (error) {
        if (!isQuotaError(error)) {
          handleFirestoreError(error, OperationType.DELETE, p);
        }
      }
    })
  );
  const path = `users/${uid}/saves/${cleanSlot}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'saves', cleanSlot));
  } catch (error) {
    if (isQuotaError(error)) {
      console.warn('Firestore write quota limit reached for delete; local save removed.');
      return;
    }
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
