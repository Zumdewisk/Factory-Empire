import { BUILDINGS } from '../data/buildings';
import { RECIPE_MAP } from '../data/recipes';
import {
  BuildingInstance,
  CourierEntity,
  GameState,
  ItemId,
} from '../types/game';
import { canAcceptItem, insertItemIntoBuilding } from './logistics';
import { getRotatedFootprint, getTile } from './placement';

/**
 * Simple early-game, raw, agricultural, and basic staple items that city residents
 * can carry by hand between buildings (slowly, 1 unit per round-trip).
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

const BASE_WALK_SPEED = 1.35; // tiles/sec on open terrain (still strictly slower than belts at 2.3-3.0 tiles/sec continuous)
const ROAD_WALK_SPEED = 1.75; // bonus on cobblestone roads, still slower than basic conveyor belts
const MAX_COURIER_DISTANCE = 24;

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
  if (def.isBelt || def.isRoad || def.isRail || def.isPowerLine || def.isWaterPipe) return null;
  if (def.category === 'storage' || b.defId === 'train_station') {
    return b.storageInventory;
  }
  if (def.category === 'commercial' || def.category === 'residential' || def.category === 'infrastructure') {
    return null;
  }
  return b.outputInventory;
}

interface TransportTask {
  from: BuildingInstance;
  to: BuildingInstance;
  itemId: ItemId;
  score: number;
}

function findBestCourierTask(
  state: GameState,
  couriers: CourierEntity[],
  originX: number,
  originY: number
): TransportTask | null {
  const buildings = Object.values(state.buildings);
  const reservedPickup: Record<string, number> = {};
  const reservedDelivery: Record<string, number> = {};

  for (const c of couriers) {
    if (!c.itemId) continue;
    if (c.phase === 'to_pickup') {
      const pk = `${c.fromBuildingId}__${c.itemId}`;
      reservedPickup[pk] = (reservedPickup[pk] || 0) + c.qty;
    }
    const dk = `${c.toBuildingId}__${c.itemId}`;
    reservedDelivery[dk] = (reservedDelivery[dk] || 0) + c.qty;
  }

  // Collect potential destinations needing simple items
  interface NeedEntry {
    b: BuildingInstance;
    itemId: ItemId;
    priority: number; // higher = more urgent
  }
  const needs: NeedEntry[] = [];

  for (const b of buildings) {
    if (b.constructionProgress < 1) continue;
    const def = BUILDINGS[b.defId];
    if (!def || def.isBelt || def.isRoad || def.isRail || def.isPowerLine || def.isWaterPipe) continue;

    if (b.defId === 'coal_power_plant') {
      const have = (b.inputInventory.coal || 0) + (reservedDelivery[`${b.id}__coal`] || 0);
      if (have < 10 && canAcceptItem(b, 'coal')) {
        needs.push({ b, itemId: 'coal', priority: 100 - have * 4 });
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
          const cap = Math.max(inp.qty * 3, 4);
          if (have < cap && canAcceptItem(b, inp.itemId)) {
            const urgency = have < inp.qty ? 95 : 70 - have * 5;
            needs.push({ b, itemId: inp.itemId, priority: urgency });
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
        if (have < 10 && canAcceptItem(b, itemId)) {
          needs.push({ b, itemId, priority: 75 - have * 4 });
        }
      }
      continue;
    }

    if (def.category === 'storage') {
      // Warehouses/silos accept surplus simple items from factories so extractors don't stall
      for (const itemId of SIMPLE_COURIER_ITEMS) {
        if (canAcceptItem(b, itemId)) {
          needs.push({ b, itemId, priority: 20 });
        }
      }
    }
  }

  if (needs.length === 0) return null;

  let best: TransportTask | null = null;

  // Gather candidate sources with available simple items
  for (const src of buildings) {
    const srcInv = getSourceInventory(src);
    if (!srcInv) continue;
    const srcDef = BUILDINGS[src.defId];
    if (!srcDef) continue;
    const srcCenter = getBuildingCenter(src);
    const walkToSrc = Math.hypot(srcCenter.cx - originX, srcCenter.cy - originY);
    if (walkToSrc > MAX_COURIER_DISTANCE) continue;

    for (const key of Object.keys(srcInv) as ItemId[]) {
      if (!SIMPLE_COURIER_ITEMS.has(key)) continue;
      const avail = (srcInv[key] || 0) - (reservedPickup[`${src.id}__${key}`] || 0);
      if (avail <= 0) continue;

      for (const n of needs) {
        if (n.itemId !== key || n.b.id === src.id) continue;
        // Avoid warehouse-to-warehouse ping-pong loops
        if (srcDef.category === 'storage' && BUILDINGS[n.b.defId]?.category === 'storage') continue;
        // Only haul to warehouse if producer has at least 2 items waiting (let adjacent factories grab first)
        if (BUILDINGS[n.b.defId]?.category === 'storage' && avail < 2) continue;

        const dstCenter = getBuildingCenter(n.b);
        const carryDist = Math.hypot(dstCenter.cx - srcCenter.cx, dstCenter.cy - srcCenter.cy);
        if (carryDist > MAX_COURIER_DISTANCE) continue;

        const score = n.priority - carryDist * 1.8 - walkToSrc * 0.6 + Math.min(avail, 6);
        if (!best || score > best.score) {
          best = { from: src, to: n.b, itemId: key, score };
        }
      }
    }
  }

  return best;
}

function pickSpawnHome(state: GameState, targetX: number, targetY: number): { x: number; y: number } {
  let bestDist = Infinity;
  let bestPos: { x: number; y: number } | null = null;
  for (const b of Object.values(state.buildings)) {
    if (b.constructionProgress < 1) continue;
    const def = BUILDINGS[b.defId];
    if (!def) continue;
    if (def.category === 'residential' || def.category === 'storage') {
      const c = getBuildingCenter(b);
      const d = Math.hypot(c.cx - targetX, c.cy - targetY);
      if (d < bestDist) {
        bestDist = d;
        bestPos = { x: c.cx, y: c.cy };
      }
    }
  }
  if (bestPos) return bestPos;
  return { x: Math.floor(state.width / 2), y: Math.floor(state.height / 2) };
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
  const popTotal = Math.floor(state.population.total);
  const maxCouriers = Math.min(16, Math.max(1, Math.floor(popTotal / 3)));

  // 1. Advance existing couriers
  if (dtSec > 0) for (let i = couriers.length - 1; i >= 0; i--) {
    const c = couriers[i];

    if (c.waitTimer > 0) {
      c.waitTimer = Math.max(0, c.waitTimer - dtSec);
      continue;
    }

    const dx = c.toX - c.fromX;
    const dy = c.toY - c.fromY;
    const dist = Math.hypot(dx, dy);

    // Check tile underfoot for cobblestone road bonus
    const tile = getTile(state, Math.round(c.x), Math.round(c.y));
    const onRoad = tile?.buildingId && state.buildings[tile.buildingId]?.defId === 'road';
    const tileSpeed = onRoad ? ROAD_WALK_SPEED : BASE_WALK_SPEED;

    if (dist < 0.05) {
      c.progress = 1;
    } else {
      c.progress = Math.min(1, c.progress + (tileSpeed * dtSec) / dist);
      c.x = c.fromX + dx * c.progress;
      c.y = c.fromY + dy * c.progress;
      c.walkCycle += dtSec * tileSpeed;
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

        // Pick up 1 unit
        srcInv[c.itemId] = (srcInv[c.itemId] || 0) - 1;
        if (srcInv[c.itemId]! <= 0) delete srcInv[c.itemId];

        const srcCenter = getBuildingCenter(src);
        const dstCenter = getBuildingCenter(dst);
        c.phase = 'carrying';
        c.fromX = srcCenter.cx;
        c.fromY = srcCenter.cy;
        c.toX = dstCenter.cx;
        c.toY = dstCenter.cy;
        c.x = srcCenter.cx;
        c.y = srcCenter.cy;
        c.progress = 0;
        c.waitTimer = 0.22;
      } else {
        // Arrived at destination with carried item
        const dst = state.buildings[c.toBuildingId];
        let delivered = false;
        if (dst && c.itemId && canAcceptItem(dst, c.itemId)) {
          delivered = insertItemIntoBuilding(dst, c.itemId, currentTick);
        }

        if (!delivered && c.itemId) {
          // Fallback: deposit into any nearby storage building or return to source so item is never lost
          const src = state.buildings[c.fromBuildingId];
          if (src) {
            const srcInv = getSourceInventory(src);
            if (srcInv) {
              srcInv[c.itemId] = (srcInv[c.itemId] || 0) + 1;
            }
          }
        } else if (delivered) {
          movedCount++;
        }

        // Courier finishes trip and returns home/retires
        couriers.splice(i, 1);
      }
    }
  }

  // 2. Dispatch new couriers up to population allowance (at most 1 per macro tick to stagger movement naturally)
  if (allowSpawn && couriers.length < maxCouriers) {
    const seedOrigin = pickSpawnHome(state, Math.floor(state.width / 2), Math.floor(state.height / 2));
    const task = findBestCourierTask(state, couriers, seedOrigin.x, seedOrigin.y);
    if (task) {
      const srcCenter = getBuildingCenter(task.from);
      const startHome = pickSpawnHome(state, srcCenter.cx, srcCenter.cy);
      const idx = state.nextEntityNum++;
      couriers.push({
        id: `cr_${idx}`,
        x: startHome.x,
        y: startHome.y,
        fromX: startHome.x,
        fromY: startHome.y,
        toX: srcCenter.cx,
        toY: srcCenter.cy,
        fromBuildingId: task.from.id,
        toBuildingId: task.to.id,
        itemId: task.itemId,
        qty: 1,
        phase: 'to_pickup',
        progress: 0,
        waitTimer: 0.15,
        walkCycle: Math.random() * 10,
        coatColor: COAT_PALETTE[idx % COAT_PALETTE.length],
        hatColor: HAT_PALETTE[idx % HAT_PALETTE.length],
      });
    }
  }

  return { movedCount };
}
