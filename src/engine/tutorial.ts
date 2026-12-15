import { WorkspaceView } from '../components/CommandSidebar';
import { TranslationKey } from '../i18n/translations';
import { BuildingCategory, Direction, GameState, OverlayMode } from '../types/game';
import { getTile, getWaterWheelTiles } from './placement';

export type TutorialLocateKind = 'deposit' | 'wood' | 'shoreline' | 'warehouse' | 'buildable';

export interface TutorialHighlightTarget {
  dockCategory?: BuildingCategory;
  buildingId?: string;
  toolMode?: 'demolish' | 'relocate';
  sidebarView?: WorkspaceView;
  overlayMode?: OverlayMode;
}

export interface TutorialSignals {
  cameraMoved: boolean;
  tileInspected: boolean;
  usedUtilityOverlay: boolean;
  inspectedWarehouse: boolean;
  visitedEconomy: boolean;
  usedDemolishOrUndo: boolean;
}

export interface TutorialStepSpec {
  id: string;
  titleKey: TranslationKey;
  bodyKey: TranslationKey;
  hintKey: TranslationKey;
  rewardCoins: number;
  locateKind?: TutorialLocateKind;
  highlight?: TutorialHighlightTarget;
  getDynamicHighlight?: (
    state: GameState,
    signals: TutorialSignals
  ) => TutorialHighlightTarget | undefined;
  isCompleted: (state: GameState, signals: TutorialSignals) => boolean;
}

function hasBuilding(state: GameState, defIds: string[]): boolean {
  return Object.values(state.buildings).some((b) => defIds.includes(b.defId));
}

function countBuildings(state: GameState, defIds: string[]): number {
  let count = 0;
  for (const b of Object.values(state.buildings)) {
    if (defIds.includes(b.defId)) count++;
  }
  return count;
}

export const TUTORIAL_STEP_SPECS: TutorialStepSpec[] = [
  {
    id: 'tut_camera',
    titleKey: 'tut1Title',
    bodyKey: 'tut1Body',
    hintKey: 'tut1Hint',
    rewardCoins: 40,
    isCompleted: (_state, signals) => signals.cameraMoved,
  },
  {
    id: 'tut_deposits',
    titleKey: 'tut2Title',
    bodyKey: 'tut2Body',
    hintKey: 'tut2Hint',
    rewardCoins: 40,
    locateKind: 'deposit',
    isCompleted: (_state, signals) => signals.tileInspected,
  },
  {
    id: 'tut_lumberjack',
    titleKey: 'tut3Title',
    bodyKey: 'tut3Body',
    hintKey: 'tut3Hint',
    rewardCoins: 50,
    locateKind: 'wood',
    highlight: { dockCategory: 'extraction', buildingId: 'lumberjack_hut' },
    isCompleted: (state) => hasBuilding(state, ['lumberjack_hut', 'woodcutter']),
  },
  {
    id: 'tut_sawmill_belts',
    titleKey: 'tut4Title',
    bodyKey: 'tut4Body',
    hintKey: 'tut4Hint',
    rewardCoins: 60,
    locateKind: 'buildable',
    getDynamicHighlight: (state) =>
      hasBuilding(state, ['sawmill'])
        ? { dockCategory: 'transportation', buildingId: 'conveyor_belt' }
        : { dockCategory: 'processing', buildingId: 'sawmill' },
    isCompleted: (state) =>
      hasBuilding(state, ['sawmill']) &&
      hasBuilding(state, [
        'conveyor_belt',
        'conveyor_belt_ltr',
        'conveyor_belt_rtl',
        'fast_conveyor_belt',
        'express_conveyor_belt',
      ]),
  },
  {
    id: 'tut_warehouse',
    titleKey: 'tut5Title',
    bodyKey: 'tut5Body',
    hintKey: 'tut5Hint',
    rewardCoins: 50,
    locateKind: 'warehouse',
    highlight: { dockCategory: 'storage', buildingId: 'small_warehouse' },
    isCompleted: (state, signals) =>
      signals.inspectedWarehouse ||
      countBuildings(state, ['small_warehouse', 'large_warehouse', 'industrial_storage']) >= 2,
  },
  {
    id: 'tut_utilities',
    titleKey: 'tut6Title',
    bodyKey: 'tut6Body',
    hintKey: 'tut6Hint',
    rewardCoins: 75,
    locateKind: 'shoreline',
    getDynamicHighlight: (state, signals) => {
      if (!hasBuilding(state, ['water_wheel'])) {
        return { dockCategory: 'infrastructure', buildingId: 'water_wheel' };
      }
      if (!signals.usedUtilityOverlay) {
        return { overlayMode: 'power' };
      }
      return { dockCategory: 'infrastructure', buildingId: 'power_line' };
    },
    isCompleted: (state, signals) =>
      hasBuilding(state, ['water_wheel']) &&
      (signals.usedUtilityOverlay || hasBuilding(state, ['power_line', 'water_pipe'])),
  },
  {
    id: 'tut_market',
    titleKey: 'tut7Title',
    bodyKey: 'tut7Body',
    hintKey: 'tut7Hint',
    rewardCoins: 50,
    highlight: { sidebarView: 'economy' },
    isCompleted: (state, signals) => signals.visitedEconomy || state.economy.totalEarned > 0,
  },
  {
    id: 'tut_population',
    titleKey: 'tut8Title',
    bodyKey: 'tut8Body',
    hintKey: 'tut8Hint',
    rewardCoins: 60,
    locateKind: 'buildable',
    highlight: { dockCategory: 'residential', buildingId: 'small_house' },
    isCompleted: (state) =>
      hasBuilding(state, ['small_house', 'medium_house', 'worker_housing', 'large_house']),
  },
  {
    id: 'tut_demolish_undo',
    titleKey: 'tut9Title',
    bodyKey: 'tut9Body',
    hintKey: 'tut9Hint',
    rewardCoins: 40,
    highlight: { toolMode: 'demolish' },
    isCompleted: (_state, signals) => signals.usedDemolishOrUndo,
  },
  {
    id: 'tut_research',
    titleKey: 'tut10Title',
    bodyKey: 'tut10Body',
    hintKey: 'tut10Hint',
    rewardCoins: 75,
    highlight: { sidebarView: 'research' },
    isCompleted: (state) => state.activeTechId !== null || state.unlockedTechs.length > 0,
  },
];

export function getTutorialHighlight(
  step: TutorialStepSpec | null,
  state: GameState,
  signals: TutorialSignals
): TutorialHighlightTarget | null {
  if (!step) return null;
  if (step.getDynamicHighlight) return step.getDynamicHighlight(state, signals) || null;
  return step.highlight || null;
}

export function findTutorialTargetTile(
  state: GameState,
  kind: TutorialLocateKind,
  nearX: number,
  nearY: number
): { x: number; y: number; rotation?: Direction } | null {
  if (kind === 'warehouse') {
    const existing = Object.values(state.buildings).find(
      (b) =>
        b.defId === 'small_warehouse' ||
        b.defId === 'large_warehouse' ||
        b.defId === 'industrial_storage'
    );
    if (existing) {
      return { x: existing.x, y: existing.y };
    }
  }

  let bestX = -1;
  let bestY = -1;
  let bestRot: Direction | undefined;
  let bestDist = Infinity;

  for (let y = 1; y < state.height - 1; y++) {
    for (let x = 1; x < state.width - 1; x++) {
      const tile = getTile(state, x, y);
      if (!tile) continue;
      const dist = (x - nearX) * (x - nearX) + (y - nearY) * (y - nearY);
      if (dist >= bestDist) continue;

      if (kind === 'deposit') {
        if (
          tile.deposit &&
          tile.depositAmount > 0 &&
          !tile.buildingId &&
          tile.biome !== 'water' &&
          tile.biome !== 'mountain'
        ) {
          bestX = x;
          bestY = y;
          bestDist = dist;
        }
      } else if (kind === 'wood') {
        if (
          tile.deposit === 'wood' &&
          tile.depositAmount > 0 &&
          !tile.buildingId &&
          tile.biome !== 'water' &&
          tile.biome !== 'mountain'
        ) {
          bestX = x;
          bestY = y;
          bestDist = dist;
        }
      } else if (kind === 'shoreline') {
        const dirs: Direction[] = [0, 1, 2, 3];
        for (const rot of dirs) {
          const { house, wheel } = getWaterWheelTiles(x, y, rot);
          const ht = getTile(state, house.x, house.y);
          const wt = getTile(state, wheel.x, wheel.y);
          if (
            ht &&
            wt &&
            !ht.buildingId &&
            !wt.buildingId &&
            ht.biome !== 'water' &&
            ht.biome !== 'mountain' &&
            wt.biome === 'water'
          ) {
            bestX = x;
            bestY = y;
            bestRot = rot;
            bestDist = dist;
            break;
          }
        }
      } else if (kind === 'buildable' || kind === 'warehouse') {
        const t1 = getTile(state, x + 1, y);
        const t2 = getTile(state, x, y + 1);
        const t3 = getTile(state, x + 1, y + 1);
        if (
          t1 &&
          t2 &&
          t3 &&
          [tile, t1, t2, t3].every(
            (t) => !t.buildingId && t.biome !== 'water' && t.biome !== 'mountain' && !t.deposit
          )
        ) {
          bestX = x;
          bestY = y;
          bestDist = dist;
        }
      }
    }
  }

  if (bestX < 0) return null;
  return { x: bestX, y: bestY, rotation: bestRot };
}
