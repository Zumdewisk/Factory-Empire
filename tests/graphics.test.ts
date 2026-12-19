import { drawOverviewBuildings } from '../src/engine/renderer';
import { hitsCone, coneScale } from '../src/engine/volcano';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detail } from '../src/engine/artDirection';
import { drawOcean, OVERVIEW_ZOOM } from '../src/engine/oceanRenderer';
import { build, ocean, purchase, sea } from '../src/engine/maritime';
import { bumpLayoutRevision, getRenderEffectsConfig } from '../src/engine/stateCache';
import { MIN_ZOOM, advanceCamera, focusCamera, stopCamera, zoomCamera } from '../src/engine/cameraMotion';
import { sampleMotion, markConstruction } from '../src/engine/visualMotion';
import { insertItemIntoBuilding, stepBeltsMotion } from '../src/engine/logistics';
import { placeBuilding, validatePlacement } from '../src/engine/placement';
import { createNewGameState } from '../src/engine/simulation';
import { placementMessage } from '../src/i18n/placementMessage';
import type { CameraState, Direction } from '../src/types/game';

function sandbox() {
  return createNewGameState({
    mode: 'campaign',
    mapSize: 'small',
    seed: 'IRONVALLEY',
    difficulty: 'balanced',
    abundance: 'standard',
    startingMoney: 30000,
    initialSpeed: 1,
    startingEra: 1,
    enableTutorial: false,
    sandboxOptions: {
      instantBuild: true,
      unlockAllTech: true,
      unlimitedMoney: false,
      unlimitedStorage: false,
    },
  });
}

function camera(rotation: Direction = 0): CameraState {
  return { x: 38, y: 36, zoom: 1, rotation };
}

test('zoom keeps the pointer over the same ground point at every rotation', () => {
  const expected = [
    [4, 2],
    [2, -4],
    [-4, -2],
    [-2, 4],
  ];
  for (const r of [0, 1, 2, 3] as const) {
    const c = camera(r);
    const [dx, dy] = expected[r];
    zoomCamera(c, 2, 64, 96);
    for (let i = 0; i < 60; i++) {
      advanceCamera(c, 1 / 60, 96, 96);
      assert.ok(Math.abs(c.x + dx / c.zoom - 38 - dx) < 1e-8);
      assert.ok(Math.abs(c.y + dy / c.zoom - 36 - dy) < 1e-8);
    }
    assert.equal(c.zoom, 2);
    assert.equal(advanceCamera(c, 0.01, 96, 96), false);
  }
});

test('focus clamps to the map, respects reduced motion and can be interrupted', () => {
  const c = camera();
  focusCamera(c, -5, 150);
  advanceCamera(c, 1 / 60, 96, 96, true);
  assert.deepEqual(c, { x: 0, y: 95, zoom: 1.35, rotation: 0 });
  zoomCamera(c, 10);
  advanceCamera(c, 1 / 60, 96, 96);
  assert.ok(c.zoom > 1.35 && c.zoom < 2.2);
  stopCamera(c);
  assert.equal(advanceCamera(c, 1, 96, 96), false);
  zoomCamera(c, 0.001);
  advanceCamera(c, 1 / 60, 96, 96, true);
  assert.equal(c.zoom, MIN_ZOOM);
  assert.ok(c.zoom < 0.015);
});

test('the production clock advances across wrap, pauses and stalls without changing the save', () => {
  const b = sandbox().buildings.b_1;
  b.status = 'running';
  b.recipeId = 'test';
  b.craftProgress = 0.94;
  const start = sampleMotion(b, 0, 20).machineTime;
  b.craftProgress = 0.06;
  b.producedTotal++;
  const snapshot = structuredClone(b);
  const mid = sampleMotion(b, 0.1, 20.1);
  assert.ok(mid.phase < 0.001 || mid.phase > 0.999);
  assert.equal(mid.produced, 0.1);
  const paused = { ...mid };
  assert.deepEqual(sampleMotion(b, 0.1, 34), paused);
  const t = sampleMotion(b, 0.2, 34.1).machineTime;
  assert.ok(Math.abs(t - start - 0.48) < 1e-8);
  assert.deepEqual(b, snapshot);
  b.status = 'missing_input';
  assert.equal(sampleMotion(b, 0.6, 34.5).machineTime, t);
  assert.equal(sampleMotion(b, 0.9, 34.8).machineTime, t);
});

test('consecutive craft ticks advance at high speed, assembly effects are per instance', () => {
  const b = sandbox().buildings.b_1;
  b.status = 'running';
  b.recipeId = 'test';
  sampleMotion(b, 0, 0);
  for (let i = 1; i <= 5; i++) {
    b.craftProgress = 0.1 * i;
    assert.ok(Math.abs(sampleMotion(b, 0.32 * i, i).phase - b.craftProgress) < 1e-8);
  }
  b.level++;
  assert.equal(sampleMotion(b, 1.6, 6).upgrade, 6);
  assert.equal(sampleMotion(b, 1.6, 7).upgrade, 6);
  const loaded = structuredClone(b);
  assert.equal(sampleMotion(loaded, 1.6, 8).upgrade, -Infinity);
  markConstruction(loaded, 1.6, 9);
  assert.equal(sampleMotion(loaded, 1.6, 9.1).upgrade, 9);
  b.level--;
  assert.equal(sampleMotion(b, 1.6, 10).upgrade, -Infinity);
});

test('an isolated belt carries real cargo, blocks and feeds a new neighbour', () => {
  const s = sandbox();
  const tile = s.tiles.find(
    ({ x, y }) =>
      x > 39 &&
      x < 54 &&
      y > 39 &&
      y < 54 &&
      [0, 1, 2].every((dx) => validatePlacement(s, 'conveyor_belt', x + dx, y, 1).valid)
  );
  assert.ok(tile);
  const { x, y } = tile;
  const belt = placeBuilding(s, 'conveyor_belt', x, y, 1).building;
  assert.ok(belt);
  assert.ok(insertItemIntoBuilding(belt, 'copper_ore', 0));
  const before = belt.beltItems[0].progress;
  stepBeltsMotion(s, 0.05, 1);
  assert.equal(belt.status, 'running');
  assert.ok(belt.beltItems[0].progress > before);
  for (let i = 2; i < 30; i++) stepBeltsMotion(s, 0.05, i);
  assert.equal(belt.status, 'blocked');
  const next = placeBuilding(s, 'conveyor_belt', x + 1, y, 1).building;
  assert.ok(next);
  stepBeltsMotion(s, 0.05, 30);
  assert.equal(next.beltItems[0].itemId, 'copper_ore');
  assert.equal(belt.beltItems.length, 0);
});

test('placement messages preserve validation details in Swedish and English', () => {
  const reason = 'Insufficient funds: need $90, have $10';
  assert.equal(placementMessage(reason, 'en'), reason);
  assert.equal(placementMessage(reason, 'sv'), 'Kostar $90. Du har $10');
  assert.equal(
    placementMessage('Must be placed on iron or copper deposit', 'sv'),
    'Kräver järnmalm eller kopparmalm'
  );
  assert.equal(placementMessage('Requires technology: example research', 'sv'), 'Kräver example_research');
});

test('Tropica is visible before research, stays locked and reuses terrain across camera changes', () => {
  const s = sandbox();
  s.currentEra = 1;
  s.unlockedTechs = [];
  s.sandboxOptions.unlockAllTech = false;
  const map = ocean(s);
  let islandTiles = 0;
  let frames = 0;
  const layer = {
    fillRect(x: number) {
      if (x >= s.width) islandTiles++;
    },
  };
  const ctx = {
    canvas: { ownerDocument: { createElement: () => ({ getContext: () => layer }) } },
    save() {}, restore() {}, transform() {}, fillText() {},
    translate() {}, scale() {}, beginPath() {}, moveTo() {}, lineTo() {}, fill() {}, fillRect() {},
    createRadialGradient: () => ({ addColorStop() {} }),
    drawImage() { frames++; },
  } as unknown as CanvasRenderingContext2D;
  const cam = { ...camera(), zoom: 0.06, x: map.width / 2, y: map.center };
  const draw = () => drawOcean(ctx, s, cam, 1280, 760, null, false, true);
  draw();
  const first = islandTiles;
  assert.ok(first > 0);
  cam.zoom = MIN_ZOOM;
  cam.rotation = 1;
  cam.x += 10;
  draw();
  assert.equal(frames, 2);
  assert.equal(islandTiles, first);
  bumpLayoutRevision(s);
  draw();
  assert.ok(islandTiles > first);
  assert.equal(s.maritime, undefined);
  s.unlockedTechs.push('maritime');
  assert.ok(purchase(s, map.x, map.center));
  assert.ok(build(s, map.x, map.center, 'Harbor'));
  assert.equal(sea(s).buildings.length, 0);
});

test('each higher graphics preset keeps terrain and building models visible farther into the overview', () => {
  const presets = ['ultra_low', 'performance', 'balanced', 'high', 'ultra'] as const;
  let previous = OVERVIEW_ZOOM;
  for (const preset of presets) {
    const threshold = detail[preset].detailZoom;
    assert.ok(threshold < previous && threshold >= MIN_ZOOM, preset);
    previous = threshold;
  }
});

test('changing quality at the same overview zoom switches buildings between markers and models', () => {
  const state = sandbox();
  const cam = { ...camera(), x: state.width / 2, y: state.height / 2, zoom: 0.1 };
  let shapes = 0;
  const layer = { fillRect() {} };
  const ctx = new Proxy({
    canvas: { ownerDocument: { createElement: () => ({ getContext: () => layer }) } },
    beginPath() { shapes++; },
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    measureText: () => ({ width: 10 }),
  }, {
    get: (target, key) => Reflect.get(target, key) ?? (() => {}),
  }) as unknown as CanvasRenderingContext2D;
  const draw = (quality: 'performance' | 'ultra') => {
    shapes = 0;
    drawOcean(ctx, state, cam, 1280, 760, null, false, true, 'sv', quality);
    return shapes;
  };
  const terrainShapes = draw('performance');
  assert.ok(draw('ultra') > terrainShapes);
  assert.equal(draw('performance'), terrainShapes);
});

test('both islands gain terrain detail at the same zoom and reuse it after rotation', () => {
  const state = sandbox();
  const map = ocean(state);
  const cam = { ...camera(), x: map.width / 2, y: map.center, zoom: 0.1 };
  const surfaces: HTMLCanvasElement[] = [];
  let mainland = 0, tropica = 0;
  const layer = {
    fillRect(x: number, _y: number, width: number) {
      if (width <= 1) return;
      if (x >= map.x * width) tropica++;
      else mainland++;
    },
  };
  const ctx = new Proxy({
    canvas: { ownerDocument: { createElement: () => ({ getContext: () => layer }) } },
    drawImage(surface: HTMLCanvasElement) {
      if (surface.width >= map.width) surfaces.push(surface);
    },
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    measureText: () => ({ width: 10 }),
  }, {
    get: (target, key) => Reflect.get(target, key) ?? (() => {}),
  }) as unknown as CanvasRenderingContext2D;
  const draw = (quality: 'balanced' | 'high') =>
    drawOcean(ctx, state, cam, 1280, 760, null, false, true, 'sv', quality);
  draw('balanced');
  mainland = tropica = 0;
  draw('high');
  assert.ok(mainland > 0 && tropica > 0);
  assert.ok(surfaces[1].width > surfaces[0].width);
  const painted = mainland + tropica;
  cam.rotation = 1;
  draw('balanced');
  draw('high');
  assert.equal(surfaces[2], surfaces[0]);
  assert.equal(surfaces[3], surfaces[1]);
  assert.equal(mainland + tropica, painted);
});

test('clicks on the raised crater select the volcano, not land behind it', () => {
  for (const zoom of [0.04, 0.3, 1, 2]) {
    const scale = coneScale(8, zoom);
    assert.ok(hitsCone(0, -400 * zoom, scale));
    assert.ok(hitsCone(0, 0, scale));
    assert.ok(!hitsCone(400 * zoom, 0, scale));
  }
});

test('overview uses explicit shadow and detail switches and restores the previous settings', () => {
  const state = sandbox();
  const cam = { ...camera(), x: state.width / 2, y: state.height / 2, zoom: 0.24 };
  const initial = getRenderEffectsConfig();
  const seen = new Set<string>();
  const ctx = new Proxy({
    beginPath() {
      const fx = getRenderEffectsConfig();
      seen.add([fx.showShadows,fx.showBuildingDetails].join('/'));
    },
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    measureText: () => ({ width: 10 }),
  }, { get: (target,key) => Reflect.get(target,key) ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
  drawOverviewBuildings(ctx,state,cam,1280,760,'ultra',{showShadows:false,showBuildingDetails:false});
  assert.deepEqual([...seen],['false/false']);
  seen.clear();
  drawOverviewBuildings(ctx,state,cam,1280,760,'performance',{showShadows:true,showBuildingDetails:true});
  assert.deepEqual([...seen],['true/true']);
  assert.deepEqual(getRenderEffectsConfig(),initial);
});
