import { CONNECTED_WATER_VERSION, ISLAND_VERSION, BAYS_VERSION, carveBays, addCoast, extendWater, riverProfile } from './waterways';
import {
  buildExpansionState,
  EXPANSION_MINERALS,
  EXPANSION_REGION_MAP,
  EXPANSION_RING_PAD,
  LEGACY_RING_PAD,
  getBaseStarterDimensions,
} from '../data/expansions';
import {
  BiomeType,
  DepositType,
  ExpansionState,
  MapSize,
  ResourceAbundance,
  Tile,
} from '../types/game';
import { hashSeed, mulberry32, SeededNoise2D } from './prng';

export function getMapDimensions(size: MapSize): { width: number; height: number } {
  const base = getBaseStarterDimensions(size);
  return {
    width: base.width + EXPANSION_RING_PAD * 2,
    height: base.height + EXPANSION_RING_PAD * 2,
  };
}

function depositBaseAmount(type: DepositType, abundance: ResourceAbundance, rng: () => number): number {
  const mult = abundance === 'scarce' ? 0.65 : abundance === 'rich' ? 1.65 : 1.0;
  let base = 1000;
  if (type === 'wood') base = 350;
  else if (type === 'stone' || type === 'coal') base = 1200;
  else if (type === 'iron' || type === 'copper') base = 1100;
  else if (type === 'oil') base = 1600;
  else if (type === 'rare') base = 900;
  else if (type in EXPANSION_MINERALS) {
    const rarity = EXPANSION_MINERALS[type as keyof typeof EXPANSION_MINERALS].rarity;
    base =
      rarity === 'common'
        ? 1800
        : rarity === 'uncommon'
        ? 1500
        : rarity === 'rare'
        ? 1250
        : rarity === 'very_rare'
        ? 1050
        : 900;
  }
  return Math.round(base * mult * (0.85 + rng() * 0.35));
}

function soilQuality(biome: BiomeType): number {
  if (biome === 'fertile') return 1.35;
  if (biome === 'grassland') return 0.95;
  if (biome === 'forest') return 0.85;
  if (biome === 'sand' || biome === 'rock') return 0.45;
  return 0.3;
}

export function generateWorld(
  seed: string,
  mapSize: MapSize,
  abundance: ResourceAbundance,
  pad = EXPANSION_RING_PAD,
  terrainVersion = BAYS_VERSION
): {
  width: number;
  height: number;
  tiles: Tile[];
  startX: number;
  startY: number;
  expansion: ExpansionState;
} {
  const base = getBaseStarterDimensions(mapSize);
  const width = base.width + pad * 2;
  const height = base.height + pad * 2;
  const expansion = buildExpansionState(mapSize, pad);

  const numericSeed = hashSeed(seed);
  const rng = mulberry32(numericSeed);
  const elevNoise = new SeededNoise2D(numericSeed + 101);
  const moistNoise = new SeededNoise2D(numericSeed + 202);
  const forestNoise = new SeededNoise2D(numericSeed + 303);
  const mineralNoise = new SeededNoise2D(numericSeed + 404);

  function landBiome(lx: number, ly: number, elevation: number, nearWater: boolean, allowTrees: boolean): BiomeType {
    const m = moistNoise.fbm(lx * 0.07, ly * 0.07, 3);
    const f = forestNoise.fbm(lx * 0.11, ly * 0.11, 3);
    if (elevation >= 7) return 'mountain';
    if (elevation >= 5) return m < -0.1 ? 'rock' : 'hill';
    if (nearWater && elevation <= 2 && m < 0.05) return 'sand';
    if (nearWater || m > 0.2) return 'fertile';
    if (allowTrees && f > 0.12) return 'forest';
    return m < -0.25 ? 'rock' : 'grassland';
  }

  // Starter-local center (mirrors original worldGen inside [pad .. pad + base.width))
  const localCx = Math.floor(base.width * 0.5);
  const localCy = Math.floor(base.height * 0.5);
  const cx = pad + localCx;
  const cy = pad + localCy;

  // Winding river & lake in starter coordinates
  const river = riverProfile(rng, base.height);
  const lakeX = Math.floor(base.width * (0.24 + rng() * 0.16));
  const lakeY = Math.floor(base.height * (0.24 + rng() * 0.16));
  const lakeR = Math.max(3, Math.floor(base.width * 0.065));

  const tiles: Tile[] = new Array(width * height);

  // 1. Initialize all tiles across full expanded grid
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const inStarter =
        x >= pad && x < pad + base.width && y >= pad && y < pad + base.height;

      if (inStarter) {
        const lx = x - pad;
        const ly = y - pad;
        const distCenter = Math.hypot(lx - localCx, ly - localCy);

        const n = elevNoise.fbm(lx * 0.055, ly * 0.055, 4);
        const ridge = Math.abs(elevNoise.fbm(lx * 0.035 + 11, ly * 0.035 + 7, 3));
        let rawElev = 3.2 + n * 4.5 + (ridge > 0.35 ? (ridge - 0.35) * 11 : 0);

        if (distCenter < 9) {
          const blend = Math.max(0, 1 - distCenter / 9);
          rawElev = rawElev * (1 - blend) + 3.1 * blend;
        }

        const { center, radius } = river(lx);
        const rDist = Math.abs(ly - center);
        const lDist = Math.hypot(lx - lakeX, ly - lakeY);
        const isRiver = rDist < radius;
        const isLake = lDist < lakeR + moistNoise.noise(lx * 0.2, ly * 0.2) * 1.4;

        let elevation = Math.max(1, Math.min(9, Math.round(rawElev)));
        let biome: BiomeType = 'grassland';

        if (isRiver || isLake) {
          elevation = 0;
          biome = 'water';
        } else {
          const nearWater = rDist < 3.2 || lDist < lakeR + 2.2;
          biome = landBiome(lx, ly, elevation, nearWater, distCenter > 4.5);
        }

        const fertileQuality = soilQuality(biome);

        let deposit: DepositType | undefined;
        let depositAmount = 0;

        if (biome === 'forest') {
          deposit = 'wood';
          depositAmount = depositBaseAmount('wood', abundance, rng);
        } else if (biome === 'sand') {
          if (rng() < 0.45) {
            deposit = 'sand';
            depositAmount = depositBaseAmount('sand', abundance, rng);
          } else if (rng() < 0.25) {
            deposit = 'clay';
            depositAmount = depositBaseAmount('clay', abundance, rng);
          }
        }

        tiles[idx] = {
          x,
          y,
          elevation,
          biome,
          deposit,
          depositAmount,
          fertileQuality,
          buildingId: null,
          platformId: null,
          bridgeBeltId: null,
          undergroundBeltId: null,
          powerLineId: null,
          waterPipeId: null,
        };
      } else {
        // Unclaimed corners stay under water. Plot terrain is filled below.
        tiles[idx] = {
          x,
          y,
          elevation: 0,
          biome: 'water',
          depositAmount: 0,
          fertileQuality: 0.3,
          buildingId: null,
          platformId: null,
          bridgeBeltId: null,
          undergroundBeltId: null,
          powerLineId: null,
          waterPipeId: null,
        };
      }
    }
  }

  // 2. Starter-sector resource clusters (within [pad .. pad + base.width))
  const placeStarterCluster = (
    lx: number,
    ly: number,
    radius: number,
    type: DepositType,
    allowFlat = false
  ) => {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const px = lx + dx;
        const py = ly + dy;
        if (px < 1 || py < 1 || px >= base.width - 1 || py >= base.height - 1) continue;
        const d = Math.hypot(dx, dy);
        if (d > radius + rng() * 0.5) continue;
        const gx = pad + px;
        const gy = pad + py;
        const tile = tiles[gy * width + gx];
        if (tile.biome === 'water') continue;
        if (!allowFlat && tile.elevation < 2 && type === 'rare') continue;
        if (type === 'oil' && tile.elevation > 4) continue;
        if (!tile.deposit || tile.deposit === 'wood') {
          if (tile.biome === 'forest') tile.biome = 'grassland';
          if (type === 'stone' || type === 'iron' || type === 'coal') {
            if (tile.biome === 'grassland') tile.biome = 'rock';
          }
          tile.deposit = type;
          tile.depositAmount = depositBaseAmount(type, abundance, rng);
        }
      }
    }
  };

  placeStarterCluster(localCx - 7, localCy - 5, 2, 'wood', true);
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const px = localCx - 7 + dx;
      const py = localCy - 5 + dy;
      if (px >= 0 && py >= 0 && px < base.width && py < base.height) {
        const t = tiles[(pad + py) * width + (pad + px)];
        if (t.biome !== 'water') {
          t.biome = 'forest';
          t.deposit = 'wood';
          t.depositAmount = depositBaseAmount('wood', abundance, rng);
        }
      }
    }
  }

  placeStarterCluster(localCx + 7, localCy - 6, 2, 'stone', true);
  placeStarterCluster(localCx - 8, localCy + 2, 2, 'iron', true);
  placeStarterCluster(localCx + 8, localCy + 1, 2, 'coal', true);
  placeStarterCluster(localCx - 3, localCy + 7, 1, 'clay', true);
  placeStarterCluster(localCx + 3, localCy + 8, 1, 'sand', true);

  const patchScale = mapSize === 'small' ? 1 : mapSize === 'medium' ? 2 : 4;
  const clusterTypes: { type: DepositType; count: number; minDist: number; radius: number }[] = [
    { type: 'stone', count: 3 * patchScale, minDist: 12, radius: 2 },
    { type: 'iron', count: 3 * patchScale, minDist: 14, radius: 2 },
    { type: 'coal', count: 3 * patchScale, minDist: 14, radius: 2 },
    { type: 'copper', count: 3 * patchScale, minDist: 15, radius: 2 },
    { type: 'clay', count: 2 * patchScale, minDist: 11, radius: 2 },
    { type: 'sand', count: 2 * patchScale, minDist: 11, radius: 2 },
    { type: 'oil', count: 2 * patchScale, minDist: 18, radius: 2 },
    { type: 'rare', count: Math.max(2, patchScale * 2), minDist: 20, radius: 2 },
  ];

  for (const spec of clusterTypes) {
    let placed = 0;
    let attempts = 0;
    while (placed < spec.count && attempts < 200) {
      attempts++;
      const rx = 3 + Math.floor(rng() * (base.width - 6));
      const ry = 3 + Math.floor(rng() * (base.height - 6));
      const d = Math.hypot(rx - localCx, ry - localCy);
      if (d < spec.minDist) continue;
      const t = tiles[(pad + ry) * width + (pad + rx)];
      if (t.biome === 'water') continue;
      const mn = mineralNoise.noise(rx * 0.15, ry * 0.15);
      if (mn < -0.35 && attempts < 140) continue;
      placeStarterCluster(rx, ry, spec.radius, spec.type, true);
      placed++;
    }
  }

  // 3. Expansion Regions & Land Plots Terrain + Fictional Mineral Deposits (separate seeded RNG)
  const expRng = mulberry32(numericSeed ^ 0x5f3759df);
  const expElevNoise = new SeededNoise2D(numericSeed + 901);

  // Anchor ore veins to the original footprint so existing mines keep their deposits.
  const orePlots = buildExpansionState(mapSize, LEGACY_RING_PAD).plots;
  const offset = pad - LEGACY_RING_PAD;
  for (const plot of Object.values(expansion.plots)) {
    const ore = orePlots[plot.id];
    ore.x += offset;
    ore.y += offset;
    const regDef = EXPANSION_REGION_MAP[plot.regionId];
    // Independent scenery stream keeps ore rolls stable. Place the pond in the
    // outer extension, away from existing factories and the two-tile border.
    const scenery = mulberry32(hashSeed(seed + ':' + plot.id));
    const vertical = regDef.order === 1 || regDef.order === 3;
    const across = 4 + Math.floor(scenery() * ((vertical ? plot.w : plot.h) - 8));
    const depth = 5 + Math.floor(scenery() * 3);
    const pondX = plot.x + (vertical ? across : regDef.order === 2 ? plot.w - 1 - depth : depth);
    const pondY = plot.y + (!vertical ? across : regDef.order === 3 ? plot.h - 1 - depth : depth);
    const radius = 1.45 + scenery() * 0.75;
    for (let y = plot.y; y < plot.y + plot.h; y++) {
      for (let x = plot.x; x < plot.x + plot.w; x++) {
        const tile = tiles[y * width + x];
        if (!tile) continue;
        tile.regionId = plot.regionId;
        tile.plotId = plot.id;

        const en = expElevNoise.fbm((x - offset) * 0.08, (y - offset) * 0.08, 3);
        const edgeDist = Math.min(
          x - plot.x,
          plot.x + plot.w - 1 - x,
          y - plot.y,
          plot.y + plot.h - 1 - y
        );

        let elev = Math.max(1, Math.min(5, Math.round(2.8 + en * 3.2)));
        if (edgeDist <= 1) elev = 2; // Keep plot borders smoothly traversable for belts/rail

        // Cloud saves store changes relative to their original generated map.
        if (pad === LEGACY_RING_PAD) {
          let biome: BiomeType = 'rock';
          if (plot.regionId === 'copper_highlands') {
            biome = en > 0.25 ? 'hill' : en < -0.15 ? 'rock' : 'grassland';
          } else if (plot.regionId === 'azure_caverns') {
            biome = en > 0.22 ? 'rock' : en < -0.25 ? 'fertile' : 'grassland';
          } else if (plot.regionId === 'obsidian_basin') {
            biome = en > 0.28 ? 'hill' : 'rock';
          } else {
            biome = en > 0.25 ? 'hill' : en < -0.2 ? 'fertile' : 'rock';
          }

          tile.elevation = elev;
          tile.biome = biome;
          tile.fertileQuality = biome === 'fertile' ? 1.1 : biome === 'grassland' ? 0.85 : 0.45;
          continue;
        }

        const lx = x - pad;
        const ly = y - pad;
        const shore = Math.hypot(x - pondX, (y - pondY) * 1.2) - radius
          + moistNoise.noise(lx * 0.45, ly * 0.45) * 0.65;
        const nearWater = shore < 1.6 && edgeDist >= 2;
        tile.elevation = shore < 0 ? 0 : nearWater ? Math.min(elev, 2) : elev;
        tile.biome = shore < 0 ? 'water' : landBiome(lx, ly, tile.elevation, nearWater, edgeDist >= 2);
        tile.fertileQuality = soilQuality(tile.biome);
        if (tile.biome === 'forest') {
          tile.deposit = 'wood';
          tile.depositAmount = depositBaseAmount('wood', abundance, scenery);
        }
      }
    }

    // Place deterministic mineral clusters inside this plot
    const placePlotCluster = (
      cxPlot: number,
      cyPlot: number,
      radius: number,
      deposit: DepositType
    ) => {
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const px = cxPlot + dx;
          const py = cyPlot + dy;
          if (px < ore.x + 2 || px >= ore.x + ore.w - 2) continue;
          if (py < ore.y + 2 || py >= ore.y + ore.h - 2) continue;
          const dist = Math.hypot(dx, dy);
          if (dist > radius + 0.35) continue;
          const tile = tiles[py * width + px];
          if (!tile || tile.biome === 'water') continue;
          tile.biome = 'rock';
          if (pad !== LEGACY_RING_PAD) tile.fertileQuality = soilQuality('rock');
          tile.elevation = Math.min(4, Math.max(2, tile.elevation));
          tile.deposit = deposit;
          tile.depositAmount = depositBaseAmount(deposit, abundance, expRng);
        }
      }
    };

    const [m1, m2, m3] = regDef.minerals;
    const depositPlan: { dep: DepositType; radius: number; rxFrac: number; ryFrac: number }[] =
      plot.indexInRegion === 1
        ? [
            { dep: m1, radius: 2, rxFrac: 0.28, ryFrac: 0.32 },
            { dep: m2, radius: 2, rxFrac: 0.72, ryFrac: 0.35 },
            { dep: m3, radius: 2, rxFrac: 0.5, ryFrac: 0.72 },
          ]
        : plot.indexInRegion === 2
        ? [
            { dep: m2, radius: 3, rxFrac: 0.32, ryFrac: 0.35 },
            { dep: m1, radius: 2, rxFrac: 0.72, ryFrac: 0.65 },
            { dep: m3, radius: 2, rxFrac: 0.3, ryFrac: 0.72 },
          ]
        : plot.indexInRegion === 3
        ? [
            { dep: m3, radius: 3, rxFrac: 0.48, ryFrac: 0.45 },
            { dep: m2, radius: 2, rxFrac: 0.24, ryFrac: 0.72 },
            { dep: m1, radius: 2, rxFrac: 0.76, ryFrac: 0.28 },
          ]
        : [
            { dep: m1, radius: 3, rxFrac: 0.28, ryFrac: 0.3 },
            { dep: m2, radius: 3, rxFrac: 0.72, ryFrac: 0.32 },
            { dep: m3, radius: 3, rxFrac: 0.5, ryFrac: 0.72 },
          ];

    for (const item of depositPlan) {
      const jitterX = Math.round((expRng() - 0.5) * 3);
      const jitterY = Math.round((expRng() - 0.5) * 3);
      const px = Math.max(
        ore.x + 3,
        Math.min(ore.x + ore.w - 4, Math.floor(ore.x + ore.w * item.rxFrac) + jitterX)
      );
      const py = Math.max(
        ore.y + 3,
        Math.min(ore.y + ore.h - 4, Math.floor(ore.y + ore.h * item.ryFrac) + jitterY)
      );
      placePlotCluster(px, py, item.radius, item.dep);
    }
  }

  if (pad !== LEGACY_RING_PAD && terrainVersion >= CONNECTED_WATER_VERSION) {
    extendWater(seed, tiles, width, expansion);
    if (terrainVersion >= ISLAND_VERSION) addCoast(seed, tiles, width, expansion);
    if (terrainVersion >= BAYS_VERSION) carveBays(seed, tiles, width, expansion);
  }
  return { width, height, tiles, startX: cx, startY: cy, expansion };
}
