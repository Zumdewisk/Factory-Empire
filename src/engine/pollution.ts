import { BUILDINGS } from '../data/buildings';
import { GameState } from '../types/game';
import { getLayoutCache } from './stateCache';

const POLLUTION_RADIUS = 11;

export function updatePollutionGrid(state: GameState): void {
  const size = state.width * state.height;
  if (!state.pollutionGrid || state.pollutionGrid.length !== size) {
    state.pollutionGrid = new Array<number>(size).fill(0);
  } else {
    state.pollutionGrid.fill(0);
  }

  const grid = state.pollutionGrid;
  const emitters: { x: number; y: number; amount: number }[] = [];
  const purifiers: { x: number; y: number; radius: number; power: number }[] = [];

  const cache = getLayoutCache(state);
  for (const b of cache.completedNonInfra) {
    const def = BUILDINGS[b.defId];
    if (!def) continue;

    if (def.pollutionOutput && def.pollutionOutput > 0) {
      // Active facilities emit full pollution; idle facilities emit 25% residual exhaust
      const activityFactor = b.status === 'running' ? 1 : 0.25;
      emitters.push({
        x: b.x + (def.width - 1) * 0.5,
        y: b.y + (def.height - 1) * 0.5,
        amount: def.pollutionOutput * activityFactor,
      });
    }

    if (b.defId === 'hospital' && b.status === 'running') {
      purifiers.push({ x: b.x, y: b.y, radius: 10, power: 10 });
    } else if (b.defId === 'water_treatment' && b.status === 'running') {
      purifiers.push({ x: b.x, y: b.y, radius: 9, power: 8 });
    }
  }

  if (emitters.length === 0) {
    state.pollutionAvg = 0;
    return;
  }

  // Diffuse emitter output onto nearby tiles
  const radiusSq = POLLUTION_RADIUS * POLLUTION_RADIUS;
  const invRadiusDenom = 1 / (POLLUTION_RADIUS + 0.5);
  for (const em of emitters) {
    const minX = Math.max(0, Math.floor(em.x - POLLUTION_RADIUS));
    const maxX = Math.min(state.width - 1, Math.ceil(em.x + POLLUTION_RADIUS));
    const minY = Math.max(0, Math.floor(em.y - POLLUTION_RADIUS));
    const maxY = Math.min(state.height - 1, Math.ceil(em.y + POLLUTION_RADIUS));

    for (let y = minY; y <= maxY; y++) {
      const dy = y - em.y;
      const dySq = dy * dy;
      const rowOffset = y * state.width;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - em.x;
        const distSq = dx * dx + dySq;
        if (distSq > radiusSq) continue;
        const falloff = 1 - Math.sqrt(distSq) * invRadiusDenom;
        grid[rowOffset + x] += em.amount * 2.1 * falloff * falloff;
      }
    }
  }

  // Apply natural forest scrubbing & civic medical/water purification
  for (let i = 0; i < size; i++) {
    if (grid[i] <= 0) continue;
    const tile = state.tiles[i];
    if (tile && tile.biome === 'forest') {
      grid[i] *= 0.65;
    }
  }

  for (const pur of purifiers) {
    const minX = Math.max(0, Math.floor(pur.x - pur.radius));
    const maxX = Math.min(state.width - 1, Math.ceil(pur.x + pur.radius));
    const minY = Math.max(0, Math.floor(pur.y - pur.radius));
    const maxY = Math.min(state.height - 1, Math.ceil(pur.y + pur.radius));
    const purRadiusSq = pur.radius * pur.radius;
    const invPurRadius = 1 / pur.radius;
    for (let y = minY; y <= maxY; y++) {
      const dy = y - pur.y;
      const dySq = dy * dy;
      const rowOffset = y * state.width;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - pur.x;
        const distSq = dx * dx + dySq;
        if (distSq > purRadiusSq) continue;
        const idx = rowOffset + x;
        if (grid[idx] > 0) {
          grid[idx] = Math.max(0, grid[idx] - pur.power * (1 - Math.sqrt(distSq) * invPurRadius));
        }
      }
    }
  }

  let sum = 0;
  let activeCount = 0;
  for (let i = 0; i < size; i++) {
    if (grid[i] > 100) grid[i] = 100;
    else grid[i] = Math.round(grid[i]);
    if (grid[i] > 0) {
      sum += grid[i];
      activeCount++;
    }
  }

  // Track city-wide average over populated/developed tiles or peak impact
  let housePollutionSum = 0;
  let houseCount = 0;
  for (const b of cache.all) {
    const def = BUILDINGS[b.defId];
    if (def?.housingCapacity || def?.requiresFertile) {
      housePollutionSum += getTilePollution(state, b.x, b.y);
      houseCount++;
    }
  }

  state.pollutionAvg =
    houseCount > 0
      ? Math.round(housePollutionSum / houseCount)
      : activeCount > 0
      ? Math.round(sum / Math.max(20, activeCount))
      : 0;
}

export function getTilePollution(state: GameState, x: number, y: number): number {
  if (!state.pollutionGrid || x < 0 || y < 0 || x >= state.width || y >= state.height) return 0;
  return state.pollutionGrid[y * state.width + x] || 0;
}
