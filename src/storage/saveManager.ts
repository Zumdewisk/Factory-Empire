import type { User } from 'firebase/auth';
import { isUnshiftedCorruptedSave, migrateGameState } from '../engine/landExpansion';
import { SAVE_FORMAT_VERSION } from '../engine/simulation';
import { listCloudSaveMetas, loadFullSaveFromCloud, syncFullSaveToCloud } from '../firebase';
import { GameSettings, GameState, KeyBindings, SaveSlotMeta } from '../types/game';

const DB_NAME = 'factory-empire-db';
const DB_VERSION = 1;
const STORE_SAVES = 'saves';
const STORE_META = 'meta';
const SETTINGS_KEY = 'factory_empire_settings_v1';
const LAST_SEEN_VERSION_KEY = 'factory_empire_last_seen_version_v1';

export const DEFAULT_HOTBAR_SLOTS: (string | null)[] = [
  'conveyor_belt',
  'belt_bridge',
  'underground_belt',
  'splitter',
  'power_line',
  'water_pipe',
  'road',
  'small_warehouse',
  'small_house',
];

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  panUp: 'KeyW',
  panDown: 'KeyS',
  panLeft: 'KeyA',
  panRight: 'KeyD',
  zoomIn: 'Equal',
  zoomOut: 'Minus',
  rotateCameraLeft: 'KeyQ',
  rotateCameraRight: 'KeyE',
  rotateBuilding: 'KeyR',
  togglePause: 'Space',
  toolDemolish: 'KeyX',
  toolRelocate: 'KeyM',
  toolEyedropper: 'KeyI',
  toggleMenus: 'KeyH',
};

export const DEFAULT_SETTINGS: GameSettings = {
  language: 'en',
  keyBindings: { ...DEFAULT_KEY_BINDINGS },
  musicVolume: 0.35,
  ambientVolume: 0.3,
  machineryVolume: 0.4,
  uiVolume: 0.5,
  muted: false,
  uiScale: 1.0,
  graphicsQuality: 'balanced',
  resolutionScale: 'auto',
  showShadows: true,
  showBuildingDetails: true,
  showParticlesAndSmoke: true,
  showAmbientAnimations: true,
  showAnimatedMachinery: true,
  showCouriers: true,
  showFloatingTexts: true,
  showGridLines: false,
  reducedMotion: typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  fewerParticles: false,
  noFlashes: false,
  showBottlenecks: true,
  autoSaveIntervalSec: 90,
  hotbarSlots: [...DEFAULT_HOTBAR_SLOTS],
};

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) {
      return {
        ...DEFAULT_SETTINGS,
        keyBindings: { ...DEFAULT_KEY_BINDINGS },
        hotbarSlots: [...DEFAULT_HOTBAR_SLOTS],
      };
    }
    const parsed = JSON.parse(raw);
    const gq =
      parsed?.graphicsQuality === 'ultra_low' ||
      parsed?.graphicsQuality === 'performance' ||
      parsed?.graphicsQuality === 'high' ||
      parsed?.graphicsQuality === 'ultra' ||
      parsed?.graphicsQuality === 'balanced'
        ? parsed.graphicsQuality
        : 'balanced';
    const rs =
      parsed?.resolutionScale === 0.65 ||
      parsed?.resolutionScale === 0.8 ||
      parsed?.resolutionScale === 1.0 ||
      parsed?.resolutionScale === 1.5
        ? parsed.resolutionScale
        : 'auto';
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      language: parsed?.language === 'sv' ? 'sv' : 'en',
      graphicsQuality: gq,
      resolutionScale: rs,
      showShadows: parsed?.showShadows ?? (gq !== 'ultra_low'),
      showBuildingDetails: parsed?.showBuildingDetails ?? (gq !== 'ultra_low' && gq !== 'performance'),
      showParticlesAndSmoke: parsed?.showParticlesAndSmoke ?? (gq !== 'ultra_low'),
      showAmbientAnimations: parsed?.showAmbientAnimations ?? (gq !== 'ultra_low' && gq !== 'performance'),
      showAnimatedMachinery: parsed?.showAnimatedMachinery ?? (gq !== 'ultra_low'),
      showCouriers: parsed?.showCouriers ?? true,
      showFloatingTexts: parsed?.showFloatingTexts ?? true,
      keyBindings: {
        ...DEFAULT_KEY_BINDINGS,
        ...(parsed?.keyBindings || {}),
      },
      hotbarSlots:
        Array.isArray(parsed?.hotbarSlots) && parsed.hotbarSlots.length === 9
          ? parsed.hotbarSlots
          : [...DEFAULT_HOTBAR_SLOTS],
    };
  } catch {
    return {
      ...DEFAULT_SETTINGS,
      keyBindings: { ...DEFAULT_KEY_BINDINGS },
      hotbarSlots: [...DEFAULT_HOTBAR_SLOTS],
    };
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore quota errors for small settings
  }
}

export function getLastSeenGameVersion(): string | null {
  try {
    return localStorage.getItem(LAST_SEEN_VERSION_KEY);
  } catch {
    return null;
  }
}

export function setLastSeenGameVersion(version: string): void {
  try {
    localStorage.setItem(LAST_SEEN_VERSION_KEY, version);
  } catch {
    // ignore quota errors for small version marker
  }
}

let connection: IDBDatabase | undefined;
let opening: Promise<IDBDatabase> | undefined;

function openDB(): Promise<IDBDatabase> {
  if (connection) return Promise.resolve(connection);
  if (opening) return opening;
  opening = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_SAVES)) {
        db.createObjectStore(STORE_SAVES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      connection = db;
      db.onversionchange = db.onclose = () => {
        if (connection === db) connection = undefined;
        db.close();
      };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  }).finally(() => { opening = undefined; });
  return opening;
}

function makeMeta(
  state: GameState,
  id: string,
  name: string,
  isAutoSave: boolean,
  ownerId?: string
): SaveSlotMeta {
  return {
    id,
    ownerId,
    name,
    mode: state.mode,
    seed: state.seed,
    mapSize: state.mapSize,
    simTimeSec: state.simTimeSec,
    money: Math.round(state.economy.money),
    population: Math.floor(state.population.total),
    era: state.currentEra,
    updatedAt: Date.now(),
    pendingUpload: Boolean(ownerId),
    revision: crypto.randomUUID(),
    isAutoSave,
  };
}

export async function saveGameToSlot(
  state: GameState,
  slotId: string,
  slotName: string,
  isAutoSave = false,
  ownerId?: string
): Promise<{ meta: SaveSlotMeta; snapshot: GameState }> {
  // Capture before yielding to the simulation. Both stores must see the same tick.
  const snapshot = structuredClone(state);
  const scopedId = ownerId && !slotId.startsWith(`${ownerId}__`) ? `${ownerId}__${slotId}` : slotId;
  const payload: GameState = {
    ...snapshot,
    version: SAVE_FORMAT_VERSION,
    saveId: scopedId,
    saveName: slotName,
  };
  const meta = makeMeta(payload, scopedId, slotName, isAutoSave, ownerId);
  const db = connection ?? await openDB();

  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_SAVES, STORE_META], 'readwrite');
    tx.objectStore(STORE_SAVES).put({ id: scopedId, data: payload });
    tx.objectStore(STORE_META).put(meta);
    tx.oncomplete = () => resolve({ meta, snapshot: payload });
    tx.onabort = () => reject(tx.error);
    tx.onerror = () => reject(tx.error);
  });
}

// Keep a stable autosave for each world, including previously loaded autosaves.
export function saveCheckpoint(state: GameState, uid?: string) {
  const prefix = `${uid}__`;
  const id = uid && state.saveId?.startsWith(prefix) ? state.saveId.slice(prefix.length) : state.saveId;
  const slot = id?.startsWith('autosave_') ? id : `autosave_${id || state.mode}`;
  return saveGameToSlot(state, slot, state.saveName, true, uid);
}

type Checkpoint = Awaited<ReturnType<typeof saveGameToSlot>>;
const uploads = new Map<string, Promise<void>>();

async function upload(user: User, { meta, snapshot }: Checkpoint) {
  await syncFullSaveToCloud(user, meta, snapshot);
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readwrite');
    const store = tx.objectStore(STORE_META);
    const current = store.get(meta.id);
    current.onsuccess = () => {
      // An older acknowledgement cannot clear a newer save or undo deletion.
      if (current.result?.revision === meta.revision) {
        store.put({ ...current.result, pendingUpload: false, hasFullSync: true });
      }
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}

export async function syncCheckpoint(user: User, checkpoint: Checkpoint) {
  const { meta } = checkpoint;
  if (!user.emailVerified || meta.ownerId !== user.uid || !meta.revision) {
    throw new Error('No verified save owner');
  }
  if (globalThis.navigator?.onLine === false) throw new Error('Offline');
  const key = meta.revision;
  let task = uploads.get(key);
  if (!task) {
    task = upload(user, checkpoint).finally(() => uploads.delete(key));
    uploads.set(key, task);
  }
  // Firestore may wait indefinitely while disconnected. Keep the durable
  // pending flag until acknowledgement even when the UI stops waiting.
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([task, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Cloud save not confirmed')), 8000);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

// A user can also explicitly upload local saves written before the outbox existed.
export async function syncLocalSlot(user: User, id: string, pendingOnly = false) {
  if (!user.emailVerified) throw new Error('Email verification required');
  const db = await openDB();
  const tx = db.transaction([STORE_SAVES, STORE_META], 'readwrite');
  const store = tx.objectStore(STORE_META);
  const current = store.get(id);
  const saved = tx.objectStore(STORE_SAVES).get(id);
  let checkpoint: Checkpoint | undefined;
  await new Promise<void>((resolve, reject) => {
    saved.onsuccess = () => {
      const meta: SaveSlotMeta | undefined = current.result;
      if (!meta || meta.ownerId !== user.uid || (pendingOnly && !meta.pendingUpload)) return;
      if (!validateSaveData(saved.result?.data)) return;
      if (!meta.pendingUpload || !meta.revision) {
        meta.pendingUpload = true;
        meta.revision = crypto.randomUUID();
        store.put(meta);
      }
      checkpoint = { meta, snapshot: saved.result.data };
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
  if (checkpoint) return syncCheckpoint(user, checkpoint);
  if (!pendingOnly) throw new Error('Local save unavailable');
}

export async function retryPendingSaves(user: User) {
  if (!user.emailVerified || globalThis.navigator?.onLine === false) return;
  for (const meta of await listSaveSlots(user.uid)) {
    if (!meta.pendingUpload || meta.ownerId !== user.uid) continue;
    await syncLocalSlot(user, meta.id, true).catch(() => {});
  }
}

export async function listSaveSlots(ownerId?: string): Promise<SaveSlotMeta[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readonly');
    const req = tx.objectStore(STORE_META).getAll();
    req.onsuccess = () => {
      let rows = (req.result as SaveSlotMeta[]) || [];
      if (ownerId) {
        rows = rows.filter((r) => r.ownerId === ownerId || !r.ownerId);
      }
      rows.sort((a, b) => b.updatedAt - a.updatedAt);
      resolve(rows);
    };
    req.onerror = () => reject(req.error);
  });
}

async function loadRawGameFromSlot(slotId: string): Promise<GameState> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SAVES, 'readonly');
    const req = tx.objectStore(STORE_SAVES).get(slotId);
    req.onsuccess = () => {
      const rec = req.result as { id: string; data: GameState } | undefined;
      if (!rec || !rec.data || !validateSaveData(rec.data)) {
        reject(new Error('Save file missing or corrupted'));
        return;
      }
      resolve(rec.data);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function loadGameFromSlot(slotId: string): Promise<GameState> {
  const raw = await loadRawGameFromSlot(slotId);
  return migrateGameState(raw);
}

export async function deleteSaveSlot(slotId: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_SAVES, STORE_META], 'readwrite');
    tx.objectStore(STORE_SAVES).delete(slotId);
    tx.objectStore(STORE_META).delete(slotId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function renameSaveSlot(slotId: string, newName: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_SAVES, STORE_META], 'readwrite');
    const metaStore = tx.objectStore(STORE_META);
    const saveStore = tx.objectStore(STORE_SAVES);
    const mReq = metaStore.get(slotId);
    const sReq = saveStore.get(slotId);
    mReq.onsuccess = () => {
      const m = mReq.result as SaveSlotMeta | undefined;
      if (m) {
        m.name = newName;
        // A rename must not make an older snapshot look newer than cloud progress.
        if (m.pendingUpload) m.revision = crypto.randomUUID();
        metaStore.put(m);
      }
    };
    sReq.onsuccess = () => {
      const s = sReq.result as { id: string; data: GameState } | undefined;
      if (s && s.data) {
        s.data.saveName = newName;
        saveStore.put(s);
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function cacheCloudSaveLocally(
  state: GameState,
  cloudMeta: SaveSlotMeta,
  capturedAt = cloudMeta.updatedAt
): Promise<GameState> {
  const db = await openDB();
  const payload: GameState = {
    ...state,
    version: SAVE_FORMAT_VERSION,
    saveId: cloudMeta.id,
    saveName: cloudMeta.name,
  };
  const meta: SaveSlotMeta = {
    ...cloudMeta,
    capturedAt,
    hasFullSync: true,
    syncSource: 'synced',
  };
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_SAVES, STORE_META], 'readwrite');
    const saves = tx.objectStore(STORE_SAVES);
    const metadata = tx.objectStore(STORE_META);
    let preferred = payload;
    const cache = () => {
      saves.put({ id: cloudMeta.id, data: payload });
      metadata.put(meta);
    };
    // A slow upload may finish after a newer local checkpoint. Compare the
    // capture time inside the same transaction that would replace that save.
    const current = metadata.get(cloudMeta.id);
    current.onsuccess = () => {
      const localTime = current.result?.capturedAt ?? current.result?.updatedAt;
      if (!(localTime > capturedAt)) return cache();
      const local = saves.get(cloudMeta.id);
      local.onsuccess = () => {
        const data = local.result?.data;
        if (!validateSaveData(data) || isUnshiftedCorruptedSave(data)) return cache();
        preferred = migrateGameState(data);
      };
    };
    tx.oncomplete = () => resolve(preferred);
    tx.onabort = () => reject(tx.error);
    tx.onerror = () => reject(tx.error);
  });
}

export async function listMergedSaveSlots(user: User | null, remote?: SaveSlotMeta[]): Promise<SaveSlotMeta[]> {
  const localSlots = await listSaveSlots(user?.uid).catch(() => [] as SaveSlotMeta[]);
  if (!user) {
    return localSlots.filter((s) => !s.ownerId).map((s) => ({ ...s, syncSource: 'local' as const }));
  }
  if (!user.emailVerified) {
    return localSlots.map((s) => ({ ...s, syncSource: 'local' as const }));
  }

  let cloudSlots: SaveSlotMeta[] = [];
  try {
    cloudSlots = remote ?? await listCloudSaveMetas(user);
  } catch {
    return localSlots.map((s) => ({ ...s, syncSource: 'local' as const }));
  }

  const merged = new Map<string, SaveSlotMeta>();
  for (const local of localSlots) {
    merged.set(local.id, { ...local, hasFullSync: false, syncSource: 'local' });
  }
  for (const cloud of cloudSlots) {
    const existing = merged.get(cloud.id);
    const verifiedCloud = Boolean(cloud.hasFullSync);
    if (!existing) {
      merged.set(cloud.id, {
        ...cloud,
        hasFullSync: verifiedCloud,
        syncSource: verifiedCloud ? 'cloud' : 'incomplete',
      });
    } else if (verifiedCloud && cloud.updatedAt > existing.updatedAt) {
      merged.set(cloud.id, {
        ...cloud,
        hasFullSync: true,
        syncSource: 'cloud',
      });
    } else {
      merged.set(cloud.id, {
        ...existing,
        hasFullSync: verifiedCloud,
        syncSource: verifiedCloud && !existing.pendingUpload && cloud.updatedAt === existing.updatedAt ? 'synced' : 'local',
      });
    }
  }

  return Array.from(merged.values()).sort((a, b) => b.updatedAt - a.updatedAt);
}

async function loadCloudSlot(user: User, slot: SaveSlotMeta): Promise<GameState> {
  const { state, capturedAt } = await loadFullSaveFromCloud(user, slot.id);
  return cacheCloudSaveLocally(state, slot, capturedAt).catch(() => state);
}

export async function loadMergedSaveSlot(
  user: User | null,
  slot: SaveSlotMeta
): Promise<GameState> {
  if (slot.syncSource === 'incomplete' || (slot.syncSource === 'cloud' && !slot.hasFullSync)) {
    throw new Error('Cloud save is incomplete or unverified.');
  }

  if (user && user.emailVerified && slot.hasFullSync && slot.syncSource === 'cloud') {
    return await loadCloudSlot(user, slot);
  }

  try {
    const rawLocal = await loadRawGameFromSlot(slot.id);
    if (
      user &&
      user.emailVerified &&
      slot.hasFullSync &&
      isUnshiftedCorruptedSave(rawLocal)
    ) {
      try {
        return await loadCloudSlot(user, slot);
      } catch {
        // Fallback to local self-healing migration below if cloud fetch fails
      }
    }
    return migrateGameState(rawLocal);
  } catch (localErr) {
    if (user && user.emailVerified && slot.hasFullSync) {
      return await loadCloudSlot(user, slot);
    }
    throw localErr;
  }
}

export function validateSaveData(data: unknown): data is GameState {
  if (!data || typeof data !== 'object') return false;
  const s = data as Partial<GameState>;
  return (
    typeof s.version === 'number' &&
    Number.isFinite(s.width) &&
    Number.isFinite(s.height) &&
    Number.isInteger(s.width) &&
    Number.isInteger(s.height) &&
    (s.width ?? 0) > 0 &&
    (s.height ?? 0) > 0 &&
    Array.isArray(s.tiles) &&
    s.tiles.length === (s.width ?? 0) * (s.height ?? 0) &&
    s.buildings !== null &&
    typeof s.buildings === 'object' &&
    !Array.isArray(s.buildings) &&
    s.economy !== null &&
    typeof s.economy === 'object' &&
    s.population !== null &&
    typeof s.population === 'object'
  );
}

export function exportSaveAsJson(state: GameState): void {
  const json = JSON.stringify(state, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${state.saveName.replace(/[^a-z0-9_-]/gi, '_')}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function parseImportedSaveJson(rawText: string): GameState {
  const parsed = JSON.parse(rawText);
  if (!validateSaveData(parsed)) {
    throw new Error('Invalid Factory Empire save JSON format.');
  }
  // A backup may predate newer progress in the original autosave slot.
  const imported = migrateGameState(parsed);
  imported.saveId = `save_${crypto.randomUUID()}`;
  return imported;
}
