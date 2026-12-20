import type { ItemId } from '../types/game';
export type Stock = Partial<Record<ItemId, number>>;
export const sizes: {
  name: string;
  tech: string;
  capacity: number;
  time: number;
  fuel: number;
  price: number;
  seconds: number;
  bill: Stock;
}[] = [
  {
    name: 'Small',
    tech: 'maritime',
    capacity: 500,
    time: 60,
    fuel: 20,
    price: 500000,
    seconds: 300,
    bill: { steel: 300, logs: 200, tools: 50, machinery: 2 },
  },
  {
    name: 'Medium',
    tech: 'freight',
    capacity: 2500,
    time: 90,
    fuel: 65,
    price: 2500000,
    seconds: 900,
    bill: {
      steel: 1500,
      reinforced_alloy: 500,
      mahogany_planks: 250,
      tools: 100,
      electronic_components: 20,
      machinery: 4,
    },
  },
  {
    name: 'Large',
    tech: 'containers',
    capacity: 10000,
    time: 120,
    fuel: 180,
    price: 10000000,
    seconds: 1800,
    bill: {
      steel: 5000,
      reinforced_alloy: 2000,
      titanium_alloy: 500,
      reinforced_timber: 500,
      electronics: 250,
      advanced_components: 8,
    },
  },
];
export const slots = [0, 2, 4, 6, 10, 16],
  docks = [0, 1, 2, 3, 5, 8],
  handling = [0, 1, 1.5, 2, 3, 4];
export const modules = ['Engine', 'Cargo', 'Efficiency', 'Loading', 'Navigation'] as const;
export type Module = (typeof modules)[number];
type Site = {
  width: number;
  height: number;
  tech: string;
  workers: number;
  mw: number;
  price: number;
  bill: Stock;
  where: 'either' | 'home' | 'tropic';
  beds: number;
};
function site(
  width: number,
  height: number,
  tech: string,
  workers: number,
  mw: number,
  price: number,
  bill: Stock = { steel: 25 },
  where: Site['where'] = 'tropic',
  beds = 0,
): Site {
  return { width, height, tech, workers, mw, price, bill, where, beds };
}
export const sites: Record<string, Site> = {
  Harbor: site(5, 3, 'maritime', 0, 0, 180000, { steel: 100, logs: 50 }, 'either'),
  Shipyard: site(5, 4, 'maritime', 0, 15, 250000, { steel: 150, machinery: 3 }, 'home'),
  'Cargo Warehouse': site(3, 2, 'maritime', 0, 0, 40000, { steel: 25 }, 'either'),
  'Harbor Fuel Depot': site(2, 2, 'maritime', 0, 0, 60000, { steel: 30 }, 'either'),
  'Cargo Crane': site(2, 2, 'freight', 0, 0, 100000, { steel: 50, machinery: 2 }, 'either'),
  'Automated Cargo Terminal': site(5, 4,
    'containers',
    0,
    0,
    500000,
    { titanium_alloy: 25, electronics: 10 },
    'either',
  ),
  'Tropical Lumber Mill': site(2, 2, 'forestry', 10, 3, 25000),
  'Hardwood Sawmill': site(3, 2, 'forestry', 15, 5, 35000),
  'Charcoal Kiln': site(2, 2, 'forestry', 8, 2, 20000),
  'Resin Extractor': site(2, 2, 'forestry', 12, 4, 35000),
  'Mahogany Plantation': site(4, 4, 'forestry', 18, 3, 75000, { mahogany: 20 }),
  'Advanced Mining Drill': site(3, 3, 'seabed', 25, 20, 110000, { steel: 100, machinery: 2 }),
  'Heavy Mining Excavator': site(4, 3, 'ocean_alloys', 45, 35, 275000, {
    reinforced_alloy: 50,
    advanced_components: 4,
    machinery: 5,
  }),
  'Deep Core Miner': site(4, 4, 'volcanic', 65, 70, 900000, {
    titanium_alloy: 50,
    drill_head: 5,
    electronics: 10,
    advanced_battery: 5,
  }),
  'Advanced Smelter': site(3, 3, 'seabed', 30, 20, 120000, { steel: 100 }, 'either'),
  'Alloy Foundry': site(4, 3, 'ocean_alloys', 40, 25, 200000, { steel: 120 }, 'either'),
  'Advanced Metal Refinery': site(4, 3, 'seabed', 30, 18, 150000, { steel: 100 }, 'either'),
  'Industrial Tool Factory': site(3, 3, 'ocean_alloys', 40, 22, 260000, { steel: 150 }, 'either'),
  'Composite Material Factory': site(3, 3, 'freight', 20, 10, 130000, { steel: 75 }, 'either'),
  'Battery Factory': site(4, 3, 'ocean_alloys', 50, 30, 300000, { steel: 150 }, 'either'),
  'Crystal Refinery': site(4, 4, 'volcanic', 75, 55, 600000, { titanium_alloy: 50 }, 'either'),
  'Advanced Assembly Plant': site(5, 5, 'propulsion', 100, 80, 1200000, { titanium_alloy: 100 }, 'either'),
  "Workers' House": site(2, 2, 'overseas', 0, 1, 15000, { logs: 10 }, 'tropic', 40),
  'Residential Apartment': site(2, 2, 'freight', 0, 3, 60000, { mahogany_planks: 40 }, 'tropic', 125),
  'Advanced Residential Building': site(3, 3,
    'ocean_alloys',
    0,
    6,
    135000,
    { reinforced_timber: 30 },
    'tropic',
    300,
  ),
  'Food Distribution Center': site(3, 2, 'overseas', 0, 2, 18000),
  'Water Supply Station': site(2, 2, 'overseas', 0, 2, 18000),
  'Community Center': site(3, 2, 'freight', 0, 4, 50000),
  'Medical Center': site(3, 2, 'ocean_alloys', 0, 5, 90000),
  'Small Diesel Generator': site(2, 1, 'overseas', 0, -45, 30000),
  'Industrial Fuel Generator': site(3, 2, 'freight', 0, -180, 120000, { steel: 80, machinery: 3 }),
  'Advanced Energy Storage Facility': site(3, 3, 'propulsion', 0, 0, 500000, { advanced_energy_cell: 4 }),
};
export interface Process {
  site: string;
  input: Stock;
  item: ItemId;
  qty: number;
  seconds: number;
  tech: string;
}
function recipe(
  site: string,
  input: Stock,
  item: ItemId,
  qty: number,
  seconds: number,
  tech = sites[site].tech,
): Process {
  return { site, input, item, qty, seconds, tech };
}
export const processes = [
  recipe('Tropical Lumber Mill', {}, 'mahogany', 1, 6),
  recipe('Mahogany Plantation', {}, 'mahogany', 3, 10),
  recipe('Hardwood Sawmill', { mahogany: 2 }, 'mahogany_planks', 4, 8),
  recipe('Charcoal Kiln', { mahogany: 4 }, 'hardwood_charcoal', 6, 10),
  recipe('Resin Extractor', { mahogany: 3 }, 'tropical_resin', 2, 9),
  recipe(
    'Composite Material Factory',
    { mahogany_planks: 4, tropical_resin: 2, steel: 1 },
    'reinforced_timber',
    2,
    12,
  ),
  ...['Advanced Mining Drill', 'Heavy Mining Excavator'].flatMap((site) =>
    (['cobalt_ore', 'tungsten_ore', 'titanium_ore'] as const).map((item) =>
      recipe(
        site,
        {},
        item,
        site === 'Advanced Mining Drill' ? 2 : 6,
        8,
        item === 'titanium_ore' ? 'ocean_alloys' : sites[site].tech,
      ),
    ),
  ),
  recipe('Deep Core Miner', {}, 'volcanic_crystal', 2, 18),
  recipe('Advanced Metal Refinery', { cobalt_ore: 5, hardwood_charcoal: 2 }, 'refined_cobalt', 3, 10),
  recipe('Advanced Smelter', { tungsten_ore: 5, hardwood_charcoal: 3 }, 'tungsten_ingot', 2, 10),
  recipe(
    'Advanced Metal Refinery',
    { titanium_ore: 6, chemicals: 2 },
    'titanium_ingot',
    3,
    14,
    'ocean_alloys',
  ),
  recipe('Alloy Foundry', { titanium_ingot: 3, steel: 2, refined_cobalt: 1 }, 'titanium_alloy', 3, 15),
  recipe(
    'Composite Material Factory',
    { tropical_resin: 3, reinforced_timber: 2, titanium_alloy: 1 },
    'advanced_composite',
    2,
    15,
    'ocean_alloys',
  ),
  recipe(
    'Industrial Tool Factory',
    { tungsten_ingot: 3, titanium_alloy: 2, tools: 1 },
    'drill_head',
    1,
    20,
  ),
  recipe(
    'Battery Factory',
    { refined_cobalt: 3, copper_ingot: 4, tropical_resin: 2, electronic_components: 2 },
    'advanced_battery',
    2,
    18,
  ),
  recipe(
    'Crystal Refinery',
    { volcanic_crystal: 5, chemicals: 2, advanced_components: 1 },
    'refined_crystal',
    2,
    22,
  ),
  recipe(
    'Advanced Assembly Plant',
    { refined_crystal: 2, advanced_battery: 3, titanium_alloy: 2, advanced_composite: 2 },
    'advanced_energy_cell',
    1,
    30,
  ),
  recipe(
    'Advanced Assembly Plant',
    {
      refined_crystal: 5,
      titanium_alloy: 10,
      advanced_battery: 4,
      electronics: 8,
      tropical_resin: 5,
      advanced_energy_cell: 2,
    },
    'quantum_core',
    1,
    60,
  ),
];
