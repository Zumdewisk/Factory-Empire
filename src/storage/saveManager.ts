import type { User } from 'firebase/auth';
import { isUnshiftedCorruptedSave, migrateGameState } from '../engine/landExpansion';
import { SAVE_FORMAT_VERSION } from '../engine/simulation';
import { listCloudSaveMetas, loadFullSaveFromCloud } from '../firebase';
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
  worldRendererMode: '2.5d',
  cameraOrbitYaw: 0,
  cameraOrbitTilt: 0.72,
  showShadows: true,
  showBuildingDetails: true,
  showParticlesAndSmoke: true,
  showAmbientAnimations: true,
  showAnimatedMachinery: true,
  showCouriers: true,
  showFloatingTexts: true,
  showGridLines: true,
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
      worldRendererMode: parsed?.worldRendererMode === '3d' ? '3d' : '2.5d',
      cameraOrbitYaw: Number.isFinite(parsed?.cameraOrbitYaw)
        ? parsed.cameraOrbitYaw
        : DEFAULT_SETTINGS.cameraOrbitYaw,
      cameraOrbitTilt: Number.isFinite(parsed?.cameraOrbitTilt)
        ? Math.max(0.2, Math.min(1.3, parsed.cameraOrbitTilt))
        : DEFAULT_SETTINGS.cameraOrbitTilt,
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

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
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
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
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
    isAutoSave,
  };
}

export async function saveGameToSlot(
  state: GameState,
  slotId: string,
  slotName: string,
  isAutoSave = false,
  ownerId?: string
): Promise<SaveSlotMeta> {
  const db = await openDB();
  const scopedId = ownerId && !slotId.startsWith(`${ownerId}__`) ? `${ownerId}__${slotId}` : slotId;
  const payload: GameState = {
    ...state,
    version: SAVE_FORMAT_VERSION,
    saveId: scopedId,
    saveName: slotName,
  };
  const meta = makeMeta(payload, scopedId, slotName, isAutoSave, ownerId);

  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_SAVES, STORE_META], 'readwrite');
    tx.objectStore(STORE_SAVES).put({ id: scopedId, data: payload });
    tx.objectStore(STORE_META).put(meta);
    tx.oncomplete = () => resolve(meta);
    tx.onerror = () => reject(tx.error);
  });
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
        m.updatedAt = Date.now();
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
  cloudMeta: SaveSlotMeta
): Promise<void> {
  const db = await openDB();
  const payload: GameState = {
    ...state,
    version: SAVE_FORMAT_VERSION,
    saveId: cloudMeta.id,
    saveName: cloudMeta.name,
  };
  const meta: SaveSlotMeta = {
    ...cloudMeta,
    hasFullSync: true,
    syncSource: 'synced',
  };
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_SAVES, STORE_META], 'readwrite');
    tx.objectStore(STORE_SAVES).put({ id: cloudMeta.id, data: payload });
    tx.objectStore(STORE_META).put(meta);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function listMergedSaveSlots(user: User | null): Promise<SaveSlotMeta[]> {
  const localSlots = await listSaveSlots(user?.uid).catch(() => [] as SaveSlotMeta[]);
  if (!user || !user.emailVerified) {
    return localSlots.map((s) => ({ ...s, syncSource: 'local' as const }));
  }

  let cloudSlots: SaveSlotMeta[] = [];
  try {
    cloudSlots = await listCloudSaveMetas(user);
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
    } else if (verifiedCloud && cloud.updatedAt > existing.updatedAt + 2000) {
      merged.set(cloud.id, {
        ...cloud,
        hasFullSync: true,
        syncSource: 'cloud',
      });
    } else {
      merged.set(cloud.id, {
        ...existing,
        hasFullSync: verifiedCloud,
        syncSource: verifiedCloud ? 'synced' : 'local',
      });
    }
  }

  return Array.from(merged.values()).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function loadMergedSaveSlot(
  user: User | null,
  slot: SaveSlotMeta
): Promise<GameState> {
  if (slot.syncSource === 'incomplete' || (slot.syncSource === 'cloud' && !slot.hasFullSync)) {
    throw new Error('Cloud save is incomplete or unverified.');
  }

  if (user && user.emailVerified && slot.hasFullSync && slot.syncSource === 'cloud') {
    const cloudState = await loadFullSaveFromCloud(user, slot.id);
    await cacheCloudSaveLocally(cloudState, slot).catch(() => {});
    return cloudState;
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
        const cloudState = await loadFullSaveFromCloud(user, slot.id);
        await cacheCloudSaveLocally(cloudState, slot).catch(() => {});
        return cloudState;
      } catch {
        // Fallback to local self-healing migration below if cloud fetch fails
      }
    }
    return migrateGameState(rawLocal);
  } catch (localErr) {
    if (user && user.emailVerified && slot.hasFullSync) {
      const cloudState = await loadFullSaveFromCloud(user, slot.id);
      await cacheCloudSaveLocally(cloudState, slot).catch(() => {});
      return cloudState;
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
  a.download = `${state.saveName.replace(/[^a-z0-9_-]/gi, '_')}_${state.seed}.json`;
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
  return migrateGameState(parsed);
}
