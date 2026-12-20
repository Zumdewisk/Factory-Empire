import { build, planSite } from './maritime';
import { areaOf, busyRail, contains, islandRail, overlaps } from './siteArea';
import { BUILDINGS } from '../data/buildings';
import { getRecipesForBuilding } from '../data/recipes';
import {
  BuildingDef,
  BuildingInstance,
  Direction,
  ExpansionDepositType,
  GameState,
  Tile,
  TrainEntity,
} from '../types/game';
import { discoverMineral, isExpansionDeposit, isTileOwned } from './landExpansion';
import { bumpLayoutRevision } from './stateCache';

export interface PlacementResult {
  valid: boolean;
  reason?: string;
}

export function getRotatedFootprint(
  def: BuildingDef,
  rotation: Direction
): { w: number; h: number } {
  if (rotation === 1 || rotation === 3) {
    return { w: def.height, h: def.width };
  }
  return { w: def.width, h: def.height };
}

export function getTile(state: GameState, x: number, y: number): Tile | null {
  if (x < 0 || y < 0 || x >= state.width || y >= state.height) return null;
  return state.tiles[y * state.width + x] || null;
}

export function getEffectiveTileElevation(state: GameState, x: number, y: number): number {
  const tile = getTile(state, x, y);
  if (!tile) return 3;
  if (tile.platformId) {
    const plat = state.buildings[tile.platformId];
    if (plat && plat.platformElevation !== undefined) {
      return plat.platformElevation;
    }
  }
  return tile.elevation;
}

export function computePlatformElevation(state: GameState, x: number, y: number): number {
  const origin = getTile(state, x, y);
  if (!origin) return 3;
  if (origin.biome !== 'water') return origin.elevation;

  // Prefer matching an adjacent existing platform or adjacent shoreline immediately,
  // falling back to BFS for the nearest non-water shoreline tile.
  const queue: { tx: number; ty: number }[] = [{ tx: x, ty: y }];
  const visited = new Set<number>([y * state.width + x]);
  let head = 0;
  const maxScan = 2500;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const;

  while (head < queue.length && visited.size < maxScan) {
    const cur = queue[head++];
    for (const [dx, dy] of dirs) {
      const nx = cur.tx + dx;
      const ny = cur.ty + dy;
      if (nx < 0 || ny < 0 || nx >= state.width || ny >= state.height) continue;
      const idx = ny * state.width + nx;
      if (visited.has(idx)) continue;
      visited.add(idx);
      const nt = state.tiles[idx];
      if (!nt) continue;
      if (nt.biome !== 'water') {
        return Math.max(1, Math.min(8, nt.elevation));
      }
      queue.push({ tx: nx, ty: ny });
    }
  }
  return 3;
}

export function isAdjacentToWater(state: GameState, x: number, y: number, w: number, h: number): boolean {
  for (let dy = -1; dy <= h; dy++) {
    for (let dx = -1; dx <= w; dx++) {
      if (dx >= 0 && dx < w && dy >= 0 && dy < h) continue;
      const t = getTile(state, x + dx, y + dy);
      if (t && t.biome === 'water') return true;
    }
  }
  return false;
}

export function getWaterWheelTiles(
  x: number,
  y: number,
  rotation: Direction
): { house: { x: number; y: number }; wheel: { x: number; y: number } } {
  switch (rotation) {
    case 0:
      return { house: { x, y }, wheel: { x: x + 1, y } };
    case 1:
      return { house: { x, y }, wheel: { x, y: y + 1 } };
    case 2:
      return { house: { x: x + 1, y }, wheel: { x, y } };
    case 3:
      return { house: { x, y: y + 1 }, wheel: { x, y } };
  }
}

export function validatePlacement(
  state: GameState,
  defId: string,
  x: number,
  y: number,
  rotation: Direction,
  ignoreBuildingId?: string
): PlacementResult {
  const def = BUILDINGS[defId];
  if (!def) return { valid: false, reason: 'Unknown building type' };
  if(defId==='sales_tunnel' && x>=state.width)return {valid:false,reason:'Train selling tunnels are only available on the original island.'};

  // Tech requirement check (unless sandbox unlockAllTech)
  if (!state.sandboxOptions.unlockAllTech) {
    if (def.techRequired && !state.unlockedTechs.includes(def.techRequired)) {
      return { valid: false, reason: `Requires technology: ${def.techRequired.replace(/_/g, ' ')}` };
    }
  }

  // Cost check (only when not relocating & not unlimited money)
  if (!ignoreBuildingId && !state.sandboxOptions.unlimitedMoney) {
    if (state.economy.money < def.cost) {
      return {
        valid: false,
        reason: `Insufficient funds: need $${def.cost}, have $${Math.floor(state.economy.money)}`,
      };
    }
  }

  if (x >= state.width && islandRail(defId) && !ignoreBuildingId) {
    const { error } = planSite(state, x, y, defId, rotation);
    return error ? { valid: false, reason: error } : { valid: true };
  }
  const { w, h } = getRotatedFootprint(def, rotation);
  if (x < 0 || y < 0 || x + w > state.width || y + h > state.height) {
    return { valid: false, reason: 'Out of map bounds' };
  }

  if (state.maritime?.buildings.some(b => overlaps(areaOf(b), {x,y,w,h})))
    return {valid:false, reason:'Maritime facility occupies this tile'};
  // Special 2x1 shoreline rule for Water Wheel: house tile on land, wheel tile in water
  if (defId === 'water_wheel') {
    const { house, wheel } = getWaterWheelTiles(x, y, rotation);
    const houseTile = getTile(state, house.x, house.y);
    const wheelTile = getTile(state, wheel.x, wheel.y);
    if (!houseTile || !wheelTile) return { valid: false, reason: 'Out of map bounds' };
    if (!isTileOwned(state, house.x, house.y) || !isTileOwned(state, wheel.x, wheel.y)) {
      return { valid: false, reason: 'Unpurchased expansion sector — acquire this land plot first' };
    }
    if (houseTile.buildingId && houseTile.buildingId !== ignoreBuildingId) {
      return { valid: false, reason: 'Tile occupied by another structure' };
    }
    if (wheelTile.buildingId && wheelTile.buildingId !== ignoreBuildingId) {
      return { valid: false, reason: 'Water tile occupied by another structure' };
    }
    if (houseTile.biome === 'water') {
      return {
        valid: false,
        reason: 'Generator house must be on dry land (rotate so wheel enters water)',
      };
    }
    if (houseTile.biome === 'mountain') {
      return { valid: false, reason: 'Mountain terrain too steep for generator house' };
    }
    if (wheelTile.biome !== 'water') {
      return {
        valid: false,
        reason: 'Water wheel must sit in river or lake water (rotate to face water)',
      };
    }
    if (wheelTile.platformId) {
      return {
        valid: false,
        reason: 'Water wheel paddle requires open water without a platform',
      };
    }
    return { valid: true };
  }

  let hasRequiredDeposit = !def.requiredDeposit || def.requiredDeposit.length === 0;
  let hasFertile = !def.requiresFertile;
  let minElev = 99;
  let maxElev = -99;

  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const tile = getTile(state, x + dx, y + dy);
      if (!tile) return { valid: false, reason: 'Invalid coordinates' };
      if (!isTileOwned(state, x + dx, y + dy)) {
        return { valid: false, reason: 'Unpurchased expansion sector — acquire this land plot first' };
      }

      if (def.isPlatform) {
        if (tile.biome !== 'water') {
          return { valid: false, reason: 'Pile-Supported Platforms can only be built on water' };
        }
        if (tile.platformId && tile.platformId !== ignoreBuildingId) {
          return { valid: false, reason: 'Pile-Supported Platform already placed here' };
        }
        if (tile.buildingId && tile.buildingId !== ignoreBuildingId) {
          return { valid: false, reason: 'Water tile occupied by another structure' };
        }
        minElev = Math.min(minElev, tile.elevation);
        maxElev = Math.max(maxElev, tile.elevation);
        continue;
      }

      if (tile.biome === 'water' && !def.allowsWater && !tile.platformId) {
        return { valid: false, reason: 'Build a Pile-Supported Platform on water first' };
      }

      if (tile.biome === 'mountain' && !def.allowsMountain) {
        return { valid: false, reason: 'Mountain terrain too steep (requires Tunnel or Mountain extractor)' };
      }

      if (def.isPowerLine) {
        if (tile.powerLineId && tile.powerLineId !== ignoreBuildingId) {
          return { valid: false, reason: 'Power cable already placed here' };
        }
        // Underground power cables run beneath buildings, roads, and open terrain
        continue;
      }

      if (def.isWaterPipe) {
        if (tile.waterPipeId && tile.waterPipeId !== ignoreBuildingId) {
          return { valid: false, reason: 'Water pipe already placed here' };
        }
        // Underground water pipes run beneath buildings, roads, and open terrain
        continue;
      }

      if (def.isBridge) {
        if (tile.bridgeBeltId && tile.bridgeBeltId !== ignoreBuildingId) {
          return { valid: false, reason: 'Conveyor bridge already placed here' };
        }
        if (tile.buildingId && tile.buildingId !== ignoreBuildingId) {
          const occ = state.buildings[tile.buildingId];
          const occDef = occ ? BUILDINGS[occ.defId] : null;
          const canCross =
            occDef &&
            (occDef.isRoad ||
              occDef.isRail ||
              (occDef.id === 'conveyor_belt' && occ && occ.rotation % 2 !== rotation % 2));
          if (!canCross) {
            return {
              valid: false,
              reason: 'Bridge can only cross platforms, roads, rails, or perpendicular belts',
            };
          }
        }
        continue;
      }

      if (def.isUnderground) {
        if (tile.undergroundBeltId && tile.undergroundBeltId !== ignoreBuildingId) {
          return { valid: false, reason: 'Underground belt already placed here' };
        }
        // Subterranean belts run beneath buildings, roads, rails, water, and surface belts
        continue;
      }

      if (tile.buildingId && tile.buildingId !== ignoreBuildingId) {
        return { valid: false, reason: 'Tile occupied by another structure' };
      }

      const effElev = getEffectiveTileElevation(state, x + dx, y + dy);
      minElev = Math.min(minElev, effElev);
      maxElev = Math.max(maxElev, effElev);

      if (def.requiredDeposit && tile.deposit && def.requiredDeposit.includes(tile.deposit) && tile.depositAmount > 0) {
        hasRequiredDeposit = true;
      }

      if (def.requiresFertile && tile.fertileQuality >= 0.75) {
        hasFertile = true;
      }
    }
  }

  // Also check 1-tile perimeter for lumberjack / woodcutter so players can place beside trees cleanly
  if (!hasRequiredDeposit && def.requiredDeposit?.includes('wood')) {
    for (let dy = -1; dy <= h; dy++) {
      for (let dx = -1; dx <= w; dx++) {
        const t = getTile(state, x + dx, y + dy);
        if (t && t.deposit === 'wood' && t.depositAmount > 0) {
          hasRequiredDeposit = true;
        }
      }
    }
  }

  if (maxElev - minElev > 2 && !def.allowsMountain && !def.isTransport) {
    return { valid: false, reason: 'Terrain slope too uneven for foundation' };
  }

  if (!hasRequiredDeposit && def.requiredDeposit) {
    return {
      valid: false,
      reason:
        defId === 'advanced_ore_extractor'
          ? 'Must be placed directly on a regional mineral deposit'
          : `Must be placed on ${def.requiredDeposit.join(' or ')} deposit`,
    };
  }

  if (!hasFertile && def.requiresFertile) {
    return { valid: false, reason: 'Requires fertile soil or grassland' };
  }

  if (def.requiresWaterShore && !isAdjacentToWater(state, x, y, w, h)) {
    return { valid: false, reason: 'Must be built adjacent to a river or lake shoreline' };
  }

  return { valid: true };
}

export function detectExpansionDepositUnderFootprint(
  state: GameState,
  x: number,
  y: number,
  w: number,
  h: number
): ExpansionDepositType | undefined {
  const counts = new Map<ExpansionDepositType, number>();
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const tile = getTile(state, x + dx, y + dy);
      if (tile && isExpansionDeposit(tile.deposit) && tile.depositAmount > 0) {
        counts.set(tile.deposit, (counts.get(tile.deposit) || 0) + 1);
      }
    }
  }
  let best: ExpansionDepositType | undefined;
  let bestCount = 0;
  for (const [dep, cnt] of counts.entries()) {
    if (cnt > bestCount) {
      best = dep;
      bestCount = cnt;
    }
  }
  return best;
}

export function placeBuilding(
  state: GameState,
  defId: string,
  x: number,
  y: number,
  rotation: Direction
): { ok: boolean; building?: BuildingInstance; siteId?: string; costPaid?: number; reason?: string } {
  const check = validatePlacement(state, defId, x, y, rotation);
  if (!check.valid) return { ok: false, reason: check.reason };

  const def = BUILDINGS[defId];
  const { w, h } = getRotatedFootprint(def, rotation);
  const costPaid = state.sandboxOptions.unlimitedMoney ? 0 : def.cost;

  if (x >= state.width && islandRail(defId)) {
    const reason = build(state, x, y, defId, rotation);
    return reason ? { ok: false, reason } : { ok: true, costPaid, siteId: state.maritime!.buildings.at(-1)!.id };
  }

  if (costPaid > 0) {
    state.economy.money -= costPaid;
    state.economy.totalSpent += costPaid;
  }

  const id = `b_${state.nextEntityNum++}`;
  const recipes = getRecipesForBuilding(defId);
  const defaultRecipe = recipes.find(
    (r) => !r.techRequired || state.sandboxOptions.unlockAllTech || state.unlockedTechs.includes(r.techRequired)
  );

  let boundDeposit: ExpansionDepositType | undefined;
  let initialRecipeId = defaultRecipe ? defaultRecipe.id : null;
  if (defId === 'advanced_ore_extractor') {
    boundDeposit = detectExpansionDepositUnderFootprint(state, x, y, w, h);
    if (boundDeposit) {
      initialRecipeId = `extract_${boundDeposit}`;
      discoverMineral(state, boundDeposit);
    }
  }

  const instant = state.sandboxOptions.instantBuild || def.buildTimeSec <= 0;

  const instance: BuildingInstance = {
    id,
    defId,
    x,
    y,
    rotation,
    level: 1,
    constructionProgress: instant ? 1 : 0,
    recipeId: initialRecipeId,
    boundDeposit,
    craftProgress: 0,
    inputInventory: {},
    outputInventory: {},
    storageInventory: {},
    storageLimit: state.sandboxOptions.unlimitedStorage
      ? 999999
      : def.storageCapacity,
    status: instant ? (def.isPlatform ? 'running' : 'idle') : 'constructing',
    efficiency: 1,
    hasPower: def.powerDemandMW === 0,
    hasWater: def.waterDemandL === 0,
    assignedWorkers: 0,
    assignedResidents: 0,
    effectiveHousingCapacity: def.housingCapacity || 0,
    producedTotal: 0,
    producedLastMin: 0,
    consumedLastMin: 0,
    idleTicks: 0,
    activeTicks: 0,
    beltItems: [],
    platformElevation: def.isPlatform ? computePlatformElevation(state, x, y) : undefined,
    splitterConfig:
      defId === 'splitter' || defId === 'filter_belt'
        ? {
            mode: defId === 'filter_belt' ? 'filter' : 'equal',
            filterDirection: 'left',
            toggleIndex: 0,
            batchCounts: { left: 10, straight: 10, right: 10 },
            batchDirection: 'left',
            batchSent: 0,
          }
        : undefined,
    stationConfig:
      defId === 'train_station'
        ? {
            name: `Station ${Object.values(state.buildings).filter((b) => b.defId === 'train_station').length + 1}`,
            loadItems: [],
            unloadItems: [],
            stationWaitSec: 15,
            tunnelWaitSec: 15,
            tunnelMultiplier: 1.5,
            waitForCargo: false,
            itemFilter: [],
            lastSaleRevenue: 0,
            totalSoldRevenue: 0,
            totalSoldUnits: 0,
          }
        : undefined,
  };

  state.buildings[id] = instance;

  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const tile = getTile(state, x + dx, y + dy);
      if (!tile) continue;
      if (def.isPowerLine) {
        tile.powerLineId = id;
      } else if (def.isWaterPipe) {
        tile.waterPipeId = id;
      } else if (def.isPlatform) {
        tile.platformId = id;
      } else if (def.isBridge) {
        tile.bridgeBeltId = id;
      } else if (def.isUnderground) {
        tile.undergroundBeltId = id;
      } else {
        tile.buildingId = id;
      }
    }
  }

  bumpLayoutRevision(state);
  return { ok: true, building: instance, costPaid };
}

export type DemolitionSnapshot = BuildingInstance & { removedTrains?: TrainEntity[] };

export function demolishBuilding(
  state: GameState,
  buildingId: string
): { ok: boolean; snapshot?: DemolitionSnapshot; refundPaid?: number; reason?: string } {
  const b = state.buildings[buildingId];
  if (!b) return { ok: false };
  const def = BUILDINGS[b.defId];
  if (!def) return { ok: false };

  const { w, h } = getRotatedFootprint(def, b.rotation);
  if (def.isPlatform) {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const tile = getTile(state, b.x + dx, b.y + dy);
        if (tile && (tile.buildingId || tile.bridgeBeltId)) {
          return { ok: false, reason: 'Remove structures on top of the platform first' };
        }
      }
    }
  }

  const snapshot: DemolitionSnapshot = structuredClone(b);
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const tile = getTile(state, b.x + dx, b.y + dy);
      if (!tile) continue;
      if (tile.buildingId === buildingId) tile.buildingId = null;
      if (tile.platformId === buildingId) tile.platformId = null;
      if (tile.bridgeBeltId === buildingId) tile.bridgeBeltId = null;
      if (tile.undergroundBeltId === buildingId) tile.undergroundBeltId = null;
      if (tile.powerLineId === buildingId) tile.powerLineId = null;
      if (tile.waterPipeId === buildingId) tile.waterPipeId = null;
    }
  }

  // Refund 50% of construction cost
  const refundPaid = state.sandboxOptions.unlimitedMoney ? 0 : Math.round(def.cost * 0.5);
  if (refundPaid > 0) {
    state.economy.money += refundPaid;
  }

  if (b.defId === 'train_station') {
    for (const tid of Object.keys(state.trains)) {
      if (state.trains[tid].homeStationId === buildingId) {
        (snapshot.removedTrains ??= []).push(structuredClone(state.trains[tid]));
        delete state.trains[tid];
      }
    }
  } else if (b.defId === 'sales_tunnel') {
    for (const tr of Object.values(state.trains)) {
      if (tr.targetTunnelId === buildingId) {
        tr.targetTunnelId = undefined;
        tr.path = [];
      }
    }
  }

  delete state.buildings[buildingId];
  bumpLayoutRevision(state);
  return { ok: true, snapshot, refundPaid };
}

export function removePlacedBuildingForUndo(
  state: GameState,
  buildingId: string,
  costPaid: number
): boolean {
  const b = state.buildings[buildingId];
  if (!b && state.maritime) {
    const sites = state.maritime.buildings;
    const site = sites.find(f => f.id === buildingId && islandRail(f.kind));
    if (!site || busyRail(site,sites)) return false;
    sites.splice(sites.indexOf(site),1);
    state.economy.money += costPaid;
    state.economy.totalSpent = Math.max(0,state.economy.totalSpent - costPaid);
    return true;
  }
  if (!b) return false;
  const def = BUILDINGS[b.defId];
  if (!def) return false;

  const { w, h } = getRotatedFootprint(def, b.rotation);
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const tile = getTile(state, b.x + dx, b.y + dy);
      if (!tile) continue;
      if (tile.buildingId === buildingId) tile.buildingId = null;
      if (tile.platformId === buildingId) tile.platformId = null;
      if (tile.bridgeBeltId === buildingId) tile.bridgeBeltId = null;
      if (tile.undergroundBeltId === buildingId) tile.undergroundBeltId = null;
      if (tile.powerLineId === buildingId) tile.powerLineId = null;
      if (tile.waterPipeId === buildingId) tile.waterPipeId = null;
    }
  }

  if (b.defId === 'train_station') {
    for (const tid of Object.keys(state.trains)) {
      if (state.trains[tid].homeStationId === buildingId) {
        delete state.trains[tid];
      }
    }
  } else if (b.defId === 'sales_tunnel') {
    for (const tr of Object.values(state.trains)) {
      if (tr.targetTunnelId === buildingId) {
        tr.targetTunnelId = undefined;
        tr.path = [];
      }
    }
  }

  delete state.buildings[buildingId];

  if (costPaid > 0 && !state.sandboxOptions.unlimitedMoney) {
    state.economy.money += costPaid;
    state.economy.totalSpent = Math.max(0, state.economy.totalSpent - costPaid);
  }
  bumpLayoutRevision(state);
  return true;
}

export function restoreDemolishedBuildingForUndo(
  state: GameState,
  snapshot: DemolitionSnapshot,
  refundPaid: number
): boolean {
  if (state.buildings[snapshot.id]) return false;
  const def = BUILDINGS[snapshot.defId];
  if (!def) return false;

  if (refundPaid > 0 && !state.sandboxOptions.unlimitedMoney && state.economy.money < refundPaid) {
    return false;
  }

  const { w, h } = getRotatedFootprint(def, snapshot.rotation);
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const tile = getTile(state, snapshot.x + dx, snapshot.y + dy);
      if (state.maritime?.buildings.some(b => contains(areaOf(b), snapshot.x+dx, snapshot.y+dy))) return false;
      if (!tile) return false;
      if (def.isPowerLine) {
        if (tile.powerLineId) return false;
      } else if (def.isWaterPipe) {
        if (tile.waterPipeId) return false;
      } else if (def.isPlatform) {
        if (tile.platformId) return false;
      } else if (def.isBridge) {
        if (tile.bridgeBeltId) return false;
      } else if (def.isUnderground) {
        if (tile.undergroundBeltId) return false;
      } else if (tile.buildingId) {
        return false;
      }
    }
  }

  const { removedTrains = [], ...building } = snapshot;
  if (removedTrains.some((train) => state.trains[train.id])) return false;
  const restored = structuredClone(building);
  for (const train of removedTrains) state.trains[train.id] = structuredClone(train);
  state.buildings[restored.id] = restored;

  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const tile = getTile(state, restored.x + dx, restored.y + dy);
      if (!tile) continue;
      if (def.isPowerLine) tile.powerLineId = restored.id;
      else if (def.isWaterPipe) tile.waterPipeId = restored.id;
      else if (def.isPlatform) tile.platformId = restored.id;
      else if (def.isBridge) tile.bridgeBeltId = restored.id;
      else if (def.isUnderground) tile.undergroundBeltId = restored.id;
      else tile.buildingId = restored.id;
    }
  }

  if (refundPaid > 0 && !state.sandboxOptions.unlimitedMoney) {
    state.economy.money -= refundPaid;
  }
  bumpLayoutRevision(state);
  return true;
}

export function relocateBuilding(
  state: GameState,
  buildingId: string,
  newX: number,
  newY: number,
  newRot: Direction
): PlacementResult {
  const b = state.buildings[buildingId];
  if (!b) return { valid: false, reason: 'Building not found' };
  const def = BUILDINGS[b.defId];
  if (!def) return { valid: false, reason: 'Unknown building definition' };

  const oldFoot = getRotatedFootprint(def, b.rotation);
  if (def.isPlatform) {
    for (let dy = 0; dy < oldFoot.h; dy++) {
      for (let dx = 0; dx < oldFoot.w; dx++) {
        const t = getTile(state, b.x + dx, b.y + dy);
        if (t && (t.buildingId || t.bridgeBeltId)) {
          return { valid: false, reason: 'Remove structures on top of the platform first' };
        }
      }
    }
  }

  const check = validatePlacement(state, b.defId, newX, newY, newRot, buildingId);
  if (!check.valid) return check;

  for (let dy = 0; dy < oldFoot.h; dy++) {
    for (let dx = 0; dx < oldFoot.w; dx++) {
      const t = getTile(state, b.x + dx, b.y + dy);
      if (!t) continue;
      if (t.buildingId === buildingId) t.buildingId = null;
      if (t.platformId === buildingId) t.platformId = null;
      if (t.bridgeBeltId === buildingId) t.bridgeBeltId = null;
      if (t.undergroundBeltId === buildingId) t.undergroundBeltId = null;
      if (t.powerLineId === buildingId) t.powerLineId = null;
      if (t.waterPipeId === buildingId) t.waterPipeId = null;
    }
  }

  b.x = newX;
  b.y = newY;
  b.rotation = newRot;
  if (def.isPlatform) {
    b.platformElevation = computePlatformElevation(state, newX, newY);
  }

  const newFoot = getRotatedFootprint(def, newRot);
  for (let dy = 0; dy < newFoot.h; dy++) {
    for (let dx = 0; dx < newFoot.w; dx++) {
      const t = getTile(state, newX + dx, newY + dy);
      if (!t) continue;
      if (def.isPowerLine) t.powerLineId = buildingId;
      else if (def.isWaterPipe) t.waterPipeId = buildingId;
      else if (def.isPlatform) t.platformId = buildingId;
      else if (def.isBridge) t.bridgeBeltId = buildingId;
      else if (def.isUnderground) t.undergroundBeltId = buildingId;
      else t.buildingId = buildingId;
    }
  }

  if (b.defId === 'advanced_ore_extractor') {
    const newDeposit = detectExpansionDepositUnderFootprint(state, newX, newY, newFoot.w, newFoot.h);
    if (newDeposit) {
      if (b.boundDeposit !== newDeposit) {
        b.boundDeposit = newDeposit;
        b.recipeId = `extract_${newDeposit}`;
        b.craftProgress = 0;
      }
      discoverMineral(state, newDeposit);
    }
  }

  bumpLayoutRevision(state);
  return { valid: true };
}

const EXPANSION_SPEED_TABLE = [1.0, 1.25, 1.5, 2.0, 2.5];
const EXPANSION_POWER_TABLE = [1.0, 1.15, 1.3, 1.55, 1.85];

export function getMachineSpeedMultiplier(def: BuildingDef, level: number): number {
  const lv = Math.max(1, Math.min(5, Math.floor(level || 1)));
  if (def.isExpansionMachine) {
    return EXPANSION_SPEED_TABLE[lv - 1];
  }
  let mult = 1;
  if (lv >= 2) mult += 0.25;
  if (lv >= 3) mult += 0.2;
  if (lv >= 5) mult += 0.35;
  return mult;
}

export function getMachinePowerMultiplier(def: BuildingDef, level: number): number {
  const lv = Math.max(1, Math.min(5, Math.floor(level || 1)));
  if (def.isExpansionMachine) {
    return EXPANSION_POWER_TABLE[lv - 1];
  }
  return lv >= 5 ? 0.85 : 1;
}

export function getUpgradeCost(def: BuildingDef, currentLevel: number): number {
  return Math.round(def.cost * (0.75 + currentLevel * 0.65));
}

export function getUpgradeBenefitText(level: number, isExpansionMachine?: boolean): string {
  const next = level + 1;
  if (isExpansionMachine) {
    switch (next) {
      case 2:
        return '1.25x production speed (+15% power load)';
      case 3:
        return '1.50x production speed (+30% power load, -20% upkeep)';
      case 4:
        return '2.00x production speed (+55% power load, +10% buffer)';
      case 5:
        return '2.50x production speed (+85% power load, max tier)';
      default:
        return 'Maximum level reached';
    }
  }
  switch (next) {
    case 2:
      return '+25% production speed';
    case 3:
      return '-20% operating upkeep & +20% speed';
    case 4:
      return '+60% internal storage capacity';
    case 5:
      return 'Automated overdrive: +35% speed & -15% power/water draw';
    default:
      return 'Maximum level reached';
  }
}

export function upgradeBuilding(
  state: GameState,
  buildingId: string
): {
  ok: boolean;
  costPaid?: number;
  prevLevel?: number;
  prevStorageLimit?: number;
  reason?: string;
} {
  const b = state.buildings[buildingId];
  if (!b) return { ok: false, reason: 'Building not found' };
  if (b.level >= 5) return { ok: false, reason: 'Already at max level (5)' };
  const def = BUILDINGS[b.defId];
  if (!def) return { ok: false, reason: 'Unknown building' };

  const cost = getUpgradeCost(def, b.level);
  if (!state.sandboxOptions.unlimitedMoney && state.economy.money < cost) {
    return {
      ok: false,
      reason: `Need $${cost} to upgrade to Level ${b.level + 1}`,
    };
  }

  const prevLevel = b.level;
  const prevStorageLimit = b.storageLimit;
  const costPaid = state.sandboxOptions.unlimitedMoney ? 0 : cost;

  if (costPaid > 0) {
    state.economy.money -= costPaid;
    state.economy.totalSpent += costPaid;
  }

  b.level += 1;
  if (!state.sandboxOptions.unlimitedStorage && def.storageCapacity > 0) {
    // Each level increases storage capacity by 10%, rounded up for uneven numbers
    const mult = Math.pow(1.10, b.level - 1);
    b.storageLimit = Math.ceil(def.storageCapacity * mult);
  }
  return { ok: true, costPaid, prevLevel, prevStorageLimit };
}
