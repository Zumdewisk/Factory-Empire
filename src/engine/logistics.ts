import { BUILDINGS } from '../data/buildings';
import { STORE_RETAILER_ALLOWLIST } from '../data/items';
import { RECIPE_MAP } from '../data/recipes';
import {
  BuildingInstance,
  Direction,
  GameState,
  ItemId,
  SplitterDirection,
} from '../types/game';
import { getRotatedFootprint, getTile } from './placement';
import { BeltLayer, BeltTopology, getLayoutCache } from './stateCache';

const DIR_DX = [0, 1, 0, -1];
const DIR_DY = [-1, 0, 1, 0];
const MIN_ITEM_GAP = 0.34;
const MAX_ITEMS_PER_BELT = 3;

export type { BeltLayer, BeltTopology };

const CURVE_ARC_SPEED_FACTOR = 4 / Math.PI; // Quarter-circle arc length is pi/4 tiles vs 1.0 tile straight
const CURVE_MIN_ITEM_GAP = Math.min(0.43, MIN_ITEM_GAP * CURVE_ARC_SPEED_FACTOR);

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
  const ug = state.buildings[tile.undergroundBeltId];
  if (ug) return ug;
  return null;
}

export function getBeltLayer(b: BuildingInstance): BeltLayer {
  if (BUILDINGS[b.defId]?.isBridge) return 'bridge';
  if (BUILDINGS[b.defId]?.isUnderground) return 'underground';
  return 'ground';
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

function isNonBeltPass(nb: BuildingInstance | null): boolean {
  if (!nb) return false;
  const def = BUILDINGS[nb.defId];
  return !!def && !def.isRoad && !def.isPowerLine && !def.isWaterPipe;
}

function doesLayerNeighborFeedInto(
  state: GameState,
  b: BuildingInstance,
  layer: BeltLayer,
  dirFromB: Direction
): { feedsBelt: boolean; connBuilding: BuildingInstance | null } {
  const nx = b.x + DIR_DX[dirFromB];
  const ny = b.y + DIR_DY[dirFromB];
  const dirIntoB = ((dirFromB + 2) % 4) as Direction;

  if (layer === 'bridge') {
    const bridgeNb = getBridgeAt(state, nx, ny);
    if (bridgeNb) {
      return {
        feedsBelt: bridgeNb.rotation === dirIntoB,
        connBuilding: bridgeNb,
      };
    }
    const groundNb = getBuildingAt(state, nx, ny);
    if (
      groundNb &&
      groundNb.defId === 'bridge_ramp' &&
      getBridgeRampDirection(state, groundNb) === 'up' &&
      groundNb.rotation === dirIntoB
    ) {
      return { feedsBelt: true, connBuilding: groundNb };
    }
    return { feedsBelt: false, connBuilding: null };
  }

  if (layer === 'underground') {
    const ugNb = getUndergroundAt(state, nx, ny);
    if (ugNb) {
      return {
        feedsBelt: ugNb.rotation === dirIntoB,
        connBuilding: ugNb,
      };
    }
    const groundNb = getBuildingAt(state, nx, ny);
    if (
      groundNb &&
      groundNb.defId === 'underground_ramp' &&
      getUndergroundRampDirection(state, groundNb) === 'down' &&
      groundNb.rotation === dirIntoB
    ) {
      return { feedsBelt: true, connBuilding: groundNb };
    }
    // Legacy surface-placed underground_belt support
    if (groundNb && groundNb.defId === 'underground_belt') {
      return {
        feedsBelt: groundNb.rotation === dirIntoB,
        connBuilding: groundNb,
      };
    }
    return { feedsBelt: false, connBuilding: null };
  }

  // Ground layer
  const groundNb = getBuildingAt(state, nx, ny);
  if (!groundNb || !isNonBeltPass(groundNb)) {
    return { feedsBelt: false, connBuilding: null };
  }
  const nbDef = BUILDINGS[groundNb.defId];
  if (!nbDef?.isBelt) {
    return { feedsBelt: false, connBuilding: groundNb };
  }

  // Ramps going up to bridge or down to underground exit onto another layer, not ground
  if (groundNb.defId === 'bridge_ramp' && getBridgeRampDirection(state, groundNb) === 'up') {
    return { feedsBelt: false, connBuilding: null };
  }
  if (groundNb.defId === 'underground_ramp' && getUndergroundRampDirection(state, groundNb) === 'down') {
    return { feedsBelt: false, connBuilding: null };
  }

  if (groundNb.defId === 'splitter' || groundNb.defId === 'filter_belt') {
    return {
      feedsBelt: groundNb.rotation !== dirFromB,
      connBuilding: groundNb,
    };
  }

  return {
    feedsBelt: groundNb.rotation === dirIntoB,
    connBuilding: groundNb,
  };
}

function getLayerForwardCandidate(
  state: GameState,
  b: BuildingInstance,
  layer: BeltLayer
): BuildingInstance | null {
  const nx = b.x + DIR_DX[b.rotation];
  const ny = b.y + DIR_DY[b.rotation];
  const opp = ((b.rotation + 2) % 4) as Direction;

  if (b.defId === 'bridge_ramp') {
    if (getBridgeRampDirection(state, b) === 'down') {
      const groundFwd = getBuildingAt(state, nx, ny);
      if (!isNonBeltPass(groundFwd)) return null;
      if (BUILDINGS[groundFwd!.defId]?.isBelt && groundFwd!.rotation === opp) return null;
      return groundFwd;
    }
    const bridgeFwd = getBridgeAt(state, nx, ny);
    return bridgeFwd && bridgeFwd.rotation !== opp ? bridgeFwd : null;
  }

  if (b.defId === 'underground_ramp') {
    if (getUndergroundRampDirection(state, b) === 'up') {
      const groundFwd = getBuildingAt(state, nx, ny);
      if (!isNonBeltPass(groundFwd)) return null;
      if (BUILDINGS[groundFwd!.defId]?.isBelt && groundFwd!.rotation === opp) return null;
      return groundFwd;
    }
    const ugFwd = getUndergroundAt(state, nx, ny);
    return ugFwd && ugFwd.rotation !== opp ? ugFwd : null;
  }

  if (layer === 'bridge') {
    const bridgeFwd = getBridgeAt(state, nx, ny);
    if (bridgeFwd && bridgeFwd.rotation !== opp) return bridgeFwd;
    const groundFwd = getBuildingAt(state, nx, ny);
    if (groundFwd && groundFwd.defId === 'bridge_ramp' && groundFwd.rotation === b.rotation) {
      return groundFwd;
    }
    return null;
  }

  if (layer === 'underground') {
    const ugFwd = getUndergroundAt(state, nx, ny);
    if (ugFwd && ugFwd.rotation !== opp) return ugFwd;
    const groundFwd = getBuildingAt(state, nx, ny);
    if (groundFwd && groundFwd.defId === 'underground_ramp' && groundFwd.rotation === b.rotation) {
      return groundFwd;
    }
    if (groundFwd && groundFwd.defId === 'underground_belt' && groundFwd.rotation !== opp) {
      return groundFwd;
    }
    return null;
  }

  const groundFwd = getBuildingAt(state, nx, ny);
  if (!isNonBeltPass(groundFwd)) return null;
  if (BUILDINGS[groundFwd!.defId]?.isBelt && groundFwd!.rotation === opp) return null;
  if (!acceptsFixedCurveInputFrom(groundFwd!, b.rotation)) return null;
  return groundFwd;
}

function acceptsFixedCurveInputFrom(target: BuildingInstance, travelDir: Direction): boolean {
  if (target.defId === 'conveyor_belt_ltr') {
    return travelDir === ((target.rotation + 1) % 4);
  }
  if (target.defId === 'conveyor_belt_rtl') {
    return travelDir === ((target.rotation + 3) % 4);
  }
  return true;
}

export function getBeltTopology(state: GameState, b: BuildingInstance): BeltTopology {
  const isGhost = b.id === '__ghost__';
  const cache = !isGhost ? getLayoutCache(state) : null;
  if (cache) {
    const cached = cache.beltTopology.get(b.id);
    if (cached) return cached;
  }

  const layer = getBeltLayer(b);
  const backDir = ((b.rotation + 2) % 4) as Direction;
  const leftDir = ((b.rotation + 3) % 4) as Direction;
  const rightDir = ((b.rotation + 1) % 4) as Direction;
  const isBoxJunction = b.defId === 'splitter' || b.defId === 'filter_belt' || b.defId === 'merger';
  const fixedCurveSide: -1 | 1 | 0 =
    b.defId === 'conveyor_belt_ltr' ? -1 : b.defId === 'conveyor_belt_rtl' ? 1 : 0;
  const canCurve =
    b.defId === 'conveyor_belt' || b.defId === 'belt_bridge' || b.defId === 'underground_belt';

  // Ramps descending from bridge or ascending from underground receive from their upper/lower layer
  let backFeed: { feedsBelt: boolean; connBuilding: BuildingInstance | null };
  if (b.defId === 'bridge_ramp' && getBridgeRampDirection(state, b) === 'down') {
    const bridgeBack = getBridgeAt(state, b.x + DIR_DX[backDir], b.y + DIR_DY[backDir]);
    backFeed = {
      feedsBelt: !!bridgeBack && bridgeBack.rotation === b.rotation,
      connBuilding: bridgeBack,
    };
  } else if (b.defId === 'underground_ramp' && getUndergroundRampDirection(state, b) === 'up') {
    const ugBack = getUndergroundAt(state, b.x + DIR_DX[backDir], b.y + DIR_DY[backDir]);
    backFeed = {
      feedsBelt: !!ugBack && ugBack.rotation === b.rotation,
      connBuilding: ugBack,
    };
  } else {
    backFeed = doesLayerNeighborFeedInto(state, b, layer, backDir);
  }

  const leftFeed = doesLayerNeighborFeedInto(state, b, layer, leftDir);
  const rightFeed = doesLayerNeighborFeedInto(state, b, layer, rightDir);

  const hasBackBeltFeed = fixedCurveSide !== 0 ? false : backFeed.feedsBelt;
  const hasLeftBeltFeed = leftFeed.feedsBelt;
  const hasRightBeltFeed = rightFeed.feedsBelt;

  const isCurve =
    fixedCurveSide !== 0 ||
    (canCurve && !hasBackBeltFeed && hasLeftBeltFeed !== hasRightBeltFeed);
  const curveSide: -1 | 1 | 0 =
    fixedCurveSide !== 0 ? fixedCurveSide : isCurve ? (hasLeftBeltFeed ? -1 : 1) : 0;
  const inputFromDir: Direction = isCurve
    ? curveSide === -1
      ? leftDir
      : rightDir
    : backDir;
  const hasInputBeltFeed =
    fixedCurveSide !== 0
      ? fixedCurveSide === -1
        ? hasLeftBeltFeed
        : hasRightBeltFeed
      : isCurve
      ? true
      : hasBackBeltFeed;

  const fwdCand = getLayerForwardCandidate(state, b, layer);
  const hasFwdConn =
    !!fwdCand &&
    (!(isBoxJunction) || !BUILDINGS[fwdCand.defId]?.isBelt || fwdCand.rotation !== backDir);

  const hasBackConn =
    fixedCurveSide === 0 &&
    !!backFeed.connBuilding &&
    (!isBoxJunction || hasBackBeltFeed || !BUILDINGS[backFeed.connBuilding.defId]?.isBelt);

  const leftNb = getBuildingAt(state, b.x + DIR_DX[leftDir], b.y + DIR_DY[leftDir]);
  const rightNb = getBuildingAt(state, b.x + DIR_DX[rightDir], b.y + DIR_DY[rightDir]);
  const hasLeftOut =
    layer === 'ground' &&
    isNonBeltPass(leftNb) &&
    (!BUILDINGS[leftNb!.defId]?.isBelt || leftNb!.rotation !== ((leftDir + 2) % 4));
  const hasRightOut =
    layer === 'ground' &&
    isNonBeltPass(rightNb) &&
    (!BUILDINGS[rightNb!.defId]?.isBelt || rightNb!.rotation !== ((rightDir + 2) % 4));

  const topo: BeltTopology = {
    layer,
    hasBackBeltFeed,
    hasLeftBeltFeed,
    hasRightBeltFeed,
    hasInputBeltFeed,
    isCurve,
    curveSide,
    inputFromDir,
    hasFwdConn,
    hasBackConn,
    hasLeftOut,
    hasRightOut,
  };
  if (cache) {
    cache.beltTopology.set(b.id, topo);
  }
  return topo;
}

function getBeltMinGap(state: GameState, b: BuildingInstance): number {
  const def = BUILDINGS[b.defId];
  if (!def?.isBelt) return MIN_ITEM_GAP;
  return getBeltTopology(state, b).isCurve ? CURVE_MIN_ITEM_GAP : MIN_ITEM_GAP;
}

function isStraightOnlyTarget(defId: string): boolean {
  return (
    defId === 'splitter' ||
    defId === 'filter_belt' ||
    defId === 'loader' ||
    defId === 'bridge_ramp' ||
    defId === 'underground_ramp'
  );
}

function computeBeltForwardTarget(state: GameState, b: BuildingInstance): BuildingInstance | null {
  const nx = b.x + DIR_DX[b.rotation];
  const ny = b.y + DIR_DY[b.rotation];
  const opp = ((b.rotation + 2) % 4) as Direction;

  const bridgeFwd = getBridgeAt(state, nx, ny);
  const ugFwd = getUndergroundAt(state, nx, ny);
  const groundFwd = getBuildingAt(state, nx, ny);

  if (b.defId === 'bridge_ramp') {
    if (getBridgeRampDirection(state, b) === 'down') {
      if (groundFwd && isNonBeltPass(groundFwd)) {
        if (BUILDINGS[groundFwd.defId]?.isBelt && groundFwd.rotation === opp) return null;
        if (isStraightOnlyTarget(groundFwd.defId) && b.rotation !== groundFwd.rotation) return null;
        if (!acceptsFixedCurveInputFrom(groundFwd, b.rotation)) return null;
        if (groundFwd.defId === 'bridge_ramp' && getBridgeRampDirection(state, groundFwd) === 'down') return null;
        if (groundFwd.defId === 'underground_ramp' && getUndergroundRampDirection(state, groundFwd) === 'up') return null;
        return groundFwd;
      }
      return null;
    }
    return bridgeFwd && bridgeFwd.rotation !== opp ? bridgeFwd : null;
  }

  if (b.defId === 'underground_ramp') {
    if (getUndergroundRampDirection(state, b) === 'up') {
      if (groundFwd && isNonBeltPass(groundFwd)) {
        if (BUILDINGS[groundFwd.defId]?.isBelt && groundFwd.rotation === opp) return null;
        if (isStraightOnlyTarget(groundFwd.defId) && b.rotation !== groundFwd.rotation) return null;
        if (!acceptsFixedCurveInputFrom(groundFwd, b.rotation)) return null;
        if (groundFwd.defId === 'bridge_ramp' && getBridgeRampDirection(state, groundFwd) === 'down') return null;
        if (groundFwd.defId === 'underground_ramp' && getUndergroundRampDirection(state, groundFwd) === 'up') return null;
        return groundFwd;
      }
      return null;
    }
    return ugFwd && ugFwd.rotation !== opp ? ugFwd : null;
  }

  if (BUILDINGS[b.defId]?.isBridge) {
    if (bridgeFwd && bridgeFwd.rotation !== opp) return bridgeFwd;
    if (
      groundFwd &&
      groundFwd.defId === 'bridge_ramp' &&
      groundFwd.rotation === b.rotation &&
      getBridgeRampDirection(state, groundFwd) === 'down'
    ) {
      return groundFwd;
    }
    return null;
  }

  if (BUILDINGS[b.defId]?.isUnderground) {
    if (ugFwd && ugFwd.rotation !== opp) return ugFwd;
    if (
      groundFwd &&
      groundFwd.defId === 'underground_ramp' &&
      groundFwd.rotation === b.rotation &&
      getUndergroundRampDirection(state, groundFwd) === 'up'
    ) {
      return groundFwd;
    }
    return null;
  }

  if (groundFwd) {
    const gDef = BUILDINGS[groundFwd.defId];
    if (!gDef) return null;
    if (gDef.isRoad || gDef.isRail || gDef.isPowerLine || gDef.isWaterPipe) return null;
    if (gDef.isBelt && groundFwd.rotation === opp) return null;
    if (isStraightOnlyTarget(groundFwd.defId) && b.rotation !== groundFwd.rotation) {
      return null;
    }
    if (!acceptsFixedCurveInputFrom(groundFwd, b.rotation)) {
      return null;
    }
    if (groundFwd.defId === 'bridge_ramp' && getBridgeRampDirection(state, groundFwd) === 'down') {
      return null;
    }
    if (groundFwd.defId === 'underground_ramp' && getUndergroundRampDirection(state, groundFwd) === 'up') {
      return null;
    }
    return groundFwd;
  }
  return null;
}

export function getBeltForwardTarget(state: GameState, b: BuildingInstance): BuildingInstance | null {
  const cache = getLayoutCache(state);
  if (cache.beltForwardTarget.has(b.id)) {
    return cache.beltForwardTarget.get(b.id) ?? null;
  }
  const target = computeBeltForwardTarget(state, b);
  cache.beltForwardTarget.set(b.id, target);
  return target;
}

export function getBeltOutputTargets(
  state: GameState,
  b: BuildingInstance,
  itemId: ItemId
): BuildingInstance[] {
  if (b.defId !== 'splitter' && b.defId !== 'filter_belt') {
    const target = getBeltForwardTarget(state, b);
    return target ? [target] : [];
  }

  const cfg = b.splitterConfig || {
    mode: b.defId === 'filter_belt' ? 'filter' : 'equal',
    filterDirection: 'left' as const,
    toggleIndex: 0,
  };
  const fwd = b.rotation;
  const left = ((b.rotation + 3) % 4) as Direction;
  const right = ((b.rotation + 1) % 4) as Direction;
  const outputs = {
    fwd: getBuildingAt(state, b.x + DIR_DX[fwd], b.y + DIR_DY[fwd]),
    left: getBuildingAt(state, b.x + DIR_DX[left], b.y + DIR_DY[left]),
    right: getBuildingAt(state, b.x + DIR_DX[right], b.y + DIR_DY[right]),
  };
  const targets = {
    fwd: isValidSplitterOutput(outputs.fwd, fwd) ? outputs.fwd : null,
    left: isValidSplitterOutput(outputs.left, left) ? outputs.left : null,
    right: isValidSplitterOutput(outputs.right, right) ? outputs.right : null,
  };

  if (cfg.mode === 'filter') {
    if (cfg.filterItem && itemId === cfg.filterItem) {
      const preferred =
        cfg.filterDirection === 'left'
          ? targets.left
          : cfg.filterDirection === 'right'
            ? targets.right
            : targets.fwd;
      return preferred ? [preferred] : [];
    }

    const alternatives =
      cfg.filterDirection === 'left'
        ? [targets.fwd, targets.right]
        : cfg.filterDirection === 'right'
          ? [targets.fwd, targets.left]
          : [targets.left, targets.right];
    return alternatives.filter((target): target is BuildingInstance => target !== null);
  }

  if (cfg.mode === 'batch') {
    const dirOrder: SplitterDirection[] = ['left', 'straight', 'right'];
    const targetMap: Record<SplitterDirection, BuildingInstance | null> = {
      left: targets.left,
      straight: targets.fwd,
      right: targets.right,
    };
    const counts = cfg.batchCounts || { left: 10, straight: 10, right: 10 };
    const activeDir = cfg.batchDirection && dirOrder.includes(cfg.batchDirection) ? cfg.batchDirection : 'left';
    const startIdx = dirOrder.indexOf(activeDir);
    const ordered: BuildingInstance[] = [];
    for (let offset = 0; offset < dirOrder.length; offset++) {
      const dir = dirOrder[(startIdx + offset) % dirOrder.length];
      const tgt = targetMap[dir];
      if (tgt && (counts[dir] ?? 0) > 0) {
        ordered.push(tgt);
      }
    }
    return ordered;
  }

  const order =
    cfg.mode === 'left_priority'
      ? [targets.left, targets.fwd, targets.right]
      : cfg.mode === 'right_priority'
        ? [targets.right, targets.fwd, targets.left]
        : [targets.left, targets.fwd, targets.right];
  return order.filter((target): target is BuildingInstance => target !== null);
}

export function getSplitterConnectedDirections(
  state: GameState,
  b: BuildingInstance
): Record<SplitterDirection, boolean> {
  const fwd = b.rotation;
  const left = ((b.rotation + 3) % 4) as Direction;
  const right = ((b.rotation + 1) % 4) as Direction;
  const rawFwd = getBuildingAt(state, b.x + DIR_DX[fwd], b.y + DIR_DY[fwd]);
  const rawLeft = getBuildingAt(state, b.x + DIR_DX[left], b.y + DIR_DY[left]);
  const rawRight = getBuildingAt(state, b.x + DIR_DX[right], b.y + DIR_DY[right]);
  return {
    left: isValidSplitterOutput(rawLeft, left),
    straight: isValidSplitterOutput(rawFwd, fwd),
    right: isValidSplitterOutput(rawRight, right),
  };
}

function getStorageTotal(inv: Partial<Record<ItemId, number>>): number {
  let sum = 0;
  for (const k in inv) {
    sum += inv[k as ItemId] || 0;
  }
  return sum;
}

export function canAcceptItem(
  b: BuildingInstance,
  itemId: ItemId,
  minBeltGap = MIN_ITEM_GAP
): boolean {
  const def = BUILDINGS[b.defId];
  if (!def || b.constructionProgress < 1) return false;

  if (def.isBelt) {
    if (b.beltItems.length >= MAX_ITEMS_PER_BELT) return false;
    for (const it of b.beltItems) {
      if (it.progress < minBeltGap) return false;
    }
    return true;
  }

  if (def.category === 'commercial') {
    if (!def.commercialGoods?.includes(itemId)) return false;
    const allowedRetailers = STORE_RETAILER_ALLOWLIST[itemId];
    if (allowedRetailers && !allowedRetailers.includes(b.defId)) return false;
    const cap = b.storageLimit || def.storageCapacity;
    return getStorageTotal(b.storageInventory) < cap;
  }

  if (def.category === 'storage' || b.defId === 'train_station') {
    if (def.category === 'storage' && b.storageFilter && b.storageFilter.length > 0) {
      if (!b.storageFilter.includes(itemId)) return false;
    }
    const cap = b.storageLimit || def.storageCapacity;
    return getStorageTotal(b.storageInventory) < cap;
  }

  if (def.powerFuelItem && itemId === def.powerFuelItem) {
    return (b.inputInventory[itemId] || 0) < 30;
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

let nextBeltItemUid = 1;

export function insertItemIntoBuilding(
  b: BuildingInstance,
  itemId: ItemId,
  tick: number,
  minBeltGap = MIN_ITEM_GAP
): boolean {
  const def = BUILDINGS[b.defId];
  if (!def || !canAcceptItem(b, itemId, minBeltGap)) return false;

  if (def.isBelt) {
    b.beltItems.push({
      id: `ci_${tick}_${nextBeltItemUid++}`,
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
    if (!acceptsFixedCurveInputFrom(target, outDir)) return false;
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

  if (cfg.mode === 'filter') {
    if (cfg.filterItem && itemId === cfg.filterItem) {
      const preferred =
        cfg.filterDirection === 'left'
          ? tLeft
          : cfg.filterDirection === 'right'
          ? tRight
          : tFwd;
      if (preferred && canAcceptItem(preferred, itemId, getBeltMinGap(state, preferred))) {
        insertItemIntoBuilding(preferred, itemId, currentTick, getBeltMinGap(state, preferred));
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
      const gap = getBeltMinGap(state, others[idx]);
      if (canAcceptItem(others[idx], itemId, gap)) {
        insertItemIntoBuilding(others[idx], itemId, currentTick, gap);
        cfg.toggleIndex = (idx + 1) % others.length;
        return true;
      }
    }
    return false;
  }

  if (cfg.mode === 'batch') {
    if (!cfg.batchCounts) {
      cfg.batchCounts = { left: 10, straight: 10, right: 10 };
    }
    const dirOrder: SplitterDirection[] = ['left', 'straight', 'right'];
    const targetMap: Record<SplitterDirection, BuildingInstance | null> = {
      left: tLeft,
      straight: tFwd,
      right: tRight,
    };
    const counts = cfg.batchCounts;
    const eligibleDirs = dirOrder.filter(
      (dir) => targetMap[dir] !== null && Math.max(0, Math.floor(counts[dir] || 0)) > 0
    );
    if (eligibleDirs.length === 0) return false;

    let curDir: SplitterDirection =
      cfg.batchDirection && eligibleDirs.includes(cfg.batchDirection)
        ? cfg.batchDirection
        : eligibleDirs[0];
    let sent = cfg.batchDirection === curDir ? Math.max(0, Math.floor(cfg.batchSent || 0)) : 0;

    if (sent >= Math.max(1, Math.floor(counts[curDir] || 0))) {
      const nextIdx = (eligibleDirs.indexOf(curDir) + 1) % eligibleDirs.length;
      curDir = eligibleDirs[nextIdx];
      sent = 0;
    }

    const startIdx = eligibleDirs.indexOf(curDir);
    for (let offset = 0; offset < eligibleDirs.length; offset++) {
      const idx = (startIdx + offset) % eligibleDirs.length;
      const dir = eligibleDirs[idx];
      const target = targetMap[dir]!;
      const gap = getBeltMinGap(state, target);
      if (canAcceptItem(target, itemId, gap)) {
        insertItemIntoBuilding(target, itemId, currentTick, gap);
        const quota = Math.max(1, Math.floor(counts[dir] || 0));
        const nextSent = dir === curDir ? sent + 1 : 1;
        if (nextSent >= quota) {
          cfg.batchDirection = eligibleDirs[(idx + 1) % eligibleDirs.length];
          cfg.batchSent = 0;
        } else {
          cfg.batchDirection = dir;
          cfg.batchSent = nextSent;
        }
        return true;
      }
    }
    return false;
  }

  if (cfg.mode === 'left_priority') {
    for (const t of [tLeft, tFwd, tRight]) {
      if (t) {
        const gap = getBeltMinGap(state, t);
        if (canAcceptItem(t, itemId, gap)) {
          insertItemIntoBuilding(t, itemId, currentTick, gap);
          return true;
        }
      }
    }
    return false;
  }

  if (cfg.mode === 'right_priority') {
    for (const t of [tRight, tFwd, tLeft]) {
      if (t) {
        const gap = getBeltMinGap(state, t);
        if (canAcceptItem(t, itemId, gap)) {
          insertItemIntoBuilding(t, itemId, currentTick, gap);
          return true;
        }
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
    const gap = getBeltMinGap(state, target);
    if (canAcceptItem(target, itemId, gap)) {
      insertItemIntoBuilding(target, itemId, currentTick, gap);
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

function hasAnyInventoryItem(inv: Partial<Record<ItemId, number>>): boolean {
  for (const _ in inv) return true;
  return false;
}

export function stepBuildingTransfers(
  state: GameState,
  currentTick: number
): { movedCount: number } {
  const cache = getLayoutCache(state);
  let movedCount = 0;

  const nonInfra = cache.completedNonInfra;
  const hubs = cache.hubs;

  for (const b of nonInfra) {
    const def = BUILDINGS[b.defId];
    if (!def) continue;

    const inv =
      def.category === 'storage' || b.defId === 'train_station'
        ? b.storageInventory
        : b.outputInventory;

    if (!hasAnyInventoryItem(inv)) continue;
    const itemKeys = Object.keys(inv) as ItemId[];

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
        if (b.defId === 'train_station' && adj.defId !== 'loader') continue;

        if (adjDef.isBelt) {
          if (adjDef.isBridge || adjDef.isUnderground) continue;
          if (adj.defId === 'bridge_ramp' && getBridgeRampDirection(state, adj) === 'down') continue;
          if (adj.defId === 'underground_ramp' && getUndergroundRampDirection(state, adj) === 'up') continue;

          const outX = adj.x + DIR_DX[adj.rotation];
          const outY = adj.y + DIR_DY[adj.rotation];
          const pointsBackIntoBuilding =
            outX >= b.x && outX < b.x + w && outY >= b.y && outY < b.y + h;
          if (pointsBackIntoBuilding) continue;

          // Strict input-edge validation: buildings may ONLY insert at the belt's true input edge
          // (geometric rear for straight belts, incoming curve-entry side for 90-degree curves).
          const topo = getBeltTopology(state, adj);
          if (topo.hasInputBeltFeed) continue;

          const inX = adj.x + DIR_DX[topo.inputFromDir];
          const inY = adj.y + DIR_DY[topo.inputFromDir];
          const feedsFromTrueInput =
            inX >= b.x && inX < b.x + w && inY >= b.y && inY < b.y + h;
          if (!feedsFromTrueInput) continue;

          visitedOutputIds.add(adj.id);
          validOutputs.push(adj);
        } else if (
          adjDef.category === 'commercial' ||
          adjDef.category === 'storage' ||
          adj.recipeId ||
          Boolean(adjDef.powerFuelItem)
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
          const gap = getBeltMinGap(state, target);
          if (canAcceptItem(target, itemKey, gap)) {
            inv[itemKey] = qty - 1;
            qty--;
            if (inv[itemKey]! <= 0) delete inv[itemKey];
            insertItemIntoBuilding(target, itemKey, currentTick, gap);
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
    const maxDistSq = maxDist * maxDist;

    for (const other of nonInfra) {
      if (other.id === b.id) continue;
      const oDef = BUILDINGS[other.defId];
      if (!oDef) continue;

      const dx = other.x - b.x;
      const dy = other.y - b.y;
      const distSq = dx * dx + dy * dy;
      if (distSq > maxDistSq) continue;

      if (distSq <= 6.76 && oDef.category !== 'storage' && oDef.category !== 'commercial') {
        for (const rawKey in other.outputInventory) {
          const key = rawKey as ItemId;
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
      } else if (distSq <= 7.84 && other.recipeId) {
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
  const cache = getLayoutCache(state);
  let movedCount = 0;
  let blockedCount = 0;
  const activeBelts = cache.belts.length;
  const transitSamples: number[] = [];

  const activeItemBelts: BuildingInstance[] = [];
  const mergers = cache.mergers;

  for (const b of cache.belts) {
    const def = BUILDINGS[b.defId];
    if (!def) continue;

    const len = b.beltItems.length;
    if (len === 0) {
      b.status = 'idle';
      continue;
    }

    activeItemBelts.push(b);
    const topo = getBeltTopology(state, b);
    const speed =
      (def.beltSpeed || 1.4) * (topo.isCurve ? CURVE_ARC_SPEED_FACTOR : 1) * dtSec;
    const itemGap = topo.isCurve ? CURVE_MIN_ITEM_GAP : MIN_ITEM_GAP;
    if (len > 1) {
      let sorted = true;
      for (let i = 1; i < len; i++) {
        if (b.beltItems[i].progress > b.beltItems[i - 1].progress) {
          sorted = false;
          break;
        }
      }
      if (!sorted) {
        b.beltItems.sort((a, c) => c.progress - a.progress);
      }
    }

    for (let i = 0; i < len; i++) {
      const item = b.beltItems[i];
      const maxProgress = i === 0 ? 1.0 : Math.max(0, b.beltItems[i - 1].progress - itemGap);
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
        const gap = getBeltMinGap(state, fwdTarget);
        if (fwdTarget.defId !== 'merger' && canAcceptItem(fwdTarget, item.itemId, gap)) {
          insertItemIntoBuilding(fwdTarget, item.itemId, currentTick, gap);
          transferred = true;
        }
      } else {
        const t = getTile(state, b.x, b.y);
        if (t?.buildingId === b.id) {
          const exitBelt = findLegacyUndergroundExit(state, b);
          if (exitBelt) {
            const gap = getBeltMinGap(state, exitBelt);
            if (canAcceptItem(exitBelt, item.itemId, gap)) {
              insertItemIntoBuilding(exitBelt, item.itemId, currentTick, gap);
              transferred = true;
            }
          }
        }
      }
    } else {
      const fwdTarget = getBeltForwardTarget(state, b);
      if (fwdTarget) {
        const gap = getBeltMinGap(state, fwdTarget);
        if (fwdTarget.defId !== 'merger' && canAcceptItem(fwdTarget, item.itemId, gap)) {
          insertItemIntoBuilding(fwdTarget, item.itemId, currentTick, gap);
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
