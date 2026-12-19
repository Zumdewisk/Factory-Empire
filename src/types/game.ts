export type BiomeType =
  | 'water'
  | 'sand'
  | 'grassland'
  | 'fertile'
  | 'forest'
  | 'rock'
  | 'hill'
  | 'mountain';

export type ExpansionRegionId =
  | 'copper_highlands'
  | 'azure_caverns'
  | 'obsidian_basin'
  | 'nova_frontier';

export type ExpansionDepositType =
  | 'copperite'
  | 'ferronite'
  | 'sulfurite'
  | 'azurite'
  | 'crystallis'
  | 'cobaltite'
  | 'voltarite'
  | 'obsidianite'
  | 'aurorite'
  | 'novarium'
  | 'stellarium'
  | 'xenocrystal';

export type DepositType =
  | 'wood'
  | 'stone'
  | 'iron'
  | 'coal'
  | 'copper'
  | 'sand'
  | 'clay'
  | 'oil'
  | 'rare'
  | ExpansionDepositType;

export type ItemCategory =
  | 'raw'
  | 'agriculture'
  | 'processed'
  | 'manufactured'
  | 'consumer';

export type ItemId =
  | 'marine_fuel'
  | 'mahogany'
  | 'mahogany_planks'
  | 'hardwood_charcoal'
  | 'tropical_resin'
  | 'reinforced_timber'
  | 'cobalt_ore'
  | 'tungsten_ore'
  | 'titanium_ore'
  | 'volcanic_crystal'
  | 'refined_cobalt'
  | 'tungsten_ingot'
  | 'titanium_ingot'
  | 'titanium_alloy'
  | 'advanced_composite'
  | 'drill_head'
  | 'advanced_battery'
  | 'refined_crystal'
  | 'advanced_energy_cell'
  | 'quantum_core'
  | 'logs'
  | 'stone'
  | 'iron_ore'
  | 'coal'
  | 'copper_ore'
  | 'sand'
  | 'clay'
  | 'crude_oil'
  | 'rare_minerals'
  | 'wheat'
  | 'vegetables'
  | 'fruit'
  | 'cotton'
  | 'livestock'
  | 'milk'
  | 'planks'
  | 'cut_stone'
  | 'iron_ingot'
  | 'steel'
  | 'copper_ingot'
  | 'glass'
  | 'bricks'
  | 'fuel'
  | 'plastic'
  | 'chemicals'
  | 'fabric'
  | 'flour'
  | 'bread'
  | 'meat'
  | 'cheese'
  | 'processed_food'
  | 'tools'
  | 'machinery'
  | 'furniture'
  | 'clothing'
  | 'windows'
  | 'construction_materials'
  | 'electronic_components'
  | 'electronics'
  | 'vehicles'
  | 'advanced_components'
  | 'ai_cores'
  | 'quantum_alloys'
  // 12 Expansion Raw Ores
  | 'copperite_ore'
  | 'ferronite_ore'
  | 'sulfurite_ore'
  | 'azurite_ore'
  | 'crystallis_ore'
  | 'cobaltite_ore'
  | 'voltarite_ore'
  | 'obsidianite_ore'
  | 'aurorite_ore'
  | 'novarium_ore'
  | 'stellarium_ore'
  | 'xenocrystal_ore'
  // 12 Expansion Crushed Fragments
  | 'copperite_fragments'
  | 'ferronite_fragments'
  | 'sulfurite_fragments'
  | 'azurite_fragments'
  | 'crystallis_fragments'
  | 'cobaltite_fragments'
  | 'voltarite_fragments'
  | 'obsidianite_fragments'
  | 'aurorite_fragments'
  | 'novarium_fragments'
  | 'stellarium_fragments'
  | 'xenocrystal_fragments'
  // 12 Expansion Concentrates
  | 'copperite_concentrate'
  | 'ferronite_concentrate'
  | 'sulfurite_concentrate'
  | 'azurite_concentrate'
  | 'crystallis_concentrate'
  | 'cobaltite_concentrate'
  | 'voltarite_concentrate'
  | 'obsidianite_concentrate'
  | 'aurorite_concentrate'
  | 'novarium_concentrate'
  | 'stellarium_concentrate'
  | 'xenocrystal_concentrate'
  // Byproducts
  | 'industrial_waste'
  | 'industrial_slag'
  // Pure Metals
  | 'pure_copperite'
  | 'pure_ferronite'
  | 'pure_cobaltite'
  | 'pure_obsidianite'
  | 'pure_novarium'
  | 'pure_stellarium'
  // Chemical Solutions
  | 'sulfur_compound'
  | 'conductive_solution'
  | 'advanced_electrolyte'
  // Refined Crystals
  | 'refined_crystallis'
  | 'refined_azurite'
  | 'refined_voltarite'
  | 'refined_aurorite'
  | 'pure_xenocrystal'
  // Advanced Components
  | 'advanced_circuit_board'
  | 'quantum_circuit_board'
  | 'reinforced_alloy'
  | 'advanced_alloy'
  | 'high_capacity_energy_cell'
  | 'voltarite_energy_cell'
  // Final Products
  | 'quantum_processor'
  | 'fusion_core'
  | 'industrial_robot'
  | 'advanced_reactor';

export interface ItemDef {
  id: ItemId;
  name: string;
  category: ItemCategory;
  basePrice: number;
  color: string;
  accentColor: string;
  shape:
    | 'crate'
    | 'ingot'
    | 'log'
    | 'sack'
    | 'bottle'
    | 'gear'
    | 'chip'
    | 'bread'
    | 'ore_chunk'
    | 'dust'
    | 'crystal'
    | 'cell'
    | 'reactor';
  description: string;
  regionId?: ExpansionRegionId;
}

export type BuildingCategory =
  | 'extraction'
  | 'processing'
  | 'manufacturing'
  | 'agriculture'
  | 'storage'
  | 'transportation'
  | 'residential'
  | 'commercial'
  | 'infrastructure';

export type Direction = 0 | 1 | 2 | 3; // 0: North (-y), 1: East (+x), 2: South (+y), 3: West (-x)

export type BuildingStatus =
  | 'constructing'
  | 'running'
  | 'idle'
  | 'missing_input'
  | 'output_full'
  | 'no_power'
  | 'no_water'
  | 'no_workers'
  | 'no_deposit'
  | 'blocked';

export type SplitterMode = 'equal' | 'left_priority' | 'right_priority' | 'batch' | 'filter';
export type SplitterDirection = 'left' | 'straight' | 'right';

export interface SplitterBatchCounts {
  left: number;
  straight: number;
  right: number;
}

export interface BuildingDef {
  id: string;
  name: string;
  category: BuildingCategory;
  description: string;
  width: number;
  height: number;
  cost: number;
  upkeepPerMin: number;
  buildTimeSec: number;
  workersRequired: number;
  powerDemandMW: number; // positive = consumes, negative = generates
  powerOutputMW?: number;
  powerFuelItem?: ItemId;
  powerFuelRate?: number; // consumption probability/sec at full operation
  waterDemandL: number;
  waterOutputL?: number;
  storageCapacity: number;
  housingCapacity?: number;
  researchPerMin?: number;
  powerRadius?: number;
  waterRadius?: number;
  serviceRadius?: number;
  serviceType?: 'health' | 'fire' | 'admin' | 'maintenance' | 'commercial';
  commercialGoods?: ItemId[];
  requiredDeposit?: DepositType[];
  requiresWaterShore?: boolean;
  requiresFertile?: boolean;
  allowsMountain?: boolean;
  allowsWater?: boolean;
  isTransport?: boolean;
  isRoad?: boolean;
  isBelt?: boolean;
  isBridge?: boolean;
  isUnderground?: boolean;
  isRail?: boolean;
  isPowerLine?: boolean;
  isWaterPipe?: boolean;
  isPlatform?: boolean;
  beltSpeed?: number; // items per second capacity / tiles per sec
  pollutionOutput?: number; // local pollution emitted while running
  isExpansionMachine?: boolean;
  eraRequired: number;
  techRequired?: string;
  color: string;
  roofColor: string;
  accentColor: string;
}

export interface RecipeDef {
  id: string;
  name: string;
  buildingId: string;
  inputs: { itemId: ItemId; qty: number }[];
  outputs: { itemId: ItemId; qty: number }[];
  durationSec: number;
  techRequired?: string;
  requiresWater?: boolean;
}

export interface TechDef {
  id: string;
  name: string;
  era: number;
  eraName: string;
  costRP: number;
  prerequisites: string[];
  description: string;
  unlocksBuildings: string[];
  unlocksRecipes: string[];
  efficiencyBonus?: number;
}

export interface Tile {
  x: number;
  y: number;
  elevation: number; // 0..10
  biome: BiomeType;
  deposit?: DepositType;
  depositAmount: number;
  fertileQuality: number; // 0.3 .. 1.5
  buildingId: string | null; // primary building on tile
  platformId?: string | null; // pile-supported water platform deck beneath surface structures
  bridgeBeltId?: string | null; // elevated conveyor bridge spanning water or ground belts
  undergroundBeltId?: string | null; // subterranean conveyor belt beneath surface structures
  powerLineId: string | null; // overlay network entity
  waterPipeId: string | null;
  regionId?: ExpansionRegionId;
  plotId?: string;
}

export interface ConveyorItem {
  id: string;
  itemId: ItemId;
  progress: number; // 0.0 (entry) -> 1.0 (exit)
  laneOffset: number;
  createdAtTick: number;
}

export interface SplitterConfig {
  mode: SplitterMode;
  filterItem?: ItemId;
  filterDirection: SplitterDirection;
  toggleIndex: number;
  batchCounts?: SplitterBatchCounts;
  batchDirection?: SplitterDirection;
  batchSent?: number;
}

export interface BuildingInstance {
  id: string;
  defId: string;
  x: number;
  y: number;
  rotation: Direction;
  level: number; // 1..5
  constructionProgress: number; // 0..1
  recipeId: string | null;
  craftProgress: number; // 0..1
  inputInventory: Partial<Record<ItemId, number>>;
  outputInventory: Partial<Record<ItemId, number>>;
  storageInventory: Partial<Record<ItemId, number>>;
  storageLimit: number;
  status: BuildingStatus;
  missingItem?: ItemId;
  efficiency: number; // 0..1
  hasPower: boolean;
  hasWater: boolean;
  assignedWorkers: number;
  assignedResidents?: number;
  effectiveHousingCapacity?: number;
  residentWorkAssignments?: Record<string, number>;
  producedTotal: number;
  producedLastMin: number;
  consumedLastMin: number;
  idleTicks: number;
  activeTicks: number;
  beltItems: ConveyorItem[];
  splitterConfig?: SplitterConfig;
  mergerTurn?: number;
  outputTurn?: number;
  undergroundPairId?: string;
  stationConfig?: {
    name: string;
    loadItems: ItemId[];
    unloadItems: ItemId[];
    stationWaitSec?: number;    // 10..20, default 15
    tunnelWaitSec?: number;     // 10..20, default 15
    tunnelMultiplier?: number;  // 1.25..2.0, default 1.5
    waitForCargo?: boolean;     // default false
    itemFilter?: ItemId[];      // empty = all items
    lastSaleRevenue?: number;
    totalSoldRevenue?: number;
    totalSoldUnits?: number;
  };
  autoSellEnabled?: boolean;
  reserveLimit?: number;
  storageFilter?: ItemId[];
  boundDeposit?: DepositType;
  platformElevation?: number;
}

export interface TrainRouteStop {
  stationId: string;
  stationName: string;
  action: 'load' | 'unload' | 'both';
  itemIds: ItemId[];
  waitSec: number;
}

export interface TrainEntity {
  id: string;
  name: string;
  wagons: number;
  cargoCapacity: number;
  cargo: Partial<Record<ItemId, number>>;
  route: TrainRouteStop[];
  currentStopIndex: number;
  path: { x: number; y: number }[];
  pathIndex: number;
  tileProgress: number;
  x: number;
  y: number;
  speed: number; // tiles per sec
  maxSpeed: number;
  state: 'moving' | 'loading' | 'unloading' | 'selling' | 'waiting_signal' | 'no_track' | 'idle';
  waitTimer: number;
  homeStationId?: string;
  targetTunnelId?: string;
  cyclePhase?: 'at_station' | 'to_tunnel' | 'entering_tunnel' | 'at_depot' | 'leaving_tunnel' | 'to_station' | 'no_track';
  tunnelProgress?: number; // 0..1 into tunnel portal
  cycleWaitTotal?: number;
}

export interface FloatingTextEffect {
  id: string;
  gx: number;
  gy: number;
  text: string;
  color: string;
  ageSec: number;
  durationSec: number;
}

export interface CourierEntity {
  id: string;
  x: number;
  y: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  fromBuildingId: string;
  toBuildingId: string;
  itemId?: ItemId;
  qty: number;
  phase: 'to_pickup' | 'carrying';
  progress: number;
  waitTimer: number;
  walkCycle: number;
  coatColor: string;
  hatColor: string;
  path?: Array<{ x: number; y: number }>;
  pathIdx?: number;
}

export interface MarketItemState {
  itemId: ItemId;
  currentPrice: number;
  supply: number;
  demand: number;
  autoSell: boolean;
  reserveQty: number;
  soldTotal: number;
  revenueTotal: number;
}

export interface PopulationState {
  total: number;
  housingCapacity: number;
  employed: number;
  jobsAvailable: number;
  courierWorkers?: number;
  unemployed: number;
  happiness: number; // 0..100
  health: number; // 0..100
  foodSatisfaction: number; // 0..100
  foodHappinessTimerSec?: number;
  waterSatisfaction: number; // 0..100
  goodsSatisfaction: number; // 0..100
  taxRate: number; // 0..0.3
  growthRatePerMin: number;
}

export interface EconomyState {
  money: number;
  incomePerMin: number;
  expensesPerMin: number;
  salesRevenuePerMin: number;
  taxIncomePerMin: number;
  maintenancePerMin: number;
  wagesPerMin: number;
  netProfitPerMin: number;
  totalEarned: number;
  totalSpent: number;
}

export interface UtilityGridState {
  powerProducedMW: number;
  powerConsumedMW: number;
  powerEfficiency: number;
  waterProducedL: number;
  waterConsumedL: number;
  waterEfficiency: number;
}

export interface LogisticsStats {
  itemsMovedPerMin: number;
  activeBelts: number;
  blockedBelts: number;
  unconnectedBuildings: number;
  avgTransitSec: number;
}

export interface TimeSeriesPoint {
  simTimeSec: number;
  money: number;
  incomePerMin: number;
  expensesPerMin: number;
  netProfitPerMin: number;
  population: number;
  happiness: number;
  itemsProducedPerMin: number;
  itemsMovedPerMin: number;
  powerProducedMW: number;
  powerConsumedMW: number;
}

export interface AlertEntry {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  message: string;
  simTimeSec: number;
  buildingId?: string;
  x?: number;
  y?: number;
}

export interface QuestObjective {
  id: string;
  description: string;
  type: 'collect' | 'produce' | 'build' | 'population' | 'money' | 'research' | 'power' | 'rail' | 'era';
  targetId?: string;
  targetQty: number;
  currentQty: number;
  completed: boolean;
}

export interface CampaignMission {
  id: string;
  number: number;
  title: string;
  description: string;
  objectives: QuestObjective[];
  rewardMoney: number;
  rewardRP: number;
  completed: boolean;
}

export interface ChallengeDef {
  id: string;
  title: string;
  description: string;
  difficulty: 'Standard' | 'Hard' | 'Master';
  timeLimitSec: number; // 0 = no timer
  mapSize: MapSize;
  startingMoney: number;
  objectives: QuestObjective[];
}

export type MapSize = 'small' | 'medium' | 'large';
export type GameMode = 'campaign' | 'sandbox' | 'challenge';
export type DifficultyLevel = 'casual' | 'balanced' | 'hardcore';
export type ResourceAbundance = 'scarce' | 'standard' | 'rich';

export interface SandboxOptions {
  unlimitedMoney: boolean;
  instantBuild: boolean;
  unlockAllTech: boolean;
  unlimitedStorage: boolean;
}

export interface NewGameConfig {
  mode: GameMode;
  mapSize: MapSize;
  seed: string;
  difficulty: DifficultyLevel;
  startingMoney: number;
  abundance: ResourceAbundance;
  initialSpeed: number;
  startingEra: number;
  challengeId?: string;
  sandboxOptions: SandboxOptions;
  enableTutorial: boolean;
}

export type AppLanguage = 'en' | 'sv';

export type ControlAction =
  | 'panUp'
  | 'panDown'
  | 'panLeft'
  | 'panRight'
  | 'zoomIn'
  | 'zoomOut'
  | 'rotateCameraLeft'
  | 'rotateCameraRight'
  | 'rotateBuilding'
  | 'togglePause'
  | 'toolDemolish'
  | 'toolRelocate'
  | 'toolEyedropper'
  | 'toggleMenus';

export type KeyBindings = Record<ControlAction, string>;

export type GraphicsQuality = 'ultra_low' | 'performance' | 'balanced' | 'high' | 'ultra';
export type ResolutionScaleOption = 'auto' | 0.65 | 0.8 | 1.0 | 1.5;

export interface GameSettings {
  language: AppLanguage;
  keyBindings: KeyBindings;
  musicVolume: number;
  ambientVolume: number;
  machineryVolume: number;
  uiVolume: number;
  muted: boolean;
  uiScale: number; // 0.85 .. 1.15
  reducedMotion?: boolean;
  fewerParticles?: boolean;
  noFlashes?: boolean;
  graphicsQuality?: GraphicsQuality;
  resolutionScale?: ResolutionScaleOption;
  showShadows?: boolean;
  showBuildingDetails?: boolean;
  showParticlesAndSmoke?: boolean;
  showAmbientAnimations?: boolean;
  showAnimatedMachinery?: boolean;
  showCouriers?: boolean;
  showFloatingTexts?: boolean;
  showGridLines: boolean;
  showBottlenecks: boolean;
  autoSaveIntervalSec: number;
  hotbarSlots?: (string | null)[];
}

export interface CameraState {
  x: number; // world grid center X
  y: number; // world grid center Y
  zoom: number; // 0.4 .. 2.2
  rotation: Direction; // 0, 1, 2, 3
}

export type OverlayMode = 'none' | 'power' | 'water' | 'logistics' | 'underground' | 'pollution';

export interface GameState {
  maritime?: import('../engine/maritime').Maritime;
  version: number;
  saveId: string;
  saveName: string;
  mode: GameMode;
  difficulty: DifficultyLevel;
  seed: string;
  mapSize: MapSize;
  abundance?: ResourceAbundance;
  width: number;
  height: number;
  simTimeSec: number;
  simSpeed: number; // 0, 1, 2, 4, 8
  sandboxOptions: SandboxOptions;
  jobPriorityOrder?: string[];
  tiles: Tile[];
  buildings: Record<string, BuildingInstance>;
  trains: Record<string, TrainEntity>;
  couriers?: CourierEntity[];
  floatingTexts?: FloatingTextEffect[];
  pendingRailSales?: number;
  pollutionGrid?: number[];
  pollutionAvg?: number;
  terrainRevision?: number;
  economy: EconomyState;
  population: PopulationState;
  utilities: UtilityGridState;
  logistics: LogisticsStats;
  market: Record<ItemId, MarketItemState>;
  unlockedTechs: string[];
  activeTechId: string | null;
  researchPoints: number;
  researchRatePerMin: number;
  currentEra: number;
  missions: CampaignMission[];
  activeMissionIndex: number;
  activeChallenge: {
    def: ChallengeDef;
    elapsedSec: number;
    completed: boolean;
    failed: boolean;
    score: number;
  } | null;
  tutorialStep: number;
  tutorialDismissed: boolean;
  tutorialRewardedSteps?: string[];
  alerts: AlertEntry[];
  history: TimeSeriesPoint[];
  globalStock: Partial<Record<ItemId, number>>;
  producedLifetime: Partial<Record<ItemId, number>>;
  solvedLogicPuzzles?: string[];
  nextEntityNum: number;
  expansion?: ExpansionState;
  discoveredMinerals?: ExpansionDepositType[];
  itemProdRates?: Partial<Record<ItemId, number>>;
  itemConsRates?: Partial<Record<ItemId, number>>;
}

export type MineralRarity = 'common' | 'uncommon' | 'rare' | 'very_rare' | 'ultra_rare';

export interface LandPlotState {
  id: string;
  regionId: ExpansionRegionId;
  indexInRegion: number;
  name: string;
  nameSv: string;
  description: string;
  descriptionSv: string;
  price: number;
  x: number;
  y: number;
  w: number;
  h: number;
  minerals: ExpansionDepositType[];
  purchased: boolean;
  purchasedAtSec?: number;
}

export interface ExpansionState {
  starterBounds: { x: number; y: number; w: number; h: number };
  unlockedRegions: ExpansionRegionId[];
  plots: Record<string, LandPlotState>;
}

export interface SaveSlotMeta {
  id: string;
  ownerId?: string;
  name: string;
  mode: GameMode;
  seed: string;
  mapSize: MapSize;
  simTimeSec: number;
  money: number;
  population: number;
  era: number;
  updatedAt: number;
  isAutoSave: boolean;
  // Local outbox state, never sent as Firestore metadata.
  capturedAt?: number;
  pendingUpload?: boolean;
  revision?: string;
  hasFullSync?: boolean;
  syncSource?: 'local' | 'cloud' | 'synced' | 'incomplete';
}
