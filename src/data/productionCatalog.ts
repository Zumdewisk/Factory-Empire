import { BUILDINGS as mainland } from './buildings';
import { RECIPES as recipes } from './recipes';
import { processes, sites } from './maritime';
import { TECH_MAP } from './technologies';
import { ITEMS } from './items';
import type { BuildingDef, ItemId, RecipeDef } from '../types/game';

// Read-only catalog for the planning views. Offshore machines are simulated by
// tickSea and must not enter the mainland construction or crafting registries.
export const offshoreRecipes: RecipeDef[] = processes.map(p => ({
  id: 'sea/' + p.site + '/' + p.item,
  name: ITEMS[p.item].name,
  buildingId: p.site,
  inputs: Object.entries(p.input).map(([id, qty]) => ({ itemId: id as ItemId, qty })),
  outputs: [{ itemId: p.item, qty: p.qty }],
  durationSec: p.seconds,
  techRequired: p.tech,
}));
export const RECIPES = [...recipes, ...offshoreRecipes];
export type Machine = Pick<BuildingDef, 'id' | 'name' | 'eraRequired' | 'techRequired' | 'powerDemandMW' | 'waterDemandL'>;
export const machines: Record<string, Machine> = { ...mainland };
for (const [id, site] of Object.entries(sites)) {
  machines[id] = { id, name: id, techRequired: site.tech, eraRequired: TECH_MAP[site.tech].era, powerDemandMW: site.mw, waterDemandL: 0 };
}
export function recipeEra(r: RecipeDef) {
  return Math.max(machines[r.buildingId]?.eraRequired ?? 1, TECH_MAP[r.techRequired ?? '']?.era ?? 1);
}
