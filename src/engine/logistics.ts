import { BUILDINGS } from '../data/buildings';
import { RECIPE_MAP } from '../data/recipes';
import {
  BuildingInstance,
  Direction,
  GameState,
  ItemId,
} from '../types/game';
import { getRotatedFootprint, getTile } from './placement';

const DIR_DX = [0, 1, 0, -1];
const DIR_DY = [-1, 0, 1, 0];
const MIN_ITEM_GAP = 0.34;
const MAX_ITEMS_PER_BELT = 3;

function getBuildingAt(state: GameState, x: number, y: number): BuildingInstance | null {
  const tile = getTile(state, x, y);
  if (!tile || !tile.buildingId) return null;
  return state.buildings[tile.buildingId] || null;
}

function getBridgeAt(state: GameState, x: number, y: number): BuildingInstance | null {
  const tile = getTile(state, x, y);
  if (!tile || !tile.bridgeBeltId) return null;
  return state.buildings[tile.bridgeBeltId] || null;
}

function getUndergroundAt(state: GameState, x: number, y: number): BuildingInstance | null {
  const tile = getTile(state, x, y);
  if (!tile || !tile.undergroundBeltId) return null;
  return state.buildings[tile.undergroundBeltId] || null;
}

export function getBridgeRampDirection(state: GameState, b: BuildingInstance): 'up' | 'down' {
  const backDir = ((b.rotation + 2) % 4) as Direction;
  const backBridge = getBridgeAt(state, b.x + DIR_DX[backDir], b.y + DIR_DY[backDir]);
  if (backBridge && backBridge.rotation === b.rotation) {
    return 'down'; // Bridge -> Ground
  }
  return 'up'; // Ground -> Bridge
}

export function getUndergroundRampDirection(state: GameState, b: BuildingInstance): 'up' | 'down' {
  const backDir = ((b.rotation + 2) % 4) as Direction;
  const backUg = getUndergroundAt(state, b.x + DIR_DX[backDir], b.y + DIR_DY[backDir]);
  if (backUg && backUg.rotation === b.rotation) {
    return 'up'; // Underground -> Ground
  }
  return 'down'; // Ground -> Underground
}

function getBeltForwardTarget(state: GameState, b: BuildingInstance): BuildingInstance | null {
  const nx = b.x + DIR_DX[b.rotation];
  const ny = b.y + DIR_DY[b.rotation];
  const opp = ((b.rotation + 2) % 4) as Direction;

  const bridgeFwd = getBridgeAt(state, nx, ny);
  const ugFwd = getUndergroundAt(state, nx, ny);
  const groundFwd = getBuildingAt(state, nx, ny);

  if (b.defId === 'bridge_ramp') {
    if (getBridgeRampDirection(state, b) === 'down') {
      if (groundFwd && (!BUILDINGS[groundFwd.defId]?.isBelt || groundFwd.rotation !== opp)) {
        return groundFwd;
      }
      return null;
    }
    return bridgeFwd && bridgeFwd.rotation !== opp ? bridgeFwd : null;
  }

  if (b.defId === 'underground_ramp') {
    if (getUndergroundRampDirection(state, b) === 'up') {
      if (groundFwd && (!BUILDINGS[groundFwd.defId]?.isBelt || groundFwd.rotation !== opp)) {
        return groundFwd;
      }
      return null;
    }
    return ugFwd && ugFwd.rotation !== opp ? ugFwd : null;
  }

  if (BUILDINGS[b.defId]?.isBridge) {
    if (bridgeFwd && bridgeFwd.rotation !== opp) return bridgeFwd;
    if (groundFwd && groundFwd.defId === 'bridge_ramp' && groundFwd.rotation === b.rotation) {
      return groundFwd;
    }
    return null;
  }

  if (BUILDINGS[b.defId]?.isUnderground) {
    if (ugFwd && ugFwd.rotation !== opp) return ugFwd;
    if (groundFwd && groundFwd.defId === 'underground_ramp' && groundFwd.rotation === b.rotation) {
      return groundFwd;
    }
    return null;
  }

  if (groundFwd) {
    const gDef = BUILDINGS[groundFwd.defId];
    if (!gDef) return null;
    if (gDef.isRoad || gDef.isRail || gDef.isPowerLine || gDef.isWaterPipe) return null;
    if (gDef.isBelt && groundFwd.rotation === opp) return null;
    if ((groundFwd.defId === 'splitter' || groundFwd.defId === 'filter_belt') && b.rotation !== groundFwd.rotation) {
      return null;
    }
    return groundFwd;
  }
  return null;
}

function getStorageTotal(inv: Partial<Record<ItemId, number>>): number {
  let sum = 0;
  for (const k in inv) {
    sum += inv[k as ItemId] || 0;
  }
  return sum;
}

export function canAcceptItem(b: BuildingInstance, itemId: ItemId): boolean {
  const def = BUILDINGS[b.defId];
  if (!def || b.constructionProgress < 1) return false;

  if (def.isBelt) {
    if (b.beltItems.length >= MAX_ITEMS_PER_BELT) return false;
    for (const it of b.beltItems) {
      if (it.progress < MIN_ITEM_GAP) return false;
    }
    return true;
  }

  if (def.category === 'commercial') {
    if (def.commercialGoods && !def.commercialGoods.includes(itemId)) {
      return false;
    }
    const cap = b.storageLimit || def.storageCapacity;
    return getStorageTotal(b.storageInventory) < cap;
  }

  if (def.category === 'storage' || b.defId === 'train_station') {
    const cap = b.storageLimit || def.storageCapacity;
    return getStorageTotal(b.storageInventory) < cap;
  }

  if (b.defId === 'coal_power_plant' && itemId === 'coal') {
    return (b.inputInventory.coal || 0) < 30;
  }
  if (b.recipeId) {
    const recipe = RECIPE_MAP[b.recipeId];
    const matchedInput = recipe?.inputs.find((inp) => inp.itemId === itemId);
    if (matchedInput) {
      const basePerSlot = Math.max(12, Math.round((b.storageLimit || def.storageCapacity) * 0.5));
      const perItemCap = Math.max(matchedInput.qty * 6, basePerSlot);
      return (b.inputInventory[itemId] || 0) < perItemCap;
    }
  }
  return false;
}

export function insertItemIntoBuilding(
  b: BuildingInstance,
  itemId: ItemId,
  tick: number
): boolean {
  const def = BUILDINGS[b.defId];
  if (!def || !canAcceptItem(b, itemId)) return false;

  if (def.isBelt) {
    b.beltItems.push({
      id: `ci_${tick}_${Math.random().toString(36).slice(2, 6)}`,
      itemId,
      progress: 0.02,
      laneOffset: 0,
      createdAtTick: tick,
    });
    return true;
  }

  if (def.category === 'storage' || def.category === 'commercial' || b.defId === 'train_station') {
    b.storageInventory[itemId] = (b.storageInventory[itemId] || 0) + 1;
    return true;
  }

  b.inputInventory[itemId] = (b.inputInventory[itemId] || 0) + 1;
  return true;
}

function isValidSplitterOutput(
  target: BuildingInstance | null,
  outDir: Direction
): target is BuildingInstance {
  if (!target || target.constructionProgress < 1) return false;
  const def = BUILDINGS[target.defId];
  if (!def || def.isRoad || def.isRail || def.isPowerLine || def.isWaterPipe) return false;
  const opp = ((outDir + 2) % 4) as Direction;
  if (def.isBelt) {
    if (target.rotation === opp) return false;
    if (
      (target.defId === 'bridge_ramp' ||
        target.defId === 'underground_ramp' ||
        target.defId === 'splitter' ||
        target.defId === 'filter_belt') &&
      target.rotation !== outDir
    ) {
      return false;
    }
  }
  return true;
}

function dispatchSplitterItem(
  state: GameState,
  b: BuildingInstance,
  itemId: ItemId,
  currentTick: number
): boolean {
  if (!b.splitterConfig) {
    b.splitterConfig = {
      mode: b.defId === 'filter_belt' ? 'filter' : 'equal',
      filterDirection: 'left',
      toggleIndex: 0,
    };
  }
  const cfg = b.splitterConfig;
  const fwd = b.rotation;
  const left = ((b.rotation + 3) % 4) as Direction;
  const right = ((b.rotation + 1) % 4) as Direction;

  const rawFwd = getBuildingAt(state, b.x + DIR_DX[fwd], b.y + DIR_DY[fwd]);
  const rawLeft = getBuildingAt(state, b.x + DIR_DX[left], b.y + DIR_DY[left]);
  const rawRight = getBuildingAt(state, b.x + DIR_DX[right], b.y + DIR_DY[right]);

  const tFwd = isValidSplitterOutput(rawFwd, fwd) ? rawFwd : null;
  const tLeft = isValidSplitterOutput(rawLeft, left) ? rawLeft : null;
  const tRight = isValidSplitterOutput(rawRight, right) ? rawRight : null;

  if (cfg.mode === 'filter' || b.defId === 'filter_belt') {
    if (cfg.filterItem && itemId === cfg.filterItem) {
      const preferred =
        cfg.filterDirection === 'left'
          ? tLeft
          : cfg.filterDirection === 'right'
          ? tRight
          : tFwd;
      if (preferred && canAcceptItem(preferred, itemId)) {
        insertItemIntoBuilding(preferred, itemId, currentTick);
        return true;
      }
      return false;
    }
    const others = (
      cfg.filterDirection === 'left'
        ? [tFwd, tRight]
        : cfg.filterDirection === 'right'
        ? [tFwd, tLeft]
        : [tLeft, tRight]
    ).filter((t): t is BuildingInstance => !!t);

    if (others.length === 0) return false;
    const start = cfg.toggleIndex % others.length;
    for (let offset = 0; offset < others.length; offset++) {
      const idx = (start + offset) % others.length;
      if (canAcceptItem(others[idx], itemId)) {
        insertItemIntoBuilding(others[idx], itemId, currentTick);
        cfg.toggleIndex = (idx + 1) % others.length;
        return true;
      }
    }
    return false;
  }

  if (cfg.mode === 'left_priority') {
    for (const t of [tLeft, tFwd, tRight]) {
      if (t && canAcceptItem(t, itemId)) {
        insertItemIntoBuilding(t, itemId, currentTick);
        return true;
      }
    }
    return false;
  }

  if (cfg.mode === 'right_priority') {
    for (const t of [tRight, tFwd, tLeft]) {
      if (t && canAcceptItem(t, itemId)) {
        insertItemIntoBuilding(t, itemId, currentTick);
        return true;
      }
    }
    return false;
  }

  // Strict alternating round-robin across connected 90-degree / straight outputs
  const candidates = [tLeft, tFwd, tRight].filter((t): t is BuildingInstance => !!t);
  if (candidates.length === 0) return false;
  const start = cfg.toggleIndex % candidates.length;
  for (let offset = 0; offset < candidates.length; offset++) {
    const idx = (start + offset) % candidates.length;
    const target = candidates[idx];
    if (canAcceptItem(target, itemId)) {
      insertItemIntoBuilding(target, itemId, currentTick);
      cfg.toggleIndex = (idx + 1) % candidates.length;
      return true;
    }
  }
  return false;
}

// Legacy fallback for underground_belt tiles placed on surface layer in older saves
function findLegacyUndergroundExit(state: GameState, entry: BuildingInstance): BuildingInstance | null {
  const dx = DIR_DX[entry.rotation];
  const dy = DIR_DY[entry.rotation];
  for (let step = 1; step <= 6; step++) {
    const candidate = getBuildingAt(state, entry.x + dx * step, entry.y + dy * step);
    if (
      candidate &&
      candidate.defId === 'underground_belt' &&
      candidate.rotation === entry.rotation &&
      candidate.id !== entry.id
    ) {
      return candidate;
    }
  }
  return null;
}

export function stepBuildingTransfers(
  state: GameState,
  currentTick: number
): { movedCount: number } {
  const buildings = Object.values(state.buildings);
  let movedCount = 0;

  const nonInfra: BuildingInstance[] = [];
  const hubs: BuildingInstance[] = [];

  for (const b of buildings) {
    if (b.constructionProgress < 1) continue;
    const def = BUILDINGS[b.defId];
    if (!def) continue;

    if (def.isBelt || def.isRoad || def.isRail || def.isPowerLine || def.isWaterPipe) continue;
    nonInfra.push(b);
    if (def.category === 'storage' || b.defId === 'distribution_center') {
      hubs.push(b);
    }

    const inv =
      def.category === 'storage' || b.defId === 'train_station'
        ? b.storageInventory
        : b.outputInventory;

    const itemKeys = Object.keys(inv) as ItemId[];
    if (itemKeys.length === 0) continue;

    const { w, h } = getRotatedFootprint(def, b.rotation);
    const validOutputs: BuildingInstance[] = [];
    const visitedOutputIds = new Set<string>();

    for (let dy = -1; dy <= h; dy++) {
      for (let dx = -1; dx <= w; dx++) {
        if (dx >= 0 && dx < w && dy >= 0 && dy < h) continue;
        if ((dx < 0 || dx >= w) && (dy < 0 || dy >= h)) continue;
        const nx = b.x + dx;
        const ny = b.y + dy;
        const adj = getBuildingAt(state, nx, ny);
        if (!adj || adj.id === b.id || visitedOutputIds.has(adj.id)) continue;
        if (adj.constructionProgress < 1) continue;

        const adjDef = BUILDINGS[adj.defId];
        if (!adjDef) continue;
        if (adjDef.isRoad || adjDef.isRail || adjDef.isPowerLine || adjDef.isWaterPipe) continue;
        if (adj.defId === 'unloader') continue;

        if (adjDef.isBelt) {
          const outX = adj.x + DIR_DX[adj.rotation];
          const outY = adj.y + DIR_DY[adj.rotation];
          const pointsBackIntoBuilding =
            outX >= b.x && outX < b.x + w && outY >= b.y && outY < b.y + h;
          if (pointsBackIntoBuilding) continue;

          if (adj.defId === 'splitter' || adj.defId === 'filter_belt' || adj.defId === 'loader') {
            const rearX = adj.x - DIR_DX[adj.rotation];
            const rearY = adj.y - DIR_DY[adj.rotation];
            const feedsFromRear =
              rearX >= b.x && rearX < b.x + w && rearY >= b.y && rearY < b.y + h;
            if (!feedsFromRear) continue;
          }

          // Skip downstream tiles if an adjacent conveyor is already feeding into this belt
          const rearX = adj.x - DIR_DX[adj.rotation];
          const rearY = adj.y - DIR_DY[adj.rotation];
          const isFedFromInside = rearX >= b.x && rearX < b.x + w && rearY >= b.y && rearY < b.y + h;
          if (!isFedFromInside) {
            const prev = getBuildingAt(state, rearX, rearY);
            if (prev && prev.id !== b.id && BUILDINGS[prev.defId]?.isBelt) {
              const prevOutX = prev.x + DIR_DX[prev.rotation];
              const prevOutY = prev.y + DIR_DY[prev.rotation];
              if (prevOutX === adj.x && prevOutY === adj.y) {
                continue; // downstream continuation of prev belt
              }
            }
          }

          visitedOutputIds.add(adj.id);
          validOutputs.push(adj);
        } else if (
          adjDef.category === 'commercial' ||
          adjDef.category === 'storage' ||
          adj.recipeId ||
          adj.defId === 'coal_power_plant'
        ) {
          visitedOutputIds.add(adj.id);
          validOutputs.push(adj);
        }
      }
    }

    if (validOutputs.length === 0) continue;

    if (validOutputs.length > 1) {
      validOutputs.sort((o1, o2) => (o1.y !== o2.y ? o1.y - o2.y : o1.x - o2.x));
    }

    let turn = (b.outputTurn ?? 0) % validOutputs.length;

    for (const itemKey of itemKeys) {
      let qty = inv[itemKey] || 0;
      while (qty > 0) {
        let dispatched = false;
        for (let offset = 0; offset < validOutputs.length; offset++) {
          const idx = (turn + offset) % validOutputs.length;
          const target = validOutputs[idx];
          if (canAcceptItem(target, itemKey)) {
            inv[itemKey] = qty - 1;
            qty--;
            if (inv[itemKey]! <= 0) delete inv[itemKey];
            insertItemIntoBuilding(target, itemKey, currentTick);
            movedCount++;
            turn = (idx + 1) % validOutputs.length;
            dispatched = true;
            break;
          }
        }
        if (!dispatched) {
          break; // None of the available outputs can accept this item right now
        }
      }
    }

    b.outputTurn = turn;
  }

  // Local warehouse / distribution center hub transfers (only iterating non-infra buildings)
  for (const b of hubs) {
    const def = BUILDINGS[b.defId];
    if (!def) continue;
    const radius = b.defId === 'distribution_center' ? def.serviceRadius || 10 : 1.8;
    const maxDist = radius + 1.2;

    for (const other of nonInfra) {
      if (other.id === b.id) continue;
      const oDef = BUILDINGS[other.defId];
      if (!oDef) continue;

      const dist = Math.hypot(other.x - b.x, other.y - b.y);
      if (dist > maxDist) continue;

      if (dist <= 2.6 && oDef.category !== 'storage' && oDef.category !== 'commercial') {
        for (const key of Object.keys(other.outputInventory) as ItemId[]) {
          const qty = other.outputInventory[key] || 0;
          if (qty > 0 && canAcceptItem(b, key)) {
            const move = Math.min(qty, 2);
            for (let m = 0; m < move; m++) {
              if (canAcceptItem(b, key)) {
                other.outputInventory[key] = (other.outputInventory[key] || 0) - 1;
                if (other.outputInventory[key]! <= 0) delete other.outputInventory[key];
                insertItemIntoBuilding(b, key, currentTick);
              }
            }
          }
        }
      }

      if (oDef.category === 'commercial' && oDef.commercialGoods) {
        for (const g of oDef.commercialGoods) {
          const avail = b.storageInventory[g] || 0;
          if (avail > 0 && canAcceptItem(other, g)) {
            b.storageInventory[g] = avail - 1;
            if (b.storageInventory[g]! <= 0) delete b.storageInventory[g];
            insertItemIntoBuilding(other, g, currentTick);
            movedCount++;
          }
        }
      } else if (dist <= 2.8 && other.recipeId) {
        const rec = RECIPE_MAP[other.recipeId];
        if (rec) {
          for (const inp of rec.inputs) {
            const avail = b.storageInventory[inp.itemId] || 0;
            const need = inp.qty * 2 - (other.inputInventory[inp.itemId] || 0);
            if (avail > 0 && need > 0 && canAcceptItem(other, inp.itemId)) {
              b.storageInventory[inp.itemId] = avail - 1;
              if (b.storageInventory[inp.itemId]! <= 0) delete b.storageInventory[inp.itemId];
              insertItemIntoBuilding(other, inp.itemId, currentTick);
              movedCount++;
            }
          }
        }
      }
    }
  }

  return { movedCount };
}

export function stepBeltsMotion(
  state: GameState,
  dtSec: number,
  currentTick: number
): { movedCount: number; blockedCount: number; activeBelts: number; transitSamples: number[] } {
  const buildings = state.buildings;
  let movedCount = 0;
  let blockedCount = 0;
  let activeBelts = 0;
  const transitSamples: number[] = [];

  const activeItemBelts: BuildingInstance[] = [];
  const mergers: BuildingInstance[] = [];

  for (const id in buildings) {
    const b = buildings[id];
    const def = BUILDINGS[b.defId];
    if (!def || !def.isBelt || b.constructionProgress < 1) continue;
    activeBelts++;
    if (b.defId === 'merger') mergers.push(b);

    const len = b.beltItems.length;
    if (len === 0) {
      b.status = 'idle';
      continue;
    }

    activeItemBelts.push(b);
    const speed = (def.beltSpeed || 1.4) * dtSec;
    if (len > 1) {
      b.beltItems.sort((a, c) => c.progress - a.progress);
    }

    for (let i = 0; i < len; i++) {
      const item = b.beltItems[i];
      const maxProgress = i === 0 ? 1.0 : Math.max(0, b.beltItems[i - 1].progress - MIN_ITEM_GAP);
      item.progress = Math.min(maxProgress, item.progress + speed);
    }
  }

  // Transfer front items for all belts EXCEPT direct feeds into a merger (arbitrated below)
  for (const b of activeItemBelts) {
    if (b.beltItems.length === 0) continue;
    const item = b.beltItems[0];
    if (item.progress < 0.96) continue;

    let transferred = false;

    if (b.defId === 'splitter' || b.defId === 'filter_belt') {
      transferred = dispatchSplitterItem(state, b, item.itemId, currentTick);
    } else if (b.defId === 'underground_belt') {
      const fwdTarget = getBeltForwardTarget(state, b);
      if (fwdTarget) {
        if (fwdTarget.defId !== 'merger' && canAcceptItem(fwdTarget, item.itemId)) {
          insertItemIntoBuilding(fwdTarget, item.itemId, currentTick);
          transferred = true;
        }
      } else {
        const t = getTile(state, b.x, b.y);
        if (t?.buildingId === b.id) {
          const exitBelt = findLegacyUndergroundExit(state, b);
          if (exitBelt && canAcceptItem(exitBelt, item.itemId)) {
            insertItemIntoBuilding(exitBelt, item.itemId, currentTick);
            transferred = true;
          }
        }
      }
    } else {
      const fwdTarget = getBeltForwardTarget(state, b);
      if (fwdTarget) {
        if (fwdTarget.defId !== 'merger' && canAcceptItem(fwdTarget, item.itemId)) {
          insertItemIntoBuilding(fwdTarget, item.itemId, currentTick);
          transferred = true;
        }
      } else if (b.defId === 'unloader') {
        for (let d = 0; d < 4; d++) {
          const adj = getBuildingAt(state, b.x + DIR_DX[d], b.y + DIR_DY[d]);
          if (adj && !BUILDINGS[adj.defId]?.isBelt && canAcceptItem(adj, item.itemId)) {
            insertItemIntoBuilding(adj, item.itemId, currentTick);
            transferred = true;
            break;
          }
        }
      }
    }

    if (transferred) {
      b.beltItems.shift();
      movedCount++;
      transitSamples.push((currentTick - item.createdAtTick) * 0.1);
    }
  }

  // Fair 90-degree zipper arbitration into every merger (Left, Rear, Right round-robin)
  for (const m of mergers) {
    const leftDir = ((m.rotation + 3) % 4) as Direction;
    const backDir = ((m.rotation + 2) % 4) as Direction;
    const rightDir = ((m.rotation + 1) % 4) as Direction;
    const inputDirs: Direction[] = [leftDir, backDir, rightDir];
    const startSlot = (m.mergerTurn ?? 0) % 3;

    for (let offset = 0; offset < 3; offset++) {
      const slot = (startSlot + offset) % 3;
      const dir = inputDirs[slot];
      const inBelt = getBuildingAt(state, m.x + DIR_DX[dir], m.y + DIR_DY[dir]);
      if (!inBelt || inBelt.constructionProgress < 1 || !BUILDINGS[inBelt.defId]?.isBelt) continue;
      if (inBelt.beltItems.length === 0 || inBelt.beltItems[0].progress < 0.96) continue;

      const fwd = getBeltForwardTarget(state, inBelt);
      if (!fwd || fwd.id !== m.id) continue;

      const lead = inBelt.beltItems[0];
      if (canAcceptItem(m, lead.itemId)) {
        insertItemIntoBuilding(m, lead.itemId, currentTick);
        inBelt.beltItems.shift();
        movedCount++;
        transitSamples.push((currentTick - lead.createdAtTick) * 0.1);
        m.mergerTurn = (slot + 1) % 3;
        break;
      }
    }
  }

  for (const b of activeItemBelts) {
    if (b.beltItems.length > 0 && b.beltItems[0].progress >= 0.96) {
      b.status = 'blocked';
      blockedCount++;
    } else {
      b.status = b.beltItems.length > 0 ? 'running' : 'idle';
    }
  }

  return { movedCount, blockedCount, activeBelts, transitSamples };
}

export function stepLogistics(
  state: GameState,
  dtSec: number,
  currentTick: number
): { movedCount: number; blockedCount: number; activeBelts: number; transitSamples: number[] } {
  const tx = stepBuildingTransfers(state, currentTick);
  const belts = stepBeltsMotion(state, dtSec, currentTick);
  return {
    movedCount: tx.movedCount + belts.movedCount,
    blockedCount: belts.blockedCount,
    activeBelts: belts.activeBelts,
    transitSamples: belts.transitSamples,
  };
}
