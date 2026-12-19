import { totalStock, breakdown, gate, tickSea, add } from './maritime';
import { BUILDINGS } from '../data/buildings';
import { CAMPAIGN_MISSIONS, CHALLENGES } from '../data/campaigns';
import { EXPANSION_SAVE_VERSION } from '../data/expansions';
import {
  CONSUMER_ITEMS,
  FOOD_ITEMS,
  ITEM_LIST,
  ITEMS,
  STORE_RETAILER_ALLOWLIST,
  PREFERRED_STORE_RETAILERS,
} from '../data/items';
import { RECIPE_MAP } from '../data/recipes';
import { MAX_ERA, TECH_MAP, TECHNOLOGIES } from '../data/technologies';
import {
  AlertEntry,
  BuildingInstance,
  GameState,
  ItemId,
  MarketItemState,
  NewGameConfig,
  QuestObjective,
} from '../types/game';
import { stepCouriers } from './courier';
import { discoverMineral, isExpansionDeposit } from './landExpansion';
import { stepBeltsMotion, stepBuildingTransfers, stepLogistics } from './logistics';
import { COURIER_JOB_ID, getCourierJobCapacity } from './workforce';
import {
  detectExpansionDepositUnderFootprint,
  getMachineSpeedMultiplier,
  getRotatedFootprint,
  getTile,
  getWaterWheelTiles,
} from './placement';
import { getTilePollution, updatePollutionGrid } from './pollution';
import { updateUtilityGrids } from './powerWater';
import { findConnectedSalesTunnel, stepRailways } from './railway';
import { bumpLayoutRevision, getLayoutCache, getLayoutRevision } from './stateCache';
import { generateWorld } from './worldGen';

export const SAVE_FORMAT_VERSION = EXPANSION_SAVE_VERSION;
const FIXED_TICK_SEC = 0.2;
const FOOD_HAPPINESS_DURATION_SEC = 45;

function cloneObjectives(objs: QuestObjective[]): QuestObjective[] {
  return objs.map((o) => ({ ...o }));
}

export function createNewGameState(config: NewGameConfig): GameState {
  const world = generateWorld(config.seed, config.mapSize, config.abundance);

  const market = {} as Record<ItemId, MarketItemState>;
  for (const item of ITEM_LIST) {
    market[item.id] = {
      itemId: item.id,
      currentPrice: item.basePrice,
      supply: 0,
      demand: 10,
      autoSell: false,
      reserveQty: 20,
      soldTotal: 0,
      revenueTotal: 0,
    };
  }

  const unlockedTechs: string[] = [];
  const startEra =
    config.mode === 'challenge' && config.challengeId === 'chal_steel_rush'
      ? 3
      : config.mode === 'challenge' && config.challengeId === 'chal_freight_baron'
      ? 3
      : config.startingEra;

  if (config.sandboxOptions.unlockAllTech || startEra > 1) {
    for (const tech of TECHNOLOGIES) {
      if (config.sandboxOptions.unlockAllTech || tech.era < startEra) {
        unlockedTechs.push(tech.id);
      }
    }
  }

  const diffMult =
    config.difficulty === 'casual' ? 1.3 : config.difficulty === 'hardcore' ? 0.75 : 1.0;

  let challengeState: GameState['activeChallenge'] = null;
  let startingMoney = config.startingMoney;
  if (config.mode === 'challenge' && config.challengeId) {
    const cDef = CHALLENGES.find((c) => c.id === config.challengeId) || CHALLENGES[0];
    startingMoney = cDef.startingMoney;
    challengeState = {
      def: { ...cDef, objectives: cloneObjectives(cDef.objectives) },
      elapsedSec: 0,
      completed: false,
      failed: false,
      score: 0,
    };
  }

  const missions = CAMPAIGN_MISSIONS.map((m) => ({
    ...m,
    objectives: cloneObjectives(m.objectives),
    completed: false,
  }));

  const state: GameState = {
    version: SAVE_FORMAT_VERSION,
    saveId: `save_${Date.now()}`,
    saveName:
      config.mode === 'sandbox'
        ? `Sandbox (${config.seed})`
        : config.mode === 'challenge'
        ? challengeState?.def.title || 'Challenge'
        : `Empire (${config.seed})`,
    mode: config.mode,
    difficulty: config.difficulty,
    seed: config.seed,
    mapSize: config.mapSize,
    abundance: config.abundance,
    width: world.width,
    height: world.height,
    simTimeSec: 0,
    simSpeed: config.initialSpeed || 1,
    sandboxOptions: { ...config.sandboxOptions },
    jobPriorityOrder: [],
    tiles: world.tiles,
    buildings: {},
    trains: {},
    couriers: [],
    pollutionAvg: 0,
    terrainRevision: 1,
    economy: {
      money: Math.round(startingMoney * diffMult),
      incomePerMin: 0,
      expensesPerMin: 0,
      salesRevenuePerMin: 0,
      taxIncomePerMin: 0,
      maintenancePerMin: 0,
      wagesPerMin: 0,
      netProfitPerMin: 0,
      totalEarned: 0,
      totalSpent: 0,
    },
    population: {
      total: 4,
      housingCapacity: 4,
      employed: 1,
      jobsAvailable: 1,
      courierWorkers: 0,
      unemployed: 3,
      happiness: 75,
      health: 80,
      foodSatisfaction: 70,
      foodHappinessTimerSec: 0,
      waterSatisfaction: 80,
      goodsSatisfaction: 50,
      taxRate: 0.1,
      growthRatePerMin: 0,
    },
    utilities: {
      powerProducedMW: 0,
      powerConsumedMW: 0,
      powerEfficiency: 1,
      waterProducedL: 0,
      waterConsumedL: 0,
      waterEfficiency: 1,
    },
    logistics: {
      itemsMovedPerMin: 0,
      activeBelts: 0,
      blockedBelts: 0,
      unconnectedBuildings: 0,
      avgTransitSec: 0,
    },
    market,
    unlockedTechs,
    activeTechId: null,
    researchPoints: 0,
    researchRatePerMin: 0,
    currentEra: config.sandboxOptions.unlockAllTech ? MAX_ERA : Math.max(1, startEra),
    missions,
    activeMissionIndex: 0,
    activeChallenge: challengeState,
    tutorialStep: 0,
    tutorialDismissed: !config.enableTutorial || config.mode !== 'campaign',
    tutorialRewardedSteps: [],
    alerts: [
      {
        id: 'alert_welcome',
        type: 'info',
        message: 'Welcome to Factory Empire. Start by harvesting timber and stone.',
        simTimeSec: 0,
      },
    ],
    history: [
      {
        simTimeSec: 0,
        money: Math.round(startingMoney * diffMult),
        incomePerMin: 0,
        expensesPerMin: 0,
        netProfitPerMin: 0,
        population: 4,
        happiness: 75,
        itemsProducedPerMin: 0,
        itemsMovedPerMin: 0,
        powerProducedMW: 0,
        powerConsumedMW: 0,
      },
    ],
    globalStock: {},
    producedLifetime: {},
    expansion: world.expansion,
    discoveredMinerals: [],
    itemProdRates: {},
    itemConsRates: {},
    nextEntityNum: 1,
  };

  // Seed initial starter Small Warehouse near center with a few starting supplies
  const starterX = Math.max(2, world.startX - 1);
  const starterY = Math.max(2, world.startY - 1);
  const swId = `b_${state.nextEntityNum++}`;
  state.buildings[swId] = {
    id: swId,
    defId: 'small_warehouse',
    x: starterX,
    y: starterY,
    rotation: 0,
    level: 1,
    constructionProgress: 1,
    recipeId: null,
    craftProgress: 0,
    inputInventory: {},
    outputInventory: {},
    storageInventory: { logs: 6, planks: 4, bread: 6 },
    storageLimit: config.sandboxOptions.unlimitedStorage ? 999999 : 120,
    status: 'idle',
    efficiency: 1,
    hasPower: true,
    hasWater: true,
    assignedWorkers: 1,
    producedTotal: 0,
    producedLastMin: 0,
    consumedLastMin: 0,
    idleTicks: 0,
    activeTicks: 0,
    beltItems: [],
  };
  for (let dy = 0; dy < 2; dy++) {
    for (let dx = 0; dx < 2; dx++) {
      const t = getTile(state, starterX + dx, starterY + dy);
      if (t) {
        t.buildingId = swId;
        if (t.biome === 'water') t.biome = 'grassland';
      }
    }
  }

  // Seed initial starter Small Cottage right next to the Small Warehouse so all 4 starting workers have a home
  const homeX = Math.min(world.width - 2, starterX + 2);
  const homeY = starterY;
  const homeId = `b_${state.nextEntityNum++}`;
  state.buildings[homeId] = {
    id: homeId,
    defId: 'small_house',
    x: homeX,
    y: homeY,
    rotation: 0,
    level: 1,
    constructionProgress: 1,
    recipeId: null,
    craftProgress: 0,
    inputInventory: {},
    outputInventory: {},
    storageInventory: {},
    storageLimit: 0,
    status: 'running',
    efficiency: 1,
    hasPower: true,
    hasWater: false,
    assignedWorkers: 0,
    assignedResidents: 4,
    effectiveHousingCapacity: 4,
    producedTotal: 0,
    producedLastMin: 0,
    consumedLastMin: 0,
    idleTicks: 0,
    activeTicks: 0,
    beltItems: [],
  };
  const homeTile = getTile(state, homeX, homeY);
  if (homeTile) {
    homeTile.buildingId = homeId;
    if (homeTile.biome === 'water') homeTile.biome = 'grassland';
    homeTile.deposit = undefined;
    homeTile.depositAmount = 0;
  }

  recomputeGlobalStock(state);
  syncBuildingStaffAndHousing(state);
  return state;
}

export function pushAlert(
  state: GameState,
  type: AlertEntry['type'],
  message: string,
  extra?: { buildingId?: string; x?: number; y?: number }
): void {
  // Avoid spamming identical alert within 15s
  const recent = state.alerts.find(
    (a) => a.message === message && state.simTimeSec - a.simTimeSec < 15
  );
  if (recent) return;

  state.alerts.unshift({
    id: `al_${Math.floor(state.simTimeSec * 10)}_${Math.random().toString(36).slice(2, 5)}`,
    type,
    message,
    simTimeSec: state.simTimeSec,
    ...extra,
  });
  if (state.alerts.length > 25) state.alerts.length = 25;
}

export function recomputeGlobalStock(state: GameState): void {
  const stock: Partial<Record<ItemId, number>> = {};
  for (const b of getLayoutCache(state).all) {
    const storage = b.storageInventory;
    for (const k in storage) {
      const v = storage[k as ItemId] || 0;
      if (v > 0) stock[k as ItemId] = (stock[k as ItemId] || 0) + v;
    }
    const output = b.outputInventory;
    for (const k in output) {
      const v = output[k as ItemId] || 0;
      if (v > 0) stock[k as ItemId] = (stock[k as ItemId] || 0) + v;
    }
  }
  totalStock(state,stock);
  state.globalStock = stock;
}

export function getSellableMarketStock(state: GameState, itemId: ItemId): number {
  const allowedRetailers = STORE_RETAILER_ALLOWLIST[itemId];
  if (!allowedRetailers) {
    return breakdown(state,itemId).home;
  }
  if (Math.floor(state.population.total) < 1) {
    return 0;
  }
  let total = 0;
  for (const b of getLayoutCache(state).completedNonInfra) {
    if (!allowedRetailers.includes(b.defId)) continue;
    total += b.storageInventory[itemId] || 0;
  }
  return total;
}

export function sellItemFromMarket(
  state: GameState,
  itemId: ItemId,
  qtyToSell: number,
  sourceBuildingId?: string,
  skipRecompute = false
): { sold: number; revenue: number } {
  if (qtyToSell <= 0) return { sold: 0, revenue: 0 };
  const allowedRetailers = STORE_RETAILER_ALLOWLIST[itemId];
  if (allowedRetailers && Math.floor(state.population.total) < 1) {
    return { sold: 0, revenue: 0 };
  }

  let remaining = qtyToSell;
  let sold = 0;

  const pullFromBuilding = (b: BuildingInstance) => {
    if (remaining <= 0 || b.constructionProgress < 1) return;
    const def = BUILDINGS[b.defId];
    if (!def || def.isBelt) return;
    if (allowedRetailers && !allowedRetailers.includes(b.defId)) return;

    const inventories = allowedRetailers
      ? [b.storageInventory]
      : [b.storageInventory, b.outputInventory];
    for (const inv of inventories) {
      if (remaining <= 0) break;
      const avail = inv[itemId] || 0;
      if (avail > 0) {
        const take = Math.min(avail, remaining);
        inv[itemId] = avail - take;
        if (inv[itemId]! <= 0) delete inv[itemId];
        sold += take;
        remaining -= take;
      }
    }
  };

  if (sourceBuildingId) {
    const target = state.buildings[sourceBuildingId];
    if (target) pullFromBuilding(target);
  } else {
    for (const b of getLayoutCache(state).completedNonInfra) {
      if (remaining <= 0) break;
      pullFromBuilding(b);
    }
  }

  if (!sourceBuildingId && !allowedRetailers && state.maritime && remaining > 0) {
    const n=Math.min(remaining,state.maritime.home[itemId]||0);
    add(state.maritime.home,itemId,-n);
    sold+=n;
  }
  if (sold > 0) {
    const m = state.market[itemId];
    const price = m ? m.currentPrice : ITEMS[itemId].basePrice;
    const revenue = Math.round(sold * price * 100) / 100;
    state.economy.money += revenue;
    state.economy.totalEarned += revenue;
    if (m) {
      m.supply += sold;
      m.soldTotal += sold;
      m.revenueTotal += revenue;
    }
    if (!skipRecompute) recomputeGlobalStock(state);
    return { sold, revenue };
  }

  return { sold: 0, revenue: 0 };
}

function getInventoryCount(inv: Partial<Record<ItemId, number>>): number {
  let total = 0;
  for (const k in inv) {
    total += inv[k as ItemId] || 0;
  }
  return total;
}

function findNearestDepositTile(state: GameState, b: BuildingInstance, allowedTypes: string[]) {
  const def = BUILDINGS[b.defId];
  const { w, h } = getRotatedFootprint(def, b.rotation);
  for (let dy = -1; dy <= h; dy++) {
    for (let dx = -1; dx <= w; dx++) {
      const t = getTile(state, b.x + dx, b.y + dy);
      if (t && t.deposit && allowedTypes.includes(t.deposit) && t.depositAmount > 0) {
        return t;
      }
    }
  }
  return null;
}

function findFootprintExpansionDepositTile(state: GameState, b: BuildingInstance) {
  const def = BUILDINGS[b.defId];
  const { w, h } = getRotatedFootprint(def, b.rotation);
  const preferred = b.boundDeposit || detectExpansionDepositUnderFootprint(state, b.x, b.y, w, h);
  let fallback = null;
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const t = getTile(state, b.x + dx, b.y + dy);
      if (t && isExpansionDeposit(t.deposit) && t.depositAmount > 0) {
        if (!preferred || t.deposit === preferred) {
          return t;
        }
        if (!fallback) fallback = t;
      }
    }
  }
  return fallback;
}

const BASE_PIONEER_CAMP_CAPACITY = 4;

function getBuildingNumericId(id: string): number {
  const num = Number(id.split('_')[1]);
  return Number.isFinite(num) ? num : 0;
}

function getWorkplacePriority(def: (typeof BUILDINGS)[string]): number {
  if ((def.powerOutputMW && def.powerOutputMW > 0) || (def.waterOutputL && def.waterOutputL > 0)) {
    return 0; // Utilities first
  }
  if (def.category === 'extraction' || def.category === 'agriculture') {
    return 1; // Raw resources & food
  }
  if (def.category === 'processing' || def.category === 'manufacturing' || def.category === 'commercial') {
    return 2; // Factories & retail
  }
  return 3; // Storage, transport, research, civic
}

export function getJobPriorityOrder(
  state: Pick<GameState, 'jobPriorityOrder'>,
  jobDefIds: readonly string[]
): string[] {
  const activeJobTypes = [...new Set(jobDefIds)].filter(
    (defId) =>
      defId === COURIER_JOB_ID || (BUILDINGS[defId]?.workersRequired || 0) > 0
  );
  const activeSet = new Set(activeJobTypes);
  const ordered: string[] = [];
  for (const defId of state.jobPriorityOrder || []) {
    if (activeSet.has(defId) && !ordered.includes(defId)) ordered.push(defId);
  }

  const remaining = activeJobTypes.filter((defId) => !ordered.includes(defId));
  remaining.sort(
    (a, b) =>
      (a === COURIER_JOB_ID ? 4 : getWorkplacePriority(BUILDINGS[a])) -
        (b === COURIER_JOB_ID ? 4 : getWorkplacePriority(BUILDINGS[b])) ||
      a.localeCompare(b)
  );
  return [...ordered, ...remaining];
}

export function syncBuildingStaffAndHousing(state: GameState): void {
  const allBuildings = getLayoutCache(state).all;
  const houses: { b: BuildingInstance; cap: number }[] = [];
  const workplaces: { b: BuildingInstance; req: number }[] = [];

  let builtHousingCapacity = 0;
  let jobsAvailable = 0;

  for (const b of allBuildings) {
    const def = BUILDINGS[b.defId];
    if (!def || b.constructionProgress < 1) {
      b.assignedWorkers = 0;
      b.assignedResidents = 0;
      b.effectiveHousingCapacity = 0;
      delete b.residentWorkAssignments;
      continue;
    }

    if (def.housingCapacity && def.housingCapacity > 0) {
      const effCap = def.housingCapacity;
      b.effectiveHousingCapacity = effCap;
      b.assignedResidents = 0;
      b.residentWorkAssignments = {};
      builtHousingCapacity += effCap;
      houses.push({ b, cap: effCap });
    } else {
      b.assignedResidents = 0;
      b.effectiveHousingCapacity = 0;
      delete b.residentWorkAssignments;
    }

    if (def.workersRequired > 0) {
      jobsAvailable += def.workersRequired;
      workplaces.push({ b, req: def.workersRequired });
    } else {
      b.assignedWorkers = 0;
    }
  }

  // Only use starter camp fallback when 0 houses exist; once houses are built, all residents live in actual houses
  const housingCapacity =
    houses.length > 0 ? builtHousingCapacity : BASE_PIONEER_CAMP_CAPACITY;

  const pop = state.population;
  pop.housingCapacity = housingCapacity;
  const residents = Math.min(housingCapacity, Math.floor(pop.total));
  const courierJobCapacity = getCourierJobCapacity(pop.total);
  jobsAvailable += courierJobCapacity;

  // Fill houses strictly step-by-step in build order: no new house starts filling until the previous one is full
  if (houses.length > 0) {
    houses.sort((a, b) => getBuildingNumericId(a.b.id) - getBuildingNumericId(b.b.id));
    let remainingResidents = residents;
    for (const h of houses) {
      const fill = Math.min(h.cap, remainingResidents);
      h.b.assignedResidents = fill;
      remainingResidents -= fill;
    }
  }

  // Fill higher-priority job types first, grouping workers by building type priority.
  const totalEmployed = Math.min(residents, jobsAvailable);
  pop.jobsAvailable = jobsAvailable;
  const workplaceGroups = new Map<
    string,
    { defId: string; required: number; workplaces: typeof workplaces; assigned: number }
  >();
  for (const workplace of workplaces) {
    let group = workplaceGroups.get(workplace.b.defId);
    if (!group) {
      group = { defId: workplace.b.defId, required: 0, workplaces: [], assigned: 0 };
      workplaceGroups.set(workplace.b.defId, group);
    }
    group.required += workplace.req;
    group.workplaces.push(workplace);
  }
  workplaceGroups.set(COURIER_JOB_ID, {
    defId: COURIER_JOB_ID,
    required: courierJobCapacity,
    workplaces: [],
    assigned: 0,
  });
  const jobTypeOrder = getJobPriorityOrder(state, [...workplaceGroups.keys()]);
  const orderedJobGroups = jobTypeOrder.map((defId) => workplaceGroups.get(defId)!);
  let remainingWorkers = totalEmployed;
  pop.courierWorkers = 0;
  for (const group of orderedJobGroups) {
    group.assigned = Math.min(group.required, remainingWorkers);
    remainingWorkers -= group.assigned;
    if (group.defId === COURIER_JOB_ID) {
      pop.courierWorkers = group.assigned;
      continue;
    }
    let workersForType = group.assigned;
    for (const workplace of group.workplaces.sort(
      (a, b) => getBuildingNumericId(a.b.id) - getBuildingNumericId(b.b.id)
    )) {
      workplace.b.assignedWorkers = Math.min(workplace.req, workersForType);
      workersForType -= workplace.b.assignedWorkers;
    }
  }

  const actuallyEmployed = totalEmployed - remainingWorkers;
  pop.employed = actuallyEmployed;
  pop.unemployed = Math.max(0, residents - actuallyEmployed);

  const residentCapacity = houses.map((house) => ({
    b: house.b,
    remaining: house.b.assignedResidents ?? 0,
  }));
  const assignHouseholdWorkers = (workplaceId: string, count: number) => {
    let remaining = count;
    for (const household of residentCapacity) {
      if (remaining <= 0) break;
      const assigned = Math.min(household.remaining, remaining);
      if (assigned <= 0) continue;
      household.b.residentWorkAssignments![workplaceId] = assigned;
      household.remaining -= assigned;
      remaining -= assigned;
    }
  };
  for (const group of orderedJobGroups) {
    if (group.defId === COURIER_JOB_ID) {
      assignHouseholdWorkers(COURIER_JOB_ID, group.assigned);
      continue;
    }
    for (const workplace of group.workplaces) {
      assignHouseholdWorkers(workplace.b.id, workplace.b.assignedWorkers || 0);
    }
  }
}

function updatePopulationAndServices(
  state: GameState,
  dtSec: number,
  acc?: SimRuntimeAcc
): {
  retailSales: number;
  taxIncome: number;
} {
  const layoutCache = getLayoutCache(state);
  const completed = layoutCache.completedNonInfra;
  let builtHousingCapacity = 0;
  let houseCount = 0;
  let jobsAvailable = 0;
  let housesWithWater = 0;
  let hasCommercial = false;
  let housePollutionTotal = 0;

  const serviceCovered = {
    health: 0,
    fire: 0,
    admin: 0,
  };

  // Households buy from nearby stores first, with warehouses as a food reserve.
  const pop = state.population;
  const foodNeedPerSec = Math.max(0.02, pop.total * 0.015);
  const prevMealStep = Math.floor(Math.max(0, state.simTimeSec - dtSec) * foodNeedPerSec);
  const currMealStep = Math.floor(state.simTimeSec * foodNeedPerSec);
  const mealsDue = Math.max(0, currMealStep - prevMealStep);
  let foodSupplied = 0;
  let retailSales = 0;
  let goodsDemandMet = 0;
  const nonFoodGoods: ItemId[] = ['furniture', 'clothing', 'electronics'];
  const foodRetailers: {
    building: BuildingInstance;
    centerX: number;
    centerY: number;
  }[] = [];
  const backupFoodStores: BuildingInstance[] = [];
  const households: {
    building: BuildingInstance;
    firstResident: number;
    lastResident: number;
    stores: BuildingInstance[];
  }[] = [];
  const goodsChance = 0.08 * dtSec * Math.max(1, pop.total / 15);

  for (const b of completed) {
    const def = BUILDINGS[b.defId];
    if (!def) continue;

    if (def.housingCapacity && def.housingCapacity > 0) {
      builtHousingCapacity += def.housingCapacity;
      houseCount++;
      if (def.waterDemandL === 0 || b.hasWater) housesWithWater++;
      housePollutionTotal += getTilePollution(state, b.x, b.y);
      const residents = Math.max(0, Math.floor(b.assignedResidents || 0));
      if (residents > 0) {
        households.push({
          building: b,
          firstResident: 0,
          lastResident: residents,
          stores: [],
        });
      }
    }
    if (def.workersRequired > 0) {
      jobsAvailable += def.workersRequired;
    }
    if (def.serviceType === 'health') serviceCovered.health++;
    else if (def.serviceType === 'fire') serviceCovered.fire++;
    else if (def.serviceType === 'admin') serviceCovered.admin++;

    if (def.category === 'commercial') {
      hasCommercial = true;
      if (FOOD_ITEMS.some((food) => def.commercialGoods?.includes(food))) {
        const { w, h } = getRotatedFootprint(def, b.rotation);
        foodRetailers.push({
          building: b,
          centerX: b.x + (w - 1) * 0.5,
          centerY: b.y + (h - 1) * 0.5,
        });
      }
      if (Math.floor(pop.total) >= 1) {
        for (const g of nonFoodGoods) {
          if (!def.commercialGoods?.includes(g)) continue;
          const allowedRetailers = STORE_RETAILER_ALLOWLIST[g];
          if (allowedRetailers && !allowedRetailers.includes(b.defId)) continue;
          const avail = b.storageInventory[g] || 0;
          if (avail > 0 && Math.random() < goodsChance) {
            b.storageInventory[g] = avail - 1;
            if (b.storageInventory[g]! <= 0) delete b.storageInventory[g];
            retailSales += (state.market[g]?.currentPrice || 45) * 1.15;
            goodsDemandMet++;
          }
        }
      }
    } else if (def.category === 'storage') {
      backupFoodStores.push(b);
    }
  }

  households.sort(
    (a, b) => getBuildingNumericId(a.building.id) - getBuildingNumericId(b.building.id)
  );
  let nextResident = 0;
  for (const household of households) {
    const residentCount = household.lastResident;
    household.firstResident = nextResident;
    household.lastResident = nextResident + residentCount;
    nextResident += residentCount;

    const building = household.building;
    let cachedStores = layoutCache.householdFoodStores.get(building.id);
    if (!cachedStores) {
      const def = BUILDINGS[building.defId];
      if (!def) continue;
      const { w, h } = getRotatedFootprint(def, building.rotation);
      const centerX = building.x + (w - 1) * 0.5;
      const centerY = building.y + (h - 1) * 0.5;
      const inRange: { building: BuildingInstance; distSq: number }[] = [];
      for (const fr of foodRetailers) {
        const storeDef = BUILDINGS[fr.building.defId];
        if (storeDef?.serviceRadius === undefined) continue;
        const dx = centerX - fr.centerX;
        const dy = centerY - fr.centerY;
        const distSq = dx * dx + dy * dy;
        if (distSq <= storeDef.serviceRadius * storeDef.serviceRadius) {
          inRange.push({ building: fr.building, distSq });
        }
      }
      if (inRange.length > 1) {
        inRange.sort((a, b) => a.distSq - b.distSq);
      }
      cachedStores = inRange.map((entry) => entry.building);
      layoutCache.householdFoodStores.set(building.id, cachedStores);
    }
    household.stores = cachedStores;
  }

  const hasFoodStock = (store: BuildingInstance): boolean => {
    const storeDef = BUILDINGS[store.defId];
    return FOOD_ITEMS.some(
      (food) =>
        (storeDef?.category === 'storage' || storeDef?.commercialGoods?.includes(food)) &&
        (store.storageInventory[food] || 0) > 0
    );
  };
  const backupFoodAvailable = backupFoodStores.some(hasFoodStock);
  const residentsWithFoodAccess = households.reduce(
    (total, household) =>
      total +
      (household.stores.some(hasFoodStock) || backupFoodAvailable
        ? household.lastResident - household.firstResident
        : 0),
    0
  );
  const foodAccessRatio =
    houseCount === 0
      ? foodRetailers.some(({ building }) => hasFoodStock(building)) || backupFoodAvailable
        ? 1
        : 0
      : residentsWithFoodAccess / Math.max(1, nextResident);

  const totalResidents = Math.max(1, Math.floor(pop.total));
  const consumeRetailFood = (store: BuildingInstance, food: ItemId): void => {
    store.storageInventory[food] = (store.storageInventory[food] || 0) - 1;
    if (store.storageInventory[food]! <= 0) delete store.storageInventory[food];
    foodSupplied++;
    retailSales += (state.market[food]?.currentPrice || 20) * 1.1;
  };

  for (let mealStep = prevMealStep; mealStep < currMealStep; mealStep++) {
    const residentIndex = mealStep % totalResidents;
    const household = households.find(
      (candidate) =>
        residentIndex >= candidate.firstResident && residentIndex < candidate.lastResident
    );
    const stores =
      household?.stores ?? (houseCount === 0 ? foodRetailers.map(({ building }) => building) : []);

    let supplied = false;
    for (const food of FOOD_ITEMS) {
      const preferredRetailer = PREFERRED_STORE_RETAILERS[food];
      if (!preferredRetailer) continue;
      const preferredStore = stores.find(
        (store) =>
          store.defId === preferredRetailer && (store.storageInventory[food] || 0) > 0
      );
      if (!preferredStore) continue;

      consumeRetailFood(preferredStore, food);
      supplied = true;
      break;
    }

    for (const store of stores) {
      if (supplied) break;
      const storeDef = BUILDINGS[store.defId];
      const food = FOOD_ITEMS.find(
        (itemId) =>
          storeDef?.commercialGoods?.includes(itemId) &&
          (!STORE_RETAILER_ALLOWLIST[itemId] ||
            STORE_RETAILER_ALLOWLIST[itemId]!.includes(store.defId)) &&
          (store.storageInventory[itemId] || 0) > 0
      );
      if (!food) continue;

      consumeRetailFood(store, food);
      supplied = true;
      break;
    }

    if (!supplied) {
      for (const store of backupFoodStores) {
        const food = FOOD_ITEMS.find((itemId) => (store.storageInventory[itemId] || 0) > 0);
        if (!food) continue;

        store.storageInventory[food] = (store.storageInventory[food] || 0) - 1;
        if (store.storageInventory[food]! <= 0) delete store.storageInventory[food];
        foodSupplied++;
        break;
      }
    }
  }

  const previousFoodHappinessTimer = Number.isFinite(pop.foodHappinessTimerSec)
    ? Math.max(0, pop.foodHappinessTimerSec || 0)
    : 0;
  pop.foodHappinessTimerSec =
    foodSupplied > 0
      ? FOOD_HAPPINESS_DURATION_SEC
      : Math.max(0, previousFoodHappinessTimer - dtSec);

  const mealCoverage = mealsDue > 0 ? foodSupplied / mealsDue : foodAccessRatio;
  const targetFoodSat = Math.max(0, Math.min(100, Math.min(foodAccessRatio, mealCoverage) * 100));
  const housingCapacity =
    houseCount > 0 ? builtHousingCapacity : BASE_PIONEER_CAMP_CAPACITY;

  pop.foodSatisfaction = Math.min(
    100,
    pop.foodSatisfaction + (targetFoodSat - pop.foodSatisfaction) * 0.15
  );

  const targetWaterSat =
    houseCount === 0 ? 85 : Math.round((housesWithWater / houseCount) * 100 * state.utilities.waterEfficiency);
  pop.waterSatisfaction = Math.min(100, pop.waterSatisfaction + (targetWaterSat - pop.waterSatisfaction) * 0.2);

  const targetGoodsSat = Math.min(
    100,
    40 + goodsDemandMet * 12 + (hasCommercial ? 20 : 0)
  );
  pop.goodsSatisfaction = Math.min(100, pop.goodsSatisfaction + (targetGoodsSat - pop.goodsSatisfaction) * 0.05);

  const employmentRatio = jobsAvailable === 0 ? 1 : Math.min(1, pop.total / jobsAvailable);
  const serviceBonus = Math.min(20, serviceCovered.health * 7 + serviceCovered.fire * 5 + serviceCovered.admin * 6);
  const taxPenalty = Math.max(0, (pop.taxRate - 0.1) * 120);
  const effectiveFoodSatisfaction =
    pop.foodHappinessTimerSec > 0 ? Math.max(pop.foodSatisfaction, 80) : pop.foodSatisfaction;

  const avgHousePollution =
    houseCount > 0 ? housePollutionTotal / houseCount : state.pollutionAvg || 0;
  const pollutionHealthPenalty = Math.round(avgHousePollution * 0.35);
  const pollutionHappinessPenalty = avgHousePollution * 0.18;

  pop.health = Math.max(
    15,
    Math.min(
      100,
      Math.round(55 + pop.waterSatisfaction * 0.25 + serviceCovered.health * 12 - pollutionHealthPenalty)
    )
  );

  const foodHappinessCap = 20 + effectiveFoodSatisfaction * 0.8;
  const targetHappiness = Math.max(
    10,
    Math.min(
      foodHappinessCap,
      effectiveFoodSatisfaction * 0.35 +
        pop.waterSatisfaction * 0.25 +
        pop.goodsSatisfaction * 0.15 +
        employmentRatio * 15 +
        serviceBonus -
        taxPenalty -
        pollutionHappinessPenalty
    )
  );
  pop.happiness = Math.round((pop.happiness + (targetHappiness - pop.happiness) * 0.1) * 10) / 10;

  // Population growth (immigration into available housing) or decline
  let growthPerMin = 0;
  if (pop.total < housingCapacity) {
    if (pop.happiness >= 50 && pop.foodSatisfaction >= 40) {
      growthPerMin =
        Math.min(9, Math.max(2.5, (housingCapacity - pop.total) * 0.65)) *
        (0.6 + 0.4 * (pop.happiness / 100));
    } else if (pop.happiness >= 25) {
      growthPerMin = Math.min(3, Math.max(1.2, (housingCapacity - pop.total) * 0.3));
    }
  } else if (pop.foodSatisfaction < 20 && pop.happiness < 20) {
    growthPerMin = -1.5;
  }

  pop.growthRatePerMin = Math.round(growthPerMin * 10) / 10;
  const exactPop = Math.max(2, Math.min(housingCapacity, pop.total + (growthPerMin / 60) * dtSec));
  pop.total = Math.round(exactPop * 100) / 100;

  const popFloor = Math.floor(pop.total);
  const layoutRev = getLayoutRevision(state);
  if (!acc || popFloor !== acc.lastStaffPopFloor || layoutRev !== acc.lastStaffRev) {
    syncBuildingStaffAndHousing(state);
    if (acc) {
      acc.lastStaffPopFloor = popFloor;
      acc.lastStaffRev = layoutRev;
    }
  }

  const adminMult = 1 + Math.min(0.35, serviceCovered.admin * 0.12);
  const happinessMultiplier = 0.5 + pop.happiness / 100;
  const taxIncome =
    popFloor * pop.taxRate * 1.8 * adminMult * happinessMultiplier * (dtSec / 60);

  return { retailSales, taxIncome };
}

function evaluateQuestsAndChallenges(state: GameState): void {
  const completedBuildings = getLayoutCache(state).completedNonInfra;
  const countBuildings = (defId: string) => {
    let n = 0;
    for (const b of completedBuildings) {
      if (b.defId === defId) n++;
    }
    return n;
  };

  const updateObj = (obj: QuestObjective) => {
    switch (obj.type) {
      case 'collect': {
        const id = obj.targetId as ItemId;
        obj.currentQty = Math.max(obj.currentQty, state.globalStock[id] || 0, state.producedLifetime[id] || 0);
        break;
      }
      case 'produce': {
        const id = obj.targetId as ItemId;
        obj.currentQty = state.producedLifetime[id] || 0;
        break;
      }
      case 'build': {
        if (obj.targetId) obj.currentQty = countBuildings(obj.targetId);
        break;
      }
      case 'population': {
        obj.currentQty = Math.floor(state.population.total);
        break;
      }
      case 'money': {
        obj.currentQty = Math.floor(state.economy.money);
        break;
      }
      case 'research': {
        obj.currentQty = obj.targetId && state.unlockedTechs.includes(obj.targetId) ? 1 : 0;
        break;
      }
      case 'power': {
        obj.currentQty = Math.floor(state.utilities.powerProducedMW);
        break;
      }
      case 'rail': {
        const trains = Object.values(state.trains);
        obj.currentQty = state.mode === 'challenge'
          ? trains.filter((train) => {
              const station = train.homeStationId && state.buildings[train.homeStationId];
              return station && train.cyclePhase !== 'no_track' &&
                findConnectedSalesTunnel(state, station, train.targetTunnelId);
            }).length
          : trains.length;
        break;
      }
      case 'era': {
        obj.currentQty = state.currentEra;
        break;
      }
    }
    obj.completed = obj.currentQty >= obj.targetQty;
  };

  if (state.mode === 'campaign' && state.missions.length > 0) {
    while (
      state.activeMissionIndex < state.missions.length - 1 &&
      state.missions[state.activeMissionIndex]?.completed
    ) {
      state.activeMissionIndex++;
    }
    if (state.activeMissionIndex < state.missions.length) {
      const mission = state.missions[state.activeMissionIndex];
      if (!mission.completed) {
        for (const o of mission.objectives) updateObj(o);
        if (mission.objectives.every((o) => o.completed)) {
          mission.completed = true;
          state.economy.money += mission.rewardMoney;
          state.economy.totalEarned += mission.rewardMoney;
          state.researchPoints += mission.rewardRP;
          pushAlert(
            state,
            'success',
            `Mission ${mission.number} Complete: ${mission.title}! +$${mission.rewardMoney} & +${mission.rewardRP} RP`
          );
          if (state.activeMissionIndex < state.missions.length - 1) {
            state.activeMissionIndex++;
          }
        }
      }
    }
  }

  if (state.mode === 'challenge' && state.activeChallenge && !state.activeChallenge.completed && !state.activeChallenge.failed) {
    const ch = state.activeChallenge;
    if (ch.def.timeLimitSec > 0 && ch.elapsedSec + 1e-9 >= ch.def.timeLimitSec) {
      ch.failed = true;
      pushAlert(state, 'error', `Challenge Time Expired: ${ch.def.title}`);
      return;
    }
    for (const o of ch.def.objectives) updateObj(o);
    if (ch.def.objectives.every((o) => o.completed)) {
      ch.completed = true;
      const timeBonus = ch.def.timeLimitSec > 0 ? Math.max(0, ch.def.timeLimitSec - ch.elapsedSec) * 5 : 500;
      ch.score = Math.round(1000 + timeBonus + state.economy.money * 0.1);
      pushAlert(state, 'success', `Challenge Completed: ${ch.def.title} (Score: ${ch.score})`);
    }
  }
}

interface SimRuntimeAcc {
  macroAccumSimSec: number;
  lastPollTime: number;
  lastPollBuildingCount: number;
  lastUtilTime: number;
  lastUtilSig: string;
  lastMarketSec: number;
  lastStaffPopFloor: number;
  lastStaffRev: number;
  pendingMovedCount: number;
  pendingTransitSamples: number[];
  lastActiveBelts: number;
  lastBlockedCount: number;
}

const runtimeAccMap = new WeakMap<GameState, SimRuntimeAcc>();

function getRuntimeAcc(state: GameState): SimRuntimeAcc {
  let acc = runtimeAccMap.get(state);
  if (!acc) {
    acc = {
      macroAccumSimSec: 0,
      lastPollTime: -10,
      lastPollBuildingCount: -1,
      lastUtilTime: -10,
      lastUtilSig: '',
      lastMarketSec: Math.floor(state.simTimeSec),
      lastStaffPopFloor: -1,
      lastStaffRev: -1,
      pendingMovedCount: 0,
      pendingTransitSamples: [],
      lastActiveBelts: state.logistics?.activeBelts || 0,
      lastBlockedCount: state.logistics?.blockedBelts || 0,
    };
    runtimeAccMap.set(state, acc);
  }
  return acc;
}

function advanceConstructionProgress(state: GameState, allBuildings: BuildingInstance[], dtSec: number): number {
  let completedCount = 0;
  let newlyCompleted = false;
  for (const b of allBuildings) {
    if (b.constructionProgress < 1) {
      const def = BUILDINGS[b.defId];
      const buildTime = Math.max(0.5, def?.buildTimeSec || 2);
      b.constructionProgress = Math.min(1, b.constructionProgress + dtSec / buildTime);
      if (b.constructionProgress >= 1) {
        b.status = 'idle';
        newlyCompleted = true;
      } else {
        b.status = 'constructing';
      }
    }
    if (b.constructionProgress >= 1) {
      completedCount++;
    }
  }
  if (newlyCompleted) {
    bumpLayoutRevision(state);
  }
  return completedCount;
}

export function stepSimulation(state: GameState, dtSec: number): void {
  if (state.simSpeed <= 0 || dtSec <= 0) return;

  const totalSimDt = dtSec * state.simSpeed;
  const subSteps = Math.max(1, Math.min(40, Math.ceil(totalSimDt / FIXED_TICK_SEC)));
  const stepDt = totalSimDt / subSteps;

  for (let s = 0; s < subSteps; s++) {
    stepEconomyAndProductionTick(state, stepDt, false);
  }
}

export function stepRealtimeSimulation(state: GameState, realDtSec: number): void {
  if (state.simSpeed <= 0 || realDtSec <= 0) return;

  const acc = getRuntimeAcc(state);
  let remaining = Math.min(0.08, realDtSec) * Math.min(8, state.simSpeed);
  // Advance the clock and motion only as far as the next economy tick.
  while (remaining > 0) {
    const dt = Math.min(remaining, FIXED_TICK_SEC - acc.macroAccumSimSec);
    advanceRealtimeMotion(state, acc, dt);
    remaining -= dt;
    acc.macroAccumSimSec += dt;
    if (acc.macroAccumSimSec >= FIXED_TICK_SEC - 1e-9) {
      acc.macroAccumSimSec = 0;
      stepEconomyAndProductionTick(state, FIXED_TICK_SEC, true, acc);
    }
  }
}

function advanceRealtimeMotion(state: GameState, acc: SimRuntimeAcc, totalSimDt: number): void {
  const clampedRealDt = totalSimDt / state.simSpeed;
  state.simTimeSec += totalSimDt;
  if (state.activeChallenge && !state.activeChallenge.completed && !state.activeChallenge.failed) {
    state.activeChallenge.elapsedSec += totalSimDt;
  }

  const allBuildings = getLayoutCache(state).all;
  advanceConstructionProgress(state, allBuildings, totalSimDt);

  const currentTick = Math.floor(state.simTimeSec * 10);
  const motionSubSteps = Math.max(1, Math.min(4, Math.ceil(totalSimDt / 0.065)));
  const motionDt = totalSimDt / motionSubSteps;

  for (let s = 0; s < motionSubSteps; s++) {
    const beltRes = stepBeltsMotion(state, motionDt, currentTick);
    const courierRes = stepCouriers(state, motionDt, currentTick, false);
    stepRailways(state, motionDt);

    acc.pendingMovedCount += beltRes.movedCount + courierRes.movedCount;
    acc.lastActiveBelts = beltRes.activeBelts;
    acc.lastBlockedCount = beltRes.blockedCount;
    if (beltRes.transitSamples.length > 0 && acc.pendingTransitSamples.length < 64) {
      for (const sample of beltRes.transitSamples) {
        acc.pendingTransitSamples.push(sample);
        if (acc.pendingTransitSamples.length >= 64) break;
      }
    }
  }

  if (state.floatingTexts && state.floatingTexts.length > 0) {
    for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
      state.floatingTexts[i].ageSec += clampedRealDt;
      if (state.floatingTexts[i].ageSec >= state.floatingTexts[i].durationSec) {
        state.floatingTexts.splice(i, 1);
      }
    }
  }
}

function stepEconomyAndProductionTick(
  state: GameState,
  dtSec: number,
  realtimeMode: boolean,
  existingAcc?: SimRuntimeAcc
): void {
  const acc = existingAcc || getRuntimeAcc(state);

  if (!realtimeMode) {
    state.simTimeSec += dtSec;
    if (state.activeChallenge && !state.activeChallenge.completed && !state.activeChallenge.failed) {
      state.activeChallenge.elapsedSec += dtSec;
    }
  }

  const currentTick = Math.floor(state.simTimeSec * 10);
  const layoutCache = getLayoutCache(state);
  const allBuildings = layoutCache.all;

  // 1. Construction progress
  let completedCount = 0;
  if (!realtimeMode) {
    completedCount = advanceConstructionProgress(state, allBuildings, dtSec);
  } else {
    for (const b of allBuildings) {
      if (b.constructionProgress >= 1) completedCount++;
    }
  }

  // 2. Utility Grids (Power & Water) & Pollution Grid (throttled unless layout/levels change)
  let levelSum = 0;
  for (const b of allBuildings) levelSum += b.level || 1;
  const utilSig = `${allBuildings.length}:${completedCount}:${levelSum}`;
  if (utilSig !== acc.lastUtilSig || Math.abs(state.simTimeSec - acc.lastUtilTime) >= 1.5) {
    updateUtilityGrids(state);
    acc.lastUtilSig = utilSig;
    acc.lastUtilTime = state.simTimeSec;
  }
  if (
    allBuildings.length !== acc.lastPollBuildingCount ||
    Math.abs(state.simTimeSec - acc.lastPollTime) >= 1.0
  ) {
    updatePollutionGrid(state);
    acc.lastPollBuildingCount = allBuildings.length;
    acc.lastPollTime = state.simTimeSec;
  }

  // 3. Population & Services (also syncs exact assignedWorkers & assignedResidents)
  const { retailSales, taxIncome } = updatePopulationAndServices(state, dtSec, acc);

  // Global tech efficiency bonus
  let techBonus = 0;
  for (const tid of state.unlockedTechs) {
    const t = TECH_MAP[tid];
    if (t?.efficiencyBonus) techBonus += t.efficiencyBonus;
  }

  const maintenanceShops = layoutCache.maintenanceShops;

  // 4. Production & Extraction
  let totalUpkeep = 0;
  let totalWages = 0;
  let researchPerMin = 0;
  let itemsProducedTick = 0;
  const producedItemsTick: Partial<Record<ItemId, number>> = {};
  const consumedItemsTick: Partial<Record<ItemId, number>> = {};

  for (const b of allBuildings) {
    if (b.constructionProgress < 1) continue;
    const def = BUILDINGS[b.defId];
    if (!def) continue;

    const levelUpkeepMult = b.level >= 3 ? 0.8 : 1;
    totalUpkeep += def.upkeepPerMin * levelUpkeepMult * (dtSec / 60);

    // Worker wages based on actual assigned workers
    const workerRatio = def.workersRequired > 0 ? Math.min(1, b.assignedWorkers / def.workersRequired) : 1;
    totalWages += b.assignedWorkers * 1.8 * (dtSec / 60);

    // Fuel-fired power plants (Coal Power Plant, Turbine Power Station, Fusion Reactor)
    if (def.powerFuelItem) {
      const fuelItem = def.powerFuelItem;
      if (def.workersRequired > 0 && b.assignedWorkers === 0) {
        b.status = 'no_workers';
        b.efficiency = 0;
        b.idleTicks++;
        continue;
      }
      let fuelQty = b.inputInventory[fuelItem] || 0;
      const consumeRate = def.powerFuelRate ?? 0.08;
      if (fuelQty > 0 && Math.random() < consumeRate * dtSec) {
        b.inputInventory[fuelItem] = fuelQty - 1;
        if ((b.inputInventory[fuelItem] || 0) <= 0) delete b.inputInventory[fuelItem];
        fuelQty = b.inputInventory[fuelItem] || 0;
      }
      if (def.waterDemandL > 0 && !b.hasWater) {
        b.status = 'no_water';
        b.efficiency = 0;
        b.idleTicks++;
      } else if (fuelQty <= 0 && (b.storageInventory[fuelItem] || 0) <= 0) {
        b.status = 'missing_input';
        b.missingItem = fuelItem;
        b.efficiency = workerRatio * 0.25;
        b.activeTicks++;
      } else {
        b.status = 'running';
        delete b.missingItem;
        b.efficiency = workerRatio;
        b.activeTicks++;
      }
      continue;
    }

    // Research generation
    if (def.researchPerMin && def.researchPerMin > 0) {
      if (!b.hasPower && def.powerDemandMW > 0) {
        b.status = 'no_power';
        b.efficiency = 0;
      } else if (def.workersRequired > 0 && b.assignedWorkers === 0) {
        b.status = 'no_workers';
        b.efficiency = 0;
        b.idleTicks++;
      } else {
        const eff =
          (def.powerDemandMW > 0 ? state.utilities.powerEfficiency : 1) *
          workerRatio *
          (1 + (b.level - 1) * 0.2);
        b.efficiency = eff;
        b.status = 'running';
        const rpRate = def.researchPerMin * eff;
        researchPerMin += rpRate;
        state.researchPoints += rpRate * (dtSec / 60);
      }
      continue;
    }

    if (def.isBelt || def.isRoad || def.isRail || def.isPowerLine || def.isWaterPipe || def.isPlatform) continue;
    if (def.category === 'storage' || def.category === 'residential' || def.category === 'commercial' || def.category === 'infrastructure') {
      if (b.defId === 'water_wheel') {
        const { house, wheel } = getWaterWheelTiles(b.x, b.y, b.rotation);
        const hTile = getTile(state, house.x, house.y);
        const wTile = getTile(state, wheel.x, wheel.y);
        if (!wTile || wTile.biome !== 'water' || !hTile || hTile.biome === 'water') {
          b.status = 'no_water';
          b.efficiency = 0;
        } else if (def.workersRequired > 0 && b.assignedWorkers === 0) {
          b.status = 'no_workers';
          b.efficiency = 0;
        } else {
          b.status = 'running';
          b.efficiency = def.workersRequired > 0 ? workerRatio : 1;
        }
        continue;
      }
      if (def.powerDemandMW > 0 && !b.hasPower) {
        b.status = 'no_power';
        b.efficiency = 0;
      } else if (def.waterDemandL > 0 && !b.hasWater) {
        b.status = 'no_water';
        b.efficiency = 0;
      } else if (def.workersRequired > 0 && b.assignedWorkers === 0) {
        b.status = 'no_workers';
        b.efficiency = 0;
      } else {
        b.status = 'running';
        b.efficiency = def.workersRequired > 0 ? workerRatio : 1;
      }
      continue;
    }

    // Active recipe check (and strict deposit binding for Advanced Ore Extractor)
    let depositTile = null;
    if (b.defId === 'advanced_ore_extractor') {
      depositTile = findFootprintExpansionDepositTile(state, b);
      if (!depositTile || !isExpansionDeposit(depositTile.deposit)) {
        b.status = 'no_deposit';
        b.efficiency = 0;
        b.idleTicks++;
        continue;
      }
      if (b.boundDeposit !== depositTile.deposit) {
        b.boundDeposit = depositTile.deposit;
      }
      const lockedRecipeId = `extract_${depositTile.deposit}`;
      if (b.recipeId !== lockedRecipeId) {
        b.recipeId = lockedRecipeId;
      }
      discoverMineral(state, depositTile.deposit);
    }

    if (!b.recipeId) {
      b.status = 'idle';
      b.efficiency = 0;
      b.idleTicks++;
      continue;
    }
    const recipe = RECIPE_MAP[b.recipeId];
    if (!recipe) {
      b.status = 'idle';
      continue;
    }
    if (
      !state.sandboxOptions.unlockAllTech &&
      ((recipe.techRequired && !state.unlockedTechs.includes(recipe.techRequired)) ||
        (def.techRequired && !state.unlockedTechs.includes(def.techRequired)))
    ) {
      b.status = 'idle';
      b.efficiency = 0;
      b.idleTicks++;
      continue;
    }

    // Utility & worker checks
    if (def.powerDemandMW > 0 && !b.hasPower) {
      b.status = 'no_power';
      b.efficiency = 0;
      b.idleTicks++;
      continue;
    }
    if ((def.waterDemandL > 0 || recipe.requiresWater) && !b.hasWater) {
      b.status = 'no_water';
      b.efficiency = 0;
      b.idleTicks++;
      continue;
    }
    if (def.workersRequired > 0 && b.assignedWorkers === 0) {
      b.status = 'no_workers';
      b.efficiency = 0;
      b.idleTicks++;
      continue;
    }

    // Deposit check for standard extractors
    if (b.defId !== 'advanced_ore_extractor' && def.requiredDeposit && def.requiredDeposit.length > 0) {
      depositTile = findNearestDepositTile(state, b, def.requiredDeposit);
      if (!depositTile) {
        b.status = 'no_deposit';
        b.efficiency = 0;
        b.idleTicks++;
        continue;
      }
    }

    // Output storage space check
    const outCap = b.storageLimit || def.storageCapacity || 30;
    const outTotal = getInventoryCount(b.outputInventory);
    const neededOutSpace = recipe.outputs.reduce((acc, o) => acc + o.qty, 0);
    if (outTotal + neededOutSpace > outCap) {
      b.status = 'output_full';
      b.efficiency = 0;
      b.idleTicks++;
      continue;
    }

    // Input ingredient verification (strict: never produce without required inputs)
    let missing: ItemId | undefined;
    for (const inp of recipe.inputs) {
      if ((b.inputInventory[inp.itemId] || 0) < inp.qty) {
        missing = inp.itemId;
        break;
      }
    }
    if (missing) {
      b.status = 'missing_input';
      b.missingItem = missing;
      b.efficiency = 0;
      b.idleTicks++;
      continue;
    }
    b.missingItem = undefined;

    // Calculate speed & efficiency
    let speedMult = getMachineSpeedMultiplier(def, b.level) + techBonus;

    if (def.requiresFertile) {
      const tile = getTile(state, b.x, b.y);
      const localPoll = getTilePollution(state, b.x, b.y);
      const pollutionMult = Math.max(0.55, 1 - localPoll * 0.0045);
      speedMult *= (tile ? tile.fertileQuality : 1) * pollutionMult;
    }

    for (const ms of maintenanceShops) {
      const dx = ms.x - b.x;
      const dy = ms.y - b.y;
      if (dx * dx + dy * dy <= 110.25) {
        speedMult += 0.12;
        break;
      }
    }

    const powerFactor = def.powerDemandMW > 0 ? Math.max(0.25, state.utilities.powerEfficiency) : 1;
    const waterFactor = def.waterDemandL > 0 ? Math.max(0.3, state.utilities.waterEfficiency) : 1;
    const workerMoraleFactor =
      def.workersRequired > 0 ? 0.5 + state.population.happiness / 100 : 1;
    const workerFactor = def.workersRequired > 0 ? workerRatio : 1;

    const maxSpeedCap = Math.max(2.5, speedMult * workerMoraleFactor);
    const eff = Math.min(
      maxSpeedCap,
      speedMult * powerFactor * waterFactor * workerFactor * workerMoraleFactor
    );
    b.efficiency = Math.min(1, eff / speedMult);
    b.status = 'running';
    b.activeTicks++;

    b.craftProgress += (dtSec * eff) / recipe.durationSec;

    if (b.craftProgress >= 1) {
      b.craftProgress -= 1;
      // Double-check inputs before consuming
      let canConsume = true;
      for (const inp of recipe.inputs) {
        if ((b.inputInventory[inp.itemId] || 0) < inp.qty) {
          canConsume = false;
          break;
        }
      }

      if (canConsume) {
        for (const inp of recipe.inputs) {
          b.inputInventory[inp.itemId] = (b.inputInventory[inp.itemId] || 0) - inp.qty;
          if (b.inputInventory[inp.itemId]! <= 0) delete b.inputInventory[inp.itemId];
          b.consumedLastMin += inp.qty;
          consumedItemsTick[inp.itemId] = (consumedItemsTick[inp.itemId] || 0) + inp.qty;
        }
        for (const out of recipe.outputs) {
          b.outputInventory[out.itemId] = (b.outputInventory[out.itemId] || 0) + out.qty;
          b.producedTotal += out.qty;
          b.producedLastMin += out.qty;
          state.producedLifetime[out.itemId] = (state.producedLifetime[out.itemId] || 0) + out.qty;
          itemsProducedTick += out.qty;
          producedItemsTick[out.itemId] = (producedItemsTick[out.itemId] || 0) + out.qty;
        }
        if (depositTile && depositTile.deposit !== 'wood') {
          const prevAmt = depositTile.depositAmount;
          depositTile.depositAmount = Math.max(0, prevAmt - 1);
          if (prevAmt > 0 && depositTile.depositAmount === 0) {
            state.terrainRevision = (state.terrainRevision || 1) + 1;
          }
        }
      }
    }
  }

  totalWages += (state.population.courierWorkers || 0) * 1.8 * (dtSec / 60);

  // Passive research contribution from thriving population
  const popRP = state.population.total * 0.08;
  researchPerMin += popRP;
  state.researchPoints += popRP * (dtSec / 60);
  state.researchRatePerMin = Math.round(researchPerMin * 10) / 10;

  const discovered=state.maritime?.discovered;
  itemsProducedTick+=tickSea(state,dtSec,producedItemsTick,consumedItemsTick);
  if (!discovered && state.maritime?.discovered) pushAlert(state,'success','Tropica discovered! Build a harbor at the landing site.');
  // Auto-complete active research
  if (state.activeTechId && !state.unlockedTechs.includes(state.activeTechId)) {
    const tech = TECH_MAP[state.activeTechId];
    if (tech && (tech.era < 9 || tech.prerequisites.every(id=>state.unlockedTechs.includes(id)))
      && !gate(state,tech.id) && state.researchPoints >= tech.costRP) {
      state.researchPoints -= tech.costRP;
      state.unlockedTechs.push(tech.id);
      if (tech.era > state.currentEra) state.currentEra = tech.era;
      pushAlert(state, 'success', `Technology Researched: ${tech.name} (Era ${tech.era})`);
      state.activeTechId = null;
    }
  }

  // 5 & 6. Conveyor, Warehouse, Citizen Courier Logistics & Railways
  let movedTotalThisTick = 0;
  let activeBelts = acc.lastActiveBelts;
  let blockedCount = acc.lastBlockedCount;
  let transitSamples: number[] = [];

  if (realtimeMode) {
    const transferMoved = stepBuildingTransfers(state, currentTick);
    const spawnStats = stepCouriers(state, 0, currentTick, true);
    movedTotalThisTick = acc.pendingMovedCount + transferMoved.movedCount + spawnStats.movedCount;
    acc.pendingMovedCount = 0;
    transitSamples = acc.pendingTransitSamples.splice(0);
  } else {
    const logi = stepLogistics(state, dtSec, currentTick);
    const courierStats = stepCouriers(state, dtSec, currentTick, true);
    stepRailways(state, dtSec);
    movedTotalThisTick = logi.movedCount + courierStats.movedCount;
    activeBelts = logi.activeBelts;
    blockedCount = logi.blockedCount;
    transitSamples = logi.transitSamples;
  }

  // 7. Economy, Market & Auto-Sell
  recomputeGlobalStock(state);

  let autoSellRev = 0;
  let anyAutoSold = false;
  for (const item of ITEM_LIST) {
    const m = state.market[item.id];
    if (!m) continue;
    if (m.autoSell) {
      const stock = getSellableMarketStock(state, item.id);
      if (stock > m.reserveQty) {
        const excess = Math.floor(stock - m.reserveQty);
        if (excess > 0) {
          const res = sellItemFromMarket(state, item.id, excess, undefined, true);
          if (res.sold > 0) anyAutoSold = true;
          autoSellRev += res.revenue;
        }
      }
    }
  }
  if (anyAutoSold) {
    recomputeGlobalStock(state);
  }

  // Dynamic market price drift toward supply/demand equilibrium (once per simulated second)
  const currentSecFloor = Math.floor(state.simTimeSec);
  if (currentSecFloor > acc.lastMarketSec) {
    acc.lastMarketSec = currentSecFloor;
    for (const item of ITEM_LIST) {
      const m = state.market[item.id];
      if (!m) continue;
      const baseDemand = CONSUMER_ITEMS.includes(item.id)
        ? 12 + state.population.total * 0.45
        : 14;
      m.demand = Math.round(baseDemand);
      m.supply = Math.max(0, m.supply * 0.92);
      const ratio = (m.demand + 8) / (m.supply + 8);
      const targetPrice = Math.max(
        item.basePrice * 0.65,
        Math.min(item.basePrice * 1.65, item.basePrice * Math.pow(ratio, 0.35))
      );
      m.currentPrice = Math.round((m.currentPrice * 0.9 + targetPrice * 0.1) * 100) / 100;
    }
  }

  const railSalesRev = state.pendingRailSales || 0;
  state.pendingRailSales = 0;

  const totalSalesThisTick = retailSales + autoSellRev + railSalesRev;
  if (!state.sandboxOptions.unlimitedMoney) {
    state.economy.money += retailSales + taxIncome - totalUpkeep - totalWages;
    state.economy.totalEarned += retailSales + taxIncome;
    state.economy.totalSpent += totalUpkeep + totalWages;
  }

  // Smooth per-minute financial & logistics indicators
  const scaleToMin = 60 / Math.max(0.05, dtSec);
  const alpha = Math.min(1, dtSec * 0.45);
  const instSalesMin = totalSalesThisTick * scaleToMin;
  const instTaxMin = taxIncome * scaleToMin;
  const instMaintMin = totalUpkeep * scaleToMin;
  const instWagesMin = totalWages * scaleToMin;

  state.economy.salesRevenuePerMin = state.economy.salesRevenuePerMin * (1 - alpha) + instSalesMin * alpha;
  state.economy.taxIncomePerMin = state.economy.taxIncomePerMin * (1 - alpha) + instTaxMin * alpha;
  state.economy.maintenancePerMin = state.economy.maintenancePerMin * (1 - alpha) + instMaintMin * alpha;
  state.economy.wagesPerMin = state.economy.wagesPerMin * (1 - alpha) + instWagesMin * alpha;
  state.economy.incomePerMin = state.economy.salesRevenuePerMin + state.economy.taxIncomePerMin;
  state.economy.expensesPerMin = state.economy.maintenancePerMin + state.economy.wagesPerMin;
  state.economy.netProfitPerMin = state.economy.incomePerMin - state.economy.expensesPerMin;

  // Smooth per-item production and consumption rates (units/min)
  if (!state.itemProdRates) state.itemProdRates = {};
  if (!state.itemConsRates) state.itemConsRates = {};
  const rateAlpha = Math.min(1, dtSec * 0.25);
  const prodRates = state.itemProdRates;
  for (const k in prodRates) {
    const itemId = k as ItemId;
    const inst = (producedItemsTick[itemId] || 0) * scaleToMin;
    const next = (prodRates[itemId] || 0) * (1 - rateAlpha) + inst * rateAlpha;
    if (next < 0.02) delete prodRates[itemId];
    else prodRates[itemId] = Math.round(next * 10) / 10;
  }
  for (const k in producedItemsTick) {
    const itemId = k as ItemId;
    if (prodRates[itemId] !== undefined) continue;
    const next = (producedItemsTick[itemId] || 0) * scaleToMin * rateAlpha;
    if (next >= 0.02) prodRates[itemId] = Math.round(next * 10) / 10;
  }

  const consRates = state.itemConsRates;
  for (const k in consRates) {
    const itemId = k as ItemId;
    const inst = (consumedItemsTick[itemId] || 0) * scaleToMin;
    const next = (consRates[itemId] || 0) * (1 - rateAlpha) + inst * rateAlpha;
    if (next < 0.02) delete consRates[itemId];
    else consRates[itemId] = Math.round(next * 10) / 10;
  }
  for (const k in consumedItemsTick) {
    const itemId = k as ItemId;
    if (consRates[itemId] !== undefined) continue;
    const next = (consumedItemsTick[itemId] || 0) * scaleToMin * rateAlpha;
    if (next >= 0.02) consRates[itemId] = Math.round(next * 10) / 10;
  }

  const avgTransit =
    transitSamples.length > 0
      ? transitSamples.reduce((a, b) => a + b, 0) / transitSamples.length
      : state.logistics.avgTransitSec;

  let unconnectedBuildings = 0;
  for (const b of layoutCache.completedNonInfra) {
    if (b.status === 'missing_input' || b.status === 'no_power' || b.status === 'no_water') {
      unconnectedBuildings++;
    }
  }

  state.logistics = {
    itemsMovedPerMin: Math.round(
      state.logistics.itemsMovedPerMin * (1 - alpha) + movedTotalThisTick * scaleToMin * alpha
    ),
    activeBelts,
    blockedBelts: blockedCount,
    unconnectedBuildings,
    avgTransitSec: Math.round(avgTransit * 10) / 10,
  };

  // 8. Quests & Challenges
  evaluateQuestsAndChallenges(state);

  // 9. Real-data Time-Series History (every 5 simulated seconds)
  const lastHist = state.history[state.history.length - 1];
  if (!lastHist || state.simTimeSec - lastHist.simTimeSec >= 5) {
    state.history.push({
      simTimeSec: Math.round(state.simTimeSec),
      money: Math.round(state.economy.money),
      incomePerMin: Math.round(state.economy.incomePerMin),
      expensesPerMin: Math.round(state.economy.expensesPerMin),
      netProfitPerMin: Math.round(state.economy.netProfitPerMin),
      population: Math.floor(state.population.total),
      happiness: Math.round(state.population.happiness),
      itemsProducedPerMin: Math.round(itemsProducedTick * scaleToMin),
      itemsMovedPerMin: state.logistics.itemsMovedPerMin,
      powerProducedMW: state.utilities.powerProducedMW,
      powerConsumedMW: state.utilities.powerConsumedMW,
    });
    if (state.history.length > 720) {
      state.history.shift();
    }
  }
}
