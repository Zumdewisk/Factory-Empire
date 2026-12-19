import type { ExpansionState, Tile } from '../types/game';
import { hashSeed, mulberry32, SeededNoise2D } from './prng';

export const CONNECTED_WATER_VERSION = 4;
export const ISLAND_VERSION = 5;
export const BAYS_VERSION = 6;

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

  applyWater(tiles, width, expansion, water, noise);
}

// Trace the outside of the existing plots, including the four recessed corners.
// Never treat internal purchase boundaries or the starter area as open sea.
export function addCoast(seed: string, tiles: Tile[], width: number, expansion: ExpansionState) {
  const height = tiles.length / width;
  const coast = new SeededNoise2D(hashSeed(seed) + 733);
  const water = new Set<number>();
  const isPlot = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < width && y < height && !!tiles[y * width + x].plotId;

  // Sweep from each side. Sample along the edge rather than per tile so
  // adjacent columns form connected bays and headlands on the 1x1 grid.
  function sweep(x: number, y: number, dx: number, dy: number) {
    while (!isPlot(x, y)) {
      x += dx;
      y += dy;
      if (x < 0 || y < 0 || x >= width || y >= height) return;
    }
    const variation = coast.fbm(x * 0.09 + 0.31, y * 0.09 + 0.57, 3);
    let depth = Math.max(2, Math.min(4, Math.round(3 + 5 * variation)));
    // Taper exposed tips and wrap the water around the inside of a corner.
    for (const sign of [-1, 1]) {
      const tx = dy * sign;
      const ty = dx * sign;
      if (!isPlot(x + 4 * tx, y + 4 * ty)) depth = 4;
      if (isPlot(x + tx - dx, y + ty - dy)) {
        for (let u = 1; u < depth; u++) {
          for (let v = 1; u * u + v * v <= depth * depth; v++) {
            const gx = x + u * tx + (v - 1) * dx;
            const gy = y + u * ty + (v - 1) * dy;
            const i = gy * width + gx;
            if (isPlot(gx, gy) && !occupied(tiles[i])) water.add(i);
          }
        }
      }
    }
    for (let d = 0; d < depth; d++) {
      const i = (y + dy * d) * width + x + dx * d;
      if (tiles[i].plotId && !occupied(tiles[i])) water.add(i);
    }
  }
  for (let x = 0; x < width; x++) {
    sweep(x, 0, 0, 1);
    sweep(x, height - 1, 0, -1);
  }
  for (let y = 0; y < height; y++) {
    sweep(0, y, 1, 0);
    sweep(width - 1, y, -1, 0);
  }
  applyWater(tiles, width, expansion, water, coast, true);
}

// An additive pass keeps version 5 cloud deltas and existing shoreline builds intact.
export function carveBays(seed: string, tiles: Tile[], width: number, expansion: ExpansionState) {
  const height = tiles.length / width;
  const rng = mulberry32(hashSeed(seed) + 953);
  const noise = new SeededNoise2D(hashSeed(seed) + 1093);
  const phases = [rng(), rng(), rng()].map(p => p * Math.PI * 2);
  const water = new Set<number>();
  const radius = Math.min(49, Math.min(width, height) * 0.38);
  for (const t of tiles) {
    if (!t.plotId || occupied(t)) continue;
    const x = t.x + 0.5 - width / 2;
    const y = t.y + 0.5 - height / 2;
    // Round the map's corners, then vary the shoreline around the entire
    // island. Large bends cross plot seams, finer noise breaks up long runs.
    const dx = Math.max(0, Math.abs(x) - width / 2 + radius);
    const dy = Math.max(0, Math.abs(y) - height / 2 + radius);
    const inland = radius - Math.hypot(dx, dy);
    if (inland >= 17) continue;
    const angle = Math.atan2(y, x);
    const bends = 5 * Math.sin(7 * angle + phases[0])
      + 3.2 * Math.sin(11 * angle + phases[1])
      + 1.8 * Math.sin(17 * angle + phases[2]);
    const detail = noise.fbm(x * 0.075, y * 0.075, 3);
    const tip = Math.min(1, Math.min(dx, dy) / 18);
    const depth = Math.max(2, Math.min(17, 7 + bends + 7 * detail)) * (1 - 0.30 * tip);
    if (inland < depth) water.add(t.y * width + t.x);
  }
  applyWater(tiles, width, expansion, water, noise, true);
}

function applyWater(tiles: Tile[], width: number, expansion: ExpansionState,
  water: Set<number>, noise: SeededNoise2D, ocean = false) {
  const b = expansion.starterBounds;
  const banks = new Set<number>();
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
    t.elevation = Math.min(ocean ? 1 : 2, t.elevation);
    const sandy = noise.fbm((t.x - b.x) * 0.07, (t.y - b.y) * 0.07, 3) < 0.05;
    t.biome = sandy ? 'sand' : 'fertile';
    t.fertileQuality = sandy ? 0.45 : 1.35;
  }
}

// Separate coordinates keep the versioned mainland terrain and its cloud delta unchanged.
// Each row has an open western approach. Scale the radius from land, not map dimensions.
export function tropicalCoast(seed:string, area:number, offset:number) {
 const radius=Math.sqrt(area / Math.PI), center=Math.ceil(radius*1.1), phase=hashSeed(seed)%97;
 const rows=Array.from({length:2*center+1},(_,y)=>{
 const r=(y-center)/radius, span=Math.sqrt(Math.max(0,1-r*r))*radius;
 const bend=Math.sin(y*.19+phase)*span*.045+Math.cos(y*.071)*span*.05
 const west=Math.round(offset+center-span+bend),east=west+Math.round(span*2)-1;
 return {west,east}
 })
 return {rows,center,x:rows[center].west,width:offset+2*center+1,height:rows.length}
}

// Keep the cone, apron and crystal fields inland, even on an already developed island.
export function tropicalVolcano(coast: ReturnType<typeof tropicalCoast>, occupied: Set<string>) {
  const x = coast.x + Math.round(coast.center * 1.48), y = coast.center;
  for (const radius of [8, 6, 4, 2]) {
    const margin = radius + 6;
    for (let d = 0; d <= coast.center * 2; d++) {
      for (let j = -d; j <= d; j++) {
        const cy = y + j;
        if (cy < margin || cy + margin >= coast.height) continue;
        for (const cx of [x - d + Math.abs(j), x + d - Math.abs(j)]) {
          if (cx < coast.x + 12 || cx >= coast.width) continue;
          let clear = true;
          for (let v = -margin; v <= margin && clear; v++) {
            const row = coast.rows[cy + v];
            const span = Math.floor(Math.sqrt(margin ** 2 - v ** 2));
            if (cx - span < row.west + 3 || cx + span > row.east - 3) clear = false;
            if (!occupied.size || Math.abs(v) > radius) continue;
            const reach = Math.floor(Math.sqrt(radius ** 2 - v ** 2));
            for (let u = -reach; u <= reach; u++) {
              if (occupied.has((cx + u) + ',' + (cy + v))) { clear = false; break; }
            }
          }
          if (clear) return { x: cx, y: cy, radius };
        }
      }
    }
  }
  // An old save may have no free footprint at all.
  return null;
}
