import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  stepSimulation,
  createNewGameState,
  recomputeGlobalStock,
  sellItemFromMarket,
} from '../src/engine/simulation';
import { migrateGameState } from '../src/engine/landExpansion';
import {
  sea,
  refuel, servesPort, PORT_RADIUS,
  cancelJob,
  requestMaterials,
  recover,
  ocean,
  terrain,
  build,
  purchase,
  commission,
  upgradePort,
  upgrade,
  stats,
  explore,
  pay,
  position,
  tickSea,
  gate,
  breakdown,
} from '../src/engine/maritime';
import { processes, sites } from '../src/data/maritime';
import { areaOf, cells, contains } from '../src/engine/siteArea';
import { placeBuilding, removePlacedBuildingForUndo, validatePlacement } from '../src/engine/placement';
import { MAX_ERA, TECH_MAP } from '../src/data/technologies';

function setup() {
  const s = createNewGameState({
    mode: 'campaign',
    mapSize: 'small',
    seed: 'island',
    difficulty: 'balanced',
    abundance: 'standard',
    startingMoney: 1e9,
    initialSpeed: 1,
    startingEra: 1,
    enableTutorial: false,
    sandboxOptions: {
      instantBuild: true,
      unlockAllTech: true,
      unlimitedMoney: true,
      unlimitedStorage: false,
    },
  });
  for (const plot of Object.values(s.expansion!.plots)) plot.purchased = true;
  s.researchPoints = 1e6;
  const m = sea(s);
  m.home = {
    steel: 100000,
    logs: 50000,
    tools: 1000,
    machinery: 1000,
    marine_fuel: 50000,
    electronic_components: 500,
    reinforced_alloy: 6000,
    mahogany_planks: 2000,
    titanium_alloy: 1000,
    reinforced_timber: 500,
    electronics: 250,
    advanced_components: 10,
  };
  const map = ocean(s);
  for (const kind of ['Harbor', 'Shipyard']) {
    assert.ok(map.east.some((x, y) => x >= 0 && !build(s, x, y, kind)));
  }
  const [home, yard] = m.buildings;
  assert.equal(commission(s, yard, home, 0), '');
  tickSea(s, 1);
  return { s, m, home, yard, map, v: m.ships[0] };
}
function connected() {
  const a = setup(),
    { s, v, map, m, home } = a;
  assert.equal(explore(s, v), '');
  for (let i = 0; i < 130; i++) {
    tickSea(s, 1);
    const p = position(s, v);
    if (v.phase === 'sailing')
      assert.ok(p.x > map.east[Math.round(p.y)] && !terrain(s, Math.round(p.x), Math.round(p.y)));
  }
  assert.ok(m.discovered);
  assert.equal(build(s, map.x, map.center, 'Harbor'), '');
  const port = m.buildings.at(-1)!;
  m.routes.push({
    id: 'supply',
    name: 'Supply',
    from: home.id,
    to: port.id,
    auto: true,
    refuel: true,
    out: [{ item: 'steel', qty: 200, reserve: 0 }],
    back: [{ item: 'logs', qty: 50, reserve: 0 }],
    minimum: 0,
    wait: 0,
    reserve: 0,
    paused: false,
    priority: false,
  });
  v.route = 'supply';
  return { ...a, port };
}
test('legacy era 8 remains and maritime milestones gate later eras', () => {
  const { s } = setup();
  delete s.maritime;
  s.sandboxOptions.unlockAllTech = false;
  s.currentEra = 8;
  s.unlockedTechs = s.unlockedTechs.filter((k) => TECH_MAP[k].era <= 8);
  const old = migrateGameState(structuredClone(s));
  assert.equal(old.currentEra, 8);
  assert.equal(MAX_ERA, 12);
  assert.deepEqual(old.unlockedTechs, s.unlockedTechs);
  assert.deepEqual(TECH_MAP.maritime.prerequisites, ['apex_fusion_reactors']);
  assert.ok(gate(old, 'maritime'));
  old.producedLifetime.advanced_reactor = 1;
  old.economy.money = 500000;
  assert.equal(gate(old, 'maritime'), '');
  for (const k of ['freight', 'ocean_alloys', 'volcanic']) assert.ok(gate(old, k));
});
test('expedition, locked territory, local spending, tropical workforce and independent grid', () => {
  const { s, m, map } = connected(),
    x = map.x,
    y = map.center;
  assert.ok(!validatePlacement(s, 'sales_tunnel', x + 2, y, 0).valid);
  assert.ok(build(s, x + 13, y, 'Small Diesel Generator'));
  assert.equal(purchase(s, x + 13, y), '');
  assert.ok(pay(s, true, 0, { steel: 301 }));
  assert.equal(build(s, x + 3, y - 2, "Workers' House"), '');
  assert.equal(build(s, x + 4, y, 'Tropical Lumber Mill'), '');
  tickSea(s, 10);
  assert.equal(m.people, 0);
  assert.equal(build(s, x + 3, y + 2, 'Small Diesel Generator'), '');
  s.utilities.powerEfficiency = 0;
  for (let i = 0; i < 40; i++) tickSea(s, 1);
  assert.ok(m.people > 0 && m.island.mahogany! > 0);
});
test('save in transit conserves cargo and prevents remote sales', () => {
  const { s, m, v } = connected();
  m.home.steel = 200;
  for (let i = 0; i < 20; i++) tickSea(s, 1);
  assert.equal(v.phase, 'sailing');
  assert.equal(v.tank, 20);
  recomputeGlobalStock(s);
  assert.deepEqual(breakdown(s, 'steel'), { home: 0, island: 300, transit: 200 });
  assert.equal(sellItemFromMarket(s, 'steel', 200).sold, 0);
  const loaded = migrateGameState(JSON.parse(JSON.stringify(s)));
  for (let i = 0; i < 150; i++) tickSea(loaded, 1);
  recomputeGlobalStock(loaded);
  assert.equal(loaded.globalStock.steel, 500);
  assert.equal(loaded.maritime?.island.steel, 500);
  assert.equal(loaded.maritime?.island.logs, 100);
  assert.equal(loaded.maritime?.deliveries, 2);
});
test('shipyard reserves slots, all three classes consume materials, upgrades and queue persist', () => {
  const { s, m, home, yard, v } = setup();
  s.sandboxOptions.instantBuild = false;
  assert.ok(commission(s, yard, home, 1));
  assert.equal(commission(s, yard, home, 0), '');
  assert.ok(commission(s, yard, home, 0));
  assert.equal(upgradePort(s, home), '');
  assert.equal(commission(s, yard, home, 1), '');
  assert.equal(upgradePort(s, home), '');
  assert.equal(commission(s, yard, home, 2), '');
  assert.ok(!m.home.reinforced_timber);
  assert.equal(upgrade(s, v, 'Cargo'), '');
  assert.equal(stats(v).capacity, 625);
  tickSea(s, 100);
  const copy = migrateGameState(structuredClone(s));
  assert.equal(copy.maritime!.jobs[0].time, 200);
  for (let i = 0; i < 3100; i++) tickSea(copy, 1);
  assert.deepEqual(
    copy.maritime!.ships.map((a) => a.size),
    [0, 0, 1, 2],
  );
});
test('every industrial recipe consumes its inputs and delivers the specified output', () => {
  for (const r of processes) {
    const { s, m } = setup();
    const id = 'process';
    m.buildings.push({
      id,
      x: 0,
      y: 0,
      tropical: false,
      kind: r.site,
      name: id,
      level: 1,
      output: r.item,
      progress: 0,
      paused: false,
      status: '',
    });
    m.home = { ...r.input };
    assert.ok(sites[r.site]);
    tickSea(s, r.seconds);
    assert.deepEqual(m.home, { [r.item]: r.qty });
  }
});
test('50 automated vessels share one stock without overbooking cargo', () => {
  const { s, m, v } = connected();
  m.home.steel = 750;
  for (let i = 1; i < 50; i++) m.ships.push({ ...structuredClone(v), id: String(i) });
  const start = performance.now();
  for (let i = 0; i < 600; i++) tickSea(s, 1);
  console.log('50 ships / 600 ticks ms', Math.round(performance.now() - start));
  recomputeGlobalStock(s);
  assert.equal(s.globalStock.steel, 1050);
  assert.ok(m.deliveries >= 4);
});

test('requests use an assigned route and emergency tow returns a visiting vessel without minting fuel', () => {
  const { s, m, v, home } = connected();
  m.routes[0].auto = false;
  assert.equal(requestMaterials(s, { steel: 600 }, m.routes[0]), '');
  assert.equal(m.routes[0].out[0].qty, 300);
  m.routes[0].auto = false;
  for (let i = 0; i < 110; i++) tickSea(s, 1);
  assert.equal(m.island.steel, 600);
  assert.notEqual(v.port, home.id);
  const fuel = v.tank;
  assert.equal(recover(s, v), '');
  for (let i = 0; i < 190; i++) tickSea(s, 1);
  assert.equal(v.port, home.id);
  assert.equal(v.tank, fuel);
});

test('Tropica trains move batches to a harbor without selling, even across a reload', () => {
  const { s, m, map } = connected(),
    x = map.x,
    y = map.center;
  for (const dx of [3,4]) assert.ok(placeBuilding(s,'railway',x+dx,y,1).ok);
  assert.ok(placeBuilding(s,'train_station',x+5,y,2).ok);
  assert.deepEqual(m.buildings.at(-1)?.area, {x:x+5,y,w:5,h:2});
  assert.equal(build(s,x+8,y+2,'Tropical Lumber Mill'), '');
  assert.equal(build(s,x+4,y-2,'Small Diesel Generator'), '');
  assert.equal(build(s,x+6,y-2,"Workers' House"), '');
  m.people = 30;
  const balance = s.economy.money;
  tickSea(s, 6);
  recomputeGlobalStock(s);
  assert.deepEqual(breakdown(s, 'mahogany'), { home: 0, transit: 1, island: 0 });
  for (const rail of m.buildings.filter(b => b.kind === 'railway' || b.kind === 'train_station')) {
    assert.equal(removePlacedBuildingForUndo(s,rail.id,0),false);
  }
  const copy = migrateGameState(structuredClone(s));
  tickSea(copy, 2);
  recomputeGlobalStock(copy);
  assert.deepEqual(breakdown(copy, 'mahogany'), { home: 0, transit: 0, island: 1 });
  assert.equal(copy.economy.money, balance);
  assert.equal(
    validatePlacement(copy, 'sales_tunnel', x, y, 1).reason,
    'Train selling tunnels are only available on the original island.',
  );
});

test('a partially built ship refunds unused materials only once and frees its slot', () => {
  const { s, m, yard, home } = setup();
  s.sandboxOptions.instantBuild = false;
  const steel = m.home.steel!;
  assert.equal(commission(s, yard, home, 0), '');
  tickSea(s, 150);
  const job = m.jobs[0];
  assert.equal(cancelJob(s, job), '');
  assert.ok(cancelJob(s, job));
  assert.equal(m.home.steel, steel - 150);
  assert.equal(commission(s, yard, home, 0), '');
});

test('all four gates allow an era 8 company to research in order without losing unlocks', () => {
  const { s, m } = connected();
  s.sandboxOptions.unlockAllTech = false;
  s.currentEra = 8;
  const original = s.unlockedTechs.filter((k) => TECH_MAP[k].era <= 8);
  s.unlockedTechs = [...original];
  s.economy.money = 15e6;
  s.producedLifetime = {
    advanced_reactor: 1,
    mahogany_planks: 4,
    refined_cobalt: 3,
    tungsten_ingot: 2,
    drill_head: 1,
  };
  m.deliveries = 2;
  m.ships.push({ ...m.ships[0], id: 'medium', size: 1 }, { ...m.ships[0], id: 'large', size: 2 });
  for (const tech of Object.values(TECH_MAP).filter((t) => t.era > 8)) {
    assert.ok(tech.prerequisites.every((k) => s.unlockedTechs.includes(k)));
    assert.equal(gate(s, tech.id), '');
    s.activeTechId = tech.id;
    stepSimulation(s, 1);
    assert.equal(s.currentEra, tech.era);
    assert.ok(s.unlockedTechs.includes(tech.id));
  }
  assert.ok(original.every((k) => s.unlockedTechs.includes(k)));
});

test('the volcano blocks construction while nearby flat seams support deep core mining', () => {
  const {s, m, map} = setup();
  const cone = map.volcano!;
  m.discovered = true;
  m.owned.push(terrain(s, cone.x, cone.y)!.key);
  m.island = { ...sites['Deep Core Miner'].bill };
  assert.match(build(s, cone.x, cone.y, 'Deep Core Miner'), /volcano/);
  const seams = [];
  for (const [y, row] of map.deposits.entries()) {
    for (const [i, item] of row.entries()) {
      const x = map.rows[y].west + i;
      const distance = Math.hypot(x - cone.x, y - cone.y);
      if (distance <= cone.radius) {
        assert.equal(item, null);
        assert.ok(terrain(s, x, y)?.volcano);
      }
      if (item !== 'volcanic_crystal') continue;
      assert.ok(distance >= cone.radius + 2 && distance <= cone.radius + 5);
      assert.equal(terrain(s, x, y)?.volcano, false);
      seams.push({x,y});
    }
  }
  assert.ok(seams.length > 10 && seams.length < 80);
  const {x,y} = seams[0];
  m.owned.push(terrain(s,x,y)!.key);
  assert.equal(build(s,x,y,'Deep Core Miner'), '');
  assert.equal(m.buildings.at(-1)?.output, 'volcanic_crystal');
  m.depleted[x + ',' + y] = 220;
  const loaded = structuredClone(s);
  assert.deepEqual(ocean(loaded).volcano, cone);
  assert.equal(terrain(loaded,x,y)?.left, 49780);
  assert.equal(terrain(loaded,x,y)?.resource, 'volcanic_crystal');
});

test('legacy saves keep worked ore and move the cone clear of existing infrastructure', () => {
  const {s,m,map} = setup();
  const {x,y} = map.volcano!;
  delete m.volcano;
  m.depleted[x + ',' + y] = 50;
  m.buildings.push({...m.buildings[0], x, y, tropical: true, kind: 'Deep Core Miner', id: 'legacy'});
  const loaded = structuredClone(s);
  const site = terrain(loaded,x,y)!;
  assert.equal(site.volcano,false);
  assert.equal(site.resource,'volcanic_crystal');
  assert.equal(site.left,49950);
  assert.ok(ocean(loaded).volcano);
  assert.deepEqual(ocean(structuredClone(loaded)).volcano,ocean(loaded).volcano);
});

test('food, water and diesel are limited by supplies and counted in consumption', () => {
  const {s,m,map} = connected();
  m.routes[0].paused = true;
  const y = map.center;
  for (const [i,kind] of ["Workers' House",'Small Diesel Generator','Food Distribution Center','Water Supply Station'].entries())
    assert.equal(build(s,map.x+3+(i%2)*3,y+Math.floor(i/2)*2,kind),'');
  const consumed = {};
  const fuel = m.island.marine_fuel!;
  const bread = m.island.bread!;
  for (let i=0;i<90;i++) tickSea(s,1,{},consumed);
  assert.deepEqual(consumed,{marine_fuel:fuel-m.island.marine_fuel!,bread:bread-m.island.bread!});
  assert.equal(m.waterCapacity,100);
  m.island.bread = m.food = 0;
  tickSea(s,1);
  const hungry = m.happiness;
  m.buildings.find(b => b.kind === 'Food Distribution Center')!.paused = true;
  tickSea(s,1);
  assert.equal(m.happiness,hungry);
  m.buildings.find(b => b.kind === 'Small Diesel Generator')!.paused = true;
  tickSea(s,1);
  assert.equal(m.waterCapacity,0);
});

test('port upgrades only affect nearby harbors on the same island', () => {
  const {s,m,home,v} = setup();
  const depot = {...home,id:'depot',kind:'Harbor Fuel Depot',x:home.x+PORT_RADIUS+1,area:undefined};
  m.buildings.push(depot);
  assert.equal(refuel(s,v),'');
  assert.equal(v.tank,stats(v).fuel*2);
  depot.x--;
  assert.equal(refuel(s,v),'');
  assert.equal(v.tank,stats(v).fuel*4);
  depot.tropical = true;
  assert.ok(!servesPort(depot,home));
  depot.tropical = false;
  depot.paused = true;
  assert.ok(!servesPort(depot,home));
});

test('ship fuel is counted once per leg, not again when refueling', () => {
  const {s,v} = connected();
  const consumed = {};
  for (let i=0;i<20;i++) tickSea(s,1,{},consumed);
  assert.equal(v.phase,'sailing');
  assert.deepEqual(consumed,{marine_fuel:stats(v).fuel});
  for (let i=0;i<90;i++) tickSea(s,1,{},consumed);
  assert.deepEqual(consumed,{marine_fuel:2*stats(v).fuel});
});

test('all sites reserve their recommended area including rotation and both coasts', () => {
  const {s,home,yard,port,map} = connected();
  const dimensions: Record<string,string[]> = {
    '5x3': ['Harbor'],
    '5x4': ['Shipyard','Automated Cargo Terminal'],
    '5x5': ['Advanced Assembly Plant'],
    '4x4': ['Mahogany Plantation','Deep Core Miner','Crystal Refinery'],
    '4x3': ['Advanced Metal Refinery','Heavy Mining Excavator','Alloy Foundry','Battery Factory'],
    '3x3': ['Advanced Mining Drill','Advanced Smelter','Composite Material Factory','Industrial Tool Factory',
      'Advanced Residential Building','Advanced Energy Storage Facility'],
    '3x2': ['Cargo Warehouse','Hardwood Sawmill','Food Distribution Center','Community Center',
      'Industrial Fuel Generator','Medical Center'],
    '2x2': ['Harbor Fuel Depot','Tropical Lumber Mill','Charcoal Kiln','Resin Extractor',
      "Workers' House",'Water Supply Station','Cargo Crane','Residential Apartment'],
    '2x1': ['Small Diesel Generator'],
  };
  assert.deepEqual(Object.keys(sites).sort(), Object.values(dimensions).flat().sort());
  for (const [size,names] of Object.entries(dimensions)) for (const name of names) {
    const d = sites[name];
    assert.equal(d.width+'x'+d.height,size,name);
  }
  for (const b of [home,yard,port]) {
    const area = areaOf(b);
    assert.ok(contains(area,b.x,b.y));
    assert.equal(area.h,5);
    assert.equal(area.w,b === yard ? 4 : 3);
    for (const {x,y} of cells(area)) {
      assert.equal(validatePlacement(s,'railway',x,y,1).valid,false);
    }
  }
  assert.equal(build(s,map.x+4,map.center,'Food Distribution Center',1),'');
  const area = areaOf(s.maritime!.buildings.at(-1)!);
  assert.equal(area.w,2);
  assert.equal(area.h,3);
  assert.equal(build(s,map.x+5,map.center+2,'Water Supply Station'),'Occupied');
  assert.equal(build(s,map.x+8,map.center,'Advanced Assembly Plant'),'Choose vacant owned land on the correct island');
});

test('legacy rail, cargo and tightly packed facilities survive migration without overlap', () => {
  const {s,m,map} = connected();
  const y = map.center;
  m.buildings = ['Harbor','Tropical Track','Tropical Freight Station','Tropical Lumber Mill'].map((kind,i) => ({
    ...m.buildings[2], area:undefined, rotation:undefined, x:map.x+i,y,kind,name:kind+' 1',id:String(i),
  }));
  const path = m.buildings.slice(0,3).reverse().map(({x,y})=>({x,y}));
  m.buildings[2].shuttle = {path, distance:.5, cargo:{mahogany:3}};
  const loaded = migrateGameState(structuredClone(s));
  const buildings = loaded.maritime!.buildings;
  assert.deepEqual(buildings.map(b=>b.kind),['Harbor','railway','train_station','Tropical Lumber Mill']);
  assert.deepEqual(buildings[2].shuttle,m.buildings[2].shuttle);
  const taken = new Set<string>();
  for (const b of buildings) for (const p of cells(areaOf(b))) {
    const key = p.x+','+p.y;
    assert.ok(!taken.has(key));
    taken.add(key);
  }
  assert.deepEqual(migrateGameState(structuredClone(loaded)).maritime!.buildings,buildings);
});

test('shared station rotates on Tropica and respects land and railway research', () => {
  const {s,map,m} = connected();
  const x = map.x+5, y = map.center-2;
  s.sandboxOptions.unlockAllTech = false;
  s.unlockedTechs = s.unlockedTechs.filter(k=>k !== 'railways');
  assert.equal(placeBuilding(s,'railway',x,y,0).ok,false);
  s.unlockedTechs.push('railways');
  assert.equal(placeBuilding(s,'train_station',x,y,1).ok,true);
  assert.deepEqual(m.buildings.at(-1)!.area,{x,y,w:2,h:5});
  assert.equal(placeBuilding(s,'railway',x+1,y+4,0).ok,false);
  assert.equal(placeBuilding(s,'railway',x+5,y,0).ok,false);
  s.sandboxOptions.unlimitedMoney = false;
  const before = s.economy.money;
  const track = placeBuilding(s,'railway',x-1,y,1);
  assert.ok(track.siteId && track.costPaid);
  assert.equal(before-s.economy.money,track.costPaid);
  assert.ok(removePlacedBuildingForUndo(s,track.siteId,track.costPaid));
  assert.equal(s.economy.money,before);
});
