import { BUILDINGS } from '../data/buildings';
import {
  BuildingInstance,
  GameState,
  ItemId,
  TrainEntity,
  TrainRouteStop,
} from '../types/game';
import { getTile } from './placement';

function isRailTile(state: GameState, x: number, y: number): boolean {
  const t = getTile(state, x, y);
  if (!t || !t.buildingId) return false;
  const b = state.buildings[t.buildingId];
  if (!b || b.constructionProgress < 1) return false;
  return !!BUILDINGS[b.defId]?.isRail;
}

export function findRailPath(
  state: GameState,
  startX: number,
  startY: number,
  endX: number,
  endY: number
): { x: number; y: number }[] | null {
  if (!isRailTile(state, startX, startY) || !isRailTile(state, endX, endY)) {
    return null;
  }

  const key = (x: number, y: number) => `${x},${y}`;
  const queue: { x: number; y: number }[] = [{ x: startX, y: startY }];
  const parent = new Map<string, string | null>();
  parent.set(key(startX, startY), null);

  const dirs = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.x === endX && cur.y === endY) {
      const path: { x: number; y: number }[] = [];
      let k: string | null = key(endX, endY);
      while (k) {
        const [px, py] = k.split(',').map(Number);
        path.push({ x: px, y: py });
        k = parent.get(k) ?? null;
      }
      path.reverse();
      return path;
    }

    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      const nk = key(nx, ny);
      if (parent.has(nk)) continue;
      if (!isRailTile(state, nx, ny)) continue;
      parent.set(nk, key(cur.x, cur.y));
      queue.push({ x: nx, y: ny });
    }
  }

  return null;
}

export function createTrainAtStation(
  state: GameState,
  stationId: string,
  wagons = 2
): { ok: boolean; train?: TrainEntity; reason?: string } {
  const station = state.buildings[stationId];
  if (!station || station.defId !== 'train_station') {
    return { ok: false, reason: 'Invalid train station' };
  }
  const cost = 450 + wagons * 150;
  if (!state.sandboxOptions.unlimitedMoney && state.economy.money < cost) {
    return { ok: false, reason: `Need $${cost} to build locomotive + ${wagons} wagons` };
  }
  if (!state.sandboxOptions.unlimitedMoney) {
    state.economy.money -= cost;
    state.economy.totalSpent += cost;
  }

  const id = `tr_${state.nextEntityNum++}`;
  const count = Object.keys(state.trains).length + 1;
  const train: TrainEntity = {
    id,
    name: `Freight ${count}`,
    wagons,
    cargoCapacity: wagons * 40,
    cargo: {},
    route: [
      {
        stationId: station.id,
        stationName: station.stationConfig?.name || 'Station',
        action: 'load',
        itemIds: [],
        waitSec: 2,
      },
    ],
    currentStopIndex: 0,
    path: [],
    pathIndex: 0,
    tileProgress: 0,
    x: station.x,
    y: station.y,
    speed: 0,
    maxSpeed: 3.4,
    state: 'idle',
    waitTimer: 0,
  };

  state.trains[id] = train;
  return { ok: true, train };
}

function getTrainCargoTotal(train: TrainEntity): number {
  let sum = 0;
  for (const k of Object.keys(train.cargo) as ItemId[]) {
    sum += train.cargo[k] || 0;
  }
  return sum;
}

function performStationTransfer(
  state: GameState,
  train: TrainEntity,
  station: BuildingInstance,
  stop: TrainRouteStop
): void {
  const def = BUILDINGS[station.defId];
  const stationCap = station.storageLimit || def?.storageCapacity || 240;

  if (stop.action === 'unload' || stop.action === 'both') {
    const itemsToUnload =
      stop.itemIds.length > 0 ? stop.itemIds : (Object.keys(train.cargo) as ItemId[]);
    for (const itemId of itemsToUnload) {
      const have = train.cargo[itemId] || 0;
      if (have <= 0) continue;
      let stationTotal = 0;
      for (const k of Object.keys(station.storageInventory) as ItemId[]) {
        stationTotal += station.storageInventory[k] || 0;
      }
      const space = Math.max(0, stationCap - stationTotal);
      const move = Math.min(have, space);
      if (move > 0) {
        train.cargo[itemId] = have - move;
        if (train.cargo[itemId]! <= 0) delete train.cargo[itemId];
        station.storageInventory[itemId] = (station.storageInventory[itemId] || 0) + move;
      }
    }
  }

  if (stop.action === 'load' || stop.action === 'both') {
    const itemsToLoad =
      stop.itemIds.length > 0
        ? stop.itemIds
        : (Object.keys(station.storageInventory) as ItemId[]);
    for (const itemId of itemsToLoad) {
      const avail = station.storageInventory[itemId] || 0;
      if (avail <= 0) continue;
      const space = Math.max(0, train.cargoCapacity - getTrainCargoTotal(train));
      const move = Math.min(avail, space);
      if (move > 0) {
        station.storageInventory[itemId] = avail - move;
        if (station.storageInventory[itemId]! <= 0) delete station.storageInventory[itemId];
        train.cargo[itemId] = (train.cargo[itemId] || 0) + move;
      }
    }
  }
}

export function stepRailways(state: GameState, dtSec: number): void {
  const trains = Object.values(state.trains);
  if (trains.length === 0) return;

  // Track occupied non-station tiles for collision avoidance
  const occupied = new Map<string, string>();
  for (const tr of trains) {
    const tx = Math.round(tr.x);
    const ty = Math.round(tr.y);
    const t = getTile(state, tx, ty);
    const b = t?.buildingId ? state.buildings[t.buildingId] : null;
    if (!b || b.defId !== 'train_station') {
      occupied.set(`${tx},${ty}`, tr.id);
    }
  }

  for (const train of trains) {
    if (train.route.length < 2) {
      train.state = 'idle';
      train.speed = 0;
      continue;
    }

    const stop = train.route[train.currentStopIndex % train.route.length];
    const targetStation = state.buildings[stop.stationId];
    if (!targetStation) {
      train.state = 'idle';
      train.speed = 0;
      continue;
    }

    if (train.state === 'loading' || train.state === 'unloading') {
      train.waitTimer -= dtSec;
      if (train.waitTimer <= 0) {
        performStationTransfer(state, train, targetStation, stop);
        train.currentStopIndex = (train.currentStopIndex + 1) % train.route.length;
        train.path = [];
        train.pathIndex = 0;
        train.state = 'moving';
      }
      continue;
    }

    // Build path if empty
    if (train.path.length === 0) {
      const path = findRailPath(
        state,
        Math.round(train.x),
        Math.round(train.y),
        targetStation.x,
        targetStation.y
      );
      if (!path || path.length === 0) {
        train.state = 'waiting_signal';
        train.speed = 0;
        continue;
      }
      train.path = path;
      train.pathIndex = 0;
      train.tileProgress = 0;
    }

    // Check arrival
    if (train.pathIndex >= train.path.length - 1) {
      train.x = targetStation.x;
      train.y = targetStation.y;
      train.speed = 0;
      train.state = stop.action === 'unload' ? 'unloading' : 'loading';
      train.waitTimer = Math.max(1.2, stop.waitSec);
      continue;
    }

    const nextTile = train.path[train.pathIndex + 1];
    const occKey = `${nextTile.x},${nextTile.y}`;
    const occupant = occupied.get(occKey);
    if (occupant && occupant !== train.id) {
      // Braking / waiting for track segment clearance
      train.speed = Math.max(0, train.speed - 4.5 * dtSec);
      train.state = 'waiting_signal';
      continue;
    }

    // Smooth acceleration and braking near destination
    const remainingTiles = train.path.length - 1 - train.pathIndex - train.tileProgress;
    const desiredMax = remainingTiles < 2.2 ? Math.max(1.0, remainingTiles * 1.4) : train.maxSpeed;
    if (train.speed < desiredMax) {
      train.speed = Math.min(desiredMax, train.speed + 2.2 * dtSec);
    } else {
      train.speed = Math.max(desiredMax, train.speed - 3.0 * dtSec);
    }

    train.state = 'moving';
    train.tileProgress += train.speed * dtSec;

    while (train.tileProgress >= 1 && train.pathIndex < train.path.length - 1) {
      train.tileProgress -= 1;
      train.pathIndex++;
    }

    const curNode = train.path[train.pathIndex];
    const nxtNode = train.path[Math.min(train.path.length - 1, train.pathIndex + 1)];
    train.x = curNode.x + (nxtNode.x - curNode.x) * train.tileProgress;
    train.y = curNode.y + (nxtNode.y - curNode.y) * train.tileProgress;
  }
}
