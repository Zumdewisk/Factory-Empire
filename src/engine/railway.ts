import { processes } from '../data/maritime';
import { BUILDINGS } from '../data/buildings';
import { ITEMS } from '../data/items';
import {
  BuildingInstance,
  Direction,
  GameState,
  ItemId,
  TrainEntity,
} from '../types/game';
import { getTile } from './placement';
import { getLayoutCache } from './stateCache';

const maritimeGoods = new Set(processes.map(p => p.item));

export function isRailTile(state: GameState, x: number, y: number): boolean {
  const t = getTile(state, x, y);
  if (!t || !t.buildingId) return false;
  const b = state.buildings[t.buildingId];
  if (!b || b.constructionProgress < 1) return false;
  return !!BUILDINGS[b.defId]?.isRail;
}

/**
 * Returns the 5 rail-corridor tiles of a 5x2 train_station according to its rotation,
 * followed by the remaining 5 platform tiles as fallback.
 */
export function getStationTrackTiles(station: Pick<BuildingInstance, 'x' | 'y' | 'rotation'>): {
  corridor: { x: number; y: number }[];
  all: { x: number; y: number }[];
  parkPos: { x: number; y: number };
} {
  const { x, y, rotation } = station;
  let corridor: { x: number; y: number }[];
  let platform: { x: number; y: number }[];
  let parkPos: { x: number; y: number };

  if (rotation === 0) {
    // 5x2: platform at y, front track corridor at y + 1, train faces +x (5x1 consist spans x+0..x+4)
    corridor = [0, 1, 2, 3, 4].map((dx) => ({ x: x + dx, y: y + 1 }));
    platform = [0, 1, 2, 3, 4].map((dx) => ({ x: x + dx, y }));
    parkPos = { x: x + 4.0, y: y + 1 };
  } else if (rotation === 1) {
    // 2x5: front track corridor at x, platform at x + 1, train faces +y
    corridor = [0, 1, 2, 3, 4].map((dy) => ({ x, y: y + dy }));
    platform = [0, 1, 2, 3, 4].map((dy) => ({ x: x + 1, y: y + dy }));
    parkPos = { x, y: y + 4.0 };
  } else if (rotation === 2) {
    // 5x2: front track corridor at y, platform at y + 1, train faces -x
    corridor = [4, 3, 2, 1, 0].map((dx) => ({ x: x + dx, y }));
    platform = [4, 3, 2, 1, 0].map((dx) => ({ x: x + dx, y: y + 1 }));
    parkPos = { x, y };
  } else {
    // 2x5: front track corridor at x + 1, platform at x, train faces -y
    corridor = [4, 3, 2, 1, 0].map((dy) => ({ x: x + 1, y: y + dy }));
    platform = [4, 3, 2, 1, 0].map((dy) => ({ x, y: y + dy }));
    parkPos = { x: x + 1, y };
  }

  const all = [...corridor, ...platform];
  return { corridor, all, parkPos };
}

export function connectsToStation(
  station: Pick<BuildingInstance, 'x' | 'y' | 'rotation'>, x: number, y: number,
) {
  const { corridor } = getStationTrackTiles(station);
  const first = corridor[0], last = corridor[corridor.length - 1];
  const dx = corridor[1].x - first.x, dy = corridor[1].y - first.y;
  return (x === first.x - dx && y === first.y - dy) ||
    (x === last.x + dx && y === last.y + dy);
}

/**
 * Returns the middle rail-corridor tiles of a 3x4 sales_tunnel according to its rotation.
 * Corridor runs from the open front entrance (`entryTile`) inward to the tunnel portal (`portalTile`).
 */
export function getSalesTunnelTrackTiles(tunnel: BuildingInstance): {
  doorDir: Direction;
  entryTile: { x: number; y: number };
  portalTile: { x: number; y: number };
  corridor: { x: number; y: number }[];
} {
  const { x, y, rotation } = tunnel;
  if (rotation === 0) {
    // 3x4: front faces South (+y, dir 2), middle column x+1
    const corridor = [
      { x: x + 1, y: y + 3 },
      { x: x + 1, y: y + 2 },
      { x: x + 1, y: y + 1 },
    ];
    return { doorDir: 2, entryTile: corridor[0], portalTile: corridor[2], corridor };
  }
  if (rotation === 1) {
    // 4x3: front faces West (-x, dir 3), middle row y+1
    const corridor = [
      { x, y: y + 1 },
      { x: x + 1, y: y + 1 },
      { x: x + 2, y: y + 1 },
    ];
    return { doorDir: 3, entryTile: corridor[0], portalTile: corridor[2], corridor };
  }
  if (rotation === 2) {
    // 3x4: front faces North (-y, dir 0), middle column x+1
    const corridor = [
      { x: x + 1, y },
      { x: x + 1, y: y + 1 },
      { x: x + 1, y: y + 2 },
    ];
    return { doorDir: 0, entryTile: corridor[0], portalTile: corridor[2], corridor };
  }
  // rotation === 3 -> 4x3: front faces East (+x, dir 1), middle row y+1
  const corridor = [
    { x: x + 3, y: y + 1 },
    { x: x + 2, y: y + 1 },
    { x: x + 1, y: y + 1 },
  ];
  return { doorDir: 1, entryTile: corridor[0], portalTile: corridor[2], corridor };
}

/**
 * Determines which cardinal direction (0: N, 1: E, 2: S, 3: W) the Sales Tunnel mouth faces.
 */
export function getTunnelDoorDirection(_state: GameState, tunnel: BuildingInstance): Direction {
  return getSalesTunnelTrackTiles(tunnel).doorDir;
}

export function findRailPath(
  state: GameState,
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  options?: { allowStationId?: string; allowTunnelId?: string }
): { x: number; y: number }[] | null {
  if (!isRailTile(state, startX, startY) || !isRailTile(state, endX, endY)) {
    return null;
  }

  const w = state.width;
  const startIdx = startY * w + startX;
  const endIdx = endY * w + endX;
  const queueX: number[] = [startX];
  const queueY: number[] = [startY];
  let head = 0;
  const parent = new Map<number, number>();
  parent.set(startIdx, -1);

  const dirs = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];

  while (head < queueX.length) {
    const curX = queueX[head];
    const curY = queueY[head];
    head++;
    const curIdx = curY * w + curX;
    if (curIdx === endIdx) {
      const path: { x: number; y: number }[] = [];
      let k = endIdx;
      while (k !== -1) {
        path.push({ x: k % w, y: (k / w) | 0 });
        k = parent.get(k) ?? -1;
      }
      path.reverse();
      return path;
    }

    for (let d = 0; d < 4; d++) {
      const nx = curX + dirs[d][0];
      const ny = curY + dirs[d][1];
      if (nx < 0 || ny < 0 || nx >= w || ny >= state.height) continue;
      const nIdx = ny * w + nx;
      if (parent.has(nIdx)) continue;
      if (!isRailTile(state, nx, ny)) continue;

      const t = state.tiles[nIdx];
      const b = t?.buildingId ? state.buildings[t.buildingId] : null;
      if (b) {
        if (b.defId === 'sales_tunnel') {
          if (b.id !== options?.allowTunnelId) continue;
          const { corridor } = getSalesTunnelTrackTiles(b);
          if (!corridor.some((pt) => pt.x === nx && pt.y === ny)) continue;
        } else if (
          b.defId === 'train_station' &&
          !(nx === endX && ny === endY) &&
          !(nx === startX && ny === startY)
        ) {
          if (b.id !== options?.allowStationId) continue;
        }
      }

      parent.set(nIdx, curIdx);
      queueX.push(nx);
      queueY.push(ny);
    }
  }

  return null;
}

export function findConnectedSalesTunnel(
  state: GameState,
  station: BuildingInstance,
  preferredTunnelId?: string
): { tunnel: BuildingInstance; path: { x: number; y: number }[] } | null {
  if (station.constructionProgress < 1) return null;
  const cache = getLayoutCache(state);
  const cacheKey = `${station.id}:${preferredTunnelId || ''}`;
  if (cache.railTunnelConn.has(cacheKey)) {
    return cache.railTunnelConn.get(cacheKey) ?? null;
  }

  const tunnels = cache.salesTunnels;
  if (tunnels.length === 0) {
    cache.railTunnelConn.set(cacheKey, null);
    return null;
  }

  const { corridor, all } = getStationTrackTiles(station);

  // Prefer the already-bound tunnel if still connected
  const orderedTunnels = preferredTunnelId
    ? [
        ...tunnels.filter((t) => t.id === preferredTunnelId),
        ...tunnels.filter((t) => t.id !== preferredTunnelId),
      ]
    : tunnels;

  let best: { tunnel: BuildingInstance; path: { x: number; y: number }[] } | null = null;
  const startCandidates = [...corridor, ...all.slice(corridor.length)];

  for (const tunnel of orderedTunnels) {
    const { portalTile } = getSalesTunnelTrackTiles(tunnel);
    for (const startPt of startCandidates) {
      const path = findRailPath(state, startPt.x, startPt.y, portalTile.x, portalTile.y, {
        allowStationId: station.id,
        allowTunnelId: tunnel.id,
      });
      if (path && path.length > 0) {
        if (tunnel.id === preferredTunnelId) {
          const hit = { tunnel, path };
          cache.railTunnelConn.set(cacheKey, hit);
          return hit;
        }
        if (!best || path.length < best.path.length) {
          best = { tunnel, path };
        }
        break;
      }
    }
  }

  cache.railTunnelConn.set(cacheKey, best);
  return best;
}

export function findConnectedStationForTunnel(
  state: GameState,
  tunnel: BuildingInstance
): BuildingInstance | null {
  if (tunnel.constructionProgress < 1) return null;
  const cache = getLayoutCache(state);
  if (cache.railStationForTunnel.has(tunnel.id)) {
    return cache.railStationForTunnel.get(tunnel.id) ?? null;
  }
  const stations = cache.trainStations;
  for (const st of stations) {
    const res = findConnectedSalesTunnel(state, st, tunnel.id);
    if (res && res.tunnel.id === tunnel.id) {
      cache.railStationForTunnel.set(tunnel.id, st);
      return st;
    }
  }
  cache.railStationForTunnel.set(tunnel.id, null);
  return null;
}

export function getStationTrain(state: GameState, stationId: string): TrainEntity | null {
  for (const tr of Object.values(state.trains)) {
    if (tr.homeStationId === stationId) return tr;
  }
  return null;
}

export function createTrainAtStation(
  state: GameState,
  stationId: string,
  wagons = 4
): { ok: boolean; train?: TrainEntity; reason?: string } {
  const station = state.buildings[stationId];
  if (!station || station.defId !== 'train_station') {
    return { ok: false, reason: 'Invalid train station' };
  }

  const existing = getStationTrain(state, stationId);
  if (existing) {
    return { ok: false, reason: 'Max 1 train per station' };
  }

  const cost = 750;
  if (!state.sandboxOptions.unlimitedMoney && state.economy.money < cost) {
    return { ok: false, reason: `Need $${cost} to build locomotive + ${wagons} cargo wagons` };
  }
  if (!state.sandboxOptions.unlimitedMoney) {
    state.economy.money -= cost;
    state.economy.totalSpent += cost;
  }

  const { parkPos } = getStationTrackTiles(station);
  const waitSec = 15;
  const id = `tr_${state.nextEntityNum++}`;
  const count = Object.keys(state.trains).length + 1;
  const train: TrainEntity = {
    id,
    name: `Freight ${count}`,
    wagons,
    cargoCapacity: wagons * 40,
    cargo: {},
    route: [],
    currentStopIndex: 0,
    path: [],
    pathIndex: 0,
    tileProgress: 0,
    x: parkPos.x,
    y: parkPos.y,
    speed: 0,
    maxSpeed: 3.4,
    state: 'loading',
    waitTimer: waitSec,
    homeStationId: station.id,
    cyclePhase: 'at_station',
    tunnelProgress: 0,
    cycleWaitTotal: waitSec,
  };

  state.trains[id] = train;
  return { ok: true, train };
}

export function removeTrain(
  state: GameState,
  trainId: string
): { ok: boolean; refundPaid: number; trainName?: string; reason?: string } {
  const train = state.trains[trainId];
  if (!train) {
    return { ok: false, refundPaid: 0, reason: 'Train not found' };
  }
  const cost = 750;
  const refundPaid = state.sandboxOptions.unlimitedMoney ? 0 : Math.round(cost * 0.5);
  if (refundPaid > 0) {
    state.economy.money += refundPaid;
  }
  const trainName = train.name;
  delete state.trains[trainId];
  return { ok: true, refundPaid, trainName };
}

export function getTrainCargoTotal(train: TrainEntity): number {
  let sum = 0;
  for (const k of Object.keys(train.cargo) as ItemId[]) {
    sum += train.cargo[k] || 0;
  }
  return sum;
}

function getEligibleStationLoadCount(station: BuildingInstance): number {
  const filter = station.stationConfig?.itemFilter;
  const keys =
    filter && filter.length > 0
      ? filter
      : (Object.keys(station.storageInventory) as ItemId[]);
  let total = 0;
  for (const k of keys) {
    total += station.storageInventory[k] || 0;
  }
  return total;
}

function loadFromStationIntoTrain(train: TrainEntity, station: BuildingInstance): void {
  const filter = station.stationConfig?.itemFilter;
  const keys =
    filter && filter.length > 0
      ? filter
      : (Object.keys(station.storageInventory) as ItemId[]);

  for (const itemId of keys) {
    const avail = station.storageInventory[itemId] || 0;
    if (avail <= 0) continue;
    const space = Math.max(0, train.cargoCapacity - getTrainCargoTotal(train));
    if (space <= 0) break;
    const move = Math.min(avail, space);
    if (move > 0) {
      station.storageInventory[itemId] = avail - move;
      if (station.storageInventory[itemId]! <= 0) delete station.storageInventory[itemId];
      train.cargo[itemId] = (train.cargo[itemId] || 0) + move;
    }
  }
}

function sellTrainCargoAtDepot(
  state: GameState,
  train: TrainEntity,
  station: BuildingInstance,
  tunnel: BuildingInstance
): void {
  const multiplier = 1.5;

  let totalRevenue = 0;
  let totalUnits = 0;

  for (const itemId of Object.keys(train.cargo) as ItemId[]) {
    const qty = train.cargo[itemId] || 0;
    if (qty <= 0) continue;
    const m = state.market[itemId];
    const unitPrice = m?.currentPrice ?? ITEMS[itemId]?.basePrice ?? 1;
    if(state.maritime && maritimeGoods.has(itemId)) state.maritime.railSales+=qty;
    const rev = unitPrice * qty * multiplier;
    totalRevenue += rev;
    totalUnits += qty;
    if (m) {
      m.soldTotal += qty;
      m.revenueTotal += rev;
    }
    delete train.cargo[itemId];
  }

  const roundedRev = Math.round(totalRevenue * 100) / 100;
  if (roundedRev > 0) {
    if (!state.sandboxOptions.unlimitedMoney) {
      state.economy.money += roundedRev;
      state.economy.totalEarned += roundedRev;
    }
    state.pendingRailSales = (state.pendingRailSales || 0) + roundedRev;
  }

  if (station.stationConfig) {
    station.stationConfig.lastSaleRevenue = roundedRev;
    station.stationConfig.totalSoldRevenue = (station.stationConfig.totalSoldRevenue || 0) + roundedRev;
    station.stationConfig.totalSoldUnits = (station.stationConfig.totalSoldUnits || 0) + totalUnits;
  }

  if (roundedRev > 0) {
    if (!state.floatingTexts) state.floatingTexts = [];
    state.floatingTexts.push({
      id: `ft_${state.nextEntityNum++}`,
      gx: tunnel.x,
      gy: tunnel.y - 0.35,
      text: `+$${Math.round(roundedRev).toLocaleString()}`,
      color: '#86B88A',
      ageSec: 0,
      durationSec: 2.6,
    });
    if (state.floatingTexts.length > 36) {
      state.floatingTexts.splice(0, state.floatingTexts.length - 36);
    }
  }
}

function isTunnelOccupiedByOther(
  state: GameState,
  tunnelId: string,
  selfTrainId: string
): boolean {
  for (const other of Object.values(state.trains)) {
    if (other.id === selfTrainId) continue;
    if (
      other.targetTunnelId === tunnelId &&
      (other.cyclePhase === 'entering_tunnel' ||
        other.cyclePhase === 'at_depot' ||
        other.cyclePhase === 'leaving_tunnel')
    ) {
      return true;
    }
  }
  return false;
}

function advanceTrainAlongPath(
  train: TrainEntity,
  occupied: Map<string, string>,
  dtSec: number,
  blockFinalTileFn?: (tile: { x: number; y: number }, isFinal: boolean) => boolean
): 'moving' | 'waiting_signal' | 'arrived' {
  if (train.path.length === 0 || train.pathIndex >= train.path.length - 1) {
    train.speed = 0;
    return 'arrived';
  }

  const nextTile = train.path[train.pathIndex + 1];
  const isFinal = train.pathIndex + 1 >= train.path.length - 1;
  const occKey = `${nextTile.x},${nextTile.y}`;
  const occupant = occupied.get(occKey);
  if ((occupant && occupant !== train.id) || blockFinalTileFn?.(nextTile, isFinal)) {
    train.speed = Math.max(0, train.speed - 4.5 * dtSec);
    train.state = 'waiting_signal';
    return 'waiting_signal';
  }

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

  if (train.pathIndex >= train.path.length - 1) {
    return 'arrived';
  }
  return 'moving';
}

function pathStillValid(state: GameState, path: { x: number; y: number }[]): boolean {
  if (path.length === 0) return false;
  for (const pt of path) {
    if (!isRailTile(state, pt.x, pt.y)) return false;
  }
  return true;
}

export function stepRailways(state: GameState, dtSec: number): void {
  const trains = Object.values(state.trains);
  if (trains.length === 0) return;

  // Track occupied surface non-station tiles for collision avoidance
  const occupied = new Map<string, string>();
  for (const tr of trains) {
    if (
      tr.cyclePhase === 'at_depot' ||
      tr.cyclePhase === 'entering_tunnel' ||
      tr.cyclePhase === 'leaving_tunnel'
    ) {
      continue;
    }
    const tx = Math.round(tr.x);
    const ty = Math.round(tr.y);
    const t = getTile(state, tx, ty);
    const b = t?.buildingId ? state.buildings[t.buildingId] : null;
    if (!b || b.defId !== 'train_station') {
      occupied.set(`${tx},${ty}`, tr.id);
    }
  }

  for (const train of trains) {
    // Migrate or support trains bound to a home station
    if (!train.homeStationId && train.route.length > 0) {
      train.homeStationId = train.route[0].stationId;
    }
    const station = train.homeStationId ? state.buildings[train.homeStationId] : null;
    if (!station || station.defId !== 'train_station') {
      train.state = 'idle';
      train.speed = 0;
      continue;
    }

    if (train.wagons !== 4) {
      train.wagons = 4;
      train.cargoCapacity = 160;
    }

    if (!station.stationConfig) {
      station.stationConfig = {
        name: 'Station',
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
      };
    }
    const cfg = station.stationConfig;
    const stationWait = 15;
    const tunnelWait = 15;

    if (!train.cyclePhase) {
      train.cyclePhase = 'at_station';
      train.state = 'loading';
      train.waitTimer = stationWait;
      train.cycleWaitTotal = stationWait;
      train.tunnelProgress = 0;
    }

    // 1. AT STATION: Load up to wagon capacity, always wait full timer
    if (train.cyclePhase === 'at_station') {
      const { parkPos } = getStationTrackTiles(station);
      train.x = parkPos.x;
      train.y = parkPos.y;
      train.speed = 0;

      // Continuously load items from station storage while stopped at station
      loadFromStationIntoTrain(train, station);

      train.waitTimer = Math.max(0, train.waitTimer - dtSec);
      const connection = findConnectedSalesTunnel(state, station, train.targetTunnelId);

      if (!connection) {
        // Keep waiting timer updated, show idle/no_tunnel once ready to depart
        train.state = train.waitTimer > 0 ? 'loading' : 'idle';
        continue;
      }

      train.targetTunnelId = connection.tunnel.id;

      if (train.waitTimer > 0) {
        train.state = 'loading';
        continue;
      }

      // Timer expired: check "Wait for cargo" rule
      if (cfg.waitForCargo && getTrainCargoTotal(train) === 0 && getEligibleStationLoadCount(station) === 0) {
        train.state = 'loading';
        continue;
      }

      // One more load sweep right before departure
      loadFromStationIntoTrain(train, station);

      const parkTileX = Math.round(parkPos.x);
      const parkTileY = Math.round(parkPos.y);
      const parkIdx = connection.path.findIndex((p) => p.x === parkTileX && p.y === parkTileY);
      train.path = connection.path;
      train.pathIndex =
        parkIdx >= 0 && parkIdx < connection.path.length - 1 ? parkIdx : 0;
      train.tileProgress = 0;
      train.cyclePhase = 'to_tunnel';
      train.state = 'moving';
      continue;
    }

    // 2. BROKEN TRACK RECOVERY
    if (train.cyclePhase === 'no_track') {
      train.speed = 0;
      train.state = 'no_track';
      const connection = findConnectedSalesTunnel(state, station, train.targetTunnelId);
      if (connection) {
        const curX = Math.round(train.x);
        const curY = Math.round(train.y);
        const pathToTunnel = findRailPath(state, curX, curY, connection.tunnel.x, connection.tunnel.y, {
          allowStationId: station.id,
          allowTunnelId: connection.tunnel.id,
        });
        if (pathToTunnel && pathToTunnel.length > 0) {
          train.targetTunnelId = connection.tunnel.id;
          train.path = pathToTunnel;
          train.pathIndex = 0;
          train.tileProgress = 0;
          train.cyclePhase = 'to_tunnel';
          train.state = 'moving';
          continue;
        }
        const { corridor } = getStationTrackTiles(station);
        for (const stPt of corridor) {
          const pathBack = findRailPath(state, curX, curY, stPt.x, stPt.y, {
            allowStationId: station.id,
          });
          if (pathBack && pathBack.length > 0) {
            train.path = pathBack;
            train.pathIndex = 0;
            train.tileProgress = 0;
            train.cyclePhase = 'to_station';
            train.state = 'moving';
            break;
          }
        }
      }
      continue;
    }

    // 3. EN ROUTE TO TUNNEL
    if (train.cyclePhase === 'to_tunnel') {
      const tunnel = train.targetTunnelId ? state.buildings[train.targetTunnelId] : null;
      if (!tunnel || tunnel.defId !== 'sales_tunnel' || !pathStillValid(state, train.path)) {
        // Try finding a valid tunnel route from current rail position
        const fallback = findConnectedSalesTunnel(state, station, train.targetTunnelId);
        const fallbackPortal = fallback ? getSalesTunnelTrackTiles(fallback.tunnel).portalTile : null;
        const curPath =
          fallback && fallbackPortal
            ? findRailPath(state, Math.round(train.x), Math.round(train.y), fallbackPortal.x, fallbackPortal.y, {
                allowStationId: station.id,
                allowTunnelId: fallback.tunnel.id,
              })
            : null;
        if (!fallback || !curPath || curPath.length === 0) {
          train.cyclePhase = 'no_track';
          train.state = 'no_track';
          train.speed = 0;
          train.path = [];
          continue;
        }
        train.targetTunnelId = fallback.tunnel.id;
        train.path = curPath;
        train.pathIndex = 0;
        train.tileProgress = 0;
      }

      const activeTunnelId = train.targetTunnelId!;
      const res = advanceTrainAlongPath(train, occupied, dtSec, (_nextTile, isFinal) => {
        // Max 1 train inside a Sales Tunnel at a time
        return isFinal && isTunnelOccupiedByOther(state, activeTunnelId, train.id);
      });

      if (res === 'arrived') {
        const activeTunnel = state.buildings[activeTunnelId];
        if (!activeTunnel) {
          train.cyclePhase = 'no_track';
          train.state = 'no_track';
          continue;
        }
        if (isTunnelOccupiedByOther(state, activeTunnelId, train.id)) {
          train.speed = 0;
          train.state = 'waiting_signal';
          continue;
        }
        const { portalTile } = getSalesTunnelTrackTiles(activeTunnel);
        train.x = portalTile.x;
        train.y = portalTile.y;
        train.tunnelProgress = 0;
        train.cyclePhase = 'entering_tunnel';
        train.state = 'moving';
      }
      continue;
    }

    // 4. ENTERING TUNNEL (gradual portal disappearance animation)
    if (train.cyclePhase === 'entering_tunnel') {
      const tunnel = train.targetTunnelId ? state.buildings[train.targetTunnelId] : null;
      if (!tunnel) {
        train.cyclePhase = 'no_track';
        train.state = 'no_track';
        train.tunnelProgress = 0;
        continue;
      }
      const { portalTile } = getSalesTunnelTrackTiles(tunnel);
      train.x = portalTile.x;
      train.y = portalTile.y;
      train.speed = 2.0;
      train.state = 'moving';
      train.tunnelProgress = Math.min(1, (train.tunnelProgress || 0) + dtSec / 1.35);

      if (train.tunnelProgress >= 1) {
        train.cyclePhase = 'at_depot';
        train.state = 'selling';
        train.speed = 0;
        train.waitTimer = tunnelWait;
        train.cycleWaitTotal = tunnelWait;
      }
      continue;
    }

    // 5. AT SALES DEPOT: Wait configured seconds, then sell all cargo
    if (train.cyclePhase === 'at_depot') {
      const tunnel = train.targetTunnelId ? state.buildings[train.targetTunnelId] : null;
      if (!tunnel) {
        train.cyclePhase = 'no_track';
        train.state = 'no_track';
        train.tunnelProgress = 0;
        continue;
      }
      const { portalTile } = getSalesTunnelTrackTiles(tunnel);
      train.x = portalTile.x;
      train.y = portalTile.y;
      train.speed = 0;
      train.state = 'selling';
      train.waitTimer = Math.max(0, train.waitTimer - dtSec);

      if (train.waitTimer <= 0) {
        sellTrainCargoAtDepot(state, train, station, tunnel);
        train.cyclePhase = 'leaving_tunnel';
        train.state = 'moving';
        train.tunnelProgress = 1;
      }
      continue;
    }

    // 6. LEAVING TUNNEL (emerge smoothly from portal)
    if (train.cyclePhase === 'leaving_tunnel') {
      const tunnel = train.targetTunnelId ? state.buildings[train.targetTunnelId] : null;
      if (!tunnel) {
        train.cyclePhase = 'no_track';
        train.state = 'no_track';
        train.tunnelProgress = 0;
        continue;
      }
      const { portalTile } = getSalesTunnelTrackTiles(tunnel);
      train.x = portalTile.x;
      train.y = portalTile.y;
      train.speed = 2.0;
      train.state = 'moving';
      train.tunnelProgress = Math.max(0, (train.tunnelProgress ?? 1) - dtSec / 1.35);

      if (train.tunnelProgress <= 0) {
        train.tunnelProgress = 0;
        const { corridor, all } = getStationTrackTiles(station);
        const frontFirst = [...corridor].reverse();
        const targetCandidates = [...frontFirst, ...all.slice(corridor.length)];
        let returnPath: { x: number; y: number }[] | null = null;
        for (const pt of targetCandidates) {
          returnPath = findRailPath(state, portalTile.x, portalTile.y, pt.x, pt.y, {
            allowStationId: station.id,
            allowTunnelId: tunnel.id,
          });
          if (returnPath && returnPath.length > 0) break;
        }
        if (!returnPath || returnPath.length === 0) {
          train.cyclePhase = 'no_track';
          train.state = 'no_track';
          train.speed = 0;
          train.path = [];
          continue;
        }
        train.path = returnPath;
        train.pathIndex = 0;
        train.tileProgress = 0;
        train.cyclePhase = 'to_station';
        train.state = 'moving';
      }
      continue;
    }

    // 7. RETURNING TO STATION
    if (train.cyclePhase === 'to_station') {
      if (!pathStillValid(state, train.path)) {
        const { corridor, all } = getStationTrackTiles(station);
        const targetCandidates = [...corridor, ...all.slice(corridor.length)];
        let repaired: { x: number; y: number }[] | null = null;
        for (const pt of targetCandidates) {
          repaired = findRailPath(state, Math.round(train.x), Math.round(train.y), pt.x, pt.y, {
            allowStationId: station.id,
          });
          if (repaired && repaired.length > 0) break;
        }
        if (!repaired || repaired.length === 0) {
          train.cyclePhase = 'no_track';
          train.state = 'no_track';
          train.speed = 0;
          train.path = [];
          continue;
        }
        train.path = repaired;
        train.pathIndex = 0;
        train.tileProgress = 0;
      }

      const res = advanceTrainAlongPath(train, occupied, dtSec);
      if (res === 'arrived') {
        const { parkPos } = getStationTrackTiles(station);
        train.x = parkPos.x;
        train.y = parkPos.y;
        train.speed = 0;
        train.path = [];
        train.cyclePhase = 'at_station';
        train.state = 'loading';
        train.waitTimer = stationWait;
        train.cycleWaitTotal = stationWait;
      }
    }
  }
}
