import { migrateSites } from './maritime';
import { CONNECTED_WATER_VERSION, ISLAND_VERSION, BAYS_VERSION, carveBays, addCoast, extendWater } from './waterways';
import { BUILDINGS } from '../data/buildings';
import { CAMPAIGN_MISSIONS } from '../data/campaigns';
import {
  buildExpansionState,
  EXPANSION_MINERALS,
  EXPANSION_REGION_MAP,
  EXPANSION_REGIONS,
  EXPANSION_RING_PAD,
  LEGACY_RING_PAD,
  EXPANSION_SAVE_VERSION,
  getBaseStarterDimensions,
} from '../data/expansions';
import { ITEM_LIST, ITEMS } from '../data/items';
import {
  BuildingInstance,
  DepositType,
  Direction,
  ExpansionDepositType,
  ExpansionRegionId,
  GameState,
  ItemId,
  LandPlotState,
  MapSize,
  MarketItemState,
  Tile,
} from '../types/game';
import { generateWorld } from './worldGen';

export function isExpansionDeposit(d?: DepositType): d is ExpansionDepositType {
  return Boolean(d && d in EXPANSION_MINERALS);
}

export function getExpansionOreItem(d: ExpansionDepositType): ItemId {
  return EXPANSION_MINERALS[d].oreItemId;
}

export function getTilePlot(state: GameState, x: number, y: number): LandPlotState | null {
  const exp = state.expansion;
  if (!exp) return null;
  if (x < 0 || y < 0 || x >= state.width || y >= state.height) return null;
  const tile = state.tiles[y * state.width + x];
  if (tile?.plotId && exp.plots[tile.plotId]) {
    return exp.plots[tile.plotId];
  }
  for (const plot of Object.values(exp.plots)) {
    if (x >= plot.x && x < plot.x + plot.w && y >= plot.y && y < plot.y + plot.h) {
      return plot;
    }
  }
  return null;
}

export function isInStarterBounds(state: GameState, x: number, y: number): boolean {
  const exp = state.expansion;
  if (!exp) return true;
  const sb = exp.starterBounds;
  return x >= sb.x && x < sb.x + sb.w && y >= sb.y && y < sb.y + sb.h;
}

export function isTileOwned(state: GameState, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= state.width || y >= state.height) return false;
  if (!state.expansion) return true;
  if (isInStarterBounds(state, x, y)) return true;
  const plot = getTilePlot(state, x, y);
  return Boolean(plot?.purchased);
}

export function isRegionUnlocked(state: GameState, regionId: ExpansionRegionId): boolean {
  const exp = state.expansion;
  if (!exp) return true;
  if (exp.unlockedRegions.includes(regionId)) return true;
  const def = EXPANSION_REGION_MAP[regionId];
  if (!def.prerequisiteRegion) return true;
  return Object.values(exp.plots).some(
    (p) => p.regionId === def.prerequisiteRegion && p.purchased
  );
}

export function getRegionOwnedPlotCount(state: GameState, regionId: ExpansionRegionId): number {
  const exp = state.expansion;
  if (!exp) return 0;
  return Object.values(exp.plots).filter((p) => p.regionId === regionId && p.purchased).length;
}

export function getRegionTotalPlotCount(state: GameState, regionId: ExpansionRegionId): number {
  const exp = state.expansion;
  if (!exp) return 4;
  return Object.values(exp.plots).filter((p) => p.regionId === regionId).length;
}

export function isExpansionTechUnlocked(state: GameState): boolean {
  return Boolean(
    state.sandboxOptions.unlockAllTech || state.unlockedTechs.includes('frontier_extraction')
  );
}

export function canPurchasePlot(
  state: GameState,
  plotId: string
): { ok: boolean; reason?: string } {
  if (!isExpansionTechUnlocked(state)) {
    return {
      ok: false,
      reason: 'Requires Era 08 research: Frontier Land Survey & Extraction',
    };
  }
  const exp = state.expansion;
  if (!exp) return { ok: false, reason: 'Expansion map not initialized' };
  const plot = exp.plots[plotId];
  if (!plot) return { ok: false, reason: 'Unknown land plot' };
  if (plot.purchased) return { ok: false, reason: 'Plot already purchased' };
  if (!isRegionUnlocked(state, plot.regionId)) {
    const def = EXPANSION_REGION_MAP[plot.regionId];
    const prereq = def.prerequisiteRegion ? EXPANSION_REGION_MAP[def.prerequisiteRegion] : null;
    return {
      ok: false,
      reason: prereq
        ? `Requires at least 1 plot in ${prereq.name} first`
        : 'Region is currently locked',
    };
  }
  if (!state.sandboxOptions.unlimitedMoney && state.economy.money < plot.price) {
    return {
      ok: false,
      reason: `Insufficient funds: need $${plot.price.toLocaleString()}`,
    };
  }
  return { ok: true };
}

export function discoverMineral(state: GameState, deposit: ExpansionDepositType): boolean {
  if (!state.discoveredMinerals) {
    state.discoveredMinerals = [];
  }
  if (!state.discoveredMinerals.includes(deposit)) {
    state.discoveredMinerals.push(deposit);
    return true;
  }
  return false;
}

export function discoverMineralsInPlot(
  state: GameState,
  plot: LandPlotState
): ExpansionDepositType[] {
  const newlyFound: ExpansionDepositType[] = [];
  for (let y = plot.y; y < plot.y + plot.h; y++) {
    for (let x = plot.x; x < plot.x + plot.w; x++) {
      const t = state.tiles[y * state.width + x];
      if (t && isExpansionDeposit(t.deposit) && t.depositAmount > 0) {
        if (discoverMineral(state, t.deposit)) {
          newlyFound.push(t.deposit);
        }
      }
    }
  }
  for (const m of plot.minerals) {
    if (discoverMineral(state, m)) {
      newlyFound.push(m);
    }
  }
  return newlyFound;
}

export function purchasePlot(
  state: GameState,
  plotId: string
): {
  ok: boolean;
  reason?: string;
  costPaid?: number;
  newlyDiscovered?: ExpansionDepositType[];
} {
  const check = canPurchasePlot(state, plotId);
  if (!check.ok) return { ok: false, reason: check.reason };

  const exp = state.expansion!;
  const plot = exp.plots[plotId];
  const costPaid = state.sandboxOptions.unlimitedMoney ? 0 : plot.price;

  if (costPaid > 0) {
    state.economy.money -= costPaid;
    state.economy.totalSpent += costPaid;
  }

  plot.purchased = true;
  plot.purchasedAtSec = state.simTimeSec;

  if (!exp.unlockedRegions.includes(plot.regionId)) {
    exp.unlockedRegions.push(plot.regionId);
  }

  // Unlock next region once this region has >= 1 purchased plot
  for (const reg of EXPANSION_REGIONS) {
    if (reg.prerequisiteRegion === plot.regionId && !exp.unlockedRegions.includes(reg.id)) {
      exp.unlockedRegions.push(reg.id);
    }
  }

  const newlyDiscovered = discoverMineralsInPlot(state, plot);
  state.terrainRevision = (state.terrainRevision ?? 1) + 1;

  state.alerts = [
    {
      id: `al_${state.nextEntityNum++}`,
      type: 'success' as const,
      message: `Acquired ${plot.name} (${plot.w}×${plot.h} tiles)${
        newlyDiscovered.length > 0
          ? ` · Discovered: ${newlyDiscovered.map((d) => EXPANSION_MINERALS[d].name).join(', ')}`
          : ''
      }`,
      simTimeSec: state.simTimeSec,
      x: Math.floor(plot.x + plot.w * 0.5),
      y: Math.floor(plot.y + plot.h * 0.5),
    },
    ...state.alerts,
  ].slice(0, 30);

  return { ok: true, costPaid, newlyDiscovered };
}

export function syncMarketWithItems(
  market: Partial<Record<ItemId, MarketItemState>> | undefined
): Record<ItemId, MarketItemState> {
  const result = {} as Record<ItemId, MarketItemState>;
  const src = market || {};
  for (const item of ITEM_LIST) {
    const existing = src[item.id];
    if (existing) {
      result[item.id] = {
        ...existing,
        itemId: item.id,
        autoSell: existing.autoSell,
        currentPrice:
          typeof existing.currentPrice === 'number' && existing.currentPrice > 0
            ? existing.currentPrice
            : item.basePrice,
      };
    } else {
      result[item.id] = {
        itemId: item.id,
        currentPrice: item.basePrice,
        supply: 0,
        demand: 100,
        autoSell: false,
        reserveQty: 15,
        soldTotal: 0,
        revenueTotal: 0,
      };
    }
  }
  return result;
}

export function inferMapSizeFromStarterDims(
  width: number,
  height: number,
  fallback?: MapSize
): MapSize {
  if (width === 48 && height === 48) return 'small';
  if (width === 72 && height === 72) return 'medium';
  if (width === 104 && height === 104) return 'large';
  if (width === 96 && height === 96) return 'small';
  // 120 is both the old medium map and the new small map.
  if (width === 120 && height === 120) return fallback === 'small' ? 'small' : 'medium';
  if (width === 144 && height === 144) return 'medium';
  if (width === 176 && height === 176) return 'large';
  if (width === 152 && height === 152) return 'large';
  return fallback || 'medium';
}

function getFootprintForMigration(
  defId: string,
  rotation: Direction
): { w: number; h: number } {
  const def = BUILDINGS[defId];
  if (!def) return { w: 1, h: 1 };
  if (rotation === 1 || rotation === 3) {
    return { w: def.height, h: def.width };
  }
  return { w: def.width, h: def.height };
}

function shiftStateEntities(state: GameState, pad: number): void {
  const shiftedBuildings: typeof state.buildings = {};
  for (const [id, b] of Object.entries(state.buildings || {})) {
    shiftedBuildings[id] = {
      ...b,
      x: b.x + pad,
      y: b.y + pad,
    };
  }

  const shiftedTrains: typeof state.trains = {};
  for (const [id, tr] of Object.entries(state.trains || {})) {
    shiftedTrains[id] = {
      ...tr,
      x: tr.x + pad,
      y: tr.y + pad,
      path: (tr.path || []).map((pt) => ({ x: pt.x + pad, y: pt.y + pad })),
    };
  }

  const shiftedCouriers = (state.couriers || []).map((c) => ({
    ...c,
    x: c.x + pad,
    y: c.y + pad,
    fromX: c.fromX + pad,
    fromY: c.fromY + pad,
    toX: c.toX + pad,
    toY: c.toY + pad,
    path: c.path ? c.path.map((pt) => ({ x: pt.x + pad, y: pt.y + pad })) : undefined,
  }));

  const shiftedAlerts = (state.alerts || []).map((a) =>
    a.x !== undefined && a.y !== undefined
      ? { ...a, x: a.x + pad, y: a.y + pad }
      : a
  );

  state.buildings = shiftedBuildings;
  state.trains = shiftedTrains;
  state.couriers = shiftedCouriers;
  state.alerts = shiftedAlerts;
  state.floatingTexts = state.floatingTexts?.map(t => ({ ...t, gx: t.gx + pad, gy: t.gy + pad }));
}

function stampBuildingsOnTiles(
  tiles: Tile[],
  width: number,
  height: number,
  buildings: Record<string, BuildingInstance>
): void {
  for (const b of Object.values(buildings)) {
    const def = BUILDINGS[b.defId];
    if (!def) continue;
    const { w, h } = getFootprintForMigration(b.defId, b.rotation);
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const tx = b.x + dx;
        const ty = b.y + dy;
        if (tx < 0 || ty < 0 || tx >= width || ty >= height) continue;
        const tile = tiles[ty * width + tx];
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

export function isUnshiftedCorruptedSave(state: GameState): boolean {
  if (!state.expansion) return false;
  const mapSize = inferMapSizeFromStarterDims(state.width, state.height, state.mapSize);
  const baseDims = getBaseStarterDimensions(mapSize);
  const pad = state.expansion.starterBounds?.x ?? EXPANSION_RING_PAD;
  const expectedW = baseDims.width + pad * 2;
  const expectedH = baseDims.height + pad * 2;

  if (state.width !== expectedW || state.height !== expectedH) return false;

  const buildings = Object.values(state.buildings || {});
  if (buildings.length === 0) return false;

  const anyPlotPurchased = Object.values(state.expansion.plots || {}).some((p) => p.purchased);
  if (anyPlotPurchased) return false;

  // All buildings must fit inside the unshifted starter bounds [0 .. baseW) x [0 .. baseH)
  const allInsideUnshiftedStarter = buildings.every(
    (b) => b.x >= 0 && b.y >= 0 && b.x < baseDims.width && b.y < baseDims.height
  );
  if (!allInsideUnshiftedStarter) return false;

  // Signal 1: Any building sitting on an unpurchased outer tile (x < pad || y < pad) is impossible in valid play
  if (buildings.some((b) => !isTileOwned(state, b.x, b.y))) {
    return true;
  }

  // Signal 2: Exact pre-expansion starter warehouse / house coordinates
  const expectedLegacyStartX = Math.max(2, Math.floor(baseDims.width * 0.5) - 1);
  const expectedLegacyStartY = Math.max(2, Math.floor(baseDims.height * 0.5) - 1);
  const b1 = state.buildings?.b_1;
  if (
    b1 &&
    b1.defId === 'small_warehouse' &&
    b1.x === expectedLegacyStartX &&
    b1.y === expectedLegacyStartY
  ) {
    return true;
  }

  // Signal 3: Pre-v2 saves where extractors/pumps match shifted starter terrain better than unshifted tiles
  if ((state.version ?? 1) < 2) {
    let unshiftedMismatch = 0;
    let shiftedMatch = 0;
    for (const b of buildings) {
      const def = BUILDINGS[b.defId];
      if (!def || !def.requiredDeposit || def.requiredDeposit.length === 0) continue;
      const { w, h } = getFootprintForMigration(b.defId, b.rotation);
      const hasAtCurrent = (() => {
        for (let dy = -1; dy <= h; dy++) {
          for (let dx = -1; dx <= w; dx++) {
            const t = state.tiles[(b.y + dy) * state.width + (b.x + dx)];
            if (t?.deposit && def.requiredDeposit!.includes(t.deposit)) return true;
          }
        }
        return false;
      })();
      const hasAtShifted = (() => {
        for (let dy = -1; dy <= h; dy++) {
          for (let dx = -1; dx <= w; dx++) {
            const t = state.tiles[(b.y + pad + dy) * state.width + (b.x + pad + dx)];
            if (t?.deposit && def.requiredDeposit!.includes(t.deposit)) return true;
          }
        }
        return false;
      })();
      if (!hasAtCurrent && hasAtShifted) {
        unshiftedMismatch++;
        shiftedMatch++;
      }
    }
    if (unshiftedMismatch > 0 && shiftedMatch === unshiftedMismatch) {
      return true;
    }
  }

  return false;
}

export function campaignName(name: string, seed: string) {
  return name === `Empire (${seed})` || name === `Sandbox (${seed})` ? 'Factory Empire' : name;
}

export function migrateGameState(rawState: GameState): GameState {
  const state: GameState = { ...rawState };

  if (!state.buildings || typeof state.buildings !== 'object' || Array.isArray(state.buildings)) {
    state.buildings = {};
  }
  if (!state.trains || typeof state.trains !== 'object' || Array.isArray(state.trains)) {
    state.trains = {};
  }
  if (!Array.isArray(state.couriers)) {
    state.couriers = [];
  }
  if (!Array.isArray(state.jobPriorityOrder)) {
    state.jobPriorityOrder = [];
  } else {
    state.jobPriorityOrder = [...new Set(state.jobPriorityOrder.filter((id) => typeof id === 'string'))];
  }
  // Read legacy worlds as campaigns, retaining their inventory and research.
  state.saveName = campaignName(state.saveName, state.seed);
  Reflect.deleteProperty(state, 'activeChallenge');
  if (state.mode !== 'campaign' && state.sandboxOptions?.unlimitedStorage) {
    state.buildings = { ...state.buildings };
    for (const [id, b] of Object.entries(state.buildings)) {
      const capacity = BUILDINGS[b.defId]?.storageCapacity;
      if (capacity === undefined || b.storageLimit !== 999999) continue;
      // Keep excess stock. Further deliveries wait until there is room again.
      state.buildings[id] = { ...b, storageLimit: Math.ceil(capacity * 1.1 ** (b.level - 1)) };
    }
  }
  state.mode = 'campaign';
  state.sandboxOptions = {
    unlimitedMoney: false, instantBuild: false, unlockAllTech: false, unlimitedStorage: false,
  };
  if (!Array.isArray(state.history)) {
    state.history = [];
  }
  // Ensure market covers all new expansion items while preserving existing pricing/settings
  state.market = syncMarketWithItems(state.market);

  if (!Array.isArray(state.discoveredMinerals)) {
    state.discoveredMinerals = [];
  }

  const effectiveMapSize = inferMapSizeFromStarterDims(
    state.width,
    state.height,
    state.mapSize
  );
  state.mapSize = effectiveMapSize;

  if (
    state.expansion &&
    (!state.expansion.plots || typeof state.expansion.plots !== 'object' || Array.isArray(state.expansion.plots))
  ) {
    state.expansion = buildExpansionState(effectiveMapSize);
  } else if (state.expansion && !Array.isArray(state.expansion.unlockedRegions)) {
    state.expansion.unlockedRegions = [];
  }

  const baseDims = getBaseStarterDimensions(effectiveMapSize);
  const pad = EXPANSION_RING_PAD;
  const expectedExpandedW = baseDims.width + pad * 2;
  const expectedExpandedH = baseDims.height + pad * 2;

  // Restore old cloud deltas at their original coordinates before growing the map.
  if (state.width === baseDims.width + 2 * LEGACY_RING_PAD && state.height === state.width) {
    const old = state.expansion ?? buildExpansionState(effectiveMapSize, LEGACY_RING_PAD);
    const world = generateWorld(state.seed || 'IRONVALLEY', effectiveMapSize, state.abundance || 'standard', pad, state.version ?? 1);
    const offset = pad - LEGACY_RING_PAD;
    const pollution = new Array(world.tiles.length).fill(0);
    if (isUnshiftedCorruptedSave(state)) {
      shiftStateEntities(state, pad);
      stampBuildingsOnTiles(world.tiles, world.width, world.height, state.buildings);
    } else {
      world.expansion.unlockedRegions = [...old.unlockedRegions];
      for (const plot of Object.values(world.expansion.plots)) {
        const previous = old.plots[plot.id];
        if (!previous) continue;
        plot.purchased = previous.purchased;
        plot.purchasedAtSec = previous.purchasedAtSec;
      }
      for (const [i, tile] of state.tiles.entries()) {
        const x = i % state.width + offset;
        const y = Math.floor(i / state.width) + offset;
        const index = y * world.width + x;
        pollution[index] = state.pollutionGrid?.[i] ?? 0;
        const target = world.tiles[index];
        // Retain starter terrain, mining progress and every occupied layer.
        if (!target.plotId || tile.deposit || isExpansionDeposit(target.deposit) ||
            tile.buildingId || tile.platformId || tile.bridgeBeltId || tile.undergroundBeltId ||
            tile.powerLineId || tile.waterPipeId) {
          world.tiles[index] = { ...tile, x, y };
        }
      }
      shiftStateEntities(state, offset);
    }
    state.width = world.width;
    state.height = world.height;
    state.tiles = world.tiles;
    state.expansion = world.expansion;
    state.pollutionGrid = pollution;
    state.terrainRevision = (state.terrainRevision ?? 1) + 1;
  }

  // Case 1: Legacy pre-expansion save (e.g. 48x48, 72x72, 104x104 without outer expansion ring)
  if (!state.expansion && state.width > 0 && state.height > 0 && state.width < expectedExpandedW) {
    const expandedWorld = generateWorld(
      state.seed || 'IRONVALLEY',
      effectiveMapSize,
      state.abundance || 'standard', pad, state.version ?? 1
    );

    const oldW = state.width;
    const oldH = state.height;
    const newW = expandedWorld.width;
    const newH = expandedWorld.height;

    // Preserve every existing starter tile inside the center [pad .. pad + oldW)
    for (let oy = 0; oy < oldH; oy++) {
      for (let ox = 0; ox < oldW; ox++) {
        const oldTile = state.tiles[oy * oldW + ox];
        if (!oldTile) continue;
        const nx = ox + pad;
        const ny = oy + pad;
        expandedWorld.tiles[ny * newW + nx] = {
          ...oldTile,
          x: nx,
          y: ny,
        };
      }
    }

    shiftStateEntities(state, pad);

    state.width = newW;
    state.height = newH;
    state.tiles = expandedWorld.tiles;
    state.expansion = expandedWorld.expansion;
    state.pollutionGrid = new Array(newW * newH).fill(0);
    state.terrainRevision = (state.terrainRevision ?? 1) + 1;
  } else if (!state.expansion && state.width === expectedExpandedW && state.height === expectedExpandedH) {
    state.expansion = buildExpansionState(effectiveMapSize);
  }

  // Case 3: Self-heal saves that already had expansion attached but buildings were left unshifted at [0 .. baseW)
  if (isUnshiftedCorruptedSave(state)) {
    const expandedWorld = generateWorld(
      state.seed || 'IRONVALLEY',
      effectiveMapSize,
      state.abundance || 'standard', pad, state.version ?? 1
    );
    shiftStateEntities(state, pad);
    stampBuildingsOnTiles(expandedWorld.tiles, expandedWorld.width, expandedWorld.height, state.buildings || {});
    state.width = expandedWorld.width;
    state.height = expandedWorld.height;
    state.tiles = expandedWorld.tiles;
    state.expansion = expandedWorld.expansion;
    state.pollutionGrid = new Array(expandedWorld.width * expandedWorld.height).fill(0);
    state.terrainRevision = (state.terrainRevision ?? 1) + 1;
  }

  // Ensure tile regionId & plotId annotations match expansion state
  if (state.expansion) {
    const defaultExp = buildExpansionState(effectiveMapSize);
    for (const [plotId, defPlot] of Object.entries(defaultExp.plots)) {
      if (!state.expansion.plots[plotId]) {
        state.expansion.plots[plotId] = defPlot;
      }
    }
    if (!state.expansion.unlockedRegions.includes('copper_highlands')) {
      state.expansion.unlockedRegions.unshift('copper_highlands');
    }

    for (const plot of Object.values(state.expansion.plots)) {
      for (let y = plot.y; y < plot.y + plot.h && y < state.height; y++) {
        for (let x = plot.x; x < plot.x + plot.w && x < state.width; x++) {
          const tile = state.tiles[y * state.width + x];
          if (tile) {
            tile.regionId = plot.regionId;
            tile.plotId = plot.id;
          }
        }
      }
      if (plot.purchased) {
        discoverMineralsInPlot(state, plot);
      }
    }
    if ((state.version ?? 1) < BAYS_VERSION) {
      state.tiles = state.tiles.map(tile => tile.plotId ? { ...tile } : tile);
      const seed = state.seed || 'IRONVALLEY';
      if ((state.version ?? 1) < CONNECTED_WATER_VERSION) {
        extendWater(seed, state.tiles, state.width, state.expansion);
      }
      if ((state.version ?? 1) < ISLAND_VERSION) {
        addCoast(seed, state.tiles, state.width, state.expansion);
      }
      carveBays(seed, state.tiles, state.width, state.expansion);
      state.terrainRevision = (state.terrainRevision ?? 1) + 1;
    }
  }

  // Also ensure any expansion item already present in stock/inventory marks its mineral discovered
  for (const mineral of Object.values(EXPANSION_MINERALS)) {
    const stockAmt =
      (state.globalStock?.[mineral.oreItemId] || 0) +
      (state.producedLifetime?.[mineral.oreItemId] || 0);
    if (stockAmt > 0) {
      discoverMineral(state, mineral.id);
    }
  }

  if (!state.globalStock) state.globalStock = {};
  if (!state.producedLifetime) state.producedLifetime = {};

  // Ensure existing saves receive newly added campaign directives (e.g. Directives 13-20)
  const existingMissions = Array.isArray(state.missions) ? state.missions : [];
  const existingById = new Map(existingMissions.map((m) => [m.id, m]));
  state.missions = CAMPAIGN_MISSIONS.map((def) => {
    const existing = existingById.get(def.id);
    if (existing) {
      return existing;
    }
    return {
      ...def,
      objectives: def.objectives.map((o) => ({ ...o })),
    };
  });
  const firstIncompleteIdx = state.missions.findIndex((m) => !m.completed);
  if (firstIncompleteIdx >= 0) {
    if (
      typeof state.activeMissionIndex !== 'number' ||
      state.activeMissionIndex < 0 ||
      state.activeMissionIndex >= state.missions.length ||
      state.missions[state.activeMissionIndex]?.completed
    ) {
      state.activeMissionIndex = firstIncompleteIdx;
    }
  } else if (state.missions.length > 0) {
    state.activeMissionIndex = state.missions.length - 1;
  }

  for(const building of Object.values(state.buildings||{})){
    if(building.defId==='sales_tunnel' && building.x>=state.width)
      throw new Error('Train selling tunnels are only available on the original island.');
  }
  migrateSites(state);
  state.version = EXPANSION_SAVE_VERSION;

  return state;
}

export function getExpansionMineralIdsForItem(itemId: ItemId): ExpansionDepositType | null {
  const def = ITEMS[itemId];
  if (!def) return null;
  for (const m of Object.values(EXPANSION_MINERALS)) {
    if (
      m.oreItemId === itemId ||
      m.fragmentsItemId === itemId ||
      m.concentrateItemId === itemId ||
      m.refinedItemId === itemId
    ) {
      return m.id;
    }
  }
  return null;
}
