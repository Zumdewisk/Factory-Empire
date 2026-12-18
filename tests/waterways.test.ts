import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateWorld } from '../src/engine/worldGen';
import { extendWater } from '../src/engine/waterways';
import { migrateGameState } from '../src/engine/landExpansion';
import type { GameState, Tile } from '../src/types/game';

function ores(tiles: Tile[]) {
  const sums: Record<string, number> = {};
  for (const t of tiles) {
    if (!t.plotId || !t.deposit || t.deposit === 'wood') continue;
    const key = t.plotId + '/' + t.deposit;
    sums[key] = (sums[key] || 0) + t.depositAmount;
  }
  return sums;
}

test('the river stays connected through current and deeper future plots without losing ore', () => {
  for (const size of ['small', 'medium', 'large'] as const) {
    for (const pad of [36, 48]) {
      for (const seed of ['IRONVALLEY', 'delta', 'curve', 'spring']) {
        const old = generateWorld(seed, size, 'standard', pad, 3);
        const { tiles, width, expansion } = generateWorld(seed, size, 'standard', pad);
        const b = expansion.starterBounds;
        assert.deepEqual(ores(tiles), ores(old.tiles));
        for (let y = b.y; y < b.y + b.h; y++) {
          const i = y * width + b.x;
          assert.deepEqual(tiles.slice(i, i + b.w), old.tiles.slice(i, i + b.w));
        }
        for (const dir of [-1, 1]) {
          const edge = dir < 0 ? b.x : b.x + b.w - 1;
          const start = tiles.findIndex(t => t.x === edge && t.y >= b.y && t.y < b.y + b.h && t.biome === 'water');
          assert.ok(start >= 0);
          const seen = new Set([start]);
          for (const i of seen) {
            const t = tiles[i];
            assert.equal(t.elevation, 0);
            assert.equal(t.deposit, undefined);
            for (const j of [i - 1, i + 1, i - width, i + width]) {
              const next = tiles[j];
              if (next?.biome === 'water' && Math.abs(next.x - t.x) <= 1 && (next.x - edge) * dir >= 0) seen.add(j);
            }
          }
          assert.ok([...seen].some(i => tiles[i].x === edge + dir * pad), seed + '/' + size);
        }
      }
    }
  }
});

test('a lake crossing a plot seam tapers off on every side of the starter area', () => {
  const { tiles, width, expansion } = generateWorld('lake', 'medium', 'standard', 36, 3);
  const b = expansion.starterBounds;
  for (const [x, y, dx, dy] of [
    [b.x + 24, b.y, 0, -1], [b.x + 24, b.y + b.h - 1, 0, 1],
    [b.x, b.y + 24, -1, 0], [b.x + b.w - 1, b.y + 24, 1, 0],
  ]) {
    const at = (u: number, d: number) => tiles[(y + u * Math.abs(dx) + d * dy) * width + x + u * Math.abs(dy) + d * dx];
    for (let u = -5; u <= 5; u++) at(u, 0).biome = 'water';
    extendWater('lake', tiles, width, expansion);
    assert.notEqual(at(-1, 1).plotId, at(1, 1).plotId);
    for (let u = -5; u <= 5; u++) assert.equal(at(u, 1).biome, 'water');
    assert.equal(at(0, 4).biome, 'water');
    assert.notEqual(at(5, 4).biome, 'water');
    assert.notEqual(at(0, 8).biome, 'water');
  }
});

test('upgrading a save protects construction, remaining ore and purchases and runs only once', () => {
  const seed = 'delta';
  const world = generateWorld(seed, 'medium', 'standard', 36, 3);
  const fresh = generateWorld(seed, 'medium', 'standard');
  const crossing = world.tiles.filter((t, i) => t.biome !== 'water' && fresh.tiles[i].biome === 'water');
  const built = crossing.find(t => !t.deposit)!;
  built.buildingId = 'factory';
  world.expansion.plots[built.plotId!].purchased = true;
  const mine = crossing.find(t => t.deposit && t.deposit !== 'wood')!;
  mine.depositAmount = 13;
  const before = ores(world.tiles);
  const state = migrateGameState({ ...world, seed, version: 3, mapSize: 'medium' } as unknown as GameState);
  const restored = state.tiles[built.y * state.width + built.x];
  assert.equal(restored.buildingId, 'factory');
  assert.equal(restored.biome, built.biome);
  assert.ok(state.expansion!.plots[built.plotId!].purchased);
  assert.equal(state.tiles[mine.y * state.width + mine.x].biome, 'water');
  assert.deepEqual(ores(state.tiles), before);
  assert.equal(migrateGameState(state).tiles, state.tiles);
});

test('the island uses only the existing tiles and cuts a varying 2–4 tile coast', () => {
  for (const size of ['small', 'medium', 'large'] as const) {
    for (const seed of ['IRONVALLEY', 'island', 'delta']) {
      const before = generateWorld(seed, size, 'standard', 36, 4);
      const world = generateWorld(seed, size, 'standard');
      const { width, height, tiles, expansion } = world;
      assert.deepEqual(expansion, before.expansion);
      assert.equal(Object.keys(expansion.plots).length, 16);
      assert.equal(tiles.length, before.tiles.length);
      assert.equal(width, before.width);
      assert.equal(height, before.height);
      assert.deepEqual(ores(tiles), ores(before.tiles));
      const b = expansion.starterBounds;
      const depths = new Set<number>();
      for (let i = 0; i < tiles.length; i++) {
        const t = tiles[i];
        const old = before.tiles[i];
        assert.equal(t.plotId, old.plotId);
        if (!t.plotId) assert.deepEqual(t, old);
        if (t.x < 2 || t.y < 2 || t.x >= width - 2 || t.y >= height - 2) {
          assert.equal(t.biome, 'water');
        }
        if (t.biome !== 'water') continue;
        assert.equal(t.elevation, 0);
        assert.equal(t.deposit, undefined);
        if (old.biome === 'water') continue;
        // A newly flooded cell must be within four steps of the open sea.
        let nearSea = false;
        for (let dy = -4; dy <= 4; dy++) {
          for (let dx = -4; dx <= 4; dx++) {
            if (dx * dx + dy * dy > 16) continue;
            const x = t.x + dx, y = t.y + dy;
            if (x < 0 || y < 0 || x >= width || y >= height || !before.tiles[y * width + x].plotId) nearSea = true;
          }
        }
        assert.ok(nearSea);
      }
      for (let x = b.x; x < b.x + b.w; x++) {
        let d = 0;
        while (tiles[d * width + x].biome === 'water') d++;
        if (d <= 4) depths.add(d);
      }
      assert.ok(depths.size >= 2);
    }
  }
});

test('version 4 coast migration matches new seeds and spares existing infrastructure', () => {
  const seed = 'coast';
  const world = generateWorld(seed, 'medium', 'standard', 36, 4);
  const old = { ...world, seed, version: 4, mapSize: 'medium' } as unknown as GameState;
  const fresh = generateWorld(seed, 'medium', 'standard');
  const upgraded = migrateGameState(old);
  assert.deepEqual(upgraded.tiles, fresh.tiles);
  const i = world.tiles.findIndex(t => t.y === 0 && t.plotId && t.biome !== 'water');
  old.tiles[i].powerLineId = 'line';
  old.expansion!.plots[old.tiles[i].plotId!].purchased = true;
  const protectedWorld = migrateGameState(old);
  assert.deepEqual(protectedWorld.tiles[i], old.tiles[i]);
  assert.ok(protectedWorld.expansion!.plots[old.tiles[i].plotId!].purchased);
  assert.equal(migrateGameState(protectedWorld).tiles, protectedWorld.tiles);
});
