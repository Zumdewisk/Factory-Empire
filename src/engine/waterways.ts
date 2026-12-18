import type { ExpansionState, Tile } from '../types/game';
import { hashSeed, mulberry32, SeededNoise2D } from './prng';

export const CONNECTED_WATER_VERSION = 4;

// Sample in starter-relative coordinates, including negative x in western regions.
// Keep these three draws first in the world RNG so old seeds retain their terrain.
export function riverProfile(rng: () => number, height: number) {
  const offset = (rng() - 0.5) * 6;
  const frequency = 0.08 + rng() * 0.05;
  const phase = rng() * Math.PI * 2;
  return (x: number) => ({
    center: Math.floor(height / 2) + 5 + offset + Math.sin(x * frequency + phase) * (height * 0.14),
    radius: 1.55 + Math.sin(x * 0.25) * 0.35,
  });
}

function occupied(t: Tile) {
  return t.buildingId || t.platformId || t.bridgeBeltId || t.undergroundBeltId || t.powerLineId || t.waterPipeId;
}

export function extendWater(seed: string, tiles: Tile[], width: number, expansion: ExpansionState) {
  const b = expansion.starterBounds;
  const river = riverProfile(mulberry32(hashSeed(seed)), b.h);
  const noise = new SeededNoise2D(hashSeed(seed) + 202);
  const water = new Set<number>();
  const banks = new Set<number>();
  const height = tiles.length / width;
  function mark(x: number, y: number) {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const i = y * width + x;
    if (tiles[i].plotId && !occupied(tiles[i])) water.add(i);
  }

  // Follow the same meander across every plot. On steep bends include the
  // nearest cell of the previous bank to keep a four-connected channel.
  for (const dir of [-1, 1]) {
    const edge = dir < 0 ? b.x : b.x + b.w - 1;
    let previous = river(edge - b.x);
    if (tiles[(b.y + Math.round(previous.center)) * width + edge].biome !== 'water') continue;
    for (let x = edge + dir; x >= 0 && x < width; x += dir) {
      const current = river(x - b.x);
      const join = Math.max(Math.floor(previous.center - previous.radius) + 1,
        Math.min(Math.ceil(previous.center + previous.radius) - 1, Math.round(current.center)));
      const low = Math.min(join, Math.floor(current.center - current.radius) + 1);
      const high = Math.max(join, Math.ceil(current.center + current.radius) - 1);
      for (let y = low; y <= high; y++) mark(x, b.y + y);
      previous = current;
    }
  }

  // Round off actual lake openings, including lakes from older or custom maps.
  // Read the whole edge so a shoreline can straddle two different purchases.
  for (const [x, y, dx, dy, length] of [
    [b.x, b.y, 0, -1, b.w], [b.x, b.y + b.h - 1, 0, 1, b.w],
    [b.x, b.y, -1, 0, b.h], [b.x + b.w - 1, b.y, 1, 0, b.h],
  ]) {
    const at = (u: number) => tiles[(y + u * Math.abs(dx)) * width + x + u * Math.abs(dy)];
    for (let u = 0; u < length;) {
      if (at(u).biome !== 'water') { u++; continue; }
      const start = u;
      while (u < length && at(u).biome === 'water') u++;
      const mid = (start + u - 1) / 2;
      const radius = (u - start) / 2;
      const profile = river(x - b.x);
      if (dx && Math.abs(mid - profile.center) <= radius && radius <= profile.radius + 0.5) continue;
      for (let j = start; j < u; j++) {
        const t = at(j);
        const depth = Math.sqrt(radius ** 2 - (j - mid) ** 2);
        const variation = noise.noise((t.x - b.x) * 0.3, (t.y - b.y) * 0.3);
        const reach = Math.max(1, Math.round(depth * 0.9 + variation));
        for (let d = 1; d <= reach; d++) mark(t.x + dx * d, t.y + dy * d);
      }
    }
  }

  for (const i of water) {
    const t = tiles[i];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (t.x + dx < 0 || t.x + dx >= width) continue;
        const j = i + dy * width + dx;
        if (tiles[j]?.plotId && !water.has(j)) banks.add(j);
      }
    }
  }

  for (const i of water) {
    const t = tiles[i];
    // Move conflicting ore inland within the same purchase, preserving mined amounts.
    if (t.deposit && t.deposit !== 'wood' && t.depositAmount > 0) {
      const plot = expansion.plots[t.plotId!];
      let best: Tile | undefined;
      let distance = Infinity;
      for (let y = plot.y; y < plot.y + plot.h; y++) {
        for (let x = plot.x; x < plot.x + plot.w; x++) {
          const j = y * width + x;
          const candidate = tiles[j];
          const d = (x - t.x) ** 2 + (y - t.y) ** 2;
          if (d >= distance || water.has(j) || banks.has(j) || occupied(candidate) ||
              candidate.biome === 'water' || candidate.deposit) continue;
          best = candidate;
          distance = d;
        }
      }
      if (!best) continue;
      best.deposit = t.deposit;
      best.depositAmount = t.depositAmount;
      best.biome = 'rock';
      best.fertileQuality = 0.45;
    }
    t.biome = 'water';
    t.elevation = 0;
    t.fertileQuality = 0.3;
    t.deposit = undefined;
    t.depositAmount = 0;
  }
  for (const i of banks) {
    const t = tiles[i];
    if (occupied(t) || t.deposit || t.biome === 'water') continue;
    t.elevation = Math.min(2, t.elevation);
    const sandy = noise.fbm((t.x - b.x) * 0.07, (t.y - b.y) * 0.07, 3) < 0.05;
    t.biome = sandy ? 'sand' : 'fertile';
    t.fertileQuality = sandy ? 0.45 : 1.35;
  }
}
