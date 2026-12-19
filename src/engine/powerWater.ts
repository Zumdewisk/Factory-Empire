import { BUILDINGS } from '../data/buildings';
import { BuildingInstance, GameState } from '../types/game';
import {
  getMachinePowerMultiplier,
  getRotatedFootprint,
  getTile,
  getWaterWheelTiles,
} from './placement';
import { getLayoutCache } from './stateCache';

function buildingCenter(b: BuildingInstance): { cx: number; cy: number } {
  const def = BUILDINGS[b.defId];
  if (!def) return { cx: b.x + 0.5, cy: b.y + 0.5 };
  const { w, h } = getRotatedFootprint(def, b.rotation);
  return { cx: b.x + w * 0.5, cy: b.y + h * 0.5 };
}

// Fuel plants retain pilot output only when staffed and supplied with water.
export function plantEfficiency(b: BuildingInstance, waterEfficiency: number) {
  const d = BUILDINGS[b.defId];
  const staff = d.workersRequired ? Math.min(1, b.assignedWorkers / d.workersRequired) : 1;
  const water = d.waterDemandL ? (b.hasWater ? waterEfficiency : 0) : 1;
  const fuel = d.powerFuelItem!;
  return staff * water * (b.inputInventory[fuel] || b.storageInventory[fuel] ? 1 : 0.25);
}

export function updateUtilityGrids(state: GameState): void {
  const all = getLayoutCache(state).all;

  // --- WATER NETWORK ---
  const waterNodes: { b: BuildingInstance; radius: number; isSource: boolean }[] = [];
  let waterProducedL = 0;

  for (const b of all) {
    if (b.constructionProgress < 1) continue;
    const def = BUILDINGS[b.defId];
    if (!def) continue;

    if (def.waterOutputL && def.waterOutputL > 0) {
      let out = def.waterOutputL;
      if (b.level > 1) out *= 1 + (b.level - 1) * 0.2;
      waterProducedL += out;
      waterNodes.push({ b, radius: def.waterRadius || 6, isSource: true });
    } else if (def.isWaterPipe) {
      waterNodes.push({ b, radius: def.waterRadius || 3, isSource: false });
    }
  }

  const wetIds = new Set<string>();
  const wQueue: number[] = [];
  const wCenters = waterNodes.map((n) => buildingCenter(n.b));

  for (let i = 0; i < waterNodes.length; i++) {
    if (waterNodes[i].isSource) {
      wetIds.add(waterNodes[i].b.id);
      wQueue.push(i);
    }
  }

  let wHead = 0;
  while (wHead < wQueue.length) {
    const idx = wQueue[wHead++];
    const node = waterNodes[idx];
    const c1 = wCenters[idx];
    for (let j = 0; j < waterNodes.length; j++) {
      if (wetIds.has(waterNodes[j].b.id)) continue;
      const c2 = wCenters[j];
      const dx = c1.cx - c2.cx;
      const dy = c1.cy - c2.cy;
      // Pipes connect directly orthogonally (dist <= 2) or to towers within radius
      const reach = node.b.defId === 'water_pipe' && waterNodes[j].b.defId === 'water_pipe'
        ? 1.6
        : Math.max(node.radius, waterNodes[j].radius);
      if (dx * dx + dy * dy <= reach * reach) {
        wetIds.add(waterNodes[j].b.id);
        wQueue.push(j);
      }
    }
  }

  const wetNodes = waterNodes
    .map((n, i) => ({ n, c: wCenters[i] }))
    .filter((item) => wetIds.has(item.n.b.id));

  let waterConsumedL = 0;
  for (const b of all) {
    const def = BUILDINGS[b.defId];
    if (!def || b.constructionProgress < 1) continue;
    if (def.waterDemandL <= 0) {
      b.hasWater = true;
      continue;
    }

    const bc = buildingCenter(b);
    let connected = false;
    for (const wn of wetNodes) {
      const dx = bc.cx - wn.c.cx;
      const dy = bc.cy - wn.c.cy;
      const rad = wn.n.b.defId === 'water_pipe' ? 2.6 : wn.n.radius + 0.5;
      if (dx * dx + dy * dy <= rad * rad) {
        connected = true;
        break;
      }
    }
    b.hasWater = connected;
    if (connected) {
      const levelMult = b.level >= 5 ? 0.85 : 1;
      waterConsumedL += def.waterDemandL * levelMult;
    }
  }

  const waterEfficiency =
    waterConsumedL <= 0
      ? 1
      : waterProducedL <= 0
      ? 0
      : Math.min(1, waterProducedL / waterConsumedL);

  // --- ELECTRICITY GRID ---
  const powerNodes: { b: BuildingInstance; radius: number; isGen: boolean }[] = [];
  let powerProducedMW = 0;

  for (const b of all) {
    if (b.constructionProgress < 1) continue;
    const def = BUILDINGS[b.defId];
    if (!def) continue;

    if (def.powerOutputMW && def.powerOutputMW > 0) {
      let output = def.powerOutputMW;
      if (b.defId === 'water_wheel') {
        const { house, wheel } = getWaterWheelTiles(b.x, b.y, b.rotation);
        const hTile = getTile(state, house.x, house.y);
        const wTile = getTile(state, wheel.x, wheel.y);
        if (!wTile || wTile.biome !== 'water' || !hTile || hTile.biome === 'water') {
          output = 0;
        } else if (def.workersRequired > 0) {
          output *= Math.min(1, b.assignedWorkers / def.workersRequired);
        }
      } else if (b.defId === 'wind_turbine') {
        const tile = state.tiles[b.y * state.width + b.x];
        if (tile && tile.elevation >= 5) output *= 1.35;
      } else if (def.powerFuelItem) {
        output *= plantEfficiency(b, waterEfficiency);
      }
      if (output > 0 && b.level > 1) {
        output *= 1 + (b.level - 1) * 0.15;
      }
      if (output > 0) {
        powerProducedMW += output;
        powerNodes.push({ b, radius: def.powerRadius || 8, isGen: true });
      }
    } else if (def.isPowerLine || b.defId === 'electrical_substation') {
      powerNodes.push({ b, radius: def.powerRadius || 6, isGen: false });
    }
  }

  // BFS from generators through power lines/substations
  const energizedIds = new Set<string>();
  const queue: number[] = [];
  const centers = powerNodes.map((n) => buildingCenter(n.b));

  for (let i = 0; i < powerNodes.length; i++) {
    if (powerNodes[i].isGen) {
      energizedIds.add(powerNodes[i].b.id);
      queue.push(i);
    }
  }

  let head = 0;
  while (head < queue.length) {
    const idx = queue[head++];
    const node = powerNodes[idx];
    const c1 = centers[idx];
    for (let j = 0; j < powerNodes.length; j++) {
      if (energizedIds.has(powerNodes[j].b.id)) continue;
      const c2 = centers[j];
      const dx = c1.cx - c2.cx;
      const dy = c1.cy - c2.cy;
      const reach = Math.max(node.radius, powerNodes[j].radius) + 1.5;
      if (dx * dx + dy * dy <= reach * reach) {
        energizedIds.add(powerNodes[j].b.id);
        queue.push(j);
      }
    }
  }

  // Determine which consumers are connected to an energized node
  let powerConsumedMW = state.maritime?.homeMW || 0;
  const energizedNodes = powerNodes
    .map((n, i) => ({ n, c: centers[i] }))
    .filter((item) => energizedIds.has(item.n.b.id));

  for (const b of all) {
    const def = BUILDINGS[b.defId];
    if (!def || b.constructionProgress < 1) continue;
    if (def.powerDemandMW <= 0) {
      b.hasPower = true;
      continue;
    }

    const bc = buildingCenter(b);
    let connected = false;
    for (const en of energizedNodes) {
      const dx = bc.cx - en.c.cx;
      const dy = bc.cy - en.c.cy;
      const rad = en.n.radius + 0.5;
      if (dx * dx + dy * dy <= rad * rad) {
        connected = true;
        break;
      }
    }
    b.hasPower = connected;
    if (connected) {
      const levelMult = getMachinePowerMultiplier(def, b.level);
      powerConsumedMW += def.powerDemandMW * levelMult;
    }
  }

  const powerEfficiency =
    powerConsumedMW <= 0
      ? 1
      : powerProducedMW <= 0
      ? 0
      : Math.min(1, powerProducedMW / powerConsumedMW);

  state.utilities = {
    powerProducedMW: Math.round(powerProducedMW * 10) / 10,
    powerConsumedMW: Math.round(powerConsumedMW * 10) / 10,
    powerEfficiency,
    waterProducedL: Math.round(waterProducedL * 10) / 10,
    waterConsumedL: Math.round(waterConsumedL * 10) / 10,
    waterEfficiency,
  };
}
