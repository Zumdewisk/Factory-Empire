import { BUILDING_LIST } from './buildings';
import { sites } from './maritime';
import { TECH_MAP } from './technologies';
import type { BuildingDef } from '../types/game';

// Placement checks the required technology. Keep the menu label and order in sync with it.
export function unlockEra(def: BuildingDef) {
  return def.techRequired ? TECH_MAP[def.techRequired].era : 1;
}

// Sort copies once, preserving the catalog order within each era.
export const menuBuildings = [...BUILDING_LIST].sort((a, b) => unlockEra(a) - unlockEra(b));
export const menuSites = Object.entries(sites).sort(
  ([, a], [, b]) => TECH_MAP[a.tech].era - TECH_MAP[b.tech].era
);
