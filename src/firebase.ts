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
  Bytes,
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  onSnapshot,
  type QuerySnapshot,
  getFirestore,
  query,
  runTransaction,
  writeBatch,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { BUILDINGS } from './data/buildings';
import { EXPANSION_RING_PAD, LEGACY_RING_PAD, getBaseStarterDimensions } from './data/expansions';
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

if (typeof window !== 'undefined' && window.location.protocol !== 'factory-empire:' && navigator.onLine) void testConnection();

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

function saveMetadata(uid: string, meta: SaveSlotMeta) {
  return {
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
  if (b.residentWorkAssignments) rec.residentWorkAssignments = b.residentWorkAssignments;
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
  return stripUndefined(rec);
}

type PayloadPartId = 'core' | 'buildings' | 'trains' | 'deltas';

// Large factories can exceed Firestore's 1 MiB per-document limit.
// Keep ordinary worlds in the original format and compress only large parts.
async function packPart(body: Record<string, unknown>, force = false) {
  const blob = new Blob([JSON.stringify(body)]);
  if (!force && blob.size < 640_000) return body;
  const stream = blob.stream().pipeThrough(new CompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  return { gzip: Bytes.fromUint8Array(bytes) };
}

async function unpackPart(data: Record<string, unknown>) {
  if (!(data.gzip instanceof Bytes)) return data;
  const stream = new Blob([data.gzip.toUint8Array().slice()]).stream()
    .pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(stream).text()) as Record<string, unknown>;
}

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

  // Register each waiter immediately so three concurrent writes cannot race.
  const previous = inFlightFullSyncs.get(lockKey);
  const run = (async () => {
    await previous?.catch(() => {});
    await ensureUserProfile(user);
    const ref = doc(db, 'users', uid, 'saves', slotId);
    const metadata = saveMetadata(uid, meta);
    // Firestore rules require an existing parent before writing payload parts.
    // Never invalidate a complete save while preparing its replacement.
    await runTransaction(db, async (transaction) => {
      const current = await transaction.get(ref);
      if (!current.exists()) {
        transaction.set(ref, {
          ...metadata, hasFullSync: false,
          createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
        });
      }
    });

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
      couriers: state.couriers || [],
      pendingRailSales: state.pendingRailSales ?? 0,
      unlockedTechs: state.unlockedTechs,
      activeTechId: state.activeTechId,
      researchPoints: state.researchPoints,
      researchRatePerMin: state.researchRatePerMin,
      currentEra: state.currentEra,
      missions: state.missions,
      activeMissionIndex: state.activeMissionIndex,
      tutorialStep: state.tutorialStep,
      tutorialDismissed: state.tutorialDismissed,
      tutorialRewardedSteps: state.tutorialRewardedSteps || [],
      alerts: (state.alerts || []).slice(0, 30),
      history: (state.history || []).slice(-60),
      ...(state.maritime ? { maritime: state.maritime } : {}),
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
    const syncNonce = meta.revision || crypto.randomUUID();

    const [buildings, trains, deltas] = await Promise.all([
      packPart({ items: packedBuildings }), packPart({ items: packedTrains }), packPart({ changes }),
    ]);
    // Older clients must fail to load a compressed world instead of silently
    // treating its packed buildings or trains as empty.
    const compressed = [buildings, trains, deltas].some(part => 'gzip' in part);
    const core = await packPart({ core: coreState }, compressed);

    // Compare capture times inside the commit. A retry from a disconnected
    // device must never overwrite a later save already uploaded elsewhere.
    await runTransaction(db, async (transaction) => {
      const current = await transaction.get(doc(ref, 'payload', 'core'));
      const capturedAt = current.data()?.capturedAt;
      if (capturedAt > meta.updatedAt) throw new Error('A newer cloud save exists.');
      if (capturedAt === meta.updatedAt && current.data()?.syncNonce === syncNonce) return;
      const writePart = (partId: PayloadPartId, body: Record<string, unknown>) => {
        transaction.set(doc(ref, 'payload', partId), {
          ownerId: uid, slotId, partId, syncNonce, ...body, updatedAt: serverTimestamp(),
        });
      };
      writePart('core', { ...core, capturedAt: meta.updatedAt });
      writePart('buildings', buildings);
      writePart('trains', trains);
      writePart('deltas', deltas);
      transaction.update(ref, { ...metadata, hasFullSync: true, updatedAt: serverTimestamp() });
    });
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

export async function loadFullSaveFromCloud(user: User, slotId: string): Promise<{ state: GameState; capturedAt?: number }> {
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

  const nonces = [coreSnap, bldSnap, trnSnap, dltSnap].map((part) => part.data().syncNonce);
  if (new Set(nonces).size !== 1) {
    throw new Error('Cloud save contains parts from different versions.');
  }

  const [corePart, buildingsPart, trainsPart, deltasPart] = await Promise.all([
    unpackPart(coreSnap.data()), unpackPart(bldSnap.data()),
    unpackPart(trnSnap.data()), unpackPart(dltSnap.data()),
  ]);
  const coreData = corePart.core as Record<string, unknown>;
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

  const baseDims = getBaseStarterDimensions(mapSize);
  const oldRing = rawSavedW === baseDims.width + 2 * LEGACY_RING_PAD;
  const world = generateWorld(seed, mapSize, abundance, oldRing ? LEGACY_RING_PAD : EXPANSION_RING_PAD, Number(coreData.version ?? 1));
  const oldW = rawSavedW > 0 ? rawSavedW : baseDims.width;
  const oldH = rawSavedH > 0 ? rawSavedH : baseDims.height;
  const isLegacyPreExpansion =
    !hasExpansion && oldW < world.width && oldH < world.height;
  const pad = isLegacyPreExpansion ? EXPANSION_RING_PAD : 0;

  const changes = deltasPart.changes as TileDeltaEntry[];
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

  const rawBuildings = buildingsPart.items as Record<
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
      residentWorkAssignments: raw.residentWorkAssignments,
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

  const rawTrains = trainsPart.items as Record<string, TrainEntity>;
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
    couriers: coreTyped.couriers || [],
    alerts: shiftedAlerts || [],
    expansion: coreTyped.expansion || world.expansion,
    pollutionGrid: new Array(world.width * world.height).fill(0),
  };

  return { state: migrateGameState(state), capturedAt: coreSnap.data().capturedAt };
}

function savesQuery(uid: string) {
  return query(collection(db, 'users', uid, 'saves'), where('ownerId', '==', uid));
}

function cloudSlots(uid: string, snap: QuerySnapshot): SaveSlotMeta[] {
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
}

export async function listCloudSaveMetas(user: User) {
  const uid = sanitizeDocId(user.uid);
  return cloudSlots(uid, await getDocs(savesQuery(uid)));
}

export function watchCloudSaves(user: User, update: (slots: SaveSlotMeta[] | null) => void) {
  const uid = sanitizeDocId(user.uid);
  return onSnapshot(savesQuery(uid), { includeMetadataChanges: true }, (snap) => {
    if (snap.metadata.hasPendingWrites) return;
    update(snap.metadata.fromCache ? null : cloudSlots(uid, snap));
  }, () => update(null));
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
  await inFlightFullSyncs.get(`${uid}/${cleanSlot}`)?.catch(() => {});
  const ref = doc(db, 'users', uid, 'saves', cleanSlot);
  const batch = writeBatch(db);
  for (const part of ['core', 'buildings', 'trains', 'deltas']) {
    batch.delete(doc(ref, 'payload', part));
  }
  batch.delete(ref);
  await batch.commit();
}
