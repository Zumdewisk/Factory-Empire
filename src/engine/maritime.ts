import { type Shuttle, advanceRail, dispatch, railSource, isStation, isTrack, stationLink } from './tropicalRail';
import { hashSeed, SeededNoise2D } from './prng';
import { adjacent, areaOf, cells, distanceSquared, islandRail, overlaps, siteDefinition, type SiteArea } from './siteArea';
import type { GameState, ItemId, Direction } from '../types/game';
import {
  sites,
  processes,
  sizes,
  slots,
  docks,
  handling,
  type Module,
  type Stock,
} from '../data/maritime';
import { isTileOwned } from './landExpansion';
import { tropicalCoast, tropicalVolcano } from './waterways';
import { ITEMS } from '../data/items';

export interface Point {
  x: number;
  y: number;
}
export interface Facility extends Point {
  area?: SiteArea;
  rotation?: Direction;
  shuttle?: Shuttle;
  id: string;
  kind: string;
  name: string;
  tropical: boolean;
  level: number;
  output?: ItemId;
  progress: number;
  status: string;
  paused: boolean;
}
export interface Order {
  item: ItemId;
  qty: number;
  reserve: number;
}
export interface Route {
  id: string;
  name: string;
  from: string;
  to: string;
  out: Order[];
  back: Order[];
  minimum: number;
  wait: number;
  paused: boolean;
  auto: boolean;
  reserve: number;
  refuel: boolean;
  priority: boolean;
}
export interface Ship {
  id: string;
  name: string;
  size: number;
  home: string;
  port: string;
  target: string;
  route: string;
  phase: 'idle' | 'loading' | 'sailing' | 'queue' | 'unloading' | 'tow';
  status: string;
  cargo: Stock;
  tank: number;
  time: number;
  duration: number;
  wait: number;
  depart: boolean;
  up: Record<Module, number>;
}
export interface Maritime {
  home: Stock;
  island: Stock;
  buildings: Facility[];
  ships: Ship[];
  routes: Route[];
  jobs: { yard: string; home: string; size: number; time: number }[];
  discovered: boolean;
  owned: string[];
  people: number;
  housing: number;
  jobsNeeded: number;
  power: number;
  demand: number;
  homeMW: number;
  charge: number;
  food: number;
  deliveries: number;
  railSales: number;
  volcano?: Point & { radius: number };
  legacySites?: string[];
  depleted: Record<string, number>;
  waterCapacity?: number;
  happiness: number;
}
export function sea(s: GameState): Maritime {
  if (s.maritime) return s.maritime;
  const volcano = maps.get(s)?.volcano;
  return (s.maritime = {
    ...(volcano ? { volcano } : {}),
    home: {},
    island: {},
    buildings: [],
    ships: [],
    routes: [],
    jobs: [],
    discovered: false,
    owned: [],
    people: 0,
    housing: 0,
    jobsNeeded: 0,
    power: 0,
    demand: 0,
    homeMW: 0,
    charge: 0,
    food: 0,
    deliveries: 0,
    railSales: 0,
    depleted: {},
    happiness: 0,
  });
}
const maps = new WeakMap<GameState, ReturnType<typeof generate>>();
function generate(s: GameState) {
  const coast = tropicalCoast(
    s.seed,
    2 * s.tiles.filter((t) => t.biome !== 'water').length,
    s.width + 64,
  );
  const east = new Array(s.height).fill(-1);
  for (const t of s.tiles) if (t.biome !== 'water') east[t.y] = Math.max(east[t.y], t.x);
  const noise = new SeededNoise2D(hashSeed(s.seed) + 1007);
  const m = s.maritime;
  const occupied = new Set(Object.keys(m?.depleted ?? {}));
  for (const b of m?.buildings ?? []) if (b.tropical) {
    for (const p of cells(areaOf(b))) occupied.add(p.x + ',' + p.y);
  }
  const volcano = m?.volcano ?? tropicalVolcano(coast, occupied);
  // Preserve worked deposits from the former eastern crystal region.
  if (m && !m.volcano && volcano) {
    m.volcano = volcano;
    m.legacySites = [...occupied];
  }
  const legacy = new Set(m?.legacySites);
  const deposits = coast.rows.map(({ west, east }, y) =>
    Array.from({ length: east - west + 1 }, (_, i) => {
      const x = west + i,
        dx = x - coast.x,
        dy = y - coast.center;
      const ridge = noise.noise(x / 12, y / 12);
      const patch = noise.noise(x / 7, y / 7);
      if (volcano && (!legacy.size || !legacy.has(x + ',' + y))) {
        const u = x - volcano.x, v = y - volcano.y;
        const distance = Math.hypot(u, v) - volcano.radius;
        if (distance <= 0) return null;
        if (distance <= 6) {
          // Six short seams with clear space between them for mining infrastructure.
          const angle = Math.atan2(v, u);
          if (distance >= 2 && distance <= 5 && Math.cos(angle * 6 + ridge) > 0.82)
            return 'volcanic_crystal';
          return null;
        }
      } else if (dx > 1.3 * coast.center + ridge * 8 && Math.abs(dy) < 0.44 * coast.center + patch * 7)
        return 'volcanic_crystal';
      if (dx < 10) return dx >= 4 ? 'mahogany' : null;
      if (ridge > 0.3)
        return patch < -0.2 ? 'cobalt_ore' : patch > 0.25 ? 'tungsten_ore' : 'titanium_ore';
      return patch > -0.08 ? 'mahogany' : null;
    }),
  );
  // Price the entire sector from the same deposits players can extract.
  const richness = new Map<string, number>();
  deposits.forEach((row, y) =>
    row.forEach((item, i) => {
      if (!item || item === 'mahogany') return;
      const a = Math.floor((coast.rows[y].west + i - coast.x + 2) / 12);
      const b = Math.floor((y - coast.center + 6) / 12);
      const key = a + ',' + b;
      richness.set(key, (richness.get(key) || 0) + (item === 'volcanic_crystal' ? 6 : 1));
    }),
  );
  return { ...coast, east, deposits, richness, volcano };
}
export function ocean(s: GameState) {
  if (!maps.has(s)) maps.set(s, generate(s));
  return maps.get(s)!;
}
export function terrain(s: GameState, x: number, y: number) {
  const m = ocean(s),
    row = m.rows[y];
  if (!row || x < row.west || x > row.east) return null;
  const dx = x - m.x,
    dy = y - m.center;
  const a = Math.floor((dx + 2) / 12),
    b = Math.floor((dy + 6) / 12),
    key = a + ',' + b;
  const resource = m.deposits[y][x - row.west] as ItemId | null;
  const owned = s.maritime?.owned || [];
  const adjacent =
    !owned.includes(key) &&
    [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ].some(([u, v]) => owned.includes([a + u, b + v].join(',')));
  const price = Math.round(
    (80000 + owned.length * 15000 + (m.richness.get(key) || 0) * 800) *
      (a * 12 > 1.3 * m.center - 12 && Math.abs(b * 12) < 0.44 * m.center + 6 ? 5 : 1),
  );
  return {
    key,
    volcano: !!m.volcano && (x - m.volcano.x) ** 2 + (y - m.volcano.y) ** 2 <= m.volcano.radius ** 2,
    resource,
    price,
    adjacent,
    owned: owned.includes(key),
    coastal: x === row.west,
    left: 50000 - (s.maritime?.depleted[x + ',' + y] || 0),
  };
}
export function gate(s: GameState, id: string) {
  if (s.sandboxOptions.unlockAllTech) return '';
  const money = s.sandboxOptions.unlimitedMoney ? Infinity : s.economy.money;
  const m = s.maritime,
    p = s.producedLifetime;
  if (id === 'maritime' && (!p.advanced_reactor || money < 500000))
    return 'Produce 1 Advanced Reactor and hold $500,000';
  if (id === 'freight' && (!m?.deliveries || !p.mahogany_planks || money < 1000000))
    return 'Deliver cargo, produce mahogany planks and hold $1M';
  if (
    id === 'ocean_alloys' &&
    (!m?.ships.some((v) => v.size === 1) ||
      !p.refined_cobalt ||
      !p.tungsten_ingot ||
      money < 2500000)
  )
    return 'Commission a medium ship, refine cobalt and tungsten and hold $2.5M';
  if (
    id === 'volcanic' &&
    (!m?.ships.some((v) => v.size === 2) || !p.drill_head || money < 5000000)
  )
    return 'Commission a large ship, produce a drill head and hold $5M';
  return '';
}
export const keys = (stock: Stock) => Object.keys(stock) as ItemId[];
export const sum = (stock: Stock) => Object.values(stock).reduce((a, b) => a + b, 0);
export function add(stock: Stock, id: ItemId, n: number) {
  stock[id] = (stock[id] || 0) + n;
  if (!stock[id]) delete stock[id];
}
export function breakdown(s: GameState, id: ItemId) {
  const island = s.maritime?.island[id] || 0,
    transit =
      (s.maritime?.ships.reduce((n, v) => n + (v.cargo[id] || 0), 0) || 0) +
      (s.maritime?.buildings.reduce((n, b) => n + (b.shuttle?.cargo[id] || 0), 0) || 0);
  return { island, transit, home: Math.max(0, (s.globalStock[id] || 0) - island - transit) };
}
export function totalStock(s: GameState, stock: Stock) {
  const m = s.maritime;
  if (!m) return;
  for (const b of m.buildings)
    if (b.shuttle) for (const k of keys(b.shuttle.cargo)) add(stock, k, b.shuttle.cargo[k]!);
  for (const inv of [m.home, m.island, ...m.ships.map((v) => v.cargo)])
    for (const k of keys(inv)) add(stock, k, inv[k]!);
}
function bins(s: GameState, tropical: boolean) {
  const m = sea(s);
  return tropical
    ? [m.island]
    : [
        m.home,
        ...Object.values(s.buildings)
          .filter((b) => b.constructionProgress >= 1)
          .flatMap((b) => [b.storageInventory, b.outputInventory]),
      ];
}
export function requestMaterials(s: GameState, bill: Stock, route: Route) {
  const m = sea(s);
  if (!m.routes.includes(route)) return 'Choose a supply route';
  const need = keys(bill)
    .map((item) => ({ item, qty: bill[item]! - (m.island[item] || 0), reserve: 0 }))
    .filter((o) => o.qty > 0);
  if (!need.length) return 'Materials already available';
  for (const o of need) {
    const line = route.out.find((a) => a.item === o.item);
    if (line) line.qty = Math.max(line.qty, o.qty);
    else route.out.push(o);
  }
  route.paused = false;
  if (s.unlockedTechs.includes('freight')) route.auto = true;
  const ready = m.ships.find((v) => v.route === route.id && v.port === route.from && v.phase === 'idle');
  if (ready) ready.depart = true;
  return ready ? '' : 'Supply order added. Assign a ship at the departure port.';
}
export function pay(s: GameState, tropical: boolean, price: number, bill: Stock = {}, rp = 0) {
  if (!s.sandboxOptions.unlimitedMoney && s.economy.money < price) return 'Insufficient funds';
  if (s.researchPoints < rp) return 'Insufficient RP';
  const sources = bins(s, tropical);
  for (const k of keys(bill)) {
    const short = bill[k]! - sources.reduce((a, b) => a + (b[k] || 0), 0);
    if (short > 0)
      return 'Need ' + short + ' ' + ITEMS[k].name + ' on ' + (tropical ? 'Tropica' : 'mainland');
  }
  for (const k of keys(bill)) {
    let left = bill[k]!;
    for (const b of sources) {
      const n = Math.min(left, b[k] || 0);
      if (n) add(b, k, -n);
      left -= n;
      if (!left) break;
    }
  }
  if (!s.sandboxOptions.unlimitedMoney) {
    s.economy.money -= price;
    s.economy.totalSpent += price;
  }
  s.researchPoints -= rp;
  return '';
}
export function purchase(s: GameState, x: number, y: number) {
  const t = terrain(s, x, y);
  if (!s.maritime?.discovered || !t?.adjacent || t.owned) return 'Select adjacent unowned land';
  const error = pay(s, true, t.price);
  if (!error) s.maritime.owned.push(t.key);
  return error;
}
function landError(s: GameState, area: SiteArea, tropical: boolean, ignore?: Facility) {
  if (s.maritime?.buildings.some(b => b !== ignore && overlaps(area, areaOf(b)))) return 'Occupied';
  for (const {x, y} of cells(area)) {
    if (tropical) {
      const t = terrain(s, x, y);
      if (t?.volcano) return 'Cannot build on the volcano';
      if (!t?.owned) return 'Choose vacant owned land on the correct island';
    } else {
      const tile = s.tiles[y * s.width + x];
      if (!tile || tile.x !== x || tile.y !== y || tile.biome === 'water' || tile.buildingId ||
          tile.powerLineId || tile.waterPipeId || tile.platformId || tile.undergroundBeltId ||
          tile.bridgeBeltId || !isTileOwned(s, x, y)) return 'Choose vacant owned land on the correct island';
    }
  }
  return '';
}

export function planSite(s: GameState, x: number, y: number, kind: string, rotation = 0, ignore?: Facility) {
  const def = siteDefinition(kind), tropical = x >= s.width;
  const coast = kind === 'Harbor' || kind === 'Shipyard';
  const swap = coast || rotation % 2 === 1;
  const w = swap ? def.height : def.width, h = swap ? def.width : def.height;
  const area = { x: coast && !tropical ? x-w+1 : x, y, w, h };
  if (!s.unlockedTechs.includes(def.tech) || (tropical && !s.maritime?.discovered))
    return { area, error: 'Research required' };
  if (tropical ? def.where === 'home' : def.where === 'tropic')
    return { area, error: 'Choose vacant owned land on the correct island' };
  if (!coast) {
    const error = landError(s, area, tropical, ignore);
    if (!error && !ignore && processes.some(p => p.site === kind) && !recipes(s,{kind,x,y,area}).length)
      return { area, error: 'Requires matching forest or researched deposit' };
    return { area, error };
  }
  // Try the centre of the quay first, then slide along an uneven shoreline.
  const offsets = Array.from({length: h}, (_, i) => i).sort((a,b) => Math.abs(a-h/2+.5)-Math.abs(b-h/2+.5));
  area.y -= offsets[0];
  if (!(tropical ? terrain(s,x,y)?.coastal : ocean(s).east[y] === x))
    return { area, error: 'Use the open coast facing the shipping channel' };
  for (const dy of offsets) {
    const candidate = { ...area, y: y-dy };
    if (!landError(s,candidate,tropical,ignore)) return { area: candidate, error: '' };
  }
  return { area, error: landError(s,area,tropical,ignore) };
}

export function migrateSites(s: GameState) {
  const buildings = s.maritime?.buildings ?? [];
  for (const b of buildings) {
    if (b.kind === 'Tropical Track' || b.kind === 'Tropical Freight Station') {
      const kind = b.kind === 'Tropical Track' ? 'railway' : 'train_station';
      if (b.name.startsWith(b.kind)) b.name = kind + b.name.slice(b.kind.length);
      b.kind = kind;
    }
  }
  for (const b of buildings) {
    if (b.area) continue;
    // Never evict a neighbour, move a resource or invalidate a saved train path.
    const tracks = isStation(b) ? buildings.filter(t => isTrack(t) && adjacent(b,t)) : [];
    const directions: Direction[] = isStation(b) ? [0,1,2,3] : [0,1];
    for (const rotation of directions) {
      const { area, error } = planSite(s,b.x,b.y,b.kind,rotation,b);
      if (error || tracks.some(track => !stationLink({...b, area, rotation},track))) continue;
      b.area = area;
      b.rotation = rotation;
      break;
    }
    b.area ??= areaOf(b);
  }
}

type ProductionSite = Pick<Facility, 'x' | 'y' | 'kind' | 'area'>;

function deposit(s: GameState, b: ProductionSite, item: ItemId, qty = 1) {
  let exhausted: Point | undefined;
  for (const p of cells(areaOf(b))) {
    const tile = terrain(s,p.x,p.y);
    if (tile?.resource !== item) continue;
    if (tile.left >= qty) return p;
    exhausted = p;
  }
  return exhausted;
}

export function recipes(s: GameState, b: ProductionSite) {
  return processes.filter(p => p.site === b.kind && s.unlockedTechs.includes(p.tech) &&
    (Object.keys(p.input).length || b.kind === 'Mahogany Plantation' || deposit(s,b,p.item)));
}

export function build(s: GameState, x: number, y: number, kind: string, rotation: Direction = 0) {
  if (!Object.hasOwn(sites, kind) && !islandRail(kind)) return 'Research required';
  const m = sea(s), def = siteDefinition(kind), tropical = x >= s.width;
  const {area, error: invalid} = planSite(s,x,y,kind,rotation);
  if (invalid) return invalid;
  const b: Facility = {
    x, y, kind, tropical, area, rotation,
    id: 'port' + s.nextEntityNum,
    name: kind + ' ' + (m.buildings.length + 1),
    level: 1, progress: 0, status: 'Ready', paused: false,
  };
  const choices = recipes(s, b);
  if (choices.length) b.output = choices[0].item;
  const error = pay(s, tropical, def.price, def.bill);
  if (error) return error;
  s.nextEntityNum++;
  m.buildings.push(b);
  return '';
}
export function cancelJob(s: GameState, j: Maritime['jobs'][number]) {
  const m = sea(s),
    index = m.jobs.indexOf(j);
  if (index < 0) return 'Order already closed';
  const d = sizes[j.size],
    fraction = Math.min(1, Math.max(0, j.time / d.seconds));
  const refund = Math.floor(d.price * fraction);
  m.jobs.splice(index, 1);
  if (!s.sandboxOptions.unlimitedMoney) {
    s.economy.money += refund;
    s.economy.totalSpent -= refund;
  }
  for (const k of keys(d.bill)) add(m.home, k, Math.floor(d.bill[k]! * fraction));
  return '';
}
export function used(m: Maritime, id: string) {
  return [...m.jobs, ...m.ships].filter((v) => v.home === id).length;
}
export function upgradePort(s: GameState, b: Facility) {
  if (
    b.kind !== 'Harbor' ||
    b.level >= 5 ||
    !s.unlockedTechs.includes(['', 'freight', 'containers', 'volcanic', 'propulsion'][b.level])
  )
    return 'Research required';
  const error = pay(s, b.tropical, 250000 * b.level ** 2, { steel: 100 * b.level });
  if (!error) b.level++;
  return error;
}
export function commission(s: GameState, yard: Facility, home: Facility, size: number) {
  const m = sea(s),
    d = sizes[size];
  if (
    !d ||
    yard.kind !== 'Shipyard' ||
    home.kind !== 'Harbor' ||
    home.tropical ||
    !m.buildings.includes(home) ||
    !m.buildings.includes(yard) ||
    !s.unlockedTechs.includes(d.tech) ||
    home.level <= size ||
    used(m, home.id) >= slots[home.level]
  )
    return 'Select a compatible home harbor with a free slot';
  const error = pay(s, false, d.price, d.bill);
  if (!error)
    m.jobs.push({
      yard: yard.id,
      home: home.id,
      size,
      time: s.sandboxOptions.instantBuild ? 0 : d.seconds,
    });
  return error;
}
export function stats(v: Ship) {
  const d = sizes[v.size],
    u = v.up;
  return {
    capacity: Math.round(d.capacity * (1 + 0.25 * u.Cargo)),
    fuel: Math.ceil(d.fuel * (1 - 0.12 * u.Efficiency)),
    seconds: Math.round(d.time / (1 + 0.2 * u.Engine + 0.08 * u.Navigation)),
    speed: 20 * (1 + 0.3 * u.Loading + 0.1 * u.Navigation),
  };
}
export function upgrade(s: GameState, v: Ship, k: Module) {
  const l = v.up[k];
  if (
    v.phase !== 'idle' ||
    l >= 3 ||
    !s.unlockedTechs.includes(['freight', 'containers', 'propulsion'][l])
  )
    return 'Dock idle ship and research next upgrade';
  const error = pay(
    s,
    sea(s).buildings.find((b) => b.id === v.port)!.tropical,
    100000 * (l + 1),
    [{ machinery: 5 }, { titanium_alloy: 15 }, { quantum_core: 1 }][l],
  );
  if (!error) v.up[k]++;
  return error;
}
export function explore(s: GameState, v: Ship) {
  const m = sea(s);
  if (
    m.discovered ||
    m.ships.some((a) => a.target === 'survey') ||
    v.size ||
    v.phase !== 'idle' ||
    !s.unlockedTechs.includes('overseas') ||
    (!s.sandboxOptions.unlockAllTech && (s.producedLifetime.marine_fuel || 0) < 100)
  )
    return 'Research Overseas Expansion and produce 100 Marine Fuel';
  const error = pay(s, false, 5000000, { steel: 500, logs: 250, marine_fuel: 100 }, 2500);
  if (!error) {
    v.phase = 'sailing';
    v.target = 'survey';
    v.duration = v.time = 60;
    v.status = 'Exploring';
  }
  return error;
}
export function position(s: GameState, v: Ship): Point {
  const m = sea(s),
    map = ocean(s);
  const dock = (id: string) => {
    const b = m.buildings.find((b) => b.id === id);
    return b ? { x: b.x + (b.tropical ? -1 : 1), y: b.y } : { x: map.x - 1, y: map.center };
  };
  const a = dock(v.port),
    b = dock(v.target);
  if (v.phase !== 'sailing' && v.phase !== 'tow') return a;
  const mid = s.width + 32,
    dx = Math.abs(a.x - mid),
    dy = Math.abs(b.y - a.y);
  const d = (1 - v.time / v.duration) * (dx + dy + Math.abs(b.x - mid));
  if (d < dx) return { x: a.x + Math.sign(mid - a.x) * d, y: a.y };
  if (d < dx + dy) return { x: mid, y: a.y + Math.sign(b.y - a.y) * (d - dx) };
  return { x: mid + Math.sign(b.x - mid) * (d - dx - dy), y: b.y };
}
function industry(s: GameState, m: Maritime, dt: number, produced: Stock, consumed: Stock) {
  let output = 0;
  const active = m.buildings.filter((b) => !b.paused),
    local = active.filter((b) => b.tropical);
  const has = (kind: string) => local.some((b) => b.kind === kind);
  m.homeMW = active.reduce((a, b) => a + (b.tropical ? 0 : siteDefinition(b.kind).mw), 0);
  m.power = m.demand = m.jobsNeeded = m.housing = 0;
  for (const b of local) {
    const d = siteDefinition(b.kind);
    m.jobsNeeded += d.workers;
    m.housing += d.beds;
    if (d.mw >= 0) m.demand += d.mw;
    else {
      const fuel = d.mw === -45 ? 1 : 3;
      if (b.progress <= 0 && !pay(s, true, 0, { marine_fuel: fuel })) {
        add(consumed, 'marine_fuel', fuel);
        b.progress += 60;
      }
      if (b.progress > 0) {
        m.power -= d.mw;
        b.progress -= dt;
        b.status = 'Generating';
      } else b.status = 'Needs Marine Fuel';
    }
  }
  const cap = local.filter((b) => b.kind === 'Advanced Energy Storage Facility').length * 18000;
  m.charge = Math.min(cap, m.charge);
  const draw = Math.min(m.charge / dt, Math.max(0, m.demand - m.power));
  m.charge = Math.max(0, Math.min(cap, m.charge + (m.power - m.demand) * dt));
  const power = m.demand ? Math.min(1, (m.power + draw) / m.demand) : 1;
  const bread = Math.ceil(m.people / 40);
  if (bread && m.food <= 0 && !pay(s, true, 0, { bread })) {
    m.food = 60;
    add(consumed, 'bread', bread);
  }
  m.waterCapacity = Math.floor(local.filter(b => b.kind === 'Water Supply Station').length * 100 * power);
  const water = Math.min(1, m.waterCapacity / Math.max(1, Math.ceil(m.people)));
  m.food = Math.max(0, m.food - dt);
  m.happiness =
    (0.2 +
      0.15 * water +
      0.2 * Number(m.food > 0) +
      0.1 * Number(m.food > 0 && has('Food Distribution Center')) +
      0.1 * Number(has('Community Center')) +
      0.1 * water * Number(has('Medical Center')) +
      0.15 * Math.min(1, m.jobsNeeded / Math.max(1, m.people))) *
    power;
  const target = m.housing * m.happiness;
  m.people +=
    Math.sign(target - m.people) * Math.min(Math.abs(target - m.people), dt * (1 + m.housing / 100));
  const labor = Math.min(1, Math.floor(m.people) / Math.max(1, m.jobsNeeded));
  const stations = local.filter(isStation);
  for (const station of stations) advanceRail(station, dt * power * labor, m.island);
  for (const b of active) {
    if (!b.output) continue;
    const p = processes.find((r) => r.site === b.kind && r.item === b.output)!;
    const rate = b.tropical ? power * labor : s.utilities.powerEfficiency;
    if (!rate) {
      b.status = 'Needs power or workforce';
      continue;
    }
    const extract = !keys(p.input).length && b.kind !== 'Mahogany Plantation';
    const source = extract && b.area ? deposit(s, b, p.item, p.qty) : b;
    if (!source) continue;
    const key = source.x + ',' + source.y;
    if (extract && (m.depleted[key] || 0) + p.qty > 50000) {
      b.status = 'Depleted';
      continue;
    }
    b.progress = Math.min(p.seconds, b.progress + dt * rate);
    b.status = Math.floor((100 * b.progress) / p.seconds) + '%';
    if (b.progress < p.seconds) continue;
    const error = pay(s, b.tropical, 0, p.input);
    if (error) {
      b.status = error;
      continue;
    }
    if (extract) m.depleted[key] = (m.depleted[key] || 0) + p.qty;
    const station = b.tropical && railSource(b, stations);
    const byTrain = station && dispatch(station, local, { [p.item]: p.qty });
    if (!byTrain) add(b.tropical ? m.island : m.home, p.item, p.qty);
    add(produced, p.item, p.qty);
    for (const k of keys(p.input)) add(consumed, k, p.input[k]!);
    output += p.qty;
    add(s.producedLifetime, p.item, p.qty);
    // A working freight connection frees the machine from local cart handling.
    b.progress = byTrain ? p.seconds * 0.2 : 0;
  }
  return output;
}
export function recover(s: GameState, v: Ship) {
  if (v.phase !== 'idle' || v.port === v.home) return 'Can only recover visiting ships';
  const error = pay(s, false, 150000 * (v.size + 1));
  if (error) return error;
  v.phase = 'tow';
  v.status = 'Emergency tow';
  v.target = v.home;
  v.route = '';
  v.depart = false;
  v.time = v.duration = stats(v).seconds * 3;
  return '';
}
export const PORT_RADIUS = 8;
export function servesPort(b: Facility, port: Facility) {
  return !b.paused && b.tropical === port.tropical && port.kind === 'Harbor' &&
    distanceSquared(areaOf(b), areaOf(port)) <= PORT_RADIUS ** 2;
}

export function refuel(s: GameState, v: Ship, reserve = 0) {
  const m = sea(s),
    port = m.buildings.find((b) => b.id === v.port);
  if (!port || v.phase !== 'idle') return 'Dock first';
  const fuel = stats(v).fuel;
  const extra = m.buildings.some(
    (b) => b.kind === 'Harbor Fuel Depot' && servesPort(b, port),
  );
  const need = Math.max(0, (extra ? 4 : 2) * fuel - v.tank);
  if (!need) return '';
  const available = bins(s, port.tropical).reduce((a, b) => a + (b.marine_fuel || 0), 0);
  const take = Math.min(need, Math.max(0, available - reserve));
  if (!take) return 'Waiting for fuel';
  const error = pay(s, port.tropical, 0, { marine_fuel: take });
  if (!error) v.tank += take;
  return error;
}
function sail(s: GameState, m: Maritime, v: Ship, dt: number, consumed: Stock) {
  const port = m.buildings.find((b) => b.id === v.port);
  const spec = stats(v);
  if (v.phase === 'sailing' || v.phase === 'tow') {
    v.time = Math.max(0, v.time - dt);
    if (v.time) return;
    if (v.target === 'survey') {
      m.discovered = true;
      m.owned.push('0,0');
      m.island = { steel: 400, logs: 200, marine_fuel: 60, bread: 50 };
      v.target = v.port;
      v.port = 'survey';
      v.time = v.duration;
      v.status = 'Returning';
      return;
    }
    v.port = v.target;
    v.target = '';
    v.phase = 'queue';
    return;
  }
  if (!port) return;
  const busy = m.ships.filter(
    (a) => a.port === v.port && ['loading', 'unloading'].includes(a.phase),
  ).length;
  const free = busy < docks[port.level];
  const speed =
    spec.speed *
    handling[port.level] *
    (1 +
      m.buildings.reduce(
        (n, b) =>
          n +
          (servesPort(b, port)
            ? { 'Cargo Crane': 0.25, 'Automated Cargo Terminal': 0.75, 'Cargo Warehouse': 0.1 }[
                b.kind
              ] || 0
            : 0),
        0,
      ));
  if (v.phase === 'queue') {
    if (!free) {
      v.status = 'Waiting for dock';
      return;
    }
    v.phase = 'unloading';
    v.time = sum(v.cargo) / speed + 2;
    v.status = 'Unloading';
    return;
  }
  if (v.phase === 'unloading') {
    if ((v.time -= dt) > 0) return;
    for (const k of keys(v.cargo)) add(port.tropical ? m.island : m.home, k, v.cargo[k]!);
    if (sum(v.cargo)) m.deliveries++;
    v.cargo = {};
    v.phase = 'idle';
    v.status = 'Docked';
    v.time = 0;
    return;
  }
  if (v.phase === 'loading') {
    if ((v.time -= dt) > 0) return;
    v.phase = 'sailing';
    v.status = 'At sea';
    v.time = v.duration;
    return;
  }
  const route = m.routes.find((r) => r.id === v.route);
  if (!route || route.paused || (!v.depart && (!route.auto || !s.unlockedTechs.includes('freight')))) {
    v.status = route?.paused ? 'Paused' : 'Docked';
    return;
  }
  const out = v.port === route.from;
  const dest = m.buildings.find((b) => b.id === (out ? route.to : route.from));
  if (
    !dest ||
    (!out && v.port !== route.to) ||
    dest.level <= v.size ||
    port.level <= v.size ||
    dest.tropical === port.tropical
  ) {
    v.status = 'Incompatible harbor';
    return;
  }
  if (!free || m.ships.some((a) => a.port === v.port && a.phase === 'queue')) {
    v.status = 'Waiting for dock';
    return;
  }
  if (route.refuel && v.tank < (v.home === dest.id ? 1 : 2) * spec.fuel) refuel(s, v, route.reserve);
  if (v.tank < (v.home === dest.id ? 1 : 2) * spec.fuel) {
    v.status = 'Waiting for fuel';
    return;
  }
  const orders = out ? route.out : route.back,
    load: Stock = {};
  const sources = bins(s, port.tropical);
  for (const o of orders) {
    const available = sources.reduce((n, b) => n + (b[o.item] || 0), 0) - (load[o.item] || 0);
    const reserve = o.item === 'marine_fuel' ? Math.max(route.reserve, o.reserve) : o.reserve;
    const qty = Math.min(spec.capacity - sum(load), o.qty, Math.floor(available - reserve));
    if (qty > 0) add(load, o.item, qty);
  }
  v.wait += dt;
  if (
    !v.depart &&
    orders.length &&
    (!route.wait || v.wait < route.wait) &&
    (route.priority ? !load[orders[0].item] : sum(load) * 100 < route.minimum * spec.capacity)
  ) {
    v.status = 'Waiting for cargo';
    return;
  }
  if (pay(s, port.tropical, 0, load)) return;
  v.tank -= spec.fuel;
  add(consumed, 'marine_fuel', spec.fuel);
  v.cargo = load;
  v.target = dest.id;
  v.phase = 'loading';
  v.status = 'Loading';
  v.wait = 0;
  v.depart = false;
  v.time = 2 + sum(load) / speed;
  v.duration = spec.seconds;
}
export function tickSea(s: GameState, dt: number, produced: Stock = {}, consumed: Stock = {}) {
  const m = s.maritime;
  if (!m || dt <= 0) return 0;
  const output = industry(s, m, dt, produced, consumed);
  for (const yard of m.buildings.filter((b) => b.kind === 'Shipyard' && !b.paused)) {
    const j = m.jobs.find((j) => j.yard === yard.id);
    if (!j || (j.time -= dt * s.utilities.powerEfficiency) > 0) continue;
    m.jobs.splice(m.jobs.indexOf(j), 1);
    const id = s.nextEntityNum++;
    const launch = s.sandboxOptions.instantBuild
      ? 0
      : Math.min(45, 5 + Math.abs(yard.y - m.buildings.find((b) => b.id === j.home)!.y) / 2);
    m.ships.push({
      id: 'ship' + id,
      name: sizes[j.size].name + ' ' + id,
      size: j.size,
      home: j.home,
      port: launch ? yard.id : j.home,
      target: launch ? j.home : '',
      route: '',
      phase: launch ? 'sailing' : 'idle',
      status: launch ? 'Launching' : 'Docked',
      cargo: {},
      tank: 0,
      time: launch,
      duration: launch,
      wait: 0,
      depart: false,
      up: { Engine: 0, Cargo: 0, Efficiency: 0, Loading: 0, Navigation: 0 },
    });
  }
  for (const v of m.ships) sail(s, m, v, dt, consumed);
  return output;
}
