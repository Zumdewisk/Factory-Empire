import { BUILDINGS } from '../data/buildings';
import { PREFERRED_STORE_RETAILERS, STORE_RETAILER_ALLOWLIST } from '../data/items';
import { RECIPE_MAP } from '../data/recipes';
import {
  BuildingInstance,
  CourierEntity,
  GameState,
  ItemId,
} from '../types/game';
import {
  canAcceptItem,
  getBeltOutputTargets,
  getBeltTopology,
  insertItemIntoBuilding,
} from './logistics';
import { getRotatedFootprint, getTile } from './placement';
import { getLayoutCache } from './stateCache';
import { getCourierJobCapacity } from './workforce';

/**
 * Simple early-game, raw, agricultural, and basic staple items that city residents
 * can carry by hand between buildings (slowly, up to 2 units per round-trip).
 * Heavy industrial goods, liquids, machinery, and high-tech electronics require
 * conveyor belts or trains.
 */
export const SIMPLE_COURIER_ITEMS = new Set<ItemId>([
  'logs',
  'stone',
  'iron_ore',
  'coal',
  'copper_ore',
  'sand',
  'clay',
  'wheat',
  'vegetables',
  'fruit',
  'cotton',
  'milk',
  'planks',
  'cut_stone',
  'flour',
  'bread',
  'meat',
  'cheese',
  'bricks',
  'fabric',
  'tools',
]);

const COAT_PALETTE = ['#4B6278', '#785B42', '#4D6B55', '#7C4E48', '#5B626B', '#6E6346'];
const HAT_PALETTE = ['#C49A57', '#38424D', '#8C6E48', '#4F5963'];
const DIR_DX = [0, 1, 0, -1];
const DIR_DY = [-1, 0, 1, 0];

export const BASE_WALK_SPEED = 1.35; // tiles/sec on open terrain
export const ROAD_WALK_SPEED = BASE_WALK_SPEED * 1.5; // +50% speed on roads (2.025 tiles/sec)
const MAX_COURIER_DISTANCE = 26;

interface PathNode {
  idx: number;
  f: number;
}

class FastMinHeap {
  private data: PathNode[] = [];

  get size(): number {
    return this.data.length;
  }

  push(item: PathNode): void {
    this.data.push(item);
    let i = this.data.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.data[p].f <= this.data[i].f) break;
      const tmp = this.data[p];
      this.data[p] = this.data[i];
      this.data[i] = tmp;
      i = p;
    }
  }

  pop(): PathNode | undefined {
    if (this.data.length === 0) return undefined;
    const top = this.data[0];
    const bottom = this.data.pop()!;
    if (this.data.length > 0) {
      this.data[0] = bottom;
      let i = 0;
      const len = this.data.length;
      while (true) {
        const left = (i << 1) + 1;
        const right = left + 1;
        let smallest = i;
        if (left < len && this.data[left].f < this.data[smallest].f) smallest = left;
        if (right < len && this.data[right].f < this.data[smallest].f) smallest = right;
        if (smallest === i) break;
        const tmp = this.data[i];
        this.data[i] = this.data[smallest];
        this.data[smallest] = tmp;
        i = smallest;
      }
    }
    return top;
  }
}

let astarCapacity = 0;
let astarGScore = new Float32Array(0);
let astarCameFrom = new Int32Array(0);
let astarClosed = new Uint8Array(0);

/**
 * Calculates the mathematically fastest route from start to goal.
 * Because roads provide a +50% movement speed bonus, each road tile requires 33.3% less
 * travel time. A* evaluates routes using actual travel time (distance / speed), ensuring
 * couriers automatically take roads whenever doing so saves time.
 */
export function findFastestCourierRoute(
  state: GameState,
  startX: number,
  startY: number,
  goalX: number,
  goalY: number,
  startBuildingId?: string,
  goalBuildingId?: string
): Array<{ x: number; y: number }> {
  const w = state.width;
  const h = state.height;
  if (w <= 0 || h <= 0) return [];

  const sX = Math.max(0, Math.min(w - 1, Math.round(startX)));
  const sY = Math.max(0, Math.min(h - 1, Math.round(startY)));
  const gX = Math.max(0, Math.min(w - 1, Math.round(goalX)));
  const gY = Math.max(0, Math.min(h - 1, Math.round(goalY)));

  if (sX === gX && sY === gY) {
    return [
      { x: startX, y: startY },
      { x: goalX, y: goalY },
    ];
  }

  const totalCells = w * h;
  if (astarCapacity < totalCells) {
    astarCapacity = totalCells;
    astarGScore = new Float32Array(totalCells);
    astarCameFrom = new Int32Array(totalCells);
    astarClosed = new Uint8Array(totalCells);
  }
  const gScore = astarGScore;
  const cameFrom = astarCameFrom;
  const closed = astarClosed;
  gScore.fill(Infinity, 0, totalCells);
  cameFrom.fill(-1, 0, totalCells);
  closed.fill(0, 0, totalCells);

  const startIdx = sY * w + sX;
  const goalIdx = gY * w + gX;

  // Admissible heuristic: Euclidean distance divided by max speed (ROAD_WALK_SPEED)
  const heuristic = (x: number, y: number): number => {
    return Math.hypot(gX - x, gY - y) / ROAD_WALK_SPEED;
  };

  const isPassable = (gx: number, gy: number): boolean => {
    if (gx < 0 || gx >= w || gy < 0 || gy >= h) return false;
    const tile = getTile(state, gx, gy);
    if (!tile) return false;

    if (tile.biome === 'water') {
      const platform = tile.platformId ? state.buildings[tile.platformId] : null;
      if (platform && BUILDINGS[platform.defId]?.isPlatform) return true;
      if (tile.buildingId) {
        const building = state.buildings[tile.buildingId];
        const def = building ? BUILDINGS[building.defId] : null;
        if (def?.isPlatform || def?.isRoad) return true;
      }
      return false;
    }

    if (tile.buildingId) {
      if (tile.buildingId === startBuildingId || tile.buildingId === goalBuildingId) {
        return true;
      }
      if ((gx === sX && gy === sY) || (gx === gX && gy === gY)) {
        return true;
      }
      const b = state.buildings[tile.buildingId];
      if (!b) return true;
      const def = BUILDINGS[b.defId];
      if (!def) return true;
      if (def.isRoad || def.isPlatform || def.isBelt || def.isPowerLine || def.isWaterPipe) {
        return true;
      }
      return false;
    }
    return true;
  };

  const getTileSpeed = (gx: number, gy: number): number => {
    const tile = getTile(state, gx, gy);
    if (tile?.buildingId) {
      const b = state.buildings[tile.buildingId];
      if (b && BUILDINGS[b.defId]?.isRoad) {
        return ROAD_WALK_SPEED; // +50% speed on roads
      }
    }
    return BASE_WALK_SPEED;
  };

  const heap = new FastMinHeap();
  gScore[startIdx] = 0;
  heap.push({ idx: startIdx, f: heuristic(sX, sY) });

  let bestNodeIdx = startIdx;
  let bestHeuristic = heuristic(sX, sY);
  let foundGoal = false;
  let iterations = 0;
  const MAX_ITERATIONS = 1800;

  const NEIGHBORS = [
    { dx: 1, dy: 0, dist: 1.0, isDiag: false },
    { dx: -1, dy: 0, dist: 1.0, isDiag: false },
    { dx: 0, dy: 1, dist: 1.0, isDiag: false },
    { dx: 0, dy: -1, dist: 1.0, isDiag: false },
    { dx: 1, dy: 1, dist: 1.41421356, isDiag: true },
    { dx: -1, dy: 1, dist: 1.41421356, isDiag: true },
    { dx: 1, dy: -1, dist: 1.41421356, isDiag: true },
    { dx: -1, dy: -1, dist: 1.41421356, isDiag: true },
  ];

  while (heap.size > 0 && iterations++ < MAX_ITERATIONS) {
    const current = heap.pop()!;
    const cIdx = current.idx;
    if (closed[cIdx]) continue;
    closed[cIdx] = 1;

    if (cIdx === goalIdx) {
      bestNodeIdx = goalIdx;
      foundGoal = true;
      break;
    }

    const cX = cIdx % w;
    const cY = Math.floor(cIdx / w);
    const cG = gScore[cIdx];

    const hVal = heuristic(cX, cY);
    if (hVal < bestHeuristic) {
      bestHeuristic = hVal;
      bestNodeIdx = cIdx;
    }

    for (let n = 0; n < 8; n++) {
      const { dx, dy, dist, isDiag } = NEIGHBORS[n];
      const nX = cX + dx;
      const nY = cY + dy;
      if (nX < 0 || nX >= w || nY < 0 || nY >= h) continue;

      const nIdx = nY * w + nX;
      if (closed[nIdx]) continue;

      if (!isPassable(nX, nY)) continue;

      // Prevent diagonal cutting through two impassable orthogonal walls
      if (isDiag) {
        if (!isPassable(cX, nY) || !isPassable(nX, cY)) continue;
      }

      const speed = getTileSpeed(nX, nY);
      const edgeCost = dist / speed;
      const tentativeG = cG + edgeCost;

      if (tentativeG < gScore[nIdx]) {
        gScore[nIdx] = tentativeG;
        cameFrom[nIdx] = cIdx;
        heap.push({ idx: nIdx, f: tentativeG + heuristic(nX, nY) });
      }
    }
  }

  if (!foundGoal) {
    return [];
  }

  // Reconstruct path
  const pathTiles: Array<{ x: number; y: number }> = [];
  let curr = bestNodeIdx;
  while (curr !== -1) {
    pathTiles.push({ x: curr % w, y: Math.floor(curr / w) });
    if (curr === startIdx) break;
    curr = cameFrom[curr];
  }
  pathTiles.reverse();

  if (pathTiles.length === 0) {
    return [];
  }

  // Precise endpoints at building center/door
  pathTiles[0] = { x: startX, y: startY };
  pathTiles[pathTiles.length - 1] = { x: goalX, y: goalY };

  // Colinear waypoint compression to smooth straight pathways
  if (pathTiles.length > 2) {
    const compressed: Array<{ x: number; y: number }> = [pathTiles[0]];
    for (let i = 1; i < pathTiles.length - 1; i++) {
      const prev = compressed[compressed.length - 1];
      const cur = pathTiles[i];
      const next = pathTiles[i + 1];

      const dx1 = cur.x - prev.x;
      const dy1 = cur.y - prev.y;
      const dx2 = next.x - cur.x;
      const dy2 = next.y - cur.y;

      const cross = dx1 * dy2 - dy1 * dx2;
      const dot = dx1 * dx2 + dy1 * dy2;

      // Check if collinear and moving in the same direction
      if (Math.abs(cross) < 1e-4 && dot > 0) {
        const curTile = getTile(state, Math.round(cur.x), Math.round(cur.y));
        const prevTile = getTile(state, Math.round(prev.x), Math.round(prev.y));
        const curRoad = curTile?.buildingId && state.buildings[curTile.buildingId]?.defId === 'road';
        const prevRoad = prevTile?.buildingId && state.buildings[prevTile.buildingId]?.defId === 'road';
        if (curRoad === prevRoad) {
          continue;
        }
      }
      compressed.push(cur);
    }
    compressed.push(pathTiles[pathTiles.length - 1]);
    return compressed;
  }

  return pathTiles;
}

function getBuildingCenter(b: BuildingInstance): { cx: number; cy: number } {
  const def = BUILDINGS[b.defId];
  if (!def) return { cx: b.x, cy: b.y };
  const { w, h } = getRotatedFootprint(def, b.rotation);
  return {
    cx: b.x + (w - 1) * 0.5,
    cy: b.y + (h - 1) * 0.5,
  };
}

function getSourceInventory(b: BuildingInstance): Partial<Record<ItemId, number>> | null {
  const def = BUILDINGS[b.defId];
  if (!def || b.constructionProgress < 1) return null;
  if (def.isBelt || def.isRoad || def.isRail || def.isPowerLine || def.isWaterPipe || def.isPlatform) return null;
  if (def.category === 'storage') {
    return b.storageInventory;
  }
  if (def.category === 'commercial' || def.category === 'residential' || def.category === 'infrastructure') {
    return null;
  }
  return b.outputInventory;
}

function footprintsAreAdjacent(a: BuildingInstance, b: BuildingInstance): boolean {
  const aDef = BUILDINGS[a.defId];
  const bDef = BUILDINGS[b.defId];
  if (!aDef || !bDef) return false;
  const aFootprint = getRotatedFootprint(aDef, a.rotation);
  const bFootprint = getRotatedFootprint(bDef, b.rotation);
  const horizontalOverlap = a.y < b.y + bFootprint.h && b.y < a.y + aFootprint.h;
  const verticalOverlap = a.x < b.x + bFootprint.w && b.x < a.x + aFootprint.w;
  return (
    (horizontalOverlap &&
      (a.x + aFootprint.w === b.x || b.x + bFootprint.w === a.x)) ||
    (verticalOverlap &&
      (a.y + aFootprint.h === b.y || b.y + bFootprint.h === a.y))
  );
}

function isBeltPathToBuilding(
  state: GameState,
  start: BuildingInstance,
  destination: BuildingInstance,
  itemId: ItemId
): boolean {
  const pending = [start];
  const visited = new Set<string>();

  while (pending.length > 0) {
    const belt = pending.pop()!;
    if (visited.has(belt.id)) continue;
    visited.add(belt.id);

    for (const target of getBeltOutputTargets(state, belt, itemId)) {
      if (target.id === destination.id) return true;
      if (BUILDINGS[target.defId]?.isBelt && !visited.has(target.id)) {
        pending.push(target);
      }
    }
  }
  return false;
}

function isSourceConnectedToBelt(
  state: GameState,
  source: BuildingInstance,
  belt: BuildingInstance
): boolean {
  const sourceDef = BUILDINGS[source.defId];
  const beltDef = BUILDINGS[belt.defId];
  if (!sourceDef || !beltDef || beltDef.isBridge || beltDef.isUnderground) return false;

  const topology = getBeltTopology(state, belt);
  if (topology.hasInputBeltFeed) return false;

  const inputX = belt.x + DIR_DX[topology.inputFromDir];
  const inputY = belt.y + DIR_DY[topology.inputFromDir];
  const { w, h } = getRotatedFootprint(sourceDef, source.rotation);
  return (
    inputX >= source.x &&
    inputX < source.x + w &&
    inputY >= source.y &&
    inputY < source.y + h
  );
}

function hasAutomatedRoute(
  state: GameState,
  source: BuildingInstance,
  destination: BuildingInstance,
  itemId: ItemId
): boolean {
  if (footprintsAreAdjacent(source, destination) && canAcceptItem(destination, itemId)) {
    return true;
  }

  const sourceDef = BUILDINGS[source.defId];
  const destinationDef = BUILDINGS[destination.defId];
  const dx = source.x - destination.x;
  const dy = source.y - destination.y;
  const distSq = dx * dx + dy * dy;
  if (sourceDef?.category === 'storage' && canAcceptItem(destination, itemId)) {
    if (destinationDef?.category === 'commercial' && distSq <= 9) return true;
    if (
      destination.recipeId &&
      distSq <= 7.84 &&
      RECIPE_MAP[destination.recipeId]?.inputs.some((input) => input.itemId === itemId)
    ) {
      return true;
    }
  }

  return getLayoutCache(state).belts.some(
    (belt) =>
      isSourceConnectedToBelt(state, source, belt) &&
      isBeltPathToBuilding(state, belt, destination, itemId)
  );
}

function countBeltItemsInTransit(
  state: GameState,
  destination: BuildingInstance,
  itemId: ItemId
): number {
  let count = 0;
  for (const belt of getLayoutCache(state).belts) {
    let itemCount = 0;
    for (let i = 0; i < belt.beltItems.length; i++) {
      if (belt.beltItems[i].itemId === itemId) itemCount++;
    }
    if (itemCount > 0 && isBeltPathToBuilding(state, belt, destination, itemId)) {
      count += itemCount;
    }
  }
  return count;
}

interface TransportTask {
  from: BuildingInstance;
  to: BuildingInstance;
  itemId: ItemId;
  qty: number;
  score: number;
}

function findBestCourierTask(
  state: GameState,
  couriers: CourierEntity[],
  originX: number,
  originY: number,
  unreachableSources: ReadonlySet<string> = new Set(),
  unreachablePairs: ReadonlySet<string> = new Set()
): TransportTask | null {
  const buildings = getLayoutCache(state).completedNonInfra;
  const reservedPickup: Record<string, number> = {};
  const reservedDelivery: Record<string, number> = {};
  const reservedDeliveryTotal: Record<string, number> = {};
  const beltTransitCache = new Map<string, number>();
  const automatedRouteCache = new Map<string, boolean>();

  for (const c of couriers) {
    if (!c.itemId) continue;
    const qty = Math.max(1, c.qty || 1);
    if (c.phase === 'to_pickup') {
      const pk = `${c.fromBuildingId}__${c.itemId}`;
      reservedPickup[pk] = (reservedPickup[pk] || 0) + qty;
    }
    const dk = `${c.toBuildingId}__${c.itemId}`;
    reservedDelivery[dk] = (reservedDelivery[dk] || 0) + qty;
    reservedDeliveryTotal[c.toBuildingId] =
      (reservedDeliveryTotal[c.toBuildingId] || 0) + qty;
  }

  const getBeltTransit = (destination: BuildingInstance, itemId: ItemId): number => {
    const key = `${destination.id}__${itemId}`;
    if (!beltTransitCache.has(key)) {
      beltTransitCache.set(key, countBeltItemsInTransit(state, destination, itemId));
    }
    return beltTransitCache.get(key) || 0;
  };
  const hasAutomatedSupply = (
    source: BuildingInstance,
    destination: BuildingInstance,
    itemId: ItemId
  ): boolean => {
    const key = `${source.id}__${destination.id}__${itemId}`;
    if (!automatedRouteCache.has(key)) {
      automatedRouteCache.set(key, hasAutomatedRoute(state, source, destination, itemId));
    }
    return automatedRouteCache.get(key) || false;
  };
  const getStorageSpace = (b: BuildingInstance): number => {
    const def = BUILDINGS[b.defId];
    if (!def) return 0;
    const capacity = b.storageLimit || def.storageCapacity;
    let stored = 0;
    for (const k in b.storageInventory) {
      stored += b.storageInventory[k as ItemId] || 0;
    }
    return Math.max(0, capacity - stored - (reservedDeliveryTotal[b.id] || 0));
  };

  // Collect potential destinations needing simple items
  interface NeedEntry {
    b: BuildingInstance;
    itemId: ItemId;
    qty: number;
    priority: number; // higher = more urgent
  }
  const needs: NeedEntry[] = [];

  for (const b of buildings) {
    if (b.constructionProgress < 1) continue;
    const def = BUILDINGS[b.defId];
    if (!def || def.isBelt || def.isRoad || def.isRail || def.isPowerLine || def.isWaterPipe || def.isPlatform) continue;

    if (def.powerFuelItem) {
      if (SIMPLE_COURIER_ITEMS.has(def.powerFuelItem)) {
        const have =
          (b.inputInventory[def.powerFuelItem] || 0) +
          (reservedDelivery[`${b.id}__${def.powerFuelItem}`] || 0);
        const capacity = 30 - have;
        const qty = Math.min(2, 10 - have, capacity);
        if (qty > 0 && canAcceptItem(b, def.powerFuelItem)) {
          needs.push({ b, itemId: def.powerFuelItem, qty, priority: 100 - have * 4 });
        }
      }
      continue;
    }

    if (b.recipeId) {
      const rec = RECIPE_MAP[b.recipeId];
      if (rec) {
        for (const inp of rec.inputs) {
          if (!SIMPLE_COURIER_ITEMS.has(inp.itemId)) continue;
          const have =
            (b.inputInventory[inp.itemId] || 0) +
            (reservedDelivery[`${b.id}__${inp.itemId}`] || 0);
          const storagePerItemCap = Math.max(
            inp.qty * 6,
            Math.max(12, Math.round((b.storageLimit || def.storageCapacity) * 0.5))
          );
          const cap = Math.max(inp.qty * 3, 4);
          const qty = Math.min(2, cap - have, storagePerItemCap - have);
          if (qty > 0 && canAcceptItem(b, inp.itemId)) {
            const urgency = have < inp.qty ? 95 : 70 - have * 5;
            needs.push({ b, itemId: inp.itemId, qty, priority: urgency });
          }
        }
      }
      continue;
    }

    if (def.category === 'commercial' && def.commercialGoods) {
      for (const itemId of def.commercialGoods) {
        if (!SIMPLE_COURIER_ITEMS.has(itemId)) continue;
        const have =
          (b.storageInventory[itemId] || 0) + (reservedDelivery[`${b.id}__${itemId}`] || 0);
        const qty = Math.min(2, 10 - have, getStorageSpace(b));
        if (qty > 0 && canAcceptItem(b, itemId)) {
          const retailerPriority = STORE_RETAILER_ALLOWLIST[itemId]?.includes(b.defId);
          const preferredRetailer = PREFERRED_STORE_RETAILERS[itemId] === b.defId;
          const priority = preferredRetailer
            ? 150 - have * 2
            : retailerPriority
              ? 140 - have * 2
              : 75 - have * 4;
          needs.push({ b, itemId, qty, priority });
        }
      }
      continue;
    }

    if (def.category === 'storage') {
      // Warehouses/silos accept surplus simple items from factories so extractors don't stall
      for (const itemId of SIMPLE_COURIER_ITEMS) {
        const qty = Math.min(2, getStorageSpace(b));
        if (qty > 0 && canAcceptItem(b, itemId)) {
          needs.push({ b, itemId, qty, priority: 20 });
        }
      }
    }
  }

  if (needs.length === 0) return null;

  let best: TransportTask | null = null;

  const maxCourierDistSq = MAX_COURIER_DISTANCE * MAX_COURIER_DISTANCE;

  // Gather candidate sources with available simple items
  for (const src of buildings) {
    if (unreachableSources.has(src.id)) continue;
    const srcInv = getSourceInventory(src);
    if (!srcInv) continue;
    const srcDef = BUILDINGS[src.defId];
    if (!srcDef) continue;
    const srcCenter = getBuildingCenter(src);
    const wdx = srcCenter.cx - originX;
    const wdy = srcCenter.cy - originY;
    const walkSq = wdx * wdx + wdy * wdy;
    if (walkSq > maxCourierDistSq) continue;
    const walkToSrc = Math.sqrt(walkSq);

    for (const rawKey in srcInv) {
      const key = rawKey as ItemId;
      if (!SIMPLE_COURIER_ITEMS.has(key)) continue;
      const avail = (srcInv[key] || 0) - (reservedPickup[`${src.id}__${key}`] || 0);
      if (avail <= 0) continue;

      for (const n of needs) {
        if (n.itemId !== key || n.b.id === src.id) continue;
        if (unreachablePairs.has(`${src.id}__${n.b.id}`)) continue;
        const beltInTransit = getBeltTransit(n.b, key);
        const remainingNeed = n.qty - beltInTransit;
        if (remainingNeed <= 0 || hasAutomatedSupply(src, n.b, key)) continue;
        // Avoid warehouse-to-warehouse ping-pong loops
        if (srcDef.category === 'storage' && BUILDINGS[n.b.defId]?.category === 'storage') continue;
        // Only haul to warehouse if producer has at least 2 items waiting (let adjacent factories grab first)
        if (BUILDINGS[n.b.defId]?.category === 'storage' && avail < 2) continue;

        const dstCenter = getBuildingCenter(n.b);
        const cdx = dstCenter.cx - srcCenter.cx;
        const cdy = dstCenter.cy - srcCenter.cy;
        const carrySq = cdx * cdx + cdy * cdy;
        if (carrySq > maxCourierDistSq) continue;
        const carryDist = Math.sqrt(carrySq);

        const qty = Math.min(2, remainingNeed, avail);
        const score =
          n.priority - carryDist * 1.8 - walkToSrc * 0.6 + Math.min(avail, 6) + (qty - 1) * 2;
        if (!best || score > best.score) {
          best = { from: src, to: n.b, itemId: key, qty, score };
        }
      }
    }
  }

  return best;
}

function getSpawnHomeCandidates(
  state: GameState,
  targetX: number,
  targetY: number
): { x: number; y: number }[] {
  const candidates: { x: number; y: number; distance: number }[] = [];
  for (const b of getLayoutCache(state).completedNonInfra) {
    const def = BUILDINGS[b.defId];
    if (!def) continue;
    if (def.category === 'residential' || def.category === 'storage') {
      const c = getBuildingCenter(b);
      candidates.push({
        x: c.cx,
        y: c.cy,
        distance: Math.hypot(c.cx - targetX, c.cy - targetY),
      });
    }
  }
  candidates.sort((a, b) => a.distance - b.distance || a.y - b.y || a.x - b.x);
  if (candidates.length > 0) {
    return candidates.map(({ x, y }) => ({ x, y }));
  }
  return [{ x: Math.floor(state.width / 2), y: Math.floor(state.height / 2) }];
}

function pickSpawnHome(state: GameState, targetX: number, targetY: number): { x: number; y: number } {
  return getSpawnHomeCandidates(state, targetX, targetY)[0];
}

function findPickupRouteFromHome(
  state: GameState,
  target: BuildingInstance
): { home: { x: number; y: number }; path: Array<{ x: number; y: number }> } | null {
  const targetCenter = getBuildingCenter(target);
  for (const home of getSpawnHomeCandidates(state, targetCenter.cx, targetCenter.cy)) {
    const path = findFastestCourierRoute(
      state,
      home.x,
      home.y,
      targetCenter.cx,
      targetCenter.cy,
      undefined,
      target.id
    );
    if (path.length >= 2) return { home, path };
  }
  return null;
}

export function stepCouriers(
  state: GameState,
  dtSec: number,
  currentTick: number,
  allowSpawn = true
): { movedCount: number } {
  if (!state.couriers) {
    state.couriers = [];
  }

  const couriers = state.couriers;
  let movedCount = 0;

  // Max active couriers scales with city population, capped to keep simulation light & visual
  const courierCapacity = getCourierJobCapacity(state.population.total);
  const staffedCouriers = Number.isFinite(state.population.courierWorkers)
    ? Math.max(0, Math.floor(state.population.courierWorkers || 0))
    : courierCapacity;
  const maxCouriers = Math.min(courierCapacity, staffedCouriers);

  // 1. Advance existing couriers
  if (dtSec > 0) for (let i = couriers.length - 1; i >= 0; i--) {
    const c = couriers[i];

    if (c.waitTimer > 0) {
      c.waitTimer = Math.max(0, c.waitTimer - dtSec);
      continue;
    }

    // Check tile underfoot for road speed bonus (+50% speed!)
    const tile = getTile(state, Math.round(c.x), Math.round(c.y));
    const onRoad = tile?.buildingId && state.buildings[tile.buildingId]?.defId === 'road';
    const tileSpeed = onRoad ? ROAD_WALK_SPEED : BASE_WALK_SPEED;

    // Advance along multi-segment A* path if present
    if (c.path && c.path.length >= 2 && c.pathIdx !== undefined) {
      const pCur = c.path[c.pathIdx];
      const pNext = c.path[c.pathIdx + 1];
      const curTile = getTile(state, Math.round(pNext.x), Math.round(pNext.y));
      const curBuilding = curTile?.buildingId ? state.buildings[curTile.buildingId] : null;
      const curBuildingDef = curBuilding ? BUILDINGS[curBuilding.defId] : null;
      if (
        curTile?.biome === 'water' &&
        !curTile.platformId &&
        curBuildingDef?.isPlatform !== true &&
        curBuildingDef?.isRoad !== true
      ) {
        c.path = [];
        c.pathIdx = 0;
        couriers.splice(i, 1);
        continue;
      }
      const segDx = pNext.x - pCur.x;
      const segDy = pNext.y - pCur.y;
      const segDist = Math.hypot(segDx, segDy);

      if (segDist < 0.05) {
        c.progress = 1;
      } else {
        c.progress = Math.min(1, c.progress + (tileSpeed * dtSec) / segDist);
        c.x = pCur.x + segDx * c.progress;
        c.y = pCur.y + segDy * c.progress;
        c.walkCycle += dtSec * tileSpeed * 1.8;
      }

      if (c.progress >= 1) {
        if (c.pathIdx < c.path.length - 2) {
          // Move to next segment in the path
          c.pathIdx++;
          const nextStart = c.path[c.pathIdx];
          const nextTarget = c.path[c.pathIdx + 1];
          c.fromX = nextStart.x;
          c.fromY = nextStart.y;
          c.toX = nextTarget.x;
          c.toY = nextTarget.y;
          c.x = nextStart.x;
          c.y = nextStart.y;
          c.progress = 0;
          continue;
        }
        // Reached final waypoint of this trip!
      } else {
        continue;
      }
    } else {
      // Direct waypoint fallback
      const dx = c.toX - c.fromX;
      const dy = c.toY - c.fromY;
      const dist = Math.hypot(dx, dy);

      if (dist < 0.05) {
        c.progress = 1;
      } else {
        c.progress = Math.min(1, c.progress + (tileSpeed * dtSec) / dist);
        c.x = c.fromX + dx * c.progress;
        c.y = c.fromY + dy * c.progress;
        c.walkCycle += dtSec * tileSpeed * 1.8;
      }

      if (c.progress < 1) {
        continue;
      }
    }

    if (c.progress >= 1) {
      if (c.phase === 'to_pickup') {
        const src = state.buildings[c.fromBuildingId];
        const dst = state.buildings[c.toBuildingId];
        const srcInv = src ? getSourceInventory(src) : null;

        if (!src || !dst || !srcInv || !c.itemId || (srcInv[c.itemId] || 0) <= 0 || !canAcceptItem(dst, c.itemId)) {
          // Source or destination changed before pickup; retire cleanly without losing items
          couriers.splice(i, 1);
          continue;
        }

        const pickedQty = Math.min(
          Math.max(1, Math.floor(c.qty || 1)),
          Math.floor(srcInv[c.itemId] || 0)
        );
        if (pickedQty <= 0) {
          couriers.splice(i, 1);
          continue;
        }
        srcInv[c.itemId] = (srcInv[c.itemId] || 0) - pickedQty;
        if (srcInv[c.itemId]! <= 0) delete srcInv[c.itemId];
        c.qty = pickedQty;

        const srcCenter = getBuildingCenter(src);
        const dstCenter = getBuildingCenter(dst);
        // Calculate the fastest route for the carrying phase (prioritizing roads for +50% speed)
        const deliveryPath = findFastestCourierRoute(
          state,
          srcCenter.cx,
          srcCenter.cy,
          dstCenter.cx,
          dstCenter.cy,
          src.id,
          dst.id
        );

        if (deliveryPath.length < 2) {
          srcInv[c.itemId] = (srcInv[c.itemId] || 0) + pickedQty;
          couriers.splice(i, 1);
        } else {
          c.phase = 'carrying';
          c.path = deliveryPath;
          c.pathIdx = 0;
          c.fromX = deliveryPath[0]?.x ?? srcCenter.cx;
          c.fromY = deliveryPath[0]?.y ?? srcCenter.cy;
          c.toX = deliveryPath[1]?.x ?? dstCenter.cx;
          c.toY = deliveryPath[1]?.y ?? dstCenter.cy;
          c.x = srcCenter.cx;
          c.y = srcCenter.cy;
          c.progress = 0;
          c.waitTimer = 0.22;
        }
      } else {
        // Arrived at destination with carried item
        const dst = state.buildings[c.toBuildingId];
        let deliveredQty = 0;
        const cargoQty = Math.max(1, Math.floor(c.qty || 1));
        if (dst && c.itemId) {
          while (
            deliveredQty < cargoQty &&
            canAcceptItem(dst, c.itemId) &&
            insertItemIntoBuilding(dst, c.itemId, currentTick)
          ) {
            deliveredQty++;
          }
        }

        if (deliveredQty < cargoQty && c.itemId) {
          const src = state.buildings[c.fromBuildingId];
          if (src) {
            const srcInv = getSourceInventory(src);
            if (srcInv) {
              srcInv[c.itemId] = (srcInv[c.itemId] || 0) + cargoQty - deliveredQty;
            }
          }
        }
        movedCount += deliveredQty;

        // Courier finishes trip and returns home/retires
        couriers.splice(i, 1);
      }
    }
  }

  // 2. Dispatch new couriers up to population allowance (at most 1 per macro tick to stagger movement naturally)
  if (allowSpawn && couriers.length < maxCouriers) {
    const seedOrigin = pickSpawnHome(state, Math.floor(state.width / 2), Math.floor(state.height / 2));
    const unreachableSources = new Set<string>();
    const unreachablePairs = new Set<string>();

    while (true) {
      const task = findBestCourierTask(
        state,
        couriers,
        seedOrigin.x,
        seedOrigin.y,
        unreachableSources,
        unreachablePairs
      );
      if (!task) break;

      const srcCenter = getBuildingCenter(task.from);
      const pickupRoute = findPickupRouteFromHome(state, task.from);
      if (!pickupRoute) {
        unreachableSources.add(task.from.id);
        continue;
      }
      const { home: startHome, path: pickupPath } = pickupRoute;

      const dstCenter = getBuildingCenter(task.to);
      const deliveryPath = findFastestCourierRoute(
        state,
        srcCenter.cx,
        srcCenter.cy,
        dstCenter.cx,
        dstCenter.cy,
        task.from.id,
        task.to.id
      );
      if (deliveryPath.length < 2) {
        unreachablePairs.add(`${task.from.id}__${task.to.id}`);
        continue;
      }

      const idx = state.nextEntityNum++;
      couriers.push({
        id: `cr_${idx}`,
        x: startHome.x,
        y: startHome.y,
        fromX: pickupPath[0]?.x ?? startHome.x,
        fromY: pickupPath[0]?.y ?? startHome.y,
        toX: pickupPath[1]?.x ?? srcCenter.cx,
        toY: pickupPath[1]?.y ?? srcCenter.cy,
        fromBuildingId: task.from.id,
        toBuildingId: task.to.id,
        itemId: task.itemId,
        qty: task.qty,
        phase: 'to_pickup',
        progress: 0,
        waitTimer: 0.15,
        walkCycle: Math.random() * 10,
        coatColor: COAT_PALETTE[idx % COAT_PALETTE.length],
        hatColor: HAT_PALETTE[idx % HAT_PALETTE.length],
        path: pickupPath,
        pathIdx: 0,
      });
      break;
    }
  }

  return { movedCount };
}
