import { BUILDINGS } from '../data/buildings';
import { BuildingInstance, Direction, GameState, GraphicsQuality } from '../types/game';

export interface RenderEffectsConfig {
  quality: GraphicsQuality;
  showShadows: boolean;
  showBuildingDetails: boolean;
  showParticlesAndSmoke: boolean;
  showAmbientAnimations: boolean;
  showAnimatedMachinery: boolean;
}

const DEFAULT_RENDER_EFFECTS: RenderEffectsConfig = {
  quality: 'balanced',
  showShadows: true,
  showBuildingDetails: true,
  showParticlesAndSmoke: true,
  showAmbientAnimations: true,
  showAnimatedMachinery: true,
};

let currentRenderEffects: RenderEffectsConfig = { ...DEFAULT_RENDER_EFFECTS };

export function setRenderQuality(quality: GraphicsQuality): void {
  currentRenderEffects.quality = quality;
}

export function getRenderQuality(): GraphicsQuality {
  return currentRenderEffects.quality;
}

export function setRenderEffectsConfig(cfg: RenderEffectsConfig): void {
  currentRenderEffects = cfg;
}

export function getRenderEffectsConfig(): RenderEffectsConfig {
  return currentRenderEffects;
}

export type BeltLayer = 'ground' | 'bridge' | 'underground';

export interface BeltTopology {
  layer: BeltLayer;
  hasBackBeltFeed: boolean;
  hasLeftBeltFeed: boolean;
  hasRightBeltFeed: boolean;
  hasInputBeltFeed: boolean;
  isCurve: boolean;
  curveSide: -1 | 1 | 0; // -1 = input from left side, +1 = input from right side, 0 = straight
  inputFromDir: Direction; // world direction FROM belt b TO its true input source
  hasFwdConn: boolean;
  hasBackConn: boolean;
  hasLeftOut: boolean;
  hasRightOut: boolean;
}

export interface RailTunnelConnection {
  tunnel: BuildingInstance;
  path: { x: number; y: number }[];
}

export interface LayoutCacheEntry {
  rev: number;
  all: BuildingInstance[];
  completedNonInfra: BuildingInstance[];
  hubs: BuildingInstance[];
  belts: BuildingInstance[];
  mergers: BuildingInstance[];
  trainStations: BuildingInstance[];
  salesTunnels: BuildingInstance[];
  utilityRangeBuildings: BuildingInstance[];
  maintenanceShops: BuildingInstance[];
  beltTopology: Map<string, BeltTopology>;
  beltForwardTarget: Map<string, BuildingInstance | null>;
  railTunnelConn: Map<string, RailTunnelConnection | null>;
  railStationForTunnel: Map<string, BuildingInstance | null>;
  householdFoodStores: Map<string, BuildingInstance[]>;
}

const layoutRevisionMap = new WeakMap<GameState, number>();
const layoutCacheMap = new WeakMap<GameState, LayoutCacheEntry>();

export function getLayoutRevision(state: GameState): number {
  return layoutRevisionMap.get(state) || 0;
}

export function bumpLayoutRevision(state: GameState): number {
  const next = (layoutRevisionMap.get(state) || 0) + 1;
  layoutRevisionMap.set(state, next);
  return next;
}

export function getLayoutCache(state: GameState): LayoutCacheEntry {
  const rev = getLayoutRevision(state);
  const existing = layoutCacheMap.get(state);
  if (existing && existing.rev === rev) {
    return existing;
  }

  const all: BuildingInstance[] = [];
  const completedNonInfra: BuildingInstance[] = [];
  const hubs: BuildingInstance[] = [];
  const belts: BuildingInstance[] = [];
  const mergers: BuildingInstance[] = [];
  const trainStations: BuildingInstance[] = [];
  const salesTunnels: BuildingInstance[] = [];
  const utilityRangeBuildings: BuildingInstance[] = [];
  const maintenanceShops: BuildingInstance[] = [];

  const buildings = state.buildings;
  for (const id in buildings) {
    const b = buildings[id];
    all.push(b);
    const def = BUILDINGS[b.defId];
    if (!def) continue;

    if (def.powerRadius || def.waterRadius) {
      utilityRangeBuildings.push(b);
    }

    if (b.constructionProgress < 1) continue;

    if (def.isBelt) {
      belts.push(b);
      if (b.defId === 'merger') mergers.push(b);
      continue;
    }

    if (def.isRoad || def.isPowerLine || def.isWaterPipe || def.isPlatform) {
      continue;
    }

    if (def.isRail) {
      if (b.defId === 'train_station') {
        trainStations.push(b);
        completedNonInfra.push(b);
      } else if (b.defId === 'sales_tunnel') {
        salesTunnels.push(b);
      }
      continue;
    }

    completedNonInfra.push(b);
    if (def.category === 'storage' || b.defId === 'distribution_center') {
      hubs.push(b);
    }
    if (b.defId === 'maintenance_facility') {
      maintenanceShops.push(b);
    }
  }

  const entry: LayoutCacheEntry = {
    rev,
    all,
    completedNonInfra,
    hubs,
    belts,
    mergers,
    trainStations,
    salesTunnels,
    utilityRangeBuildings,
    maintenanceShops,
    beltTopology: new Map(),
    beltForwardTarget: new Map(),
    railTunnelConn: new Map(),
    railStationForTunnel: new Map(),
    householdFoodStores: new Map(),
  };

  layoutCacheMap.set(state, entry);
  return entry;
}
