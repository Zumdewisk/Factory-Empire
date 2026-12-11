import { BUILDINGS } from '../data/buildings';
import { EXPANSION_MINERALS, EXPANSION_REGION_MAP } from '../data/expansions';
import { ITEMS } from '../data/items';
import {
  BuildingInstance,
  CameraState,
  CourierEntity,
  Direction,
  GameState,
  OverlayMode,
  Tile,
} from '../types/game';
import {
  drawDetailedBuilding,
  drawIsoBoxTextured,
  shadeHex,
  WaterWheelRenderCoords,
} from './buildingRenderer';
import { hasCanvasWarningBadge } from './diagnostics';
import { isExpansionDeposit, isRegionUnlocked } from './landExpansion';
import { getBridgeRampDirection, getUndergroundRampDirection } from './logistics';
import { getRotatedFootprint, getTile, getWaterWheelTiles, validatePlacement } from './placement';

export const TILE_W = 64;
export const TILE_H = 32;
export const ELEV_STEP = 5;

export function rotateGrid(
  gx: number,
  gy: number,
  w: number,
  h: number,
  rot: Direction
): { rx: number; ry: number } {
  switch (rot) {
    case 0:
      return { rx: gx, ry: gy };
    case 1:
      return { rx: h - 1 - gy, ry: gx };
    case 2:
      return { rx: w - 1 - gx, ry: h - 1 - gy };
    case 3:
      return { rx: gy, ry: w - 1 - gx };
  }
}

export function unrotateGrid(
  rx: number,
  ry: number,
  w: number,
  h: number,
  rot: Direction
): { gx: number; gy: number } {
  switch (rot) {
    case 0:
      return { gx: rx, gy: ry };
    case 1:
      return { gx: ry, gy: h - 1 - rx };
    case 2:
      return { gx: w - 1 - rx, gy: h - 1 - ry };
    case 3:
      return { gx: w - 1 - ry, gy: rx };
  }
}

export function gridToScreen(
  gx: number,
  gy: number,
  elev: number,
  camera: CameraState,
  state: GameState,
  viewW: number,
  viewH: number
): { sx: number; sy: number } {
  const { rx, ry } = rotateGrid(gx, gy, state.width, state.height, camera.rotation);
  const { rx: cx, ry: cy } = rotateGrid(camera.x, camera.y, state.width, state.height, camera.rotation);
  const worldX = (rx - ry) * (TILE_W / 2);
  const worldY = (rx + ry) * (TILE_H / 2) - elev * ELEV_STEP;
  const camIsoX = (cx - cy) * (TILE_W / 2);
  const camIsoY = (cx + cy) * (TILE_H / 2) - 3 * ELEV_STEP;

  return {
    sx: viewW / 2 + (worldX - camIsoX) * camera.zoom,
    sy: viewH / 2 + (worldY - camIsoY) * camera.zoom,
  };
}

export function screenToGrid(
  sx: number,
  sy: number,
  camera: CameraState,
  state: GameState,
  viewW: number,
  viewH: number
): { gx: number; gy: number } {
  const { rx: cx, ry: cy } = rotateGrid(camera.x, camera.y, state.width, state.height, camera.rotation);
  const camIsoX = (cx - cy) * (TILE_W / 2);
  const camIsoY = (cx + cy) * (TILE_H / 2) - 3 * ELEV_STEP;

  const worldX = (sx - viewW / 2) / camera.zoom + camIsoX;
  const worldYBase = (sy - viewH / 2) / camera.zoom + camIsoY;

  // Iterative elevation refinement for accurate picking on elevated hills
  let estElev = 3;
  let bestGx = 0;
  let bestGy = 0;

  for (let pass = 0; pass < 3; pass++) {
    const wy = worldYBase + estElev * ELEV_STEP;
    const rx = Math.floor((worldX / (TILE_W / 2) + wy / (TILE_H / 2)) / 2 + 0.5);
    const ry = Math.floor((wy / (TILE_H / 2) - worldX / (TILE_W / 2)) / 2 + 0.5);
    const { gx, gy } = unrotateGrid(rx, ry, state.width, state.height, camera.rotation);
    bestGx = gx;
    bestGy = gy;
    const t = getTile(state, gx, gy);
    if (t) estElev = t.elevation;
  }

  return { gx: bestGx, gy: bestGy };
}

function getInterpolatedElevation(state: GameState, gx: number, gy: number): number {
  const fx = Math.floor(gx);
  const fy = Math.floor(gy);
  const tx = gx - fx;
  const ty = gy - fy;
  const e00 = getTile(state, fx, fy)?.elevation ?? 3;
  const e10 = getTile(state, fx + 1, fy)?.elevation ?? e00;
  const e01 = getTile(state, fx, fy + 1)?.elevation ?? e00;
  const e11 = getTile(state, fx + 1, fy + 1)?.elevation ?? e00;
  const e0 = e00 + (e10 - e00) * tx;
  const e1 = e01 + (e11 - e01) * tx;
  return e0 + (e1 - e0) * ty;
}

function biomeTopColor(tile: Tile, timeSec: number, staticWater = false): string {
  const shade = ((tile.x * 13 + tile.y * 7) % 5) * 2 - 4;
  if (tile.biome === 'water') {
    if (staticWater) {
      return tile.regionId === 'azure_caverns'
        ? 'rgb(34, 88, 134)'
        : tile.regionId === 'obsidian_basin'
        ? 'rgb(32, 64, 96)'
        : 'rgb(40, 96, 138)';
    }
    const shimmer = Math.sin(timeSec * 2 + tile.x * 0.6 + tile.y * 0.4) * 5;
    return `rgb(${40 + Math.round(shimmer)}, ${96 + Math.round(shimmer)}, 138)`;
  }

  // Distinct regional terrain palettes for outer expansion zones
  if (tile.regionId) {
    if (tile.regionId === 'copper_highlands') {
      if (tile.biome === 'mountain' || tile.biome === 'rock') {
        return `rgb(${112 + shade}, ${92 + shade}, ${76 + shade})`;
      }
      if (tile.biome === 'hill') {
        return `rgb(${122 + shade}, ${96 + shade}, ${70 + shade})`;
      }
      return `rgb(${108 + shade}, ${88 + shade}, ${68 + shade})`;
    }
    if (tile.regionId === 'azure_caverns') {
      if (tile.biome === 'mountain' || tile.biome === 'rock') {
        return `rgb(${76 + shade}, ${98 + shade}, ${118 + shade})`;
      }
      if (tile.biome === 'hill') {
        return `rgb(${68 + shade}, ${92 + shade}, ${112 + shade})`;
      }
      return `rgb(${60 + shade}, ${86 + shade}, ${106 + shade})`;
    }
    if (tile.regionId === 'obsidian_basin') {
      if (tile.biome === 'mountain' || tile.biome === 'rock') {
        return `rgb(${64 + shade}, ${66 + shade}, ${78 + shade})`;
      }
      if (tile.biome === 'hill') {
        return `rgb(${56 + shade}, ${58 + shade}, ${70 + shade})`;
      }
      return `rgb(${50 + shade}, ${53 + shade}, ${64 + shade})`;
    }
    if (tile.regionId === 'nova_frontier') {
      if (tile.biome === 'mountain' || tile.biome === 'rock') {
        return `rgb(${60 + shade}, ${86 + shade}, ${88 + shade})`;
      }
      if (tile.biome === 'hill') {
        return `rgb(${52 + shade}, ${78 + shade}, ${80 + shade})`;
      }
      return `rgb(${44 + shade}, ${70 + shade}, ${72 + shade})`;
    }
  }

  switch (tile.biome) {
    case 'sand':
      return `rgb(${208 + shade}, ${188 + shade}, ${136 + shade})`;
    case 'fertile':
      return `rgb(${84 + shade}, ${134 + shade}, ${70 + shade})`;
    case 'forest':
      return `rgb(${68 + shade}, ${114 + shade}, ${64 + shade})`;
    case 'rock':
      return `rgb(${120 + shade}, ${124 + shade}, ${126 + shade})`;
    case 'hill':
      return `rgb(${102 + shade}, ${126 + shade}, ${82 + shade})`;
    case 'mountain':
      return `rgb(${112 + shade}, ${112 + shade}, ${118 + shade})`;
    default:
      return `rgb(${98 + shade}, ${142 + shade}, ${78 + shade})`;
  }
}

function drawTileDiamond(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  z: number,
  tile: Tile,
  timeSec: number,
  showGrid: boolean,
  staticWater = false
): void {
  const hw = (TILE_W / 2) * z;
  const hh = (TILE_H / 2) * z;
  const cliffH = tile.biome === 'water' ? 2 * z : (tile.elevation * ELEV_STEP + 6) * z;

  // Top face
  ctx.beginPath();
  ctx.moveTo(sx, sy - hh);
  ctx.lineTo(sx + hw, sy);
  ctx.lineTo(sx, sy + hh);
  ctx.lineTo(sx - hw, sy);
  ctx.closePath();
  ctx.fillStyle = biomeTopColor(tile, timeSec, staticWater);
  ctx.fill();

  if (showGrid && tile.biome !== 'water') {
    ctx.strokeStyle = 'rgba(22, 27, 34, 0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Left and right cliff edges for 2.5D terrain depth
  if (tile.elevation > 0) {
    const skirt = Math.min(cliffH, 16 * z);
    ctx.beginPath();
    ctx.moveTo(sx - hw, sy);
    ctx.lineTo(sx, sy + hh);
    ctx.lineTo(sx, sy + hh + skirt);
    ctx.lineTo(sx - hw, sy + skirt);
    ctx.closePath();
    ctx.fillStyle = tile.biome === 'mountain' || tile.biome === 'rock' ? '#5A5E64' : '#5E4B39';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(sx + hw, sy);
    ctx.lineTo(sx, sy + hh);
    ctx.lineTo(sx, sy + hh + skirt);
    ctx.lineTo(sx + hw, sy + skirt);
    ctx.closePath();
    ctx.fillStyle = tile.biome === 'mountain' || tile.biome === 'rock' ? '#45484E' : '#47382A';
    ctx.fill();
  }
}

interface TerrainChunkEntry {
  key: string;
  crx: number;
  cry: number;
  originWx: number;
  originWy: number;
  canvas: HTMLCanvasElement;
}

const TERRAIN_CHUNK_TILES = 24;
let terrainCacheConfigKey = '';
const terrainChunkCache = new Map<string, TerrainChunkEntry>();

function getOrBuildTerrainChunk(
  state: GameState,
  camRot: Direction,
  showGrid: boolean,
  cacheZoom: number,
  crx: number,
  cry: number
): TerrainChunkEntry | null {
  if (typeof document === 'undefined') return null;

  const configKey = `${state.seed}|${state.width}x${state.height}|r${camRot}|g${showGrid ? 1 : 0}|t${state.terrainRevision ?? 0}|z${cacheZoom}`;
  if (configKey !== terrainCacheConfigKey) {
    terrainChunkCache.clear();
    terrainCacheConfigKey = configKey;
  }

  const chunkKey = `${crx},${cry}`;
  const existing = terrainChunkCache.get(chunkKey);
  if (existing) {
    terrainChunkCache.delete(chunkKey);
    terrainChunkCache.set(chunkKey, existing);
    return existing;
  }

  const rx0 = crx * TERRAIN_CHUNK_TILES;
  const rx1 = Math.min(state.width - 1, rx0 + TERRAIN_CHUNK_TILES - 1);
  const ry0 = cry * TERRAIN_CHUNK_TILES;
  const ry1 = Math.min(state.height - 1, ry0 + TERRAIN_CHUNK_TILES - 1);
  if (rx0 > rx1 || ry0 > ry1) return null;

  const tilesInChunk: { tile: Tile; wx: number; wy: number; depth: number }[] = [];
  let minWx = Infinity;
  let maxWx = -Infinity;
  let minWy = Infinity;
  let maxWy = -Infinity;

  for (let ry = ry0; ry <= ry1; ry++) {
    for (let rx = rx0; rx <= rx1; rx++) {
      const { gx, gy } = unrotateGrid(rx, ry, state.width, state.height, camRot);
      const tile = state.tiles[gy * state.width + gx];
      if (!tile) continue;
      const wx = (rx - ry) * (TILE_W / 2);
      const wy = (rx + ry) * (TILE_H / 2) - tile.elevation * ELEV_STEP;
      if (wx < minWx) minWx = wx;
      if (wx > maxWx) maxWx = wx;
      if (wy < minWy) minWy = wy;
      if (wy > maxWy) maxWy = wy;
      tilesInChunk.push({ tile, wx, wy, depth: rx + ry });
    }
  }

  if (tilesInChunk.length === 0) return null;

  tilesInChunk.sort((a, b) => a.depth - b.depth);

  const padX = TILE_W * 0.65;
  const padTop = TILE_H * 0.65;
  const padBot = TILE_H * 0.65 + 22;
  const originWx = minWx - padX;
  const originWy = minWy - padTop;
  const chunkW = Math.max(1, Math.ceil((maxWx - minWx + padX * 2) * cacheZoom));
  const chunkH = Math.max(1, Math.ceil((maxWy - minWy + padTop + padBot) * cacheZoom));

  const canvas = document.createElement('canvas');
  canvas.width = chunkW;
  canvas.height = chunkH;
  const cctx = canvas.getContext('2d');
  if (!cctx) return null;

  for (const item of tilesInChunk) {
    const cx = (item.wx - originWx) * cacheZoom;
    const cy = (item.wy - originWy) * cacheZoom;
    drawTileDiamond(cctx, cx, cy, cacheZoom, item.tile, 0, showGrid, true);
  }

  const entry: TerrainChunkEntry = {
    key: chunkKey,
    crx,
    cry,
    originWx,
    originWy,
    canvas,
  };
  terrainChunkCache.set(chunkKey, entry);
  if (terrainChunkCache.size > 36) {
    const oldestKey = terrainChunkCache.keys().next().value;
    if (oldestKey) terrainChunkCache.delete(oldestKey);
  }
  return entry;
}

function drawDepositVisual(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  z: number,
  tile: Tile,
  timeSec: number
): void {
  if (!tile.deposit || tile.depositAmount <= 0) return;

  if (tile.deposit === 'wood') {
    const sway = Math.sin(timeSec * 1.5 + tile.x + tile.y) * 1.2 * z;
    // Draw 2 stylized pines/oaks
    const offsets = [
      [-9, -3, 1.0],
      [8, 2, 0.85],
    ];
    for (const [ox, oy, scale] of offsets) {
      const tx = sx + ox * z;
      const ty = sy + oy * z;
      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.ellipse(tx + 3 * z, ty + 2 * z, 7 * z * scale, 3.5 * z * scale, 0, 0, Math.PI * 2);
      ctx.fill();
      // Trunk
      ctx.fillStyle = '#5C3D28';
      ctx.fillRect(tx - 1.5 * z, ty - 7 * z * scale, 3 * z, 8 * z * scale);
      // Foliage
      ctx.fillStyle = '#336136';
      ctx.beginPath();
      ctx.moveTo(tx + sway, ty - 22 * z * scale);
      ctx.lineTo(tx + 8 * z * scale, ty - 6 * z * scale);
      ctx.lineTo(tx - 8 * z * scale, ty - 6 * z * scale);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#427A45';
      ctx.beginPath();
      ctx.moveTo(tx + sway, ty - 22 * z * scale);
      ctx.lineTo(tx, ty - 6 * z * scale);
      ctx.lineTo(tx - 8 * z * scale, ty - 6 * z * scale);
      ctx.closePath();
      ctx.fill();
    }
    return;
  }

  // Expansion scifi-industrial crystalline & metallic mineral outcrops
  if (isExpansionDeposit(tile.deposit)) {
    const meta = EXPANSION_MINERALS[tile.deposit];
    const dark = meta.color;
    const light = meta.accentColor;

    // Ground mineral seam shadow base
    ctx.fillStyle = 'rgba(12, 16, 22, 0.35)';
    ctx.beginPath();
    ctx.ellipse(sx, sy + 2 * z, 11 * z, 5.5 * z, 0, 0, Math.PI * 2);
    ctx.fill();

    if (meta.glowColor) {
      // Crystalline shard spires (azurite, crystallis, voltarite, aurorite, xenocrystal)
      const pulse = 0.88 + Math.sin(timeSec * 2.2 + tile.x * 0.7 + tile.y) * 0.12;
      const spires = [
        [-6, 1, 9.5, -0.18],
        [0, -1, 13.0, 0.04],
        [6, 2, 8.5, 0.2],
      ];
      for (const [ox, oy, h, tilt] of spires) {
        const bx = sx + ox * z;
        const by = sy + oy * z;
        const tipX = bx + tilt * h * z;
        const tipY = by - h * z * pulse;
        ctx.fillStyle = dark;
        ctx.beginPath();
        ctx.moveTo(bx - 3.6 * z, by + 1 * z);
        ctx.lineTo(tipX, tipY);
        ctx.lineTo(bx + 3.6 * z, by + 1 * z);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = light;
        ctx.beginPath();
        ctx.moveTo(bx - 3.6 * z, by + 1 * z);
        ctx.lineTo(tipX, tipY);
        ctx.lineTo(bx, by + 1.5 * z);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = 'rgba(16, 20, 26, 0.55)';
        ctx.lineWidth = Math.max(0.7, 0.9 * z);
        ctx.stroke();
      }
    } else {
      // Faceted industrial metallic mineral nodules (copperite, ferronite, sulfurite, cobaltite, obsidianite, novarium, stellarium)
      const veins = [
        [-6, 1, 7.5],
        [5, -2, 6.5],
        [0, 3, 8.5],
      ];
      for (const [ox, oy, r] of veins) {
        const vx = sx + ox * z;
        const vy = sy + oy * z;
        ctx.fillStyle = dark;
        ctx.beginPath();
        ctx.moveTo(vx - r * z, vy + 2 * z);
        ctx.lineTo(vx - r * 0.5 * z, vy - r * 0.75 * z);
        ctx.lineTo(vx + r * 0.45 * z, vy - r * 0.85 * z);
        ctx.lineTo(vx + r * z, vy + 1.5 * z);
        ctx.lineTo(vx, vy + 3.5 * z);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = light;
        ctx.beginPath();
        ctx.moveTo(vx - r * z, vy + 2 * z);
        ctx.lineTo(vx - r * 0.5 * z, vy - r * 0.75 * z);
        ctx.lineTo(vx + r * 0.25 * z, vy - r * 0.35 * z);
        ctx.lineTo(vx, vy + 3.5 * z);
        ctx.closePath();
        ctx.fill();
      }
    }
    return;
  }

  // Standard mineral outcrops
  const colorMap: Record<string, [string, string]> = {
    stone: ['#8E959E', '#B8BFC7'],
    iron: ['#7A4E3B', '#C9784E'],
    coal: ['#26292E', '#484E57'],
    copper: ['#4F6D5D', '#D6824B'],
    sand: ['#E6D4A3', '#F5E7C1'],
    clay: ['#A35D46', '#C97B60'],
    oil: ['#1A1D21', '#38404B'],
    rare: ['#4C5E78', '#8AC6F2'],
  };
  const [dark, light] = colorMap[tile.deposit] || ['#777', '#aaa'];

  if (tile.deposit === 'oil') {
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.ellipse(sx, sy, 12 * z, 6 * z, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#6A7685';
    ctx.lineWidth = Math.max(1, z);
    ctx.stroke();
    return;
  }

  // Rock clusters
  const rocks = [
    [-7, 1, 7],
    [5, -2, 6],
    [1, 3, 8],
  ];
  for (const [ox, oy, r] of rocks) {
    const rx = sx + ox * z;
    const ry = sy + oy * z;
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.moveTo(rx - r * z, ry + 2 * z);
    ctx.lineTo(rx - r * 0.4 * z, ry - r * 0.8 * z);
    ctx.lineTo(rx + r * 0.5 * z, ry - r * 0.6 * z);
    ctx.lineTo(rx + r * z, ry + 2 * z);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.moveTo(rx - r * z, ry + 2 * z);
    ctx.lineTo(rx - r * 0.4 * z, ry - r * 0.8 * z);
    ctx.lineTo(rx, ry + 2 * z);
    ctx.closePath();
    ctx.fill();
  }
}

const BELT_DIR_DX = [0, 1, 0, -1];
const BELT_DIR_DY = [-1, 0, 1, 0];

const EDGE_MID_VEC: Record<Direction, [number, number]> = {
  0: [TILE_W * 0.25, -TILE_H * 0.25],
  1: [TILE_W * 0.25, TILE_H * 0.25],
  2: [-TILE_W * 0.25, TILE_H * 0.25],
  3: [-TILE_W * 0.25, -TILE_H * 0.25],
};

function getNeighborBuilding(state: GameState, x: number, y: number): BuildingInstance | null {
  const tile = getTile(state, x, y);
  if (!tile || !tile.buildingId) return null;
  return state.buildings[tile.buildingId] || null;
}

function getNeighborBridge(state: GameState, x: number, y: number): BuildingInstance | null {
  const tile = getTile(state, x, y);
  if (!tile || !tile.bridgeBeltId) return null;
  return state.buildings[tile.bridgeBeltId] || null;
}

function getNeighborUnderground(state: GameState, x: number, y: number): BuildingInstance | null {
  const tile = getTile(state, x, y);
  if (!tile || !tile.undergroundBeltId) return null;
  return state.buildings[tile.undergroundBeltId] || null;
}

function drawBeltItemVisual(
  ctx: CanvasRenderingContext2D,
  ix: number,
  iy: number,
  z: number,
  itemId: keyof typeof ITEMS
): void {
  const def = ITEMS[itemId];
  if (!def) return;
  const r = 4.4 * z;

  // Contact shadow on rubber belt
  ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
  ctx.beginPath();
  ctx.ellipse(ix + 0.8 * z, iy + 2.2 * z, r * 0.95, r * 0.48, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#141920';
  ctx.lineWidth = Math.max(0.8, 1 * z);

  if (def.shape === 'log') {
    ctx.fillStyle = def.color;
    ctx.beginPath();
    ctx.roundRect(ix - r * 1.15, iy - r * 0.55, r * 2.3, r * 1.05, 2 * z);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = def.accentColor;
    ctx.beginPath();
    ctx.arc(ix + r * 0.72, iy - r * 0.02, r * 0.42, 0, Math.PI * 2);
    ctx.fill();
  } else if (def.shape === 'ingot') {
    ctx.fillStyle = def.color;
    ctx.beginPath();
    ctx.moveTo(ix - r, iy + r * 0.45);
    ctx.lineTo(ix - r * 0.65, iy - r * 0.55);
    ctx.lineTo(ix + r * 0.95, iy - r * 0.55);
    ctx.lineTo(ix + r * 0.65, iy + r * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = def.accentColor;
    ctx.beginPath();
    ctx.moveTo(ix - r * 0.65, iy - r * 0.55);
    ctx.lineTo(ix + r * 0.95, iy - r * 0.55);
    ctx.lineTo(ix + r * 0.65, iy - r * 0.15);
    ctx.lineTo(ix - r * 0.8, iy - r * 0.15);
    ctx.closePath();
    ctx.fill();
  } else if (def.shape === 'sack' || def.shape === 'bread') {
    ctx.fillStyle = def.color;
    ctx.beginPath();
    ctx.ellipse(ix, iy - 0.5 * z, r * 0.92, r * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = def.accentColor;
    ctx.beginPath();
    ctx.ellipse(ix - r * 0.18, iy - r * 0.25, r * 0.45, r * 0.28, -0.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (def.shape === 'bottle') {
    ctx.fillStyle = def.color;
    ctx.fillRect(ix - r * 0.55, iy - r * 0.9, r * 1.1, r * 1.55);
    ctx.strokeRect(ix - r * 0.55, iy - r * 0.9, r * 1.1, r * 1.55);
    ctx.fillStyle = def.accentColor;
    ctx.fillRect(ix - r * 0.3, iy - r * 1.25, r * 0.6, r * 0.38);
  } else if (def.shape === 'ore_chunk') {
    ctx.fillStyle = def.color;
    ctx.beginPath();
    ctx.moveTo(ix - r * 0.9, iy + r * 0.3);
    ctx.lineTo(ix - r * 0.5, iy - r * 0.8);
    ctx.lineTo(ix + r * 0.6, iy - r * 0.6);
    ctx.lineTo(ix + r * 0.9, iy + r * 0.35);
    ctx.lineTo(ix, iy + r * 0.7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = def.accentColor;
    ctx.beginPath();
    ctx.moveTo(ix - r * 0.5, iy - r * 0.8);
    ctx.lineTo(ix + r * 0.6, iy - r * 0.6);
    ctx.lineTo(ix + r * 0.1, iy);
    ctx.closePath();
    ctx.fill();
  } else if (def.shape === 'dust') {
    ctx.fillStyle = def.color;
    ctx.beginPath();
    ctx.moveTo(ix - r * 0.95, iy + r * 0.4);
    ctx.lineTo(ix, iy - r * 0.75);
    ctx.lineTo(ix + r * 0.95, iy + r * 0.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = def.accentColor;
    ctx.beginPath();
    ctx.moveTo(ix - r * 0.45, iy + r * 0.35);
    ctx.lineTo(ix, iy - r * 0.55);
    ctx.lineTo(ix + r * 0.45, iy + r * 0.35);
    ctx.closePath();
    ctx.fill();
  } else if (def.shape === 'crystal') {
    ctx.fillStyle = def.color;
    ctx.beginPath();
    ctx.moveTo(ix, iy - r * 1.15);
    ctx.lineTo(ix + r * 0.72, iy - r * 0.15);
    ctx.lineTo(ix + r * 0.45, iy + r * 0.75);
    ctx.lineTo(ix - r * 0.45, iy + r * 0.75);
    ctx.lineTo(ix - r * 0.72, iy - r * 0.15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = def.accentColor;
    ctx.beginPath();
    ctx.moveTo(ix, iy - r * 1.15);
    ctx.lineTo(ix + r * 0.35, iy - r * 0.1);
    ctx.lineTo(ix, iy + r * 0.65);
    ctx.lineTo(ix - r * 0.35, iy - r * 0.1);
    ctx.closePath();
    ctx.fill();
  } else if (def.shape === 'cell' || def.shape === 'reactor') {
    ctx.fillStyle = def.color;
    ctx.fillRect(ix - r * 0.68, iy - r * 0.85, r * 1.36, r * 1.45);
    ctx.strokeRect(ix - r * 0.68, iy - r * 0.85, r * 1.36, r * 1.45);
    ctx.fillStyle = def.accentColor;
    ctx.fillRect(ix - r * 0.4, iy - r * 0.45, r * 0.8, r * 0.65);
  } else {
    // 3D miniature crate / module
    const h = r * 0.95;
    // Top face
    ctx.fillStyle = def.accentColor;
    ctx.beginPath();
    ctx.moveTo(ix, iy - h - r * 0.48);
    ctx.lineTo(ix + r * 0.92, iy - h);
    ctx.lineTo(ix, iy - h + r * 0.48);
    ctx.lineTo(ix - r * 0.92, iy - h);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Left face
    ctx.fillStyle = def.color;
    ctx.beginPath();
    ctx.moveTo(ix - r * 0.92, iy - h);
    ctx.lineTo(ix, iy - h + r * 0.48);
    ctx.lineTo(ix, iy + r * 0.48);
    ctx.lineTo(ix - r * 0.92, iy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Right face
    ctx.fillStyle = shadeHex(def.color, -24);
    ctx.beginPath();
    ctx.moveTo(ix + r * 0.92, iy - h);
    ctx.lineTo(ix, iy - h + r * 0.48);
    ctx.lineTo(ix, iy + r * 0.48);
    ctx.lineTo(ix + r * 0.92, iy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

function drawConveyorTile(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  z: number,
  b: BuildingInstance,
  camRot: Direction,
  timeSec: number,
  showBottlenecks: boolean,
  state: GameState,
  undergroundCutaway = false
): void {
  const dispDir = ((b.rotation + camRot) % 4) as Direction;
  const perpDir = ((dispDir + 1) % 4) as Direction;
  const [fx0, fy0] = EDGE_MID_VEC[dispDir];
  const [px0, py0] = EDGE_MID_VEC[perpDir];
  const fx = fx0 * z;
  const fy = fy0 * z;
  const px = px0 * z;
  const py = py0 * z;

  const isGhost = b.id === '__ghost__';
  const fwdWorldDir = b.rotation;
  const backWorldDir = ((b.rotation + 2) % 4) as Direction;
  const leftWorldDir = ((b.rotation + 3) % 4) as Direction;
  const rightWorldDir = ((b.rotation + 1) % 4) as Direction;

  const isBridge = b.defId === 'belt_bridge';
  const isUndergroundBelt = b.defId === 'underground_belt' && (undergroundCutaway || isGhost || !!getTile(state, b.x, b.y)?.undergroundBeltId);
  const isBridgeRamp = b.defId === 'bridge_ramp';
  const isUndergroundRamp = b.defId === 'underground_ramp';
  const isSplitterOrFilter = b.defId === 'splitter' || b.defId === 'filter_belt';
  const isMerger = b.defId === 'merger';

  const fwdB = isGhost
    ? null
    : isBridge
    ? getNeighborBridge(state, b.x + BELT_DIR_DX[fwdWorldDir], b.y + BELT_DIR_DY[fwdWorldDir]) ||
      getNeighborBuilding(state, b.x + BELT_DIR_DX[fwdWorldDir], b.y + BELT_DIR_DY[fwdWorldDir])
    : isUndergroundBelt
    ? getNeighborUnderground(state, b.x + BELT_DIR_DX[fwdWorldDir], b.y + BELT_DIR_DY[fwdWorldDir]) ||
      getNeighborBuilding(state, b.x + BELT_DIR_DX[fwdWorldDir], b.y + BELT_DIR_DY[fwdWorldDir])
    : getNeighborBuilding(state, b.x + BELT_DIR_DX[fwdWorldDir], b.y + BELT_DIR_DY[fwdWorldDir]);
  const backB = isGhost
    ? null
    : isBridge
    ? getNeighborBridge(state, b.x + BELT_DIR_DX[backWorldDir], b.y + BELT_DIR_DY[backWorldDir]) ||
      getNeighborBuilding(state, b.x + BELT_DIR_DX[backWorldDir], b.y + BELT_DIR_DY[backWorldDir])
    : isUndergroundBelt
    ? getNeighborUnderground(state, b.x + BELT_DIR_DX[backWorldDir], b.y + BELT_DIR_DY[backWorldDir]) ||
      getNeighborBuilding(state, b.x + BELT_DIR_DX[backWorldDir], b.y + BELT_DIR_DY[backWorldDir])
    : getNeighborBuilding(state, b.x + BELT_DIR_DX[backWorldDir], b.y + BELT_DIR_DY[backWorldDir]);
  const leftB = isGhost ? null : getNeighborBuilding(state, b.x + BELT_DIR_DX[leftWorldDir], b.y + BELT_DIR_DY[leftWorldDir]);
  const rightB = isGhost ? null : getNeighborBuilding(state, b.x + BELT_DIR_DX[rightWorldDir], b.y + BELT_DIR_DY[rightWorldDir]);

  const isNonBeltPass = (nb: BuildingInstance | null) =>
    !!nb && !BUILDINGS[nb.defId]?.isRoad && !BUILDINGS[nb.defId]?.isPowerLine && !BUILDINGS[nb.defId]?.isWaterPipe;

  const isSplitterSideOut = (nb: BuildingInstance | null, dirToNb: Direction) =>
    !!nb && (nb.defId === 'splitter' || nb.defId === 'filter_belt') && nb.rotation !== dirToNb;

  const hasBackBeltFeed = !!backB && !!BUILDINGS[backB.defId]?.isBelt && backB.rotation === fwdWorldDir;
  const hasFwdConn =
    isNonBeltPass(fwdB) &&
    (!(isSplitterOrFilter || isMerger) ||
      !BUILDINGS[fwdB!.defId]?.isBelt ||
      fwdB!.rotation !== backWorldDir);
  const hasBackConn =
    isNonBeltPass(backB) &&
    (!(isSplitterOrFilter || isMerger) ||
      hasBackBeltFeed ||
      !BUILDINGS[backB!.defId]?.isBelt);
  const hasLeftFeed =
    (!!leftB && !!BUILDINGS[leftB.defId]?.isBelt && leftB.rotation === ((leftWorldDir + 2) % 4)) ||
    isSplitterSideOut(leftB, leftWorldDir);
  const hasRightFeed =
    (!!rightB && !!BUILDINGS[rightB.defId]?.isBelt && rightB.rotation === ((rightWorldDir + 2) % 4)) ||
    isSplitterSideOut(rightB, rightWorldDir);
  const hasLeftOut = isNonBeltPass(leftB) && (!BUILDINGS[leftB!.defId]?.isBelt || leftB!.rotation !== ((leftWorldDir + 2) % 4));
  const hasRightOut = isNonBeltPass(rightB) && (!BUILDINGS[rightB!.defId]?.isBelt || rightB!.rotation !== ((rightWorldDir + 2) % 4));

  const railHalfW = 0.56;
  const trackHalfW = 0.40;
  const blocked = b.status === 'blocked' && showBottlenecks;
  const beltSpeed = BUILDINGS[b.defId]?.beltSpeed || 2.3;
  const scrollPhase = blocked ? 0 : (timeSec * beltSpeed * 0.85) % 1;
  const cleatCount = 4;
  const accentCol =
    b.defId === 'loader'
      ? '#86B88A'
      : b.defId === 'unloader' || b.defId === 'underground_belt' || isUndergroundRamp
      ? '#7DA4C4'
      : isBridge || isBridgeRamp
      ? '#86B88A'
      : blocked
      ? '#E07066'
      : '#C49A57';

  // --- DEDICATED SLOPED RAMP RENDERERS (Bridge Ramp & Underground Ramp) ---
  if (isBridgeRamp || isUndergroundRamp) {
    const bridgeDir = isBridgeRamp ? getBridgeRampDirection(state, b) : 'up';
    const ugDir = isUndergroundRamp ? getUndergroundRampDirection(state, b) : 'down';
    const lowLift = (isBridgeRamp ? 5.2 : -3.2) * z;
    const highLift = (isBridgeRamp ? 13.5 : 5.2) * z;

    const uStart = -0.96;
    const uEnd = 0.96;
    const liftAt = (u: number) => {
      const t = (u - uStart) / (uEnd - uStart);
      if (isBridgeRamp) {
        return bridgeDir === 'up'
          ? lowLift + (highLift - lowLift) * t
          : highLift + (lowLift - highLift) * t;
      }
      return ugDir === 'up'
        ? lowLift + (highLift - lowLift) * t
        : highLift + (lowLift - highLift) * t;
    };

    const ptRamp = (u: number, v: number, extraY = 0): [number, number] => [
      sx + u * fx + v * px,
      sy - liftAt(u) + u * fy + v * py + extraY,
    ];

    if (isUndergroundRamp) {
      // Subterranean excavated trench recess on the underground half
      const subSide = ugDir === 'down' ? 1 : -1;
      const [m0x, m0y] = [sx + subSide * 0.1 * fx - railHalfW * px, sy + 1 * z + subSide * 0.1 * fy - railHalfW * py];
      const [m1x, m1y] = [sx + subSide * 1.0 * fx - railHalfW * px, sy + 1 * z + subSide * 1.0 * fy - railHalfW * py];
      const [m2x, m2y] = [sx + subSide * 1.0 * fx + railHalfW * px, sy + 1 * z + subSide * 1.0 * fy + railHalfW * py];
      const [m3x, m3y] = [sx + subSide * 0.1 * fx + railHalfW * px, sy + 1 * z + subSide * 0.1 * fy + railHalfW * py];
      ctx.fillStyle = '#090C10';
      ctx.beginPath();
      ctx.moveTo(m0x, m0y);
      ctx.lineTo(m1x, m1y);
      ctx.lineTo(m2x, m2y);
      ctx.lineTo(m3x, m3y);
      ctx.closePath();
      ctx.fill();
    } else {
      // Ground shadow under bridge ramp
      ctx.fillStyle = 'rgba(8, 11, 15, 0.28)';
      ctx.beginPath();
      const [gs0x, gs0y] = [sx + uStart * fx - railHalfW * px, sy + 1.5 * z + uStart * fy - railHalfW * py];
      const [gs1x, gs1y] = [sx + uEnd * fx - railHalfW * px, sy + 1.5 * z + uEnd * fy - railHalfW * py];
      const [gs2x, gs2y] = [sx + uEnd * fx + railHalfW * px, sy + 1.5 * z + uEnd * fy + railHalfW * py];
      const [gs3x, gs3y] = [sx + uStart * fx + railHalfW * px, sy + 1.5 * z + uStart * fy + railHalfW * py];
      ctx.moveTo(gs0x, gs0y);
      ctx.lineTo(gs1x, gs1y);
      ctx.lineTo(gs2x, gs2y);
      ctx.lineTo(gs3x, gs3y);
      ctx.closePath();
      ctx.fill();

      // Bridge trestle piers supporting the high side
      const highU = bridgeDir === 'up' ? 0.72 : -0.72;
      for (const lv of [-railHalfW * 0.9, railHalfW * 0.9]) {
        const [topX, topY] = ptRamp(highU, lv, 1.5 * z);
        const botY = sy + highU * fy + lv * py + 1.5 * z;
        ctx.strokeStyle = '#2B333C';
        ctx.lineWidth = Math.max(1.6, 2.3 * z);
        ctx.beginPath();
        ctx.moveTo(topX, topY);
        ctx.lineTo(topX, botY);
        ctx.stroke();
      }
    }

    // Sloped side skirts
    const skirtH = 3.0 * z;
    for (const [vSide, col] of [
      [railHalfW, '#2C343D'],
      [-railHalfW, '#38424E'],
    ] as const) {
      const [ax, ay] = ptRamp(uStart, vSide);
      const [bx, by] = ptRamp(uEnd, vSide);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.lineTo(bx, by + skirtH);
      ctx.lineTo(ax, ay + skirtH);
      ctx.closePath();
      ctx.fill();
    }

    // Sloped side rails
    const drawSlopedRail = (vA: number, vB: number, topCol: string, edgeCol: string) => {
      const [p0x, p0y] = ptRamp(uStart, vA);
      const [p1x, p1y] = ptRamp(uEnd, vA);
      const [p2x, p2y] = ptRamp(uEnd, vB);
      const [p3x, p3y] = ptRamp(uStart, vB);
      ctx.fillStyle = topCol;
      ctx.beginPath();
      ctx.moveTo(p0x, p0y);
      ctx.lineTo(p1x, p1y);
      ctx.lineTo(p2x, p2y);
      ctx.lineTo(p3x, p3y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = edgeCol;
      ctx.lineWidth = Math.max(0.8, 1 * z);
      ctx.beginPath();
      ctx.moveTo(p3x, p3y);
      ctx.lineTo(p2x, p2y);
      ctx.stroke();
    };
    drawSlopedRail(-trackHalfW, -railHalfW, '#5A6673', '#7E8C9A');
    drawSlopedRail(trackHalfW, railHalfW, '#4B5662', '#262E37');

    // Sloped belt bed
    const [b0x, b0y] = ptRamp(uStart, -trackHalfW);
    const [b1x, b1y] = ptRamp(uEnd, -trackHalfW);
    const [b2x, b2y] = ptRamp(uEnd, trackHalfW);
    const [b3x, b3y] = ptRamp(uStart, trackHalfW);
    ctx.fillStyle = blocked ? '#5B2828' : '#1E232A';
    ctx.beginPath();
    ctx.moveTo(b0x, b0y);
    ctx.lineTo(b1x, b1y);
    ctx.lineTo(b2x, b2y);
    ctx.lineTo(b3x, b3y);
    ctx.closePath();
    ctx.fill();

    // Scrolling slope chevrons
    for (let k = 0; k < cleatCount; k++) {
      const norm = ((k + scrollPhase) / cleatCount) % 1;
      const uCenter = uStart + norm * (uEnd - uStart);
      if (uCenter < uStart + 0.14 || uCenter > uEnd - 0.12) continue;
      const [clx, cly] = ptRamp(uCenter - 0.11, -trackHalfW * 0.78);
      const [cmx, cmy] = ptRamp(uCenter + 0.08, 0);
      const [crx, cry] = ptRamp(uCenter - 0.11, trackHalfW * 0.78);
      ctx.strokeStyle = k % 2 === 0 ? accentCol : '#38414C';
      ctx.lineWidth = Math.max(1.2, 1.8 * z);
      ctx.beginPath();
      ctx.moveTo(clx, cly);
      ctx.lineTo(cmx, cmy);
      ctx.lineTo(crx, cry);
      ctx.stroke();
    }

    if (isBridgeRamp) {
      // Sloped brass safety guardrails on bridge ramp
      ctx.strokeStyle = '#86B88A';
      ctx.lineWidth = Math.max(1.0, 1.4 * z);
      for (const side of [-railHalfW, railHalfW]) {
        const [g0x, g0y] = ptRamp(uStart, side, -3.5 * z);
        const [g1x, g1y] = ptRamp(uEnd, side, -3.5 * z);
        ctx.beginPath();
        ctx.moveTo(g0x, g0y);
        ctx.lineTo(g1x, g1y);
        ctx.stroke();
      }
    }

    // Moving items along slope
    for (const item of b.beltItems) {
      const u = (item.progress - 0.5) * 1.92;
      const [ix, iy] = ptRamp(u, 0, -2.0 * z);
      drawBeltItemVisual(ctx, ix, iy, z, item.itemId);
    }

    if (isUndergroundRamp) {
      // Concrete portal arch spanning across the subterranean transition
      const portalU = ugDir === 'down' ? 0.16 : -0.16;
      const [plx, ply] = ptRamp(portalU, -railHalfW * 1.05, 1.5 * z);
      const [prx, pry] = ptRamp(portalU, railHalfW * 1.05, 1.5 * z);
      const archH = 10.5 * z;
      // Portal concrete frame
      ctx.strokeStyle = '#5D6975';
      ctx.lineWidth = Math.max(2.6, 3.6 * z);
      ctx.beginPath();
      ctx.moveTo(plx, ply);
      ctx.lineTo(plx, ply - archH * 0.65);
      ctx.lineTo((plx + prx) * 0.5, (ply + pry) * 0.5 - archH);
      ctx.lineTo(prx, pry - archH * 0.65);
      ctx.lineTo(prx, pry);
      ctx.stroke();

      // Hazard brass/cyan lintel beam on top of portal
      ctx.strokeStyle = ugDir === 'down' ? '#C49A57' : '#7DA4C4';
      ctx.lineWidth = Math.max(1.4, 2.0 * z);
      ctx.beginPath();
      ctx.moveTo(plx, ply - archH * 0.65);
      ctx.lineTo((plx + prx) * 0.5, (ply + pry) * 0.5 - archH);
      ctx.lineTo(prx, pry - archH * 0.65);
      ctx.stroke();
    }
    return;
  }

  const deckLift = isBridge ? 13.5 * z : isUndergroundBelt && undergroundCutaway ? -2.0 * z : 5.2 * z;
  const dyDeck = sy - deckLift;

  const isBoxJunction = isSplitterOrFilter || isMerger;
  const startLen = hasBackConn ? -1.0 : isBoxJunction ? -0.76 : -0.84;
  const endLen = hasFwdConn ? 1.0 : isBoxJunction ? 0.76 : 0.84;

  // Helper to get point on belt surface (u = along fwd, v = along perp, extraY = vertical offset)
  const pt = (u: number, v: number, extraY = 0): [number, number] => [
    sx + u * fx + v * px,
    dyDeck + u * fy + v * py + extraY,
  ];

  const isCorner = b.defId === 'conveyor_belt' && !hasBackBeltFeed && hasLeftFeed !== hasRightFeed;

  if (isCorner) {
    const cornerSide: -1 | 1 = hasLeftFeed ? -1 : 1;
    const endT = hasFwdConn ? 1.0 : 0.92;
    const STEPS = 12;

    const arcPt = (t: number, r: number, extraY = 0): [number, number] => {
      const ang = t * (Math.PI / 2);
      const u = 1 - r * Math.cos(ang);
      const v = cornerSide * (1 - r * Math.sin(ang));
      return pt(u, v, extraY);
    };

    const traceArcBand = (rA: number, rB: number, extraY = 0) => {
      ctx.beginPath();
      for (let s = 0; s <= STEPS; s++) {
        const t = (s / STEPS) * endT;
        const [x, y] = arcPt(t, rA, extraY);
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      for (let s = STEPS; s >= 0; s--) {
        const t = (s / STEPS) * endT;
        const [x, y] = arcPt(t, rB, extraY);
        ctx.lineTo(x, y);
      }
      ctx.closePath();
    };

    ctx.fillStyle = 'rgba(8, 11, 15, 0.28)';
    traceArcBand(1 - railHalfW, 1 + railHalfW, deckLift + 1.5 * z);
    ctx.fill();

    const cornerLegs: [number, number][] = [
      [0.24, 1 - railHalfW * 0.92],
      [0.24, 1 + railHalfW * 0.92],
      [endT * 0.76, 1 - railHalfW * 0.92],
      [endT * 0.76, 1 + railHalfW * 0.92],
    ];
    for (const [lt, lr] of cornerLegs) {
      const [topX, topY] = arcPt(lt, lr, 1.5 * z);
      const botY = topY + deckLift - 1 * z;
      ctx.strokeStyle = '#252C34';
      ctx.lineWidth = Math.max(1.4, 2.2 * z);
      ctx.beginPath();
      ctx.moveTo(topX, topY);
      ctx.lineTo(topX, botY);
      ctx.stroke();
      ctx.fillStyle = '#3C4652';
      ctx.fillRect(topX - 1.4 * z, botY - 0.8 * z, 2.8 * z, 1.4 * z);
    }

    const skirtH = 3.2 * z;
    const drawCurvedSkirt = (rEdge: number) => {
      for (let s = 0; s < STEPS; s++) {
        const [ax, ay] = arcPt((s / STEPS) * endT, rEdge);
        const [bx, by] = arcPt(((s + 1) / STEPS) * endT, rEdge);
        ctx.fillStyle = (bx - ax) * (by - ay) >= 0 ? '#2C343D' : '#38424E';
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.lineTo(bx, by + skirtH);
        ctx.lineTo(ax, ay + skirtH);
        ctx.closePath();
        ctx.fill();
      }
    };
    drawCurvedSkirt(1 + railHalfW);
    drawCurvedSkirt(1 - railHalfW);

    const drawCurvedRail = (
      rA: number,
      rB: number,
      rOuterEdge: number,
      topCol: string,
      edgeCol: string
    ) => {
      ctx.fillStyle = topCol;
      traceArcBand(rA, rB);
      ctx.fill();

      ctx.strokeStyle = edgeCol;
      ctx.lineWidth = Math.max(0.8, 1 * z);
      ctx.beginPath();
      for (let s = 0; s <= STEPS; s++) {
        const [x, y] = arcPt((s / STEPS) * endT, rOuterEdge);
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      if (z >= 0.75) {
        ctx.fillStyle = '#9AA7B4';
        const rMid = (rA + rB) * 0.5;
        for (const rt of [0.22 * endT, 0.5 * endT, 0.78 * endT]) {
          const [rx, ry] = arcPt(rt, rMid);
          ctx.beginPath();
          ctx.arc(rx, ry, 0.8 * z, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };
    const vNegIsInner = cornerSide === -1;
    drawCurvedRail(
      1 + trackHalfW,
      1 + railHalfW,
      1 + railHalfW,
      vNegIsInner ? '#4B5662' : '#5A6673',
      vNegIsInner ? '#262E37' : '#7E8C9A'
    );
    drawCurvedRail(
      1 - railHalfW,
      1 - trackHalfW,
      1 - railHalfW,
      vNegIsInner ? '#5A6673' : '#4B5662',
      vNegIsInner ? '#7E8C9A' : '#262E37'
    );

    ctx.fillStyle = blocked ? '#5B2828' : '#1E232A';
    traceArcBand(1 - trackHalfW, 1 + trackHalfW);
    ctx.fill();

    ctx.strokeStyle = blocked ? '#E85D5D' : 'rgba(10, 14, 18, 0.65)';
    ctx.lineWidth = Math.max(0.9, 1.1 * z);
    for (const rEdge of [1 - trackHalfW, 1 + trackHalfW]) {
      ctx.beginPath();
      for (let s = 0; s <= STEPS; s++) {
        const [x, y] = arcPt((s / STEPS) * endT, rEdge);
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    for (let k = 0; k < cleatCount; k++) {
      const norm = ((k + scrollPhase) / cleatCount) % 1;
      const tCenter = norm * endT;
      if (tCenter < 0.12 || tCenter > endT - 0.1) continue;

      const [clx, cly] = arcPt(Math.max(0.02, tCenter - 0.11), 1 - trackHalfW * 0.84);
      const [cmx, cmy] = arcPt(Math.min(endT, tCenter + 0.07), 1.0);
      const [crx, cry] = arcPt(Math.max(0.02, tCenter - 0.06), 1 + trackHalfW * 0.84);

      ctx.strokeStyle = blocked ? '#8E4343' : '#38414C';
      ctx.lineWidth = Math.max(1.2, 2.1 * z);
      ctx.beginPath();
      ctx.moveTo(clx, cly);
      ctx.lineTo(cmx, cmy);
      ctx.lineTo(crx, cry);
      ctx.stroke();

      if (k % 2 === 0) {
        const [alx, aly] = arcPt(Math.max(0.02, tCenter - 0.07), 1 - trackHalfW * 0.36);
        const [amx, amy] = arcPt(Math.min(endT, tCenter + 0.06), 1.0);
        const [arx, ary] = arcPt(Math.max(0.02, tCenter - 0.04), 1 + trackHalfW * 0.36);
        ctx.strokeStyle = accentCol;
        ctx.lineWidth = Math.max(1.1, 1.5 * z);
        ctx.beginPath();
        ctx.moveTo(alx, aly);
        ctx.lineTo(amx, amy);
        ctx.lineTo(arx, ary);
        ctx.stroke();
      }
    }

    if (!hasFwdConn) {
      const [rlx, rly] = arcPt(endT, 1 - trackHalfW);
      const [rrx, rry] = arcPt(endT, 1 + trackHalfW);
      ctx.strokeStyle = '#6A7785';
      ctx.lineWidth = Math.max(2, 3.2 * z);
      ctx.beginPath();
      ctx.moveTo(rlx, rly);
      ctx.lineTo(rrx, rry);
      ctx.stroke();
      const [blx, bly] = arcPt(endT, 1 - railHalfW * 0.96);
      const [brx, bry] = arcPt(endT, 1 + railHalfW * 0.96);
      ctx.fillStyle = '#C49A57';
      ctx.beginPath();
      ctx.arc(blx, bly, 1.3 * z, 0, Math.PI * 2);
      ctx.arc(brx, bry, 1.3 * z, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const item of b.beltItems) {
      const t = Math.max(0, Math.min(1, item.progress)) * endT;
      const [ix, iy] = arcPt(t, 1.0, -2.0 * z);
      drawBeltItemVisual(ctx, ix, iy, z, item.itemId);
    }
    return;
  }

  // 1. Ground shadow underneath elevated belt frame (skip for subterranean cutaway)
  if (!(isUndergroundBelt && undergroundCutaway)) {
    ctx.fillStyle = 'rgba(8, 11, 15, 0.28)';
    ctx.beginPath();
    const [gs0x, gs0y] = [sx + startLen * fx - railHalfW * px, sy + 1.5 * z + startLen * fy - railHalfW * py];
    const [gs1x, gs1y] = [sx + endLen * fx - railHalfW * px, sy + 1.5 * z + endLen * fy - railHalfW * py];
    const [gs2x, gs2y] = [sx + endLen * fx + railHalfW * px, sy + 1.5 * z + endLen * fy + railHalfW * py];
    const [gs3x, gs3y] = [sx + startLen * fx + railHalfW * px, sy + 1.5 * z + startLen * fy + railHalfW * py];
    ctx.moveTo(gs0x, gs0y);
    ctx.lineTo(gs1x, gs1y);
    ctx.lineTo(gs2x, gs2y);
    ctx.lineTo(gs3x, gs3y);
    ctx.closePath();
    ctx.fill();

    // 2. Steel support stanchions (legs) anchoring belt to ground
    const legAnchors: [number, number][] = [
      [startLen * 0.72, -railHalfW * 0.92],
      [startLen * 0.72, railHalfW * 0.92],
      [endLen * 0.72, -railHalfW * 0.92],
      [endLen * 0.72, railHalfW * 0.92],
    ];
    for (const [lu, lv] of legAnchors) {
      const [topX, topY] = pt(lu, lv, 1.5 * z);
      const botY = topY + deckLift - 1 * z;
      ctx.strokeStyle = '#252C34';
      ctx.lineWidth = Math.max(1.4, 2.2 * z);
      ctx.beginPath();
      ctx.moveTo(topX, topY);
      ctx.lineTo(topX, botY);
      ctx.stroke();
      ctx.fillStyle = '#3C4652';
      ctx.fillRect(topX - 1.4 * z, botY - 0.8 * z, 2.8 * z, 1.4 * z);
    }
  }

  // Helper to draw a 90-degree side chute (used for side feeds, 90° splitter branches, and 90° merger inputs)
  const drawPerpBranch = (sideSign: -1 | 1, outwardFlow: boolean, span = 1.0) => {
    const u0 = -trackHalfW;
    const u1 = trackHalfW;
    const uR0 = -railHalfW;
    const uR1 = railHalfW;
    const vInner = sideSign * 0.25;
    const vOuter = sideSign * span;

    // Outer rail strips for side chute
    for (const [ra, rb, col] of [
      [uR0, u0, '#5A6673'],
      [u1, uR1, '#4B5662'],
    ] as const) {
      const [r0x, r0y] = pt(ra, vInner);
      const [r1x, r1y] = pt(ra, vOuter);
      const [r2x, r2y] = pt(rb, vOuter);
      const [r3x, r3y] = pt(rb, vInner);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(r0x, r0y);
      ctx.lineTo(r1x, r1y);
      ctx.lineTo(r2x, r2y);
      ctx.lineTo(r3x, r3y);
      ctx.closePath();
      ctx.fill();
    }

    // Rubber belt track bed on side chute
    const [b0x, b0y] = pt(u0, vOuter);
    const [b1x, b1y] = pt(u1, vOuter);
    const [b2x, b2y] = pt(u1, vInner);
    const [b3x, b3y] = pt(u0, vInner);
    ctx.fillStyle = blocked ? '#5B2828' : '#1E232A';
    ctx.beginPath();
    ctx.moveTo(b0x, b0y);
    ctx.lineTo(b1x, b1y);
    ctx.lineTo(b2x, b2y);
    ctx.lineTo(b3x, b3y);
    ctx.closePath();
    ctx.fill();

    // Animated chevrons along side chute showing 90-degree flow
    for (let k = 0; k < 2; k++) {
      const ph = ((k + scrollPhase) / 2) % 1;
      const vTip = outwardFlow
        ? sideSign * (0.38 + ph * (span - 0.45))
        : sideSign * (span - 0.08 - ph * (span - 0.45));
      const vBase = vTip + (outwardFlow ? -sideSign * 0.14 : sideSign * 0.14);
      const [alx, aly] = pt(-trackHalfW * 0.65, vBase);
      const [amx, amy] = pt(0, vTip);
      const [arx, ary] = pt(trackHalfW * 0.65, vBase);
      ctx.strokeStyle = k === 0 ? accentCol : '#38414C';
      ctx.lineWidth = Math.max(1.1, 1.5 * z);
      ctx.beginPath();
      ctx.moveTo(alx, aly);
      ctx.lineTo(amx, amy);
      ctx.lineTo(arx, ary);
      ctx.stroke();
    }
  };

  if (isSplitterOrFilter) {
    drawPerpBranch(-1, true, hasLeftOut ? 1.0 : 0.74);
    drawPerpBranch(1, true, hasRightOut ? 1.0 : 0.74);
  } else if (isMerger) {
    drawPerpBranch(-1, false, hasLeftFeed ? 1.0 : 0.74);
    drawPerpBranch(1, false, hasRightFeed ? 1.0 : 0.74);
  } else {
    if (hasLeftFeed) drawPerpBranch(-1, false, 1.0);
    if (hasRightFeed) drawPerpBranch(1, false, 1.0);
  }

  // 3. Structural Steel Under-Chassis Skirt
  if (!(isUndergroundBelt && undergroundCutaway)) {
    const skirtH = 3.2 * z;
    const drawSkirtQuad = (u0: number, v0: number, u1: number, v1: number, col: string) => {
      const [ax, ay] = pt(u0, v0);
      const [bx, by] = pt(u1, v1);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.lineTo(bx, by + skirtH);
      ctx.lineTo(ax, ay + skirtH);
      ctx.closePath();
      ctx.fill();
    };
    if (fy + py > 0 || py > 0) {
      drawSkirtQuad(startLen, railHalfW, endLen, railHalfW, '#2C343D');
    }
    if (fy - py > 0 || -py > 0) {
      drawSkirtQuad(startLen, -railHalfW, endLen, -railHalfW, '#38424E');
    }
    if (!hasFwdConn && fy > 0) {
      drawSkirtQuad(endLen, -railHalfW, endLen, railHalfW, '#252C34');
    }
    if (!hasBackConn && fy < 0) {
      drawSkirtQuad(startLen, -railHalfW, startLen, railHalfW, '#252C34');
    }
  }

  // 4. Left & Right C-Channel Steel Side Rails
  const railLeftTop = isUndergroundBelt && undergroundCutaway ? '#476882' : '#5A6673';
  const railLeftEdge = isUndergroundBelt && undergroundCutaway ? '#7DA4C4' : '#7E8C9A';
  const railRightTop = isUndergroundBelt && undergroundCutaway ? '#365066' : '#4B5662';
  const railRightEdge = isUndergroundBelt && undergroundCutaway ? '#5882A3' : '#262E37';

  const drawRail = (vInner: number, vOuter: number, topCol: string, edgeCol: string) => {
    const [p0x, p0y] = pt(startLen, vInner);
    const [p1x, p1y] = pt(endLen, vInner);
    const [p2x, p2y] = pt(endLen, vOuter);
    const [p3x, p3y] = pt(startLen, vOuter);
    ctx.fillStyle = topCol;
    ctx.beginPath();
    ctx.moveTo(p0x, p0y);
    ctx.lineTo(p1x, p1y);
    ctx.lineTo(p2x, p2y);
    ctx.lineTo(p3x, p3y);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = edgeCol;
    ctx.lineWidth = Math.max(0.8, 1 * z);
    ctx.beginPath();
    ctx.moveTo(p3x, p3y);
    ctx.lineTo(p2x, p2y);
    ctx.stroke();

    if (z >= 0.75 && !(isUndergroundBelt && undergroundCutaway)) {
      ctx.fillStyle = '#9AA7B4';
      const vMid = (vInner + vOuter) * 0.5;
      for (const ru of [-0.55, 0, 0.55]) {
        if (ru < startLen + 0.1 || ru > endLen - 0.1) continue;
        const [rx, ry] = pt(ru, vMid);
        ctx.beginPath();
        ctx.arc(rx, ry, 0.8 * z, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };
  drawRail(-trackHalfW, -railHalfW, railLeftTop, railLeftEdge);
  drawRail(trackHalfW, railHalfW, railRightTop, railRightEdge);

  // 5. Recessed Dark Vulcanized Rubber Belt Bed
  const [t0x, t0y] = pt(startLen, -trackHalfW);
  const [t1x, t1y] = pt(endLen, -trackHalfW);
  const [t2x, t2y] = pt(endLen, trackHalfW);
  const [t3x, t3y] = pt(startLen, trackHalfW);
  ctx.fillStyle = blocked
    ? '#5B2828'
    : isUndergroundBelt && undergroundCutaway
    ? '#131E29'
    : '#1E232A';
  ctx.beginPath();
  ctx.moveTo(t0x, t0y);
  ctx.lineTo(t1x, t1y);
  ctx.lineTo(t2x, t2y);
  ctx.lineTo(t3x, t3y);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = blocked
    ? '#E85D5D'
    : isUndergroundBelt && undergroundCutaway
    ? 'rgba(125, 164, 196, 0.55)'
    : 'rgba(10, 14, 18, 0.65)';
  ctx.lineWidth = Math.max(0.9, 1.1 * z);
  ctx.beginPath();
  ctx.moveTo(t0x, t0y);
  ctx.lineTo(t1x, t1y);
  ctx.moveTo(t3x, t3y);
  ctx.lineTo(t2x, t2y);
  ctx.stroke();

  // 6. Smoothly Scrolling Rubber Ribbed Treads & Directional Chevron Cleats
  for (let k = 0; k < cleatCount; k++) {
    const norm = ((k + scrollPhase) / cleatCount) % 1;
    const uCenter = startLen + norm * (endLen - startLen);
    if (uCenter < startLen + 0.14 || uCenter > endLen - 0.12) continue;

    const [clx, cly] = pt(uCenter - 0.13, -trackHalfW * 0.84);
    const [cmx, cmy] = pt(uCenter + 0.08, 0);
    const [crx, cry] = pt(uCenter - 0.13, trackHalfW * 0.84);

    ctx.strokeStyle = blocked ? '#8E4343' : '#38414C';
    ctx.lineWidth = Math.max(1.2, 2.1 * z);
    ctx.beginPath();
    ctx.moveTo(clx, cly);
    ctx.lineTo(cmx, cmy);
    ctx.lineTo(crx, cry);
    ctx.stroke();

    if (k % 2 === 0) {
      const [alx, aly] = pt(uCenter - 0.09, -trackHalfW * 0.36);
      const [amx, amy] = pt(uCenter + 0.07, 0);
      const [arx, ary] = pt(uCenter - 0.09, trackHalfW * 0.36);
      ctx.strokeStyle = accentCol;
      ctx.lineWidth = Math.max(1.1, 1.5 * z);
      ctx.beginPath();
      ctx.moveTo(alx, aly);
      ctx.lineTo(amx, amy);
      ctx.lineTo(arx, ary);
      ctx.stroke();
    }
  }

  // 7. End Drive Rollers on open belt terminals
  const drawEndRoller = (uPos: number) => {
    const [rlx, rly] = pt(uPos, -trackHalfW);
    const [rrx, rry] = pt(uPos, trackHalfW);
    ctx.strokeStyle = '#6A7785';
    ctx.lineWidth = Math.max(2, 3.2 * z);
    ctx.beginPath();
    ctx.moveTo(rlx, rly);
    ctx.lineTo(rrx, rry);
    ctx.stroke();
    const [blx, bly] = pt(uPos, -railHalfW * 0.96);
    const [brx, bry] = pt(uPos, railHalfW * 0.96);
    ctx.fillStyle = '#C49A57';
    ctx.beginPath();
    ctx.arc(blx, bly, 1.3 * z, 0, Math.PI * 2);
    ctx.arc(brx, bry, 1.3 * z, 0, Math.PI * 2);
    ctx.fill();
  };
  if (!hasBackConn && !isBoxJunction) drawEndRoller(startLen);
  if (!hasFwdConn && !isBoxJunction) drawEndRoller(endLen);

  // 8. Specialized Belt Unit Housings (Bridge, Splitter/Filter 90°, Merger 90°, Loader, Unloader)
  if (isBridge) {
    ctx.strokeStyle = '#2B333C';
    ctx.lineWidth = Math.max(1.8, 2.5 * z);
    ctx.beginPath();
    ctx.moveTo(sx - 13 * z, dyDeck + 2 * z);
    ctx.lineTo(sx - 13 * z, sy);
    ctx.moveTo(sx + 13 * z, dyDeck + 2 * z);
    ctx.lineTo(sx + 13 * z, sy);
    ctx.moveTo(sx - 13 * z, dyDeck + 4 * z);
    ctx.lineTo(sx + 13 * z, sy - 1 * z);
    ctx.moveTo(sx + 13 * z, dyDeck + 4 * z);
    ctx.lineTo(sx - 13 * z, sy - 1 * z);
    ctx.stroke();

    ctx.strokeStyle = '#86B88A';
    ctx.lineWidth = Math.max(1.0, 1.4 * z);
    ctx.beginPath();
    const [p0x, p0y] = pt(-1.0, -railHalfW, -4 * z);
    const [p1x, p1y] = pt(1.0, -railHalfW, -4 * z);
    const [q0x, q0y] = pt(-1.0, railHalfW, -4 * z);
    const [q1x, q1y] = pt(1.0, railHalfW, -4 * z);
    ctx.moveTo(p0x, p0y);
    ctx.lineTo(p1x, p1y);
    ctx.moveTo(q0x, q0y);
    ctx.lineTo(q1x, q1y);
    ctx.stroke();
  } else if (isBoxJunction) {
    // Identical industrial 3D steel housing for both Splitter and Merger (differentiated only by top arrow)
    const boxSize = 0.78;
    const boxH = 14;
    const boxBaseY = sy + 1.0 * z;
    const S = 0.86 * boxSize; // Exact wall half-extent in (u, v) coordinates
    const ptBox = (u: number, v: number, liftPx: number): [number, number] => [
      sx + u * fx + v * px,
      boxBaseY - liftPx * z + u * fy + v * py,
    ];

    type FaceSpec = { axis: 'u' | 'v'; sign: -1 | 1; screenX: number; screenY: number };
    const faces: FaceSpec[] = [
      { axis: 'u', sign: 1, screenX: fx, screenY: fy },
      { axis: 'u', sign: -1, screenX: -fx, screenY: -fy },
      { axis: 'v', sign: -1, screenX: -px, screenY: -py },
      { axis: 'v', sign: 1, screenX: px, screenY: py },
    ];

    const facePt = (f: FaceSpec, depthOffset: number, tang: number, liftPx: number): [number, number] => {
      const n = f.sign * (S + depthOffset);
      return f.axis === 'u' ? ptBox(n, tang, liftPx) : ptBox(tang, n, liftPx);
    };

    const drawQuad = (pts: [number, number][], fill: string, stroke?: string) => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = Math.max(0.7, 0.95 * z);
        ctx.stroke();
      }
    };

    const drawBackPortal = (f: FaceSpec) => {
      const out = 0.11;
      const tOuter = 0.56;
      const tInner = 0.42;
      const topH = 10.6;
      const wallTopCol = '#8E9AA7';
      const wallCol = f.screenX < 0 ? '#798593' : '#65717F';

      // Protruding rear portal lintel & shoulders peeking behind the cube
      drawQuad(
        [
          facePt(f, 0, -tOuter, topH),
          facePt(f, out, -tOuter, topH),
          facePt(f, out, tOuter, topH),
          facePt(f, 0, tOuter, topH),
        ],
        wallTopCol,
        '#141920'
      );
      drawQuad(
        [
          facePt(f, out, -tOuter, topH),
          facePt(f, out, -tOuter, 0),
          facePt(f, out, -tInner, 0),
          facePt(f, out, -tInner, topH),
        ],
        wallCol,
        '#141920'
      );
      drawQuad(
        [
          facePt(f, out, tInner, topH),
          facePt(f, out, tInner, 0),
          facePt(f, out, tOuter, 0),
          facePt(f, out, tOuter, topH),
        ],
        wallCol,
        '#141920'
      );
    };

    const isPortConnected = (f: FaceSpec): boolean => {
      if (f.axis === 'u') return f.sign === 1 ? hasFwdConn : hasBackConn;
      if (isSplitterOrFilter) return f.sign === -1 ? hasLeftOut : hasRightOut;
      return f.sign === -1 ? hasLeftFeed : hasRightFeed;
    };

    const drawFrontPortal = (f: FaceSpec) => {
      const out = 0.12;
      const tOuter = 0.56;
      const tInner = 0.41;
      const holeH = 9.2;
      const lintelH = 11.0;
      const isLeftWall = f.screenX < 0;
      const frameFace = isLeftWall ? '#8592A0' : '#6D7A88';
      const frameSide = isLeftWall ? '#63707E' : '#4E5A68';
      const frameTop = '#9AA6B3';

      // Dark recessed belt tunnel opening on wall
      drawQuad(
        [
          facePt(f, 0.005, -tInner, holeH),
          facePt(f, 0.005, tInner, holeH),
          facePt(f, 0.005, tInner, 1.8),
          facePt(f, 0.005, -tInner, 1.8),
        ],
        '#090C11'
      );

      // Re-draw emerging belt bed & rails from wall face outward so belt rides cleanly out of the tunnel mouth
      const portExt = isPortConnected(f) ? 0.28 : 0.09;
      const beltLift = 6.2;
      drawQuad(
        [
          facePt(f, 0.0, -trackHalfW, beltLift),
          facePt(f, portExt, -trackHalfW, beltLift),
          facePt(f, portExt, trackHalfW, beltLift),
          facePt(f, 0.0, trackHalfW, beltLift),
        ],
        blocked ? '#5B2828' : '#1E232A'
      );
      drawQuad(
        [
          facePt(f, 0.0, -railHalfW, beltLift),
          facePt(f, portExt, -railHalfW, beltLift),
          facePt(f, portExt, -trackHalfW, beltLift),
          facePt(f, 0.0, -trackHalfW, beltLift),
        ],
        '#5A6673'
      );
      drawQuad(
        [
          facePt(f, 0.0, trackHalfW, beltLift),
          facePt(f, portExt, trackHalfW, beltLift),
          facePt(f, portExt, railHalfW, beltLift),
          facePt(f, 0.0, railHalfW, beltLift),
        ],
        '#4B5662'
      );

      // Left/Right side depth cheeks of protruding U-frame
      for (const sideSign of [-1, 1] as const) {
        const tEdge = sideSign * tOuter;
        drawQuad(
          [
            facePt(f, 0, tEdge, lintelH),
            facePt(f, out, tEdge, lintelH),
            facePt(f, out, tEdge, 0.2),
            facePt(f, 0, tEdge, 0.2),
          ],
          frameSide,
          '#141920'
        );
      }

      // Top protruding hood cap
      drawQuad(
        [
          facePt(f, 0, -tOuter, lintelH),
          facePt(f, out, -tOuter, lintelH),
          facePt(f, out, tOuter, lintelH),
          facePt(f, 0, tOuter, lintelH),
        ],
        frameTop,
        '#141920'
      );

      // Front inverted-U archway collar face
      ctx.fillStyle = frameFace;
      ctx.beginPath();
      const [p0x, p0y] = facePt(f, out, -tOuter, 0.2);
      const [p1x, p1y] = facePt(f, out, -tOuter, lintelH);
      const [p2x, p2y] = facePt(f, out, tOuter, lintelH);
      const [p3x, p3y] = facePt(f, out, tOuter, 0.2);
      const [p4x, p4y] = facePt(f, out, tInner, 0.2);
      const [p5x, p5y] = facePt(f, out, tInner, holeH);
      const [p6x, p6y] = facePt(f, out, -tInner, holeH);
      const [p7x, p7y] = facePt(f, out, -tInner, 0.2);
      ctx.moveTo(p0x, p0y);
      ctx.lineTo(p1x, p1y);
      ctx.lineTo(p2x, p2y);
      ctx.lineTo(p3x, p3y);
      ctx.lineTo(p4x, p4y);
      ctx.lineTo(p5x, p5y);
      ctx.lineTo(p6x, p6y);
      ctx.lineTo(p7x, p7y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#141920';
      ctx.lineWidth = Math.max(0.8, 1.0 * z);
      ctx.stroke();
    };

    // 8a. Back-facing portals (drawn behind main cube)
    for (const f of faces) {
      if (f.screenY <= 0) drawBackPortal(f);
    }

    // 8b. Main shared cast-steel cube housing
    drawIsoBoxTextured(ctx, {
      cx: sx,
      cy: boxBaseY,
      wTiles: boxSize,
      hTiles: boxSize,
      heightPx: boxH,
      z,
      topCol: '#1E252F',
      leftCol: '#293D54',
      rightCol: '#1D2C3E',
      texture: 'metal',
      outline: '#11161D',
      noShadow: false,
    });

    // Dark recessed roof collar band around upper walls
    for (const f of faces) {
      if (f.screenY > 0) {
        drawQuad(
          [
            facePt(f, 0.01, -S, boxH),
            facePt(f, 0.01, S, boxH),
            facePt(f, 0.01, S, boxH - 2.3),
            facePt(f, 0.01, -S, boxH - 2.3),
          ],
          f.screenX < 0 ? '#192029' : '#141A22'
        );
      }
    }

    // 8c. Front-facing 3D belt portal archways
    for (const f of faces) {
      if (f.screenY > 0) drawFrontPortal(f);
    }

    // 8d. Chamfered corner mounting caps on the 4 corners of the roof
    const cornerSigns: [-1 | 1, -1 | 1][] = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    for (const [su, sv] of cornerSigns) {
      const cIn = S - 0.14;
      const cOut = S + 0.04;
      drawQuad(
        [
          ptBox(su * cIn, sv * cIn, boxH + 0.6),
          ptBox(su * cOut, sv * cIn, boxH + 0.6),
          ptBox(su * cOut, sv * cOut, boxH + 0.6),
          ptBox(su * cIn, sv * cOut, boxH + 0.6),
        ],
        '#28323E',
        '#465566'
      );
      if (z >= 0.65) {
        const [bx, by] = ptBox(su * (S - 0.05), sv * (S - 0.05), boxH + 0.7);
        ctx.fillStyle = '#86B88A';
        ctx.beginPath();
        ctx.arc(bx, by, 0.9 * z, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 8e. Shared recessed square top stencil plate
    const frameS = 0.45;
    drawQuad(
      [
        ptBox(-frameS, -frameS, boxH + 0.2),
        ptBox(frameS, -frameS, boxH + 0.2),
        ptBox(frameS, frameS, boxH + 0.2),
        ptBox(-frameS, frameS, boxH + 0.2),
      ],
      '#151B22',
      '#8D9AA8'
    );

    // 8f. THE ONLY VISUAL DIFFERENCE: Large directional arrow on top (Splitter 1->3 vs Merger 3->1)
    const arrowCol = '#DCE3EA';
    const drawArrowPoly = (pts: [number, number][], fill = arrowCol) => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      const [x0, y0] = ptBox(pts[0][0], pts[0][1], boxH + 0.35);
      ctx.moveTo(x0, y0);
      for (let i = 1; i < pts.length; i++) {
        const [xi, yi] = ptBox(pts[i][0], pts[i][1], boxH + 0.35);
        ctx.lineTo(xi, yi);
      }
      ctx.closePath();
      ctx.fill();
    };

    if (isSplitterOrFilter) {
      // 1-to-3 Splitter Arrow: rear stem splitting 90° left, straight forward, 90° right
      drawArrowPoly([
        [-0.36, -0.05],
        [0.05, -0.05],
        [0.05, 0.05],
        [-0.36, 0.05],
      ]);
      // Crossbar
      drawArrowPoly([
        [-0.05, -0.22],
        [0.05, -0.22],
        [0.05, 0.22],
        [-0.05, 0.22],
      ]);
      // Forward arrowhead
      drawArrowPoly([
        [0.02, -0.05],
        [0.17, -0.05],
        [0.17, -0.14],
        [0.37, 0],
        [0.17, 0.14],
        [0.17, 0.05],
        [0.02, 0.05],
      ]);
      // Left 90° arrowhead
      drawArrowPoly([
        [-0.05, -0.17],
        [-0.14, -0.17],
        [0, -0.37],
        [0.14, -0.17],
        [0.05, -0.17],
      ]);
      // Right 90° arrowhead
      drawArrowPoly([
        [-0.05, 0.17],
        [-0.14, 0.17],
        [0, 0.37],
        [0.14, 0.17],
        [0.05, 0.17],
      ]);

      // Optional tiny filter item swatch if filter_belt has a filter item configured
      if (b.defId === 'filter_belt' && b.splitterConfig?.filterItem) {
        const [fxCenter, fyCenter] = ptBox(0, 0, boxH + 0.5);
        ctx.fillStyle = ITEMS[b.splitterConfig.filterItem]?.color || '#86B88A';
        ctx.beginPath();
        ctx.arc(fxCenter, fyCenter, 2.0 * z, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#151B22';
        ctx.lineWidth = Math.max(0.7, 0.9 * z);
        ctx.stroke();
      }
    } else {
      // 3-to-1 Merger Arrow: 3 incoming stems (left, rear, right) converging into 1 huge forward arrow
      // Rear incoming stem
      drawArrowPoly([
        [-0.37, -0.05],
        [-0.02, -0.05],
        [-0.02, 0.05],
        [-0.37, 0.05],
      ]);
      // Left 90° incoming stem
      drawArrowPoly([
        [-0.18, -0.37],
        [-0.09, -0.37],
        [-0.09, 0.0],
        [-0.18, 0.0],
      ]);
      // Right 90° incoming stem
      drawArrowPoly([
        [-0.18, 0.0],
        [-0.09, 0.0],
        [-0.09, 0.37],
        [-0.18, 0.37],
      ]);
      // Dominant forward output arrow filling the front half of the stencil plate
      drawArrowPoly([
        [-0.12, -0.08],
        [0.05, -0.08],
        [0.05, -0.25],
        [0.38, 0],
        [0.05, 0.25],
        [0.05, 0.08],
        [-0.12, 0.08],
      ]);
    }
  } else if (b.defId === 'loader' || b.defId === 'unloader') {
    const isLoader = b.defId === 'loader';
    const mainCol = isLoader ? '#344638' : '#4C3B2B';
    const frameCol = '#252D36';
    const accentCol = isLoader ? '#86B88A' : '#E5B756';
    const gantryH = 15;

    // 1. Heavy structural steel base mounting flanges along belt rails
    for (const sideSign of [-1, 1] as const) {
      const vEdge = sideSign * railHalfW * 1.05;
      const [f0x, f0y] = pt(-0.55, vEdge);
      const [f1x, f1y] = pt(0.55, vEdge);
      ctx.strokeStyle = frameCol;
      ctx.lineWidth = Math.max(1.8, 2.8 * z);
      ctx.beginPath();
      ctx.moveTo(f0x, f0y);
      ctx.lineTo(f1x, f1y);
      ctx.stroke();

      // Bolt studs on mounting plates
      if (z >= 0.7) {
        ctx.fillStyle = '#A3B0BE';
        for (const bu of [-0.4, 0.4]) {
          const [bx, by] = pt(bu, vEdge);
          ctx.beginPath();
          ctx.arc(bx, by, 0.9 * z, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // 2. Twin vertical stanchions supporting overhead gantry
    const pL_bot = pt(0, -railHalfW * 1.05, 0);
    const pL_top = pt(0, -railHalfW * 1.05, -gantryH * z);
    const pR_bot = pt(0, railHalfW * 1.05, 0);
    const pR_top = pt(0, railHalfW * 1.05, -gantryH * z);

    // Stanchion uprights
    ctx.strokeStyle = '#394450';
    ctx.lineWidth = Math.max(2.4, 3.4 * z);
    ctx.beginPath();
    ctx.moveTo(pL_bot[0], pL_bot[1]);
    ctx.lineTo(pL_top[0], pL_top[1]);
    ctx.moveTo(pR_bot[0], pR_bot[1]);
    ctx.lineTo(pR_top[0], pR_top[1]);
    ctx.stroke();

    // Cross-lintel beam spanning over belt
    ctx.strokeStyle = '#4B5868';
    ctx.lineWidth = Math.max(2.8, 4.0 * z);
    ctx.beginPath();
    ctx.moveTo(pL_top[0], pL_top[1]);
    ctx.lineTo(pR_top[0], pR_top[1]);
    ctx.stroke();

    // 3. Central Transfer Chute / Funnel Hopper
    // For Loader: Funnel draws from rear (-u) container and slopes down onto forward belt (+u)
    // For Unloader: Scoop draws from belt rear and ejects upward-forward into adjacent container (+u)
    const chuteU_in = isLoader ? -0.7 : -0.25;
    const chuteU_out = isLoader ? 0.35 : 0.8;
    const chuteZ_in = isLoader ? -(gantryH + 4) * z : -3 * z;
    const chuteZ_out = isLoader ? -3 * z : -(gantryH + 4) * z;
    const halfChute = trackHalfW * 0.75;

    const [c0x, c0y] = pt(chuteU_in, -halfChute, chuteZ_in);
    const [c1x, c1y] = pt(chuteU_in, halfChute, chuteZ_in);
    const [c2x, c2y] = pt(chuteU_out, halfChute * 0.7, chuteZ_out);
    const [c3x, c3y] = pt(chuteU_out, -halfChute * 0.7, chuteZ_out);

    ctx.fillStyle = mainCol;
    ctx.beginPath();
    ctx.moveTo(c0x, c0y);
    ctx.lineTo(c1x, c1y);
    ctx.lineTo(c2x, c2y);
    ctx.lineTo(c3x, c3y);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = accentCol;
    ctx.lineWidth = Math.max(1.0, 1.4 * z);
    ctx.stroke();

    // 4. Directional chevron flow arrows inside/along the chute
    for (let k = 0; k < 2; k++) {
      const ph = ((k + timeSec * 3.5) / 2) % 1;
      const uMid = chuteU_in + ph * (chuteU_out - chuteU_in);
      const zMid = chuteZ_in + ph * (chuteZ_out - chuteZ_in);
      const [alx, aly] = pt(uMid - 0.12, -halfChute * 0.5, zMid);
      const [amx, amy] = pt(uMid + 0.08, 0, zMid);
      const [arx, ary] = pt(uMid - 0.12, halfChute * 0.5, zMid);
      ctx.strokeStyle = k === 0 ? accentCol : '#DCE3EA';
      ctx.lineWidth = Math.max(1.3, 1.8 * z);
      ctx.beginPath();
      ctx.moveTo(alx, aly);
      ctx.lineTo(amx, amy);
      ctx.lineTo(arx, ary);
      ctx.stroke();
    }

    // 5. Overhead beacon / indicator lens on gantry top
    const [beaconX, beaconY] = pt(0, 0, -(gantryH + 4.5) * z);
    ctx.fillStyle = accentCol;
    ctx.beginPath();
    ctx.arc(beaconX, beaconY, 2.4 * z, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#151B22';
    ctx.lineWidth = Math.max(0.8, 1.0 * z);
    ctx.stroke();
  }

  // 9. Moving Items Riding Atop the Belt Deck
  for (const item of b.beltItems) {
    if (isBoxJunction && item.progress > 0.16 && item.progress < 0.84) {
      continue; // Item passes hidden through the enclosed splitter/merger tunnel
    }
    const u = (item.progress - 0.5) * 2.0; // -1.0 -> +1.0 across full tile length
    const [ix, iy] = pt(u, 0, -2.0 * z);
    drawBeltItemVisual(ctx, ix, iy, z, item.itemId);
  }
}

function drawCourierCitizen(
  ctx: CanvasRenderingContext2D,
  courier: CourierEntity,
  sx: number,
  sy: number,
  z: number,
  camera: CameraState,
  state: GameState,
  viewW: number,
  viewH: number
): void {
  const fromElev = getInterpolatedElevation(state, courier.fromX, courier.fromY);
  const toElev = getInterpolatedElevation(state, courier.toX, courier.toY);
  const pFrom = gridToScreen(courier.fromX, courier.fromY, fromElev, camera, state, viewW, viewH);
  const pTo = gridToScreen(courier.toX, courier.toY, toElev, camera, state, viewW, viewH);

  let dirX = pTo.sx - pFrom.sx;
  let dirY = pTo.sy - pFrom.sy;
  const len = Math.hypot(dirX, dirY);
  if (len > 0.001) {
    dirX /= len;
    dirY /= len;
  } else {
    dirX = 0.7;
    dirY = 0.4;
  }

  const isPaused = courier.waitTimer > 0;
  const stride = isPaused ? 0 : Math.sin(courier.walkCycle * 9.5);
  const bob = isPaused ? 0 : Math.abs(Math.cos(courier.walkCycle * 9.5)) * 1.3 * z;

  // 1. Ground shadow
  ctx.fillStyle = 'rgba(8, 12, 16, 0.32)';
  ctx.beginPath();
  ctx.ellipse(sx, sy + 1 * z, 3.8 * z, 1.9 * z, 0, 0, Math.PI * 2);
  ctx.fill();

  // 2. Articulated walking legs
  const legSpread = 1.2 * z;
  const strideX = stride * dirX * 2.4 * z;
  const strideY = stride * dirY * 1.3 * z;

  ctx.strokeStyle = '#232931';
  ctx.lineWidth = Math.max(1.3, 1.8 * z);
  ctx.lineCap = 'round';
  ctx.beginPath();
  // Left leg
  ctx.moveTo(sx - legSpread, sy - 4.5 * z - bob * 0.5);
  ctx.lineTo(sx - legSpread + strideX, sy + strideY);
  // Right leg
  ctx.moveTo(sx + legSpread, sy - 4.5 * z - bob * 0.5);
  ctx.lineTo(sx + legSpread - strideX, sy - strideY);
  ctx.stroke();

  // Boots
  ctx.fillStyle = '#14171C';
  ctx.beginPath();
  ctx.arc(sx - legSpread + strideX, sy + strideY, 1.0 * z, 0, Math.PI * 2);
  ctx.arc(sx + legSpread - strideX, sy - strideY, 1.0 * z, 0, Math.PI * 2);
  ctx.fill();

  // 3. Back arm (swinging when empty, or raised holding item when carrying)
  const shoulderY = sy - 9.0 * z - bob;
  ctx.strokeStyle = shadeHex(courier.coatColor, -15);
  ctx.lineWidth = Math.max(1.2, 1.5 * z);
  if (courier.phase === 'carrying') {
    ctx.beginPath();
    ctx.moveTo(sx - 2 * z, shoulderY);
    ctx.lineTo(sx + dirX * 3.4 * z - 1.2 * z, shoulderY + 1.2 * z + dirY * 1.2 * z);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(sx - 2 * z, shoulderY);
    ctx.lineTo(sx - 2 * z - strideX * 0.75, shoulderY + 3.4 * z - strideY * 0.5);
    ctx.stroke();
  }

  // 4. Industrial worker torso / coat
  ctx.fillStyle = courier.coatColor;
  ctx.strokeStyle = '#151A20';
  ctx.lineWidth = Math.max(0.8, 0.9 * z);
  ctx.beginPath();
  ctx.roundRect(sx - 2.3 * z, sy - 9.6 * z - bob, 4.6 * z, 5.4 * z, 1.2 * z);
  ctx.fill();
  ctx.stroke();

  // High-vis utility strap on coat
  ctx.fillStyle = '#C49A57';
  ctx.fillRect(sx - 1.4 * z, sy - 8.2 * z - bob, 2.8 * z, 1.1 * z);

  // 5. Head & Worker Cap / Helmet
  const headY = sy - 11.4 * z - bob;
  ctx.fillStyle = '#DFB895';
  ctx.beginPath();
  ctx.arc(sx, headY, 1.9 * z, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#151A20';
  ctx.lineWidth = Math.max(0.6, 0.8 * z);
  ctx.stroke();

  // Cap dome + visor pointing in travel direction
  ctx.fillStyle = courier.hatColor;
  ctx.beginPath();
  ctx.arc(sx, headY - 0.5 * z, 2.1 * z, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = courier.hatColor;
  ctx.lineWidth = Math.max(1.1, 1.3 * z);
  ctx.beginPath();
  ctx.moveTo(sx, headY - 0.5 * z);
  ctx.lineTo(sx + dirX * 2.6 * z, headY - 0.4 * z + dirY * 0.8 * z);
  ctx.stroke();

  // 6. Front arm
  ctx.strokeStyle = courier.coatColor;
  ctx.lineWidth = Math.max(1.2, 1.5 * z);
  if (courier.phase === 'carrying') {
    ctx.beginPath();
    ctx.moveTo(sx + 2 * z, shoulderY);
    ctx.lineTo(sx + dirX * 3.4 * z + 1.2 * z, shoulderY + 1.2 * z + dirY * 1.2 * z);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(sx + 2 * z, shoulderY);
    ctx.lineTo(sx + 2 * z + strideX * 0.75, shoulderY + 3.4 * z + strideY * 0.5);
    ctx.stroke();
  }

  // 7. Carried simple item clearly held in front/above hands
  if (courier.phase === 'carrying' && courier.itemId) {
    const itemDef = ITEMS[courier.itemId];
    if (itemDef) {
      const ix = sx + dirX * 3.6 * z;
      const iy = sy - 8.0 * z - bob + dirY * 1.3 * z;
      const r = 2.6 * z;
      ctx.strokeStyle = '#151A20';
      ctx.lineWidth = Math.max(0.7, 0.8 * z);

      if (itemDef.shape === 'log') {
        ctx.fillStyle = itemDef.color;
        ctx.beginPath();
        ctx.roundRect(ix - r * 1.1, iy - r * 0.45, r * 2.2, r * 0.9, 1.2 * z);
        ctx.fill();
        ctx.stroke();
      } else if (itemDef.shape === 'sack' || itemDef.shape === 'bread') {
        ctx.fillStyle = itemDef.color;
        ctx.beginPath();
        ctx.ellipse(ix, iy, r * 0.9, r * 0.75, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = itemDef.color;
        ctx.fillRect(ix - r * 0.85, iy - r * 0.75, r * 1.7, r * 1.5);
        ctx.strokeRect(ix - r * 0.85, iy - r * 0.75, r * 1.7, r * 1.5);
        ctx.fillStyle = itemDef.accentColor;
        ctx.fillRect(ix - r * 0.55, iy - r * 0.45, r * 1.1, r * 0.5);
      }
    }
  }
}

function isRoadConnected(state: GameState, gx: number, gy: number): boolean {
  if (gx < 0 || gx >= state.width || gy < 0 || gy >= state.height) return false;
  const tile = getTile(state, gx, gy);
  if (!tile || !tile.buildingId) return false;
  const b = state.buildings[tile.buildingId];
  if (!b) return false;
  const def = BUILDINGS[b.defId];
  return def?.isRoad === true || b.defId === 'train_station';
}

function drawRoadOrRail(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  z: number,
  b: BuildingInstance,
  camRot: Direction,
  state: GameState
): void {
  const hw = (TILE_W / 2) * z * 0.9;
  const hh = (TILE_H / 2) * z * 0.9;

  if (b.defId === 'road') {
    const { rx, ry } = rotateGrid(b.x, b.y, state.width, state.height, camRot);
    const checkConn = (drx: number, dry: number): boolean => {
      const { gx, gy } = unrotateGrid(rx + drx, ry + dry, state.width, state.height, camRot);
      return isRoadConnected(state, gx, gy);
    };

    const connDR = checkConn(1, 0);
    const connDL = checkConn(0, 1);
    const connUL = checkConn(-1, 0);
    const connUR = checkConn(0, -1);
    const connCount = (connDR ? 1 : 0) + (connDL ? 1 : 0) + (connUL ? 1 : 0) + (connUR ? 1 : 0);

    // If completely isolated tile, draw dressed cobblestone turnaround pad
    if (connCount === 0) {
      ctx.fillStyle = '#4D4741';
      ctx.beginPath();
      ctx.moveTo(sx, sy - hh * 0.72);
      ctx.lineTo(sx + hw * 0.72, sy);
      ctx.lineTo(sx, sy + hh * 0.72);
      ctx.lineTo(sx - hw * 0.72, sy);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#82796D';
      ctx.lineWidth = Math.max(1.2, 1.6 * z);
      ctx.stroke();
      ctx.fillStyle = '#9C9284';
      ctx.fillRect(sx - 2 * z, sy - 1.5 * z, 4 * z, 3 * z);
      return;
    }

    const armW = 0.36; // road corridor half-width factor
    // Draw central paved hub connecting active corridors
    ctx.fillStyle = '#504A43';
    ctx.beginPath();
    ctx.moveTo(sx, sy - hh * (connUR || connUL ? 0.38 : 0.25));
    ctx.lineTo(sx + hw * (connUR || connDR ? 0.38 : 0.25), sy);
    ctx.lineTo(sx, sy + hh * (connDL || connDR ? 0.38 : 0.25));
    ctx.lineTo(sx - hw * (connDL || connUL ? 0.38 : 0.25), sy);
    ctx.closePath();
    ctx.fill();

    // Corridor drawing helper
    const drawCorridor = (dx: number, dy: number, nx: number, ny: number) => {
      const p0 = { x: sx - nx, y: sy - ny };
      const p1 = { x: sx + dx - nx, y: sy + dy - ny };
      const p2 = { x: sx + dx + nx, y: sy + dy + ny };
      const p3 = { x: sx + nx, y: sy + ny };

      // Asphalt/cobble bed
      ctx.fillStyle = '#544E47';
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.lineTo(p3.x, p3.y);
      ctx.closePath();
      ctx.fill();

      // Stone curbs along sides of the arm
      ctx.strokeStyle = '#7D7569';
      ctx.lineWidth = Math.max(1.1, 1.4 * z);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.moveTo(p3.x, p3.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    };

    if (connDR) drawCorridor(hw, hh, -hw * armW, hh * armW);
    if (connDL) drawCorridor(-hw, hh, hw * armW, hh * armW);
    if (connUL) drawCorridor(-hw, -hh, hw * armW, -hh * armW);
    if (connUR) drawCorridor(hw, -hh, -hw * armW, -hh * armW);

    // Dressed stone curbs on non-connected outer perimeter corners
    ctx.strokeStyle = '#8C8375';
    ctx.lineWidth = Math.max(1.2, 1.6 * z);
    if (!connUL && !connUR) {
      ctx.beginPath();
      ctx.moveTo(sx - hw * 0.35, sy - hh * 0.35);
      ctx.lineTo(sx, sy - hh * 0.65);
      ctx.lineTo(sx + hw * 0.35, sy - hh * 0.35);
      ctx.stroke();
    }
    if (!connDL && !connDR) {
      ctx.beginPath();
      ctx.moveTo(sx - hw * 0.35, sy + hh * 0.35);
      ctx.lineTo(sx, sy + hh * 0.65);
      ctx.lineTo(sx + hw * 0.35, sy + hh * 0.35);
      ctx.stroke();
    }

    // Centerline markings
    ctx.fillStyle = '#B0A799';
    if ((connDR && connUL) || (connDL && connUR)) {
      // Straight throughway center dashes
      const sx0 = connDR && connUL ? sx - hw * 0.35 : sx + hw * 0.35;
      const sy0 = connDR && connUL ? sy - hh * 0.35 : sy - hh * 0.35;
      const sx1 = connDR && connUL ? sx + hw * 0.35 : sx - hw * 0.35;
      const sy1 = connDR && connUL ? sy + hh * 0.35 : sy + hh * 0.35;
      ctx.strokeStyle = 'rgba(215, 206, 192, 0.75)';
      ctx.lineWidth = Math.max(1.0, 1.3 * z);
      ctx.setLineDash([3 * z, 3 * z]);
      ctx.beginPath();
      ctx.moveTo(sx0, sy0);
      ctx.lineTo(sx1, sy1);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      // Junction center cobblestone diamond
      ctx.beginPath();
      ctx.arc(sx, sy, 2.2 * z, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  // Railway / Bridge / Tunnel
  ctx.fillStyle = b.defId === 'bridge_rail' ? '#6D6256' : '#4C433B';
  ctx.beginPath();
  ctx.moveTo(sx, sy - hh * 0.72);
  ctx.lineTo(sx + hw * 0.72, sy);
  ctx.lineTo(sx, sy + hh * 0.72);
  ctx.lineTo(sx - hw * 0.72, sy);
  ctx.closePath();
  ctx.fill();

  const dispDir = ((b.rotation + camRot) % 4) as Direction;
  const horizontal = dispDir === 1 || dispDir === 3;

  // Wooden railway sleepers (ties)
  ctx.strokeStyle = '#36271C';
  ctx.lineWidth = Math.max(1.5, 2.2 * z);
  for (let i = -2; i <= 2; i++) {
    const off = i * 0.22;
    ctx.beginPath();
    if (horizontal) {
      const cx = sx + hw * off;
      const cy = sy + hh * off;
      ctx.moveTo(cx - hw * 0.16, cy + hh * 0.16);
      ctx.lineTo(cx + hw * 0.16, cy - hh * 0.16);
    } else {
      const cx = sx + hw * off;
      const cy = sy - hh * off;
      ctx.moveTo(cx - hw * 0.16, cy - hh * 0.16);
      ctx.lineTo(cx + hw * 0.16, cy + hh * 0.16);
    }
    ctx.stroke();
  }

  ctx.strokeStyle = '#CBD3DC';
  ctx.lineWidth = Math.max(1.4, 1.8 * z);
  ctx.beginPath();
  if (horizontal) {
    ctx.moveTo(sx - hw * 0.55, sy - hh * 0.45);
    ctx.lineTo(sx + hw * 0.55, sy + hh * 0.45);
    ctx.moveTo(sx - hw * 0.45, sy - hh * 0.55);
    ctx.lineTo(sx + hw * 0.45, sy + hh * 0.55);
  } else {
    ctx.moveTo(sx - hw * 0.55, sy + hh * 0.45);
    ctx.lineTo(sx + hw * 0.55, sy - hh * 0.45);
    ctx.moveTo(sx - hw * 0.45, sy + hh * 0.55);
    ctx.lineTo(sx + hw * 0.45, sy - hh * 0.55);
  }
  ctx.stroke();

  if (b.defId === 'tunnel_rail') {
    const portalH = 22 * z;
    const archHalfW = hw * 0.46;
    const archTopY = sy - portalH;

    // 1. Back earth/rock berm embankment cutting across tile
    ctx.fillStyle = '#3E444C';
    ctx.beginPath();
    ctx.moveTo(sx - hw * 0.85, sy - hh * 0.2);
    ctx.lineTo(sx - hw * 0.65, archTopY - 6 * z);
    ctx.lineTo(sx + hw * 0.65, archTopY - 6 * z);
    ctx.lineTo(sx + hw * 0.85, sy - hh * 0.2);
    ctx.lineTo(sx + hw * 0.85, sy + hh * 0.3);
    ctx.lineTo(sx - hw * 0.85, sy + hh * 0.3);
    ctx.closePath();
    ctx.fill();

    // 2. Heavy ashlar masonry portal face
    ctx.fillStyle = '#5A636E';
    ctx.beginPath();
    ctx.moveTo(sx - archHalfW * 1.5, sy + 3 * z);
    ctx.lineTo(sx - archHalfW * 1.5, archTopY);
    ctx.lineTo(sx + archHalfW * 1.5, archTopY);
    ctx.lineTo(sx + archHalfW * 1.5, sy + 3 * z);
    ctx.closePath();
    ctx.fill();

    // 3. Heavy stone cornice & parapet capping portal top
    ctx.fillStyle = '#737D8A';
    ctx.fillRect(sx - archHalfW * 1.6, archTopY - 2.5 * z, archHalfW * 3.2, 4.5 * z);
    ctx.strokeStyle = '#282D33';
    ctx.lineWidth = Math.max(0.8, 1.0 * z);
    ctx.strokeRect(sx - archHalfW * 1.6, archTopY - 2.5 * z, archHalfW * 3.2, 4.5 * z);

    // 4. Stepped stone retaining wing walls flanking portal
    for (const sign of [-1, 1] as const) {
      const wx0 = sx + sign * archHalfW * 1.45;
      const wx1 = sx + sign * hw * 0.82;
      ctx.fillStyle = sign === -1 ? '#68737F' : '#474F58';
      ctx.beginPath();
      ctx.moveTo(wx0, archTopY + 2 * z);
      ctx.lineTo(wx1, sy - 2 * z);
      ctx.lineTo(wx1, sy + 6 * z);
      ctx.lineTo(wx0, sy + 3 * z);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#282D33';
      ctx.stroke();
    }

    // 5. Pitch-black arched tunnel mouth opening
    ctx.fillStyle = '#0E1116';
    ctx.beginPath();
    ctx.arc(sx, sy - 5 * z, archHalfW * 0.88, Math.PI, 0);
    ctx.lineTo(sx + archHalfW * 0.88, sy + 2 * z);
    ctx.lineTo(sx - archHalfW * 0.88, sy + 2 * z);
    ctx.closePath();
    ctx.fill();

    // 6. Radial voussoir arch stones framing opening
    ctx.strokeStyle = '#8E9AA8';
    ctx.lineWidth = Math.max(1.8, 2.5 * z);
    ctx.beginPath();
    ctx.arc(sx, sy - 5 * z, archHalfW * 0.94, Math.PI, 0);
    ctx.stroke();

    // Prominent Keystone at top apex
    ctx.fillStyle = '#C49A57';
    ctx.beginPath();
    const ksY = sy - 5 * z - archHalfW * 0.94;
    ctx.moveTo(sx - 3 * z, ksY + 2 * z);
    ctx.lineTo(sx - 4.5 * z, ksY - 4 * z);
    ctx.lineTo(sx + 4.5 * z, ksY - 4 * z);
    ctx.lineTo(sx + 3 * z, ksY + 2 * z);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#222831';
    ctx.lineWidth = Math.max(0.8, 1.0 * z);
    ctx.stroke();
  }
}

function computeWaterWheelScreenCoords(
  b: BuildingInstance,
  state: GameState,
  camera: CameraState,
  viewW: number,
  viewH: number
): WaterWheelRenderCoords {
  const { house, wheel } = getWaterWheelTiles(b.x, b.y, b.rotation);
  const houseTile = getTile(state, house.x, house.y);
  const wheelTile = getTile(state, wheel.x, wheel.y);
  const hPos = gridToScreen(house.x, house.y, houseTile?.elevation ?? 1, camera, state, viewW, viewH);
  const wPos = gridToScreen(wheel.x, wheel.y, wheelTile?.elevation ?? 0, camera, state, viewW, viewH);
  return {
    hx: hPos.sx,
    hy: hPos.sy,
    wx: wPos.sx,
    wy: wPos.sy,
    inWater: wheelTile?.biome === 'water',
  };
}

function drawBuildingVisual(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  z: number,
  b: BuildingInstance,
  isSelected: boolean,
  timeSec: number,
  camRot: Direction,
  showBottlenecks: boolean,
  state: GameState,
  warningHitboxes?: WarningBadgeHitbox[],
  highlightedWarningId?: string | null,
  waterWheelPos?: WaterWheelRenderCoords
): void {
  const def = BUILDINGS[b.defId];
  if (!def) return;

  if (def.isBelt) {
    drawConveyorTile(ctx, sx, sy, z, b, camRot, timeSec, showBottlenecks, state);
    if (isSelected) {
      ctx.strokeStyle = '#E5B756';
      ctx.lineWidth = 2;
      ctx.strokeRect(sx - 18 * z, sy - 14 * z, 36 * z, 26 * z);
    }
    return;
  }

  if (def.isRoad || def.isRail) {
    if (b.defId !== 'train_station') {
      drawRoadOrRail(ctx, sx, sy, z, b, camRot, state);
      return;
    }
  }

  const topLabelY = drawDetailedBuilding(ctx, sx, sy, z, b, isSelected, timeSec, camRot, waterWheelPos);

  // Operational warning badge (steady industrial indicator)
  if (hasCanvasWarningBadge(b.status)) {
    const bx = b.defId === 'water_wheel' && waterWheelPos ? waterWheelPos.hx : sx;
    const by = topLabelY;
    const isHighlighted = highlightedWarningId === b.id;
    const radius = (isHighlighted ? 8.5 : 7) * z;

    if (isHighlighted) {
      ctx.fillStyle = 'rgba(229, 233, 236, 0.22)';
      ctx.beginPath();
      ctx.arc(bx, by, radius + 3 * z, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = b.status === 'no_power' || b.status === 'no_water' ? '#C46F65' : '#C49A57';
    ctx.beginPath();
    ctx.arc(bx, by, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = isHighlighted ? '#E5E9EC' : '#101419';
    ctx.lineWidth = isHighlighted ? 1.8 : 1.2;
    ctx.stroke();
    ctx.fillStyle = '#101419';
    ctx.font = `600 ${Math.max(9, Math.round(10 * z))}px "IBM Plex Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const sym =
      b.status === 'no_power'
        ? '⚡'
        : b.status === 'no_water'
        ? '💧'
        : b.status === 'output_full'
        ? '■'
        : '!';
    ctx.fillText(sym, bx, by + 0.5);

    if (warningHitboxes) {
      warningHitboxes.push({
        buildingId: b.id,
        x: bx,
        y: by,
        r: Math.max(12, radius + 4),
      });
    }
  }
}

export interface WarningBadgeHitbox {
  buildingId: string;
  x: number;
  y: number;
  r: number;
}

export interface DragPreviewStep {
  gx: number;
  gy: number;
  dir: Direction;
  valid: boolean;
}

export interface RenderInputState {
  hoveredTile: { gx: number; gy: number } | null;
  activeBuildDefId: string | null;
  buildRotation: Direction;
  selectedBuildingId: string | null;
  overlayMode: OverlayMode;
  showGridLines: boolean;
  showBottlenecks: boolean;
  warningHitboxes?: WarningBadgeHitbox[];
  highlightedWarningBuildingId?: string | null;
  dragPreview?: {
    steps: DragPreviewStep[];
    isDemolish: boolean;
  } | null;
}

export function renderWorld(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  camera: CameraState,
  input: RenderInputState,
  viewW: number,
  viewH: number,
  timeSec: number
): void {
  ctx.clearRect(0, 0, viewW, viewH);
  ctx.fillStyle = '#101419';
  ctx.fillRect(0, 0, viewW, viewH);
  if (input.warningHitboxes) {
    input.warningHitboxes.length = 0;
  }

  const z = camera.zoom;
  const { width, height } = state;
  const rot = camera.rotation;
  const halfViewW = viewW * 0.5;
  const halfViewH = viewH * 0.5;
  const { rx: camRx, ry: camRy } = rotateGrid(camera.x, camera.y, width, height, rot);
  const camIsoX = (camRx - camRy) * (TILE_W / 2);
  const camIsoY = (camRx + camRy) * (TILE_H / 2) - 3 * ELEV_STEP;

  // Build visible tile list directly in rotated painter's order (v = rx + ry ascending) without sorting
  const visibleEntries: { tile: Tile; rx: number; ry: number; sx: number; sy: number }[] = [];
  const margin = 90 * z;
  const halfTileW = TILE_W * 0.5;
  const halfTileH = TILE_H * 0.5;

  const rotMaxRx = rot === 1 || rot === 3 ? height - 1 : width - 1;
  const rotMaxRy = rot === 1 || rot === 3 ? width - 1 : height - 1;
  const minU = ((-halfViewW - margin) / z + camIsoX) / halfTileW;
  const maxU = ((halfViewW + margin) / z + camIsoX) / halfTileW;
  const minV = Math.max(
    0,
    Math.floor(((-halfViewH - margin) / z + camIsoY) / halfTileH)
  );
  const maxV = Math.min(
    rotMaxRx + rotMaxRy,
    Math.ceil(((halfViewH + margin) / z + camIsoY + 9 * ELEV_STEP) / halfTileH)
  );

  for (let v = minV; v <= maxV; v++) {
    const rxStart = Math.max(0, v - rotMaxRy, Math.ceil((v + minU) * 0.5));
    const rxEnd = Math.min(rotMaxRx, v, Math.floor((v + maxU) * 0.5));
    const baseIsoY = v * halfTileH;
    for (let rx = rxStart; rx <= rxEnd; rx++) {
      const ry = v - rx;
      let gx: number;
      let gy: number;
      if (rot === 0) {
        gx = rx;
        gy = ry;
      } else if (rot === 1) {
        gx = ry;
        gy = height - 1 - rx;
      } else if (rot === 2) {
        gx = width - 1 - rx;
        gy = height - 1 - ry;
      } else {
        gx = width - 1 - ry;
        gy = rx;
      }
      const tile = state.tiles[gy * width + gx];
      if (!tile) continue;
      const sx = halfViewW + ((rx - ry) * halfTileW - camIsoX) * z;
      const sy = halfViewH + (baseIsoY - tile.elevation * ELEV_STEP - camIsoY) * z;
      if (sy < -margin || sy > viewH + margin || sx < -margin || sx > viewW + margin) {
        continue;
      }
      visibleEntries.push({ tile, rx, ry, sx, sy });
    }
  }

  // Pass 1: Cached Offscreen Terrain Chunks + Subtle Water Shimmer
  const cacheZoom = z <= 1.0 ? 1.0 : z <= 1.5 ? 1.5 : 2.0;

  const chunksX = Math.ceil(width / TERRAIN_CHUNK_TILES);
  const chunksY = Math.ceil(height / TERRAIN_CHUNK_TILES);
  const visibleChunks: TerrainChunkEntry[] = [];

  for (let cry = 0; cry < chunksY; cry++) {
    for (let crx = 0; crx < chunksX; crx++) {
      const rx0 = crx * TERRAIN_CHUNK_TILES;
      const rx1 = Math.min(width - 1, rx0 + TERRAIN_CHUNK_TILES - 1);
      const ry0 = cry * TERRAIN_CHUNK_TILES;
      const ry1 = Math.min(height - 1, ry0 + TERRAIN_CHUNK_TILES - 1);

      const estMinSx = halfViewW + ((rx0 - ry1) * halfTileW - TILE_W - camIsoX) * z;
      const estMaxSx = halfViewW + ((rx1 - ry0) * halfTileW + TILE_W - camIsoX) * z;
      const estMinSy = halfViewH + ((rx0 + ry0) * halfTileH - 9 * ELEV_STEP - TILE_H - camIsoY) * z;
      const estMaxSy = halfViewH + ((rx1 + ry1) * halfTileH + TILE_H + 24 - camIsoY) * z;

      if (estMaxSx < 0 || estMinSx > viewW || estMaxSy < 0 || estMinSy > viewH) {
        continue;
      }

      const chunk = getOrBuildTerrainChunk(state, rot, input.showGridLines, cacheZoom, crx, cry);
      if (chunk) visibleChunks.push(chunk);
    }
  }

  if (visibleChunks.length > 0) {
    visibleChunks.sort((a, b) => a.crx + a.cry - (b.crx + b.cry));
    for (const chunk of visibleChunks) {
      const destX = halfViewW + (chunk.originWx - camIsoX) * z;
      const destY = halfViewH + (chunk.originWy - camIsoY) * z;
      const destW = (chunk.canvas.width / cacheZoom) * z;
      const destH = (chunk.canvas.height / cacheZoom) * z;
      ctx.drawImage(chunk.canvas, destX, destY, destW, destH);
    }

    // Batched animated shimmer only on visible water tiles (4 fill calls max instead of 1 per tile)
    const hw = halfTileW * z;
    const hh = halfTileH * z;
    const lightSoft: { sx: number; sy: number }[] = [];
    const lightStrong: { sx: number; sy: number }[] = [];
    const darkSoft: { sx: number; sy: number }[] = [];
    const darkStrong: { sx: number; sy: number }[] = [];

    for (const entry of visibleEntries) {
      if (entry.tile.biome !== 'water') continue;
      const wave = Math.sin(timeSec * 2 + entry.tile.x * 0.6 + entry.tile.y * 0.4);
      if (wave > 0.55) lightStrong.push(entry);
      else if (wave > 0.16) lightSoft.push(entry);
      else if (wave < -0.55) darkStrong.push(entry);
      else if (wave < -0.16) darkSoft.push(entry);
    }

    const fillShimmerBand = (items: { sx: number; sy: number }[], fillStyle: string) => {
      if (items.length === 0) return;
      ctx.beginPath();
      for (const item of items) {
        ctx.moveTo(item.sx, item.sy - hh);
        ctx.lineTo(item.sx + hw, item.sy);
        ctx.lineTo(item.sx, item.sy + hh);
        ctx.lineTo(item.sx - hw, item.sy);
      }
      ctx.fillStyle = fillStyle;
      ctx.fill();
    };

    fillShimmerBand(lightSoft, 'rgba(130, 195, 240, 0.03)');
    fillShimmerBand(lightStrong, 'rgba(130, 195, 240, 0.068)');
    fillShimmerBand(darkSoft, 'rgba(12, 32, 50, 0.03)');
    fillShimmerBand(darkStrong, 'rgba(12, 32, 50, 0.068)');
  } else {
    for (const entry of visibleEntries) {
      drawTileDiamond(ctx, entry.sx, entry.sy, z, entry.tile, timeSec, input.showGridLines);
    }
  }

  // Pass 1.5: Environmental Pollution Heatmap Overlay
  if (input.overlayMode === 'pollution' && state.pollutionGrid) {
    for (const entry of visibleEntries) {
      const pol = state.pollutionGrid[entry.tile.y * width + entry.tile.x] || 0;
      if (pol > 0.04) {
        const alpha = Math.min(0.72, pol * 0.75);
        const hw = (TILE_W / 2) * z;
        const hh = (TILE_H / 2) * z;
        ctx.beginPath();
        ctx.moveTo(entry.sx, entry.sy - hh);
        ctx.lineTo(entry.sx + hw, entry.sy);
        ctx.lineTo(entry.sx, entry.sy + hh);
        ctx.lineTo(entry.sx - hw, entry.sy);
        ctx.closePath();
        ctx.fillStyle = `rgba(196, 111, 101, ${alpha})`;
        ctx.fill();
      }
    }
  }

  // Pass 1.6: Unpurchased Expansion Land Plot Shade Veil (batched)
  if (state.expansion) {
    const hw = halfTileW * z;
    const hh = halfTileH * z;
    const lockedTiles: { sx: number; sy: number }[] = [];
    for (const entry of visibleEntries) {
      const pId = entry.tile.plotId;
      if (pId && state.expansion.plots[pId] && !state.expansion.plots[pId].purchased) {
        lockedTiles.push(entry);
      }
    }
    if (lockedTiles.length > 0) {
      ctx.beginPath();
      for (const lt of lockedTiles) {
        ctx.moveTo(lt.sx, lt.sy - hh);
        ctx.lineTo(lt.sx + hw, lt.sy);
        ctx.lineTo(lt.sx, lt.sy + hh);
        ctx.lineTo(lt.sx - hw, lt.sy);
      }
      ctx.fillStyle = 'rgba(14, 18, 24, 0.56)';
      ctx.fill();
    }
  }

  // Pass 2: Subterranean hatches/pipes, then Topo-sorted Deposits, Buildings, Bridges & Couriers
  const showSubterraneanXray =
    input.overlayMode === 'logistics' ||
    input.activeBuildDefId === 'underground_belt' ||
    input.activeBuildDefId === 'underground_ramp';

  for (const entry of visibleEntries) {
    const { tile, sx, sy } = entry;
    if (input.overlayMode === 'water' && tile.waterPipeId) {
      ctx.strokeStyle = '#4B7D9E';
      ctx.lineWidth = Math.max(2.2, 4 * z);
      ctx.beginPath();
      ctx.arc(sx, sy - 2 * z, 4 * z, 0, Math.PI * 2);
      ctx.fillStyle = '#6999BF';
      ctx.fill();
      ctx.stroke();
      for (const [dx, dy] of [
        [1, 0],
        [0, 1],
      ]) {
        const nb = getTile(state, tile.x + dx, tile.y + dy);
        if (nb && nb.waterPipeId) {
          const npos = gridToScreen(nb.x, nb.y, nb.elevation, camera, state, viewW, viewH);
          ctx.beginPath();
          ctx.moveTo(sx, sy - 2 * z);
          ctx.lineTo(npos.sx, npos.sy - 2 * z);
          ctx.strokeStyle = '#5CA4D6';
          ctx.lineWidth = Math.max(2, 3.2 * z);
          ctx.stroke();
        }
      }
    }

    if (!showSubterraneanXray && tile.undergroundBeltId && !tile.buildingId) {
      const ug = state.buildings[tile.undergroundBeltId];
      if (ug && input.selectedBuildingId !== ug.id) {
        ctx.fillStyle = 'rgba(22, 32, 43, 0.72)';
        ctx.strokeStyle = '#587894';
        ctx.lineWidth = Math.max(1.0, 1.3 * z);
        ctx.beginPath();
        ctx.moveTo(sx, sy - 4 * z);
        ctx.lineTo(sx + 8 * z, sy);
        ctx.lineTo(sx, sy + 4 * z);
        ctx.lineTo(sx - 8 * z, sy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
  }

  type SceneItem =
    | {
        kind: 'deposit';
        rx0: number;
        rx1: number;
        ry0: number;
        ry1: number;
        centerDepth: number;
        layerPriority: number;
        tile: Tile;
        sx: number;
        sy: number;
      }
    | {
        kind: 'building';
        rx0: number;
        rx1: number;
        ry0: number;
        ry1: number;
        centerDepth: number;
        layerPriority: number;
        b: BuildingInstance;
        sx: number;
        sy: number;
        wwPos?: WaterWheelRenderCoords;
      }
    | {
        kind: 'bridge';
        rx0: number;
        rx1: number;
        ry0: number;
        ry1: number;
        centerDepth: number;
        layerPriority: number;
        b: BuildingInstance;
        sx: number;
        sy: number;
      }
    | {
        kind: 'courier';
        rx0: number;
        rx1: number;
        ry0: number;
        ry1: number;
        centerDepth: number;
        layerPriority: number;
        c: CourierEntity;
        sx: number;
        sy: number;
      };

  const sceneItems: SceneItem[] = [];
  const addedBuildings = new Set<string>();
  const addedBridges = new Set<string>();

  for (const entry of visibleEntries) {
    const { tile, rx, ry, sx, sy } = entry;

    if (!tile.buildingId && tile.deposit) {
      sceneItems.push({
        kind: 'deposit',
        rx0: rx - 0.5,
        rx1: rx + 0.5,
        ry0: ry - 0.5,
        ry1: ry + 0.5,
        centerDepth: rx + ry,
        layerPriority: 0,
        tile,
        sx,
        sy,
      });
    }

    if (tile.buildingId && !addedBuildings.has(tile.buildingId)) {
      const b = state.buildings[tile.buildingId];
      if (b) {
        addedBuildings.add(b.id);
        const def = BUILDINGS[b.defId];
        const { w, h } = def ? getRotatedFootprint(def, b.rotation) : { w: 1, h: 1 };
        const c0 = rotateGrid(b.x, b.y, width, height, camera.rotation);
        const c1 = rotateGrid(b.x + w - 1, b.y + h - 1, width, height, camera.rotation);
        const rxMin = Math.min(c0.rx, c1.rx);
        const rxMax = Math.max(c0.rx, c1.rx);
        const ryMin = Math.min(c0.ry, c1.ry);
        const ryMax = Math.max(c0.ry, c1.ry);
        const anchorCenterX = b.x + (w - 1) * 0.5;
        const anchorCenterY = b.y + (h - 1) * 0.5;
        const centerElev = getTile(state, b.x, b.y)?.elevation ?? tile.elevation;
        const pos = gridToScreen(anchorCenterX, anchorCenterY, centerElev, camera, state, viewW, viewH);
        const wwPos =
          b.defId === 'water_wheel'
            ? computeWaterWheelScreenCoords(b, state, camera, viewW, viewH)
            : undefined;
        sceneItems.push({
          kind: 'building',
          rx0: rxMin - 0.5,
          rx1: rxMax + 0.5,
          ry0: ryMin - 0.5,
          ry1: ryMax + 0.5,
          centerDepth: (rxMin + rxMax + ryMin + ryMax) * 0.5,
          layerPriority: 1,
          b,
          sx: pos.sx,
          sy: pos.sy,
          wwPos,
        });
      }
    }

    if (tile.bridgeBeltId && !addedBridges.has(tile.bridgeBeltId)) {
      const bb = state.buildings[tile.bridgeBeltId];
      if (bb) {
        addedBridges.add(bb.id);
        sceneItems.push({
          kind: 'bridge',
          rx0: rx - 0.5,
          rx1: rx + 0.5,
          ry0: ry - 0.5,
          ry1: ry + 0.5,
          centerDepth: rx + ry,
          layerPriority: 2,
          b: bb,
          sx,
          sy,
        });
      }
    }
  }

  for (const c of state.couriers || []) {
    const elev = getInterpolatedElevation(state, c.x, c.y);
    const pos = gridToScreen(c.x, c.y, elev, camera, state, viewW, viewH);
    if (pos.sx < -margin || pos.sx > viewW + margin || pos.sy < -margin || pos.sy > viewH + margin) {
      continue;
    }
    const { rx, ry } = rotateGrid(c.x, c.y, width, height, camera.rotation);
    sceneItems.push({
      kind: 'courier',
      rx0: rx - 0.12,
      rx1: rx + 0.12,
      ry0: ry - 0.12,
      ry1: ry + 0.12,
      centerDepth: rx + ry,
      layerPriority: 1.5,
      c,
      sx: pos.sx,
      sy: pos.sy,
    });
  }

  sceneItems.sort((a, b) => a.centerDepth - b.centerDepth || a.layerPriority - b.layerPriority);

  const itemCount = sceneItems.length;
  const DEPTH_EPS = 1e-4;
  const topoState = new Uint8Array(itemCount);
  const drawOrder: number[] = [];

  const isStrictlyBehind = (a: SceneItem, b: SceneItem): boolean => {
    const xOverlap = Math.min(a.rx1, b.rx1) - Math.max(a.rx0, b.rx0) > DEPTH_EPS;
    const yOverlap = Math.min(a.ry1, b.ry1) - Math.max(a.ry0, b.ry0) > DEPTH_EPS;
    if (a.rx1 <= b.rx0 + DEPTH_EPS && yOverlap) return true;
    if (a.ry1 <= b.ry0 + DEPTH_EPS && xOverlap) return true;
    if (xOverlap && yOverlap && a.layerPriority < b.layerPriority) return true;
    return false;
  };

  let scanMinIdx = 0;
  const visitItem = (idx: number) => {
    if (topoState[idx] !== 0) return;
    topoState[idx] = 1;
    const target = sceneItems[idx];
    const maxCandDepth = target.centerDepth + 8.0;
    for (let j = scanMinIdx; j < itemCount; j++) {
      const cand = sceneItems[j];
      if (cand.centerDepth > maxCandDepth) break;
      if (j === idx || topoState[j] !== 0) continue;
      if (cand.rx0 > target.rx1 + DEPTH_EPS || cand.ry0 > target.ry1 + DEPTH_EPS) continue;
      if (isStrictlyBehind(cand, target)) {
        visitItem(j);
      }
    }
    topoState[idx] = 2;
    drawOrder.push(idx);
  };

  for (let i = 0; i < itemCount; i++) {
    scanMinIdx = i;
    if (topoState[i] === 0) visitItem(i);
  }

  for (const idx of drawOrder) {
    const item = sceneItems[idx];
    if (item.kind === 'deposit') {
      drawDepositVisual(ctx, item.sx, item.sy, z, item.tile, timeSec);
    } else if (item.kind === 'building') {
      drawBuildingVisual(
        ctx,
        item.sx,
        item.sy,
        z,
        item.b,
        input.selectedBuildingId === item.b.id,
        timeSec,
        camera.rotation,
        input.showBottlenecks,
        state,
        input.warningHitboxes,
        input.highlightedWarningBuildingId,
        item.wwPos
      );
    } else if (item.kind === 'bridge') {
      drawConveyorTile(ctx, item.sx, item.sy, z, item.b, camera.rotation, timeSec, input.showBottlenecks, state);
    } else {
      drawCourierCitizen(ctx, item.c, item.sx, item.sy, z, camera, state, viewW, viewH);
    }
  }

  if (input.overlayMode === 'power') {
    for (const entry of visibleEntries) {
      const { tile, sx, sy } = entry;
      if (!tile.powerLineId) continue;
      ctx.strokeStyle = '#D4AF37';
      ctx.lineWidth = Math.max(2, 3 * z);
      ctx.beginPath();
      ctx.arc(sx, sy - 2 * z, 3.5 * z, 0, Math.PI * 2);
      ctx.fillStyle = '#E5B756';
      ctx.fill();
      ctx.stroke();
      for (const [dx, dy] of [
        [1, 0],
        [0, 1],
      ]) {
        const nb = getTile(state, tile.x + dx, tile.y + dy);
        if (nb && nb.powerLineId) {
          const npos = gridToScreen(nb.x, nb.y, nb.elevation, camera, state, viewW, viewH);
          ctx.strokeStyle = '#E5B756';
          ctx.lineWidth = Math.max(1.8, 2.6 * z);
          ctx.beginPath();
          ctx.moveTo(sx, sy - 2 * z);
          ctx.lineTo(npos.sx, npos.sy - 2 * z);
          ctx.stroke();
        }
      }
    }
  }

  // Pass 2.5: Subterranean Underground Belt X-Ray Cutaway
  const showAllSubterranean =
    input.overlayMode === 'logistics' ||
    input.activeBuildDefId === 'underground_belt' ||
    input.activeBuildDefId === 'underground_ramp';
  for (const entry of visibleEntries) {
    const { tile, sx, sy } = entry;
    if (!tile.undergroundBeltId) continue;
    const ug = state.buildings[tile.undergroundBeltId];
    if (!ug) continue;
    const isHoveredUg =
      input.hoveredTile?.gx === tile.x && input.hoveredTile?.gy === tile.y;
    const isSelectedUg = input.selectedBuildingId === ug.id;
    if (!showAllSubterranean && !isSelectedUg && !isHoveredUg) continue;

    ctx.save();
    ctx.globalAlpha = tile.buildingId ? 0.68 : 0.92;
    drawConveyorTile(ctx, sx, sy, z, ug, camera.rotation, timeSec, input.showBottlenecks, state, true);
    if (isSelectedUg) {
      ctx.strokeStyle = '#7DA4C4';
      ctx.lineWidth = 2;
      ctx.strokeRect(sx - 18 * z, sy - 10 * z, 36 * z, 22 * z);
    }
    ctx.restore();
  }

  // Pass 3: Freight Trains (Locomotive + Coupled Wagons)
  for (const train of Object.values(state.trains)) {
    let dirGx = 0;
    let dirGy = 0;
    if (train.path && train.path.length > 1) {
      const idx = Math.min(train.pathIndex, train.path.length - 2);
      const cur = train.path[idx];
      const nxt = train.path[idx + 1];
      dirGx = nxt.x - cur.x;
      dirGy = nxt.y - cur.y;
    }
    if (dirGx === 0 && dirGy === 0) {
      dirGx = 1;
      dirGy = 0;
    }

    const sampleTrainPath = (offsetTiles: number): { gx: number; gy: number; dirX: number; dirY: number } => {
      const totalProg = train.pathIndex + train.tileProgress - offsetTiles;
      if (!train.path || train.path.length < 2) {
        return {
          gx: train.x - dirGx * offsetTiles,
          gy: train.y - dirGy * offsetTiles,
          dirX: dirGx,
          dirY: dirGy,
        };
      }
      if (totalProg <= 0) {
        const p0 = train.path[0];
        const p1 = train.path[1];
        const dx = p1.x - p0.x;
        const dy = p1.y - p0.y;
        return {
          gx: p0.x + dx * totalProg,
          gy: p0.y + dy * totalProg,
          dirX: dx,
          dirY: dy,
        };
      }
      const seg = Math.min(train.path.length - 2, Math.floor(totalProg));
      const frac = totalProg - seg;
      const pA = train.path[seg];
      const pB = train.path[seg + 1];
      return {
        gx: pA.x + (pB.x - pA.x) * frac,
        gy: pA.y + (pB.y - pA.y) * frac,
        dirX: pB.x - pA.x,
        dirY: pB.y - pA.y,
      };
    };

    const getScreenHeading = (s: { gx: number; gy: number; dirX: number; dirY: number }, elev: number) => {
      const p0 = gridToScreen(s.gx, s.gy, elev, camera, state, viewW, viewH);
      const p1 = gridToScreen(s.gx + s.dirX * 0.5, s.gy + s.dirY * 0.5, elev, camera, state, viewW, viewH);
      const hx = p1.sx - p0.sx;
      const hy = p1.sy - p0.sy;
      const len = Math.hypot(hx, hy) || 1;
      const ux = hx / len;
      const uy = hy / len;
      return { p0, ux, uy, px: -uy, py: ux };
    };

    // Draw coupled cargo wagons (rear to front)
    const wagonCount = train.wagons || 1;
    for (let wIdx = wagonCount; wIdx >= 1; wIdx--) {
      const sample = sampleTrainPath(wIdx * 0.76);
      const elev = getInterpolatedElevation(state, sample.gx, sample.gy);
      const { p0, ux, uy, px, py } = getScreenHeading(sample, elev);
      const csx = p0.sx;
      const csy = p0.sy - 2 * z; // on rails

      const wagonLen = 14 * z;
      const wagonHalfW = 5 * z;
      const wagonH = 8.5 * z;

      // Wagon chassis (cast iron)
      ctx.fillStyle = '#22272E';
      ctx.beginPath();
      ctx.moveTo(csx - ux * wagonLen - px * wagonHalfW, csy - uy * wagonLen - py * wagonHalfW);
      ctx.lineTo(csx + ux * wagonLen - px * wagonHalfW, csy + uy * wagonLen - py * wagonHalfW);
      ctx.lineTo(csx + ux * wagonLen + px * wagonHalfW, csy + uy * wagonLen + py * wagonHalfW);
      ctx.lineTo(csx - ux * wagonLen + px * wagonHalfW, csy - uy * wagonLen + py * wagonHalfW);
      ctx.closePath();
      ctx.fill();

      // Steel wheel pairs
      ctx.fillStyle = '#57626F';
      for (const wu of [-wagonLen * 0.65, wagonLen * 0.65]) {
        for (const wv of [-wagonHalfW * 0.9, wagonHalfW * 0.9]) {
          ctx.beginPath();
          ctx.arc(csx + ux * wu + px * wv, csy + uy * wu + py * wv, 1.4 * z, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Wagon Body (alternate between Gondola, Tanker, Boxcar)
      const wagonType = wIdx % 3;
      if (wagonType === 0) {
        // Tanker: silver-blue cylindrical tank with hazard band
        const tankR = 4.2 * z;
        ctx.fillStyle = '#566675';
        ctx.beginPath();
        ctx.moveTo(csx - ux * (wagonLen - 2 * z) - px * tankR, csy - uy * (wagonLen - 2 * z) - py * tankR - wagonH * 0.5);
        ctx.lineTo(csx + ux * (wagonLen - 2 * z) - px * tankR, csy + uy * (wagonLen - 2 * z) - py * tankR - wagonH * 0.5);
        ctx.lineTo(csx + ux * (wagonLen - 2 * z) + px * tankR, csy + uy * (wagonLen - 2 * z) + py * tankR - wagonH * 0.5);
        ctx.lineTo(csx - ux * (wagonLen - 2 * z) + px * tankR, csy - uy * (wagonLen - 2 * z) + py * tankR - wagonH * 0.5);
        ctx.closePath();
        ctx.fill();
        // Danger/hazard amber band across center
        ctx.strokeStyle = '#D9822B';
        ctx.lineWidth = Math.max(1.4, 2.2 * z);
        ctx.beginPath();
        ctx.moveTo(csx - px * tankR, csy - py * tankR - wagonH * 0.5);
        ctx.lineTo(csx + px * tankR, csy + py * tankR - wagonH * 0.5);
        ctx.stroke();
      } else if (wagonType === 1) {
        // Gondola hopper loaded with ore
        ctx.fillStyle = '#7A5B3D';
        ctx.beginPath();
        ctx.moveTo(csx - ux * (wagonLen - 1.5 * z) - px * (wagonHalfW - 0.5 * z), csy - uy * (wagonLen - 1.5 * z) - py * (wagonHalfW - 0.5 * z) - wagonH);
        ctx.lineTo(csx + ux * (wagonLen - 1.5 * z) - px * (wagonHalfW - 0.5 * z), csy + uy * (wagonLen - 1.5 * z) - py * (wagonHalfW - 0.5 * z) - wagonH);
        ctx.lineTo(csx + ux * (wagonLen - 1.5 * z) + px * (wagonHalfW - 0.5 * z), csy + uy * (wagonLen - 1.5 * z) + py * (wagonHalfW - 0.5 * z) - wagonH);
        ctx.lineTo(csx - ux * (wagonLen - 1.5 * z) + px * (wagonHalfW - 0.5 * z), csy - uy * (wagonLen - 1.5 * z) + py * (wagonHalfW - 0.5 * z) - wagonH);
        ctx.closePath();
        ctx.fill();
        // Ore mound inside
        ctx.fillStyle = '#3E342B';
        ctx.beginPath();
        ctx.ellipse(csx, csy - wagonH - 1.5 * z, wagonLen * 0.7, wagonHalfW * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Boxcar: timber / steel cargo enclosure
        ctx.fillStyle = '#8C4C38';
        ctx.beginPath();
        ctx.moveTo(csx - ux * (wagonLen - 1.5 * z) - px * wagonHalfW, csy - uy * (wagonLen - 1.5 * z) - py * wagonHalfW - wagonH);
        ctx.lineTo(csx + ux * (wagonLen - 1.5 * z) - px * wagonHalfW, csy + uy * (wagonLen - 1.5 * z) - py * wagonHalfW - wagonH);
        ctx.lineTo(csx + ux * (wagonLen - 1.5 * z) + px * wagonHalfW, csy + uy * (wagonLen - 1.5 * z) + py * wagonHalfW - wagonH);
        ctx.lineTo(csx - ux * (wagonLen - 1.5 * z) + px * wagonHalfW, csy - uy * (wagonLen - 1.5 * z) + py * wagonHalfW - wagonH);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#5E3123';
        ctx.lineWidth = Math.max(0.8, 1.0 * z);
        ctx.stroke();
      }

      // Draw coupling link to forward unit
      const nextSample = sampleTrainPath((wIdx - 1) * 0.76);
      const nextElev = getInterpolatedElevation(state, nextSample.gx, nextSample.gy);
      const nextPos = gridToScreen(nextSample.gx, nextSample.gy, nextElev, camera, state, viewW, viewH);
      ctx.strokeStyle = '#1D2127';
      ctx.lineWidth = Math.max(1.3, 1.8 * z);
      ctx.beginPath();
      ctx.moveTo(csx + ux * wagonLen, csy + uy * wagonLen);
      ctx.lineTo(nextPos.sx - ux * 10 * z, nextPos.sy - uy * 10 * z - 2 * z);
      ctx.stroke();
    }

    // Draw Locomotive Engine
    const locSample = sampleTrainPath(0);
    const locElev = getInterpolatedElevation(state, locSample.gx, locSample.gy);
    const { p0: locPos, ux, uy, px, py } = getScreenHeading(locSample, locElev);
    const lsx = locPos.sx;
    const lsy = locPos.sy - 2 * z;

    const locLen = 16 * z;
    const locHalfW = 5.5 * z;
    const locH = 12 * z;

    // 1. Heavy cast-iron undercarriage chassis
    ctx.fillStyle = '#1D2127';
    ctx.beginPath();
    ctx.moveTo(lsx - ux * locLen - px * locHalfW, lsy - uy * locLen - py * locHalfW);
    ctx.lineTo(lsx + ux * locLen - px * locHalfW, lsy + uy * locLen - py * locHalfW);
    ctx.lineTo(lsx + ux * locLen + px * locHalfW, lsy + uy * locLen + py * locHalfW);
    ctx.lineTo(lsx - ux * locLen + px * locHalfW, lsy - uy * locLen + py * locHalfW);
    ctx.closePath();
    ctx.fill();

    // 2. Cowcatcher / pilot wedge on the front
    const cowTip = { x: lsx + ux * (locLen + 5 * z), y: lsy + uy * (locLen + 5 * z) };
    const cowL = { x: lsx + ux * locLen - px * locHalfW, y: lsy + uy * locLen - py * locHalfW };
    const cowR = { x: lsx + ux * locLen + px * locHalfW, y: lsy + uy * locLen + py * locHalfW };
    ctx.fillStyle = '#2D343E';
    ctx.beginPath();
    ctx.moveTo(cowTip.x, cowTip.y);
    ctx.lineTo(cowL.x, cowL.y);
    ctx.lineTo(cowR.x, cowR.y);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#C49A57';
    ctx.lineWidth = Math.max(1.0, 1.3 * z);
    ctx.stroke();

    // 3. Cylindrical steam boiler in rich crimson / maroon with brass bands
    const boilerStart = -locLen * 0.15;
    const boilerEnd = locLen * 0.85;
    const boilerR = locHalfW * 0.85;
    ctx.fillStyle = '#8F3F38';
    ctx.beginPath();
    ctx.moveTo(lsx + ux * boilerStart - px * boilerR, lsy + uy * boilerStart - py * boilerR - locH * 0.55);
    ctx.lineTo(lsx + ux * boilerEnd - px * boilerR, lsy + uy * boilerEnd - py * boilerR - locH * 0.55);
    ctx.lineTo(lsx + ux * boilerEnd + px * boilerR, lsy + uy * boilerEnd + py * boilerR - locH * 0.55);
    ctx.lineTo(lsx + ux * boilerStart + px * boilerR, lsy + uy * boilerStart + py * boilerR - locH * 0.55);
    ctx.closePath();
    ctx.fill();

    // Brass boiler bands
    ctx.strokeStyle = '#E5B756';
    ctx.lineWidth = Math.max(1.1, 1.5 * z);
    for (const bf of [0.15, 0.45, 0.75]) {
      const bu = boilerStart + bf * (boilerEnd - boilerStart);
      ctx.beginPath();
      ctx.moveTo(lsx + ux * bu - px * boilerR, lsy + uy * bu - py * boilerR - locH * 0.55);
      ctx.lineTo(lsx + ux * bu + px * boilerR, lsy + uy * bu + py * boilerR - locH * 0.55);
      ctx.stroke();
    }

    // 4. Rear Engineer Cab
    const cabStart = -locLen * 0.95;
    const cabEnd = -locLen * 0.1;
    ctx.fillStyle = '#732E27';
    ctx.beginPath();
    ctx.moveTo(lsx + ux * cabStart - px * locHalfW, lsy + uy * cabStart - py * locHalfW - locH);
    ctx.lineTo(lsx + ux * cabEnd - px * locHalfW, lsy + uy * cabEnd - py * locHalfW - locH);
    ctx.lineTo(lsx + ux * cabEnd + px * locHalfW, lsy + uy * cabEnd + py * locHalfW - locH);
    ctx.lineTo(lsx + ux * cabStart + px * locHalfW, lsy + uy * cabStart + py * locHalfW - locH);
    ctx.closePath();
    ctx.fill();

    // Cab glowing warm windows
    ctx.fillStyle = '#FFE082';
    const winU = (cabStart + cabEnd) * 0.5;
    ctx.fillRect(lsx + ux * winU - 2 * z, lsy + uy * winU - locH + 2 * z, 4 * z, 3 * z);

    // 5. Tall Smokestack & Animated Steam Puffs
    const stackU = boilerStart + 0.65 * (boilerEnd - boilerStart);
    const stackX = lsx + ux * stackU;
    const stackY = lsy + uy * stackU - locH * 0.7;
    ctx.fillStyle = '#1D2127';
    ctx.fillRect(stackX - 2 * z, stackY - 6 * z, 4 * z, 6 * z);
    // Brass rim
    ctx.fillStyle = '#E5B756';
    ctx.fillRect(stackX - 2.5 * z, stackY - 6.5 * z, 5 * z, 1.5 * z);

    // Animated puffing steam drifting backwards
    if (train.state === 'moving') {
      for (let p = 0; p < 3; p++) {
        const ph = ((p + timeSec * 3) / 3) % 1;
        const drift = ph * 18 * z;
        const puffX = stackX - ux * drift + Math.sin(timeSec * 4 + p) * 2 * z;
        const puffY = stackY - 8 * z - ph * 14 * z;
        const puffRad = (3 + ph * 6.5) * z;
        ctx.fillStyle = `rgba(235, 240, 245, ${Math.max(0, 0.65 - ph * 0.6)})`;
        ctx.beginPath();
        ctx.arc(puffX, puffY, puffRad, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 6. Forward Brass Headlamp & Light Beam
    const lampX = lsx + ux * boilerEnd;
    const lampY = lsy + uy * boilerEnd - locH * 0.45;
    ctx.fillStyle = '#C49A57';
    ctx.beginPath();
    ctx.arc(lampX, lampY, 2.5 * z, 0, Math.PI * 2);
    ctx.fill();

    // Warm headlight beam illuminating the tracks ahead
    ctx.fillStyle = 'rgba(255, 235, 170, 0.28)';
    ctx.beginPath();
    ctx.moveTo(lampX, lampY);
    ctx.lineTo(lampX + ux * 28 * z - px * 9 * z, lampY + uy * 28 * z - py * 9 * z);
    ctx.lineTo(lampX + ux * 28 * z + px * 9 * z, lampY + uy * 28 * z + py * 9 * z);
    ctx.closePath();
    ctx.fill();
  }

  // Pass 4: Utility Overlays (Power / Water coverage circles)
  if (input.overlayMode === 'power' || input.overlayMode === 'water') {
    for (const b of Object.values(state.buildings)) {
      const def = BUILDINGS[b.defId];
      if (!def) continue;
      const rad = input.overlayMode === 'power' ? def.powerRadius : def.waterRadius;
      if (!rad) continue;
      const t = getTile(state, b.x, b.y);
      const pos = gridToScreen(b.x, b.y, t ? t.elevation : 3, camera, state, viewW, viewH);
      ctx.strokeStyle =
        input.overlayMode === 'power'
          ? 'rgba(229, 183, 86, 0.55)'
          : 'rgba(92, 164, 214, 0.55)';
      ctx.fillStyle =
        input.overlayMode === 'power'
          ? 'rgba(229, 183, 86, 0.09)'
          : 'rgba(92, 164, 214, 0.09)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(
        pos.sx,
        pos.sy,
        rad * (TILE_W * 0.55) * z,
        rad * (TILE_H * 0.55) * z,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.stroke();
    }
  }

  // Pass 4.5: Train Route Polylines & Numbered Station Badges
  if (
    input.overlayMode === 'logistics' ||
    (input.selectedBuildingId && state.buildings[input.selectedBuildingId]?.defId === 'train_station')
  ) {
    for (const train of Object.values(state.trains)) {
      if (!train.route || train.route.length === 0) continue;
      ctx.save();
      ctx.strokeStyle = '#C49A57';
      ctx.lineWidth = Math.max(1.8, 2.4 * z);
      ctx.setLineDash([6 * z, 4 * z]);
      ctx.lineDashOffset = -((timeSec * 22) % (10 * z));
      ctx.beginPath();

      const screenStops: { sx: number; sy: number; action: string; idx: number }[] = [];
      for (let sIdx = 0; sIdx < train.route.length; sIdx++) {
        const stop = train.route[sIdx];
        const stn = state.buildings[stop.stationId];
        if (stn) {
          const t = getTile(state, stn.x, stn.y);
          const pos = gridToScreen(stn.x + 0.5, stn.y + 0.5, t ? t.elevation : 3, camera, state, viewW, viewH);
          screenStops.push({ sx: pos.sx, sy: pos.sy, action: stop.action || 'both', idx: sIdx });
          if (sIdx === 0) ctx.moveTo(pos.sx, pos.sy);
          else ctx.lineTo(pos.sx, pos.sy);
        }
      }
      if (screenStops.length > 2) {
        ctx.lineTo(screenStops[0].sx, screenStops[0].sy);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // Draw Numbered Stop Badges
      for (const item of screenStops) {
        const badgeR = Math.max(8, 8.5 * z);
        ctx.fillStyle = '#171D24';
        ctx.beginPath();
        ctx.arc(item.sx, item.sy - 12 * z, badgeR, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#C49A57';
        ctx.lineWidth = Math.max(1.2, 1.6 * z);
        ctx.stroke();

        ctx.fillStyle = '#E5E9EC';
        ctx.font = `bold ${Math.max(8, Math.round(8.5 * z))}px "IBM Plex Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${item.idx + 1}`, item.sx, item.sy - 12 * z);

        const actLetter = item.action === 'load' ? 'L' : item.action === 'unload' ? 'U' : '±';
        ctx.fillStyle = item.action === 'load' ? '#86B88A' : item.action === 'unload' ? '#C49A57' : '#5CA4D6';
        ctx.font = `bold ${Math.max(7, Math.round(7 * z))}px "IBM Plex Mono", monospace`;
        ctx.fillText(actLetter, item.sx, item.sy - 2 * z);
      }
      ctx.restore();
    }
  }

  // Pass 4.8: Expansion Plot Perimeter Borders & Map Labels
  if (state.expansion) {
    const exp = state.expansion;
    const hoveredTile = input.hoveredTile
      ? getTile(state, input.hoveredTile.gx, input.hoveredTile.gy)
      : null;
    const hoveredPlotId = hoveredTile?.plotId || null;

    const formatCompactPrice = (n: number): string => {
      if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`;
      if (n >= 1_000) return `$${Math.round(n / 1_000)}k`;
      return `$${n}`;
    };

    for (const plot of Object.values(exp.plots)) {
      const p0 = gridToScreen(plot.x - 0.5, plot.y - 0.5, 3, camera, state, viewW, viewH);
      const p1 = gridToScreen(plot.x + plot.w - 0.5, plot.y - 0.5, 3, camera, state, viewW, viewH);
      const p2 = gridToScreen(plot.x + plot.w - 0.5, plot.y + plot.h - 0.5, 3, camera, state, viewW, viewH);
      const p3 = gridToScreen(plot.x - 0.5, plot.y + plot.h - 0.5, 3, camera, state, viewW, viewH);

      const minPx = Math.min(p0.sx, p1.sx, p2.sx, p3.sx);
      const maxPx = Math.max(p0.sx, p1.sx, p2.sx, p3.sx);
      const minPy = Math.min(p0.sy, p1.sy, p2.sy, p3.sy);
      const maxPy = Math.max(p0.sy, p1.sy, p2.sy, p3.sy);
      if (maxPx < -80 || minPx > viewW + 80 || maxPy < -80 || minPy > viewH + 80) continue;

      const regionDef = EXPANSION_REGION_MAP[plot.regionId];
      const unlocked = isRegionUnlocked(state, plot.regionId);
      const isHovered = hoveredPlotId === plot.id;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(p0.sx, p0.sy);
      ctx.lineTo(p1.sx, p1.sy);
      ctx.lineTo(p2.sx, p2.sy);
      ctx.lineTo(p3.sx, p3.sy);
      ctx.closePath();

      if (plot.purchased) {
        ctx.strokeStyle = 'rgba(134, 184, 138, 0.22)';
        ctx.lineWidth = 1;
        ctx.setLineDash([6, 6]);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      if (isHovered) {
        ctx.fillStyle = unlocked ? 'rgba(196, 154, 87, 0.14)' : 'rgba(196, 111, 101, 0.12)';
        ctx.fill();
      }
      ctx.strokeStyle = isHovered
        ? unlocked
          ? '#E5B756'
          : '#C46F65'
        : unlocked
        ? regionDef.borderHex
        : '#35414B';
      ctx.lineWidth = isHovered ? 2.2 : 1.4;
      ctx.setLineDash(unlocked ? [8, 5] : [4, 6]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Draw plot industrial placard at center if within viewport
      const centerGx = plot.x + plot.w * 0.5 - 0.5;
      const centerGy = plot.y + plot.h * 0.5 - 0.5;
      const cPos = gridToScreen(centerGx, centerGy, 3, camera, state, viewW, viewH);
      if (cPos.sx > 40 && cPos.sx < viewW - 40 && cPos.sy > 40 && cPos.sy < viewH - 40 && z >= 0.45) {
        const cardW = 164;
        const cardH = 54;
        const rx = Math.round(cPos.sx - cardW * 0.5);
        const ry = Math.round(cPos.sy - cardH * 0.5);

        ctx.fillStyle = 'rgba(16, 20, 25, 0.9)';
        ctx.strokeStyle = isHovered ? (unlocked ? '#C49A57' : '#C46F65') : '#35414B';
        ctx.lineWidth = isHovered ? 1.5 : 1;
        ctx.fillRect(rx, ry, cardW, cardH);
        ctx.strokeRect(rx, ry, cardW, cardH);

        // Top region bar
        ctx.fillStyle = unlocked ? regionDef.borderHex : '#4B5563';
        ctx.fillRect(rx, ry, cardW, 3);

        // Plot title
        ctx.fillStyle = '#E5E9EC';
        ctx.font = '600 10px "IBM Plex Sans", sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(plot.name.toUpperCase(), rx + 8, ry + 8);

        // Price & status
        ctx.font = '600 11px "IBM Plex Mono", monospace';
        ctx.fillStyle = unlocked ? '#C49A57' : '#687580';
        ctx.fillText(formatCompactPrice(plot.price), rx + 8, ry + 24);

        ctx.font = '500 9px "IBM Plex Mono", monospace';
        ctx.textAlign = 'right';
        ctx.fillStyle = unlocked ? '#86B88A' : '#C46F65';
        ctx.fillText(unlocked ? 'ACQUIRE' : 'LOCKED', rx + cardW - 8, ry + 25);

        // Mineral color pips at bottom
        plot.minerals.forEach((mId, idx) => {
          const meta = EXPANSION_MINERALS[mId];
          ctx.fillStyle = meta.accentColor;
          ctx.fillRect(rx + 8 + idx * 14, ry + 41, 10, 5);
        });
      }
      ctx.restore();
    }
  }

  // Pass 5: Hovered Tile / Building Placement Ghost Preview
  if (input.hoveredTile) {
    const { gx, gy } = input.hoveredTile;
    const tile = getTile(state, gx, gy);
    if (tile) {
      if (input.activeBuildDefId) {
        const def = BUILDINGS[input.activeBuildDefId];
        if (def) {
          const check = validatePlacement(state, input.activeBuildDefId, gx, gy, input.buildRotation);
          const { w, h } = getRotatedFootprint(def, input.buildRotation);
          const wwTiles = def.id === 'water_wheel' ? getWaterWheelTiles(gx, gy, input.buildRotation) : null;
          for (let dy = 0; dy < h; dy++) {
            for (let dx = 0; dx < w; dx++) {
              const tx = gx + dx;
              const ty = gy + dy;
              const ft = getTile(state, tx, ty);
              const pos = gridToScreen(
                tx,
                ty,
                ft ? ft.elevation : tile.elevation,
                camera,
                state,
                viewW,
                viewH
              );
              const hw = (TILE_W / 2) * z;
              const hh = (TILE_H / 2) * z;
              ctx.beginPath();
              ctx.moveTo(pos.sx, pos.sy - hh);
              ctx.lineTo(pos.sx + hw, pos.sy);
              ctx.lineTo(pos.sx, pos.sy + hh);
              ctx.lineTo(pos.sx - hw, pos.sy);
              ctx.closePath();
              const isWheelTile = wwTiles !== null && tx === wwTiles.wheel.x && ty === wwTiles.wheel.y;
              if (check.valid) {
                ctx.fillStyle = isWheelTile ? 'rgba(92, 164, 214, 0.42)' : 'rgba(52, 168, 103, 0.38)';
                ctx.strokeStyle = isWheelTile ? '#5CA4D6' : '#34A867';
              } else {
                ctx.fillStyle = 'rgba(201, 74, 74, 0.42)';
                ctx.strokeStyle = '#E05B5B';
              }
              ctx.fill();
              ctx.lineWidth = 2;
              ctx.stroke();
            }
          }

          // Translucent building silhouette preview
          if (!def.isPowerLine && !def.isWaterPipe) {
            const ghostPos = gridToScreen(
              gx + (w - 1) * 0.5,
              gy + (h - 1) * 0.5,
              tile.elevation,
              camera,
              state,
              viewW,
              viewH
            );
            const wheelTileForGhost = wwTiles ? getTile(state, wwTiles.wheel.x, wwTiles.wheel.y) : null;
            const ghostInstance: BuildingInstance = {
              id: '__ghost__',
              defId: def.id,
              x: gx,
              y: gy,
              rotation: input.buildRotation,
              level: 1,
              constructionProgress: 1,
              recipeId: null,
              craftProgress: 0,
              inputInventory: {},
              outputInventory: {},
              storageInventory: {},
              storageLimit: def.storageCapacity,
              status:
                def.id === 'water_wheel' && wheelTileForGhost?.biome !== 'water'
                  ? 'no_water'
                  : 'running',
              efficiency: 1,
              hasPower: true,
              hasWater: true,
              assignedWorkers: def.workersRequired,
              producedTotal: 0,
              producedLastMin: 0,
              consumedLastMin: 0,
              idleTicks: 0,
              activeTicks: 0,
              beltItems: [],
            };
            const ghostWwPos =
              def.id === 'water_wheel'
                ? computeWaterWheelScreenCoords(ghostInstance, state, camera, viewW, viewH)
                : undefined;
            ctx.save();
            ctx.globalAlpha = 0.65;
            drawBuildingVisual(
              ctx,
              ghostPos.sx,
              ghostPos.sy,
              z,
              ghostInstance,
              false,
              timeSec,
              camera.rotation,
              false,
              state,
              undefined,
              undefined,
              ghostWwPos
            );
            ctx.restore();
          }
        }
      } else {
        const pos = gridToScreen(gx, gy, tile.elevation, camera, state, viewW, viewH);
        const hw = (TILE_W / 2) * z;
        const hh = (TILE_H / 2) * z;
        ctx.beginPath();
        ctx.moveTo(pos.sx, pos.sy - hh);
        ctx.lineTo(pos.sx + hw, pos.sy);
        ctx.lineTo(pos.sx, pos.sy + hh);
        ctx.lineTo(pos.sx - hw, pos.sy);
        ctx.closePath();
        ctx.strokeStyle = 'rgba(134, 184, 138, 0.8)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }

  // Pass 6: Drag-Build Ghost Path & Demolish Crosses Preview
  if (input.dragPreview && input.dragPreview.steps.length > 0) {
    for (const step of input.dragPreview.steps) {
      const tile = getTile(state, step.gx, step.gy);
      const elev = tile ? tile.elevation : 3;
      const pos = gridToScreen(step.gx, step.gy, elev, camera, state, viewW, viewH);
      const hw = (TILE_W / 2) * z;
      const hh = (TILE_H / 2) * z;

      ctx.beginPath();
      ctx.moveTo(pos.sx, pos.sy - hh);
      ctx.lineTo(pos.sx + hw, pos.sy);
      ctx.lineTo(pos.sx, pos.sy + hh);
      ctx.lineTo(pos.sx - hw, pos.sy);
      ctx.closePath();

      if (input.dragPreview.isDemolish) {
        ctx.fillStyle = 'rgba(196, 111, 101, 0.4)';
        ctx.strokeStyle = '#C46F65';
        ctx.lineWidth = Math.max(1.5, 2 * z);
        ctx.fill();
        ctx.stroke();

        // Red cross
        ctx.strokeStyle = '#C46F65';
        ctx.lineWidth = Math.max(1.8, 2.2 * z);
        ctx.beginPath();
        ctx.moveTo(pos.sx - 7 * z, pos.sy - 5 * z);
        ctx.lineTo(pos.sx + 7 * z, pos.sy + 5 * z);
        ctx.moveTo(pos.sx + 7 * z, pos.sy - 5 * z);
        ctx.lineTo(pos.sx - 7 * z, pos.sy + 5 * z);
        ctx.stroke();
      } else {
        if (step.valid) {
          ctx.fillStyle = 'rgba(134, 184, 138, 0.38)';
          ctx.strokeStyle = '#86B88A';
        } else {
          ctx.fillStyle = 'rgba(196, 111, 101, 0.4)';
          ctx.strokeStyle = '#C46F65';
        }
        ctx.lineWidth = Math.max(1.5, 2 * z);
        ctx.fill();
        ctx.stroke();

        // Direction chevron along belt path
        const dispDir = ((step.dir + camera.rotation) % 4) as Direction;
        const [fx0, fy0] = EDGE_MID_VEC[dispDir];
        const ax = pos.sx + fx0 * z * 0.45;
        const ay = pos.sy + fy0 * z * 0.45;
        ctx.strokeStyle = step.valid ? '#86B88A' : '#C46F65';
        ctx.lineWidth = Math.max(1.4, 2 * z);
        ctx.beginPath();
        ctx.moveTo(pos.sx, pos.sy);
        ctx.lineTo(ax, ay);
        ctx.stroke();
      }
    }
  }
}
